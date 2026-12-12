/* ================================================================
   eval.js — ระบบประเมินผลรายวิชา (ชุด F1)
   ----------------------------------------------------------------
   ชุดนี้ทำ 2 เมนู
     1) คลังข้อคำถาม     — ชุดข้อคำถามกลาง เพิ่ม/แก้/สำเนาได้เอง
     2) ตั้งค่าแบบประเมิน — ผูกชุดข้อคำถามเข้ากับรายวิชา ระบุผู้สอน/แหล่งฝึก

   4 ด้านของแบบประเมิน (ถอดจากแบบที่วิทยาลัยใช้จริง)
     course  การจัดการเรียนการสอนรายวิชา  ประเมินตัวรายวิชา 1 ชุด
     teacher อาจารย์ผู้สอน                ประเมิน "รายคน"
     site    แหล่งฝึกภาคปฏิบัติ           ประเมิน "รายแหล่ง" เฉพาะวิชาปฏิบัติ
     engage  การมีส่วนร่วมในกระบวนการเรียนรู้ ประเมินตัวผู้เรียนเอง 1 ชุด

   ข้อคำถามไม่ได้เขียนตายไว้ในโค้ด แต่เก็บในตาราง eval_itemset / eval_item
   ปรับข้อคำถามปีหน้าได้โดยไม่ต้องแก้โปรแกรม และรายงานปีเก่าไม่เปลี่ยนตาม

   การคำนวณกำหนดไว้ที่ระดับแบบประเมิน (ใช้ตอนทำรายงานในชุดถัดไป)
     sd_mode    sample = STDEV (n-1) ตามที่ไฟล์วิเคราะห์เดิมใช้ | population = STDEVP (n)
     mean_mode  item = ถ่วงน้ำหนักรายข้อ (เท่าของเดิม) | dimension = เฉลี่ยของค่าเฉลี่ยรายด้าน
     min_respondents ผู้ตอบขั้นต่ำก่อนเปิดเผยผล กันย้อนกลับไปเดาตัวผู้ตอบ
   ================================================================ */
(function () {
  'use strict';

  /* ---------------- เครื่องมือพื้นฐาน ---------------- */
  function s(v) { return String(v == null ? '' : v).trim(); }
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v) { var x = parseInt(v, 10); return isFinite(x) ? x : 0; }
  function get(t) { return (typeof getDataByType === 'function' ? getDataByType(t) : []) || []; }
  function who() {
    return s((window.APP && APP.currentUser && (APP.currentUser.name || APP.currentUser.username)) || '');
  }

  var DIMS = [
    ['course',  'การจัดการเรียนการสอนรายวิชา',      'book-open',   'ประเมินตัวรายวิชา ชุดเดียวต่อนักศึกษาหนึ่งคน'],
    ['teacher', 'อาจารย์ผู้สอน',                    'user-check',  'ประเมินอาจารย์เป็นรายคน'],
    ['site',    'แหล่งฝึกภาคปฏิบัติ',               'building-2',  'ประเมินแหล่งฝึกเป็นรายแห่ง (เฉพาะวิชาปฏิบัติ)'],
    ['engage',  'การมีส่วนร่วมในกระบวนการเรียนรู้', 'users',       'ประเมินการมีส่วนร่วมของตัวผู้เรียนเอง']
  ];
  var DIM_NAME = {}; var DIM_ICON = {}; var DIM_HINT = {};
  DIMS.forEach(function (d) { DIM_NAME[d[0]] = d[1]; DIM_ICON[d[0]] = d[2]; DIM_HINT[d[0]] = d[3]; });
  var SET_FIELD = { course: 'set_course', teacher: 'set_teacher', site: 'set_site', engage: 'set_engage' };

  var SEMS = [['1', 'ภาคการศึกษาที่ 1'], ['2', 'ภาคการศึกษาที่ 2'], ['3', 'ภาคฤดูร้อน']];

  function canManage() {
    var p = (APP.permissions && APP.permissions[APP.currentRole]) || {};
    return !!p.evalSetup;
  }

  /* ---------------- สถานะหน้าจอ ---------------- */
  function state() {
    if (!APP._eval) {
      APP._eval = {
        tab: 'setup', year: '', sem: '1', set: '', form: '', draft: null,
        // ฝั่งนักศึกษา
        doForm: '', myResp: {}, myLoaded: false, myLoading: false, myError: '',
        ans: {}, ansLoaded: false, ansLoading: false,
        myGroup: {},        // { form_code: ชื่อกลุ่มย่อยของนักศึกษาคนนี้ }
        // รายงาน
        rpt: null, mine: null
      };
    }
    var st = APP._eval;
    if (!st.year) st.year = yearsList()[0] || (typeof currentAcademicYearBE === 'function' ? String(currentAcademicYearBE()) : '');
    if (!st.set) {
      var first = itemsets()[0];
      st.set = first ? s(first.set_code) : '';
    }
    return st;
  }

  function yearsList() {
    var seen = {}, out = [];
    get('subject').concat(get('eval_form')).forEach(function (x) {
      var y = s(x.academic_year);
      if (y && !seen[y]) { seen[y] = 1; out.push(y); }
    });
    return out.sort().reverse();
  }

  function itemsets() {
    return get('eval_itemset').slice().sort(function (a, b) {
      return (num(a.sort_order) - num(b.sort_order)) || s(a.set_name).localeCompare(s(b.set_name), 'th');
    });
  }
  function setsOf(dim) {
    return itemsets().filter(function (x) { return s(x.dimension) === dim; });
  }
  function setByCode(code) {
    var c = s(code);
    return c ? (get('eval_itemset').find(function (x) { return s(x.set_code) === c; }) || null) : null;
  }
  function itemsOf(code) {
    var c = s(code);
    return get('eval_item').filter(function (x) { return s(x.set_code) === c; })
      .sort(function (a, b) { return num(a.sort_order) - num(b.sort_order); });
  }
  function countRating(code) {
    return itemsOf(code).filter(function (x) { return s(x.input_type) !== 'text'; }).length;
  }
  // ชื่อชุดพร้อมจำนวนข้อ — ชุดตั้งต้นมีจำนวนข้ออยู่ในชื่ออยู่แล้ว จึงไม่เติมซ้ำ
  function setLabel(x) {
    var nm = s(x.set_name);
    return /\(\s*\d+\s*ข้อ/.test(nm) ? nm : nm + ' (' + countRating(x.set_code) + ' ข้อ)';
  }
  function defaultSet(dim, courseType) {
    var list = setsOf(dim).filter(function (x) { return s(x.status) !== 'เลิกใช้'; });
    var want = baseCourseType(courseType);
    var fit = list.filter(function (x) {
      var ct = s(x.course_type);
      return !ct || ct === s(courseType) || baseCourseType(ct) === want;
    });
    var pick = fit.filter(function (x) { return s(x.is_default); })[0] || fit[0];
    return pick ? s(pick.set_code) : '';
  }

  function forms() { return get('eval_form'); }
  function formByCode(code) {
    var c = s(code);
    return c ? (forms().find(function (f) { return s(f.form_code) === c; }) || null) : null;
  }
  function targetsOf(code, kind) {
    var c = s(code);
    return get('eval_target').filter(function (t) {
      return s(t.form_code) === c && (!kind || s(t.target_kind) === kind);
    }).sort(function (a, b) { return num(a.sort_order) - num(b.sort_order); });
  }


  /* ================================================================
     กลุ่มย่อยของวิชาปฏิบัติ
     ----------------------------------------------------------------
     วิชาปฏิบัติแบ่งนักศึกษาเป็นกลุ่ม แต่ละกลุ่มฝึกกับอาจารย์นิเทศชุดหนึ่ง
     ที่แหล่งฝึกหนึ่ง นักศึกษาจึงควรประเมินเฉพาะอาจารย์ของกลุ่มตัวเอง
     ไม่ใช่อาจารย์ทุกคนที่ชื่ออยู่ในรายวิชา

     เก็บอย่างไร
       eval_group   หนึ่งแถวต่อหนึ่งกลุ่ม : ชื่อกลุ่ม รายชื่อนักศึกษา แหล่งฝึก หอผู้ป่วย
       eval_target  เพิ่มคอลัมน์ group_name — ว่างแปลว่าทุกคนในรายวิชาประเมิน
       eval_answer  เพิ่มคอลัมน์ target_group — อาจารย์คนเดียวสอนหลายกลุ่มจึงแยกผลได้

     นักศึกษาอ่านตาราง eval_group ไม่ได้ (จะเห็นรายชื่อทั้งห้อง)
     จึงถามชื่อกลุ่มของตัวเองผ่าน ems_eval_my_groups() แทน
     ================================================================ */
  function groupsOf(code) {
    var c = s(code);
    return get('eval_group').filter(function (g) { return s(g.form_code) === c; })
      .sort(function (a, b) {
        return (num(a.sort_order) - num(b.sort_order))
          || s(a.group_name).localeCompare(s(b.group_name), 'th');
      });
  }
  function splitIds(v) {
    return s(v).split(',').map(function (x) { return s(x); }).filter(Boolean);
  }
  function groupMembers(g) { return splitIds(g && g.students); }

  // ชื่อกลุ่มที่ปรากฏบนรายชื่ออาจารย์ — ใช้ได้ทั้งฝั่งเจ้าหน้าที่และฝั่งนักศึกษา
  // เพราะอ่านจาก eval_target ซึ่งนักศึกษาโหลดมาอยู่แล้ว
  function targetGroups(code) {
    var seen = {}, out = [];
    targetsOf(code, 'teacher').forEach(function (t) {
      var g = s(t.group_name);
      if (g && !seen[g]) { seen[g] = 1; out.push(g); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b, 'th'); });
  }
  function isGrouped(code) { return targetGroups(code).length > 0; }

  // กลุ่มของนักศึกษาที่ล็อกอินอยู่ ในแบบประเมินหนึ่ง
  function myGroupIn(code) {
    var st = state();
    return s((st.myGroup || {})[s(code)]);
  }

  /* ประเภทวิชามี 4 แบบ : ทฤษฎี / ทฤษฎีและทดลอง / ทฤษฎีและปฏิบัติ / ปฏิบัติ
     "ทดลอง" คือห้องปฏิบัติการของวิทยาลัย ส่วน "ปฏิบัติ" คือฝึกในแหล่งฝึก
     ถ้ายังไม่ได้ระบุไว้ จำเป็นต้องเดาจากชั่วโมงเพื่อให้สร้างแบบประเมินได้
     แต่จะเดาอย่างระวัง — ช่อง "ป" อาจเป็นทดลองก็ได้ จึงไม่เดาว่าเป็นวิชาปฏิบัติ */
  function courseTypeOf(subj) {
    var t = s(subj && subj.theory_practice);
    if (t) return t;
    return num(subj && subj.hours_lab) > 0 ? 'ทฤษฎีและทดลอง' : 'ทฤษฎี';
  }

  /* ชุดคำถามเดิมติดป้ายไว้แค่ "ทฤษฎี" กับ "ปฏิบัติ"
     จึงย่อประเภทย่อยลงมาให้ตรงกับป้ายเดิม ไม่ต้องไปไล่แก้ชุดคำถามที่มีอยู่ */
  function baseCourseType(t) {
    return String(t || '').indexOf('ปฏิบัติ') >= 0 ? 'ปฏิบัติ' : 'ทฤษฎี';
  }

  // วิชาที่ฝึกในแหล่งฝึกเท่านั้นที่ต้องประเมินแหล่งฝึก วิชาที่มีแต่ทดลองไม่ต้อง
  function hasPracticum(t) { return String(t || '').indexOf('ปฏิบัติ') >= 0; }

  function formCodeOf(subj, year, sem) {
    var base = 'EV' + s(year) + s(sem) + '-' + (s(subj.subject_code) || 'X') + '-' + (s(subj.year_level) || '0');
    var code = base, i = 2;
    while (formByCode(code)) { code = base + '-' + i; i++; }
    return code;
  }

  /* ---------------- ชิ้นส่วนหน้าจอที่ใช้ซ้ำ ---------------- */
  function selectHTML(o) {
    var cur = o.value == null ? '' : String(o.value);
    var opts = (o.options || []).map(function (x) {
      var v = String(x[0]);
      return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(x[1]) + '</option>';
    }).join('');
    return '<div class="' + (o.width || 'min-w-[12rem]') + '">'
      + (o.label ? '<label class="block text-xs font-medium text-gray-600 mb-1">'
        + (o.icon ? '<i data-lucide="' + o.icon + '" class="w-3.5 h-3.5 inline mr-1"></i>' : '')
        + esc(o.label) + '</label>' : '')
      + '<select onchange="' + o.on + '" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white">'
      + opts + '</select></div>';
  }

  function badge(text, cls) {
    return '<span class="px-2 py-0.5 rounded-full text-xs ' + cls + '">' + esc(text) + '</span>';
  }
  function statusBadge(st) {
    var v = s(st) || 'ร่าง';
    var cls = v === 'เปิด' ? 'bg-emerald-100 text-emerald-700'
      : v === 'ปิด' ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-700';
    return badge(v, cls);
  }
  function emptyBox(msg, hint) {
    return '<div class="bg-white rounded-2xl border border-blue-100 p-8 text-center">'
      + '<i data-lucide="clipboard-list" class="w-10 h-10 mx-auto mb-2 text-gray-300"></i>'
      + '<p class="text-gray-500">' + esc(msg) + '</p>'
      + (hint ? '<p class="text-xs text-gray-400 mt-1">' + esc(hint) + '</p>' : '') + '</div>';
  }
  function noPerm() {
    return '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">'
      + '<i data-lucide="lock" class="w-8 h-8 mx-auto mb-2 text-amber-500"></i>'
      + '<p class="text-sm text-amber-800">เมนูนี้เปิดให้เฉพาะผู้ดูแลระบบ เจ้าหน้าที่งานวิชาการ และเจ้าหน้าที่งานทะเบียน</p></div>';
  }

  /* ================================================================
     เมนู 1 — คลังข้อคำถาม
     ================================================================ */
  function bankPage() {
    if (!canManage()) return noPerm();
    var st = state();
    var all = itemsets();
    if (all.length && !setByCode(st.set)) st.set = s(all[0].set_code);
    var cur = setByCode(st.set);

    var side = DIMS.map(function (d) {
      var list = setsOf(d[0]);
      return '<div class="mb-3">'
        + '<p class="text-xs font-semibold text-gray-500 mb-1 flex items-center gap-1">'
        + '<i data-lucide="' + d[2] + '" class="w-3.5 h-3.5"></i>' + esc(d[1]) + '</p>'
        + (list.length ? list.map(function (x) {
          var on = s(x.set_code) === st.set;
          var off = s(x.status) === 'เลิกใช้';
          return '<button onclick="evalPick(\'' + esc(s(x.set_code)) + '\')" '
            + 'class="w-full text-left px-3 py-2 rounded-xl text-sm mb-1 transition '
            + (on ? 'bg-primaryLight text-primary font-semibold' : 'text-gray-700 hover:bg-surface') + '">'
            + esc(s(x.set_name))
            + '<span class="block text-xs font-normal ' + (on ? 'text-primary/70' : 'text-gray-400') + '">'
            + countRating(x.set_code) + ' ข้อให้คะแนน' + (off ? ' · เลิกใช้' : '') + '</span></button>';
        }).join('') : '<p class="text-xs text-gray-300 px-3 py-2">ยังไม่มีชุด</p>')
        + '</div>';
    }).join('');

    var back = s(st.bankReturn) && formByCode(st.bankReturn)
      ? '<button onclick="evalBankBack()" class="text-sm text-gray-500 hover:text-primary inline-flex items-center gap-1 mb-2">'
        + '<i data-lucide="arrow-left" class="w-4 h-4"></i>กลับไปตั้งค่าแบบประเมิน '
        + esc(s(formByCode(st.bankReturn).subject_name)) + '</button>'
      : '';
    return back + header('คลังข้อคำถาม', 'list-checks',
      'ชุดข้อคำถามกลางที่แบบประเมินทุกวิชาหยิบไปใช้ — แก้ที่นี่ที่เดียว')
      + '<div class="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-4">'
      + '<div class="bg-white rounded-2xl border border-blue-100 p-4 h-fit">'
      + '<button onclick="evalNewSet()" class="w-full mb-3 px-3 py-2 rounded-xl bg-primary text-white text-sm hover:bg-primaryDark inline-flex items-center justify-center gap-2">'
      + '<i data-lucide="plus" class="w-4 h-4"></i>สร้างชุดข้อคำถามใหม่</button>'
      + side + '</div>'
      + '<div>' + (cur ? setPanel(cur) : emptyBox('ยังไม่มีชุดข้อคำถาม', 'กดปุ่มสร้างชุดข้อคำถามใหม่เพื่อเริ่ม')) + '</div>'
      + '</div>';
  }

  function setPanel(set) {
    var code = s(set.set_code);
    var items = itemsOf(code);
    var usedBy = forms().filter(function (f) {
      return DIMS.some(function (d) { return s(f[SET_FIELD[d[0]]]) === code; });
    }).length;

    var rows = items.map(function (it, i) {
      var isText = s(it.input_type) === 'text';
      return '<tr class="border-t border-gray-50 hover:bg-gray-50">'
        + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
        + '<td class="px-3 py-2 font-mono text-primary whitespace-nowrap">' + esc(s(it.item_code)) + '</td>'
        + '<td class="px-3 py-2 text-xs text-gray-500">' + esc(s(it.section) || '—') + '</td>'
        + '<td class="px-3 py-2">' + esc(s(it.statement_th)) + '</td>'
        + '<td class="px-3 py-2 text-center">'
        + (isText ? badge('ข้อความ', 'bg-sky-100 text-sky-700') : badge('ให้คะแนน 1–' + (s(set.scale_max) || '5'), 'bg-gray-100 text-gray-600'))
        + '</td>'
        + '<td class="px-3 py-2 text-center whitespace-nowrap">'
        + '<button onclick="evalMoveItem(' + it.__rowIndex + ',-1)" class="text-gray-400 hover:text-primary p-1" title="เลื่อนขึ้น"><i data-lucide="chevron-up" class="w-4 h-4"></i></button>'
        + '<button onclick="evalMoveItem(' + it.__rowIndex + ',1)" class="text-gray-400 hover:text-primary p-1" title="เลื่อนลง"><i data-lucide="chevron-down" class="w-4 h-4"></i></button>'
        + '<button onclick="evalEditItem(' + it.__rowIndex + ')" class="text-gray-400 hover:text-primary p-1" title="แก้ไข"><i data-lucide="pencil" class="w-4 h-4"></i></button>'
        + '<button onclick="evalDeleteItem(' + it.__rowIndex + ')" class="text-gray-400 hover:text-red-600 p-1" title="ลบ"><i data-lucide="trash-2" class="w-4 h-4"></i></button>'
        + '</td></tr>';
    }).join('');

    return '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden">'
      + '<div class="p-5 border-b border-gray-100 flex flex-wrap items-start justify-between gap-3">'
      + '<div><p class="font-bold text-gray-800">' + esc(s(set.set_name)) + '</p>'
      + '<p class="text-xs text-gray-500 mt-1">ด้าน ' + esc(DIM_NAME[s(set.dimension)] || s(set.dimension))
      + ' · รหัสชุด <span class="font-mono">' + esc(code) + '</span>'
      + (s(set.course_type) ? ' · ใช้กับวิชา' + esc(s(set.course_type)) : ' · ใช้ได้ทุกวิชา')
      + (s(set.is_default) ? ' · ชุดตั้งต้น' : '') + '</p>'
      + '<p class="text-xs ' + (usedBy ? 'text-emerald-600' : 'text-gray-400') + ' mt-1">'
      + (usedBy ? 'มีแบบประเมินใช้ชุดนี้อยู่ ' + usedBy + ' วิชา' : 'ยังไม่มีแบบประเมินใดใช้ชุดนี้') + '</p></div>'
      + '<div class="flex flex-wrap gap-2">'
      + btn('evalAddItem()', 'plus', 'เพิ่มข้อคำถาม', 'bg-primary text-white hover:bg-primaryDark')
      + btn('evalCopySet()', 'copy', 'สำเนาชุดนี้', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + btn('evalEditSet()', 'settings', 'แก้ข้อมูลชุด', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + (usedBy ? '' : btn('evalDeleteSet()', 'trash-2', 'ลบชุด', 'border border-red-200 text-red-600 hover:bg-red-50'))
      + '</div></div>'
      + (items.length
        ? '<div class="overflow-x-auto"><table class="w-full text-sm">'
        + '<thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
        + '<th class="px-3 py-2 font-semibold">รหัสข้อ</th>'
        + '<th class="px-3 py-2 font-semibold">หมวด</th>'
        + '<th class="px-3 py-2 font-semibold">ข้อคำถาม</th>'
        + '<th class="px-3 py-2 font-semibold text-center">ชนิด</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จัดการ</th></tr></thead>'
        + '<tbody>' + rows + '</tbody></table></div>'
        : '<p class="p-8 text-center text-gray-400 text-sm">ชุดนี้ยังไม่มีข้อคำถาม</p>')
      + '</div>';
  }

  function btn(on, icon, text, cls) {
    return '<button onclick="' + on + '" class="px-3 py-2 rounded-xl text-sm inline-flex items-center gap-2 ' + cls + '">'
      + '<i data-lucide="' + icon + '" class="w-4 h-4"></i>' + esc(text) + '</button>';
  }

  window.evalPick = function (code) { state().set = s(code); renderCurrentPage(); };

  function setFormHTML(v) {
    v = v || {};
    return '<form id="evalSetForm" class="space-y-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">ชื่อชุด *</label>'
      + '<input name="set_name" required value="' + esc(s(v.set_name)) + '" class="w-full border rounded-xl px-3 py-2 text-sm"></div>'
      + '<div class="grid grid-cols-2 gap-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">ด้านที่ใช้ *</label>'
      + '<select name="dimension" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + DIMS.map(function (d) {
        return '<option value="' + d[0] + '"' + (s(v.dimension) === d[0] ? ' selected' : '') + '>' + esc(d[1]) + '</option>';
      }).join('') + '</select></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">ใช้กับวิชาประเภท</label>'
      + '<select name="course_type" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + [['', 'ทุกประเภท'], ['ทฤษฎี', 'เฉพาะวิชาทฤษฎี'], ['ปฏิบัติ', 'เฉพาะวิชาปฏิบัติ']].map(function (x) {
        return '<option value="' + x[0] + '"' + (s(v.course_type) === x[0] ? ' selected' : '') + '>' + x[1] + '</option>';
      }).join('') + '</select></div></div>'
      + '<div class="grid grid-cols-2 gap-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">มาตรวัดสูงสุด</label>'
      + '<select name="scale_max" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + ['5', '4', '3'].map(function (x) {
        return '<option value="' + x + '"' + ((s(v.scale_max) || '5') === x ? ' selected' : '') + '>1 – ' + x + '</option>';
      }).join('') + '</select></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">สถานะ</label>'
      + '<select name="status" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + ['ใช้งาน', 'เลิกใช้'].map(function (x) {
        return '<option value="' + x + '"' + ((s(v.status) || 'ใช้งาน') === x ? ' selected' : '') + '>' + x + '</option>';
      }).join('') + '</select></div></div>'
      + '<label class="flex items-center gap-2 text-sm text-gray-700">'
      + '<input type="checkbox" name="is_default" class="rounded"' + (s(v.is_default) ? ' checked' : '') + '>'
      + 'ใช้เป็นชุดตั้งต้นของด้านนี้ (ระบบจะเลือกให้อัตโนมัติตอนสร้างแบบประเมิน)</label>'
      + '<div><label class="block text-xs text-gray-600 mb-1">หมายเหตุ</label>'
      + '<input name="note" value="' + esc(s(v.note)) + '" class="w-full border rounded-xl px-3 py-2 text-sm"></div>'
      + '</form>';
  }

  function readSetForm() {
    var f = document.getElementById('evalSetForm');
    if (!f) return null;
    var name = s(f.set_name.value);
    if (!name) { showToast('กรุณากรอกชื่อชุด', 'error'); return null; }
    return {
      set_name: name, dimension: f.dimension.value, course_type: f.course_type.value,
      scale_max: f.scale_max.value, status: f.status.value,
      is_default: f.is_default.checked ? '✓' : '', note: s(f.note.value), updated_by: who()
    };
  }

  function newSetCode(dim) {
    var base = dim.toUpperCase().slice(0, 4), i = 1, code;
    do { code = base + '-' + i; i++; } while (setByCode(code));
    return code;
  }

  window.evalNewSet = function () {
    showModal('สร้างชุดข้อคำถามใหม่', setFormHTML({ dimension: 'course', scale_max: '5', status: 'ใช้งาน' }),
      function () { return window.evalSaveNewSet(); }, 'max-w-xl');
  };
  window.evalSaveNewSet = async function () {
    var v = readSetForm(); if (!v) return;
    v.type = 'eval_itemset';
    v.set_code = newSetCode(v.dimension);
    v.sort_order = itemsets().length + 1;
    var r = await GSheetDB.create(v);
    if (!r || !r.isOk) { showToast('สร้างชุดไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    closeModal();
    state().set = v.set_code;
    showToast('สร้างชุด "' + v.set_name + '" แล้ว');
    renderCurrentPage();
  };

  window.evalEditSet = function () {
    var set = setByCode(state().set); if (!set) return;
    showModal('แก้ข้อมูลชุด', setFormHTML(set), function () { return window.evalSaveSet(); }, 'max-w-xl');
  };
  window.evalSaveSet = async function () {
    var set = setByCode(state().set); if (!set) return;
    var v = readSetForm(); if (!v) return;
    var r = await GSheetDB.update(Object.assign({}, set, v));
    if (!r || !r.isOk) { showToast('บันทึกไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    closeModal(); showToast('บันทึกแล้ว'); renderCurrentPage();
  };

  window.evalCopySet = function () {
    var set = setByCode(state().set); if (!set) return;
    var n = itemsOf(set.set_code).length;
    showModal('สำเนาชุดข้อคำถาม',
      '<p class="text-sm text-gray-600 mb-3">สร้างชุดใหม่โดยคัดลอกข้อคำถามทั้ง ' + n + ' ข้อจาก '
      + '<b>' + esc(s(set.set_name)) + '</b> มาให้ แล้วค่อยแก้ทีหลังได้</p>'
      + setFormHTML(Object.assign({}, set, { set_name: s(set.set_name) + ' (สำเนา)', is_default: '' })),
      function () { return window.evalDoCopySet(); }, 'max-w-xl');
  };
  window.evalDoCopySet = async function () {
    var src = setByCode(state().set); if (!src) return;
    var v = readSetForm(); if (!v) return;
    v.type = 'eval_itemset';
    v.set_code = newSetCode(v.dimension);
    v.sort_order = itemsets().length + 1;
    var r = await GSheetDB.create(v, { noRefresh: true });
    if (!r || !r.isOk) { showToast('สำเนาไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    var items = itemsOf(src.set_code);
    for (var i = 0; i < items.length; i++) {
      await GSheetDB.create({
        type: 'eval_item', set_code: v.set_code, item_code: s(items[i].item_code),
        section: s(items[i].section), statement_th: s(items[i].statement_th),
        input_type: s(items[i].input_type) || 'rating', sort_order: num(items[i].sort_order) || (i + 1),
        status: 'ใช้งาน', updated_by: who()
      }, { noRefresh: i < items.length - 1 });
    }
    closeModal();
    state().set = v.set_code;
    showToast('สำเนาชุดเรียบร้อย ' + items.length + ' ข้อ');
    renderCurrentPage();
  };

  window.evalDeleteSet = async function () {
    var set = setByCode(state().set); if (!set) return;
    if (!confirm('ลบชุด "' + s(set.set_name) + '" พร้อมข้อคำถามทั้งหมดใช่หรือไม่')) return;
    var items = itemsOf(set.set_code);
    for (var i = 0; i < items.length; i++) await GSheetDB.delete(items[i], { noRefresh: true });
    var r = await GSheetDB.delete(set);
    if (!r || !r.isOk) { showToast('ลบไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    state().set = '';
    showToast('ลบชุดแล้ว');
    renderCurrentPage();
  };

  /* ---------------- ข้อคำถาม ---------------- */
  function itemFormHTML(set, v) {
    v = v || {};
    var sections = {}, list = [];
    itemsOf(set.set_code).forEach(function (x) {
      var sec = s(x.section);
      if (sec && !sections[sec]) { sections[sec] = 1; list.push(sec); }
    });
    var cur = s(v.section);
    if (cur && list.indexOf(cur) < 0) list.push(cur);
    return '<form id="evalItemForm" class="space-y-3">'
      + '<div class="grid grid-cols-2 gap-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">รหัสข้อ *</label>'
      + '<input name="item_code" required value="' + esc(s(v.item_code)) + '" placeholder="เช่น 1.1 หรือ C01" class="w-full border rounded-xl px-3 py-2 text-sm"></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">ชนิด</label>'
      + '<select name="input_type" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + '<option value="rating"' + (s(v.input_type) !== 'text' ? ' selected' : '') + '>ให้คะแนน 1–' + (s(set.scale_max) || '5') + '</option>'
      + '<option value="text"' + (s(v.input_type) === 'text' ? ' selected' : '') + '>ข้อความ (ข้อเสนอแนะ)</option>'
      + '</select></div></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">หมวด (เว้นว่างได้)</label>'
      + '<input name="section" list="evalSecList" value="' + esc(cur) + '" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + '<datalist id="evalSecList">' + list.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">ข้อคำถาม *</label>'
      + '<textarea name="statement_th" required rows="3" class="w-full border rounded-xl px-3 py-2 text-sm">' + esc(s(v.statement_th)) + '</textarea></div>'
      + '</form>';
  }

  function readItemForm() {
    var f = document.getElementById('evalItemForm');
    if (!f) return null;
    var code = s(f.item_code.value), txt = s(f.statement_th.value);
    if (!code || !txt) { showToast('กรุณากรอกรหัสข้อและข้อคำถาม', 'error'); return null; }
    return {
      item_code: code, section: s(f.section.value), statement_th: txt,
      input_type: f.input_type.value, updated_by: who()
    };
  }

  window.evalAddItem = function () {
    var set = setByCode(state().set); if (!set) return;
    showModal('เพิ่มข้อคำถาม — ' + esc(s(set.set_name)), itemFormHTML(set, {}),
      function () { return window.evalSaveNewItem(); }, 'max-w-xl');
  };
  window.evalSaveNewItem = async function () {
    var set = setByCode(state().set); if (!set) return;
    var v = readItemForm(); if (!v) return;
    var items = itemsOf(set.set_code);
    var last = items.filter(function (x) { return s(x.input_type) !== 'text'; }).length;
    v.type = 'eval_item'; v.set_code = s(set.set_code); v.status = 'ใช้งาน';
    v.sort_order = v.input_type === 'text' ? 99 : (last + 1);
    var r = await GSheetDB.create(v);
    if (!r || !r.isOk) { showToast('เพิ่มไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    closeModal(); showToast('เพิ่มข้อคำถามแล้ว'); renderCurrentPage();
  };

  function itemById(id) {
    return get('eval_item').find(function (x) { return String(x.__rowIndex) === String(id); }) || null;
  }

  window.evalEditItem = function (id) {
    var it = itemById(id); if (!it) return;
    var set = setByCode(it.set_code); if (!set) return;
    showModal('แก้ไขข้อคำถาม ' + esc(s(it.item_code)), itemFormHTML(set, it),
      function () { return window.evalSaveItem(id); }, 'max-w-xl');
  };
  window.evalSaveItem = async function (id) {
    var it = itemById(id); if (!it) return;
    var v = readItemForm(); if (!v) return;
    var r = await GSheetDB.update(Object.assign({}, it, v));
    if (!r || !r.isOk) { showToast('บันทึกไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    closeModal(); showToast('บันทึกแล้ว'); renderCurrentPage();
  };

  window.evalDeleteItem = async function (id) {
    var it = itemById(id); if (!it) return;
    if (!confirm('ลบข้อ "' + s(it.item_code) + ' ' + s(it.statement_th).slice(0, 40) + '" ใช่หรือไม่')) return;
    var r = await GSheetDB.delete(it);
    if (!r || !r.isOk) { showToast('ลบไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    showToast('ลบแล้ว'); renderCurrentPage();
  };

  // สลับลำดับกับข้อที่อยู่ติดกัน — ข้อความ (ข้อเสนอแนะ) ให้อยู่ท้ายเสมอ จึงไม่ร่วมการเรียง
  window.evalMoveItem = async function (id, dir) {
    var it = itemById(id); if (!it) return;
    var list = itemsOf(it.set_code).filter(function (x) { return s(x.input_type) !== 'text'; });
    var i = list.findIndex(function (x) { return String(x.__rowIndex) === String(id); });
    var j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    var a = list[i], b = list[j];
    await GSheetDB.update(Object.assign({}, a, { sort_order: num(b.sort_order) || (j + 1) }), { noRefresh: true });
    await GSheetDB.update(Object.assign({}, b, { sort_order: num(a.sort_order) || (i + 1) }));
    renderCurrentPage();
  };

  /* ================================================================
     เมนู 2 — ตั้งค่าแบบประเมินรายวิชา
     ================================================================ */

  /* ================= ขั้นตอนมีหมายเลข + แจ้งรายวิชาที่ยังไม่สร้างแบบประเมิน ================= */
  function evStep(no, title, sub, inner, stt, final) {
    var cls = 'ems-step' + (stt === 'done' ? ' is-done' : '') + (stt === 'active' ? ' is-active' : '') + (stt === 'wait' ? ' is-wait' : '') + (final ? ' ems-step-final' : '');
    return '<section class="' + cls + '">'
      + '<div class="ems-step-head"><span class="ems-step-no" aria-hidden="true">' + no + '</span>'
      + '<div class="min-w-0"><p class="ems-step-title">' + esc(title) + '</p>'
      + (sub ? '<p class="ems-step-sub">' + sub + '</p>' : '') + '</div></div>'
      + '<div class="ems-step-body">' + inner + '</div></section>';
  }
  function semKey(v) { return typeof normSem === 'function' ? normSem(v) : s(v); }
  function semText(v) { return s(v) === '3' ? 'ฤดูร้อน' : s(v); }
  // รายวิชาที่เปิดสอนแต่ยังไม่มีแบบประเมิน (เทียบรหัสวิชา + ชั้นปี ในปี/ภาคเดียวกัน)
  function missingSubjects(year, sem, lvl) {
    var have = {};
    forms().forEach(function (f) {
      if (s(f.academic_year) === s(year) && semKey(f.semester) === semKey(sem)) have[s(f.subject_code) + '|' + s(f.year_level)] = 1;
    });
    return get('subject').filter(function (x) {
      return s(x.subject_name) && s(x.academic_year) === s(year) && semKey(x.semester) === semKey(sem)
        && (!lvl || s(x.year_level) === s(lvl))
        && !have[s(x.subject_code) + '|' + s(x.year_level)];
    }).sort(function (a, b) {
      return (num(a.year_level) - num(b.year_level)) || s(a.subject_code).localeCompare(s(b.subject_code));
    });
  }
  /* แจ้งเตือนเฉพาะในหน้านี้ (ไม่ขึ้นที่กระดิ่ง) สำหรับผู้ดูแลระบบ งานวิชาการ งานทะเบียน
     ไล่ทุกปี/ภาคที่ใช้ระบบประเมินแล้ว (มีแบบประเมินอย่างน้อย 1 ชุด) รวมปีที่กำลังดู
     ปีเก่าก่อนเริ่มใช้ระบบจึงไม่ขึ้นมาท่วมรายการ */
  function canSeeMissing() {
    var roles = (APP._roles && APP._roles.length) ? APP._roles : [APP.currentRole];
    return roles.some(function (r) { return r === 'admin' || r === 'academic' || r === 'registrar'; });
  }
  function missingAlert() {
    if (!canSeeMissing()) return '';
    var st = state();
    var years = {};
    forms().forEach(function (f) { if (s(f.academic_year)) years[s(f.academic_year)] = 1; });
    years[st.year] = 1;
    var minY = Object.keys(years).sort()[0];
    var groups = [];
    Object.keys(years).sort().reverse().forEach(function (y) {
      ['1', '2', '3'].forEach(function (sm) {
        var miss = missingSubjects(y, sm, '');
        if (!miss.length) return;
        // ภาคที่ยังไม่มีแบบประเมินเลยสักวิชา และเป็นปีเก่ากว่าปีที่เริ่มใช้ระบบ ไม่นับ
        if (s(y) < s(minY)) return;
        groups.push({ y: y, sm: sm, list: miss });
      });
    });
    if (!groups.length) return '<div class="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 mb-4 text-sm text-emerald-700">'
      + '<i data-lucide="check-circle-2" class="w-4 h-4 inline"></i> ทุกรายวิชาที่เปิดสอนมีแบบประเมินครบแล้ว</div>';
    var total = groups.reduce(function (t, g) { return t + g.list.length; }, 0);
    return '<details class="rounded-2xl border border-amber-200 bg-amber-50 mb-4"' + (st.missOpen ? ' open' : '') + ' ontoggle="APP._eval.missOpen=this.open">'
      + '<summary class="cursor-pointer px-4 py-3 flex flex-wrap items-center gap-2 text-sm text-amber-800">'
      + '<i data-lucide="alert-triangle" class="w-4 h-4"></i><b>รายวิชาที่ยังไม่ได้สร้างแบบประเมิน ' + total + ' วิชา</b>'
      + '<span class="text-xs text-amber-700">— กดเพื่อดูรายละเอียด · แจ้งเฉพาะผู้ดูแลระบบ งานวิชาการ และงานทะเบียน</span></summary>'
      + '<div class="px-4 pb-4 space-y-2">'
      + groups.map(function (g) {
          var on = g.y === st.year && semKey(g.sm) === semKey(st.sem);
          var lv = {};
          g.list.forEach(function (x) { var k = s(x.year_level) || '-'; lv[k] = (lv[k] || 0) + 1; });
          return '<div class="bg-white rounded-xl border ' + (on ? 'border-amber-300' : 'border-amber-100') + ' p-3">'
            + '<div class="flex flex-wrap items-center justify-between gap-2">'
            + '<p class="text-sm font-semibold text-gray-800">ปีการศึกษา ' + esc(g.y) + ' · ภาค ' + esc(semText(g.sm))
            + ' <span class="text-amber-700">· ' + g.list.length + ' วิชา</span>'
            + ' <span class="text-xs font-normal text-gray-500">(' + Object.keys(lv).sort().map(function (k) { return 'ปี ' + k + ': ' + lv[k]; }).join(' · ') + ')</span></p>'
            + (on ? '<span class="text-xs text-amber-700">กำลังดูภาคนี้อยู่</span>'
                  : '<button type="button" onclick="evalJump(\'' + esc(g.y) + '\',\'' + esc(g.sm) + '\')" class="text-xs px-3 py-1 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-100">ไปที่ภาคนี้</button>')
            + '</div>'
            + '<p class="text-xs text-gray-600 mt-1 leading-relaxed">' + g.list.map(function (x) {
                return '<span class="whitespace-nowrap">' + esc(s(x.subject_code)) + ' ' + esc(s(x.subject_name)) + ' (ปี ' + esc(s(x.year_level) || '-') + ')</span>';
              }).join(' · ') + '</p></div>';
        }).join('')
      + '</div></details>';
  }
  window.evalJump = function (y, sm) { var st = state(); st.year = s(y); st.sem = s(sm); st.lvl = ''; renderCurrentPage(); };

  function setupPage() {
    if (!canManage()) return noPerm();
    var st = state();
    if (st.form && formByCode(st.form)) return formEditor(formByCode(st.form));
    st.form = '';

    var ys = yearsList();
    var list = forms().filter(function (f) {
      return s(f.academic_year) === st.year && semKey(f.semester) === semKey(st.sem)
        && (!st.lvl || s(f.year_level) === s(st.lvl));
    }).sort(function (a, b) {
      return (num(a.year_level) - num(b.year_level)) || s(a.subject_code).localeCompare(s(b.subject_code));
    });

    var bar = '<div class="bg-white rounded-2xl p-4 border border-blue-100 mb-4">'
      + '<div class="flex flex-wrap items-end gap-3">'
      + selectHTML({
        label: 'ปีการศึกษา', icon: 'calendar', value: st.year, on: "evalSetState('year',this.value)",
        options: ys.length ? ys.map(function (y) { return [y, y]; }) : [[st.year, st.year || '-']]
      })
      + selectHTML({ label: 'ภาคการศึกษา', icon: 'layers', value: st.sem, on: "evalSetState('sem',this.value)", options: SEMS })
      + selectHTML({ label: 'ชั้นปี', icon: 'users', value: st.lvl || '', on: "evalSetState('lvl',this.value)",
          options: [['', 'ทุกชั้นปี'], ['1', 'ชั้นปีที่ 1'], ['2', 'ชั้นปีที่ 2'], ['3', 'ชั้นปีที่ 3'], ['4', 'ชั้นปีที่ 4']] })
      + '</div></div>';

    var rows = list.map(function (f) {
      var dims = DIMS.filter(function (d) { return s(f[SET_FIELD[d[0]]]); });
      var tNames = targetsOf(f.form_code, 'teacher').map(function (t) {
        return s(t.target_name) + (s(t.group_name) ? ' · ' + s(t.group_name) : '');
      });
      var sNames = targetsOf(f.form_code, 'site').map(function (t) { return s(t.target_name); });
      var nT = tNames.length, nS = sNames.length;
      var warn = [];
      if (s(f.set_teacher) && !nT) warn.push('ยังไม่ระบุอาจารย์ผู้สอน');
      if (s(f.set_site) && !nS) warn.push('ยังไม่ระบุแหล่งฝึก');
      // วิชาที่แบ่งกลุ่มแล้ว คนที่ตกหล่นจะเปิดแบบประเมินแล้วไม่เห็นอาจารย์นิเทศ
      var gAll = groupsOf(f.form_code);
      if (gAll.length) {
        var inG = {};
        gAll.forEach(function (g) { groupMembers(g).forEach(function (sid) { inG[sid] = 1; }); });
        var miss = studentsOfForm(f).filter(function (x) { return !inG[s(x.student_id)]; }).length;
        if (miss) warn.push('ยังไม่ได้เข้ากลุ่ม ' + miss + ' คน');
      }
      return '<tr class="border-t border-gray-50 hover:bg-gray-50">'
        + '<td class="px-3 py-2"><p class="font-medium text-gray-800">' + esc(s(f.subject_name)) + '</p>'
        + '<p class="text-xs font-mono text-gray-400">' + esc(s(f.subject_code)) + '</p></td>'
        + '<td class="px-3 py-2 text-center text-sm">' + (s(f.year_level) ? 'ปี ' + esc(s(f.year_level)) : '-')
        + (s(f.batch) ? '<span class="block text-xs text-gray-400">รุ่น ' + esc(s(f.batch)) + '</span>' : '') + '</td>'
        + '<td class="px-3 py-2 text-center text-sm">' + esc(s(f.course_type) || '-') + '</td>'
        + '<td class="px-3 py-2"><div class="flex flex-wrap gap-1">'
        + dims.map(function (d) {
          return badge(d[1] + ' ' + countRating(f[SET_FIELD[d[0]]]) + ' ข้อ', 'bg-blue-50 text-blue-700');
        }).join('') + '</div>'
        + (warn.length ? '<p class="text-xs text-amber-600 mt-1"><i data-lucide="alert-triangle" class="w-3 h-3 inline"></i> ' + esc(warn.join(' · ')) + '</p>' : '')
        + '</td>'
        + '<td class="px-3 py-2 text-sm">'
        + (nT ? '<div class="space-y-0.5">' + tNames.map(function (n) {
            return '<p class="text-gray-700 whitespace-nowrap">' + esc(n) + '</p>';
          }).join('') + '</div>'
          : '<span class="text-gray-300">—</span>') + '</td>'
        + '<td class="px-3 py-2 text-sm">'
        + (!s(f.set_site) ? '<span class="text-gray-300">—</span>'
          : nS ? '<div class="space-y-0.5">' + sNames.map(function (n) {
            return '<p class="text-gray-700 whitespace-nowrap">' + esc(n) + '</p>';
          }).join('') + '</div>' : '<span class="text-amber-600 text-xs">ยังไม่ระบุ</span>') + '</td>'
        + '<td class="px-3 py-2 text-center">' + statusBadge(f.status)
        + (s(f.released) ? '<span class="block mt-1">' + badge('ส่งผลแล้ว', 'bg-sky-100 text-sky-700') + '</span>' : '')
        + '</td>'
        + '<td class="px-3 py-2 text-center whitespace-nowrap">'
        + '<button onclick="evalPreviewForm(\'' + esc(s(f.form_code)) + '\')" class="text-gray-400 hover:text-primary p-1" title="ดูตัวอย่างแบบประเมิน"><i data-lucide="eye" class="w-4 h-4"></i></button>'
        + '<button onclick="evalShowProgress(\'' + esc(s(f.form_code)) + '\')" class="text-gray-400 hover:text-primary p-1" title="ดูอัตราการตอบ"><i data-lucide="users" class="w-4 h-4"></i></button>'
        + '<button onclick="evalRelease(\'' + esc(s(f.form_code)) + '\',' + (s(f.released) ? 'false' : 'true') + ')" '
        + 'class="p-1 ' + (s(f.released) ? 'text-sky-600 hover:text-sky-800' : 'text-gray-400 hover:text-primary') + '" '
        + 'title="' + (s(f.released) ? 'ยกเลิกการส่งผลให้ผู้สอน' : 'ส่งผลประเมินให้ผู้สอน') + '">'
        + '<i data-lucide="send" class="w-4 h-4"></i></button>'
        + '<button onclick="evalOpenForm(\'' + esc(s(f.form_code)) + '\')" class="text-gray-400 hover:text-primary p-1" title="ตั้งค่า"><i data-lucide="settings" class="w-4 h-4"></i></button>'
        + '<button onclick="evalDeleteForm(\'' + esc(s(f.form_code)) + '\')" class="text-gray-400 hover:text-red-600 p-1" title="ลบ"><i data-lucide="trash-2" class="w-4 h-4"></i></button>'
        + '</td></tr>';
    }).join('');

    var table = list.length
      ? '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden"><div class="overflow-x-auto">'
      + '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
      + '<th class="px-3 py-2 font-semibold">รายวิชา</th>'
      + '<th class="px-3 py-2 font-semibold text-center">ชั้นปี/รุ่น</th>'
      + '<th class="px-3 py-2 font-semibold text-center">ประเภท</th>'
      + '<th class="px-3 py-2 font-semibold">ด้านที่ประเมิน</th>'
      + '<th class="px-3 py-2 font-semibold">อาจารย์ผู้สอนที่ถูกประเมิน</th>'
      + '<th class="px-3 py-2 font-semibold">แหล่งฝึก</th>'
      + '<th class="px-3 py-2 font-semibold text-center">สถานะ</th>'
      + '<th class="px-3 py-2 font-semibold text-center">จัดการ</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table></div></div>'
      : emptyBox('ยังไม่มีแบบประเมินของภาคเรียนนี้', 'กดปุ่ม "สร้างแบบประเมินจากรายวิชา" เพื่อสร้างจากรายวิชาที่เปิดสอน');

    var miss = missingSubjects(st.year, st.sem, st.lvl);
    var scope = 'ปีการศึกษา ' + esc(st.year) + ' · ภาค ' + esc(semText(st.sem)) + (st.lvl ? ' · ชั้นปีที่ ' + esc(st.lvl) : ' · ทุกชั้นปี');
    var nWarn = 0, cnt = { 'ร่าง': 0, 'เปิด': 0, 'ปิด': 0 }, nRel = 0;
    list.forEach(function (f) {
      if ((s(f.set_teacher) && !targetsOf(f.form_code, 'teacher').length) || (s(f.set_site) && !targetsOf(f.form_code, 'site').length)) nWarn++;
      cnt[s(f.status) || 'ร่าง'] = (cnt[s(f.status) || 'ร่าง'] || 0) + 1;
      if (s(f.released)) nRel++;
    });
    var step2 = miss.length
      ? '<div class="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">'
        + '<p class="text-sm text-amber-800 flex-1"><b>' + miss.length + ' รายวิชา</b> ใน' + scope + ' ยังไม่มีแบบประเมิน</p>'
        + btn('evalNewForms()', 'plus', 'สร้างแบบประเมินจากรายวิชา (' + miss.length + ')', 'bg-primary text-white hover:bg-primaryDark') + '</div>'
      : '<p class="text-sm text-emerald-700"><i data-lucide="check-circle-2" class="w-4 h-4 inline"></i> ทุกรายวิชาใน' + scope + ' มีแบบประเมินแล้ว</p>';
    var step4 = '<div class="flex flex-wrap gap-2 text-xs mb-2">'
      + badge('ร่าง ' + (cnt['ร่าง'] || 0), 'bg-gray-100 text-gray-600') + badge('เปิดให้ประเมิน ' + (cnt['เปิด'] || 0), 'bg-emerald-100 text-emerald-700')
      + badge('ปิดแล้ว ' + (cnt['ปิด'] || 0), 'bg-amber-100 text-amber-700') + badge('ส่งผลให้ผู้สอนแล้ว ' + nRel, 'bg-sky-100 text-sky-700') + '</div>'
      + '<ol class="text-xs text-gray-600 list-decimal pl-5 space-y-0.5">'
      + '<li>ในหน้าตั้งค่าของแต่ละวิชา เปลี่ยน <b>สถานะ</b> เป็น "เปิด" เมื่อพร้อมให้นักศึกษาประเมิน</li>'
      + '<li>ติดตามจำนวนผู้ตอบด้วยปุ่ม <i data-lucide="users" class="w-3 h-3 inline"></i> ในตาราง</li>'
      + '<li>ครบกำหนดแล้วเปลี่ยนเป็น "ปิด" แล้วกดปุ่ม <i data-lucide="send" class="w-3 h-3 inline"></i> เพื่อส่งผลประเมินให้ผู้สอน</li></ol>';
    return header('ตั้งค่าแบบประเมินรายวิชา', 'clipboard-list',
      'สร้างแบบประเมินของแต่ละรายวิชา เลือกชุดข้อคำถาม ระบุอาจารย์ผู้สอนและแหล่งฝึก')
      + missingAlert()
      + '<div class="ems-stepped">'
      + evStep(1, 'เลือกปีการศึกษา ภาคการศึกษา และชั้นปี', scope, bar, 'done')
      + evStep(2, 'สร้างแบบประเมินจากรายวิชาที่เปิดสอน', 'ระบบใส่ชุดข้อคำถามตั้งต้นและผู้ประสานงานรายวิชาให้อัตโนมัติ', step2, miss.length ? 'active' : 'done')
      + evStep(3, 'ตั้งค่าแบบประเมินทีละรายวิชา', list.length
          ? list.length + ' แบบประเมิน · กดปุ่ม <i data-lucide="settings" class="w-3 h-3 inline"></i> เพื่อเลือกชุดข้อคำถาม ระบุอาจารย์ผู้สอน/แหล่งฝึก'
            + (nWarn ? ' · <span class="text-amber-700">ยังตั้งค่าไม่ครบ ' + nWarn + ' วิชา</span>' : '')
          : 'สร้างแบบประเมินในขั้นที่ 2 ก่อน', table, !list.length ? 'wait' : (nWarn ? 'active' : 'done'))
      + evStep(4, 'เปิดให้นักศึกษาประเมิน แล้วส่งผลให้ผู้สอน', '', step4, list.length ? 'active' : 'wait', true)
      + '</div>';
  }

  window.evalSetState = function (k, v) { state()[k] = s(v); renderCurrentPage(); };
  window.evalOpenForm = function (code) { state().form = s(code); state().draft = null; renderCurrentPage(); };
  window.evalBackToList = function () { state().form = ''; state().draft = null; renderCurrentPage(); };

  /* ---------------- สร้างแบบประเมินจากรายวิชา ---------------- */
  window.evalNewForms = function () {
    var st = state();
    var have = {};
    forms().forEach(function (f) {
      if (s(f.academic_year) === st.year && s(f.semester) === st.sem) have[s(f.subject_code) + '|' + s(f.year_level)] = 1;
    });
    var subs = missingSubjects(st.year, st.sem, st.lvl);

    if (!subs.length) {
      showModal('สร้างแบบประเมินจากรายวิชา',
        '<p class="text-sm text-gray-600">รายวิชาที่เปิดสอนใน ' + esc(st.year) + ' ภาค ' + esc(semText(st.sem))
        + (st.lvl ? ' ชั้นปีที่ ' + esc(st.lvl) : '') + ' มีแบบประเมินครบทุกวิชาแล้ว</p>', null, 'max-w-xl');
      return;
    }

    var rows = subs.map(function (x, i) {
      var ct = courseTypeOf(x);
      return '<label class="flex items-start gap-3 px-3 py-2 border-t border-gray-50 hover:bg-gray-50 cursor-pointer">'
        + '<input type="checkbox" class="ev-new mt-1 rounded" value="' + i + '" checked>'
        + '<span class="flex-1"><span class="block text-sm text-gray-800">' + esc(s(x.subject_name)) + '</span>'
        + '<span class="block text-xs text-gray-400 font-mono">' + esc(s(x.subject_code))
        + ' · ปี ' + esc(s(x.year_level) || '-') + (s(x.batch) ? ' · รุ่น ' + esc(s(x.batch)) : '') + '</span></span>'
        + badge(ct, ct === 'ปฏิบัติ' ? 'bg-purple-100 text-purple-700' : 'bg-gray-100 text-gray-600')
        + '</label>';
    }).join('');

    APP._evalNew = subs;
    showModal('สร้างแบบประเมินจากรายวิชา',
      '<p class="text-sm text-gray-600 mb-2">รายวิชาที่เปิดสอนใน ' + esc(st.year) + ' ภาค ' + esc(semText(st.sem))
      + (st.lvl ? ' ชั้นปีที่ ' + esc(st.lvl) : '') + ' และยังไม่มีแบบประเมิน (' + subs.length + ' วิชา) — ติ๊กวิชาที่ต้องการแล้วกดยืนยัน</p>'
      + '<p class="text-xs text-gray-500 mb-3">ระบบจะใส่ชุดข้อคำถามตั้งต้นให้ก่อน — ด้านแหล่งฝึกใส่ให้เฉพาะวิชาปฏิบัติ '
      + 'และดึงชื่อผู้ประสานงานรายวิชา พร้อมอาจารย์ผู้สอน/อาจารย์พิเศษจากหมวดที่ 1 ของ มคอ. (ถ้ามี) มาเป็นอาจารย์ผู้ถูกประเมิน แก้ไขเพิ่มเติมได้ในหน้าตั้งค่า</p>'
      + '<div class="flex gap-2 mb-2">'
      + '<button type="button" onclick="document.querySelectorAll(\'.ev-new\').forEach(function(c){c.checked=true})" class="text-xs text-primary hover:underline">เลือกทั้งหมด</button>'
      + '<button type="button" onclick="document.querySelectorAll(\'.ev-new\').forEach(function(c){c.checked=false})" class="text-xs text-gray-500 hover:underline">ไม่เลือกเลย</button>'
      + '</div>'
      + '<div class="border border-gray-100 rounded-xl overflow-auto" style="max-height:340px">' + rows + '</div>',
      function () { return window.evalDoNewForms(); }, 'max-w-2xl');
  };

  window.evalDoNewForms = async function () {
    var st = state(), subs = APP._evalNew || [];
    var picked = [];
    document.querySelectorAll('.ev-new').forEach(function (c) { if (c.checked) picked.push(subs[num(c.value)]); });
    if (!picked.length) { showToast('ยังไม่ได้เลือกรายวิชา', 'error'); return; }

    var ok = 0, err = '';
    for (var i = 0; i < picked.length; i++) {
      var x = picked[i], ct = courseTypeOf(x);
      var code = formCodeOf(x, st.year, st.sem);
      var payload = {
        type: 'eval_form', form_code: code,
        academic_year: st.year, semester: st.sem,
        year_level: s(x.year_level), batch: s(x.batch),
        subject_code: s(x.subject_code), subject_name: s(x.subject_name),
        course_type: ct, status: 'ร่าง',
        coordinator: s(x.coordinator),          // ใช้ตัดสินสิทธิ์ตอนส่งผลให้ผู้ประสานงานรายวิชา
        released: '', released_at: '', released_by: '',
        set_course: defaultSet('course', ct),
        set_teacher: defaultSet('teacher', ct),
        set_site: hasPracticum(ct) ? defaultSet('site', ct) : '',
        set_engage: defaultSet('engage', ct),
        min_respondents: '5', sd_mode: 'sample', mean_mode: 'item',
        show_comment_teacher: '', updated_by: who()
      };
      var r = await GSheetDB.create(payload, { noRefresh: true });
      if (r && r.isOk) {
        ok++;
        /* รายชื่ออาจารย์เริ่มต้น — ผู้ประสานงานรายวิชาก่อน
           แล้วต่อด้วย 4.1/4.2 จากหมวดที่ 1 ของ มคอ. รายวิชานี้ (ถ้ามี) */
        var names = [], seenN = {};
        var coord = s(x.coordinator);
        if (coord) { names.push(coord); seenN[coord] = 1; }
        if (typeof window.mkoTeacherList === 'function') {
          var mko = [];
          try { mko = window.mkoTeacherList(s(x.subject_code), st.year, st.sem) || []; } catch (e) { mko = []; }
          mko.forEach(function (t) {
            var n = s(t.name);
            if (n && !seenN[n]) { seenN[n] = 1; names.push(n); }
          });
        }
        for (var ni = 0; ni < names.length; ni++) {
          await GSheetDB.create({
            type: 'eval_target', form_code: code, target_kind: 'teacher',
            target_name: names[ni], target_ref: '', sort_order: ni + 1, status: 'ใช้งาน', updated_by: who()
          }, { noRefresh: true });
        }
      } else err = (r && r.error) || '';
    }
    await GSheetDB.refreshTab('eval_form');
    await GSheetDB.refreshTab('eval_target');
    closeModal();
    APP._evalNew = null;
    if (ok === picked.length) showToast('สร้างแบบประเมินแล้ว ' + ok + ' วิชา');
    else showToast('สร้างสำเร็จ ' + ok + ' จาก ' + picked.length + ' วิชา · ' + err, 'error');
    renderCurrentPage();
  };

  window.evalDeleteForm = async function (code) {
    var f = formByCode(code); if (!f) return;
    if (!confirm('ลบแบบประเมินของ "' + s(f.subject_name) + '" ใช่หรือไม่\n(ลบได้เฉพาะแบบที่ยังไม่มีผู้ตอบ)')) return;
    var tg = targetsOf(code);
    for (var i = 0; i < tg.length; i++) await GSheetDB.delete(tg[i], { noRefresh: true });
    var gg = groupsOf(code);
    for (var gi = 0; gi < gg.length; gi++) await GSheetDB.delete(gg[gi], { noRefresh: true });
    var r = await GSheetDB.delete(f);
    if (!r || !r.isOk) { showToast('ลบไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    showToast('ลบแบบประเมินแล้ว'); renderCurrentPage();
  };

  /* ---------------- หน้าตั้งค่าแบบประเมินหนึ่งวิชา ---------------- */
  function draftOf(f) {
    var st = state();
    if (!st.draft || st.draft.form_code !== s(f.form_code)) {
      st.draft = {
        form_code: s(f.form_code),
        status: s(f.status) || 'ร่าง',
        open_date: s(f.open_date), close_date: s(f.close_date),
        course_type: s(f.course_type),
        set_course: s(f.set_course), set_teacher: s(f.set_teacher),
        set_site: s(f.set_site), set_engage: s(f.set_engage),
        min_respondents: s(f.min_respondents) || '5',
        sd_mode: s(f.sd_mode) || 'sample',
        mean_mode: s(f.mean_mode) || 'item',
        show_comment_teacher: s(f.show_comment_teacher),
        header_title: s(f.header_title), header_note: s(f.header_note),
        headings: headingsOf(f.form_code).map(function (h) {
          return { id: h.__rowIndex, position: s(h.position) || 'top', title: s(h.title), note: s(h.note) };
        }),
        teachers: targetsOf(f.form_code, 'teacher').map(function (t) {
          return { name: s(t.target_name), ref: s(t.target_ref), group: s(t.group_name) };
        }),
        sites: targetsOf(f.form_code, 'site').map(function (t) { return { name: s(t.target_name), ref: '' }; }),
        groups: groupsOf(f.form_code).map(function (g) {
          return {
            id: g.__rowIndex, name: s(g.group_name), students: groupMembers(g),
            site_name: s(g.site_name), ward: s(g.ward), note: s(g.note)
          };
        })
      };
    }
    return st.draft;
  }

  window.evalDraft = function (k, v) { var d = state().draft; if (d) d[k] = s(v); };
  window.evalDraftR = function (k, v) { window.evalDraft(k, v); renderCurrentPage(); };
  window.evalDraftBool = function (k, on) { var d = state().draft; if (d) d[k] = on ? '✓' : ''; };

  window.evalAddTarget = function (kind) {
    var d = state().draft; if (!d) return;
    var id = kind === 'teacher' ? 'evalAddTeacher' : 'evalAddSite';
    var el = document.getElementById(id);
    var name = s(el && el.value);
    if (!name) { showToast('กรุณาระบุชื่อ', 'error'); return; }
    var arr = kind === 'teacher' ? d.teachers : d.sites;
    // ชื่อซ้ำได้ถ้าอยู่คนละกลุ่ม แต่ช่องนี้เพิ่มแบบ "ไม่ผูกกลุ่ม" จึงห้ามซ้ำกับของที่ไม่ผูกกลุ่ม
    if (arr.some(function (x) { return x.name === name && !s(x.group); })) {
      showToast('มีชื่อนี้อยู่แล้ว', 'error'); return;
    }
    arr.push({ name: name, ref: '', group: '' });
    if (el) el.value = '';
    renderCurrentPage();
  };
  /* ดึงรายชื่ออาจารย์ผู้สอน/อาจารย์พิเศษ มาจากหมวดที่ 1 ของ มคอ. รายวิชานี้
     เพิ่มเฉพาะชื่อที่ยังไม่มี ไม่ลบของเก่า และยังไม่บันทึกจนกด "บันทึกการตั้งค่า" */
  window.evalPullMko = function (code, year, sem) {
    var d = state().draft; if (!d) return;
    var fn = window.mkoTeacherList;
    if (typeof fn !== 'function') {
      showToast('ยังไม่พร้อมใช้งาน — ลองเปิดหน้าเว็บใหม่อีกครั้ง', 'error'); return;
    }
    var list = [];
    try { list = fn(code, year, sem) || []; } catch (e) { list = []; }
    if (!list.length) {
      showToast('ไม่พบรายชื่ออาจารย์ใน มคอ. ของรายวิชานี้ — ตรวจว่ากรอกหมวดที่ 1 ข้อ 4.1/4.2 แล้วหรือยัง', 'error'); return;
    }
    var have = {};
    (d.teachers || []).forEach(function (t) { if (!s(t.group)) have[s(t.name)] = 1; });
    var add = 0;
    list.forEach(function (x) {
      var n = s(x.name);
      if (!n || have[n]) return;
      have[n] = 1;
      d.teachers.push({ name: n, ref: '', group: '' });
      add++;
    });
    if (!add) showToast('รายชื่อใน มคอ. (' + list.length + ' คน) อยู่ในรายการนี้ครบแล้ว');
    else showToast('ดึงมาจาก มคอ. เพิ่ม ' + add + ' ชื่อ — กด "บันทึกการตั้งค่า" เพื่อบันทึก');
    renderCurrentPage();
  };
  window.evalDelTarget = function (kind, i) {
    var d = state().draft; if (!d) return;
    (kind === 'teacher' ? d.teachers : d.sites).splice(i, 1);
    renderCurrentPage();
  };

  function teacherOptions() {
    var seen = {}, out = [];
    get('teacher').forEach(function (t) {
      var n = s(t.title_prefix) + s(t.name);
      n = s(n) || s(t.name);
      if (n && !seen[n]) { seen[n] = 1; out.push(n); }
    });
    get('special_teacher').forEach(function (t) {
      var n = s(t.name);
      if (n && !seen[n]) { seen[n] = 1; out.push(n); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b, 'th'); });
  }

  function targetBox(kind, title, hint, arr, listId, opts, extra) {
    var rows = arr.length ? arr.map(function (x, i) {
      return '<div class="flex items-center gap-2 px-3 py-2 border-t border-gray-50">'
        + '<span class="w-6 text-xs text-gray-400 text-center">' + (i + 1) + '</span>'
        + '<span class="flex-1 text-sm text-gray-800">' + esc(x.name)
        + (s(x.group)
          ? ' <span class="text-xs text-primary bg-primaryLight rounded px-1.5 py-0.5">' + esc(s(x.group)) + '</span>'
          : '') + '</span>'
        + '<button onclick="evalDelTarget(\'' + kind + '\',' + i + ')" class="text-gray-300 hover:text-red-600 p-1" title="เอาออก">'
        + '<i data-lucide="x" class="w-4 h-4"></i></button></div>';
    }).join('') : '<p class="px-3 py-4 text-center text-sm text-gray-400 border-t border-gray-50">ยังไม่มีรายชื่อ</p>';

    return '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden">'
      + '<div class="px-4 py-3 border-b border-gray-100 flex flex-wrap items-start justify-between gap-2">'
      + '<div class="flex-1 min-w-[12rem]">'
      + '<p class="font-semibold text-gray-800 text-sm">' + esc(title) + ' <span class="font-normal text-gray-400">(' + arr.length + ')</span></p>'
      + '<p class="text-xs text-gray-500 mt-0.5">' + esc(hint) + '</p></div>'
      + (extra || '') + '</div>'
      + rows
      + '<div class="p-3 border-t border-gray-100 flex gap-2">'
      + '<input id="' + (kind === 'teacher' ? 'evalAddTeacher' : 'evalAddSite') + '"'
      + (listId ? ' list="' + listId + '"' : '')
      + ' placeholder="' + (kind === 'teacher' ? 'พิมพ์หรือเลือกชื่ออาจารย์' : 'พิมพ์ชื่อแหล่งฝึก เช่น อายุรกรรม 6ก') + '"'
      + ' class="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm">'
      + (opts ? '<datalist id="' + listId + '">' + opts.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>' : '')
      + '<button onclick="evalAddTarget(\'' + kind + '\')" class="px-3 py-2 rounded-xl bg-primary text-white text-sm hover:bg-primaryDark">เพิ่ม</button>'
      + '</div></div>';
  }


  /* ================================================================
     การ์ด "กลุ่มย่อยของวิชาปฏิบัติ" ในหน้าตั้งค่าแบบประเมิน
     ----------------------------------------------------------------
     หนึ่งกลุ่ม = ชื่อกลุ่ม + อาจารย์นิเทศของกลุ่ม + แหล่งฝึก/หอผู้ป่วย + รายชื่อนักศึกษา
     อาจารย์ที่เลือกไว้ในกลุ่ม จะถูกบันทึกเป็นแถวใน eval_target พร้อมชื่อกลุ่ม
     อาจารย์คนเดียวกันอยู่ได้หลายกลุ่ม จะมีหลายแถว ชื่อซ้ำแต่กลุ่มต่างกัน
     ================================================================ */
  function groupBox(f, d) {
    var gs = d.groups || [];
    var inGroup = {};
    gs.forEach(function (g) { (g.students || []).forEach(function (sid) { inGroup[s(sid)] = g.name; }); });
    var all = studentsOfForm(f);
    var left = all.filter(function (x) { return !inGroup[s(x.student_id)]; }).length;

    var rows = gs.length ? gs.map(function (g, i) {
      var tNames = (d.teachers || []).filter(function (t) { return s(t.group) === s(g.name); })
        .map(function (t) { return t.name; });
      return '<div class="px-4 py-3 border-t border-gray-50">'
        + '<div class="flex flex-wrap items-start gap-2">'
        + '<span class="w-6 text-xs text-gray-400 text-center pt-1">' + (i + 1) + '</span>'
        + '<div class="flex-1 min-w-[14rem]">'
        + '<p class="text-sm font-semibold text-gray-800">' + esc(g.name)
        + ' <span class="font-normal text-gray-400">· นักศึกษา ' + (g.students || []).length + ' คน</span></p>'
        + '<p class="text-xs text-gray-600 mt-0.5">อาจารย์นิเทศ: '
        + (tNames.length ? esc(tNames.join(', ')) : '<span class="text-amber-600">ยังไม่ได้ระบุ</span>') + '</p>'
        + (s(g.site_name) || s(g.ward)
          ? '<p class="text-xs text-gray-400">' + esc([s(g.site_name), s(g.ward)].filter(Boolean).join(' · ')) + '</p>' : '')
        + '</div>'
        + '<span class="flex items-center whitespace-nowrap">'
        + '<button onclick="evalGroupEdit(' + i + ')" class="p-1 rounded text-gray-300 hover:text-primary" title="แก้ไขกลุ่ม"><i data-lucide="pencil" class="w-4 h-4"></i></button>'
        + '<button onclick="evalGroupDelete(' + i + ')" class="p-1 rounded text-gray-300 hover:text-red-600" title="ลบกลุ่ม"><i data-lucide="trash-2" class="w-4 h-4"></i></button>'
        + '</span></div></div>';
    }).join('')
      : '<p class="px-4 py-4 text-center text-sm text-gray-400 border-t border-gray-50">'
      + 'ยังไม่แบ่งกลุ่ม — ตอนนี้นักศึกษาทุกคนในรายวิชาจะประเมินอาจารย์ทุกคน</p>';

    return '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden mb-4">'
      + '<div class="px-4 py-3 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">'
      + '<div><p class="font-semibold text-gray-800 text-sm">กลุ่มย่อยของวิชาปฏิบัติ '
      + '<span class="font-normal text-gray-400">(' + gs.length + ' กลุ่ม)</span></p>'
      + '<p class="text-xs text-gray-500 mt-0.5">นักศึกษาจะประเมินเฉพาะอาจารย์นิเทศของกลุ่มตัวเอง '
      + 'ส่วนการประเมินแหล่งฝึกยังประเมินครบทุกแห่งเหมือนเดิม</p></div>'
      + '<button onclick="evalGroupAdd()" class="px-3 py-1.5 rounded-lg bg-primary text-white text-xs hover:bg-primaryDark inline-flex items-center gap-1">'
      + '<i data-lucide="plus" class="w-3.5 h-3.5"></i>เพิ่มกลุ่ม</button></div>'
      + rows
      + (gs.length
        ? '<div class="px-4 py-2 border-t border-gray-100 text-xs '
        + (left ? 'text-amber-700 bg-amber-50' : 'text-gray-500') + '">'
        + (left
          ? 'ยังเหลือนักศึกษาอีก ' + left + ' คนที่ยังไม่ได้อยู่กลุ่มใด — คนเหล่านี้จะเปิดแบบประเมินแล้วไม่เห็นอาจารย์นิเทศ'
          : 'นักศึกษาทุกคนในรายวิชาถูกจัดกลุ่มครบแล้ว') + '</div>'
        : '')
      + '</div>';
  }

  // นักศึกษาที่เรียนรายวิชานี้ ใช้กฎเดียวกับตอนขึ้นแบบประเมินให้นักศึกษาเห็น
  function studentsOfForm(f) {
    return get('student').filter(function (x) { return ownsForm(x, f); })
      .sort(function (a, b) { return s(a.student_id).localeCompare(s(b.student_id)); });
  }

  // ชื่ออาจารย์ที่เลือกได้ = รายชื่อในระบบ รวมกับชื่อที่พิมพ์เองไว้แล้วในรายวิชานี้
  function groupTeacherChoices(d) {
    var seen = {}, out = [];
    teacherOptions().concat((d.teachers || []).map(function (t) { return t.name; }))
      .forEach(function (n) { n = s(n); if (n && !seen[n]) { seen[n] = 1; out.push(n); } });
    return out.sort(function (a, b) { return a.localeCompare(b, 'th'); });
  }

  function groupFormHTML(f, d, i) {
    var g = i >= 0 ? (d.groups || [])[i] : null;
    var cur = g || { name: '', students: [], site_name: '', ward: '', note: '' };
    var mine = {};
    (cur.students || []).forEach(function (x) { mine[s(x)] = 1; });
    var myT = {};
    (d.teachers || []).forEach(function (t) { if (g && s(t.group) === s(g.name)) myT[s(t.name)] = 1; });

    // นักศึกษาที่อยู่กลุ่มอื่นแล้ว ติ๊กซ้ำไม่ได้ กันคนเดียวอยู่สองกลุ่ม
    var taken = {};
    (d.groups || []).forEach(function (x, xi) {
      if (xi === i) return;
      (x.students || []).forEach(function (sid) { taken[s(sid)] = x.name; });
    });

    var tList = groupTeacherChoices(d).map(function (n) {
      return '<label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface text-sm">'
        + '<input type="checkbox" class="rounded eg-teacher" value="' + esc(n) + '"' + (myT[n] ? ' checked' : '') + '>'
        + '<span class="text-gray-800">' + esc(n) + '</span></label>';
    }).join('');
    var tBoxes = '<div id="evalGroupTeachers" class="border border-gray-200 rounded-xl p-1 max-h-44 overflow-y-auto">'
      + (tList || '<p class="text-xs text-gray-400 px-2 py-2 eg-empty">ยังไม่มีรายชื่ออาจารย์ในระบบ — พิมพ์เพิ่มได้ในช่องด้านล่าง</p>')
      + '</div>';

    var sBoxes = studentsOfForm(f).map(function (x) {
      var sid = s(x.student_id);
      var other = taken[sid];
      return '<label class="flex items-center gap-2 px-2 py-1.5 rounded-lg text-sm '
        + (other ? 'opacity-50' : 'hover:bg-surface') + '">'
        + '<input type="checkbox" class="rounded eg-student" value="' + esc(sid) + '"'
        + (mine[sid] ? ' checked' : '') + (other ? ' disabled' : '') + '>'
        + '<span class="font-mono text-xs text-gray-400">' + esc(sid) + '</span>'
        + '<span class="text-gray-800 flex-1">' + esc(s(x.name)) + '</span>'
        + (other ? '<span class="text-[11px] text-gray-400">อยู่ ' + esc(other) + '</span>' : '')
        + '</label>';
    }).join('') || '<p class="text-xs text-gray-400 px-2 py-2">ไม่พบนักศึกษาของรายวิชานี้ในระบบ</p>';

    return '<form id="evalGroupForm" class="space-y-3">'
      + '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">ชื่อกลุ่ม *</label>'
      + '<input name="name" required value="' + esc(cur.name) + '" placeholder="เช่น กลุ่ม 1" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">แหล่งฝึก</label>'
      + '<input name="site_name" value="' + esc(cur.site_name) + '" placeholder="เช่น รพ.ตำรวจ" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">หอผู้ป่วย/ตึก</label>'
      + '<input name="ward" value="' + esc(cur.ward) + '" placeholder="เช่น อายุรกรรม 6ก" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '</div>'

      + '<div><p class="text-xs text-gray-600 mb-1">อาจารย์นิเทศของกลุ่มนี้</p>'
      + tBoxes
      + '<div class="flex gap-2 mt-2">'
      + '<input id="evalGroupNewTeacher" placeholder="พิมพ์ชื่ออาจารย์ที่ยังไม่มีในรายการ" '
      + 'class="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm">'
      + '<button type="button" onclick="evalGroupAddTeacher()" class="px-3 py-2 rounded-xl bg-surface text-primary text-sm border border-blue-100">เพิ่มชื่อ</button>'
      + '</div></div>'

      + '<div><div class="flex flex-wrap items-center justify-between gap-2 mb-1">'
      + '<p class="text-xs text-gray-600">นักศึกษาในกลุ่มนี้ <span id="evalGroupCount" class="text-primary font-semibold"></span></p>'
      + '<div class="flex gap-2">'
      + '<input id="evalGroupFind" oninput="evalGroupFilter()" placeholder="ค้นหารหัส/ชื่อ" '
      + 'class="border border-gray-200 rounded-lg px-2 py-1 text-xs w-40">'
      + '<button type="button" onclick="evalGroupTickAll(true)" class="text-xs text-primary hover:underline">เลือกที่เห็นทั้งหมด</button>'
      + '<button type="button" onclick="evalGroupTickAll(false)" class="text-xs text-gray-500 hover:underline">ล้างที่เห็น</button>'
      + '</div></div>'
      + '<div id="evalGroupStudents" class="border border-gray-200 rounded-xl p-1 max-h-64 overflow-y-auto">' + sBoxes + '</div>'
      + '<p class="text-xs text-gray-400 mt-1">คนที่อยู่กลุ่มอื่นแล้วจะติ๊กไม่ได้ — เอาออกจากกลุ่มเดิมก่อน</p></div>'

      + '<div><label class="block text-xs text-gray-600 mb-1">หมายเหตุ</label>'
      + '<input name="note" value="' + esc(cur.note) + '" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '</form>';
  }

  window.evalGroupFilter = function () {
    var q = s(document.getElementById('evalGroupFind') && document.getElementById('evalGroupFind').value).toLowerCase();
    var box = document.getElementById('evalGroupStudents');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('label'), function (l) {
      l.style.display = (!q || l.textContent.toLowerCase().indexOf(q) >= 0) ? '' : 'none';
    });
  };
  window.evalGroupTickAll = function (on) {
    var box = document.getElementById('evalGroupStudents');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('label'), function (l) {
      if (l.style.display === 'none') return;
      var c = l.querySelector('input.eg-student');
      if (c && !c.disabled) c.checked = !!on;
    });
    evalGroupCount();
  };
  window.evalGroupCount = function () {
    var el = document.getElementById('evalGroupCount');
    var box = document.getElementById('evalGroupStudents');
    if (!el || !box) return;
    el.textContent = '(' + box.querySelectorAll('input.eg-student:checked').length + ' คน)';
  };
  window.evalGroupAddTeacher = function () {
    var inp = document.getElementById('evalGroupNewTeacher');
    var name = s(inp && inp.value);
    if (!name) return;
    var d = state().draft; if (!d) return;
    // เพิ่มเป็นชื่อที่เลือกได้ทันที โดยยังไม่ผูกกลุ่ม รอกดบันทึกกลุ่มถึงจะผูก
    var box = document.getElementById('evalGroupForm');
    if (!box) return;
    if (box.querySelector('input.eg-teacher[value="' + name.replace(/"/g, '\\"') + '"]')) {
      showToast('มีชื่อนี้อยู่แล้ว', 'error'); return;
    }
    var wrap = document.getElementById('evalGroupTeachers');
    if (!wrap) return;
    var empty = wrap.querySelector('.eg-empty');
    if (empty) empty.remove();
    var lab = document.createElement('label');
    lab.className = 'flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-surface text-sm';
    lab.innerHTML = '<input type="checkbox" class="rounded eg-teacher" value="' + esc(name) + '" checked>'
      + '<span class="text-gray-800">' + esc(name) + '</span>';
    wrap.appendChild(lab);
    inp.value = '';
  };

  window.evalGroupAdd = function () {
    var st = state(), f = formByCode(st.form), d = st.draft;
    if (!f || !d) return;
    showModal('เพิ่มกลุ่มย่อย', groupFormHTML(f, d, -1),
      function () { return window.evalGroupSave(-1); }, 'max-w-3xl');
    setTimeout(function () {
      var box = document.getElementById('evalGroupStudents');
      if (box) box.addEventListener('change', window.evalGroupCount);
      window.evalGroupCount();
    }, 60);
  };
  window.evalGroupEdit = function (i) {
    var st = state(), f = formByCode(st.form), d = st.draft;
    if (!f || !d || !(d.groups || [])[i]) return;
    showModal('แก้ไขกลุ่มย่อย', groupFormHTML(f, d, i),
      function () { return window.evalGroupSave(i); }, 'max-w-3xl');
    setTimeout(function () {
      var box = document.getElementById('evalGroupStudents');
      if (box) box.addEventListener('change', window.evalGroupCount);
      window.evalGroupCount();
    }, 60);
  };
  window.evalGroupSave = function (i) {
    var d = state().draft; if (!d) return;
    var form = document.getElementById('evalGroupForm'); if (!form) return;
    var name = s(form.name.value);
    if (!name) { showToast('กรุณาตั้งชื่อกลุ่ม', 'error'); return; }
    if (!d.groups) d.groups = [];
    var dup = d.groups.some(function (g, gi) { return gi !== i && s(g.name) === name; });
    if (dup) { showToast('มีกลุ่มชื่อนี้อยู่แล้ว', 'error'); return; }

    var students = Array.prototype.map.call(form.querySelectorAll('input.eg-student:checked'), function (c) { return s(c.value); });
    var teachers = Array.prototype.map.call(form.querySelectorAll('input.eg-teacher:checked'), function (c) { return s(c.value); });

    var old = i >= 0 ? d.groups[i] : null;
    var oldName = old ? s(old.name) : '';
    var row = {
      id: old ? old.id : null, name: name, students: students,
      site_name: s(form.site_name.value), ward: s(form.ward.value), note: s(form.note.value)
    };
    if (i >= 0) d.groups[i] = row; else d.groups.push(row);

    // ผูกอาจารย์เข้ากลุ่มใหม่ — ล้างของกลุ่มนี้ทิ้งก่อน (ทั้งชื่อเดิมและชื่อใหม่ เผื่อเปลี่ยนชื่อกลุ่ม)
    // แถวที่ไม่ได้ผูกกลุ่ม (group ว่าง) ไม่ยุ่ง เพราะเป็นอาจารย์ที่ทุกคนประเมิน
    d.teachers = (d.teachers || []).filter(function (t) {
      var g = s(t.group);
      return g !== name && !(oldName && g === oldName);
    });
    teachers.forEach(function (n) { d.teachers.push({ name: n, ref: '', group: name }); });

    closeModal();
    renderCurrentPage();
  };
  window.evalGroupDelete = function (i) {
    var d = state().draft; if (!d) return;
    var g = (d.groups || [])[i]; if (!g) return;
    if (!confirm('ลบกลุ่ม "' + g.name + '" ใช่หรือไม่\nอาจารย์นิเทศของกลุ่มนี้จะถูกเอาออกจากรายการด้วย')) return;
    d.teachers = (d.teachers || []).filter(function (t) { return s(t.group) !== s(g.name); });
    d.groups.splice(i, 1);
    renderCurrentPage();
  };

  /* ================================================================
     การ์ด "ด้านที่ประเมินและชุดข้อคำถาม"
     กางดูข้อคำถามของแต่ละด้านได้ในหน้าเดียว
     แก้ / ลบ / เลื่อนลำดับ / เพิ่มเอง / หยิบจากคลังข้อคำถาม
     ================================================================ */

  // แบบประเมินอื่นที่ใช้ชุดนี้อยู่ — แก้ข้อคำถามแล้วกระทบวิชาเหล่านั้นด้วย
  function setUsedByOthers(code, exceptForm) {
    var c = s(code);
    if (!c) return [];
    return forms().filter(function (x) {
      return s(x.form_code) !== s(exceptForm)
        && DIMS.some(function (dd) { return s(x[SET_FIELD[dd[0]]]) === c; });
    });
  }

  // เรียกฟังก์ชันของคลังข้อคำถามโดยชี้ชุดให้ถูกก่อน จะได้ไม่ต้องเขียนตรรกะซ้ำ
  window.evalDimItem = function (dim, fn) {
    var st = state(), d = st.draft;
    if (!d) return;
    var code = s(d[SET_FIELD[dim]]);
    if (!code) { showToast('ยังไม่ได้เลือกชุดข้อคำถามของด้านนี้', 'error'); return; }
    st.set = code;
    // ส่งต่อทุกตัวแปรที่เหลือ บางฟังก์ชันรับสองตัว เช่น เลื่อนลำดับ (รหัสแถว, ทิศทาง)
    return window[fn].apply(window, Array.prototype.slice.call(arguments, 2));
  };

  function itemRowHTML(dim, it, i, n, scaleMax) {
    var isText = s(it.input_type) === 'text';
    function b(fn, icon, title, cls, off) {
      if (off) return '<span class="inline-block w-7"></span>';
      return '<button onclick="' + fn + '" title="' + title + '" '
        + 'class="p-1 rounded ' + (cls || 'text-gray-300 hover:text-primary') + '">'
        + '<i data-lucide="' + icon + '" class="w-4 h-4"></i></button>';
    }
    return '<div class="flex flex-wrap items-start gap-2 px-4 py-2 border-t border-gray-50 hover:bg-gray-50">'
      + '<span class="w-6 text-xs text-gray-400 text-center pt-1">' + (isText ? '—' : (i + 1)) + '</span>'
      + '<span class="w-16 font-mono text-xs text-primary pt-1">' + esc(s(it.item_code)) + '</span>'
      + '<span class="flex-1 min-w-[14rem] text-sm text-gray-700">' + esc(s(it.statement_th))
      + (s(it.section) ? '<span class="block text-xs text-gray-400">' + esc(s(it.section)) + '</span>' : '')
      + '</span>'
      + '<span class="pt-0.5">' + (isText
        ? badge('ข้อความ', 'bg-sky-100 text-sky-700')
        : badge('1–' + scaleMax, 'bg-gray-100 text-gray-600')) + '</span>'
      + '<span class="flex items-center whitespace-nowrap">'
      + b("evalDimItem('" + dim + "','evalMoveItem'," + it.__rowIndex + ",-1)", 'chevron-up', 'เลื่อนขึ้น', '', isText || i === 0)
      + b("evalDimItem('" + dim + "','evalMoveItem'," + it.__rowIndex + ",1)", 'chevron-down', 'เลื่อนลง', '', isText || i >= n - 1)
      + b("evalDimItem('" + dim + "','evalEditItem'," + it.__rowIndex + ")", 'pencil', 'แก้ไขข้อคำถาม')
      + b("evalDimItem('" + dim + "','evalDeleteItem'," + it.__rowIndex + ")", 'trash-2', 'ลบข้อคำถาม', 'text-gray-300 hover:text-red-600')
      + '</span></div>';
  }

  function dimensionBlock(d, dim, formCode) {
    var key = SET_FIELD[dim[0]];
    var cur = s(d[key]);
    var list = setsOf(dim[0]).filter(function (x) {
      return s(x.status) !== 'เลิกใช้' || s(x.set_code) === cur;
    });
    var opts = [['', '— ไม่ใช้ด้านนี้ —']].concat(list.map(function (x) {
      return [s(x.set_code), setLabel(x)];
    }));
    var set = setByCode(cur);
    var items = cur ? itemsOf(cur) : [];
    var rated = items.filter(function (x) { return s(x.input_type) !== 'text'; });
    var scaleMax = parseInt(s(set && set.scale_max), 10) || 5;
    var shared = setUsedByOthers(cur, formCode);
    // จำสถานะกาง/พับของการ์ดไว้ ถ้าหน้าหลักมีตัวช่วยนี้
    var open = !!cur && typeof detailsOpen === 'function' && detailsOpen('evDim_' + dim[0]) !== '';

    function tool(fn, icon, title, cls) {
      return '<button onclick="' + fn + '" title="' + title + '" '
        + 'class="p-1.5 rounded-lg ' + (cls || 'text-gray-400 hover:text-primary hover:bg-surface') + '">'
        + '<i data-lucide="' + icon + '" class="w-4 h-4"></i></button>';
    }

    var head = '<div class="flex flex-wrap items-end gap-3 px-4 py-3">'
      + '<div class="flex-1 min-w-[14rem]">'
      + '<p class="text-sm font-medium text-gray-800 flex items-center gap-2">'
      + '<i data-lucide="' + dim[2] + '" class="w-4 h-4 text-primary"></i>' + esc(dim[1]) + '</p>'
      + '<p class="text-xs text-gray-500 mt-0.5">' + esc(dim[3]) + '</p></div>'
      + selectHTML({ value: cur, on: "evalDraftR('" + key + "',this.value)", options: opts, width: 'min-w-[18rem]' })
      + '<div class="flex items-center gap-0.5">'
      + tool("evalDimNewSet('" + dim[0] + "')", 'plus', 'สร้างชุดข้อคำถามใหม่สำหรับด้านนี้')
      + (cur ? tool("evalDimEditSet('" + dim[0] + "')", 'settings', 'แก้ชื่อและค่าของชุดนี้') : '')
      + (cur ? tool("evalDimDeleteSet('" + dim[0] + "')", 'trash-2', 'ลบชุดนี้ทั้งชุด', 'text-gray-400 hover:text-red-600 hover:bg-red-50') : '')
      + '</div>'
      + '<div class="w-20 text-right text-sm ' + (cur ? 'text-emerald-600' : 'text-gray-300') + '">'
      + (cur ? rated.length + ' ข้อ' : 'ไม่ใช้') + '</div></div>';

    if (!cur) return '<div class="border-t border-gray-50">' + head + '</div>';

    var body = '<div class="pb-3">'
      + (shared.length
        ? '<div class="mx-4 mb-2 bg-amber-50 border border-amber-200 rounded-xl p-3">'
        + '<p class="text-xs text-amber-800"><i data-lucide="alert-triangle" class="w-3.5 h-3.5 inline"></i> '
        + 'ชุดนี้ใช้ร่วมกับอีก ' + shared.length + ' รายวิชา — แก้ข้อคำถามที่นี่จะมีผลกับวิชาเหล่านั้นด้วย</p>'
        + '<p class="text-xs text-amber-700 mt-0.5">' + esc(shared.slice(0, 4).map(function (x) { return s(x.subject_name); }).join(' · '))
        + (shared.length > 4 ? ' และอีก ' + (shared.length - 4) + ' วิชา' : '') + '</p>'
        + '<button onclick="evalDimForkSet(\'' + dim[0] + '\')" class="mt-2 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs hover:bg-amber-100">'
        + 'ทำสำเนาชุดนี้ให้วิชานี้ใช้เอง แล้วค่อยแก้</button></div>'
        : '')
      + (items.length
        ? '<div class="border-t border-gray-100">'
        + items.map(function (it, i) {
          var idx = s(it.input_type) === 'text' ? -1 : rated.indexOf(it);
          return itemRowHTML(dim[0], it, idx, rated.length, scaleMax);
        }).join('') + '</div>'
        : '<p class="px-4 py-6 text-center text-sm text-gray-400 border-t border-gray-100">ชุดนี้ยังไม่มีข้อคำถาม</p>')
      + '<div class="px-4 pt-3 flex flex-wrap gap-2">'
      + btn("evalDimItem('" + dim[0] + "','evalAddItem')", 'plus', 'เพิ่มข้อคำถาม',
        'border border-primary text-primary bg-white hover:bg-primaryLight')
      + btn("evalDimPickFromBank('" + dim[0] + "')", 'library', 'เพิ่มจากคลังข้อคำถาม',
        'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + '</div></div>';

    return '<details id="evDim_' + dim[0] + '"' + (open ? ' open' : '')
      + ' ontoggle="rememberDetails(this)" class="border-t border-gray-50">'
      + '<summary class="cursor-pointer select-none list-none">' + head
      + '<p class="px-4 pb-2 -mt-1 text-xs text-primary">'
      + '<i data-lucide="chevron-down" class="w-3.5 h-3.5 inline"></i> ดู/แก้ข้อคำถามทั้ง ' + items.length + ' ข้อ</p>'
      + '</summary>' + body + '</details>';
  }

  /* ทำสำเนาชุดให้วิชานี้ใช้เอง — ไม่ไปแตะวิชาอื่นที่ใช้ชุดเดิมอยู่ */
  window.evalDimForkSet = async function (dim) {
    var st = state(), d = st.draft;
    if (!d) return;
    var src = setByCode(d[SET_FIELD[dim]]);
    if (!src) return;
    var f = formByCode(st.form);
    var name = s(src.set_name) + ' — ' + (s(f && f.subject_code) || 'เฉพาะวิชานี้');
    if (!confirm('ทำสำเนาชุด "' + s(src.set_name) + '" ให้วิชานี้ใช้เองใช่หรือไม่\n\n'
      + 'ชุดใหม่ชื่อ "' + name + '" คัดลอกข้อคำถามมาให้ครบ แล้วแก้ได้โดยไม่กระทบวิชาอื่น')) return;

    var code = newSetCode(dim);
    var r = await GSheetDB.create({
      type: 'eval_itemset', set_code: code, set_name: name, dimension: dim,
      course_type: s(src.course_type), scale_max: s(src.scale_max) || '5',
      is_default: '', status: 'ใช้งาน', sort_order: itemsets().length + 1,
      note: 'สำเนาจาก ' + s(src.set_code), updated_by: who()
    }, { noRefresh: true });
    if (!r || !r.isOk) { showToast('ทำสำเนาไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }

    var items = itemsOf(src.set_code);
    for (var i = 0; i < items.length; i++) {
      await GSheetDB.create({
        type: 'eval_item', set_code: code, item_code: s(items[i].item_code),
        section: s(items[i].section), statement_th: s(items[i].statement_th),
        input_type: s(items[i].input_type) || 'rating', sort_order: num(items[i].sort_order) || (i + 1),
        status: 'ใช้งาน', updated_by: who()
      }, { noRefresh: i < items.length - 1 });
    }
    d[SET_FIELD[dim]] = code;
    showToast('ทำสำเนาแล้ว ' + items.length + ' ข้อ — แก้ได้เลย ไม่กระทบวิชาอื่น');
    renderCurrentPage();
  };

  /* หยิบข้อคำถามจากชุดอื่นในคลังมาต่อท้ายชุดนี้ */
  window.evalDimPickFromBank = function (dim) {
    var st = state(), d = st.draft;
    if (!d) return;
    var cur = s(d[SET_FIELD[dim]]);
    if (!cur) { showToast('ยังไม่ได้เลือกชุดข้อคำถามของด้านนี้', 'error'); return; }

    var have = {};
    itemsOf(cur).forEach(function (x) { have[normStatement(x.statement_th)] = 1; });

    var pool = [];
    setsOf(dim).forEach(function (x) {
      if (s(x.set_code) === cur) return;
      itemsOf(x.set_code).forEach(function (it) {
        pool.push({ set: x, item: it, dup: !!have[normStatement(it.statement_th)] });
      });
    });
    APP._evalPick = pool;

    if (!pool.length) {
      showModal('เพิ่มจากคลังข้อคำถาม',
        '<p class="text-sm text-gray-600">ยังไม่มีชุดข้อคำถามอื่นในด้าน "'
        + esc(DIM_NAME[dim] || dim) + '" ให้หยิบมาใช้</p>'
        + '<p class="text-xs text-gray-500 mt-2">สร้างชุดใหม่หรือทำสำเนาชุดเดิมไว้ก่อน แล้วค่อยกลับมาหยิบข้ามชุดได้</p>',
        null, 'max-w-lg');
      return;
    }

    var bySet = {};
    pool.forEach(function (p, i) { (bySet[s(p.set.set_code)] = bySet[s(p.set.set_code)] || []).push(i); });

    var html = '<p class="text-sm text-gray-600 mb-2">เลือกข้อคำถามจากชุดอื่นในด้าน '
      + '<b>' + esc(DIM_NAME[dim] || dim) + '</b> มาต่อท้ายชุดที่ใช้อยู่</p>'
      + '<p class="text-xs text-gray-500 mb-3">ข้อที่ข้อความซ้ำกับของเดิมจะทำเครื่องหมายไว้ และไม่ติ๊กให้อัตโนมัติ</p>'
      + '<div class="flex gap-2 mb-2">'
      + '<button type="button" onclick="document.querySelectorAll(\'.ev-pick:not([data-dup])\').forEach(function(c){c.checked=true})" class="text-xs text-primary hover:underline">เลือกที่ไม่ซ้ำทั้งหมด</button>'
      + '<button type="button" onclick="document.querySelectorAll(\'.ev-pick\').forEach(function(c){c.checked=false})" class="text-xs text-gray-500 hover:underline">ไม่เลือกเลย</button>'
      + '</div>'
      + '<div class="border border-gray-100 rounded-xl overflow-auto" style="max-height:360px">'
      + Object.keys(bySet).map(function (code) {
        var set = setByCode(code);
        return '<p class="px-3 py-1.5 bg-surface text-xs font-semibold text-gray-600 sticky top-0">'
          + esc(s(set && set.set_name) || code) + '</p>'
          + bySet[code].map(function (i) {
            var p = pool[i];
            return '<label class="flex items-start gap-3 px-3 py-2 border-t border-gray-50 hover:bg-gray-50 cursor-pointer">'
              + '<input type="checkbox" class="ev-pick mt-1 rounded" value="' + i + '"' + (p.dup ? ' data-dup="1"' : '') + '>'
              + '<span class="flex-1"><span class="block text-sm text-gray-800">' + esc(s(p.item.statement_th)) + '</span>'
              + '<span class="block text-xs text-gray-400 font-mono">' + esc(s(p.item.item_code))
              + (s(p.item.section) ? ' · ' + esc(s(p.item.section)) : '') + '</span></span>'
              + (p.dup ? badge('ซ้ำกับของเดิม', 'bg-amber-100 text-amber-700') : '')
              + '</label>';
          }).join('');
      }).join('')
      + '</div>';

    showModal('เพิ่มจากคลังข้อคำถาม', html, function () { return window.evalDimDoPick(dim); }, 'max-w-2xl');
  };

  // เทียบข้อความแบบตัดเลขข้อนำหน้าและช่องว่างซ้ำ จะได้รู้ว่าซ้ำของเดิมหรือไม่
  function normStatement(v) {
    return s(v).replace(/^\d+(\.\d+)*\.?\s*/, '').replace(/\s+/g, ' ').toLowerCase();
  }

  window.evalDimDoPick = async function (dim) {
    var st = state(), d = st.draft;
    var pool = APP._evalPick || [];
    if (!d || !pool.length) return;
    var cur = s(d[SET_FIELD[dim]]);
    var picked = [];
    document.querySelectorAll('.ev-pick').forEach(function (c) { if (c.checked) picked.push(pool[num(c.value)]); });
    if (!picked.length) { showToast('ยังไม่ได้เลือกข้อคำถาม', 'error'); return; }

    var exist = itemsOf(cur);
    var codes = {};
    exist.forEach(function (x) { codes[s(x.item_code)] = 1; });
    var last = exist.filter(function (x) { return s(x.input_type) !== 'text'; }).length;

    var ok = 0;
    for (var i = 0; i < picked.length; i++) {
      var it = picked[i].item;
      var isText = s(it.input_type) === 'text';
      // รหัสข้อซ้ำในชุดเดียวกันไม่ได้ ต่อท้ายด้วยเลขให้อัตโนมัติ
      var code = s(it.item_code), base = code, k = 2;
      while (codes[code]) { code = base + '-' + k; k++; }
      codes[code] = 1;
      if (!isText) last++;
      var r = await GSheetDB.create({
        type: 'eval_item', set_code: cur, item_code: code,
        section: s(it.section), statement_th: s(it.statement_th),
        input_type: isText ? 'text' : 'rating',
        sort_order: isText ? 99 : last, status: 'ใช้งาน', updated_by: who()
      }, { noRefresh: i < picked.length - 1 });
      if (r && r.isOk) ok++;
    }
    APP._evalPick = null;
    closeModal();
    showToast('เพิ่มข้อคำถามแล้ว ' + ok + ' ข้อ');
    renderCurrentPage();
  };

  /* ================================================================
     ส่วนหัวของแบบประเมิน
     ชื่อแบบ · คำชี้แจง · หัวข้อการประเมินที่เพิ่ม/แก้/ลบ/เลื่อนได้
     ================================================================ */
  var HEAD_POS = [['top', 'ส่วนหัวของแบบประเมิน (บนสุด)']].concat(
    DIMS.map(function (d) { return [d[0], 'ก่อนด้าน ' + d[1]]; }));
  function headPosLabel(p) {
    var x = HEAD_POS.filter(function (h) { return h[0] === s(p); })[0];
    return x ? x[1] : s(p);
  }

  function headingsOf(code) {
    var c = s(code);
    return get('eval_heading').filter(function (h) { return s(h.form_code) === c; })
      .sort(function (a, b) { return num(a.sort_order) - num(b.sort_order); });
  }

  function headerCard(f, d) {
    var rows = (d.headings || []).map(function (h, i) {
      return '<div class="flex flex-wrap items-start gap-2 px-4 py-2 border-t border-gray-50">'
        + '<span class="w-6 text-xs text-gray-400 text-center pt-1">' + (i + 1) + '</span>'
        + '<span class="flex-1 min-w-[14rem]"><span class="block text-sm font-medium text-gray-800">' + esc(h.title) + '</span>'
        + (h.note ? '<span class="block text-xs text-gray-500">' + esc(h.note) + '</span>' : '')
        + '<span class="block text-xs text-gray-400">' + esc(headPosLabel(h.position)) + '</span></span>'
        + '<span class="flex items-center whitespace-nowrap">'
        + (i > 0 ? '<button onclick="evalHeadMove(' + i + ',-1)" class="p-1 rounded text-gray-300 hover:text-primary" title="เลื่อนขึ้น"><i data-lucide="chevron-up" class="w-4 h-4"></i></button>' : '<span class="inline-block w-6"></span>')
        + (i < d.headings.length - 1 ? '<button onclick="evalHeadMove(' + i + ',1)" class="p-1 rounded text-gray-300 hover:text-primary" title="เลื่อนลง"><i data-lucide="chevron-down" class="w-4 h-4"></i></button>' : '<span class="inline-block w-6"></span>')
        + '<button onclick="evalHeadEdit(' + i + ')" class="p-1 rounded text-gray-300 hover:text-primary" title="แก้ไขหัวข้อ"><i data-lucide="pencil" class="w-4 h-4"></i></button>'
        + '<button onclick="evalHeadDelete(' + i + ')" class="p-1 rounded text-gray-300 hover:text-red-600" title="ลบหัวข้อ"><i data-lucide="trash-2" class="w-4 h-4"></i></button>'
        + '</span></div>';
    }).join('');

    return '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden mb-4">'
      + '<div class="px-4 py-3 border-b border-gray-100">'
      + '<p class="font-semibold text-gray-800 text-sm">ส่วนหัวของแบบประเมิน</p>'
      + '<p class="text-xs text-gray-500 mt-0.5">ข้อความที่นักศึกษาเห็นก่อนเริ่มตอบ</p></div>'
      + '<div class="p-4 space-y-3">'
      + '<div><label class="block text-xs font-medium text-gray-600 mb-1">ชื่อแบบประเมิน</label>'
      + '<input value="' + esc(d.header_title) + '" onchange="evalDraft(\'header_title\',this.value)" '
      + 'placeholder="' + esc('แบบประเมินรายวิชา ' + s(f.subject_name)) + '" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm">'
      + '<p class="text-xs text-gray-400 mt-1">เว้นว่างไว้ ระบบจะใช้ชื่อรายวิชาแทน</p></div>'
      + '<div><label class="block text-xs font-medium text-gray-600 mb-1">คำชี้แจง</label>'
      + '<textarea rows="3" onchange="evalDraft(\'header_note\',this.value)" '
      + 'placeholder="เช่น ขอความร่วมมือนักศึกษาตอบตามความเป็นจริง คำตอบไม่ผูกกับชื่อผู้ตอบ" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm">' + esc(d.header_note) + '</textarea></div>'
      + '</div>'
      + '<div class="px-4 py-2 border-t border-gray-100 flex items-center justify-between">'
      + '<p class="text-sm font-semibold text-gray-700">หัวข้อการประเมิน '
      + '<span class="font-normal text-gray-400">(' + (d.headings || []).length + ')</span></p>'
      + '<button onclick="evalHeadAdd()" class="px-3 py-1.5 rounded-lg bg-primary text-white text-xs hover:bg-primaryDark inline-flex items-center gap-1">'
      + '<i data-lucide="plus" class="w-3.5 h-3.5"></i>เพิ่มหัวข้อ</button></div>'
      + (rows || '<p class="px-4 py-4 text-center text-sm text-gray-400 border-t border-gray-50">ยังไม่มีหัวข้อเพิ่มเติม — ใส่ได้ถ้าต้องการคั่นแบบประเมินเป็นส่วน ๆ</p>')
      + '</div>';
  }

  function headFormHTML(v) {
    v = v || { position: 'top', title: '', note: '' };
    return '<form id="evalHeadForm" class="space-y-3">'
      + '<div><label class="block text-xs text-gray-600 mb-1">หัวข้อ *</label>'
      + '<input name="title" required value="' + esc(v.title) + '" placeholder="เช่น ส่วนที่ 2 การประเมินอาจารย์ผู้สอน" '
      + 'class="w-full border rounded-xl px-3 py-2 text-sm"></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">คำอธิบายใต้หัวข้อ (ถ้ามี)</label>'
      + '<textarea name="note" rows="2" class="w-full border rounded-xl px-3 py-2 text-sm">' + esc(v.note) + '</textarea></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">แสดงตรงไหน</label>'
      + '<select name="position" class="w-full border rounded-xl px-3 py-2 text-sm">'
      + HEAD_POS.map(function (p) {
        return '<option value="' + p[0] + '"' + (s(v.position) === p[0] ? ' selected' : '') + '>' + esc(p[1]) + '</option>';
      }).join('') + '</select></div>'
      + '</form>';
  }
  function readHeadForm() {
    var f = document.getElementById('evalHeadForm');
    if (!f) return null;
    var title = s(f.title.value);
    if (!title) { showToast('กรุณากรอกหัวข้อ', 'error'); return null; }
    return { title: title, note: s(f.note.value), position: f.position.value };
  }

  window.evalHeadAdd = function () {
    showModal('เพิ่มหัวข้อการประเมิน', headFormHTML(null),
      function () { return window.evalHeadSave(-1); }, 'max-w-xl');
  };
  window.evalHeadEdit = function (i) {
    var d = state().draft; if (!d) return;
    var h = (d.headings || [])[i]; if (!h) return;
    showModal('แก้ไขหัวข้อการประเมิน', headFormHTML(h),
      function () { return window.evalHeadSave(i); }, 'max-w-xl');
  };
  window.evalHeadSave = function (i) {
    var d = state().draft; if (!d) return;
    var v = readHeadForm(); if (!v) return;
    if (!d.headings) d.headings = [];
    if (i < 0) d.headings.push(v); else d.headings[i] = Object.assign({}, d.headings[i], v);
    closeModal();
    renderCurrentPage();
  };
  window.evalHeadDelete = function (i) {
    var d = state().draft; if (!d) return;
    var h = (d.headings || [])[i]; if (!h) return;
    if (!confirm('ลบหัวข้อ "' + h.title + '" ใช่หรือไม่')) return;
    d.headings.splice(i, 1);
    renderCurrentPage();
  };
  window.evalHeadMove = function (i, dir) {
    var d = state().draft; if (!d || !d.headings) return;
    var j = i + dir;
    if (j < 0 || j >= d.headings.length) return;
    var tmp = d.headings[i]; d.headings[i] = d.headings[j]; d.headings[j] = tmp;
    renderCurrentPage();
  };

  function formEditor(f) {
    var d = draftOf(f);

    var dimRows = DIMS.map(function (dim) {
      return dimensionBlock(d, dim, s(f.form_code));
    }).join('');

    var teacherBox = s(d.set_teacher)
      ? targetBox('teacher', 'อาจารย์ผู้สอนที่ถูกประเมิน',
        ((d.groups || []).length
          ? 'ชื่อที่มีป้ายกลุ่ม จะให้เฉพาะนักศึกษาในกลุ่มนั้นประเมิน ส่วนชื่อที่ไม่มีป้าย ทุกคนประเมิน · คนละ '
          : 'นักศึกษาจะได้ประเมินอาจารย์ทุกคนในรายการนี้ คนละ ') + countRating(d.set_teacher) + ' ข้อ',
        d.teachers, 'evalTeacherList', teacherOptions(),
        '<button onclick="evalPullMko(\'' + esc(s(f.subject_code)) + '\',\'' + esc(s(f.academic_year)) + '\',\'' + esc(s(f.semester)) + '\')"'
        + ' class="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-700 text-xs hover:bg-gray-50 inline-flex items-center gap-1 whitespace-nowrap"'
        + ' title="ดึง 4.1 อาจารย์ผู้รับผิดชอบรายวิชา และ 4.2 อาจารย์ผู้สอน (รวมอาจารย์พิเศษ) จากหมวดที่ 1 ของ มคอ. รายวิชานี้">'
        + '<i data-lucide="download" class="w-3.5 h-3.5"></i>ดึงรายชื่อจาก มคอ.</button>')
      : '';
    var siteBox = s(d.set_site)
      ? targetBox('site', 'แหล่งฝึกภาคปฏิบัติ',
        'นักศึกษาจะได้ประเมินแหล่งฝึกทุกแห่งในรายการนี้ แห่งละ ' + countRating(d.set_site) + ' ข้อ',
        d.sites, '', null)
      : '';

    /* จำนวนข้อที่ "นักศึกษาหนึ่งคน" ต้องตอบ
       วิชาที่แบ่งกลุ่ม แต่ละคนประเมินเฉพาะอาจารย์ของกลุ่มตัวเอง
       จึงนับอาจารย์ที่ไม่ผูกกลุ่ม บวกกับกลุ่มที่มีอาจารย์มากที่สุด */
    var freeT = d.teachers.filter(function (t) { return !s(t.group); }).length;
    var perG = {};
    d.teachers.forEach(function (t) { if (s(t.group)) perG[s(t.group)] = (perG[s(t.group)] || 0) + 1; });
    var maxG = Object.keys(perG).reduce(function (m, k) { return Math.max(m, perG[k]); }, 0);
    var totalItems = (s(d.set_course) ? countRating(d.set_course) : 0)
      + (s(d.set_teacher) ? countRating(d.set_teacher) * (freeT + maxG) : 0)
      + (s(d.set_site) ? countRating(d.set_site) * d.sites.length : 0)
      + (s(d.set_engage) ? countRating(d.set_engage) : 0);

    return '<div class="flex flex-wrap items-center justify-between gap-3 mb-4">'
      + '<div><button onclick="evalBackToList()" class="text-sm text-gray-500 hover:text-primary inline-flex items-center gap-1 mb-1">'
      + '<i data-lucide="arrow-left" class="w-4 h-4"></i>กลับไปรายการแบบประเมิน</button>'
      + '<h2 class="text-xl font-bold text-gray-800">' + esc(s(f.subject_name)) + '</h2>'
      + '<p class="text-sm text-gray-500">' + esc(s(f.subject_code)) + ' · ปีการศึกษา ' + esc(s(f.academic_year))
      + ' ภาค ' + esc(s(f.semester)) + ' · ชั้นปีที่ ' + esc(s(f.year_level) || '-')
      + (s(f.batch) ? ' รุ่น ' + esc(s(f.batch)) : '') + ' · วิชา' + esc(s(f.course_type) || '-') + '</p></div>'
      + '<div class="flex flex-wrap gap-2">'
      + btn('evalPreviewForm()', 'eye', 'ดูตัวอย่างแบบประเมิน', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + btn('evalShowProgress(\'' + esc(s(f.form_code)) + '\')', 'users', 'อัตราการตอบ', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + btn('evalImportOpen()', 'upload', 'นำเข้าคำตอบจากไฟล์เดิม', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + btn('evalSaveForm()', 'save', 'บันทึกการตั้งค่า', 'bg-primary text-white hover:bg-primaryDark')
      + '</div></div>'

      + '<div class="ems-stepped">'
      // 1 ส่วนหัวของแบบประเมิน
      + evStep(1, 'ส่วนหัวของแบบประเมิน', 'ไม่บังคับ · ข้อความชี้แจงที่นักศึกษาจะเห็นก่อนตอบ', headerCard(f, d), 'done')

      // 2 ด้านที่ประเมินและชุดข้อคำถาม
      + evStep(2, 'เลือกด้านที่ประเมินและชุดข้อคำถาม', 'ระบบใส่ชุดตั้งต้นให้แล้ว เปลี่ยนชุดหรือปรับข้อคำถามได้ · นักศึกษาหนึ่งคนตอบ ' + totalItems + ' ข้อ',
          '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden mb-4">'
      + '<div class="px-4 py-3 border-b border-gray-100 flex items-center justify-between">'
      + '<p class="font-semibold text-gray-800 text-sm">ด้านที่ประเมินและชุดข้อคำถาม</p>'
      + '<p class="text-xs text-gray-500">นักศึกษาหนึ่งคนตอบทั้งหมด <b class="text-primary">' + totalItems + '</b> ข้อ</p></div>'
      + dimRows + '</div>', 'active')

      // 3 ผู้ถูกประเมิน
      + evStep(3, 'ระบุอาจารย์ผู้สอนและแหล่งฝึกที่ถูกประเมิน',
          (s(d.set_teacher) && !d.teachers.length) || (s(d.set_site) && !d.sites.length)
            ? '<span class="text-amber-700">ยังระบุไม่ครบ — นักศึกษาจะไม่เห็นอาจารย์/แหล่งฝึกที่ไม่ได้ใส่</span>'
            : 'เพิ่มชื่อให้ครบทุกคน/ทุกแห่ง · วิชาปฏิบัติแบ่งกลุ่มนักศึกษาตามอาจารย์นิเทศได้',
          (teacherBox || siteBox
            ? '<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-4">' + teacherBox + siteBox + '</div>'
            : '<p class="text-sm text-gray-500 mb-4">แบบประเมินนี้ไม่มีด้านอาจารย์ผู้สอนหรือแหล่งฝึก — ข้ามขั้นนี้ได้</p>')
          // กลุ่มย่อย — เฉพาะวิชาที่มีภาคปฏิบัติและมีการประเมินอาจารย์
          + (s(d.set_teacher) && hasPracticum(d.course_type || f.course_type) ? groupBox(f, d) : ''),
          (s(d.set_teacher) && !d.teachers.length) || (s(d.set_site) && !d.sites.length) ? 'active' : 'done')

      // 4 ช่วงเวลาและสถานะ
      + evStep(4, 'กำหนดช่วงเวลาและเปิดให้ประเมิน', 'ตั้งสถานะเป็น "เปิด" เมื่อพร้อมให้นักศึกษาเห็นแบบประเมิน',
          '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
      + '<p class="font-semibold text-gray-800 text-sm mb-3">ช่วงเวลาเปิดให้ประเมิน</p>'
      + '<div class="flex flex-wrap items-end gap-3">'
      + selectHTML({
        label: 'สถานะ', icon: 'toggle-left', value: d.status, on: "evalDraftR('status',this.value)",
        options: [['ร่าง', 'ร่าง — ยังไม่ให้นักศึกษาเห็น'], ['เปิด', 'เปิด — ให้ประเมินได้'], ['ปิด', 'ปิด — หยุดรับคำตอบ']],
        width: 'min-w-[16rem]'
      })
      + '<div class="min-w-[10rem]"><label class="block text-xs font-medium text-gray-600 mb-1">เปิดวันที่</label>'
      + '<input type="date" value="' + esc(d.open_date) + '" onchange="evalDraft(\'open_date\',this.value)" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '<div class="min-w-[10rem]"><label class="block text-xs font-medium text-gray-600 mb-1">ปิดวันที่</label>'
      + '<input type="date" value="' + esc(d.close_date) + '" onchange="evalDraft(\'close_date\',this.value)" class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"></div>'
      + '</div>'
      + '<p class="text-xs text-gray-500 mt-2">เว้นวันที่ไว้ก็ได้ — ระบบยึด "สถานะ" เป็นหลักเสมอ</p>'
      + '</div>', d.status === 'เปิด' || d.status === 'ปิด' ? 'done' : 'active')

      // 5 การคำนวณและการเปิดเผยผล
      + evStep(5, 'การคำนวณและการเปิดเผยผล', 'ไม่บังคับ · ค่าตั้งต้นใช้ได้เลย', 
          '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
      + '<p class="font-semibold text-gray-800 text-sm mb-1">การคำนวณและการเปิดเผยผล</p>'
      + '<p class="text-xs text-gray-500 mb-3">ค่าเหล่านี้ใช้ตอนออกรายงาน — ตั้งต่างกันรายวิชาได้ ถ้าต้องการเทียบกับรายงานปีเก่า</p>'
      + '<div class="flex flex-wrap items-end gap-3">'
      + selectHTML({
        label: 'ส่วนเบี่ยงเบนมาตรฐาน (SD)', icon: 'sigma', value: d.sd_mode, on: "evalDraft('sd_mode',this.value)",
        options: [['sample', 'STDEV — กลุ่มตัวอย่าง (n−1) ตามไฟล์เดิม'], ['population', 'STDEVP — ประชากร (n)']],
        width: 'min-w-[20rem]'
      })
      + selectHTML({
        label: 'ค่าเฉลี่ยรวมทุกด้าน', icon: 'calculator', value: d.mean_mode, on: "evalDraft('mean_mode',this.value)",
        options: [['item', 'ถ่วงน้ำหนักรายข้อ — ตรงกับรายงานเดิม'], ['dimension', 'เฉลี่ยของค่าเฉลี่ยรายด้าน — ทุกด้านน้ำหนักเท่ากัน']],
        width: 'min-w-[22rem]'
      })
      + selectHTML({
        label: 'ผู้ตอบขั้นต่ำก่อนเปิดเผยผล', icon: 'shield', value: d.min_respondents, on: "evalDraft('min_respondents',this.value)",
        options: [['1', '1 คน'], ['2', '2 คน'], ['3', '3 คน'], ['4', '4 คน'], ['5', '5 คน (แนะนำ)']],
        width: 'min-w-[14rem]'
      })
      + '</div>'
      + '<label class="flex items-start gap-2 text-sm text-gray-700 mt-3">'
      + '<input type="checkbox" class="rounded mt-0.5" onchange="evalDraftBool(\'show_comment_teacher\',this.checked)"'
      + (s(d.show_comment_teacher) ? ' checked' : '') + '>'
      + '<span>ให้อาจารย์เจ้าตัวอ่านข้อเสนอแนะปลายเปิดของตนเองได้'
      + '<span class="block text-xs text-gray-500">ยังไม่เปิดไว้ — ตอนนี้ข้อเสนอแนะอ่านได้เฉพาะผู้ดูแลระบบ เจ้าหน้าที่งานวิชาการ เจ้าหน้าที่งานทะเบียน และผู้บริหาร</span></span>'
      + '</label></div>', 'done', true)
      + '</div>'

      + '<div class="flex justify-end gap-2">'
      + btn('evalBackToList()', 'x', 'ยกเลิก', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
      + btn('evalSaveForm()', 'save', 'บันทึกการตั้งค่า', 'bg-primary text-white hover:bg-primaryDark')
      + '</div>';
  }

  window.evalSaveForm = async function (quiet) {
    var st = state(), d = st.draft;
    var f = formByCode(st.form);
    if (!f || !d) return;

    if (!s(d.set_course) && !s(d.set_teacher) && !s(d.set_site) && !s(d.set_engage)) {
      showToast('ต้องเลือกอย่างน้อยหนึ่งด้าน', 'error'); return;
    }
    if (d.status === 'เปิด') {
      if (s(d.set_teacher) && !d.teachers.length) { showToast('ยังไม่ได้ระบุอาจารย์ผู้สอน — เปิดให้ประเมินไม่ได้', 'error'); return; }
      if (s(d.set_site) && !d.sites.length) { showToast('ยังไม่ได้ระบุแหล่งฝึก — เปิดให้ประเมินไม่ได้', 'error'); return; }
    }

    var r = await GSheetDB.update(Object.assign({}, f, {
      status: d.status, open_date: d.open_date, close_date: d.close_date,
      set_course: d.set_course, set_teacher: d.set_teacher,
      set_site: d.set_site, set_engage: d.set_engage,
      min_respondents: d.min_respondents, sd_mode: d.sd_mode, mean_mode: d.mean_mode,
      show_comment_teacher: d.show_comment_teacher,
      header_title: d.header_title, header_note: d.header_note, updated_by: who()
    }), { noRefresh: true });
    if (!r || !r.isOk) { showToast('บันทึกไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }

    // เป้าหมาย — เทียบของเดิมกับของใหม่ แล้วแก้เฉพาะส่วนที่ต่าง
    // อาจารย์คนเดียวอยู่ได้หลายกลุ่ม แถวจึงซ้ำชื่อได้ ต้องเทียบด้วยกลุ่มด้วย
    var want = [];
    if (s(d.set_teacher)) d.teachers.forEach(function (x, i) {
      want.push({ kind: 'teacher', name: x.name, ref: x.ref, group: s(x.group), order: i + 1 });
    });
    if (s(d.set_site)) d.sites.forEach(function (x, i) {
      want.push({ kind: 'site', name: x.name, ref: '', group: '', order: i + 1 });
    });

    var have = targetsOf(st.form);
    var keep = {};
    for (var i = 0; i < want.length; i++) {
      var w = want[i];
      var hit = have.find(function (t) {
        return !keep[t.__rowIndex] && s(t.target_kind) === w.kind
          && s(t.target_name) === w.name && s(t.group_name) === w.group;
      });
      if (hit) {
        keep[hit.__rowIndex] = 1;
        if (num(hit.sort_order) !== w.order) {
          await GSheetDB.update(Object.assign({}, hit, { sort_order: w.order }), { noRefresh: true });
        }
      } else {
        await GSheetDB.create({
          type: 'eval_target', form_code: st.form, target_kind: w.kind,
          target_name: w.name, target_ref: w.ref, group_name: w.group, sort_order: w.order,
          status: 'ใช้งาน', updated_by: who()
        }, { noRefresh: true });
      }
    }
    for (var j = 0; j < have.length; j++) {
      if (!keep[have[j].__rowIndex]) await GSheetDB.delete(have[j], { noRefresh: true });
    }

    /* หัวข้อการประเมิน — เทียบของเดิมกับของใหม่แล้วแก้เฉพาะที่ต่าง
       แถวที่หายไปจากรายการถือว่าถูกลบ */
    var haveH = headingsOf(st.form), keepH = {};
    for (var hi = 0; hi < (d.headings || []).length; hi++) {
      var h = d.headings[hi];
      var row = h.id ? haveH.filter(function (x) { return String(x.__rowIndex) === String(h.id); })[0] : null;
      var payload = {
        type: 'eval_heading', form_code: st.form, position: h.position || 'top',
        title: h.title, note: h.note || '', sort_order: hi + 1, updated_by: who()
      };
      if (row) {
        keepH[row.__rowIndex] = 1;
        await GSheetDB.update(Object.assign({}, row, payload), { noRefresh: true });
      } else {
        await GSheetDB.create(payload, { noRefresh: true });
      }
    }
    for (var hj = 0; hj < haveH.length; hj++) {
      if (!keepH[haveH[hj].__rowIndex]) await GSheetDB.delete(haveH[hj], { noRefresh: true });
    }

    /* กลุ่มย่อย — เทียบของเดิมกับของใหม่ด้วยชื่อกลุ่ม
       กลุ่มที่หายไปจากรายการถือว่าถูกลบ พร้อมอาจารย์ของกลุ่มนั้นที่ถูกลบไปแล้วข้างบน */
    var haveG = groupsOf(st.form), keepG = {};
    for (var gi = 0; gi < (d.groups || []).length; gi++) {
      var g = d.groups[gi];
      var gRow = g.id ? haveG.filter(function (x) { return String(x.__rowIndex) === String(g.id); })[0] : null;
      if (!gRow) gRow = haveG.filter(function (x) { return s(x.group_name) === s(g.name) && !keepG[x.__rowIndex]; })[0];
      var gPayload = {
        type: 'eval_group', form_code: st.form, group_name: s(g.name),
        students: (g.students || []).join(','), site_name: s(g.site_name),
        ward: s(g.ward), note: s(g.note), sort_order: gi + 1,
        status: 'ใช้งาน', updated_by: who()
      };
      if (gRow) {
        keepG[gRow.__rowIndex] = 1;
        await GSheetDB.update(Object.assign({}, gRow, gPayload), { noRefresh: true });
      } else {
        await GSheetDB.create(gPayload, { noRefresh: true });
      }
    }
    for (var gj = 0; gj < haveG.length; gj++) {
      if (!keepG[haveG[gj].__rowIndex]) await GSheetDB.delete(haveG[gj], { noRefresh: true });
    }

    await GSheetDB.refreshTab('eval_form');
    await GSheetDB.refreshTab('eval_target');
    await GSheetDB.refreshTab('eval_group');
    await GSheetDB.refreshTab('eval_heading');
    st.draft = null;
    if (!quiet) { showToast('บันทึกการตั้งค่าแล้ว'); renderCurrentPage(); }
  };

  /* ================================================================
     ชุด F2 — นักศึกษาตอบแบบประเมิน และการติดตามอัตราการตอบ
     ชุด F3 — รายงานผลประเมิน
     ชุด F4 — นำเข้าคำตอบจากไฟล์เดิม และส่งออกรายงาน
     ================================================================ */

  function sbc() { return GSheetDB.client(); }
  async function rpc(name, args) {
    var r = await sbc().rpc(name, args || {});
    if (r.error) throw new Error(r.error.message || String(r.error));
    return r.data;
  }
  function fx(v, d) { var x = parseFloat(v); return isFinite(x) ? x.toFixed(d == null ? 2 : d) : '-'; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /* เกณฑ์แปลผลค่าเฉลี่ยมาตรวัด 5 ระดับ
     ใช้ช่วงมาตรฐานที่รายงานประกันคุณภาพใช้กันทั่วไป */
  var BANDS = [
    [4.51, 'มากที่สุด', 'bg-emerald-100 text-emerald-700'],
    [3.51, 'มาก', 'bg-sky-100 text-sky-700'],
    [2.51, 'ปานกลาง', 'bg-amber-100 text-amber-700'],
    [1.51, 'น้อย', 'bg-orange-100 text-orange-700'],
    [0, 'น้อยที่สุด', 'bg-red-100 text-red-700']
  ];
  function bandOf(m) {
    var x = parseFloat(m);
    if (!isFinite(x)) return ['', '-', 'bg-gray-100 text-gray-500'];
    for (var i = 0; i < BANDS.length; i++) if (x >= BANDS[i][0]) return BANDS[i];
    return BANDS[BANDS.length - 1];
  }
  function bandBadge(m) { var b = bandOf(m); return badge(b[1], b[2]); }

  function loadingBox(msg) {
    return '<div class="bg-white rounded-2xl border border-blue-100 p-8 text-center">'
      + '<i data-lucide="loader" class="w-8 h-8 mx-auto mb-2 text-gray-300"></i>'
      + '<p class="text-gray-500 text-sm">' + esc(msg || 'กำลังโหลดข้อมูล…') + '</p></div>';
  }
  function warnBox(msg, hint) {
    return '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center">'
      + '<i data-lucide="alert-triangle" class="w-8 h-8 mx-auto mb-2 text-amber-500"></i>'
      + '<p class="text-sm text-amber-800">' + esc(msg) + '</p>'
      + (hint ? '<p class="text-xs text-amber-700 mt-1">' + esc(hint) + '</p>' : '') + '</div>';
  }

  /* ================================================================
     F2 — หน้านักศึกษาตอบแบบประเมิน
     ================================================================ */
  function myStudent() { return (APP.currentUser && APP.currentUser.data) || null; }

  // รายวิชานี้เป็นของนักศึกษาคนนี้หรือไม่ — ใช้กฎเดียวกับเมนูรายวิชาที่เปิดสอน
  function ownsForm(stu, f) {
    if (!stu) return false;
    if (typeof studentOwnsSubject === 'function') return studentOwnsSubject(stu, f);
    return !!s(f.batch) && s(f.batch) === s(stu.batch);
  }
  function formOpenNow(f) {
    if (s(f.status) !== 'เปิด') return false;
    var d = today();
    if (s(f.open_date) && s(f.open_date) > d) return false;
    if (s(f.close_date) && s(f.close_date) < d) return false;
    return true;
  }

  // ช่องกรอกทั้งหมดของแบบประเมินหนึ่ง แยกเป็นกล่องตามด้านและตามเป้าหมาย
  function answerBlocks(f) {
    var out = [];
    if (s(f.set_course)) out.push({ dim: 'course', set: s(f.set_course), kind: '', name: '', title: DIM_NAME.course });
    // อาจารย์ที่ผูกกับกลุ่มย่อย จะขึ้นให้เฉพาะนักศึกษาในกลุ่มนั้น
    // ที่ไม่ได้ผูกกลุ่ม (ช่อง group_name ว่าง) ทุกคนในรายวิชายังประเมินเหมือนเดิม
    var myG = myGroupIn(f.form_code);
    if (s(f.set_teacher)) targetsOf(f.form_code, 'teacher').forEach(function (t) {
      var g = s(t.group_name);
      if (g && g !== myG) return;
      out.push({
        dim: 'teacher', set: s(f.set_teacher), kind: 'teacher', name: s(t.target_name), group: g,
        title: 'อาจารย์ผู้สอน — ' + s(t.target_name) + (g ? ' · ' + g : '')
      });
    });
    if (s(f.set_site)) targetsOf(f.form_code, 'site').forEach(function (t) {
      out.push({ dim: 'site', set: s(f.set_site), kind: 'site', name: s(t.target_name), title: 'แหล่งฝึกภาคปฏิบัติ — ' + s(t.target_name) });
    });
    if (s(f.set_engage)) out.push({ dim: 'engage', set: s(f.set_engage), kind: '', name: '', title: DIM_NAME.engage });
    return out;
  }
  function ansKey(b, item) { return b.dim + '\u0001' + b.name + '\u0001' + s(item.item_code); }
  function ratingCount(f) {
    return answerBlocks(f).reduce(function (t, b) { return t + countRating(b.set); }, 0);
  }

  function doPage() {
    var st = state();
    var stu = myStudent();
    if (!stu) return header('ประเมินรายวิชา', 'star', '')
      + warnBox('ยังไม่พบข้อมูลนักศึกษาของคุณในระบบ จึงยังแสดงแบบประเมินให้ไม่ได้', 'กรุณาติดต่องานทะเบียน');
    if (!st.myLoaded) { loadMyResponses(); return header('ประเมินรายวิชา', 'star', '') + loadingBox(); }
    if (st.myError) return header('ประเมินรายวิชา', 'star', '') + warnBox('โหลดข้อมูลไม่สำเร็จ', st.myError);
    if (st.doForm && formByCode(st.doForm)) return answerPage(formByCode(st.doForm));
    st.doForm = '';

    var list = forms().filter(function (f) { return ownsForm(stu, f) && (formOpenNow(f) || st.myResp[s(f.form_code)]); });
    var todo = [], done = [];
    list.forEach(function (f) {
      var r = st.myResp[s(f.form_code)];
      (r && r.status === 'ส่งแล้ว' ? done : todo).push(f);
    });

    function card(f, submitted) {
      var r = st.myResp[s(f.form_code)];
      var draft = r && r.status !== 'ส่งแล้ว';
      return '<button type="button" onclick="evalOpenAnswer(\'' + esc(s(f.form_code)) + '\')" '
        + 'class="card-stat text-left w-full bg-white rounded-2xl border '
        + (submitted ? 'border-gray-100' : 'border-emerald-200') + ' p-5 transition">'
        + '<div class="flex items-center justify-between mb-2">'
        + badge(submitted ? 'ประเมินแล้ว' : draft ? 'บันทึกร่างไว้' : 'รอประเมิน',
          submitted ? 'bg-gray-100 text-gray-600' : draft ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700')
        + '<span class="text-xs text-gray-400">ภาค ' + esc(s(f.semester)) + '/' + esc(s(f.academic_year)) + '</span></div>'
        + '<p class="font-bold text-gray-800">' + esc(s(f.subject_name)) + '</p>'
        + '<p class="text-xs font-mono text-gray-400 mt-0.5">' + esc(s(f.subject_code)) + '</p>'
        + '<p class="text-xs text-gray-500 mt-2">' + ratingCount(f) + ' ข้อ'
        + (s(f.close_date) ? ' · ปิดรับ ' + esc(s(f.close_date)) : '') + '</p></button>';
    }

    return header('ประเมินรายวิชา', 'star', 'แบบประเมินของรายวิชาที่คุณเรียนในภาคเรียนนี้')
      + (todo.length
        ? '<p class="font-semibold text-gray-700 mb-2">รอประเมิน (' + todo.length + ')</p>'
        + '<div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">' + todo.map(function (f) { return card(f, false); }).join('') + '</div>'
        : '<div class="bg-emerald-50 border border-emerald-100 rounded-2xl p-6 text-center mb-6">'
        + '<p class="text-emerald-700 text-sm">ตอนนี้ไม่มีแบบประเมินที่ต้องทำ</p></div>')
      + (done.length
        ? '<p class="font-semibold text-gray-700 mb-2">ประเมินแล้ว (' + done.length + ')</p>'
        + '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' + done.map(function (f) { return card(f, true); }).join('') + '</div>'
        : '');
  }

  async function loadMyResponses() {
    var st = state();
    if (st.myLoading) return;
    st.myLoading = true;
    try {
      var r = await sbc().from('eval_response')
        .select('form_code,status,response_key')
        .eq('student_id', s(myStudent().student_id));
      if (r.error) throw new Error(r.error.message);
      st.myResp = {};
      (r.data || []).forEach(function (x) { st.myResp[s(x.form_code)] = x; });
      // กลุ่มย่อยของตัวเอง — ตอบมาเฉพาะของคนที่ล็อกอิน ไม่เห็นรายชื่อเพื่อน
      try { st.myGroup = (await rpc('ems_eval_my_groups')) || {}; }
      catch (e2) { st.myGroup = {}; }
      st.myError = '';
    } catch (e) { st.myError = String(e.message || e); }
    st.myLoaded = true; st.myLoading = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  /* ───── ประตูกั้นผลการเรียน ─────
     ฐานข้อมูลเป็นผู้บังคับจริง (ems.grade_locked) หน้าเว็บมีหน้าที่อธิบายให้นักศึกษาเข้าใจ
     ว่าทำไมเกรดบางวิชาถึงยังไม่ขึ้น และกดไปทำแบบประเมินได้ทันที
     ไม่ใช่ปล่อยให้เห็นตารางว่างเปล่าแล้วเข้าใจว่าข้อมูลหาย */
  window.evalGateSubjects = async function () {
    var stu = myStudent();
    if (!stu) return [];
    var st = state();
    if (!st.myLoaded && !st.myLoading) { try { await loadMyResponses(); } catch (e) { return []; } }
    var mine = st.myResp || {};
    return forms().filter(function (f) {
      if (!ownsForm(stu, f) || !formOpenNow(f)) return false;
      var r = mine[s(f.form_code)];
      return !(r && r.status === 'ส่งแล้ว');
    }).map(function (f) {
      return {
        form_code: s(f.form_code), subject_code: s(f.subject_code), subject_name: s(f.subject_name),
        semester: s(f.semester), academic_year: s(f.academic_year), close_date: s(f.close_date)
      };
    });
  };
  // เปิดแบบประเมินจากหน้าอื่น เช่น ปุ่มในแถบแจ้งเตือนหน้าผลการเรียน
  window.evalGoTo = function (code) {
    state().doForm = s(code);
    if (typeof navigateTo === 'function') navigateTo('evalDo');
  };

  window.evalOpenAnswer = function (code) {
    var st = state();
    st.doForm = s(code); st.ans = {}; st.ansLoaded = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };
  window.evalBackToForms = function () {
    var st = state();
    st.doForm = ''; st.ans = {}; st.ansLoaded = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };

  function answerPage(f) {
    var st = state();
    var r = st.myResp[s(f.form_code)];
    var submitted = !!(r && r.status === 'ส่งแล้ว');
    if (r && !st.ansLoaded) { loadMyAnswers(r.response_key); return loadingBox('กำลังเรียกคำตอบที่บันทึกไว้…'); }
    if (!r) st.ansLoaded = true;

    var blocks = answerBlocks(f);
    var total = ratingCount(f);
    var answered = Object.keys(st.ans).filter(function (k) { return s(st.ans[k]) !== ''; }).length;

    /* วิชาที่แบ่งกลุ่มย่อย แต่ยังไม่มีชื่อเราอยู่ในกลุ่มไหนเลย
       ถ้าปล่อยผ่าน นักศึกษาจะไม่เห็นอาจารย์นิเทศของตัวเองแล้วนึกว่าระบบเสีย
       จึงบอกให้ชัดว่าต้องไปให้ใครแก้ */
    var myG = myGroupIn(f.form_code);
    if (isGrouped(f.form_code) && !myG) {
      return '<div class="mb-3"><button onclick="evalBackToForms()" class="text-sm text-gray-500 hover:text-primary inline-flex items-center gap-1">'
        + '<i data-lucide="arrow-left" class="w-4 h-4"></i>กลับไปรายการแบบประเมิน</button></div>'
        + warnBox('รายวิชานี้แบ่งนักศึกษาเป็นกลุ่มย่อย แต่ยังไม่พบชื่อของคุณในกลุ่มใด',
          'กรุณาแจ้งอาจารย์ผู้รับผิดชอบรายวิชาหรืองานวิชาการให้เพิ่มชื่อของคุณเข้ากลุ่มก่อน '
          + 'จึงจะประเมินอาจารย์นิเทศของกลุ่มตัวเองได้');
    }

    var body = blocks.map(function (b, bi) {
      var items = itemsOf(b.set);
      var rows = items.map(function (it) {
        var key = ansKey(b, it);
        var cur = s(st.ans[key]);
        if (s(it.input_type) === 'text') {
          return '<div class="px-4 py-3 border-t border-gray-50">'
            + '<p class="text-sm text-gray-700 mb-1">' + esc(s(it.statement_th)) + '</p>'
            + '<textarea rows="2" ' + (submitted ? 'disabled ' : '')
            + 'onchange="evalAns(\'' + esc(key) + '\',this.value)" '
            + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm' + (submitted ? ' bg-gray-50' : '') + '">'
            + esc(cur) + '</textarea></div>';
        }
        var max = parseInt(s(setByCode(b.set) && setByCode(b.set).scale_max), 10) || 5;
        var scale = [];
        for (var v = max; v >= 1; v--) scale.push(v);
        return '<div class="flex flex-wrap items-center gap-3 px-4 py-3 border-t border-gray-50">'
          + '<p class="flex-1 min-w-[16rem] text-sm text-gray-700">'
          + (s(it.item_code) && /^\d/.test(s(it.item_code)) ? '<span class="font-mono text-gray-400 mr-1">' + esc(s(it.item_code)) + '</span>' : '')
          + esc(s(it.statement_th)) + '</p>'
          + '<div class="flex gap-1">' + scale.map(function (v) {
            var on = cur === String(v);
            return '<label class="cursor-pointer"><input type="radio" class="sr-only ev-r" '
              + 'name="' + esc(key) + '" value="' + v + '"' + (on ? ' checked' : '') + (submitted ? ' disabled' : '')
              + ' onchange="evalAns(\'' + esc(key) + '\',\'' + v + '\')">'
              + '<span class="inline-flex items-center justify-center w-9 h-9 rounded-xl border text-sm '
              + (on ? 'bg-primary text-white border-primary font-semibold' : 'border-gray-200 text-gray-600 hover:border-primary/50')
              + '">' + v + '</span></label>';
          }).join('') + '</div></div>';
      }).join('');

      // หัวข้อที่ตั้งให้ขึ้นก่อนด้านนี้ — ใส่เฉพาะกล่องแรกของด้านนั้น
      var lead = (bi === 0 || blocks[bi - 1].dim !== b.dim) ? headingHTML(f, b.dim) : '';
      return lead
        + '<details id="evAns' + bi + '"' + (bi === 0 || !submitted ? ' open' : '') + ' class="bg-white rounded-2xl border border-blue-100 mb-4">'
        + '<summary class="cursor-pointer select-none px-4 py-3 flex items-center justify-between gap-3">'
        + '<span class="font-semibold text-gray-800 text-sm flex items-center gap-2">'
        + '<i data-lucide="' + DIM_ICON[b.dim] + '" class="w-4 h-4 text-primary"></i>' + esc(b.title) + '</span>'
        + '<span class="text-xs text-gray-400">' + countRating(b.set) + ' ข้อ</span></summary>'
        + '<div class="pb-2">' + rows + '</div></details>';
    }).join('');

    return '<div class="mb-4">'
      + '<button onclick="evalBackToForms()" class="text-sm text-gray-500 hover:text-primary inline-flex items-center gap-1 mb-1">'
      + '<i data-lucide="arrow-left" class="w-4 h-4"></i>กลับไปรายการแบบประเมิน</button>'
      + '<h2 class="text-xl font-bold text-gray-800">' + esc(s(f.header_title) || s(f.subject_name)) + '</h2>'
      + '<p class="text-sm text-gray-500">' + esc(s(f.subject_code)) + ' · ภาค ' + esc(s(f.semester))
      + '/' + esc(s(f.academic_year)) + '</p></div>'
      + (s(f.header_note)
        ? '<div class="bg-white border border-blue-100 rounded-2xl p-4 mb-4 text-sm text-gray-700 whitespace-pre-line">'
        + esc(s(f.header_note)) + '</div>' : '')
      + (submitted
        ? '<div class="bg-gray-50 border border-gray-200 rounded-2xl p-4 mb-4 text-sm text-gray-600">'
        + '<i data-lucide="check-circle" class="w-4 h-4 inline text-emerald-600"></i> '
        + 'คุณส่งแบบประเมินนี้แล้ว จึงแก้ไขคำตอบไม่ได้ — คำตอบทั้งหมดไม่ผูกกับชื่อของคุณ</div>'
        : '<div class="bg-blue-50 border border-blue-100 rounded-2xl p-4 mb-4">'
        + '<p class="text-sm text-gray-700">ให้คะแนน 5 = มากที่สุด ถึง 1 = น้อยที่สุด · '
        + 'ตอบแล้ว <b id="evalProgress" class="text-primary">' + answered + '</b> จาก ' + total + ' ข้อ</p>'
        + '<p class="text-xs text-gray-500 mt-1">ระบบเก็บเพียงว่าคุณประเมินแล้ว ไม่เก็บว่าคุณให้คะแนนข้อไหนเท่าไร '
        + 'และจะไม่แสดงผลจนกว่าจะมีผู้ตอบครบตามเกณฑ์</p></div>')
      + headingHTML(f, 'top')
      + body
      + (submitted ? '' :
        '<div class="flex flex-wrap justify-end gap-2 mb-6">'
        + btn('evalSubmit(false)', 'save', 'บันทึกร่างไว้ก่อน', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
        + btn('evalSubmit(true)', 'send', 'ส่งแบบประเมิน', 'bg-primary text-white hover:bg-primaryDark')
        + '</div>');
  }

  /* หัวข้อการประเมินที่ตั้งไว้ตรงตำแหน่งหนึ่ง
     ใช้ทั้งหน้าที่นักศึกษาตอบและหน้าตัวอย่าง */
  function headingHTML(f, position) {
    var list = headingsOf(f && f.form_code).filter(function (h) {
      return (s(h.position) || 'top') === position;
    });
    if (!list.length) return '';
    return list.map(function (h) {
      return '<div class="bg-primaryLight border border-blue-100 rounded-2xl px-4 py-3 mb-3">'
        + '<p class="font-semibold text-primary text-sm">' + esc(s(h.title)) + '</p>'
        + (s(h.note) ? '<p class="text-xs text-gray-600 mt-0.5 whitespace-pre-line">' + esc(s(h.note)) + '</p>' : '')
        + '</div>';
    }).join('');
  }

  async function loadMyAnswers(key) {
    var st = state();
    if (st.ansLoading) return;
    st.ansLoading = true;
    try {
      var r = await sbc().from('eval_answer')
        .select('dimension,item_code,target_name,score,text_answer')
        .eq('response_key', key);
      if (r.error) throw new Error(r.error.message);
      st.ans = {};
      (r.data || []).forEach(function (x) {
        var k = s(x.dimension) + '\u0001' + s(x.target_name) + '\u0001' + s(x.item_code);
        st.ans[k] = x.score == null ? s(x.text_answer) : String(x.score);
      });
    } catch (e) { showToast('อ่านคำตอบเดิมไม่สำเร็จ · ' + (e.message || e), 'error'); }
    st.ansLoaded = true; st.ansLoading = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  // เก็บคำตอบไว้ในหน่วยความจำก่อน แล้วขยับเลขนับอย่างเดียว
  // ไม่วาดหน้าใหม่ทุกครั้งที่กด เพราะแบบหนึ่งมีได้เป็นร้อยข้อ
  window.evalAns = function (key, v) {
    var st = state();
    if (!st.ans) st.ans = {};
    st.ans[key] = s(v);
    try {
      var el = document.getElementById('evalProgress');
      if (el) {
        var f = formByCode(st.doForm);
        var keys = {};
        answerBlocks(f).forEach(function (b) {
          itemsOf(b.set).forEach(function (it) { if (s(it.input_type) !== 'text') keys[ansKey(b, it)] = 1; });
        });
        el.textContent = Object.keys(keys).filter(function (k) { return s(st.ans[k]) !== ''; }).length;
      }
      // ปุ่มตัวเลขที่เพิ่งเลือก ให้เห็นทันทีว่าถูกเลือกแล้ว
      var inputs = document.querySelectorAll('input[name="' + key + '"]');
      if (inputs && inputs.forEach) inputs.forEach(function (i) {
        var sp = i.nextElementSibling;
        if (!sp) return;
        sp.className = 'inline-flex items-center justify-center w-9 h-9 rounded-xl border text-sm '
          + (i.checked ? 'bg-primary text-white border-primary font-semibold' : 'border-gray-200 text-gray-600 hover:border-primary/50');
      });
    } catch (e) { /* หน้าอาจยังไม่ได้วาด */ }
  };

  window.evalSubmit = async function (send) {
    var st = state();
    var f = formByCode(st.doForm);
    if (!f) return;
    var stu = myStudent();
    if (!stu) { showToast('ไม่พบข้อมูลนักศึกษาของคุณ', 'error'); return; }

    var blocks = answerBlocks(f), payload = [], missing = 0;
    blocks.forEach(function (b) {
      itemsOf(b.set).forEach(function (it) {
        var v = s(st.ans[ansKey(b, it)]);
        var isText = s(it.input_type) === 'text';
        if (!isText && v === '') { missing++; return; }
        if (v === '') return;
        payload.push({
          form_code: s(f.form_code), dimension: b.dim, set_code: b.set,
          item_code: s(it.item_code), target_kind: b.kind || null, target_name: b.name || null,
          target_group: b.group || '',
          score: isText ? null : Number(v), text_answer: isText ? v : null
        });
      });
    });
    if (send && missing) { showToast('ยังตอบไม่ครบ เหลืออีก ' + missing + ' ข้อ', 'error'); return; }
    if (!payload.length) { showToast('ยังไม่ได้ตอบข้อใดเลย', 'error'); return; }

    try {
      var r = st.myResp[s(f.form_code)];
      if (!r) {
        var ins = await sbc().from('eval_response')
          .insert({ form_code: s(f.form_code), student_id: s(stu.student_id), status: 'ร่าง' })
          .select('form_code,status,response_key').single();
        if (ins.error) throw new Error(ins.error.message);
        r = ins.data; st.myResp[s(f.form_code)] = r;
      }
      var del = await sbc().from('eval_answer').delete().eq('response_key', r.response_key);
      if (del.error) throw new Error(del.error.message);

      for (var i = 0; i < payload.length; i += 400) {
        var chunk = payload.slice(i, i + 400).map(function (x) {
          return Object.assign({ response_key: r.response_key }, x);
        });
        var up = await sbc().from('eval_answer').insert(chunk);
        if (up.error) throw new Error(up.error.message);
      }

      if (send) {
        var fin = await sbc().from('eval_response')
          .update({ status: 'ส่งแล้ว', submitted_at: today() })
          .eq('response_key', r.response_key);
        if (fin.error) throw new Error(fin.error.message);
        r.status = 'ส่งแล้ว';
        showToast('ส่งแบบประเมินเรียบร้อย ขอบคุณครับ');
        st.doForm = ''; st.ans = {}; st.ansLoaded = false;
      } else {
        showToast('บันทึกร่างไว้แล้ว กลับมาทำต่อได้');
      }
      if (typeof renderCurrentPage === 'function') renderCurrentPage();
    } catch (e) {
      showToast('บันทึกไม่สำเร็จ · ' + (e.message || e), 'error');
    }
  };

  /* ---------------- ปลดล็อกผลการเรียนเป็นรายคน (ผู้ดูแล) ----------------
     ใช้กับกรณีที่นักศึกษาทำแบบประเมินไม่ได้จริง ๆ เช่น เจ็บป่วย ระบบขัดข้อง หรืออยู่ระหว่างอุทธรณ์
     ตารางนี้ไม่ได้อยู่ในชุดที่โหลดตอนเปิดระบบ จึงอ่านเฉพาะตอนเปิดหน้าต่างนี้ */
  async function gateExemptSet() {
    try {
      var r = await sbc().from('eval_grade_exempt').select('student_id');
      if (r.error) throw new Error(r.error.message);
      var m = {};
      (r.data || []).forEach(function (x) { m[s(x.student_id)] = true; });
      return m;
    } catch (e) { return null; }       // null = อ่านไม่ได้ (ยังไม่ได้ติดตั้งตาราง หรือไม่มีสิทธิ์)
  }
  window.evalGateUnlock = async function (sid, on) {
    sid = s(sid);
    if (!sid) return;
    try {
      if (on) {
        var r = await sbc().from('eval_grade_exempt')
          .upsert({ student_id: sid, reason: 'ปลดล็อกโดยผู้ดูแลระบบ', created_by: who() }, { onConflict: 'student_id' });
        if (r.error) throw new Error(r.error.message);
        showToast('ปลดล็อกผลการเรียนของ ' + sid + ' แล้ว');
      } else {
        var d = await sbc().from('eval_grade_exempt').delete().eq('student_id', sid);
        if (d.error) throw new Error(d.error.message);
        showToast('ยกเลิกการปลดล็อกของ ' + sid + ' แล้ว');
      }
      var btn = document.getElementById('gateBtn_' + sid);
      if (btn) btn.outerHTML = gateBtnHTML(sid, on);
    } catch (e) {
      showToast('ทำรายการไม่สำเร็จ · ' + (e.message || e), 'error');
    }
  };
  function gateBtnHTML(sid, unlocked) {
    var id = 'gateBtn_' + esc(sid);
    return unlocked
      ? '<button type="button" id="' + id + '" onclick="evalGateUnlock(\'' + esc(sid) + '\', false)" '
        + 'class="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs hover:bg-emerald-100">ปลดล็อกแล้ว · กดเพื่อยกเลิก</button>'
      : '<button type="button" id="' + id + '" onclick="evalGateUnlock(\'' + esc(sid) + '\', true)" '
        + 'class="px-2 py-1 rounded-lg bg-white border border-gray-200 text-gray-600 text-xs hover:bg-gray-50">ปลดล็อกผลการเรียน</button>';
  }

  /* ---------------- ติดตามอัตราการตอบ (เจ้าหน้าที่) ---------------- */
  window.evalShowProgress = async function (code) {
    var f = formByCode(code);
    if (!f) return;
    showModal('อัตราการตอบ — ' + esc(s(f.subject_name)), loadingBox(), null, 'max-w-2xl');
    try {
      var rows = await rpc('ems_eval_respondents', { p_form: s(code) });
      var done = {}, nDraft = 0, nImport = 0;
      (rows || []).forEach(function (x) {
        if (s(x.status) === 'ส่งแล้ว') done[s(x.student_id)] = s(x.submitted_at) || '✓';
        else nDraft++;
        if (/^IMPORT-/.test(s(x.student_id))) nImport++;
      });
      var stus = get('student').filter(function (x) {
        var active = typeof isActiveStudent === 'function' ? isActiveStudent(x) : s(x.status) === 'กำลังศึกษา';
        return active && ownsForm(x, f);
      }).sort(function (a, b) { return s(a.student_id).localeCompare(s(b.student_id)); });

      var exempt = await gateExemptSet();
      var nDone = stus.filter(function (x) { return done[s(x.student_id)]; }).length;
      var pct = stus.length ? Math.round(nDone / stus.length * 1000) / 10 : 0;
      var waiting = stus.filter(function (x) { return !done[s(x.student_id)]; });

      showModal('อัตราการตอบ — ' + esc(s(f.subject_name)),
        '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">'
        + statCard('users', 'นักศึกษาในรายวิชา', stus.length, 'คน', 'bg-blue-500')
        + statCard('check-circle', 'ประเมินแล้ว', nDone, 'คน', 'bg-emerald-500', Object.assign({ accent: true }, statOf(nDone, stus.length, 'คน')))
        + statCard('percent', 'คิดเป็น', pct, '%', 'bg-sky-500')
        + statCard('file-text', 'บันทึกร่างค้างไว้', nDraft, 'คน', 'bg-amber-500', statOf(nDraft, stus.length, 'คน'))
        + '</div>'
        + (nImport ? '<p class="text-xs text-gray-500 mb-3">มีคำตอบที่นำเข้าจากไฟล์เดิมอีก ' + nImport + ' ชุด (ไม่นับรวมในอัตราการตอบข้างบน)</p>' : '')
        + '<p class="text-sm font-semibold text-gray-700 mb-2">ยังไม่ประเมิน (' + waiting.length + ' คน)</p>'
        + (waiting.length
          ? '<div class="border border-gray-100 rounded-xl overflow-auto" style="max-height:320px"><table class="w-full text-sm">'
          + '<thead class="sticky top-0"><tr class="bg-surface text-left">'
          + '<th class="px-3 py-2 font-semibold">รหัสนักศึกษา</th><th class="px-3 py-2 font-semibold">ชื่อ-สกุล</th>'
          + (exempt ? '<th class="px-3 py-2 font-semibold text-right">ผลการเรียน</th>' : '') + '</tr></thead><tbody>'
          + waiting.map(function (x) {
            var sid = s(x.student_id);
            return '<tr class="border-t border-gray-50"><td class="px-3 py-2 font-mono text-primary">'
              + esc(sid) + '</td><td class="px-3 py-2">'
              + esc(typeof studentDisplayName === 'function' ? studentDisplayName(x) : s(x.name)) + '</td>'
              + (exempt ? '<td class="px-3 py-2 text-right">' + gateBtnHTML(sid, !!exempt[sid]) + '</td>' : '')
              + '</tr>';
          }).join('')
          + '</tbody></table></div>'
          : '<p class="text-sm text-emerald-600">ประเมินครบทุกคนแล้ว</p>')
        + '<p class="text-xs text-gray-400 mt-3">รายชื่อนี้บอกได้แค่ว่าใครประเมินแล้ว ไม่สามารถดูได้ว่าแต่ละคนให้คะแนนเท่าไร</p>'
        + (exempt === null
          ? '<p class="text-xs text-gray-400 mt-1">ยังไม่ได้ติดตั้งประตูกั้นผลการเรียน จึงยังไม่มีปุ่มปลดล็อกรายคน</p>'
          : '<p class="text-xs text-gray-400 mt-1">ปลดล็อกให้ดูผลการเรียนได้ทุกวิชา แม้ยังไม่ได้ทำแบบประเมิน ใช้เฉพาะกรณีจำเป็น</p>'),
        null, 'max-w-2xl');
      if (window.lucide) lucide.createIcons();
    } catch (e) {
      showModal('อัตราการตอบ', warnBox('โหลดข้อมูลไม่สำเร็จ', String(e.message || e)), null, 'max-w-lg');
    }
  };

  /* ================================================================
     F3 — รายงานผลประเมิน
     ================================================================ */
  function rptState() {
    var st = state();
    if (!st.rpt) st.rpt = {
      mode: 'course',
      code: '', data: null, comments: null, loading: false, error: '',
      tgt: '', tdata: null, tcomments: null, tloading: false, terror: '', tkey: ''
    };
    if (!st.rpt.mode) st.rpt.mode = 'course';
    return st.rpt;
  }
  window.evalPickReport = function (code) {
    var r = rptState();
    r.code = s(code); r.data = null; r.comments = null; r.error = '';
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };

  /* สลับมุมมองรายงาน : ภาพรวมรายวิชา / รายอาจารย์ / รายแหล่งฝึก
     สองมุมมองหลังมองข้ามรายวิชา จึงตอบคำถามว่า "อาจารย์คนนี้ทั้งภาคการศึกษาได้เท่าไร" ได้ */
  var RPT_MODES = [
    ['course', 'ภาพรวมรายวิชา', 'book-open'],
    ['teacher', 'รายอาจารย์', 'user'],
    ['site', 'รายแหล่งฝึก', 'building-2']
  ];
  window.evalRptMode = function (m) {
    var r = rptState();
    r.mode = (m === 'teacher' || m === 'site') ? m : 'course';
    r.tgt = ''; r.tdata = null; r.tcomments = null; r.terror = ''; r.tkey = '';
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };
  window.evalPickTarget = function (name) {
    var r = rptState();
    r.tgt = s(name); r.tdata = null; r.tcomments = null; r.terror = ''; r.tkey = '';
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };

  function canReport() {
    var p = (APP.permissions && APP.permissions[APP.currentRole]) || {};
    return !!p.evalReport;
  }

  // แบบประเมินของปี/ภาคที่เลือกอยู่ เรียงตามชั้นปีแล้วรหัสวิชา
  function rptForms() {
    var st = state();
    return forms().filter(function (f) {
      return s(f.academic_year) === st.year && s(f.semester) === st.sem;
    }).sort(function (a, b) {
      return (num(a.year_level) - num(b.year_level)) || s(a.subject_code).localeCompare(s(b.subject_code));
    });
  }

  /* รายชื่ออาจารย์หรือแหล่งฝึกทั้งหมดที่ถูกประเมินในปี/ภาคนี้ พร้อมจำนวนวิชาที่ปรากฏ
     อ่านจากตารางเป้าหมายที่โหลดมาแล้ว ไม่ต้องยิงฐานข้อมูลเพิ่มเพื่อทำรายการให้เลือก */
  function rptTargets(kind) {
    var codes = {}, out = [], seen = {};
    rptForms().forEach(function (f) { codes[s(f.form_code)] = 1; });
    get('eval_target').forEach(function (t) {
      if (!codes[s(t.form_code)]) return;
      if (s(t.target_kind) !== kind) return;
      var nm = s(t.target_name);
      if (!nm) return;
      if (!seen[nm]) { seen[nm] = { name: nm, n: 0 }; out.push(seen[nm]); }
      seen[nm].n++;
    });
    return out.sort(function (a, b) { return a.name.localeCompare(b.name, 'th'); });
  }

  function reportPage() {
    if (!canReport()) return noPerm();
    var st = state(), r = rptState();
    var ys = yearsList();
    var list = rptForms();
    if (r.code && !list.some(function (f) { return s(f.form_code) === r.code; })) r.code = '';

    var tgts = r.mode === 'course' ? [] : rptTargets(r.mode);
    if (r.tgt && !tgts.some(function (x) { return x.name === r.tgt; })) {
      r.tgt = ''; r.tdata = null; r.tcomments = null; r.terror = '';
    }

    var tabs = '<div class="flex flex-wrap gap-1 bg-surface rounded-xl p-1 mb-3">'
      + RPT_MODES.map(function (m) {
        var on = r.mode === m[0];
        return '<button onclick="evalRptMode(\'' + m[0] + '\')" class="px-3 py-1.5 rounded-lg text-sm inline-flex items-center gap-1.5 '
          + (on ? 'bg-white text-primary font-semibold shadow-sm' : 'text-gray-600 hover:text-primary') + '">'
          + '<i data-lucide="' + m[2] + '" class="w-4 h-4"></i>' + esc(m[1]) + '</button>';
      }).join('') + '</div>';

    var picker = r.mode === 'course'
      ? selectHTML({
        label: 'รายวิชา', icon: 'book-open', value: r.code, on: 'evalPickReport(this.value)', width: 'min-w-[22rem]',
        options: [['', '— เลือกรายวิชา —']].concat(list.map(function (f) {
          return [s(f.form_code), s(f.subject_code) + ' ' + s(f.subject_name)];
        }))
      })
      : selectHTML({
        label: r.mode === 'teacher' ? 'อาจารย์ผู้สอน' : 'แหล่งฝึกภาคปฏิบัติ',
        icon: r.mode === 'teacher' ? 'user' : 'building-2',
        value: r.tgt, on: 'evalPickTarget(this.value)', width: 'min-w-[22rem]',
        options: [['', tgts.length
          ? (r.mode === 'teacher' ? '— เลือกอาจารย์ —' : '— เลือกแหล่งฝึก —')
          : '— ยังไม่มีรายชื่อในปี/ภาคนี้ —']].concat(tgts.map(function (x) {
            return [x.name, x.name + ' (' + x.n + ' วิชา)'];
          }))
      });

    var acts = '';
    if (r.mode === 'course' && r.code && r.data && r.data.visible) {
      acts = '<div class="ml-auto flex flex-wrap gap-2">'
        + (canManage() ? releaseButton(formByCode(r.code)) : '')
        + btn('evalExportReport()', 'download', 'ส่งออกสรุป (CSV)', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
        + btn('evalPrintReport()', 'file-text', 'ดาวน์โหลด PDF', 'bg-primary text-white hover:bg-primaryDark')
        + '</div>';
    } else if (r.mode !== 'course' && r.tgt && r.tdata && !r.terror) {
      acts = '<div class="ml-auto flex flex-wrap gap-2">'
        + btn('evalExportTarget()', 'download', 'ส่งออกสรุป (CSV)', 'border border-gray-200 text-gray-700 hover:bg-gray-50')
        + btn('evalPrintTarget()', 'file-text', 'ดาวน์โหลด PDF', 'bg-primary text-white hover:bg-primaryDark')
        + '</div>';
    }

    var bar = '<div class="bg-white rounded-2xl p-4 border border-blue-100 mb-4">'
      + tabs
      + '<div class="flex flex-wrap items-end gap-3">'
      + selectHTML({
        label: 'ปีการศึกษา', icon: 'calendar', value: st.year, on: "evalSetState('year',this.value)",
        options: ys.length ? ys.map(function (y) { return [y, y]; }) : [[st.year, st.year || '-']]
      })
      + selectHTML({ label: 'ภาคการศึกษา', icon: 'layers', value: st.sem, on: "evalSetState('sem',this.value)", options: SEMS })
      + picker + acts
      + '</div></div>';

    var ttl = r.mode === 'teacher' ? 'ผลประเมินรายอาจารย์'
      : r.mode === 'site' ? 'ผลประเมินรายแหล่งฝึก' : 'ภาพรวมผลประเมินรายวิชา';
    var sub = r.mode === 'course'
      ? 'ค่าเฉลี่ยและส่วนเบี่ยงเบนมาตรฐาน คิดจากคำตอบทั้งหมดในระบบทุกครั้งที่เปิดดู'
      : 'รวมทุกรายวิชาที่' + (r.mode === 'teacher' ? 'อาจารย์ท่านนี้สอน' : 'ใช้แหล่งฝึกนี้') + 'ในปี/ภาคที่เลือก '
      + 'รายวิชาที่ผู้ตอบยังไม่ถึงเกณฑ์ขั้นต่ำจะไม่ถูกนับเข้าค่าเฉลี่ย';
    var head = header(ttl, 'bar-chart-3', sub) + bar;

    if (r.mode === 'course') {
      if (!r.code) return head + emptyBox('เลือกรายวิชาเพื่อดูผลประเมิน');
      if (r.error) return head + warnBox('โหลดผลไม่สำเร็จ', r.error);
      if (!r.data) { loadReport(); return head + loadingBox('กำลังคำนวณผลประเมิน…'); }
      return head + reportBody(formByCode(r.code), r.data, r.comments);
    }

    if (!tgts.length) {
      return head + emptyBox(r.mode === 'teacher'
        ? 'ยังไม่มีอาจารย์ผู้สอนที่ถูกกำหนดให้ประเมินในปี/ภาคนี้'
        : 'ยังไม่มีแหล่งฝึกที่ถูกกำหนดให้ประเมินในปี/ภาคนี้',
        'กำหนดรายชื่อได้ในหน้าตั้งค่าแบบประเมิน');
    }
    if (!r.tgt) return head + emptyBox(r.mode === 'teacher' ? 'เลือกอาจารย์เพื่อดูผลประเมิน' : 'เลือกแหล่งฝึกเพื่อดูผลประเมิน');
    if (r.terror) return head + warnBox('โหลดผลไม่สำเร็จ', r.terror);
    if (!r.tdata) { loadTargetReport(); return head + loadingBox('กำลังรวมผลทุกรายวิชา…'); }
    return head + targetBody(r.tdata, r.tcomments);
  }

  async function loadReport() {
    var r = rptState();
    if (r.loading) return;
    r.loading = true;
    try {
      var d = await rpc('ems_eval_summary', { p_form: r.code });
      if (d && d.error) throw new Error(d.error === 'forbidden' ? 'บทบาทของคุณไม่มีสิทธิ์ดูรายงานนี้' : 'ไม่พบแบบประเมิน');
      r.data = d;
      if (d && d.visible) {
        try { r.comments = await rpc('ems_eval_comments', { p_form: r.code }); }
        catch (e2) { r.comments = []; }
      }
    } catch (e) { r.error = String(e.message || e); }
    r.loading = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  /* โหลดผลของเป้าหมายรายหนึ่งข้ามทุกรายวิชา
     จำคำขอไว้ด้วยกุญแจ ปี|ภาค|ชนิด|ชื่อ กันการยิงซ้ำตอนหน้าจอวาดใหม่ */
  async function loadTargetReport() {
    var st = state(), r = rptState();
    var key = st.year + '|' + st.sem + '|' + r.mode + '|' + r.tgt;
    if (r.tloading || r.tkey === key) return;
    r.tloading = true; r.tkey = key;
    var args = { p_year: st.year, p_sem: st.sem, p_kind: r.mode, p_target: r.tgt };
    try {
      var d = await rpc('ems_eval_by_target', args);
      if (d && d.error) {
        throw new Error(d.error === 'forbidden'
          ? 'บทบาทของคุณไม่มีสิทธิ์ดูรายงานนี้' : 'พารามิเตอร์ของรายงานไม่ถูกต้อง');
      }
      r.tdata = d;
      try { r.tcomments = await rpc('ems_eval_comments_by_target', args); }
      catch (e2) { r.tcomments = []; }
    } catch (e) { r.terror = String(e.message || e); r.tkey = ''; }
    r.tloading = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }


  function meanCell(m, sd) {
    return '<td class="px-3 py-2 text-center font-semibold text-gray-800">' + fx(m) + '</td>'
      + '<td class="px-3 py-2 text-center text-gray-500">' + fx(sd) + '</td>'
      + '<td class="px-3 py-2 text-center">' + bandBadge(m) + '</td>';
  }
  function tableWrap(head, body, note) {
    return '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden mb-4">'
      + '<div class="px-4 py-3 border-b border-gray-100"><p class="font-semibold text-gray-800 text-sm">' + head + '</p>'
      + (note ? '<p class="text-xs text-gray-500 mt-0.5">' + esc(note) + '</p>' : '') + '</div>'
      + '<div class="overflow-x-auto">' + body + '</div></div>';
  }

  function reportBody(f, d, comments) {
    if (!d.visible) {
      return warnBox('ยังเปิดเผยผลไม่ได้ — มีผู้ตอบ ' + d.n + ' คน จากเกณฑ์ขั้นต่ำ ' + d.min + ' คน',
        'เกณฑ์นี้ตั้งไว้เพื่อไม่ให้ย้อนกลับไปเดาได้ว่าใครให้คะแนนเท่าไร ปรับได้ในหน้าตั้งค่าแบบประเมิน');
    }
    var dims = d.dimensions || [];
    var ovI = d.overall_item || {}, ovD = d.overall_dim || {};
    var main = s(d.mean_mode) === 'dimension' ? ovD.mean : ovI.mean;

    var dimRows = dims.map(function (x) {
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2"><span class="flex items-center gap-2">'
        + '<i data-lucide="' + (DIM_ICON[x.dimension] || 'circle') + '" class="w-4 h-4 text-primary"></i>'
        + esc(DIM_NAME[x.dimension] || x.dimension) + '</span></td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');

    var byDim = {};
    (d.items_all || []).forEach(function (x) { (byDim[x.dimension] = byDim[x.dimension] || []).push(x); });
    var itemTables = Object.keys(byDim).map(function (k) {
      var rows = byDim[k].map(function (x, i) {
        return '<tr class="border-t border-gray-50">'
          + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
          + '<td class="px-3 py-2 font-mono text-primary whitespace-nowrap">' + esc(s(x.item_code)) + '</td>'
          + '<td class="px-3 py-2 text-xs text-gray-500">' + esc(s(x.section) || '—') + '</td>'
          + '<td class="px-3 py-2">' + esc(s(x.text) || '(ไม่พบข้อความคำถาม)') + '</td>'
          + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
          + meanCell(x.mean, x.sd) + '</tr>';
      }).join('');
      return tableWrap('รายข้อ — ' + esc(DIM_NAME[k] || k),
        '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
        + '<th class="px-3 py-2 font-semibold">รหัสข้อ</th><th class="px-3 py-2 font-semibold">หมวด</th>'
        + '<th class="px-3 py-2 font-semibold">ข้อคำถาม</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>' + rows + '</tbody></table>');
    }).join('');

    function targetTable(kind, title) {
      var rows = (d.targets || []).filter(function (x) { return x.kind === kind; });
      if (!rows.length) return '';
      return tableWrap(title, '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold text-center">อันดับ</th>'
        + '<th class="px-3 py-2 font-semibold">ชื่อ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
        + rows.map(function (x, i) {
          return '<tr class="border-t border-gray-50">'
            + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
            + '<td class="px-3 py-2">' + esc(s(x.name)) + '</td>'
            + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
            + meanCell(x.mean, x.sd) + '</tr>';
        }).join('') + '</tbody></table>',
        'เรียงจากค่าเฉลี่ยมากไปน้อย');
    }

    var cmt = (comments || []);
    var cmtBox = cmt.length
      ? tableWrap('ข้อเสนอแนะปลายเปิด <span class="font-normal text-gray-400">(' + cmt.length + ' ข้อความ)</span>',
        '<div class="divide-y divide-gray-50">' + cmt.map(function (x) {
          return '<div class="px-4 py-3">'
            + '<p class="text-xs text-gray-400 mb-0.5">' + esc(DIM_NAME[x.dimension] || x.dimension)
            + (s(x.target_name) ? ' · ' + esc(s(x.target_name)) : '') + '</p>'
            + '<p class="text-sm text-gray-700">' + esc(s(x.text_answer)) + '</p></div>';
        }).join('') + '</div>',
        'ไม่ระบุตัวผู้เขียน — ตารางคำตอบไม่เก็บรหัสนักศึกษา')
      : '';

    return '<div class="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">'
      + statCard('users', 'ผู้ตอบ', d.n, 'คน', 'bg-blue-500')
      + statCard('calculator', 'ค่าเฉลี่ยรวมทุกด้าน', fx(main), bandOf(main)[1], 'bg-emerald-500', { accent: true, sub: 'จากคะแนนเต็ม 5.00', pct: Number(main) / 5 * 100 })
      + statCard('sigma', 'SD รวมทุกด้าน', fx(ovI.sd), s(d.sd_mode) === 'population' ? '(n)' : '(n−1)', 'bg-sky-500')
      + statCard('layers', 'จำนวนด้านที่ประเมิน', dims.length, 'ด้าน', 'bg-purple-500')
      + '</div>'

      + '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
      + '<p class="font-semibold text-gray-800 text-sm mb-2">ค่าเฉลี่ยรวมทุกด้าน — แสดงทั้งสองวิธี</p>'
      + '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">'
      + '<div class="rounded-xl border ' + (s(d.mean_mode) !== 'dimension' ? 'border-primary bg-primaryLight' : 'border-gray-100') + ' p-3">'
      + '<p class="text-xs text-gray-600">ถ่วงน้ำหนักรายข้อ <span class="text-gray-400">(ตรงกับรายงานเดิม)</span>'
      + (s(d.mean_mode) !== 'dimension' ? ' · <b class="text-primary">ใช้เป็นค่าหลัก</b>' : '') + '</p>'
      + '<p class="text-2xl font-bold text-gray-800">' + fx(ovI.mean) + ' <span class="text-sm font-normal text-gray-500">SD ' + fx(ovI.sd) + '</span></p></div>'
      + '<div class="rounded-xl border ' + (s(d.mean_mode) === 'dimension' ? 'border-primary bg-primaryLight' : 'border-gray-100') + ' p-3">'
      + '<p class="text-xs text-gray-600">เฉลี่ยของค่าเฉลี่ยรายด้าน <span class="text-gray-400">(ทุกด้านน้ำหนักเท่ากัน)</span>'
      + (s(d.mean_mode) === 'dimension' ? ' · <b class="text-primary">ใช้เป็นค่าหลัก</b>' : '') + '</p>'
      + '<p class="text-2xl font-bold text-gray-800">' + fx(ovD.mean) + ' <span class="text-sm font-normal text-gray-500">จาก ' + (ovD.k || 0) + ' ด้าน</span></p></div>'
      + '</div>'
      + '<p class="text-xs text-gray-500 mt-2">สองค่าต่างกันเพราะด้านที่มีข้อมากกว่าจะมีน้ำหนักมากกว่าในวิธีแรก '
      + 'เปลี่ยนค่าหลักได้ในหน้าตั้งค่าแบบประเมิน</p></div>'

      + tableWrap('สรุปรายด้าน', '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold">ด้าน</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>' + dimRows + '</tbody></table>')
      + targetTable('teacher', 'ผลประเมินอาจารย์ผู้สอน')
      + targetTable('site', 'ผลประเมินแหล่งฝึกภาคปฏิบัติ')
      + itemTables
      + cmtBox;
  }


  /* ================================================================
     F3ก — ผลประเมินรายอาจารย์ / รายแหล่งฝึก (ข้ามรายวิชา)
     ================================================================ */
  function kindWord(k) { return k === 'site' ? 'แหล่งฝึก' : 'อาจารย์'; }

  function targetBody(d, comments) {
    var rows = d.rows || [], ov = d.overall || {};
    var vis = rows.filter(function (x) { return x.visible; });
    var hid = rows.filter(function (x) { return !x.visible; });

    if (!vis.length) {
      return warnBox('ยังเปิดเผยผลไม่ได้ — พบ ' + rows.length + ' รายวิชา แต่ยังไม่มีวิชาใดมีผู้ตอบถึงเกณฑ์ขั้นต่ำ',
        'เกณฑ์นี้ตั้งไว้เพื่อไม่ให้ย้อนกลับไปเดาได้ว่าใครให้คะแนนเท่าไร ปรับได้ในหน้าตั้งค่าแบบประเมิน');
    }

    var courseRows = rows.map(function (x, i) {
      var name = '<span class="font-mono text-primary">' + esc(s(x.subject_code)) + '</span> ' + esc(s(x.subject_name));
      if (!x.visible) {
        return '<tr class="border-t border-gray-50 bg-amber-50">'
          + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
          + '<td class="px-3 py-2">' + name + '</td>'
          + '<td class="px-3 py-2 text-center text-gray-500">' + esc(s(x.year_level) || '-') + '</td>'
          + '<td class="px-3 py-2 text-center text-gray-500">' + x.n_resp + '</td>'
          + '<td class="px-3 py-2 text-center text-xs text-amber-700" colspan="4">'
          + 'ยังเปิดเผยไม่ได้ — ผู้ตอบไม่ถึงเกณฑ์ ' + x.min + ' คน</td></tr>';
      }
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
        + '<td class="px-3 py-2">' + name + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + esc(s(x.year_level) || '-') + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n_resp + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');

    var secRows = (d.sections || []).map(function (x) {
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2">' + esc(s(x.section)) + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');

    var itemRows = (d.items || []).map(function (x, i) {
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
        + '<td class="px-3 py-2 font-mono text-primary whitespace-nowrap">' + esc(s(x.item_code)) + '</td>'
        + '<td class="px-3 py-2 text-xs text-gray-500">' + esc(s(x.section) || '—') + '</td>'
        + '<td class="px-3 py-2">' + esc(s(x.text) || '(ไม่พบข้อความคำถาม)') + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');

    var cmt = comments || [];
    var cmtBox = cmt.length
      ? tableWrap('ข้อเสนอแนะปลายเปิดที่เขียนถึง' + kindWord(d.kind) + 'ท่านนี้ '
        + '<span class="font-normal text-gray-400">(' + cmt.length + ' ข้อความ)</span>',
        '<div class="divide-y divide-gray-50">' + cmt.map(function (x) {
          return '<div class="px-4 py-3">'
            + '<p class="text-xs text-gray-400 mb-0.5">' + esc(s(x.subject_code)) + ' ' + esc(s(x.subject_name)) + '</p>'
            + '<p class="text-sm text-gray-700">' + esc(s(x.text_answer)) + '</p></div>';
        }).join('') + '</div>',
        'ไม่ระบุตัวผู้เขียน — ตารางคำตอบไม่เก็บรหัสนักศึกษา')
      : '';

    return '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
      + '<p class="text-xs text-gray-500">' + esc(kindWord(d.kind)) + '</p>'
      + '<p class="text-lg font-bold text-gray-800">' + esc(s(d.target)) + '</p>'
      + '<p class="text-xs text-gray-500 mt-0.5">ปีการศึกษา ' + esc(s(d.year))
      + ' · ' + esc((SEMS.find(function (x) { return x[0] === s(d.semester); }) || ['', 'ภาคการศึกษา ' + s(d.semester)])[1])
      + '</p></div>'

      + '<div class="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4">'
      + statCard('book-open', 'รายวิชาที่นำมาคิด', d.courses || 0, 'วิชา', 'bg-blue-500')
      + statCard('calculator', 'ค่าเฉลี่ยรวมทุกวิชา', fx(ov.mean), bandOf(ov.mean)[1], 'bg-emerald-500', { accent: true, sub: 'จากคะแนนเต็ม 5.00', pct: Number(ov.mean) / 5 * 100 })
      + statCard('sigma', 'SD รวมทุกวิชา', fx(ov.sd), '(n−1)', 'bg-sky-500')
      + statCard('list-checks', 'จำนวนคำตอบ', ov.n || 0, 'คำตอบ', 'bg-purple-500')
      + '</div>'

      + (hid.length ? '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4">'
        + '<p class="text-xs text-amber-800"><i data-lucide="alert-triangle" class="w-4 h-4 inline mr-1"></i>'
        + 'มี ' + hid.length + ' รายวิชาที่ผู้ตอบยังไม่ถึงเกณฑ์ขั้นต่ำ จึงไม่ถูกนับเข้าค่าเฉลี่ยรวม '
        + 'แสดงไว้ในตารางด้านล่างเพื่อให้เห็นว่ามีอยู่</p></div>' : '')

      + tableWrap('ผลรายวิชา', '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
        + '<th class="px-3 py-2 font-semibold">รายวิชา</th>'
        + '<th class="px-3 py-2 font-semibold text-center">ชั้นปี</th>'
        + '<th class="px-3 py-2 font-semibold text-center">ผู้ตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
        + courseRows + '</tbody></table>', 'เรียงตามชั้นปีและรหัสวิชา')

      + (secRows ? tableWrap('สรุปรายหมวดคำถาม', '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold">หมวด</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
        + secRows + '</tbody></table>') : '')

      + groupTable(d)

      + (itemRows ? tableWrap('สรุปรายข้อ — รวมทุกรายวิชา', '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
        + '<th class="px-3 py-2 font-semibold">รหัสข้อ</th>'
        + '<th class="px-3 py-2 font-semibold">หมวด</th>'
        + '<th class="px-3 py-2 font-semibold">ข้อคำถาม</th>'
        + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
        + itemRows + '</tbody></table>') : '')

      + cmtBox;
  }

  /* ผลแยกรายกลุ่มย่อย สำหรับวิชาปฏิบัติที่แบ่งกลุ่ม
     อาจารย์คนเดียวสอนหลายกลุ่มได้ ตารางนี้จึงตอบว่าแต่ละกลุ่มให้คะแนนต่างกันแค่ไหน */
  function groupTable(d) {
    var gs = (d.groups || []);
    if (!gs.length) return '';
    var rows = gs.map(function (x, i) {
      var name = '<span class="font-mono text-primary">' + esc(s(x.subject_code)) + '</span> ' + esc(s(x.subject_name));
      if (!x.visible) {
        return '<tr class="border-t border-gray-50 bg-amber-50">'
          + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
          + '<td class="px-3 py-2">' + name + '</td>'
          + '<td class="px-3 py-2 font-medium text-gray-800">' + esc(s(x.group_name)) + '</td>'
          + '<td class="px-3 py-2 text-center text-gray-500">' + x.n_resp + '</td>'
          + '<td class="px-3 py-2 text-center text-xs text-amber-700" colspan="4">'
          + 'ยังเปิดเผยไม่ได้ — ผู้ตอบไม่ถึงเกณฑ์ ' + x.min + ' คน</td></tr>';
      }
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
        + '<td class="px-3 py-2">' + name + '</td>'
        + '<td class="px-3 py-2 font-medium text-gray-800">' + esc(s(x.group_name)) + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n_resp + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n + '</td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');
    return tableWrap('ผลแยกรายกลุ่มย่อย (วิชาปฏิบัติ)',
      '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
      + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
      + '<th class="px-3 py-2 font-semibold">รายวิชา</th>'
      + '<th class="px-3 py-2 font-semibold">กลุ่ม</th>'
      + '<th class="px-3 py-2 font-semibold text-center">ผู้ตอบ</th>'
      + '<th class="px-3 py-2 font-semibold text-center">จำนวนคำตอบ</th>'
      + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
      + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
      + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
      + rows + '</tbody></table>',
      'ผู้ตอบของกลุ่มนับเฉพาะคนที่ประเมินรายนี้ในกลุ่มนั้น จึงใช้เกณฑ์ขั้นต่ำแยกรายกลุ่ม');
  }

  /* ================================================================
     F3ข — ดาวน์โหลดเป็น PDF
     ใช้หน้าต่างพิมพ์ของเบราว์เซอร์ ("บันทึกเป็น PDF") เพราะการสร้าง PDF
     ฝั่งหน้าเว็บยังวางฟอนต์ไทยได้ไม่น่าเชื่อถือ สระและวรรณยุกต์ลอยเสมอ
     ================================================================ */
  var PRINT_CSS = ''
    + "@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap');"
    + "*{font-family:'Sarabun',sans-serif;box-sizing:border-box}"
    + 'body{margin:0;padding:10mm 12mm;color:#111827}'
    + 'h1{font-size:17px;text-align:center;margin:0 0 2px}'
    + 'h2{font-size:13px;text-align:center;font-weight:400;color:#374151;margin:0 0 2px}'
    + 'h3{font-size:13px;color:#14507f;margin:14px 0 4px;border-bottom:1px solid #d1e6f9;padding-bottom:3px}'
    + '.meta{text-align:center;color:#6b7280;font-size:11px;margin:4px 0 10px}'
    + '.who{border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;margin-bottom:8px}'
    + '.who .k{font-size:10px;color:#6b7280}'
    + '.who .v{font-size:14px;font-weight:700;color:#14507f}'
    + 'table{width:100%;border-collapse:collapse;margin-top:4px}'
    + 'th,td{border:1px solid #cbd5e1;padding:4px 6px;font-size:11px;vertical-align:top}'
    + 'th{background:#eaf2fb;text-align:left}'
    + '.c{text-align:center;white-space:nowrap}'
    + '.hid{background:#fffbeb;color:#92400e}'
    + '.summary{display:flex;gap:6px;margin:8px 0}'
    + '.box{flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:7px;text-align:center}'
    + '.box .n{font-size:18px;font-weight:700;color:#1e6fba}'
    + '.box .l{font-size:10px;color:#6b7280}'
    + '.cmt{border:1px solid #e5e7eb;border-radius:6px;padding:5px 8px;margin:4px 0;font-size:11px}'
    + '.cmt .src{font-size:10px;color:#6b7280}'
    + '.foot{margin-top:14px;font-size:10px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:5px}'
    + '@media print{@page{size:A4;margin:10mm}h3,tr,.cmt{page-break-inside:avoid}thead{display:table-header-group}}';

  function printDoc(title, inner) {
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' + esc(title) + '</title>'
      + '<style>' + PRINT_CSS + '</style></head><body>' + inner
      + '<script>window.onload=function(){setTimeout(function(){window.print()},350)}<\/script>'
      + '</body></html>';
    var w = window.open('', '_blank');
    if (!w) { showToast('กรุณาอนุญาต Popup เพื่อดาวน์โหลด PDF', 'error'); return; }
    w.document.write(html); w.document.close();
  }
  function collegeName() {
    return (APP.config && APP.config.college_name) || 'วิทยาลัยพยาบาลบรมราชชนนี กรุงเทพ';
  }
  function semLabel(v) {
    var f = SEMS.find(function (x) { return x[0] === s(v); });
    return f ? f[1] : ('ภาคการศึกษา ' + s(v));
  }
  function printedAt() {
    try { return new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }); }
    catch (e) { return today(); }
  }
  function bandFoot() {
    return '<div class="foot">เกณฑ์แปลผล: 4.51–5.00 มากที่สุด · 3.51–4.50 มาก · 2.51–3.50 ปานกลาง · '
      + '1.51–2.50 น้อย · 1.00–1.50 น้อยที่สุด | ระบบบริหารจัดการงานวิชาการ (AAMs) · ' + esc(collegeName()) + '</div>';
  }
  function pRow(cells) {
    return '<tr>' + cells.map(function (c) {
      return '<td' + (c[1] ? ' class="' + c[1] + '"' : '') + (c[2] ? ' colspan="' + c[2] + '"' : '') + '>' + c[0] + '</td>';
    }).join('') + '</tr>';
  }
  function pHead(cols) {
    return '<thead><tr>' + cols.map(function (c) {
      return '<th' + (c[1] ? ' class="' + c[1] + '"' : '') + '>' + esc(c[0]) + '</th>';
    }).join('') + '</tr></thead>';
  }

  window.evalPrintReport = function () {
    var r = rptState();
    if (r.mode !== 'course' || !r.data || !r.data.visible) { showToast('ยังไม่มีผลให้ดาวน์โหลด', 'error'); return; }
    var f = formByCode(r.code) || {}, d = r.data;
    var ovI = d.overall_item || {}, ovD = d.overall_dim || {};
    var main = s(d.mean_mode) === 'dimension' ? ovD.mean : ovI.mean;

    var body = '<h1>รายงานสรุปผลประเมินรายวิชา</h1><h2>' + esc(collegeName()) + '</h2>'
      + '<div class="meta">ปีการศึกษา ' + esc(s(f.academic_year)) + ' · ' + esc(semLabel(f.semester))
      + ' · พิมพ์เมื่อ ' + esc(printedAt()) + '</div>'
      + '<div class="who"><div class="k">รายวิชา</div><div class="v">'
      + esc(s(f.subject_code) + ' ' + s(f.subject_name)) + '</div>'
      + '<div class="k">ชั้นปี ' + esc(s(f.year_level) || '-')
      + (s(f.course_type) ? ' · ประเภท ' + esc(s(f.course_type)) : '')
      + (s(f.coordinator) ? ' · ผู้รับผิดชอบรายวิชา ' + esc(s(f.coordinator)) : '') + '</div></div>'
      + '<div class="summary">'
      + '<div class="box"><div class="n">' + d.n + '</div><div class="l">จำนวนผู้ตอบ (คน)</div></div>'
      + '<div class="box"><div class="n">' + fx(main) + '</div><div class="l">ค่าเฉลี่ยรวมทุกด้าน</div></div>'
      + '<div class="box"><div class="n">' + fx(ovI.sd) + '</div><div class="l">S.D. '
      + (s(d.sd_mode) === 'population' ? '(n)' : '(n−1)') + '</div></div>'
      + '<div class="box"><div class="n">' + esc(bandOf(main)[1]) + '</div><div class="l">ระดับการแปลผล</div></div>'
      + '</div>';

    body += '<h3>สรุปรายด้าน</h3><table>'
      + pHead([['ด้าน'], ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']]) + '<tbody>'
      + (d.dimensions || []).map(function (x) {
        return pRow([[esc(DIM_NAME[x.dimension] || x.dimension)], [x.n, 'c'], [fx(x.mean), 'c'],
          [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
      }).join('') + '</tbody></table>';

    ['teacher', 'site'].forEach(function (k) {
      var tg = (d.targets || []).filter(function (x) { return x.kind === k; });
      if (!tg.length) return;
      body += '<h3>' + (k === 'site' ? 'ผลประเมินแหล่งฝึกภาคปฏิบัติ' : 'ผลประเมินอาจารย์ผู้สอน') + '</h3><table>'
        + pHead([['อันดับ', 'c'], ['ชื่อ'], ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']]) + '<tbody>'
        + tg.map(function (x, i) {
          return pRow([[i + 1, 'c'], [esc(s(x.name))], [x.n, 'c'], [fx(x.mean), 'c'],
            [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
        }).join('') + '</tbody></table>';
    });

    var byDim = {};
    (d.items_all || []).forEach(function (x) { (byDim[x.dimension] = byDim[x.dimension] || []).push(x); });
    Object.keys(byDim).forEach(function (k) {
      body += '<h3>ผลรายข้อ — ' + esc(DIM_NAME[k] || k) + '</h3><table>'
        + pHead([['ลำดับ', 'c'], ['รหัสข้อ', 'c'], ['หมวด'], ['ข้อคำถาม'], ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']])
        + '<tbody>' + byDim[k].map(function (x, i) {
          return pRow([[i + 1, 'c'], [esc(s(x.item_code)), 'c'], [esc(s(x.section) || '-')],
            [esc(s(x.text) || '-')], [x.n, 'c'], [fx(x.mean), 'c'], [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
        }).join('') + '</tbody></table>';
    });

    var cmt = r.comments || [];
    if (cmt.length) {
      body += '<h3>ข้อเสนอแนะปลายเปิด (' + cmt.length + ' ข้อความ · ไม่ระบุตัวผู้เขียน)</h3>'
        + cmt.map(function (x) {
          return '<div class="cmt"><div class="src">' + esc(DIM_NAME[x.dimension] || x.dimension)
            + (s(x.target_name) ? ' · ' + esc(s(x.target_name)) : '') + '</div>' + esc(s(x.text_answer)) + '</div>';
        }).join('');
    }

    printDoc('สรุปผลประเมิน ' + s(f.subject_code) + ' ' + s(f.subject_name), body + bandFoot());
  };

  window.evalPrintTarget = function () {
    var r = rptState(), d = r.tdata;
    if (r.mode === 'course' || !d) { showToast('ยังไม่มีผลให้ดาวน์โหลด', 'error'); return; }
    var ov = d.overall || {};
    var rows = d.rows || [];
    var ttl = d.kind === 'site' ? 'รายงานสรุปผลประเมินแหล่งฝึกภาคปฏิบัติ' : 'รายงานสรุปผลประเมินอาจารย์ผู้สอน';

    var body = '<h1>' + ttl + '</h1><h2>' + esc(collegeName()) + '</h2>'
      + '<div class="meta">ปีการศึกษา ' + esc(s(d.year)) + ' · ' + esc(semLabel(d.semester))
      + ' · พิมพ์เมื่อ ' + esc(printedAt()) + '</div>'
      + '<div class="who"><div class="k">' + esc(kindWord(d.kind)) + '</div>'
      + '<div class="v">' + esc(s(d.target)) + '</div>'
      + '<div class="k">นำมาคิด ' + (d.courses || 0) + ' รายวิชา'
      + ((d.hidden || 0) ? ' · อีก ' + d.hidden + ' รายวิชายังเปิดเผยผลไม่ได้เพราะผู้ตอบไม่ถึงเกณฑ์' : '')
      + '</div></div>'
      + '<div class="summary">'
      + '<div class="box"><div class="n">' + (d.courses || 0) + '</div><div class="l">รายวิชาที่นำมาคิด</div></div>'
      + '<div class="box"><div class="n">' + fx(ov.mean) + '</div><div class="l">ค่าเฉลี่ยรวมทุกวิชา</div></div>'
      + '<div class="box"><div class="n">' + fx(ov.sd) + '</div><div class="l">S.D. (n−1)</div></div>'
      + '<div class="box"><div class="n">' + esc(bandOf(ov.mean)[1]) + '</div><div class="l">ระดับการแปลผล</div></div>'
      + '</div>';

    body += '<h3>ผลรายวิชา</h3><table>'
      + pHead([['ลำดับ', 'c'], ['รหัสวิชา', 'c'], ['ชื่อรายวิชา'], ['ชั้นปี', 'c'], ['ผู้ตอบ', 'c'],
        ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']])
      + '<tbody>' + rows.map(function (x, i) {
        if (!x.visible) {
          return '<tr class="hid">' + '<td class="c">' + (i + 1) + '</td>'
            + '<td class="c">' + esc(s(x.subject_code)) + '</td>'
            + '<td>' + esc(s(x.subject_name)) + '</td>'
            + '<td class="c">' + esc(s(x.year_level) || '-') + '</td>'
            + '<td class="c">' + x.n_resp + '</td>'
            + '<td class="c" colspan="4">ยังเปิดเผยไม่ได้ — ผู้ตอบไม่ถึงเกณฑ์ ' + x.min + ' คน</td></tr>';
        }
        return pRow([[i + 1, 'c'], [esc(s(x.subject_code)), 'c'], [esc(s(x.subject_name))],
          [esc(s(x.year_level) || '-'), 'c'], [x.n_resp, 'c'], [x.n, 'c'],
          [fx(x.mean), 'c'], [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
      }).join('') + '</tbody></table>';

    if ((d.groups || []).length) {
      body += '<h3>ผลแยกรายกลุ่มย่อย (วิชาปฏิบัติ)</h3><table>'
        + pHead([['ลำดับ', 'c'], ['รหัสวิชา', 'c'], ['ชื่อรายวิชา'], ['กลุ่ม'], ['ผู้ตอบ', 'c'],
          ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']])
        + '<tbody>' + d.groups.map(function (x, i) {
          if (!x.visible) {
            return '<tr class="hid"><td class="c">' + (i + 1) + '</td>'
              + '<td class="c">' + esc(s(x.subject_code)) + '</td>'
              + '<td>' + esc(s(x.subject_name)) + '</td>'
              + '<td>' + esc(s(x.group_name)) + '</td>'
              + '<td class="c">' + x.n_resp + '</td>'
              + '<td class="c" colspan="4">ยังเปิดเผยไม่ได้ — ผู้ตอบไม่ถึงเกณฑ์ ' + x.min + ' คน</td></tr>';
          }
          return pRow([[i + 1, 'c'], [esc(s(x.subject_code)), 'c'], [esc(s(x.subject_name))],
            [esc(s(x.group_name))], [x.n_resp, 'c'], [x.n, 'c'],
            [fx(x.mean), 'c'], [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
        }).join('') + '</tbody></table>';
    }

    if ((d.sections || []).length) {
      body += '<h3>สรุปรายหมวดคำถาม</h3><table>'
        + pHead([['หมวด'], ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']])
        + '<tbody>' + d.sections.map(function (x) {
          return pRow([[esc(s(x.section))], [x.n, 'c'], [fx(x.mean), 'c'], [fx(x.sd), 'c'],
            [esc(bandOf(x.mean)[1]), 'c']]);
        }).join('') + '</tbody></table>';
    }

    if ((d.items || []).length) {
      body += '<h3>สรุปรายข้อ — รวมทุกรายวิชา</h3><table>'
        + pHead([['ลำดับ', 'c'], ['รหัสข้อ', 'c'], ['หมวด'], ['ข้อคำถาม'], ['n', 'c'], ['Mean', 'c'], ['S.D.', 'c'], ['แปลผล', 'c']])
        + '<tbody>' + d.items.map(function (x, i) {
          return pRow([[i + 1, 'c'], [esc(s(x.item_code)), 'c'], [esc(s(x.section) || '-')],
            [esc(s(x.text) || '-')], [x.n, 'c'], [fx(x.mean), 'c'], [fx(x.sd), 'c'], [esc(bandOf(x.mean)[1]), 'c']]);
        }).join('') + '</tbody></table>';
    }

    var cmt = r.tcomments || [];
    if (cmt.length) {
      body += '<h3>ข้อเสนอแนะปลายเปิด (' + cmt.length + ' ข้อความ · ไม่ระบุตัวผู้เขียน)</h3>'
        + cmt.map(function (x) {
          return '<div class="cmt"><div class="src">' + esc(s(x.subject_code) + ' ' + s(x.subject_name))
            + '</div>' + esc(s(x.text_answer)) + '</div>';
        }).join('');
    }

    printDoc(ttl + ' ' + s(d.target), body + bandFoot());
  };

  window.evalExportTarget = function () {
    var r = rptState(), d = r.tdata;
    if (r.mode === 'course' || !d) { showToast('ยังไม่มีผลให้ส่งออก', 'error'); return; }
    var ov = d.overall || {};
    var rows = [
      [d.kind === 'site' ? 'รายงานสรุปผลประเมินแหล่งฝึกภาคปฏิบัติ' : 'รายงานสรุปผลประเมินอาจารย์ผู้สอน'],
      [kindWord(d.kind), s(d.target)],
      ['ปีการศึกษา', s(d.year), 'ภาคการศึกษา', s(d.semester)],
      ['รายวิชาที่นำมาคิด', d.courses || 0, 'รายวิชาที่ยังเปิดเผยผลไม่ได้', d.hidden || 0],
      ['ค่าเฉลี่ยรวมทุกวิชา', fx(ov.mean), 'SD', fx(ov.sd), 'จำนวนคำตอบ', ov.n || 0, 'แปลผล', bandOf(ov.mean)[1]],
      [],
      ['ผลรายวิชา'],
      ['ลำดับ', 'รหัสวิชา', 'ชื่อรายวิชา', 'ชั้นปี', 'ผู้ตอบ', 'เกณฑ์ขั้นต่ำ', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล', 'สถานะ']
    ];
    (d.rows || []).forEach(function (x, i) {
      rows.push([i + 1, s(x.subject_code), s(x.subject_name), s(x.year_level), x.n_resp, x.min,
        x.visible ? x.n : '', x.visible ? fx(x.mean) : '', x.visible ? fx(x.sd) : '',
        x.visible ? bandOf(x.mean)[1] : '', x.visible ? 'เปิดเผยผลได้' : 'ผู้ตอบไม่ถึงเกณฑ์']);
    });
    if ((d.groups || []).length) {
      rows.push([], ['ผลแยกรายกลุ่มย่อย'],
        ['รหัสวิชา', 'ชื่อรายวิชา', 'กลุ่ม', 'ผู้ตอบ', 'เกณฑ์ขั้นต่ำ', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล', 'สถานะ']);
      d.groups.forEach(function (x) {
        rows.push([s(x.subject_code), s(x.subject_name), s(x.group_name), x.n_resp, x.min,
          x.visible ? x.n : '', x.visible ? fx(x.mean) : '', x.visible ? fx(x.sd) : '',
          x.visible ? bandOf(x.mean)[1] : '', x.visible ? 'เปิดเผยผลได้' : 'ผู้ตอบไม่ถึงเกณฑ์']);
      });
    }
    if ((d.sections || []).length) {
      rows.push([], ['สรุปรายหมวดคำถาม'], ['หมวด', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล']);
      d.sections.forEach(function (x) {
        rows.push([s(x.section), x.n, fx(x.mean), fx(x.sd), bandOf(x.mean)[1]]);
      });
    }
    if ((d.items || []).length) {
      rows.push([], ['สรุปรายข้อ รวมทุกรายวิชา'], ['รหัสข้อ', 'หมวด', 'ข้อคำถาม', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล']);
      d.items.forEach(function (x) {
        rows.push([s(x.item_code), s(x.section), s(x.text), x.n, fx(x.mean), fx(x.sd), bandOf(x.mean)[1]]);
      });
    }
    if ((r.tcomments || []).length) {
      rows.push([], ['ข้อเสนอแนะปลายเปิด (ไม่ระบุตัวผู้เขียน)'], ['รหัสวิชา', 'ชื่อรายวิชา', 'ข้อความ']);
      r.tcomments.forEach(function (x) {
        rows.push([s(x.subject_code), s(x.subject_name), s(x.text_answer)]);
      });
    }
    csvDownload('สรุปผลประเมิน_' + kindWord(d.kind) + '_' + s(d.target) + '_' + s(d.year) + '-' + s(d.semester) + '.csv', rows);
    showToast('ส่งออกไฟล์แล้ว');
  };

  /* ---------------- ผลประเมินของอาจารย์เจ้าตัว ----------------
     เห็นได้ต่อเมื่องานวิชาการกด "ส่งผล" ให้แล้วเท่านั้น
     และเห็นเฉพาะค่าเฉลี่ยรายด้าน ไม่เห็นคำตอบรายข้อ ไม่เห็นว่าใครเป็นผู้ตอบ
     ข้อบังคับนี้อยู่ที่ฐานข้อมูล หน้าจอเป็นเพียงการแสดงผลของสิ่งที่ได้มา */
  function minePage() {
    var p = (APP.permissions && APP.permissions[APP.currentRole]) || {};
    if (!p.evalMine) return noPerm();
    var st = state();
    if (!st.mine) st.mine = { loaded: false, list: [], code: '', data: null, comments: null, error: '' };
    var m = st.mine;
    if (!m.loaded) { loadMyForms(); return header('ผลประเมินของฉัน', 'user-check', '') + loadingBox(); }
    if (m.error) return header('ผลประเมินของฉัน', 'user-check', '') + warnBox('โหลดข้อมูลไม่สำเร็จ', m.error);

    var cur = m.list.filter(function (x) { return s(x.form_code) === m.code; })[0] || null;
    var head = header('ผลประเมินของฉัน', 'user-check',
      'แสดงค่าเฉลี่ยรายด้าน — ไม่แสดงคำตอบรายข้อและไม่แสดงว่าใครเป็นผู้ตอบ')
      + '<div class="bg-white rounded-2xl p-4 border border-blue-100 mb-4">'
      + selectHTML({
        label: 'รายวิชา', icon: 'book-open', value: m.code, on: 'evalPickMine(this.value)', width: 'min-w-[26rem]',
        options: [['', '— เลือกรายวิชา —']].concat(m.list.map(function (x) {
          return [s(x.form_code), s(x.subject_code) + ' ' + s(x.subject_name)
            + ' · ' + s(x.semester) + '/' + s(x.academic_year)
            + (s(x.released) ? '' : ' · ยังไม่ส่งผล')];
        }))
      })
      + (cur ? '<p class="text-xs text-gray-500 mt-2">บทบาทของคุณในรายวิชานี้: <b>'
        + (s(cur.my_role) === 'coordinator' ? 'อาจารย์ผู้ประสานงานรายวิชา' : 'อาจารย์ผู้สอน') + '</b>'
        + (s(cur.released) ? ' · งานวิชาการส่งผลให้เมื่อ ' + esc(s(cur.released_at)) : '') + '</p>' : '')
      + '</div>';

    if (!m.list.length) return head + emptyBox('ยังไม่มีรายวิชาที่คุณถูกระบุเป็นอาจารย์ผู้สอนหรือผู้ประสานงานรายวิชา');
    if (!m.code) return head + emptyBox('เลือกรายวิชาเพื่อดูผลของคุณ');
    if (cur && !s(cur.released)) {
      return head + warnBox('รายวิชานี้ยังไม่ได้รับการส่งผลจากงานวิชาการ',
        'ผลประเมินจะเปิดให้ดูเมื่อผู้ดูแลระบบหรือเจ้าหน้าที่งานวิชาการกดส่งผลให้');
    }
    if (!m.data) { loadMine(); return head + loadingBox('กำลังคำนวณผล…'); }
    return head + mineBody(m.data, m.comments, cur) + myGroupBox(m.groups);
  }

  async function loadMyForms() {
    var st = state(), m = st.mine;
    if (m.loading) return;
    m.loading = true;
    try { m.list = (await rpc('ems_eval_my_forms')) || []; }
    catch (e) { m.error = String(e.message || e); }
    m.loaded = true; m.loading = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }
  window.evalPickMine = function (code) {
    var m = state().mine;
    m.code = s(code); m.data = null; m.comments = null; m.groups = null;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };
  async function loadMine() {
    var m = state().mine;
    if (m.loading2) return;
    m.loading2 = true;
    try {
      var d = await rpc('ems_eval_summary', { p_form: m.code, p_teacher: who() });
      if (d && d.error) throw new Error(d.error === 'forbidden'
        ? 'ชื่อของคุณในระบบไม่ตรงกับรายชื่อผู้สอนหรือผู้ประสานงานของรายวิชานี้'
        : 'ไม่พบแบบประเมิน');
      m.data = d;
      if (d && d.visible) {
        try { m.comments = await rpc('ems_eval_comments', { p_form: m.code, p_teacher: who() }); }
        catch (e2) { m.comments = []; }
      }
      /* ค่าเฉลี่ยรายกลุ่มย่อยของตัวเอง — วิชาปฏิบัติที่แบ่งกลุ่มเท่านั้นที่จะมีข้อมูล
         ฐานข้อมูลคืนมาเฉพาะกลุ่มที่เราสอน และเฉพาะกลุ่มที่ผู้ตอบถึงเกณฑ์ขั้นต่ำ */
      try {
        var g = await rpc('ems_eval_group_scores', { p_form: m.code });
        m.groups = (g && !g.error) ? g : null;
      } catch (e3) { m.groups = null; }
    } catch (e) { m.error = String(e.message || e); }
    m.loading2 = false;
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  /* ตารางค่าเฉลี่ยรายกลุ่มย่อยของอาจารย์เจ้าตัว
     แสดงเฉพาะค่าเฉลี่ยตามที่ตกลงกันไว้ ไม่ลงรายข้อ ไม่บอกว่าใครตอบ
     กลุ่มที่ผู้ตอบไม่ถึงเกณฑ์ บอกเพียงว่ายังเปิดเผยไม่ได้ ไม่โชว์ตัวเลข */
  function myGroupBox(g) {
    if (!g || !g.rows || !g.rows.length) return '';
    var rows = g.rows.filter(function (x) { return s(x.group_name) !== ''; });
    if (!rows.length) return '';
    var vis = rows.filter(function (x) { return x.visible; });
    var body = rows.map(function (x, i) {
      return '<tr class="border-t border-gray-50' + (x.visible ? '' : ' bg-amber-50') + '">'
        + '<td class="px-3 py-2 text-center text-gray-400">' + (i + 1) + '</td>'
        + '<td class="px-3 py-2 font-medium text-gray-800">' + esc(s(x.group_name)) + '</td>'
        + '<td class="px-3 py-2 text-center text-gray-500">' + x.n_resp + '</td>'
        + (x.visible
          ? '<td class="px-3 py-2 text-center font-semibold text-gray-800">' + fx(x.mean) + '</td>'
            + '<td class="px-3 py-2 text-center">' + bandBadge(x.mean) + '</td>'
          : '<td class="px-3 py-2 text-center text-xs text-amber-700" colspan="2">'
            + 'ยังเปิดเผยไม่ได้ — ผู้ตอบไม่ถึงเกณฑ์ ' + g.min + ' คน</td>')
        + '</tr>';
    }).join('');
    return tableWrap('ค่าเฉลี่ยของคุณ แยกตามกลุ่มย่อย'
      + ' <span class="font-normal text-gray-400">(' + vis.length + ' จาก ' + rows.length + ' กลุ่ม)</span>',
      '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
      + '<th class="px-3 py-2 font-semibold text-center">ลำดับ</th>'
      + '<th class="px-3 py-2 font-semibold">กลุ่ม</th>'
      + '<th class="px-3 py-2 font-semibold text-center">ผู้ตอบ</th>'
      + '<th class="px-3 py-2 font-semibold text-center">ค่าเฉลี่ย</th>'
      + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead><tbody>'
      + body + '</tbody></table>',
      'นับเกณฑ์ผู้ตอบขั้นต่ำแยกรายกลุ่ม กลุ่มเล็กจึงอาจยังไม่แสดงผล');
  }

  function mineBody(d, comments, cur) {
    if (d.released === false) {
      return warnBox('รายวิชานี้ยังไม่ได้รับการส่งผลจากงานวิชาการ',
        'ผลประเมินจะเปิดให้ดูเมื่อผู้ดูแลระบบหรือเจ้าหน้าที่งานวิชาการกดส่งผลให้');
    }
    if (!d.visible) {
      return warnBox('ยังเปิดเผยผลไม่ได้ — มีผู้ตอบ ' + d.n + ' คน จากเกณฑ์ขั้นต่ำ ' + d.min + ' คน',
        'เกณฑ์นี้ตั้งไว้เพื่อไม่ให้ย้อนกลับไปเดาได้ว่าใครให้คะแนนเท่าไร');
    }
    var own = d.own || null;
    var isCoord = cur && s(cur.my_role) === 'coordinator';
    var ovI = d.overall_item || {}, ovD = d.overall_dim || {};
    var main = s(d.mean_mode) === 'dimension' ? ovD.mean : ovI.mean;

    var dimRows = (d.dimensions || []).map(function (x) {
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2"><span class="flex items-center gap-2">'
        + '<i data-lucide="' + (DIM_ICON[x.dimension] || 'circle') + '" class="w-4 h-4 text-primary"></i>'
        + esc(DIM_NAME[x.dimension] || x.dimension) + '</span></td>'
        + meanCell(x.mean, x.sd) + '</tr>';
    }).join('');

    var cmt = (comments || []);
    return '<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">'
      + (own
        ? statCard('user-check', 'ค่าเฉลี่ยของคุณ (ด้านอาจารย์ผู้สอน)', fx(own.mean), bandOf(own.mean)[1], 'bg-emerald-500', { accent: true, sub: 'จากคะแนนเต็ม 5.00', pct: Number(own.mean) / 5 * 100 })
        : statCard('book-open', 'ค่าเฉลี่ยรวมของรายวิชา', fx(main), bandOf(main)[1], 'bg-emerald-500', { accent: true, sub: 'จากคะแนนเต็ม 5.00', pct: Number(main) / 5 * 100 }))
      + statCard('users', 'ผู้ตอบ', d.n, 'คน', 'bg-blue-500')
      + statCard('calculator', 'ค่าเฉลี่ยรวมทุกด้านของรายวิชา', fx(main), bandOf(main)[1], 'bg-sky-500')
      + '</div>'

      + (own
        ? '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
        + '<p class="font-semibold text-gray-800 text-sm mb-2">ผลของคุณ</p>'
        + '<div class="flex flex-wrap items-end gap-6">'
        + '<div><p class="text-xs text-gray-500">ค่าเฉลี่ย</p>'
        + '<p class="text-2xl font-bold text-gray-800">' + fx(own.mean) + ' ' + bandBadge(own.mean) + '</p></div>'
        + '<div><p class="text-xs text-gray-500">SD ' + (s(d.sd_mode) === 'population' ? '(n)' : '(n−1)') + '</p>'
        + '<p class="text-2xl font-bold text-gray-800">' + fx(own.sd) + '</p></div>'
        + '<div><p class="text-xs text-gray-500">จำนวนคำตอบที่ใช้คิด</p>'
        + '<p class="text-2xl font-bold text-gray-800">' + own.n + '</p></div>'
        + '</div></div>'
        : '')

      + tableWrap('ค่าเฉลี่ยรายด้านของรายวิชา',
        '<table class="w-full text-sm"><thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold">ด้าน</th>'
        + '<th class="px-3 py-2 font-semibold text-center">Mean</th>'
        + '<th class="px-3 py-2 font-semibold text-center">SD</th>'
        + '<th class="px-3 py-2 font-semibold text-center">แปลผล</th></tr></thead>'
        + '<tbody>' + dimRows + '</tbody></table>',
        isCoord ? 'ในฐานะผู้ประสานงานรายวิชา คุณเห็นภาพรวมของรายวิชาทั้งหมด แต่ไม่เห็นคะแนนรายอาจารย์'
          : 'ค่าเฉลี่ยรายด้านของทั้งรายวิชา ใช้เทียบกับผลของคุณด้านบน')

      + '<div class="bg-white rounded-2xl border border-blue-100 p-4 mb-4">'
      + '<p class="text-sm text-gray-700"><b>ค่าเฉลี่ยรวมทุกด้าน</b> '
      + fx(ovI.mean) + ' (ถ่วงน้ำหนักรายข้อ) · ' + fx(ovD.mean) + ' (เฉลี่ยของค่าเฉลี่ยรายด้าน)</p>'
      + '<p class="text-xs text-gray-500 mt-1">ค่าที่ใช้เป็นหลักของรายวิชานี้คือ '
      + (s(d.mean_mode) === 'dimension' ? 'เฉลี่ยของค่าเฉลี่ยรายด้าน' : 'ถ่วงน้ำหนักรายข้อ') + '</p></div>'

      + (cmt.length
        ? tableWrap('ข้อเสนอแนะถึงคุณ <span class="font-normal text-gray-400">(' + cmt.length + ')</span>',
          '<div class="divide-y divide-gray-50">' + cmt.map(function (x) {
            return '<div class="px-4 py-3 text-sm text-gray-700">' + esc(s(x.text_answer)) + '</div>';
          }).join('') + '</div>', 'ไม่ระบุตัวผู้เขียน')
        : '<div class="bg-gray-50 border border-gray-100 rounded-2xl p-4 text-sm text-gray-500">'
        + 'ระบบไม่แสดงคำตอบรายข้อและข้อเสนอแนะของนักศึกษาให้อาจารย์ '
        + 'หากต้องการดูรายละเอียดเพิ่มเติม กรุณาติดต่องานวิชาการ</div>');
  }

  /* ================================================================
     F4 — นำเข้าคำตอบจากไฟล์เดิม และส่งออกรายงาน
     ================================================================ */
  function csvCell(v) {
    var x = String(v == null ? '' : v);
    var keep = csvKeepZero(x);
    if (keep) return keep;
    return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x;
  }
  /* ตัวเลขที่ขึ้นต้นด้วยศูนย์ (รหัสวิชา รหัสนักศึกษา เลขบัตร) ต้องส่งออกเป็นข้อความ
     ไม่งั้น Excel เปิดไฟล์แล้วตัดศูนย์หน้าทิ้ง รหัสจะผิดทันที */
  function csvKeepZero(t) {
    return /^0[0-9]{2,}$/.test(t) ? '="' + t + '"' : null;
  }
  function csvDownload(name, rows) {
    var text = '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  window.evalExportReport = function () {
    var r = rptState();
    if (!r.data || !r.data.visible) { showToast('ยังไม่มีผลให้ส่งออก', 'error'); return; }
    var f = formByCode(r.code), d = r.data;
    var rows = [
      ['รายงานสรุปผลประเมินรายวิชา'],
      ['รายวิชา', s(f.subject_code) + ' ' + s(f.subject_name)],
      ['ปีการศึกษา', s(f.academic_year), 'ภาคการศึกษา', s(f.semester)],
      ['จำนวนผู้ตอบ', d.n],
      ['วิธีคิด SD', s(d.sd_mode) === 'population' ? 'STDEVP (n)' : 'STDEV (n-1)'],
      ['ค่าเฉลี่ยรวมทุกด้าน (ถ่วงน้ำหนักรายข้อ)', fx((d.overall_item || {}).mean), 'SD', fx((d.overall_item || {}).sd)],
      ['ค่าเฉลี่ยรวมทุกด้าน (เฉลี่ยของค่าเฉลี่ยรายด้าน)', fx((d.overall_dim || {}).mean)],
      [],
      ['สรุปรายด้าน'], ['ด้าน', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล']
    ];
    (d.dimensions || []).forEach(function (x) {
      rows.push([DIM_NAME[x.dimension] || x.dimension, x.n, fx(x.mean), fx(x.sd), bandOf(x.mean)[1]]);
    });
    rows.push([], ['รายข้อ'], ['ด้าน', 'รหัสข้อ', 'หมวด', 'ข้อคำถาม', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล']);
    (d.items_all || []).forEach(function (x) {
      rows.push([DIM_NAME[x.dimension] || x.dimension, s(x.item_code), s(x.section), s(x.text), x.n, fx(x.mean), fx(x.sd), bandOf(x.mean)[1]]);
    });
    var tg = d.targets || [];
    if (tg.length) {
      rows.push([], ['รายอาจารย์ / รายแหล่งฝึก'], ['ประเภท', 'ชื่อ', 'จำนวนคำตอบ', 'Mean', 'SD', 'แปลผล']);
      tg.forEach(function (x) {
        rows.push([x.kind === 'site' ? 'แหล่งฝึก' : 'อาจารย์', s(x.name), x.n, fx(x.mean), fx(x.sd), bandOf(x.mean)[1]]);
      });
    }
    if ((r.comments || []).length) {
      rows.push([], ['ข้อเสนอแนะปลายเปิด (ไม่ระบุตัวผู้เขียน)'], ['ด้าน', 'เป้าหมาย', 'ข้อความ']);
      r.comments.forEach(function (x) {
        rows.push([DIM_NAME[x.dimension] || x.dimension, s(x.target_name), s(x.text_answer)]);
      });
    }
    csvDownload('สรุปผลประเมิน_' + s(f.subject_code) + '_' + s(f.academic_year) + '-' + s(f.semester) + '.csv', rows);
    showToast('ส่งออกไฟล์แล้ว');
  };

  /* ---------------- ตัวอ่าน CSV ---------------- */
  function parseCsv(text) {
    var rows = [], row = [], cur = '', q = false;
    text = String(text || '').replace(/^﻿/, '');
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return s(x) !== ''; }); });
  }

  // ตัดเลขข้อนำหน้าและช่องว่างซ้ำ เพื่อเทียบข้อความคำถามจากไฟล์กับในคลังข้อคำถาม
  function normText(v) {
    return s(v).replace(/^\d+(\.\d+)*\.?\s*/, '').replace(/\s+/g, ' ')
      .replace(/[​]/g, '').toLowerCase();
  }
  function headInfo(h) {
    h = s(h);
    var m = /^([\s\S]*?)\s*\[([\s\S]*)\]\s*$/.exec(h);
    var label = m ? s(m[1]) : h;
    var item = m ? s(m[2]) : '';
    var target = '';
    var t = /^([\s\S]*?)\s*\(([^()]*)\)\s*$/.exec(label);
    if (t) { label = s(t[1]); target = s(t[2]); }
    return { label: label, target: target, item: item, isText: !m };
  }
  function dimOfLabel(label) {
    if (/อาจารย์ผู้สอน/.test(label)) return 'teacher';
    if (/แหล่งฝึก/.test(label)) return 'site';
    if (/มีส่วนร่วม/.test(label)) return 'engage';
    if (/รายวิชา/.test(label)) return 'course';
    return '';
  }

  window.evalImportOpen = function () {
    var st = state();
    var f = formByCode(st.form);
    if (!f) return;
    showModal('นำเข้าคำตอบจากไฟล์เดิม — ' + esc(s(f.subject_name)),
      '<p class="text-sm text-gray-600 mb-2">ใช้ไฟล์ผลตอบแบบสอบถามจาก Google Forms '
      + 'โดยเปิดใน Google ชีต แล้วเลือก ไฟล์ → ดาวน์โหลด → <b>ค่าที่คั่นด้วยจุลภาค (.csv)</b></p>'
      + '<p class="text-xs text-gray-500 mb-3">ระบบจะจับคู่หัวคอลัมน์กับข้อคำถามในคลังให้เอง '
      + 'และ<b>ไม่นำเข้าคอลัมน์อีเมล</b> เก็บเพียงว่ามีผู้ตอบกี่ราย</p>'
      + '<input type="file" id="evalCsvFile" accept=".csv,text/csv" onchange="evalImportFile(event)" '
      + 'class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm">'
      + '<div id="evalCsvMsg" class="text-xs text-gray-500 mt-2"></div>',
      null, 'max-w-2xl');
  };

  window.evalImportFile = async function (ev) {
    var file = ev && ev.target && ev.target.files && ev.target.files[0];
    if (!file) return;
    var text = await file.text();
    window.evalImportPlan(text, file.name);
  };

  // อ่านไฟล์แล้วทำแผนนำเข้า พร้อมบอกเหตุผลรายคอลัมน์ที่ข้าม
  window.evalImportPlan = function (text, fileName) {
    var st = state();
    var f = formByCode(st.form);
    if (!f) return null;
    var rows = parseCsv(text);
    if (rows.length < 2) { showToast('ไฟล์ไม่มีข้อมูลคำตอบ', 'error'); return null; }

    var heads = rows[0], data = rows.slice(1);
    var setOf = { course: s(f.set_course), teacher: s(f.set_teacher), site: s(f.set_site), engage: s(f.set_engage) };
    var index = {};   // dimension → { normText → item }
    Object.keys(setOf).forEach(function (d) {
      if (!setOf[d]) return;
      index[d] = { rating: {}, text: null, codes: {} };
      itemsOf(setOf[d]).forEach(function (it) {
        if (s(it.input_type) === 'text') { if (!index[d].text) index[d].text = it; return; }
        index[d].rating[normText(it.statement_th)] = it;
        index[d].codes[normText(s(it.item_code))] = it;
      });
    });

    var cols = [], skipped = [], targets = { teacher: {}, site: {} };
    heads.forEach(function (h, ci) {
      var info = headInfo(h);
      var dim = dimOfLabel(info.label);
      if (!dim) { if (s(h)) skipped.push({ head: s(h), why: 'ไม่ใช่คอลัมน์ของแบบประเมิน (เช่น เวลา/อีเมล)' }); return; }
      if (!setOf[dim]) { skipped.push({ head: s(h), why: 'แบบประเมินนี้ไม่ได้เปิดด้าน ' + (DIM_NAME[dim] || dim) }); return; }
      var idx = index[dim];
      var it = null;
      if (info.isText) it = idx.text;
      else it = idx.rating[normText(info.item)] || idx.codes[normText(s(info.item).split(/\s+/)[0])] || null;
      if (!it) { skipped.push({ head: s(h), why: info.isText ? 'ชุดข้อคำถามไม่มีช่องข้อเสนอแนะ' : 'ไม่พบข้อคำถามนี้ในคลัง' }); return; }
      var kind = (dim === 'teacher' || dim === 'site') ? dim : '';
      if (kind && info.target) targets[kind][info.target] = 1;
      cols.push({ ci: ci, dim: dim, set: setOf[dim], item: s(it.item_code), kind: kind, name: kind ? info.target : '', isText: info.isText });
    });

    var have = {};
    targetsOf(f.form_code).forEach(function (t) { have[s(t.target_kind) + '\u0001' + s(t.target_name)] = 1; });
    var newTargets = [];
    ['teacher', 'site'].forEach(function (k) {
      Object.keys(targets[k]).forEach(function (n) { if (!have[k + '\u0001' + n]) newTargets.push({ kind: k, name: n }); });
    });

    var plan = { form: s(f.form_code), cols: cols, skipped: skipped, newTargets: newTargets, rows: data, file: fileName || '' };
    APP._evalImport = plan;

    var byDim = {};
    cols.forEach(function (c) { byDim[c.dim] = (byDim[c.dim] || 0) + 1; });

    showModal('ตรวจก่อนนำเข้า — ' + esc(s(f.subject_name)),
      '<div class="space-y-3">'
      + '<div class="grid grid-cols-2 sm:grid-cols-3 gap-3">'
      + statCard('users', 'ชุดคำตอบในไฟล์', data.length, 'ราย', 'bg-blue-500')
      + statCard('check-circle', 'คอลัมน์ที่จับคู่ได้', cols.length, 'คอลัมน์', 'bg-emerald-500', statOf(cols.length, cols.length + skipped.length, 'คอลัมน์'))
      + statCard('alert-triangle', 'คอลัมน์ที่ข้าม', skipped.length, 'คอลัมน์', 'bg-amber-500', statOf(skipped.length, cols.length + skipped.length, 'คอลัมน์'))
      + '</div>'
      + '<div class="flex flex-wrap gap-1">' + Object.keys(byDim).map(function (k) {
        return badge((DIM_NAME[k] || k) + ' ' + byDim[k] + ' คอลัมน์', 'bg-blue-50 text-blue-700');
      }).join('') + '</div>'
      + (newTargets.length
        ? '<div class="bg-sky-50 border border-sky-100 rounded-xl p-3">'
        + '<p class="text-sm text-sky-800 mb-1">จะเพิ่มรายชื่อใหม่ให้ ' + newTargets.length + ' รายการ</p>'
        + '<p class="text-xs text-sky-700">' + esc(newTargets.map(function (t) { return t.name; }).join(' · ')) + '</p></div>'
        : '')
      + (skipped.length
        ? '<details class="border border-gray-100 rounded-xl"><summary class="cursor-pointer px-3 py-2 text-sm text-gray-700">'
        + 'ดูคอลัมน์ที่ข้าม (' + skipped.length + ')</summary>'
        + '<div class="px-3 pb-3 overflow-auto" style="max-height:220px"><table class="w-full text-xs">'
        + skipped.map(function (x) {
          return '<tr class="border-t border-gray-50"><td class="py-1 pr-2 text-gray-700">' + esc(x.head.slice(0, 80)) + '</td>'
            + '<td class="py-1 text-gray-400 whitespace-nowrap">' + esc(x.why) + '</td></tr>';
        }).join('') + '</table></div></details>'
        : '')
      + '<p class="text-xs text-gray-500">การนำเข้าจะเพิ่มชุดคำตอบใหม่ทับของเดิมไม่ได้ '
      + 'ถ้าเคยนำเข้าไฟล์นี้ไปแล้ว ให้กดล้างคำตอบที่นำเข้าก่อน</p>'
      + '<div>' + btn('evalImportClear()', 'trash-2', 'ล้างคำตอบที่เคยนำเข้าของวิชานี้', 'border border-red-200 text-red-600 hover:bg-red-50') + '</div>'
      + '<div id="evalImportMsg" class="text-sm text-gray-600"></div>'
      + '</div>',
      cols.length && data.length ? function () { return window.evalImportRun(); } : null, 'max-w-2xl');
    if (window.lucide) lucide.createIcons();
    return plan;
  };

  // แปลงหนึ่งแถวของไฟล์เป็นรายการคำตอบตามแผน
  window.evalImportRowPayload = function (plan, row) {
    var out = [];
    plan.cols.forEach(function (c) {
      var raw = s(row[c.ci]);
      if (raw === '') return;
      if (c.isText) {
        if (/^[-_.\s]*$/.test(raw) || raw === 'ไม่มี') return;
        out.push({ d: c.dim, s: c.set, i: c.item, k: c.kind || '', t: c.name || '', v: '', x: raw });
      } else {
        var v = parseFloat(raw);
        if (!isFinite(v)) return;
        out.push({ d: c.dim, s: c.set, i: c.item, k: c.kind || '', t: c.name || '', v: String(v), x: '' });
      }
    });
    return out;
  };

  window.evalImportRun = async function () {
    var plan = APP._evalImport;
    if (!plan) return;
    var msg = document.getElementById('evalImportMsg');
    function say(t) { if (msg) msg.textContent = t; }

    try {
      // เพิ่มรายชื่ออาจารย์/แหล่งฝึกที่ยังไม่มี เพื่อให้รายงานจับกลุ่มได้ถูก
      for (var i = 0; i < plan.newTargets.length; i++) {
        var t = plan.newTargets[i];
        await GSheetDB.create({
          type: 'eval_target', form_code: plan.form, target_kind: t.kind,
          target_name: t.name, sort_order: 90 + i, status: 'ใช้งาน', updated_by: who()
        }, { noRefresh: i < plan.newTargets.length - 1 });
      }

      var total = plan.rows.length, done = 0, CH = 10;
      for (var a = 0; a < total; a += CH) {
        var batch = plan.rows.slice(a, a + CH).map(function (r) {
          return { a: window.evalImportRowPayload(plan, r) };
        }).filter(function (x) { return x.a.length; });
        if (!batch.length) continue;
        var res = await rpc('ems_eval_import', { p_form: plan.form, p_rows: batch });
        if (res && res.error) throw new Error(res.error === 'forbidden' ? 'บทบาทของคุณไม่มีสิทธิ์นำเข้า' : res.error);
        done += batch.length;
        say('นำเข้าแล้ว ' + done + ' จาก ' + total + ' ชุด…');
      }
      APP._evalImport = null;
      closeModal();
      showToast('นำเข้าคำตอบเรียบร้อย ' + done + ' ชุด');
      await GSheetDB.refreshTab('eval_target');
      if (typeof renderCurrentPage === 'function') renderCurrentPage();
    } catch (e) {
      say('');
      showToast('นำเข้าไม่สำเร็จ · ' + (e.message || e), 'error');
    }
  };

  window.evalImportClear = async function () {
    var st = state();
    var code = (APP._evalImport && APP._evalImport.form) || s(st.form);
    if (!code) return;
    if (!confirm('ล้างคำตอบที่นำเข้าจากไฟล์ทั้งหมดของวิชานี้ใช่หรือไม่\n(คำตอบที่นักศึกษาตอบในระบบจะไม่ถูกลบ)')) return;
    try {
      var r = await rpc('ems_eval_import_clear', { p_form: code });
      if (r && r.error) throw new Error(r.error === 'forbidden' ? 'บทบาทของคุณไม่มีสิทธิ์' : r.error);
      showToast('ล้างคำตอบที่นำเข้าแล้ว ' + ((r && r.removed) || 0) + ' ชุด');
    } catch (e) { showToast('ล้างไม่สำเร็จ · ' + (e.message || e), 'error'); }
  };

  /* ================================================================
     จัดการชุดข้อคำถามจากหน้าตั้งค่าแบบประเมินได้เลย
     ไม่ต้องเด้งไปหน้าคลังข้อคำถามก่อนแล้วค่อยกลับมา
     ================================================================ */

  // สร้างชุดใหม่สำหรับด้านนี้ แล้วเลือกให้กับแบบประเมินที่กำลังตั้งค่าอยู่ทันที
  window.evalDimNewSet = function (dim) {
    var f = formByCode(state().form);
    showModal('สร้างชุดข้อคำถามใหม่ — ' + esc(DIM_NAME[dim] || dim),
      '<p class="text-sm text-gray-600 mb-3">สร้างแล้วระบบจะเลือกชุดนี้ให้กับ '
      + '<b>' + esc(s(f && f.subject_name)) + '</b> โดยอัตโนมัติ จากนั้นค่อยเพิ่มข้อคำถามได้</p>'
      + setFormHTML({ dimension: dim, scale_max: '5', status: 'ใช้งาน' }),
      function () { return window.evalDimSaveNewSet(dim); }, 'max-w-xl');
  };
  window.evalDimSaveNewSet = async function (dim) {
    var v = readSetForm(); if (!v) return;
    v.type = 'eval_itemset';
    v.dimension = dim;                       // ล็อกด้านไว้ตามแถวที่กดมา
    v.set_code = newSetCode(dim);
    v.sort_order = itemsets().length + 1;
    var r = await GSheetDB.create(v);
    if (!r || !r.isOk) { showToast('สร้างชุดไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    var d = state().draft;
    if (d) d[SET_FIELD[dim]] = v.set_code;
    closeModal();
    showToast('สร้างชุด "' + v.set_name + '" และเลือกให้แล้ว — เพิ่มข้อคำถามได้เลย');
    renderCurrentPage();
  };

  window.evalDimEditSet = function (dim) {
    var d = state().draft; if (!d) return;
    var set = setByCode(d[SET_FIELD[dim]]);
    if (!set) { showToast('ยังไม่ได้เลือกชุดข้อคำถามของด้านนี้', 'error'); return; }
    showModal('แก้ข้อมูลชุด — ' + esc(s(set.set_name)), setFormHTML(set),
      function () { return window.evalDimSaveSet(dim); }, 'max-w-xl');
  };
  window.evalDimSaveSet = async function (dim) {
    var d = state().draft; if (!d) return;
    var set = setByCode(d[SET_FIELD[dim]]); if (!set) return;
    var v = readSetForm(); if (!v) return;
    v.dimension = s(set.dimension);          // ย้ายด้านจากตรงนี้ไม่ได้ กันแบบประเมินอื่นพัง
    var r = await GSheetDB.update(Object.assign({}, set, v));
    if (!r || !r.isOk) { showToast('บันทึกไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    closeModal(); showToast('บันทึกแล้ว'); renderCurrentPage();
  };

  // ลบได้เฉพาะชุดที่ไม่มีแบบประเมินอื่นใช้อยู่
  window.evalDimDeleteSet = async function (dim) {
    var st = state(), d = st.draft; if (!d) return;
    var set = setByCode(d[SET_FIELD[dim]]); if (!set) return;
    var used = forms().filter(function (x) {
      return s(x.form_code) !== s(st.form)
        && DIMS.some(function (dd) { return s(x[SET_FIELD[dd[0]]]) === s(set.set_code); });
    });
    if (used.length) {
      showToast('ลบไม่ได้ — มีอีก ' + used.length + ' รายวิชาใช้ชุดนี้อยู่', 'error');
      return;
    }
    if (!confirm('ลบชุด "' + s(set.set_name) + '" พร้อมข้อคำถามทั้งหมดใช่หรือไม่')) return;
    var items = itemsOf(set.set_code);
    for (var i = 0; i < items.length; i++) await GSheetDB.delete(items[i], { noRefresh: true });
    var r = await GSheetDB.delete(set);
    if (!r || !r.isOk) { showToast('ลบไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    d[SET_FIELD[dim]] = '';
    showToast('ลบชุดแล้ว — ด้านนี้ถูกปิดไว้ก่อน');
    renderCurrentPage();
  };

  /* ไปจัดการข้อคำถามในคลัง แล้วกลับมาที่แบบประเมินเดิมได้ด้วยปุ่มเดียว
     บันทึกการตั้งค่าให้ก่อนเสมอ จะได้ไม่เสียสิ่งที่เพิ่งแก้ไว้ */
  window.evalDimManageItems = async function (dim) {
    var st = state(), d = st.draft; if (!d) return;
    var code = s(d[SET_FIELD[dim]]);
    if (!code) { showToast('ยังไม่ได้เลือกชุดข้อคำถามของด้านนี้', 'error'); return; }
    await window.evalSaveForm(true);
    st.bankReturn = s(st.form);
    st.set = code;
    if (typeof navigateTo === 'function') navigateTo('evalBank');
    else { st.tab = 'evalBank'; renderCurrentPage(); }
  };
  window.evalBankBack = function () {
    var st = state();
    var code = s(st.bankReturn);
    st.bankReturn = '';
    st.form = code; st.draft = null;
    if (typeof navigateTo === 'function') navigateTo('evalSetup');
    else renderCurrentPage();
  };

  /* ================================================================
     ดูตัวอย่างแบบประเมินก่อนเปิดให้นักศึกษา
     แสดงหน้าตาเดียวกับที่นักศึกษาเห็น แต่กดให้คะแนนไม่ได้
     ================================================================ */
  window.evalPreviewForm = function (code) {
    var st = state();
    var f = formByCode(code || st.form);
    if (!f) return;
    var d = (st.draft && st.draft.form_code === s(f.form_code)) ? st.draft : null;

    // ใช้ค่าที่กำลังแก้อยู่บนหน้าจอ จะได้เห็นผลก่อนกดบันทึก
    var view = d ? Object.assign({}, f, {
      set_course: d.set_course, set_teacher: d.set_teacher,
      set_site: d.set_site, set_engage: d.set_engage
    }) : f;
    var blocks = d ? previewBlocks(view, d.teachers, d.sites) : answerBlocks(view);
    var total = blocks.reduce(function (t, b) { return t + countRating(b.set); }, 0);

    blocks.forEach(function (b, i) { b.__i = i; });

    var hTitle = d ? s(d.header_title) : s(f.header_title);
    var hNote = d ? s(d.header_note) : s(f.header_note);
    var heads = d ? (d.headings || []) : headingsOf(f.form_code).map(function (h) {
      return { position: s(h.position) || 'top', title: s(h.title), note: s(h.note) };
    });
    function headAt(pos) {
      return heads.filter(function (h) { return (h.position || 'top') === pos; }).map(function (h) {
        return '<div class="bg-primaryLight border border-blue-100 rounded-xl px-3 py-2 mb-2">'
          + '<p class="font-semibold text-primary text-sm">' + esc(h.title) + '</p>'
          + (h.note ? '<p class="text-xs text-gray-600 mt-0.5 whitespace-pre-line">' + esc(h.note) + '</p>' : '')
          + '</div>';
      }).join('');
    }

    var body = blocks.map(function (b) {
      var items = itemsOf(b.set);
      var max = parseInt(s(setByCode(b.set) && setByCode(b.set).scale_max), 10) || 5;
      var rows = items.map(function (it) {
        if (s(it.input_type) === 'text') {
          return '<div class="px-4 py-3 border-t border-gray-50">'
            + '<p class="text-sm text-gray-700 mb-1">' + esc(s(it.statement_th)) + '</p>'
            + '<div class="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm text-gray-300 bg-gray-50">'
            + 'ช่องพิมพ์ข้อเสนอแนะ</div></div>';
        }
        var sc = [];
        for (var v = max; v >= 1; v--) sc.push(v);
        return '<div class="flex flex-wrap items-center gap-3 px-4 py-3 border-t border-gray-50">'
          + '<p class="flex-1 min-w-[14rem] text-sm text-gray-700">'
          + (s(it.item_code) && /^\d/.test(s(it.item_code)) ? '<span class="font-mono text-gray-400 mr-1">' + esc(s(it.item_code)) + '</span>' : '')
          + esc(s(it.statement_th)) + '</p>'
          + '<div class="flex gap-1">' + sc.map(function (v) {
            return '<span class="inline-flex items-center justify-center w-8 h-8 rounded-xl border border-gray-200 text-sm text-gray-400">' + v + '</span>';
          }).join('') + '</div></div>';
      }).join('');
      var lead2 = (b.__i === 0 || blocks[b.__i - 1].dim !== b.dim) ? headAt(b.dim) : '';
      return lead2 + '<div class="border border-gray-100 rounded-xl mb-3 overflow-hidden">'
        + '<div class="px-4 py-2 bg-surface flex items-center justify-between">'
        + '<span class="text-sm font-semibold text-gray-800 flex items-center gap-2">'
        + '<i data-lucide="' + DIM_ICON[b.dim] + '" class="w-4 h-4 text-primary"></i>' + esc(b.title) + '</span>'
        + '<span class="text-xs text-gray-400">' + countRating(b.set) + ' ข้อ</span></div>'
        + rows + '</div>';
    }).join('');

    showModal('ตัวอย่างแบบประเมิน — ' + esc(s(f.subject_name)),
      '<div class="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-3">'
      + '<p class="text-sm text-gray-700">นี่คือหน้าตาที่นักศึกษาจะเห็น — ตอบทั้งหมด <b class="text-primary">' + total + '</b> ข้อ</p>'
      + '<p class="text-xs text-gray-500 mt-1">ในตัวอย่างนี้กดให้คะแนนไม่ได้ '
      + (d ? 'และแสดงตามค่าที่กำลังแก้อยู่บนหน้าจอ (ยังไม่ได้บันทึก)' : '') + '</p></div>'
      + '<p class="text-lg font-bold text-gray-800 mb-1">' + esc(hTitle || s(f.subject_name)) + '</p>'
      + (hNote ? '<p class="text-sm text-gray-600 mb-3 whitespace-pre-line">' + esc(hNote) + '</p>' : '')
      + headAt('top')
      + (blocks.length ? body : warnBox('ยังไม่ได้เลือกชุดข้อคำถามของด้านใดเลย')),
      null, 'max-w-3xl');
    if (window.lucide) lucide.createIcons();
  };

  // กล่องคำถามที่จะเกิดขึ้นจากร่างที่กำลังแก้อยู่ (ยังไม่ได้บันทึกลงฐานข้อมูล)
  function previewBlocks(f, teachers, sites) {
    var out = [];
    if (s(f.set_course)) out.push({ dim: 'course', set: s(f.set_course), title: DIM_NAME.course });
    if (s(f.set_teacher)) (teachers || []).forEach(function (t) {
      out.push({ dim: 'teacher', set: s(f.set_teacher), title: 'อาจารย์ผู้สอน — ' + s(t.name) });
    });
    if (s(f.set_site)) (sites || []).forEach(function (t) {
      out.push({ dim: 'site', set: s(f.set_site), title: 'แหล่งฝึกภาคปฏิบัติ — ' + s(t.name) });
    });
    if (s(f.set_engage)) out.push({ dim: 'engage', set: s(f.set_engage), title: DIM_NAME.engage });
    return out;
  }

  /* ================================================================
     ส่งผลประเมินให้ผู้สอนและผู้ประสานงานรายวิชา
     ก่อนกดส่ง อาจารย์เปิดดูไม่ได้เลย (ฐานข้อมูลเป็นผู้บังคับ ไม่ใช่หน้าจอ)
     ================================================================ */
  window.evalRelease = async function (code, on) {
    var f = formByCode(code);
    if (!f) return;
    var names = targetsOf(code, 'teacher').map(function (t) { return s(t.target_name); });
    var coord = s(f.coordinator);
    if (on) {
      var who2 = names.slice();
      if (coord && who2.indexOf(coord) < 0) who2.push(coord + ' (ผู้ประสานงานรายวิชา)');
      if (!who2.length) { showToast('ยังไม่มีอาจารย์ผู้สอนหรือผู้ประสานงานรายวิชาให้ส่งผล', 'error'); return; }
      if (!confirm('ส่งผลประเมินของ "' + s(f.subject_name) + '" ให้ดูใช่หรือไม่\n\n'
        + who2.join('\n')
        + '\n\nแต่ละคนจะเห็นเฉพาะค่าเฉลี่ยรายด้าน ไม่เห็นคำตอบรายข้อและไม่เห็นว่าใครเป็นผู้ตอบ')) return;
    } else {
      if (!confirm('ยกเลิกการส่งผลของ "' + s(f.subject_name) + '" ใช่หรือไม่\nอาจารย์จะกลับไปเปิดดูไม่ได้')) return;
    }
    var r = await GSheetDB.update(Object.assign({}, f, {
      released: on ? '✓' : '',
      released_at: on ? today() : '',
      released_by: on ? who() : ''
    }));
    if (!r || !r.isOk) { showToast('บันทึกไม่สำเร็จ · ' + ((r && r.error) || ''), 'error'); return; }
    showToast(on ? 'ส่งผลให้ผู้สอนแล้ว' : 'ยกเลิกการส่งผลแล้ว');
    renderCurrentPage();
  };

  // ปุ่มส่ง/ยกเลิกการส่งผลประเมิน ใช้ทั้งในหน้ารายงานและหน้าตั้งค่า
  function releaseButton(f) {
    if (!f) return '';
    return s(f.released)
      ? btn("evalRelease('" + esc(s(f.form_code)) + "',false)", 'undo-2', 'ยกเลิกการส่งผล',
        'border border-sky-200 text-sky-700 hover:bg-sky-50')
      : btn("evalRelease('" + esc(s(f.form_code)) + "',true)", 'send', 'ส่งผลให้ผู้สอน',
        'bg-primary text-white hover:bg-primaryDark');
  }

  /* ---------------- หัวเรื่อง ---------------- */
  function header(title, icon, sub) {
    return '<div class="mb-4">'
      + '<h2 class="text-xl font-bold text-gray-800"><i data-lucide="' + icon + '" class="w-6 h-6 inline mr-2"></i>' + esc(title) + '</h2>'
      + (sub ? '<p class="text-sm text-gray-500 mt-1">' + esc(sub) + '</p>' : '')
      + '</div>';
  }

  /* ================= ต่อเข้ากับระบบเดิม ================= */
  // เมนูย่อยแต่ละอันเป็นหน้าของตัวเอง แถบเมนูซ้ายจึงไฮไลต์ถูกและปุ่มย้อนกลับของเบราว์เซอร์ทำงานตามปกติ
  var EV_PAGES = {
    evalDo: doPage, evalReport: reportPage, evalMine: minePage,
    evalSetup: setupPage, evalBank: bankPage
  };
  window.evalPages = EV_PAGES;

  (function () {
    var orig = window.getPageContent;
    if (typeof orig !== 'function') return;
    window.getPageContent = function (page) {
      if (EV_PAGES[page]) { state().tab = page; return EV_PAGES[page](); }
      return orig.apply(this, arguments);
    };
  })();

  (function () {
    // แทรกปุ่มเมนูให้ปลอดภัย
    //   เมนูอ้างอิงบางตัวอยู่ในกลุ่มที่พับได้ จึงไม่ใช่ลูกโดยตรงของแถบเมนู
    //   ต้องไต่ขึ้นไปหาบรรพบุรุษที่เป็นลูกของแถบเมนูก่อน ไม่งั้น insertBefore จะล้มเหลว
    function insertNav(nav, el, selector) {
      var ref = nav.querySelector(selector);
      while (ref && ref.parentNode && ref.parentNode !== nav) ref = ref.parentNode;
      if (ref && ref.parentNode === nav) nav.insertBefore(el, ref);
      else nav.appendChild(el);
    }

    var orig = window.buildSidebar;
    if (typeof orig !== 'function') return;
    window.buildSidebar = function () {
      orig.apply(this, arguments);
      try { addItem(); } catch (e) { console.warn('เพิ่มเมนู ประเมินผลรายวิชา ไม่สำเร็จ:', e); }
    };

    // [หน้า, ชื่อเมนู, สิทธิ์ที่ต้องมี]
    var EV_SUB = [
      ['evalDo', 'ประเมินรายวิชา', 'evalDo'],
      ['evalReport', 'ภาพรวมผลประเมิน', 'evalReport'],
      ['evalMine', 'ผลประเมินของฉัน', 'evalMine'],
      ['evalSetup', 'ตั้งค่าแบบประเมิน', 'evalSetup'],
      ['evalBank', 'คลังข้อคำถาม', 'evalSetup']
    ];
    var NAV_CLASS = 'nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-gray-700 hover:bg-surface hover:text-primary transition';

    function addItem() {
      var perms = (APP.permissions && APP.permissions[APP.currentRole]) || {};
      if (!perms.evalCourse) return;
      var nav = document.getElementById('sidebarNav');
      if (!nav || nav.querySelector('[data-eval-menu]')) return;

      var subs = EV_SUB.filter(function (x) { return perms[x[2]]; });
      if (!subs.length) return;
      var here = APP.currentPage;
      // วางไว้ก่อนกลุ่ม "ผลการศึกษา" — querySelector คืนตัวที่อยู่ต้นเอกสารที่สุด
      // ไม่ใช่ตัวแรกตามลำดับที่เขียนในรายการ จึงได้ตำแหน่งที่ต้องการเสมอ
      var anchor = '[data-page="grades"], [data-page="engResults"], '
        + '[data-page="ploAssess"], [data-page="survey"], [data-page="services"]';

      // มีเมนูเดียว (นักศึกษา/อาจารย์) ก็ไม่ต้องทำเป็นกลุ่มพับให้กดสองครั้ง
      if (subs.length === 1) {
        var one = document.createElement('button');
        one.setAttribute('onclick', "navigateTo('" + subs[0][0] + "')");
        one.setAttribute('data-page', subs[0][0]);
        one.setAttribute('data-eval-menu', '1');
        one.className = NAV_CLASS;
        one.innerHTML = '<i data-lucide="star" class="w-5 h-5 flex-shrink-0"></i>' + subs[0][1];
        insertNav(nav, one, anchor);
        if (window.lucide) lucide.createIcons();
        return;
      }

      var open = subs.some(function (x) { return x[0] === here; });
      var box = document.createElement('div');
      box.className = 'dropdown-item' + (open ? ' dropdown-open' : '');
      box.setAttribute('data-eval-menu', '1');
      box.innerHTML =
        '<button onclick="toggleDropdown(this)" class="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-gray-700 hover:bg-surface transition">'
        + '<span class="flex items-center gap-3"><i data-lucide="star" class="w-5 h-5 flex-shrink-0"></i>ประเมินผลรายวิชา</span>'
        + '<i data-lucide="chevron-down" class="w-4 h-4 transition-transform"' + (open ? ' style="transform:rotate(180deg)"' : '') + '></i>'
        + '</button>'
        + '<div class="dropdown-menu ml-8 mt-1 space-y-1">'
        + subs.map(function (x) {
          var on = here === x[0];
          return '<button onclick="navigateTo(\'' + x[0] + '\')" data-page="' + x[0] + '" '
            + 'class="nav-item w-full text-left px-3 py-2 rounded-lg text-sm transition '
            + (on ? 'bg-primaryLight text-primary font-semibold' : 'text-gray-600 hover:bg-surface hover:text-primary') + '">'
            + x[1] + '</button>';
        }).join('')
        + '</div>';
      insertNav(nav, box, anchor);
      if (window.lucide) lucide.createIcons();
    }
  })();
})();
