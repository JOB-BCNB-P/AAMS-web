/* ================================================================
   curriculum.js — เมนู "ข้อมูลหลักสูตร"
   ----------------------------------------------------------------
   รองรับหลายฉบับ (2565 และฉบับปรับปรุงในอนาคต เช่น 2570)
   เลือกดูได้จากปุ่มเลือกฉบับด้านบน

   ตารางที่ใช้
     curriculum        : หัวเรื่องของหลักสูตรแต่ละฉบับ (หมวดที่ 1 ข้อมูลทั่วไป)
     curriculum_course : รายวิชาในหลักสูตร พร้อมชื่อไทย/อังกฤษ หน่วยกิต น(ท-ป-ค)
     curriculum_plo    : PLO และ Sub-PLO พร้อมกลยุทธ์การสอนและการวัดประเมินผล
     curriculum_map    : แผนที่กระจาย PLO สู่รายวิชา (I / R / M / P)

   สิทธิ์: ทุกคนที่เข้าสู่ระบบดูได้ — แก้ไขได้เฉพาะผู้ดูแลระบบและเจ้าหน้าที่งานวิชาการ
   ================================================================ */
(function () {
  'use strict';

  var TABS = [
    ['info', 'รายละเอียดหลักสูตร', 'file-text'],
    ['courses', 'รายวิชา', 'book-open'],
    ['plo', 'ผลลัพธ์การเรียนรู้ (PLOs)', 'target'],
    ['map', 'Curriculum Mapping', 'grid-3x3']
  ];

  // ระดับความรับผิดชอบในแผนที่กระจาย PLO
  var LEVELS = {
    I: { label: 'Introduce', th: 'เริ่มเรียนรู้', cls: 'bg-sky-100 text-sky-700' },
    R: { label: 'Reinforce', th: 'ฝึกซ้ำให้ชำนาญ', cls: 'bg-amber-100 text-amber-700' },
    M: { label: 'Master', th: 'เชี่ยวชาญ', cls: 'bg-emerald-100 text-emerald-700' },
    P: { label: 'Practice', th: 'ฝึกปฏิบัติ', cls: 'bg-indigo-100 text-indigo-700' }
  };

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function s(v) { return String(v == null ? '' : v).trim(); }
  function get(t) { return (typeof getDataByType === 'function' ? getDataByType(t) : []) || []; }

  function state() {
    if (!APP._cur) APP._cur = { tab: 'info', year: '', search: '' };
    if (!APP._cur.year) APP._cur.year = years()[0] || '';
    return APP._cur;
  }
  function years() {
    var ys = get('curriculum').map(function (c) { return s(c.curriculum_year); }).filter(Boolean);
    return ys.sort().reverse();
  }
  function curOf(y) {
    return get('curriculum').filter(function (c) { return s(c.curriculum_year) === s(y); })[0] || null;
  }
  function coursesOf(y) {
    return get('curriculum_course')
      .filter(function (c) { return s(c.curriculum_year) === s(y); })
      .sort(function (a, b) { return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0); });
  }
  function plosOf(y) {
    return get('curriculum_plo')
      .filter(function (p) { return s(p.curriculum_year) === s(y); })
      .sort(function (a, b) { return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0); });
  }
  function mapOf(y) {
    return get('curriculum_map').filter(function (m) { return s(m.curriculum_year) === s(y); });
  }
  function canEdit() {
    var roles = (APP._roles && APP._roles.length) ? APP._roles : [APP.currentRole];
    return roles.some(function (r) { return r === 'admin' || r === 'academic'; });
  }

  /* ---------------- โครงหน้า ---------------- */
  window.curriculumPage = function curriculumPage() {
    var st = state();
    var ys = years();
    /* ยังไม่มีหลักสูตรสักฉบับ — เดิมหน้าจบแค่นี้ จึงสร้างฉบับแรกไม่ได้เลย
       ตอนนี้ยังขึ้นข้อความเดิม แต่ต่อด้วยปุ่มสร้างสำหรับผู้มีสิทธิ์ */
    if (!ys.length) {
      return card('<div class="text-center py-16 text-gray-400">'
        + '<i data-lucide="book-x" class="w-10 h-10 mx-auto mb-3"></i>'
        + '<p>ยังไม่มีข้อมูลหลักสูตรในระบบ</p></div>'
        + '<div class="text-center">' + curBtn({
            label: 'สร้างหลักสูตรฉบับแรก', icon: 'plus', go: 'curNewCurriculum()', primary: true
          }) + '</div>');
    }

    var head = '<div class="flex flex-wrap items-start justify-between gap-3 mb-5">'
      + '<div><h2 class="text-xl font-bold text-gray-800 flex items-center gap-2">'
      + '<i data-lucide="graduation-cap" class="w-5 h-5 text-primary"></i>ข้อมูลหลักสูตร</h2>'
      + '<p class="text-sm text-gray-500 mt-0.5">รายละเอียดหลักสูตร รายวิชา และผลลัพธ์การเรียนรู้ระดับหลักสูตร</p></div>'
      + '<div><label class="block text-xs text-gray-600 mb-1">ฉบับหลักสูตร</label>'
      + '<select onchange="curSet(\'year\',this.value)" class="border border-gray-200 rounded-xl px-3 py-2 text-sm">'
      + ys.map(function (y) {
          return '<option value="' + esc(y) + '"' + (st.year === y ? ' selected' : '') + '>ฉบับปรับปรุง พ.ศ. ' + esc(y) + '</option>';
        }).join('')
      + '</select></div></div>';

    var tabs = '<div class="flex flex-wrap gap-2 mb-5 border-b border-gray-100 pb-3">'
      + TABS.map(function (t) {
          var on = st.tab === t[0];
          return '<button onclick="curSet(\'tab\',\'' + t[0] + '\')" class="px-3.5 py-2 rounded-xl text-sm flex items-center gap-2 transition '
            + (on ? 'bg-primary text-white' : 'text-gray-600 hover:bg-surface') + '">'
            + '<i data-lucide="' + t[2] + '" class="w-4 h-4"></i>' + t[1] + '</button>';
        }).join('')
      + '</div>';

    var body = st.tab === 'courses' ? coursesTab(st.year)
      : st.tab === 'plo' ? ploTab(st.year)
      : st.tab === 'map' ? mapTab(st.year)
      : infoTab(st.year);

    return card(head + tabs + editBar(st) + body);
  };

  function card(inner) {
    return '<div class="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 md:p-6">' + inner + '</div>';
  }

  window.curSet = function (k, v) {
    var st = state();
    st[k] = v;
    if (k === 'year') st.search = '';
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  };

  /* ---------------- แท็บ 1 : รายละเอียดหลักสูตร ---------------- */
  function row(label, val) {
    if (!s(val)) return '';
    return '<tr class="align-top"><td class="py-2 pr-4 text-gray-500 whitespace-nowrap w-52">' + esc(label) + '</td>'
      + '<td class="py-2 text-gray-800">' + esc(val) + '</td></tr>';
  }

  function infoTab(y) {
    var c = curOf(y);
    if (!c) return empty('ยังไม่มีรายละเอียดของหลักสูตรฉบับนี้');

    var basic = '<table class="w-full text-sm"><tbody>'
      + row('ชื่อหลักสูตร (ไทย)', c.title_th)
      + row('ชื่อหลักสูตร (อังกฤษ)', c.title_en)
      + row('ชื่อปริญญา (ไทย)', s(c.degree_full_th) + (s(c.degree_short_th) ? '  ·  ชื่อย่อ ' + s(c.degree_short_th) : ''))
      + row('ชื่อปริญญา (อังกฤษ)', s(c.degree_full_en) + (s(c.degree_short_en) ? '  ·  ชื่อย่อ ' + s(c.degree_short_en) : ''))
      + row('สถาบันอุดมศึกษา', c.institute)
      + row('คณะ', c.faculty)
      + row('วิทยาลัย', c.college)
      + row('ประเภทหลักสูตร', c.program_type)
      + row('ภาษาที่ใช้', c.language)
      + row('ระยะเวลาการศึกษา', s(c.study_years) ? s(c.study_years) + ' ปี' : '')
      + row('สถานภาพ', c.curriculum_status)
      + '</tbody></table>';

    // การ์ดหน่วยกิต
    var d = {};
    try { d = JSON.parse(s(c.detail_json) || '{}'); } catch (e) { d = {}; }
    var st2 = d['โครงสร้างหน่วยกิต'] || {};
    var chips = Object.keys(st2).map(function (k) {
      var big = k === 'รวม';
      return '<div class="rounded-xl px-4 py-3 ' + (big ? 'bg-primary text-white' : 'bg-surface') + '">'
        + '<p class="text-xs ' + (big ? 'text-white/80' : 'text-gray-500') + '">' + esc(k) + '</p>'
        + '<p class="text-lg font-bold">' + esc(st2[k]) + ' <span class="text-xs font-normal">หน่วยกิต</span></p></div>';
    }).join('');
    var credits = chips ? '<div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">' + chips + '</div>' : '';

    // หัวข้อบรรยายอื่น ๆ
    var more = Object.keys(d).filter(function (k) { return k !== 'โครงสร้างหน่วยกิต'; }).map(function (k) {
      var v = d[k];
      var inner = Array.isArray(v)
        ? '<ol class="list-decimal pl-5 space-y-1">' + v.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'
        : '<p>' + esc(v) + '</p>';
      return '<div class="border border-gray-100 rounded-xl p-4">'
        + '<h4 class="font-semibold text-sm text-gray-700 mb-2">' + esc(k) + '</h4>'
        + '<div class="text-sm text-gray-600 leading-relaxed">' + inner + '</div></div>';
    }).join('');

    return credits
      + '<div class="border border-gray-100 rounded-xl p-4 mb-4">' + basic + '</div>'
      + (more ? '<div class="grid md:grid-cols-2 gap-3">' + more + '</div>' : '')
      + (s(c.note) ? '<p class="text-xs text-gray-400 mt-4">' + esc(c.note) + '</p>' : '');
  }

  /* ---------------- แท็บ 2 : รายวิชา ---------------- */
  function coursesTab(y) {
    var st = state();
    var all = coursesOf(y);
    if (!all.length) return empty('ยังไม่มีรายวิชาของหลักสูตรฉบับนี้');

    var q = s(st.search).toLowerCase();
    var list = !q ? all : all.filter(function (c) {
      return (s(c.course_code) + ' ' + s(c.name_th) + ' ' + s(c.name_en)).toLowerCase().indexOf(q) >= 0;
    });

    var search = '<div class="flex flex-wrap items-center gap-3 mb-4">'
      + '<div class="flex-1 min-w-[220px] relative">'
      + '<i data-lucide="search" class="absolute left-3 top-2.5 w-4 h-4 text-gray-400"></i>'
      + '<input type="text" value="' + esc(st.search) + '" placeholder="ค้นหารหัสวิชา / ชื่อไทย / ชื่ออังกฤษ..." '
      + 'class="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl text-sm" '
      + 'oninput="clearTimeout(window._curSearchTimer);window._curSearchTimer=setTimeout(()=>curSet(\'search\',this.value),250)"></div>'
      + '<span class="text-sm text-gray-500">' + list.length + ' จาก ' + all.length + ' รายวิชา</span>'
      + '<button onclick="curExportCourses()" class="px-3 py-2 rounded-xl border border-gray-200 text-sm text-gray-600 hover:bg-surface flex items-center gap-2">'
      + '<i data-lucide="download" class="w-4 h-4"></i>ดาวน์โหลด CSV</button></div>';

    // จัดกลุ่มตามหมวด
    var groups = [], seen = {};
    list.forEach(function (c) {
      var g = s(c.course_group) || 'อื่น ๆ';
      if (!seen[g]) { seen[g] = []; groups.push(g); }
      seen[g].push(c);
    });

    var body = groups.map(function (g) {
      var rows = seen[g];
      var cr = rows.reduce(function (a, c) { return a + (Number(c.credits) || 0); }, 0);
      return '<div class="mb-5">'
        + '<div class="flex items-baseline justify-between mb-2">'
        + '<h4 class="font-semibold text-sm text-primary">' + esc(g) + '</h4>'
        + '<span class="text-xs text-gray-400">' + rows.length + ' วิชา · รวม ' + cr + ' หน่วยกิต</span></div>'
        + '<div class="overflow-x-auto"><table class="w-full text-sm">'
        + '<thead><tr class="bg-surface text-left">'
        + '<th class="px-3 py-2 font-semibold whitespace-nowrap">รหัสวิชา</th>'
        + '<th class="px-3 py-2 font-semibold">ชื่อรายวิชา</th>'
        + '<th class="px-3 py-2 font-semibold text-center whitespace-nowrap">หน่วยกิต</th>'
        + '<th class="px-3 py-2 font-semibold text-center whitespace-nowrap">ชั่วโมง/ภาค</th>'
        + (canEdit() ? '<th class="px-3 py-2 font-semibold text-center whitespace-nowrap">จัดการ</th>' : '')
        + '</tr></thead><tbody>'
        + rows.map(function (c) {
            return '<tr class="border-t border-gray-50 hover:bg-surface/60">'
              + '<td class="px-3 py-2.5 font-mono text-xs text-gray-600 whitespace-nowrap">' + esc(c.course_code) + '</td>'
              + '<td class="px-3 py-2.5"><div class="text-gray-800">' + esc(c.name_th) + '</div>'
              + (s(c.name_en) ? '<div class="text-xs text-gray-400 italic">' + esc(c.name_en) + '</div>' : '') + '</td>'
              + '<td class="px-3 py-2.5 text-center whitespace-nowrap text-gray-700">' + esc(c.credits)
              + '<span class="text-xs text-gray-400">(' + esc(c.h_theory) + '-' + esc(c.h_lab) + '-' + esc(c.h_self) + ')</span></td>'
              + '<td class="px-3 py-2.5 text-center whitespace-nowrap">' + termHoursCell(c) + '</td>'
              + (canEdit() ? '<td class="px-3 py-2.5 text-center whitespace-nowrap">' + rowOps('Course', c.__rowIndex) + '</td>' : '')
              + '</tr>';
          }).join('')
        + '</tbody></table></div></div>';
    }).join('');

    return search + (body || empty('ไม่พบรายวิชาที่ตรงกับคำค้น'));
  }

  /* ชั่วโมงต่อภาคการศึกษาตามเอกสารหลักสูตร
     วิชาบรรยาย/ทดลอง = ชั่วโมงต่อสัปดาห์ x 15 สัปดาห์
     วิชาภาคปฏิบัติ   = ชั่วโมงต่อสัปดาห์ x 45 (ตามที่เอกสารหลักสูตรระบุไว้) */
  function termHours(c) {
    var v = function (k) { var x = parseFloat(s(c[k])); return isFinite(x) ? x : 0; };
    return { theory: v('term_theory'), lab: v('term_lab'), practice: v('term_practice'), self: v('term_self') };
  }
  function termHoursCell(c) {
    var h = termHours(c);
    var contact = h.theory + h.lab + h.practice;
    if (!contact && !h.self) return '<span class="text-gray-300">-</span>';
    var part = [];
    if (h.theory) part.push('ทฤษฎี ' + h.theory);
    if (h.lab) part.push('ทดลอง ' + h.lab);
    if (h.practice) part.push('ปฏิบัติ ' + h.practice);
    if (h.self) part.push('ตนเอง ' + h.self);
    return '<span class="text-gray-800 font-semibold tabular-nums">' + contact + '</span>'
      + '<span class="block text-[11px] text-gray-400">' + part.join(' · ') + '</span>';
  }

  window.curExportCourses = function () {
    var st = state();
    var rows = coursesOf(st.year);
    var head = ['รหัสวิชา', 'ชื่อไทย', 'ชื่ออังกฤษ', 'หน่วยกิต', 'ทฤษฎี/สัปดาห์', 'ทดลอง/สัปดาห์', 'ตนเอง/สัปดาห์',
      'ทฤษฎี/ภาค', 'ทดลอง/ภาค', 'ปฏิบัติ/ภาค', 'ตนเอง/ภาค', 'หมวด'];
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var lines = [head.map(q).join(',')].concat(rows.map(function (c) {
      var h = termHours(c);
      return [c.course_code, c.name_th, c.name_en, c.credits, c.h_theory, c.h_lab, c.h_self,
        h.theory, h.lab, h.practice, h.self, c.course_group].map(q).join(',');
    }));
    var blob = new Blob([String.fromCharCode(0xFEFF) + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = 'curriculum_' + st.year + '_courses.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  /* ---------------- แท็บ 3 : PLOs ---------------- */
  function ploTab(y) {
    var all = plosOf(y);
    if (!all.length) return empty('ยังไม่มีผลลัพธ์การเรียนรู้ของหลักสูตรฉบับนี้');

    var mains = all.filter(function (p) { return !s(p.parent_code); });
    var subsOf = function (code) {
      return all.filter(function (p) { return s(p.parent_code) === s(code); });
    };

    var note = '<div class="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 text-xs text-gray-600 mb-4 flex items-start gap-2">'
      + '<i data-lucide="info" class="w-4 h-4 text-primary flex-shrink-0 mt-0.5"></i>'
      + '<span>ผลลัพธ์การเรียนรู้ระดับหลักสูตร (Program Learning Outcomes) '
      + 'คือสิ่งที่ผู้เรียนต้องทำได้เมื่อสิ้นสุดการเรียนการสอนตลอดหลักสูตร</span></div>';

    return note + mains.map(function (p) {
      var subs = subsOf(p.plo_code);
      return '<div class="border border-gray-100 rounded-xl p-4 mb-3">'
        + '<div class="flex items-start gap-3">'
        + '<span class="flex-shrink-0 w-14 text-center px-2 py-1 rounded-lg bg-primary text-white text-xs font-semibold">'
        + esc(p.plo_code) + '</span>'
        + '<p class="text-sm text-gray-800 leading-relaxed flex-1">' + esc(p.statement_th) + '</p>'
        + (canEdit() ? '<span class="flex-shrink-0 whitespace-nowrap">' + rowOps('Plo', p.__rowIndex) + '</span>' : '')
        + '</div>'
        + (subs.length
            ? '<ul class="mt-3 ml-16 space-y-1.5">' + subs.map(function (x) {
                var n = courseCountOf(x.plo_code);
                return '<li class="text-sm text-gray-600 flex gap-2">'
                  + '<span class="font-mono text-xs text-gray-400 flex-shrink-0 pt-0.5">' + esc(x.plo_code) + '</span>'
                  + '<span class="flex-1">' + esc(x.statement_th) + '</span>'
                  + '<span class="flex-shrink-0 text-xs px-2 py-0.5 rounded-lg '
                  + (n ? 'bg-surface text-gray-500' : 'bg-red-50 text-red-600') + '" '
                  + 'title="จำนวนรายวิชาที่รับผิดชอบผลลัพธ์ข้อนี้">'
                  + (n ? n + ' วิชา' : 'ยังไม่มีรายวิชา') + '</span>'
                  + (canEdit() ? '<span class="flex-shrink-0 whitespace-nowrap">' + rowOps('Plo', x.__rowIndex) + '</span>' : '')
                  + '</li>';
              }).join('') + '</ul>'
            : '')
        + (s(p.teaching_th) || s(p.assess_th)
            ? '<div class="grid md:grid-cols-2 gap-3 mt-3 ml-16">'
              + (s(p.teaching_th) ? block('กลยุทธ์/วิธีการสอน', p.teaching_th, 'bg-emerald-50 border-emerald-100') : '')
              + (s(p.assess_th) ? block('การวัดและประเมินผล', p.assess_th, 'bg-amber-50 border-amber-100') : '')
              + '</div>'
            : '')
        + '</div>';
    }).join('');
  }

  // นับจำนวนรายวิชาที่รับผิดชอบผลลัพธ์ข้อนั้น (จาก Curriculum Mapping)
  function courseCountOf(ploCode) {
    var st = state(), n = 0, seen = {};
    mapOf(st.year).forEach(function (m) {
      if (s(m.plo_code) !== s(ploCode)) return;
      var c = s(m.course_code);
      if (c && !seen[c]) { seen[c] = 1; n++; }
    });
    return n;
  }

  function block(title, text, cls) {
    return '<div class="rounded-xl border p-3 ' + cls + '">'
      + '<p class="text-xs font-semibold text-gray-700 mb-1">' + esc(title) + '</p>'
      + '<p class="text-xs text-gray-600 leading-relaxed whitespace-pre-line">' + esc(text) + '</p></div>';
  }

  /* ---------------- แท็บ 4 : Curriculum Mapping ---------------- */
  function mapTab(y) {
    var rows = mapOf(y);
    /* เดิมหน้านี้จบตรงนี้เมื่อยังไม่มีข้อมูล ทำให้กรอกแผนที่ครั้งแรกไม่ได้
       ตอนนี้ถ้ามีรายวิชาและ PLO แล้ว จะวาดตารางเปล่าให้กดกรอกทีละช่องได้ */
    if (!rows.length && !(canEdit() && coursesOf(y).length && plosOf(y).length)) {
      return empty('ยังไม่มีข้อมูลแผนที่กระจายความรับผิดชอบของหลักสูตรฉบับนี้'
        + (canEdit() ? ' — ต้องมีรายวิชาและผลลัพธ์การเรียนรู้ก่อนจึงจะกรอกได้' : ''));
    }

    var courses = coursesOf(y);
    var plos = plosOf(y).filter(function (p) { return s(p.parent_code); });
    if (!plos.length) plos = plosOf(y);

    var key = {};
    rows.forEach(function (m) { key[s(m.course_code) + '|' + s(m.plo_code)] = s(m.level); });

    var tally = {};
    rows.forEach(function (m) { var l = s(m.level); if (l) tally[l] = (tally[l] || 0) + 1; });
    var legend = '<div class="flex flex-wrap items-center gap-2 mb-4">'
      + Object.keys(LEVELS).map(function (k) {
          return '<span class="px-2.5 py-1 rounded-lg text-xs ' + LEVELS[k].cls + '">'
            + '<b>' + k + '</b> ' + esc(LEVELS[k].label) + ' · ' + esc(LEVELS[k].th)
            + (tally[k] ? ' <b>(' + tally[k] + ')</b>' : '') + '</span>';
        }).join('')
      + '<span class="text-xs text-gray-400 ml-auto">' + courses.length + ' รายวิชา × '
      + plos.length + ' ผลลัพธ์ย่อย · เลื่อนตารางไปทางขวาเพื่อดูให้ครบ</span></div>';

    // แถวบน: จัดกลุ่มตาม PLO หลัก เพื่อให้อ่านตารางกว้าง ๆ ได้ง่ายขึ้น
    var groups = [], last = null;
    plos.forEach(function (p) {
      var parent = s(p.parent_code) || s(p.plo_code);
      if (last && last.parent === parent) { last.span++; return; }
      last = { parent: parent, span: 1 };
      groups.push(last);
    });
    var mainOf = {};
    plosOf(y).forEach(function (p) { if (!s(p.parent_code)) mainOf[s(p.plo_code)] = p; });

    var head = '<tr class="bg-surface">'
      + '<th rowspan="2" class="px-3 py-2 text-left text-xs font-semibold sticky left-0 bg-surface z-10 align-bottom">รายวิชา</th>'
      + groups.map(function (g, i) {
          var m = mainOf[g.parent];
          return '<th colspan="' + g.span + '" class="px-1 py-1.5 text-center text-[10px] font-semibold whitespace-nowrap '
            + (i % 2 ? 'bg-blue-50/60' : '') + '" title="' + esc(m ? m.statement_th : '') + '">'
            + esc(g.parent.replace('PLO', 'PLO ')) + '</th>';
        }).join('')
      + '</tr><tr class="bg-surface">'
      + plos.map(function (p) {
          return '<th class="px-1 py-1.5 text-center text-[10px] font-normal text-gray-500 whitespace-nowrap" title="'
            + esc(p.statement_th) + '">' + esc(p.plo_code) + '</th>';
        }).join('') + '</tr>';

    var body = courses.map(function (c) {
      return '<tr class="border-t border-gray-50">'
        + '<td class="px-3 py-2 text-xs sticky left-0 bg-white z-10 whitespace-nowrap">'
        + '<span class="font-mono text-gray-400">' + esc(c.course_code) + '</span> ' + esc(c.name_th) + '</td>'
        + plos.map(function (p) {
            var lv = key[s(c.course_code) + '|' + s(p.plo_code)] || '';
            var face = lv
              ? '<span class="inline-block w-6 rounded text-[10px] font-bold ' + ((LEVELS[lv] || {}).cls || 'bg-gray-100 text-gray-600') + '">' + esc(lv) + '</span>'
              : '<span class="text-gray-200">·</span>';
            if (!canEdit()) return '<td class="px-1 py-2 text-center">' + face + '</td>';
            return '<td class="px-1 py-2 text-center">'
              + '<button onclick="curMapPick(\'' + esc(c.course_code) + '\',\'' + esc(p.plo_code) + '\')" '
              + 'class="rounded hover:bg-surface" title="กำหนดระดับความรับผิดชอบ">' + face + '</button></td>';
          }).join('') + '</tr>';
    }).join('');

    return legend + '<div class="overflow-x-auto border border-gray-100 rounded-xl">'
      + '<table class="w-full"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function empty(msg) {
    return '<div class="text-center py-14 text-gray-400 text-sm">'
      + '<i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2"></i><p>' + esc(msg) + '</p></div>';
  }

  /* ---------------- เติมข้อมูลรายวิชาจากหลักสูตรอัตโนมัติ ----------------
     ใช้ในฟอร์ม "เพิ่มรายวิชา" ของเมนูรายวิชาที่เปิดสอน
     พิมพ์รหัสวิชาแล้วชื่อไทย/อังกฤษ/หน่วยกิต จะถูกเติมให้ถ้าตรงกับหลักสูตร */
  /* เติมข้อมูลรายวิชาจากหลักสูตรให้อัตโนมัติ
     จับคู่ได้สองทาง เพราะผู้ใช้บางคนกรอกรหัสก่อน บางคนกรอกชื่อวิชาก่อน
       1) รหัสวิชา  — ตัดช่องว่างและไม่สนตัวพิมพ์ เช่น "GE 104" = "ge104"
       2) ชื่อวิชาภาษาไทย — ใช้เมื่อยังไม่ได้กรอกรหัส หรือกรอกรหัสที่ไม่มีในหลักสูตร
     เติมเฉพาะช่องที่ยังว่าง จึงไม่ทับสิ่งที่ผู้ใช้พิมพ์เอง */
  /* ================================================================
     ส่วนแก้ไขข้อมูลหลักสูตร
     ----------------------------------------------------------------
     เดิมไฟล์นี้อ่านอย่างเดียว ข้อมูลหลักสูตรจึงต้องกรอกตรงในฐานข้อมูล
     ทั้งที่ RLS เปิดให้ผู้ดูแลระบบและงานวิชาการเขียนได้อยู่แล้ว

     ข้อจำกัดที่ตั้งใจไว้ : รหัสวิชาและรหัส PLO ของแถวที่มีอยู่แล้ว
     แก้ไม่ได้ เพราะตาราง curriculum_map อ้างถึงด้วย "รหัสเป็นข้อความ"
     ไม่ใช่กุญแจจริง การแก้รหัสจึงต้องตามไปแก้หลายตารางพร้อมกัน
     ซึ่งทำให้ข้อมูลพังได้ถ้าสะดุดกลางทาง
     ================================================================ */

  function me() {
    return s((window.APP && APP.currentUser && (APP.currentUser.name || APP.currentUser.username)) || '');
  }
  function toast(msg, kind) {
    if (typeof showToast === 'function') showToast(msg, kind);
  }
  function redraw() {
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  /* ปุ่มที่มองเห็นเสมอ ถ้ากดไม่ได้ก็บอกเหตุผล ไม่ซ่อนหายไปเฉย ๆ */
  function curBtn(o) {
    var base = 'px-3 py-2 rounded-xl text-sm flex items-center gap-2 ';
    var cls = o.primary
      ? base + 'bg-primary text-white hover:bg-primaryDark'
      : base + 'border border-gray-200 text-gray-600 hover:bg-surface';
    if (o.why) {
      return '<button type="button" disabled title="' + esc(o.why) + '" class="' + base
        + 'border border-gray-200 text-gray-300">'
        + '<i data-lucide="' + esc(o.icon) + '" class="w-4 h-4"></i>' + esc(o.label) + '</button>';
    }
    return '<button type="button" onclick="' + esc(o.go) + '" class="' + cls + '">'
      + '<i data-lucide="' + esc(o.icon) + '" class="w-4 h-4"></i>' + esc(o.label) + '</button>';
  }

  function rowOps(kind, id) {
    return '<button type="button" onclick="curEdit' + kind + '(\'' + esc(id) + '\')" '
      + 'class="p-1 rounded hover:bg-gray-100" title="แก้ไข">'
      + '<i data-lucide="pencil" class="w-4 h-4"></i></button>'
      + '<button type="button" onclick="curDel' + kind + '(\'' + esc(id) + '\')" '
      + 'class="p-1 rounded text-gray-300 hover:text-red-600" title="ลบ">'
      + '<i data-lucide="trash-2" class="w-4 h-4"></i></button>';
  }

  /* แถบเครื่องมือใต้แท็บ — ปุ่มเปลี่ยนตามแท็บที่เปิดอยู่ */
  function editBar(st) {
    var why = canEdit() ? '' : 'แก้ไขได้เฉพาะผู้ดูแลระบบและงานวิชาการ';
    var btns = '';
    if (st.tab === 'info') {
      btns = curBtn({ label: 'แก้ไขรายละเอียดหลักสูตร', icon: 'pencil', go: 'curEditInfo()', primary: true, why: why })
        + curBtn({ label: 'สร้างหลักสูตรฉบับใหม่', icon: 'plus', go: 'curNewCurriculum()', why: why });
    } else if (st.tab === 'courses') {
      btns = curBtn({ label: 'เพิ่มรายวิชา', icon: 'plus', go: 'curAddCourse()', primary: true, why: why });
    } else if (st.tab === 'plo') {
      btns = curBtn({ label: 'เพิ่มผลลัพธ์การเรียนรู้', icon: 'plus', go: 'curAddPlo()', primary: true, why: why });
    } else {
      btns = '<span class="text-xs text-gray-400">'
        + (canEdit() ? 'กดที่ช่องในตารางเพื่อกำหนดระดับความรับผิดชอบ' : esc(why)) + '</span>';
    }
    return '<div class="flex flex-wrap items-center gap-2 mb-4">' + btns + '</div>';
  }

  /* ---------------- ตัวช่วยสร้างฟอร์ม ---------------- */
  function fld(id, label, val, opt) {
    opt = opt || {};
    var input = opt.area
      ? '<textarea id="' + id + '" rows="' + (opt.rows || 3) + '" class="w-full border rounded-xl px-3 py-2 text-sm">' + esc(val) + '</textarea>'
      : '<input id="' + id + '" value="' + esc(val) + '"' + (opt.ro ? ' readonly' : '')
        + ' class="w-full border rounded-xl px-3 py-2 text-sm' + (opt.ro ? ' text-gray-400' : '') + '">';
    return '<div' + (opt.wide ? ' class="col-span-2"' : '') + '>'
      + '<label class="block text-xs text-gray-600 mb-1">' + esc(label) + '</label>' + input
      + (opt.hint ? '<p class="text-xs text-gray-400 mt-1">' + esc(opt.hint) + '</p>' : '') + '</div>';
  }
  function v(id) { var el = document.getElementById(id); return el ? s(el.value) : ''; }

  /* บันทึกจริง — ทุกเส้นทางผ่านตัวนี้ตัวเดียว เพื่อให้แจ้งผลเหมือนกันหมด */
  async function save(payload, okMsg, tab) {
    if (typeof GSheetDB === 'undefined') { toast('ยังเชื่อมต่อฐานข้อมูลไม่ได้', 'error'); return false; }
    payload.updated_by = me();
    var r = payload.__rowIndex
      ? await GSheetDB.update(payload)
      : await GSheetDB.create(payload);
    if (!r || !r.isOk) {
      toast('บันทึกไม่สำเร็จ : ' + ((r && r.error) || 'ไม่ทราบสาเหตุ'), 'error');
      return false;
    }
    if (GSheetDB.refreshTab) { try { await GSheetDB.refreshTab(tab || payload.type); } catch (e) { } }
    if (typeof closeModal === 'function') closeModal();
    toast(okMsg || 'บันทึกแล้ว');
    redraw();
    return true;
  }
  async function remove(obj, okMsg) {
    var r = await GSheetDB.delete(obj);
    if (!r || !r.isOk) { toast('ลบไม่สำเร็จ : ' + ((r && r.error) || ''), 'error'); return false; }
    if (GSheetDB.refreshTab) { try { await GSheetDB.refreshTab(obj.type); } catch (e) { } }
    toast(okMsg || 'ลบแล้ว');
    redraw();
    return true;
  }
  function byId(tab, id) {
    return get(tab).filter(function (x) { return s(x.__rowIndex) === s(id); })[0] || null;
  }
  function guard() {
    if (canEdit()) return true;
    toast('บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูลหลักสูตร', 'error');
    return false;
  }

  /* ---------------- หลักสูตร ---------------- */
  window.curNewCurriculum = function () {
    if (!guard()) return;
    showModal('สร้างหลักสูตรฉบับใหม่',
      '<div class="grid grid-cols-2 gap-3">'
      + fld('cuYear', 'ปีที่ปรับปรุง (พ.ศ.) *', '', { hint: 'เช่น 2570 — ใช้เป็นตัวแยกฉบับหลักสูตร' })
      + fld('cuTotal', 'หน่วยกิตรวม', '')
      + fld('cuTh', 'ชื่อหลักสูตร (ไทย) *', '', { wide: true })
      + fld('cuEn', 'ชื่อหลักสูตร (อังกฤษ)', '', { wide: true })
      + '</div>',
      function () { return window.curSaveNew(); }, 'max-w-2xl');
  };
  window.curSaveNew = async function () {
    if (!guard()) return;
    var y = v('cuYear');
    if (!y) { toast('กรุณาระบุปีที่ปรับปรุง', 'error'); return; }
    if (!/^\d{4}$/.test(y)) { toast('ปีที่ปรับปรุงต้องเป็นตัวเลข 4 หลัก เช่น 2570', 'error'); return; }
    if (curOf(y)) { toast('มีหลักสูตรฉบับ พ.ศ. ' + y + ' อยู่แล้ว', 'error'); return; }
    if (!v('cuTh')) { toast('กรุณาระบุชื่อหลักสูตรภาษาไทย', 'error'); return; }
    var ok = await save({
      type: 'curriculum', curriculum_year: y,
      title_th: v('cuTh'), title_en: v('cuEn'), total_credits: v('cuTotal')
    }, 'สร้างหลักสูตรฉบับ พ.ศ. ' + y + ' แล้ว');
    if (ok) { state().year = y; state().tab = 'info'; redraw(); }
  };

  window.curEditInfo = function () {
    if (!guard()) return;
    var c = curOf(state().year);
    if (!c) { toast('ยังไม่มีหลักสูตรฉบับนี้', 'error'); return; }
    showModal('แก้ไขรายละเอียดหลักสูตร',
      '<div class="grid grid-cols-2 gap-3">'
      + fld('ciYear', 'ปีที่ปรับปรุง (พ.ศ.)', s(c.curriculum_year), { ro: true, hint: 'แก้ไม่ได้ เพราะรายวิชาและ PLO อ้างถึงด้วยปีนี้' })
      + fld('ciStatus', 'สถานะหลักสูตร', s(c.curriculum_status))
      + fld('ciTh', 'ชื่อหลักสูตร (ไทย)', s(c.title_th), { wide: true })
      + fld('ciEn', 'ชื่อหลักสูตร (อังกฤษ)', s(c.title_en), { wide: true })
      + fld('ciDegTh', 'ชื่อปริญญาเต็ม (ไทย)', s(c.degree_full_th), { wide: true })
      + fld('ciDegShTh', 'ชื่อปริญญาย่อ (ไทย)', s(c.degree_short_th))
      + fld('ciDegShEn', 'ชื่อปริญญาย่อ (อังกฤษ)', s(c.degree_short_en))
      + fld('ciTotal', 'หน่วยกิตรวม', s(c.total_credits))
      + fld('ciYears', 'ระยะเวลาการศึกษา (ปี)', s(c.study_years))
      + fld('ciNote', 'หมายเหตุ', s(c.note), { wide: true, area: true, rows: 2 })
      + '</div>',
      function () { return window.curSaveInfo(s(c.__rowIndex)); }, 'max-w-3xl');
  };
  window.curSaveInfo = async function (id) {
    if (!guard()) return;
    if (!v('ciTh')) { toast('กรุณาระบุชื่อหลักสูตรภาษาไทย', 'error'); return; }
    await save({
      type: 'curriculum', __rowIndex: id,
      title_th: v('ciTh'), title_en: v('ciEn'),
      degree_full_th: v('ciDegTh'), degree_short_th: v('ciDegShTh'), degree_short_en: v('ciDegShEn'),
      total_credits: v('ciTotal'), study_years: v('ciYears'),
      curriculum_status: v('ciStatus'), note: v('ciNote')
    }, 'บันทึกรายละเอียดหลักสูตรแล้ว');
  };

  /* ---------------- รายวิชาในหลักสูตร ---------------- */
  function courseForm(c) {
    c = c || {};
    var isNew = !c.__rowIndex;
    var groups = {}, opts = '';
    coursesOf(state().year).forEach(function (x) { if (s(x.course_group)) groups[s(x.course_group)] = 1; });
    opts = Object.keys(groups).map(function (g) { return '<option value="' + esc(g) + '">'; }).join('');
    return '<div class="grid grid-cols-2 gap-3">'
      + fld('ccCode', 'รหัสวิชา *', s(c.course_code), {
          ro: !isNew,
          hint: isNew ? '' : 'แก้รหัสไม่ได้ เพราะ Curriculum Mapping อ้างถึงด้วยรหัสวิชา — ถ้าต้องเปลี่ยนให้ลบแล้วสร้างใหม่'
        })
      + fld('ccGroup', 'หมวด/กลุ่มวิชา', s(c.course_group), { hint: 'พิมพ์ได้อิสระ หรือเลือกจากที่เคยใช้' })
      + fld('ccTh', 'ชื่อรายวิชา (ไทย) *', s(c.name_th), { wide: true })
      + fld('ccEn', 'ชื่อรายวิชา (อังกฤษ)', s(c.name_en), { wide: true })
      + fld('ccCredits', 'หน่วยกิต *', s(c.credits))
      + fld('ccYear', 'ชั้นปี', s(c.year_level))
      + fld('ccTheory', 'ชั่วโมงทฤษฎี/สัปดาห์', s(c.h_theory))
      + fld('ccLab', 'ชั่วโมงปฏิบัติ/สัปดาห์', s(c.h_lab))
      + fld('ccSelf', 'ชั่วโมงศึกษาด้วยตนเอง', s(c.h_self))
      + fld('ccSem', 'ภาคการศึกษา', s(c.semester))
      + fld('ccSort', 'ลำดับการแสดง', s(c.sort_order))
      + '</div><datalist id="ccGroupList">' + opts + '</datalist>';
  }
  window.curAddCourse = function () {
    if (!guard()) return;
    showModal('เพิ่มรายวิชาในหลักสูตร', courseForm(null),
      function () { return window.curSaveCourse(''); }, 'max-w-3xl');
  };
  window.curEditCourse = function (id) {
    if (!guard()) return;
    var c = byId('curriculum_course', id);
    if (!c) { toast('ไม่พบรายวิชานี้', 'error'); return; }
    showModal('แก้ไขรายวิชา ' + s(c.course_code), courseForm(c),
      function () { return window.curSaveCourse(id); }, 'max-w-3xl');
  };
  window.curSaveCourse = async function (id) {
    if (!guard()) return;
    var y = state().year, code = v('ccCode');
    if (!code) { toast('กรุณาระบุรหัสวิชา', 'error'); return; }
    if (!v('ccTh')) { toast('กรุณาระบุชื่อรายวิชาภาษาไทย', 'error'); return; }
    var cr = v('ccCredits');
    if (cr && !/^\d+(\.\d+)?$/.test(cr)) { toast('หน่วยกิตต้องเป็นตัวเลข', 'error'); return; }
    if (!id) {
      var dup = coursesOf(y).filter(function (x) { return curNormCode(x.course_code) === curNormCode(code); })[0];
      if (dup) { toast('มีรหัสวิชา ' + code + ' ในหลักสูตรฉบับนี้อยู่แล้ว', 'error'); return; }
    }
    var p = {
      type: 'curriculum_course', curriculum_year: y,
      name_th: v('ccTh'), name_en: v('ccEn'), credits: cr,
      h_theory: v('ccTheory'), h_lab: v('ccLab'), h_self: v('ccSelf'),
      course_group: v('ccGroup'), year_level: v('ccYear'), semester: v('ccSem'),
      sort_order: v('ccSort')
    };
    if (id) p.__rowIndex = id; else p.course_code = code;
    await save(p, id ? 'บันทึกรายวิชาแล้ว' : 'เพิ่มรายวิชา ' + code + ' แล้ว');
  };
  window.curDelCourse = async function (id) {
    if (!guard()) return;
    var c = byId('curriculum_course', id);
    if (!c) return;
    var used = mapOf(state().year).filter(function (m) { return curNormCode(m.course_code) === curNormCode(c.course_code); });
    var warn = used.length
      ? '\n\nรายวิชานี้มีข้อมูลใน Curriculum Mapping อยู่ ' + used.length + ' ช่อง ซึ่งจะค้างอยู่และไม่ถูกลบตาม'
      : '';
    if (!confirm('ลบรายวิชา ' + s(c.course_code) + ' ' + s(c.name_th) + ' ออกจากหลักสูตรใช่หรือไม่' + warn)) return;
    await remove(c, 'ลบรายวิชาแล้ว');
  };

  /* ---------------- ผลลัพธ์การเรียนรู้ ---------------- */
  function ploForm(p) {
    p = p || {};
    var isNew = !p.__rowIndex;
    return '<div class="grid grid-cols-2 gap-3">'
      + fld('cpCode', 'รหัส PLO *', s(p.plo_code), {
          ro: !isNew,
          hint: isNew ? 'เช่น PLO1 หรือ PLO1.1 สำหรับข้อย่อย' : 'แก้รหัสไม่ได้ เพราะ Curriculum Mapping อ้างถึงด้วยรหัสนี้'
        })
      + fld('cpParent', 'เป็นข้อย่อยของ', s(p.parent_code), { hint: 'เว้นว่างถ้าเป็นข้อหลัก' })
      + fld('cpTh', 'ข้อความ (ไทย) *', s(p.statement_th), { wide: true, area: true, rows: 3 })
      + fld('cpEn', 'ข้อความ (อังกฤษ)', s(p.statement_en), { wide: true, area: true, rows: 2 })
      + fld('cpTeach', 'กลยุทธ์/วิธีการสอน', s(p.teaching_th), { wide: true, area: true, rows: 3 })
      + fld('cpAssess', 'การวัดและประเมินผล', s(p.assess_th), { wide: true, area: true, rows: 3 })
      + fld('cpSort', 'ลำดับการแสดง', s(p.sort_order))
      + '</div>';
  }
  window.curAddPlo = function () {
    if (!guard()) return;
    showModal('เพิ่มผลลัพธ์การเรียนรู้', ploForm(null),
      function () { return window.curSavePlo(''); }, 'max-w-3xl');
  };
  window.curEditPlo = function (id) {
    if (!guard()) return;
    var p = byId('curriculum_plo', id);
    if (!p) { toast('ไม่พบผลลัพธ์การเรียนรู้ข้อนี้', 'error'); return; }
    showModal('แก้ไข ' + s(p.plo_code), ploForm(p),
      function () { return window.curSavePlo(id); }, 'max-w-3xl');
  };
  window.curSavePlo = async function (id) {
    if (!guard()) return;
    var y = state().year, code = v('cpCode');
    if (!code) { toast('กรุณาระบุรหัส PLO', 'error'); return; }
    if (!v('cpTh')) { toast('กรุณาระบุข้อความภาษาไทย', 'error'); return; }
    var parent = v('cpParent');
    if (parent && curNormCode(parent) === curNormCode(code)) { toast('ข้อย่อยอ้างถึงตัวเองไม่ได้', 'error'); return; }
    if (parent && !plosOf(y).some(function (x) { return curNormCode(x.plo_code) === curNormCode(parent); })) {
      toast('ไม่พบข้อหลัก ' + parent + ' ในหลักสูตรฉบับนี้', 'error'); return;
    }
    if (!id) {
      var dup = plosOf(y).filter(function (x) { return curNormCode(x.plo_code) === curNormCode(code); })[0];
      if (dup) { toast('มีรหัส ' + code + ' อยู่แล้ว', 'error'); return; }
    }
    var p = {
      type: 'curriculum_plo', curriculum_year: y,
      parent_code: parent, statement_th: v('cpTh'), statement_en: v('cpEn'),
      teaching_th: v('cpTeach'), assess_th: v('cpAssess'), sort_order: v('cpSort')
    };
    if (id) p.__rowIndex = id; else p.plo_code = code;
    await save(p, id ? 'บันทึกแล้ว' : 'เพิ่ม ' + code + ' แล้ว');
  };
  window.curDelPlo = async function (id) {
    if (!guard()) return;
    var p = byId('curriculum_plo', id);
    if (!p) return;
    var kids = plosOf(state().year).filter(function (x) { return curNormCode(x.parent_code) === curNormCode(p.plo_code); });
    if (kids.length) {
      toast('ลบไม่ได้ เพราะยังมีข้อย่อยอยู่ ' + kids.length + ' ข้อ — ลบข้อย่อยก่อน', 'error');
      return;
    }
    var used = mapOf(state().year).filter(function (m) { return curNormCode(m.plo_code) === curNormCode(p.plo_code); });
    var warn = used.length ? '\n\nข้อนี้มีข้อมูลใน Curriculum Mapping อยู่ ' + used.length + ' ช่อง ซึ่งจะค้างอยู่' : '';
    if (!confirm('ลบ ' + s(p.plo_code) + ' ใช่หรือไม่' + warn)) return;
    await remove(p, 'ลบแล้ว');
  };

  /* ---------------- Curriculum Mapping ---------------- */
  window.curMapPick = function (code, plo) {
    if (!guard()) return;
    var cur = mapOf(state().year).filter(function (m) {
      return curNormCode(m.course_code) === curNormCode(code) && curNormCode(m.plo_code) === curNormCode(plo);
    })[0];
    var now = cur ? s(cur.level) : '';
    var c = coursesOf(state().year).filter(function (x) { return curNormCode(x.course_code) === curNormCode(code); })[0];
    var btns = Object.keys(LEVELS).map(function (k) {
      return '<button type="button" onclick="curMapSet(\'' + esc(code) + '\',\'' + esc(plo) + '\',\'' + k + '\')" '
        + 'class="px-3 py-2 rounded-xl text-sm flex items-center gap-2 ' + LEVELS[k].cls
        + (now === k ? ' font-semibold' : '') + '">'
        + '<b>' + k + '</b> ' + esc(LEVELS[k].th) + (now === k ? ' ✓' : '') + '</button>';
    }).join('');
    showModal('กำหนดระดับความรับผิดชอบ',
      '<p class="text-sm text-gray-600 mb-1">' + esc(code) + ' ' + esc(c ? c.name_th : '') + '</p>'
      + '<p class="text-xs text-gray-400 mb-4">ผลลัพธ์การเรียนรู้ ' + esc(plo) + '</p>'
      + '<div class="flex flex-wrap gap-2">' + btns + '</div>'
      + '<div class="mt-4">'
      + '<button type="button" onclick="curMapSet(\'' + esc(code) + '\',\'' + esc(plo) + '\',\'\')" '
      + 'class="px-3 py-2 rounded-xl text-sm border border-gray-200 text-gray-600 hover:bg-surface">'
      + 'ล้างช่องนี้</button></div>', null, 'max-w-xl');
  };
  window.curMapSet = async function (code, plo, level) {
    if (!guard()) return;
    var y = state().year;
    var cur = mapOf(y).filter(function (m) {
      return curNormCode(m.course_code) === curNormCode(code) && curNormCode(m.plo_code) === curNormCode(plo);
    })[0];
    if (!level) {
      if (!cur) { if (typeof closeModal === 'function') closeModal(); return; }
      await remove(cur, 'ล้างช่องแล้ว');
      return;
    }
    if (cur) await save({ type: 'curriculum_map', __rowIndex: s(cur.__rowIndex), level: level }, 'บันทึกแล้ว');
    else await save({ type: 'curriculum_map', curriculum_year: y, course_code: code, plo_code: plo, level: level }, 'บันทึกแล้ว');
  };

  function curNormCode(v) { return s(v).replace(/\s+/g, '').toLowerCase(); }
  function curNormName(v) { return s(v).replace(/\s+/g, ' ').toLowerCase(); }
  window.curFindCourse = function (code, nameTh) {
    var c2 = curNormCode(code), n2 = curNormName(nameTh), list = get('curriculum_course');
    var hit = null;
    if (c2.length >= 3) {
      list.some(function (c) { if (curNormCode(c.course_code) === c2) { hit = c; return true; } return false; });
    }
    if (!hit && n2.length >= 3) {
      list.some(function (c) { if (curNormName(c.name_th) === n2) { hit = c; return true; } return false; });
    }
    return hit;
  };
  window.curFillFromCurriculum = function (input) {
    var form = input && input.form;
    if (!form) return;
    var val = function (n) { var f = form.querySelector('[name="' + n + '"]'); return f ? s(f.value) : ''; };
    var hit = curFindCourse(val('subject_code'), val('subject_name'));
    if (!hit) return;

    var set = function (name, val) {
      var f = form.querySelector('[name="' + name + '"]');
      if (f && !s(f.value)) f.value = val;
    };
    set('subject_name', s(hit.name_th));
    set('subject_code', s(hit.course_code));     // กรอกชื่อวิชามาก่อน ก็ได้รหัสวิชากลับไปด้วย
    set('subject_name_en', s(hit.name_en));
    set('credits', s(hit.credits));
    set('hours_theory', s(hit.h_theory));
    set('hours_lab', s(hit.h_lab));
    set('hours_self', s(hit.h_self));
    if (typeof updateCreditPreview === 'function') {
      var cr = form.querySelector('[name="credits"]');
      if (cr) updateCreditPreview(cr);
    }
  };

  /* ---------------- ต่อเข้ากับระบบเดิม ---------------- */
  (function () {
    var orig = window.getPageContent;
    if (typeof orig !== 'function') return;
    window.getPageContent = function (page) {
      if (page === 'curriculum') return window.curriculumPage();
      return orig.apply(this, arguments);
    };
  })();

  (function () {
    // แทรกปุ่มเมนูให้ปลอดภัย
    //   เมนูอ้างอิงบางตัวอยู่ในกลุ่มที่พับได้ จึงไม่ใช่ลูกโดยตรงของแถบเมนู
    //   ต้องไต่ขึ้นไปหาบรรพบุรุษที่เป็นลูกของแถบเมนูก่อน ไม่งั้น insertBefore จะล้มเหลว
    function insertNav(nav, btn, selector) {
      var ref = nav.querySelector(selector);
      while (ref && ref.parentNode && ref.parentNode !== nav) ref = ref.parentNode;
      if (ref && ref.parentNode === nav) nav.insertBefore(btn, ref);
      else nav.appendChild(btn);
    }

    var orig = window.buildSidebar;
    if (typeof orig !== 'function') return;
    window.buildSidebar = function () {
      orig.apply(this, arguments);
      try { addItem(); } catch (e) { console.warn('เพิ่มเมนู ข้อมูลหลักสูตร ไม่สำเร็จ:', e); }
    };

    function addItem() {
      var perms = (APP.permissions && APP.permissions[APP.currentRole]) || {};
      if (!perms.curriculum) return;
      var nav = document.getElementById('sidebarNav');
      if (!nav || nav.querySelector('[data-page="curriculum"]')) return;
      var btn = document.createElement('button');
      btn.setAttribute('onclick', "navigateTo('curriculum')");
      btn.setAttribute('data-page', 'curriculum');
      btn.className = 'nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-gray-700 hover:bg-surface hover:text-primary transition';
      btn.innerHTML = '<i data-lucide="graduation-cap" class="w-5 h-5 flex-shrink-0"></i>ข้อมูลหลักสูตร';
      // วางไว้ก่อนกลุ่ม "ระบบทะเบียน" เพราะข้อมูลหลักสูตรเป็นตัวตั้งต้นของรายวิชาและทะเบียนทั้งหมด
      // ถ้าบัญชีนั้นไม่มีเมนูระบบทะเบียน ให้ถอยไปวางก่อนปฏิทินกิจกรรมวิชาการ
      /* บทบาทที่ไม่มีระบบทะเบียนและปฏิทิน (เช่น เจ้าหน้าที่งานอื่น ๆ)
         ถ้ามีแค่สองตัวแรก เมนูจะตกไปต่อท้ายสุด จึงใส่ตัวสำรองไล่ลงมาให้ครบ */
      insertNav(nav, btn, '[data-page="students"], [data-page="studentInfo"], [data-page="schedule"], '
        + '[data-eval-menu], [data-page="grades"], [data-wl-menu], [data-page="ploAssess"], '
        + '[data-page="teacherDirectory"], [data-page="tracking"], [data-page="survey"], [data-page="services"]');
      if (window.lucide) lucide.createIcons();
    }
  })();
})();
