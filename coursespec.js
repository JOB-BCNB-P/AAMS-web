/* ================================================================
   coursespec.js — เมนู "มคอ. รายวิชา"
   ----------------------------------------------------------------
   เอกสาร 4 ชนิด
     มคอ.3  รายละเอียดของรายวิชา        (วิชาทฤษฎี)
     มคอ.4  รายละเอียดของภาคสนาม        (วิชาปฏิบัติ)
     มคอ.5  ผลการดำเนินงานของรายวิชา    (วิชาทฤษฎี)
     มคอ.6  รายงานประสบการณ์ภาคสนาม     (วิชาปฏิบัติ)

   ตารางที่ใช้
     course_spec   เอกสาร 1 ฉบับต่อ 1 แถว
                   sections / weights / owners / approvals เก็บเป็น "ข้อความ JSON"
                   เพราะชั้นข้อมูลกลาง (supabase-db.js) แปลงทุกค่าเป็นข้อความ
                   ก่อนเขียน จึงส่งคอลัมน์ jsonb ไม่ได้ — ดูเหตุผลเต็มในไฟล์
                   supabase/migrations/20261206_course_spec.sql
     subject       ดึงรหัส ชื่อวิชา หน่วยกิต ชั่วโมง ผู้ประสานงาน มาเติมให้เอง
     plo_clo       ปลายทางของตารางน้ำหนัก — ส่ง CLO พร้อมคะแนนเต็มไปสร้างที่นั่น

   ชนิดเอกสารตัดสินจาก "ชั่วโมง" ไม่ใช่ช่อง theory_practice
     ช่อง theory_practice มี 23 รายวิชาที่ติดป้ายขัดกันเองในแถวของวิชาเดียวกัน
     (เช่น GE 209 มีทั้ง "ทฤษฎี" และ "ทฤษฎีและทดลอง" ทั้งที่ชั่วโมงเป็น 2-2 เท่ากัน)
     ถ้าใช้ช่องนั้นตัดสินจะเปิดผิดแบบฟอร์ม จึงใช้ hours_theory เป็นเกณฑ์แทน

   ยังไม่ได้ทำในรอบนี้ (ตั้งใจแยกรอบ เพื่อให้ตรวจทีละส่วนได้)
     - ขั้นอนุมัติและลายเซ็น
     - ส่งออก Word / PDF
     - ฟอร์มรายหมวดแบบเต็มทุกช่องตามแบบฟอร์มจริง (รอบนี้เป็นช่องข้อความรายหมวด)
   ================================================================ */
(function () {
  'use strict';

  /* ---------------- เครื่องมือพื้นฐาน ---------------- */
  function s(v) { return String(v == null ? '' : v).trim(); }
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function num(v) { var n = parseFloat(s(v)); return isNaN(n) ? 0 : n; }
  function get(t) { return (typeof getDataByType === 'function' ? getDataByType(t) : []) || []; }
  function toast(m, t) { if (typeof showToast === 'function') showToast(m, t); }

  /* อ่านข้อความ JSON จากฐานข้อมูล — เสียรูปเมื่อไรให้คืนค่าตั้งต้น ไม่ให้ทั้งหน้าพัง */
  function readJSON(v, fallback) {
    var raw = s(v);
    if (!raw) return fallback;
    try {
      var out = JSON.parse(raw);
      return (out === null || out === undefined) ? fallback : out;
    } catch (e) { return fallback; }
  }

  /* ---------------- ชนิดเอกสาร ---------------- */
  var SPEC_OF  = { 'ทฤษฎี': 'มคอ.3', 'ปฏิบัติ': 'มคอ.4' };
  var REPORT_OF = { 'ทฤษฎี': 'มคอ.5', 'ปฏิบัติ': 'มคอ.6' };

  var DOC_TITLE = {
    'มคอ.3': 'รายละเอียดของรายวิชา (Course Specification)',
    'มคอ.4': 'รายละเอียดของภาคสนาม (Field Experience Specification)',
    'มคอ.5': 'ผลการดำเนินงานของรายวิชา (Course Specification Report)',
    'มคอ.6': 'รายงานประสบการณ์ภาคสนาม (Field Experience Specification Report)'
  };

  /* หัวข้อรายหมวด ตามแบบฟอร์มจริงของวิทยาลัย */
  var SECTIONS = {
    'มคอ.3': [
      ['s1', 'หมวดที่ 1 ข้อมูลทั่วไป'],
      ['s2', 'หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์'],
      ['s3', 'หมวดที่ 3 ลักษณะและการดำเนินการ'],
      ['s4', 'หมวดที่ 4 การพัฒนาผลลัพธ์การเรียนรู้'],
      ['s5', 'หมวดที่ 5 แผนการสอนและการประเมินผล'],
      ['s6', 'หมวดที่ 6 ทรัพยากรประกอบการเรียนการสอน'],
      ['s7', 'หมวดที่ 7 การประเมินและปรับปรุงการดำเนินการของรายวิชา']
    ],
    'มคอ.4': [
      ['s1', 'หมวดที่ 1 ข้อมูลทั่วไป'],
      ['s2', 'หมวดที่ 2 จุดมุ่งหมายและวัตถุประสงค์'],
      ['s3', 'หมวดที่ 3 แผนและผลการดำเนินงาน'],
      ['s4', 'หมวดที่ 4 การวางแผนและการเตรียมการ'],
      ['s5', 'หมวดที่ 5 การประเมินนักศึกษา'],
      ['s6', 'หมวดที่ 6 การประเมินและปรับปรุงการดำเนินการของการฝึกภาคปฏิบัติ']
    ],
    'มคอ.5': [
      ['s1', 'ข้อ 1–4 ข้อมูลทั่วไปและความสอดคล้อง PLO CLO LLO'],
      ['s2', 'ข้อ 5 วิธีการที่ทำให้เกิดผลลัพธ์การเรียนรู้'],
      ['s3', 'ข้อ 6–7 สาระการสอน การวัดและประเมินผล'],
      ['s4', 'ข้อ 8–9 การทวนสอบ ปัญหาและผลกระทบ'],
      ['s5', 'ข้อ 10–11 การประเมินรายวิชา และการบริหารความเสี่ยง'],
      ['s6', 'ข้อ 12 การปรับปรุงและแผนการปรับปรุง']
    ],
    'มคอ.6': [
      ['s1', 'หมวดที่ 1 ข้อมูลทั่วไป'],
      ['s2', 'หมวดที่ 2 การดำเนินการที่ต่างจากแผนการฝึกปฏิบัติ'],
      ['s3', 'หมวดที่ 3 ผลการดำเนินการ'],
      ['s4', 'หมวดที่ 4 ปัญหาและผลกระทบด้านการบริหาร'],
      ['s5', 'หมวดที่ 5 ผลการประเมินรายวิชาภาคปฏิบัติ'],
      ['s6', 'หมวดที่ 6 แผนการปรับปรุง']
    ]
  };

  /* ---------------- ผู้ใช้ปัจจุบัน ---------------- */
  /* app.js ประกาศ "let APP" ที่ระดับบนสุดของสคริปต์ ซึ่ง "ไม่" สร้าง window.APP
     ถ้าอ่านผ่าน window.APP จะได้ undefined เสมอ บทบาทผู้ใช้หาย ปุ่มสร้างเอกสารหายตามไปด้วย
     จึงต้องอ้าง APP ตรง ๆ เหมือนที่ curriculum.js ทำ */
  /* วาดหน้าใหม่ — ชื่อจริงในระบบคือ renderCurrentPage
     เคยเขียนเป็น renderPage ซึ่งไม่มีอยู่จริง ผลคือกดสร้าง/บันทึกแล้วหน้าไม่เปลี่ยน
     ทั้งที่ข้อมูลลงฐานข้อมูลเรียบร้อย ดูเหมือนปุ่มเสีย */
  function redraw() {
    if (typeof renderCurrentPage === 'function') return renderCurrentPage();
    if (typeof showPage === 'function') return showPage('courseSpec');
  }

  function app() { return (typeof APP !== 'undefined' && APP) ? APP : (window.APP = window.APP || {}); }
  function me() {
    var u = app().currentUser || {};
    return { name: s(u.name), email: s(u.email), role: s(u.role || app().currentRole) };
  }
  function isStaff() { return ['admin', 'academic'].indexOf(me().role) > -1; }

  /* ---------------- สิทธิ์ ----------------
     admin · academic   เห็นทุกวิชา แก้ได้ทุกฉบับ อนุมัติแทนได้
     teacher            เห็นและแก้เฉพาะวิชาที่ตนรับผิดชอบ (ไม่มีปุ่ม "ทุกวิชา")
     deptHead           เห็นและแก้เฉพาะวิชาในสาขาของตน + อนุมัติขั้นประธานสาขา
     executive          เห็นทุกวิชา อ่านอย่างเดียว
                        เฉพาะคนที่ตั้งเป็นผู้อนุมัติ (รองผู้อำนวยการด้านวิชาการ) จึงอนุมัติขั้นสุดท้ายได้
     registrar          เห็นทุกวิชา อ่านอย่างเดียว ไม่อนุมัติ
     otherStaff/student ไม่เห็นเมนู                                              */

  /* แถวอาจารย์ของผู้ใช้ปัจจุบัน ใช้หาสาขา */
  function myTeacher() {
    var nm = me().name, em = me().email;
    return get('teacher').filter(function (t) {
      return (nm && s(t.name) === nm) || (em && s(t.email) && s(t.email) === em);
    })[0] || null;
  }
  function myDept() { var t = myTeacher(); return t ? s(t.department) : ''; }
  function sameDept(sub) {
    var d = myDept(), sd = s(sub && sub.department);
    return !!d && !!sd && d === sd;
  }

  /* ผู้อนุมัติขั้นสุดท้าย (รองผู้อำนวยการด้านวิชาการ)
     ผู้บริหารท่านอื่นเห็นได้อย่างเดียว จึงต้องระบุตัวคนไว้ ไม่ใช่ให้ทุกคนที่เป็น executive อนุมัติได้
     ตั้งค่าได้ที่ตั้งค่าระบบ คีย์ courseSpecApprover (คั่นหลายคนด้วยลูกน้ำ) */
  function approverList() {
    var row = get('app_setting').filter(function (x) { return s(x.setting_key) === 'courseSpecApprover'; })[0];
    return s(row && row.setting_value).split(',').map(function (x) { return s(x); }).filter(Boolean);
  }
  function isFinalApprover() {
    if (me().role !== 'executive') return false;
    var list = approverList();
    if (!list.length) return false;                       // ยังไม่ได้ตั้ง = ยังไม่มีใครอนุมัติขั้นนี้ได้
    var nm = me().name, em = me().email;
    return list.some(function (v) { return v === nm || (em && v === em); });
  }

  var READ_ONLY = ['executive', 'registrar'];

  /* เห็นรายวิชานี้ในรายการไหม */
  function canSeeRow(sub, mine) {
    var r = me().role;
    if (isStaff() || READ_ONLY.indexOf(r) > -1) return true;
    if (r === 'deptHead') return sameDept(sub);
    return !!mine;                                        // teacher · classTeacher
  }
  /* แก้เอกสารฉบับนี้ได้ไหม */
  function canEditDoc(doc, sub) {
    var r = me().role;
    if (isStaff()) return true;
    if (READ_ONLY.indexOf(r) > -1) return false;
    if (r === 'deptHead') return sameDept(sub);
    if (['teacher', 'classTeacher'].indexOf(r) > -1) return isOwner(doc);
    return false;
  }
  /* สร้างเอกสารของรายวิชานี้ได้ไหม (ยังไม่มีเอกสารจึงไม่มี owners ให้ดู) */
  function canCreateFor(sub, mine) {
    var r = me().role;
    if (isStaff()) return true;
    if (READ_ONLY.indexOf(r) > -1) return false;
    if (r === 'deptHead') return sameDept(sub);
    if (['teacher', 'classTeacher'].indexOf(r) > -1) return !!mine;
    return false;
  }
  function canEdit() { return ['admin', 'academic', 'teacher', 'classTeacher', 'deptHead'].indexOf(me().role) > -1; }

  /* ---------------- สถานะหน้าจอ ---------------- */
  function state() {
    var A = app();
    if (!A._mko) {
      A._mko = { year: '', sem: '1', q: '', open: null, sec: 's1', scope: 'mine' };
    }
    var st = A._mko;
    if (!st.year) st.year = latestYear();
    /* เริ่มต้นเห็น "วิชาของฉัน" เฉพาะอาจารย์และอาจารย์ประจำชั้น
       ประธานสาขา/ผู้บริหาร/งานวิชาการ ใช้ canSeeRow เป็นด่านสิทธิ์ ไม่ใช่ตัวกรองนี้ */
    if (['teacher', 'classTeacher'].indexOf(me().role) < 0 && st.scope === 'mine') st.scope = 'all';
    return st;
  }

  function latestYear() {
    var ys = {};
    get('subject').forEach(function (r) { if (s(r.academic_year)) ys[s(r.academic_year)] = 1; });
    var list = Object.keys(ys).sort();
    return list.length ? list[list.length - 1] : '';
  }
  function yearList() {
    var ys = {};
    get('subject').forEach(function (r) { if (s(r.academic_year)) ys[s(r.academic_year)] = 1; });
    return Object.keys(ys).sort().reverse();
  }

  /* ---------------- รายวิชา ---------------- */

  /* ชนิดวิชา ตัดสินจากชั่วโมง ไม่ใช่ช่อง theory_practice (ดูหมายเหตุหัวไฟล์) */
  function kindOf(sub) {
    return num(sub && sub.hours_theory) > 0 ? 'ทฤษฎี' : 'ปฏิบัติ';
  }

  /* แบ่งหน่วยกิตทฤษฎี : ทดลอง
       หน่วยกิตทฤษฎี = ชั่วโมงทฤษฎี (ทฤษฎี 1 ชม./สัปดาห์ = 1 หน่วยกิต)
       หน่วยกิตทดลอง = หน่วยกิตรวม − หน่วยกิตทฤษฎี
     กฎนี้ใช้ได้ทั้งวิชาทดลอง (2 ชม./หน่วยกิต) และวิชาปฏิบัติ (3 ชม./หน่วยกิต)
     เพราะไม่ต้องรู้ว่าแหล่งฝึกคิดกี่ชั่วโมงต่อหน่วยกิต
     ตรวจกับ GE 209 = 3(2-2-5) ได้ ทฤษฎี 2 : ทดลอง 1 ซึ่งถ่วงน้ำหนักแล้วรวมได้ 100 พอดี */
  function creditSplit(sub) {
    var total = num(sub && sub.credits);
    var th = num(sub && sub.hours_theory);
    if (th > total) th = total;                 // ข้อมูลเพี้ยน — อย่าให้ทดลองติดลบ
    var lab = total - th;
    if (total <= 0) return { total: 0, theory: 0, lab: 0, ok: false };
    return { total: total, theory: th, lab: lab, ok: true };
  }

  /* รายวิชาที่เปิดสอนในปี/ภาคที่เลือก — ยุบแถวซ้ำด้วยรหัสวิชา */
  function subjectsOf(year, sem) {
    var seen = {}, out = [];
    get('subject').forEach(function (r) {
      if (s(r.academic_year) !== s(year) || s(r.semester) !== s(sem)) return;
      var code = s(r.subject_code);
      if (!code || seen[code]) return;
      seen[code] = 1;
      out.push(r);
    });
    return out.sort(function (a, b) { return s(a.subject_code).localeCompare(s(b.subject_code), 'th'); });
  }

  /* อาจารย์คนนี้รับผิดชอบวิชานี้ไหม
     ดูสองทาง : ช่อง coordinator ของรายวิชา และรายชื่อ owners ที่บันทึกไว้ในเอกสาร
     เพราะ coordinator ว่างอยู่ 44 แถว (39 รายวิชา) ถ้าดูทางเดียวอาจารย์จะหาวิชาตัวเองไม่เจอ */
  /* ช่อง coordinator ในทะเบียนบางวิชาใส่หลายชื่อคั่นด้วยจุลภาค
     ถ้ายัดเป็นสมาชิกเดียวใน owners อาจารย์ทั้งสองคนจะจับคู่ไม่ติด และไม่เห็นเอกสารตัวเอง
     จึงแยกชื่อทุกที่ที่อ่านและทุกที่ที่เขียน */
  function nameList(v) {
    return s(v).split(/[,;|]/).map(function (x) { return s(x); }).filter(Boolean);
  }
  function ownerNames(doc) {
    var out = [];
    (readJSON(doc.owners, []) || []).forEach(function (o) {
      nameList(o).forEach(function (n) { out.push(n); });
    });
    return out;
  }
  function isMeName(v) {
    var nm = s(me().name), em = s(me().email);
    return !!v && ((nm && v === nm) || (em && v === em));
  }

  function isMine(sub, docs) {
    if (!s(me().name) && !s(me().email)) return false;
    if (nameList(sub && sub.coordinator).some(isMeName)) return true;
    return (docs || []).some(function (d) { return ownerNames(d).some(isMeName); });
  }

  /* ---------------- เอกสาร ---------------- */
  function docsOf(code, year, sem) {
    return get('course_spec').filter(function (d) {
      return s(d.subject_code) === s(code)
          && s(d.academic_year) === s(year)
          && s(d.semester) === s(sem);
    });
  }
  function docOf(code, year, sem, docType) {
    return docsOf(code, year, sem).filter(function (d) { return s(d.doc_type) === s(docType); })[0] || null;
  }
  function docById(id) {
    return get('course_spec').filter(function (d) { return s(d.__rowIndex) === s(id); })[0] || null;
  }

  var STATUS_CLS = {
    'ร่าง': 'bg-gray-100 text-gray-600',
    'รอประธานสาขา': 'bg-amber-100 text-amber-700',
    'รอรองผู้อำนวยการ': 'bg-amber-100 text-amber-700',
    'ตีกลับ': 'bg-rose-100 text-rose-700',
    'อนุมัติ': 'bg-emerald-100 text-emerald-700'
  };
  function statusChip(v) {
    var k = s(v) || 'ร่าง';
    return '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium ' +
      (STATUS_CLS[k] || STATUS_CLS['ร่าง']) + '">' + esc(k) + '</span>';
  }
  function noDocChip() {
    return '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-50 text-gray-400">ยังไม่เริ่ม</span>';
  }

  /* ---------------- ด่านกันส่ง CLO ซ้ำ ----------------
     ซ่อนปุ่มส่งเข้า PLOs เมื่อมีคะแนนหรือเกรดแล้ว เพราะการเปลี่ยนคะแนนเต็ม
     จะทำให้ผลบรรลุของคนที่กรอกไปแล้วเพี้ยนทั้งชั้น */
  function cloRowsOf(code, year, sem) {
    return get('plo_clo').filter(function (c) {
      return s(c.subject_code) === s(code)
          && s(c.academic_year) === s(year)
          && s(c.semester) === s(sem);
    });
  }
  function hasGrades(code, year, sem) {
    return get('grade').some(function (g) {
      return s(g.subject_code) === s(code)
          && s(g.academic_year) === s(year)
          && s(g.semester) === s(sem)
          && s(g.grade);
    });
  }
  /* คะแนน PLOs อยู่ในตาราง plo_score ซึ่งไม่ได้โหลดมาทั้งหมด (หลายหมื่นแถว)
     รอบนี้จึงใช้ "เคยกดส่งแล้ว" (plo_pushed_at) ร่วมกับเกรดเป็นด่านแทน
     และหน้าบันทึกคะแนนใน plo.js ยังกันการแก้คะแนนเต็มของ CLO ที่มีคะแนนอยู่แล้วอีกชั้น */
  function pushGuard(doc, code, year, sem) {
    if (hasGrades(code, year, sem)) {
      return { blocked: true, level: 'grade', why: 'ส่งเกรดเข้าผลการเรียนแล้ว การแก้ย้อนหลังต้องเดินเรื่องอุทธรณ์ผลการเรียนตามระเบียบ' };
    }
    if (doc && s(doc.plo_pushed_at)) {
      return { blocked: true, level: 'pushed', why: 'ส่ง CLO เข้าระบบ PLOs ไปแล้ว หากต้องแก้คะแนนเต็ม ให้แก้ที่หน้าประเมินผลหลักสูตรโดยตรง' };
    }
    return { blocked: false, level: 'none', why: '' };
  }

  /* ================================================================
     ตารางเครื่องมือและน้ำหนัก
     มคอ.4 : CLO เป็นคอลัมน์ เครื่องมือเป็นแถว
     มคอ.3 : CLO เป็นแถว แยกคอลัมน์สอบ/ชิ้นงาน และแยกตารางทฤษฎี/ทดลอง
     ================================================================ */

  function blankWeights(docType) {
    if (docType === 'มคอ.4') return { kind: 'matrix', clos: [], tools: [] };
    return { kind: 'split', clos: [], theory: [], lab: [] };
  }

  /* คะแนนเต็มรายข้อ CLO
       มคอ.4  = ผลรวมคอลัมน์ของ CLO นั้น
       มคอ.3  = ทฤษฎี x (หน่วยกิตทฤษฎี/รวม) + ทดลอง x (หน่วยกิตทดลอง/รวม) */
  function cloTotals(w, split) {
    var out = {};
    if (!w || !w.clos) return out;
    if (w.kind === 'matrix') {
      w.clos.forEach(function (c, ci) {
        var sum = 0;
        (w.tools || []).forEach(function (t) { sum += num((t.w || [])[ci]); });
        out[s(c.code)] = sum;
      });
      return out;
    }
    var rt = split && split.total ? split.theory / split.total : 0;
    var rl = split && split.total ? split.lab / split.total : 0;
    w.clos.forEach(function (c, ci) {
      var th = num((w.theory || [])[ci] && w.theory[ci].exam) + num((w.theory || [])[ci] && w.theory[ci].work);
      var lb = num((w.lab || [])[ci] && w.lab[ci].work);
      out[s(c.code)] = th * rt + lb * rl;
    });
    return out;
  }

  /* เกณฑ์ผ่านขั้นต่ำ ต่างกันตามประเภทวิชา จึงห้ามฝังค่าเดียวทั้งระบบ
       วิชาชีพ/ปฏิบัติ ร้อยละ 65 (ประกาศคณะพยาบาลศาสตร์ สบช.)
       วิชาศึกษาทั่วไป ร้อยละ 50
     ค่านี้เป็นค่าตั้งต้น แก้รายวิชาได้ที่ช่อง pass_ratio ในตารางน้ำหนัก */
  function defaultPassRatio(sub) {
    return /^GE/i.test(s(sub && sub.subject_code)) ? 0.50 : 0.65;
  }
  function passRatioOf(w, sub) {
    var r = num(w && w.pass_ratio);
    return (r > 0 && r <= 1) ? r : defaultPassRatio(sub);
  }

  /* ตรวจความครบถ้วนก่อนยอมให้ส่งเข้า PLOs */
  function weightCheck(w, split) {
    var msgs = [], ok = true;
    if (!w || !w.clos || !w.clos.length) return { ok: false, msgs: ['ยังไม่ได้ใส่ CLO'] };

    if (w.kind === 'matrix') {
      var grand = 0;
      w.clos.forEach(function (c, ci) {
        (w.tools || []).forEach(function (t) { grand += num((t.w || [])[ci]); });
      });
      if (Math.round(grand * 100) / 100 !== 100) { ok = false; msgs.push('ผลรวมน้ำหนักได้ ' + grand + ' ต้องเท่ากับ 100'); }
    } else {
      var th = 0, lb = 0;
      (w.theory || []).forEach(function (r) { th += num(r.exam) + num(r.work); });
      (w.lab || []).forEach(function (r) { lb += num(r.work); });
      if (split && split.theory > 0 && Math.round(th * 100) / 100 !== 100) { ok = false; msgs.push('ภาคทฤษฎีรวม ' + th + ' ต้องเท่ากับ 100'); }
      if (split && split.lab > 0 && Math.round(lb * 100) / 100 !== 100) { ok = false; msgs.push('ภาคทดลองรวม ' + lb + ' ต้องเท่ากับ 100'); }
    }

    var tot = cloTotals(w, split), empty = [];
    w.clos.forEach(function (c) { if (!(tot[s(c.code)] > 0)) empty.push(s(c.code)); });
    if (empty.length) { ok = false; msgs.push('CLO ที่ยังไม่มีเครื่องมือวัด : ' + empty.join(', ')); }

    w.clos.forEach(function (c) {
      if (!s(c.plo_code)) { ok = false; msgs.push('CLO ' + s(c.code) + ' ยังไม่ได้ผูกกับ PLO'); }
    });
    return { ok: ok, msgs: msgs };
  }

  /* ================================================================
     หน้ารายการ
     ================================================================ */
  /* เมนูย่อยสามอัน ใช้หน้าเดียวกันแต่กรองคนละมุม
       courseSpecSpec   : เฉพาะรายละเอียดรายวิชา (มคอ.3/4)
       courseSpecReport : เฉพาะผลการดำเนินงาน (มคอ.5/6)
       courseSpecWait   : เฉพาะฉบับที่รอให้เราดำเนินการ */
  /* เมนูย่อยหนึ่งเมนู = เอกสารหนึ่งชนิด
     หัวข้อการกรอกของแต่ละชนิดไม่เหมือนกัน แยกเมนูแล้วตารางเหลือคอลัมน์เดียว
     ชื่อเดิม courseSpecSpec / courseSpecReport ยังรับไว้ เผื่อมีบุ๊กมาร์กเก่า */
  var VIEW_DOC = {
    courseSpec3: 'มคอ.3', courseSpec4: 'มคอ.4',
    courseSpec5: 'มคอ.5', courseSpec6: 'มคอ.6'
  };
  function viewDocType(view) { return VIEW_DOC[s(view)] || ''; }

  /* วิชานี้ควรอยู่ในเมนูของเอกสารชนิดนี้ไหม
     ชนิดคิดจากชั่วโมง ไม่ใช่ป้าย theory_practice ในทะเบียนซึ่งขัดกันเอง 23 วิชา
     ส่วน มคอ.5/6 ขึ้นเฉพาะวิชาที่มีแผน (มคอ.3/4) แล้ว เพราะปิดภาคต้องมีแผนก่อน */
  function viewHasSubject(view, sub, code, year, sem) {
    var dt = viewDocType(view);
    if (!dt) return true;
    var wantTheory = (dt === 'มคอ.3' || dt === 'มคอ.5');
    if ((kindOf(sub) === 'ทฤษฎี') !== wantTheory) return false;
    if (dt === 'มคอ.5' || dt === 'มคอ.6') {
      return !!docOf(code, year, sem, (dt === 'มคอ.5') ? 'มคอ.3' : 'มคอ.4');
    }
    return true;
  }

  window.courseSpecPage = function courseSpecPage(page) {
    var st = state();
    st.view = s(page) || st.view || 'courseSpec';

    /* เปิดเอกสารอยู่ = แสดงหน้ากรอกข้อมูล ไม่ใช่รายการ
       ต้องเช็กตรงนี้ ไม่ใช่ที่ตัวหุ้ม getPageContent เพราะเมนูย่อย
       (courseSpecSpec / courseSpecReport / courseSpecWait) เรียกฟังก์ชันนี้ตรง ๆ
       เคยเช็กแต่ที่ตัวหุ้ม ผลคือกดสร้างหรือกดสถานะแล้วหน้าเด้งกลับเป็นรายการเหมือนเดิม */
    if (st.open) return window.courseSpecEditor(st.open);

    var subs = subjectsOf(st.year, st.sem);
    var q = s(st.q).toLowerCase();

    var rows = subs.map(function (sub) {
      var code = s(sub.subject_code);
      var docs = docsOf(code, st.year, st.sem);
      return { sub: sub, code: code, docs: docs, mine: isMine(sub, docs) };
    }).filter(function (r) {
      if (q && (r.code + ' ' + s(r.sub.subject_name)).toLowerCase().indexOf(q) < 0) return false;
      if (st.view === 'courseSpecWait') {
        return r.docs.some(function (d) { return s(d.status) !== 'อนุมัติ' && canAct(d, r.sub); });
      }
      if (!viewHasSubject(st.view, r.sub, r.code, st.year, st.sem)) return false;
      if (!canSeeRow(r.sub, r.mine)) return false;              // ด่านสิทธิ์ ไม่ใช่แค่ตัวกรองที่ผู้ใช้สลับเองได้
      if (st.scope === 'mine' && !r.mine) return false;
      if (st.scope === 'noowner' && s(r.sub.coordinator)) return false;
      return true;
    });

    var scopeBtn = function (k, label) {
      var on = st.scope === k;
      return '<button type="button" onclick="mkoSet(\'scope\',\'' + k + '\')" aria-pressed="' + (on ? 'true' : 'false') +
        '" class="px-3 py-1.5 rounded-lg text-xs font-medium border ' +
        (on ? 'bg-primary text-white border-primary' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50') +
        '">' + esc(label) + '</button>';
    };

    var noOwner = subs.filter(function (x) { return !s(x.coordinator); }).length;

    /* อาจารย์และประธานสาขาถูกจำกัดขอบเขตอยู่แล้ว ไม่ต้องมีปุ่ม "ทุกวิชา" ให้กดข้ามสิทธิ์ */
    var SCOPED = ['teacher', 'classTeacher', 'deptHead'].indexOf(me().role) > -1;

    var oneDoc = viewDocType(st.view);
    var VIEW_TITLE = {
      courseSpec: 'มคอ. ทั้งหมด',
      courseSpec3: 'รายละเอียดรายวิชา (มคอ.3) — รายวิชาภาคทฤษฎี',
      courseSpec4: 'รายละเอียดรายวิชา (มคอ.4) — รายวิชาภาคปฏิบัติ',
      courseSpec5: 'ผลการดำเนินงานรายวิชา (มคอ.5) — วิชาทฤษฎีที่มี มคอ.3 แล้ว',
      courseSpec6: 'ผลการดำเนินงานรายวิชา (มคอ.6) — วิชาปฏิบัติที่มี มคอ.4 แล้ว',
      courseSpecSpec: 'รายละเอียดรายวิชา (มคอ.3 / มคอ.4)',
      courseSpecReport: 'ผลการดำเนินงานรายวิชา (มคอ.5 / มคอ.6)',
      courseSpecWait: 'ฉบับที่รอให้คุณดำเนินการ'
    };
    return '' +
      '<div class="space-y-4">' +
        '<h2 class="text-lg font-semibold">' + esc(VIEW_TITLE[st.view] || VIEW_TITLE.courseSpec) + '</h2>' +
        copyBox() +
        '<div class="bg-white rounded-2xl border border-blue-100 p-4">' +
          '<div class="flex flex-wrap items-end gap-3">' +
            '<label class="text-xs text-gray-600">ปีการศึกษา' +
              '<select onchange="mkoSet(\'year\',this.value)" class="block mt-1 border rounded-xl px-3 py-2 text-sm">' +
                yearList().map(function (y) {
                  return '<option' + (s(y) === s(st.year) ? ' selected' : '') + '>' + esc(y) + '</option>';
                }).join('') +
              '</select></label>' +
            '<label class="text-xs text-gray-600">ภาคการศึกษา' +
              '<select onchange="mkoSet(\'sem\',this.value)" class="block mt-1 border rounded-xl px-3 py-2 text-sm">' +
                ['1', '2', '3'].map(function (v) {
                  return '<option' + (v === s(st.sem) ? ' selected' : '') + '>' + esc(v) + '</option>';
                }).join('') +
              '</select></label>' +
            '<label class="text-xs text-gray-600 flex-1 min-w-[180px]">ค้นหารหัส/ชื่อวิชา' +
              '<input value="' + esc(st.q) + '" oninput="mkoSet(\'q\',this.value)" ' +
                'class="block mt-1 w-full border rounded-xl px-3 py-2 text-sm" placeholder="เช่น GE 209"></label>' +
          '</div>' +
          (st.view === 'courseSpecWait' ? '' :
            '<div class="flex flex-wrap gap-2 mt-3 items-center">' +
              (SCOPED ? '<span class="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">' +
                   (me().role === 'deptHead' ? 'สาขา ' + esc(myDept() || '—') : 'วิชาของฉัน') + '</span>'
                 : scopeBtn('mine', 'วิชาของฉัน') + scopeBtn('all', 'ทุกวิชา')) +
              (isStaff() ? scopeBtn('noowner', 'ยังไม่มีผู้รับผิดชอบ (' + noOwner + ')') : '') +
              (READ_ONLY.indexOf(me().role) > -1 ? '<span class="px-3 py-1.5 rounded-lg text-xs bg-gray-100 text-gray-600">อ่านอย่างเดียว</span>' : '') +
              (canEdit() ? '<span class="text-[11px] text-gray-400 ml-auto">กดปุ่ม “+ สร้าง” ในแถวของรายวิชาเพื่อเริ่มเอกสาร</span>' : '') +
            '</div>') +
        '</div>' +

        '<div class="bg-white rounded-2xl border border-blue-100 overflow-hidden">' +
          '<div class="ems-tablewrap overflow-x-auto">' +
          '<table class="w-full text-sm">' +
            '<thead><tr class="bg-gray-50 text-gray-600 text-xs">' +
              '<th class="text-left px-3 py-2">รหัสวิชา</th>' +
              '<th class="text-left px-3 py-2">ชื่อรายวิชา</th>' +
              '<th class="px-3 py-2">หน่วยกิต</th>' +
              '<th class="px-3 py-2">ชนิด</th>' +
              (oneDoc
                ? '<th class="px-3 py-2">' + esc(oneDoc) + '</th>'
                : (st.view === 'courseSpecReport' ? '' : '<th class="px-3 py-2">รายละเอียดรายวิชา</th>') +
                  (st.view === 'courseSpecSpec' ? '' : '<th class="px-3 py-2">ผลการดำเนินงาน</th>')) +
              '<th class="px-3 py-2">CLO ใน PLOs</th>' +
            '</tr></thead><tbody>' +
            (rows.length ? rows.map(rowHTML).join('')
              : '<tr><td colspan="6" class="px-3 py-8 text-center text-gray-400 text-sm">' +
                (st.scope === 'mine'
                  ? 'ไม่พบวิชาที่คุณรับผิดชอบในภาคนี้ — ถ้าคิดว่าควรมี ให้งานวิชาการเพิ่มชื่อคุณเป็นผู้รับผิดชอบรายวิชา'
                  : 'ไม่พบรายวิชาตามเงื่อนไขที่เลือก') +
                '</td></tr>') +
          '</tbody></table></div>' +
        '</div>' +
      '</div>';
  };

  /* บอกว่ารายวิชานี้ส่ง CLO เข้าระบบ PLOs แล้วกี่ข้อ และมีคะแนนแล้วหรือยัง */
  function cloChip(code, year, sem) {
    var n = cloRowsOf(code, year, sem).length;
    if (!n) return '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-50 text-gray-400">ยังไม่ส่ง</span>';
    var g = hasGrades(code, year, sem);
    return '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">' +
      n + ' CLO</span>' +
      (g ? ' <span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-700">ปิดเกรดแล้ว</span>' : '');
  }

  function rowHTML(r) {
    var st = state();
    var sub = r.sub, kind = kindOf(sub), sp = creditSplit(sub);
    var specT = SPEC_OF[kind], repT = REPORT_OF[kind];
    var one = viewDocType(st.view);
    var spec = docOf(r.code, st.year, st.sem, specT);
    var rep  = docOf(r.code, st.year, st.sem, repT);

    /* ปุ่มส่ง/ถอน CLO อยู่ตรงนี้ ข้าง ๆ สถานะของเอกสาร
       ขึ้นเฉพาะเมื่อรองผู้อำนวยการด้านวิชาการอนุมัติแล้ว เพราะก่อนหน้านั้นเนื้อหายังเปลี่ยนได้ */
    var cloBtns = function (doc) {
      if (!doc || s(doc.status) !== 'อนุมัติ') return '';
      var g = pushGuard(doc, doc.subject_code, doc.academic_year, doc.semester);
      if (g.level === 'grade') return '';                       /* เข้าเกรดแล้ว ห้ามแตะ */
      if (g.level === 'pushed') {
        return isStaff()
          ? ' <button type="button" onclick="mkoPushUndo(\'' + esc(doc.__rowIndex) + '\')" ' +
            'class="px-2 py-0.5 rounded-lg text-[11px] border border-rose-300 text-rose-700 hover:bg-rose-50">' +
            'ถอน CLO ออกจาก PLOs</button>'
          : '';
      }
      return ' <button type="button" onclick="mkoPush(\'' + esc(doc.__rowIndex) + '\')" ' +
        'class="px-2 py-0.5 rounded-lg text-[11px] bg-primary text-white">ส่ง CLO เข้า PLOs</button>';
    };

    var cell = function (doc, docType) {
      if (doc) {
        return '<button type="button" onclick="mkoOpen(\'' + esc(doc.__rowIndex) + '\')" ' +
          'class="underline">' + statusChip(doc.status) + '</button>' + cloBtns(doc);
      }
      if (!canCreateFor(sub, r.mine)) return noDocChip();
      /* แสดงปุ่มคัดลอกเสมอ ไม่ซ่อนเมื่อยังไม่มีต้นทาง
         เดิมซ่อนไว้ ผู้ใช้จึงไม่รู้ว่าระบบคัดลอกจากปีก่อนได้ */
      var prior = priorDocs(r.code, docType, st.year, st.sem).length;
      return '<button type="button" onclick="mkoCreate(\'' + esc(r.code) + '\',\'' + esc(docType) + '\')" ' +
        'class="px-2 py-0.5 rounded-lg text-[11px] border border-primary text-primary hover:bg-blue-50">+ สร้าง ' + esc(docType) + '</button>' +
        ' <button type="button" onclick="mkoCopyPick(\'' + esc(r.code) + '\',\'' + esc(docType) + '\')" ' +
          'class="px-2 py-0.5 rounded-lg text-[11px] border ' +
          (prior ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50' : 'border-gray-200 text-gray-400') + '" ' +
          'title="' + (prior ? 'มีฉบับของปีอื่นอยู่ ' + prior + ' ฉบับ' : 'ยังไม่มีฉบับของปีอื่นให้คัดลอก') + '">' +
          'คัดลอกจากปีก่อน' + (prior ? ' (' + prior + ')' : '') + '</button>';
    };

    return '<tr class="border-t border-gray-100">' +
      '<td class="px-3 py-2 font-mono text-xs">' + esc(r.code) + '</td>' +
      '<td class="px-3 py-2">' + esc(sub.subject_name) +
        (r.mine ? ' <span class="text-[10px] text-emerald-600">• ของฉัน</span>' : '') +
        (!s(sub.coordinator) ? ' <span class="text-[10px] text-amber-600">• ยังไม่มีผู้รับผิดชอบ</span>' : '') +
      '</td>' +
      '<td class="px-3 py-2 text-center whitespace-nowrap">' + esc(sub.credits) +
        (sp.ok ? ' <span class="text-[10px] text-gray-400">(ท' + sp.theory + ':ป' + sp.lab + ')</span>' : '') + '</td>' +
      '<td class="px-3 py-2 text-center"><span class="px-2 py-0.5 rounded-full text-[11px] bg-sky-50 text-sky-700">' + esc(kind) + '</span></td>' +
      (one
        ? '<td class="px-3 py-2 text-center">' + cell(one === specT ? spec : rep, one) + '</td>'
        : (st.view === 'courseSpecReport' ? '' : '<td class="px-3 py-2 text-center">' + cell(spec, specT) + '</td>') +
          (st.view === 'courseSpecSpec' ? '' : '<td class="px-3 py-2 text-center">' + cell(rep, repT) + '</td>')) +
      '<td class="px-3 py-2 text-center">' + cloChip(r.code, st.year, st.sem) + '</td>' +
    '</tr>';
  }

  /* ================================================================
     ตัวจัดการเหตุการณ์
     ================================================================ */
  window.mkoSet = async function (k, v) {
    var st = state();
    /* เปลี่ยนปี/ภาค = ออกจากเอกสารที่เปิดอยู่ เก็บสิ่งที่พิมพ์ค้างไว้ก่อน */
    if ((k === 'year' || k === 'sem') && st.open) await keepDraft();
    st[k] = v;
    if (k === 'year' || k === 'sem') { st.open = null; st.copy = null; }
    redraw();
  };

  window.mkoOpen = function (id) {
    var st = state();
    st.copy = null;
    st.open = s(id) || null;
    st.sec = 's1';
    redraw();
  };

  window.mkoCreate = async function (code, docType) {
    if (!canEdit()) { toast('ไม่มีสิทธิ์สร้างเอกสาร', 'error'); return; }
    var st = state();
    var sub = subjectsOf(st.year, st.sem).filter(function (x) { return s(x.subject_code) === s(code); })[0];
    if (!sub) { toast('ไม่พบรายวิชา', 'error'); return; }
    if (docOf(code, st.year, st.sem, docType)) { toast('มีเอกสารฉบับนี้อยู่แล้ว', 'error'); return; }

    var owners = nameList(sub.coordinator);
    if (!owners.length && me().name) owners.push(me().name);

    var rec = {
      type: 'course_spec',
      doc_type: docType,
      subject_code: s(code),
      subject_name: s(sub.subject_name),
      curriculum_year: s(sub.curriculum_year),
      academic_year: s(st.year),
      semester: s(st.sem),
      year_level: s(sub.year_level),
      batch: s(sub.batch),
      status: 'ร่าง',
      issue_no: 1,
      doc_code: s(code).replace(/\s+/g, '') + '-DC',
      owners: JSON.stringify(owners),
      sections: '{}',
      weights: JSON.stringify(blankWeights(docType)),
      approvals: '[]',
      updated_by: me().name
    };
    var res = await GSheetDB.create(rec);
    if (!res || !res.isOk) { toast((res && res.error) || 'สร้างไม่สำเร็จ', 'error'); return; }
    toast('สร้าง ' + docType + ' แล้ว', 'success');
    if (res.rowIndex) window.mkoOpen(res.rowIndex);
    else redraw();
  };

  /* ================================================================
     ติ๊ก "ติดตามการส่ง" ให้อัตโนมัติเมื่ออนุมัติครบ
     หน้าติดตามการส่ง (แฟ้มรายวิชา) มีสามขั้น คือ
       coordinator_check · academic_check · deputy_sign
     เอกสาร มคอ. ที่ผ่านครบสามขั้นในระบบ ตรงกับสามขั้นนี้พอดี
     จึงติ๊กให้ แทนที่จะให้เจ้าหน้าที่มาไล่ติ๊กซ้ำอีกรอบ
     ถ้ายังไม่มีแถวของรายวิชานั้น จะสร้างให้ใหม่
     ================================================================ */
  function trackRowOf(doc) {
    var code = s(doc.subject_code).toLowerCase();
    var name = s(doc.subject_name).toLowerCase();
    return get('file_tracking').filter(function (r) {
      var rc = s(r.subject_code).toLowerCase(), rn = s(r.subject_name).toLowerCase();
      var same = (code && rc) ? rc === code : (rn && rn === name);
      return same && s(r.academic_year) === s(doc.academic_year) && s(r.semester) === s(doc.semester);
    })[0] || null;
  }

  /* วันที่อนุมัติขั้นสุดท้าย เอาไปลงช่อง approved_date */
  function approvedDate(doc) {
    var log = readJSON(doc.approvals, []) || [];
    var last = log.filter(function (a) {
      return a.action === 'approve' && s(a.from) === 'รอรองผู้อำนวยการ';
    }).pop();
    return last ? String(last.at || '').slice(0, 10) : new Date().toISOString().slice(0, 10);
  }

  async function syncTracking(doc) {
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    var row = trackRowOf(doc);
    var patch = {
      coordinator_check: 'ผ่าน',
      academic_check: 'ผ่าน',
      deputy_sign: 'ผ่าน',
      approved_date: approvedDate(doc),
      remarks: s(doc.doc_type) + ' อนุมัติในระบบ มคอ. รายวิชา เมื่อ ' + approvedDate(doc)
    };
    try {
      if (row) {
        await GSheetDB.update(Object.assign({ type: 'file_tracking', __rowIndex: row.__rowIndex }, patch));
      } else {
        await GSheetDB.create(Object.assign({
          type: 'file_tracking',
          subject_code: s(doc.subject_code),
          subject_name: s(doc.subject_name),
          academic_year: s(doc.academic_year),
          semester: s(doc.semester),
          year_level: s(doc.year_level),
          room: s(sub.room),
          theory_practice: kindOf(sub),
          teacher_name: ownerNames(doc).join(', '),
          label: 'แฟ้มรายวิชา'
        }, patch));
      }
      return true;
    } catch (e) {
      return false;                                  /* ติ๊กไม่สำเร็จ ไม่ให้ล้มการอนุมัติ */
    }
  }

  /* ================================================================
     ส่ง CLO เข้า PLOs — บอกจำนวนคนที่กระทบ และถอนกลับได้
     ================================================================ */

  /* แถวที่เอกสารฉบับนี้เป็นคนสร้าง — ดูจากช่อง note ที่ประทับที่มาไว้ */
  function pushStamp(doc) {
    return 'มคอ.:' + s(doc.doc_type) + '#' + s(doc.__rowIndex);
  }
  function pushedRows(doc) {
    return get('plo_clo').filter(function (c) {
      return s(c.subject_code) === s(doc.subject_code) &&
             s(c.academic_year) === s(doc.academic_year) &&
             s(c.semester) === s(doc.semester);
    });
  }

  /* จำนวนนักศึกษาที่มีคะแนนใน CLO ของรายวิชานี้แล้ว
     ใช้ตอนเตือนก่อนส่งซ้ำ และตอนกันไม่ให้ถอน */
  async function scoredCount(doc) {
    var rows = pushedRows(doc);
    var ids = rows.map(cloRowId).filter(Boolean);
    if (!ids.length) return { n: 0, students: 0, rows: rows.length };
    var res;
    try { res = await GSheetDB.client().rpc('ems_plo_scores', { clo_ids: ids }); }
    catch (e) { return { error: (e && e.message) || String(e) }; }
    if (res && res.error) return { error: res.error.message || 'อ่านคะแนนไม่สำเร็จ' };
    var stu = {}, n = 0;
    (res.data || []).forEach(function (x) {
      if (x.score === null || x.score === undefined || s(x.score) === '') return;
      n++; stu[s(x.student_id)] = 1;
    });
    return { n: n, students: Object.keys(stu).length, rows: rows.length };
  }

  /* ถอนแถวที่ส่งเข้า PLOs — ทำได้เฉพาะเมื่อยังไม่มีคะแนนสักคน */
  window.mkoPushUndo = async function (id) {
    var doc = docById(id || state().open);
    if (!doc) return;
    if (!isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var rows = pushedRows(doc);
    if (!rows.length) { toast('ไม่พบแถว CLO ของรายวิชานี้ในระบบ PLOs', 'error'); return; }

    var sc = await scoredCount(doc);
    if (sc.error) { toast('ตรวจคะแนนก่อนถอนไม่สำเร็จ : ' + sc.error, 'error'); return; }
    if (sc.n > 0) {
      toast('ถอนไม่ได้ — มีคะแนนแล้ว ' + sc.n + ' รายการ จากนักศึกษา ' + sc.students +
        ' คน ต้องลบคะแนนที่หน้าประเมินผลหลักสูตรก่อน', 'error');
      return;
    }
    var ok = (typeof confirm !== 'function') || confirm(
      'ถอน CLO ของรายวิชานี้ออกจากระบบ PLOs จำนวน ' + rows.length + ' แถว\n\n' +
      'ยังไม่มีคะแนนนักศึกษาในแถวเหล่านี้ จึงถอนได้\n' +
      'ถอนแล้วกดส่งใหม่จากเอกสารฉบับนี้ได้');
    if (!ok) return;

    var fail = 0;
    for (var i = 0; i < rows.length; i++) {
      try {
        var r = await GSheetDB.delete({ type: 'plo_clo', __rowIndex: rows[i].__rowIndex });
        if (!r || !r.isOk) fail++;
      } catch (e) { fail++; }
    }
    await saveDoc(doc, { plo_pushed_at: '' }, '');
    if (fail) toast('ถอนแล้วบางส่วน — ลบไม่สำเร็จ ' + fail + ' แถว', 'error');
    else toast('ถอน CLO ออกจากระบบ PLOs แล้ว ' + rows.length + ' แถว', 'success');
  };

  /* ================================================================
     คัดลอกจากปีก่อน — งานที่กินเวลาที่สุดคือพิมพ์ใหม่ทั้งฉบับ
     คัดลอกเฉพาะเนื้อหาที่อาจารย์เขียน (ทุกหมวดและตารางน้ำหนัก)
     ไม่คัดลอกสถานะ ประวัติการอนุมัติ เลขฉบับ หรือผลที่ดึงมาจากระบบ
     เพราะเป็นข้อมูลของปีนั้น ถ้าลอกมาด้วยจะกลายเป็นหลักฐานเท็จทันที
     ================================================================ */
  var AUTO_CLEAR = {
    'มคอ.5': { s2: ['reach'], s3: ['meas', 'grade'], s5: ['by_s'] },
    'มคอ.6': { s1: ['reach'], s3: ['grade', 'n1', 'n2', 'n3'], s5: ['by_s'] }
  };

  /* ฉบับเดียวกันของปี/ภาคอื่น เรียงจากใหม่ไปเก่า */
  function priorDocs(code, docType, year, sem) {
    return get('course_spec').filter(function (d) {
      return s(d.subject_code) === s(code) && s(d.doc_type) === s(docType) &&
             !(s(d.academic_year) === s(year) && s(d.semester) === s(sem));
    }).sort(function (a, b) {
      return (s(b.academic_year) + s(b.semester)).localeCompare(s(a.academic_year) + s(a.semester));
    });
  }

  /* เนื้อหาที่คัดลอกได้ ตัดผลของปีนั้นออก */
  function copyableSections(srcDoc) {
    var all = readJSON(srcDoc.sections, {}) || {};
    var clear = AUTO_CLEAR[s(srcDoc.doc_type)] || {};
    var out = {};
    Object.keys(all).forEach(function (sec) {
      var v = all[sec];
      if (typeof v === 'string') { out[sec] = v; return; }
      if (!v || typeof v !== 'object') return;
      var drop = clear[sec] || [];
      var o = {};
      Object.keys(v).forEach(function (k) { if (drop.indexOf(k) < 0) o[k] = v[k]; });
      out[sec] = o;
    });
    return out;
  }

  window.mkoCopyPick = function (code, docType) {
    state().copy = { code: s(code), docType: s(docType) };
    redraw();
  };
  window.mkoCopyClose = function () { state().copy = null; redraw(); };

  window.mkoCopyRun = async function (srcId) {
    var st = state();
    var pick = st.copy;
    if (!pick) return;
    if (!canEdit()) { toast('ไม่มีสิทธิ์สร้างเอกสาร', 'error'); return; }
    var sub = subjectsOf(st.year, st.sem).filter(function (x) { return s(x.subject_code) === s(pick.code); })[0];
    if (!sub) { toast('ไม่พบรายวิชาในปี/ภาคที่เลือกอยู่', 'error'); return; }
    if (!canCreateFor(sub, isMine(sub, docsOf(pick.code, st.year, st.sem)))) {
      toast('ไม่มีสิทธิ์สร้างเอกสารของรายวิชานี้', 'error'); return;
    }
    if (docOf(pick.code, st.year, st.sem, pick.docType)) { toast('มีเอกสารฉบับนี้อยู่แล้ว', 'error'); return; }
    var srcDoc = docById(srcId);
    if (!srcDoc) { toast('ไม่พบเอกสารต้นทาง', 'error'); return; }

    var owners = nameList(sub.coordinator);
    if (!owners.length && me().name) owners.push(me().name);

    var rec = {
      type: 'course_spec',
      doc_type: pick.docType,
      subject_code: s(pick.code),
      subject_name: s(sub.subject_name),
      curriculum_year: s(sub.curriculum_year),
      academic_year: s(st.year),
      semester: s(st.sem),
      year_level: s(sub.year_level),
      batch: s(sub.batch),
      status: 'ร่าง',
      issue_no: 1,
      doc_code: s(pick.code).replace(/\s+/g, '') + '-DC',
      owners: JSON.stringify(owners),
      sections: JSON.stringify(copyableSections(srcDoc)),
      weights: s(srcDoc.weights) || JSON.stringify(blankWeights(pick.docType)),
      approvals: '[]',
      updated_by: me().name
    };
    var res = await GSheetDB.create(rec);
    if (!res || !res.isOk) { toast((res && res.error) || 'คัดลอกไม่สำเร็จ', 'error'); return; }
    st.copy = null;
    toast('คัดลอกจาก ปี ' + s(srcDoc.academic_year) + ' ภาค ' + s(srcDoc.semester) +
      ' แล้ว — ตรวจและแก้ให้ตรงกับปีนี้ก่อนส่ง', 'success');
    if (res.rowIndex) window.mkoOpen(res.rowIndex); else redraw();
  };

  /* กล่องเลือกฉบับต้นทาง */
  function copyBox() {
    var st = state();
    if (!st.copy) return '';
    var list = priorDocs(st.copy.code, st.copy.docType, st.year, st.sem);
    var body = list.length
      ? '<div class="flex flex-col gap-2">' + list.map(function (d) {
          var nSec = Object.keys(copyableSections(d)).length;
          return '<button type="button" onclick="mkoCopyRun(\'' + esc(d.__rowIndex) + '\')" ' +
            'class="text-left px-3 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-sm">' +
            '<span class="font-medium">ปีการศึกษา ' + esc(d.academic_year) + ' ภาค ' + esc(d.semester) + '</span> ' +
            statusChip(d.status) +
            '<span class="block text-[11px] text-gray-500 mt-1">มีเนื้อหา ' + nSec + ' หมวด · ฉบับที่ ' +
              esc(d.issue_no || '1') + '</span></button>';
        }).join('') + '</div>'
      : '<p class="text-sm text-gray-500">ยังไม่มี ' + esc(st.copy.docType) + ' ของรายวิชานี้ในปีอื่น</p>';

    return '<div class="bg-white rounded-2xl border border-blue-100 p-4">' +
      '<div class="flex items-start justify-between gap-3">' +
        '<div><h3 class="font-semibold text-sm">คัดลอก ' + esc(st.copy.docType) + ' ของ ' + esc(st.copy.code) + ' จากปีก่อน</h3>' +
        '<p class="text-[11px] text-gray-500 mt-1">เลือกฉบับต้นทาง ระบบจะคัดลอกเนื้อหาทุกหมวดและตารางน้ำหนักมาให้ ' +
        'แล้วเปิดเป็นร่างของ ปี ' + esc(st.year) + ' ภาค ' + esc(st.sem) + '</p></div>' +
        '<button type="button" onclick="mkoCopyClose()" class="text-xs text-primary underline">ปิด</button>' +
      '</div>' +
      '<div class="mt-3">' + body + '</div>' +
      '<p class="text-[11px] text-amber-700 mt-3">ไม่คัดลอกมาด้วย : สถานะและประวัติการอนุมัติ เลขฉบับ ' +
        'และผลของปีนั้นที่ดึงมาจากระบบ (ตารางเกรด จำนวนนักศึกษา ผลบรรลุ CLO ผลประเมินรายวิชา) ' +
        'เพราะเป็นข้อมูลของปีก่อน ต้องกดดึงใหม่ของปีนี้</p>' +
    '</div>';
  }

  /* ================================================================
     หน้าแก้ไขเอกสาร — กรอกแยกทีละหมวด ข้ามไปมาได้ ไม่บังคับเรียงลำดับ
     ================================================================ */
  window.courseSpecEditor = function courseSpecEditor(id) {
    var st = state();
    var doc = docById(id);
    if (!doc) { st.open = null; return window.courseSpecPage(); }

    var docType = s(doc.doc_type);
    var secs = SECTIONS[docType] || [];
    if (!secs.some(function (x) { return x[0] === st.sec; })) st.sec = secs.length ? secs[0][0] : 's1';

    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    var sp = creditSplit(sub);
    /* ล็อกเมื่ออนุมัติแล้ว หรือเมื่อผู้ใช้ไม่มีสิทธิ์แก้ฉบับนี้
       เดิมดูแค่สถานะ ทำให้อาจารย์เปิดเอกสารของวิชาคนอื่นแล้วแก้ได้ */
    var locked = (s(doc.status) === 'อนุมัติ' && !isStaff()) || !canEditDoc(doc, sub);

    var nav = secs.map(function (x) {
      var on = st.sec === x[0];
      var filled = secFilled(doc, x[0]);
      var cls = on ? 'bg-primary text-white border-primary font-medium'
              : filled ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50';
      return '<button type="button" onclick="mkoSec(\'' + x[0] + '\')" aria-pressed="' + (on ? 'true' : 'false') +
        '" class="px-3 py-1.5 rounded-lg text-xs border ' + cls + '">' +
        esc(x[1]) + (filled ? ' ✓' : '') +
        '</button>';
    }).join('');

    /* แถบความคืบหน้ารายหมวด — เห็นภาพรวมว่าเหลืออีกกี่หมวดโดยไม่ต้องไล่กดทีละอัน */
    var filledN = secs.filter(function (x) { return secFilled(doc, x[0]) || (x[0] === 's1' && !fieldsOf(docType, 's1')); }).length;
    /* แถบปุ่มหมวดย้ายไปอยู่บนกล่องกรอกแล้ว ตรงนี้เหลือแค่บรรทัดบอกความคืบหน้า */
    var steps = '<p class="text-[11px] text-gray-500">กรอกแล้ว ' + filledN + ' จาก ' + secs.length +
      ' หมวด · ข้ามไปมาได้ ไม่ต้องเรียงลำดับ บันทึกแยกทีละหมวด</p>';

    return '' +
      '<div class="space-y-4">' +
        '<div class="bg-white rounded-2xl border border-blue-100 p-4">' +
          '<div class="flex flex-wrap items-start justify-between gap-3">' +
            '<div>' +
              '<button type="button" onclick="mkoBack()" class="text-xs text-primary underline">← กลับไปรายการ</button>' +
              '<h2 class="text-lg font-semibold mt-1">' + esc(docType) + ' · ' + esc(doc.subject_code) + ' ' + esc(doc.subject_name) + '</h2>' +
              '<p class="text-xs text-gray-500 mt-0.5">' + esc(DOC_TITLE[docType] || '') +
                ' · ปีการศึกษา ' + esc(doc.academic_year) + ' ภาค ' + esc(doc.semester) +
                ' · ฉบับที่ ' + esc(doc.issue_no || '1') + '</p>' +
            '</div>' +
            '<div class="text-right">' + statusChip(doc.status) +
              (locked ? '<p class="text-[11px] text-gray-500 mt-1">อนุมัติแล้ว แก้ไขไม่ได้</p>' : '') +
            '</div>' +
          '</div>' +
          '<div class="mt-3 pt-3 border-t border-gray-100">' + steps + '</div>' +
        '</div>' +

        approvalBlock(doc) +
        '<div class="bg-white rounded-2xl border border-blue-100 p-4 flex flex-wrap items-center gap-2">' +
          '<span class="text-sm font-semibold mr-1">ส่งออกเอกสาร</span>' +
          '<button type="button" onclick="mkoExportWord()" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">ดาวน์โหลด Word</button>' +
          '<button type="button" onclick="mkoExportPdf()" class="px-4 py-2 rounded-xl border border-primary text-primary text-sm font-medium">พิมพ์ / บันทึก PDF</button>' +
          '<span class="text-[11px] text-gray-500">ไฟล์ Word เป็น .doc ที่ Word เปิดและแก้ต่อได้</span>' +
        '</div>' +

        evidenceBox(doc) +

        /* แถบหมวดอยู่บนกล่องกรอก ไม่ใช่คอลัมน์ซ้าย
           กล่องกรอกจึงกว้างเต็มหน้า ตารางแผนการสอน 9 คอลัมน์อ่านได้จริง */
        '<div class="bg-white rounded-2xl border border-blue-100 p-3">' +
          '<div class="flex flex-wrap gap-1.5">' + nav + '</div>' +
        '</div>' +
        '<div class="bg-white rounded-2xl border border-blue-100 p-4 min-w-0">' +
          (st.sec === 's1' ? infoBlock(doc, sub, sp) : '') +
          fieldsBlock(doc, sub, sp, st.sec, locked) +
        '</div>' +
      '</div>';
  };

  /* หมวด 1 — ช่องที่ดึงจากระบบทะเบียน แก้ที่นี่ไม่ได้ เพื่อให้เอกสารตรงกับฐานข้อมูลเสมอ */
  function infoBlock(doc, sub, sp) {
    var f = function (label, v) {
      return '<div><div class="text-[11px] text-gray-500">' + esc(label) + '</div>' +
        '<div class="text-sm">' + (s(v) ? esc(v) : '<span class="text-gray-300">—</span>') + '</div></div>';
    };
    return '<div class="mb-4">' +
      '<div class="flex items-center gap-2 mb-2">' +
        '<h3 class="font-semibold text-sm">ข้อมูลจากระบบทะเบียน</h3>' +
        '<span class="px-2 py-0.5 rounded-full text-[10px] bg-sky-50 text-sky-700">ดึงอัตโนมัติ</span>' +
      '</div>' +
      '<div class="grid grid-cols-2 md:grid-cols-3 gap-3 p-3 rounded-xl bg-gray-50">' +
        f('รหัสวิชา', doc.subject_code) +
        f('ชื่อรายวิชา', doc.subject_name) +
        f('ชื่อภาษาอังกฤษ', sub.subject_name_en) +
        f('จำนวนหน่วยกิต', sub.credits) +
        f('ชั่วโมง ท-ป-ค', s(sub.hours_theory) + '-' + s(sub.hours_lab) + '-' + s(sub.hours_self)) +
        f('ชนิดวิชา (คิดจากชั่วโมง)', kindOf(sub)) +
        f('หน่วยกิต ทฤษฎี : ทดลอง', sp.ok ? (sp.theory + ' : ' + sp.lab) : '—') +
        f('ชั้นปี / รุ่น', s(doc.year_level) + ' / ' + s(doc.batch)) +
        f('ผู้ประสานงานรายวิชา', sub.coordinator) +
      '</div>' +
      ownerBox(doc, sub) +
    '</div>';
  }

  /* ผู้รับผิดชอบเอกสาร — งานวิชาการแก้ได้เอง
     จำเป็นเพราะช่อง coordinator ในทะเบียนว่าง 44 แถว และอาจารย์ 14 จาก 53 คน
     จับคู่กับวิชาตัวเองไม่ได้เลย ถ้าไม่มีที่แก้ตรงนี้ อาจารย์กลุ่มนั้นจะไม่เห็นเอกสารของตน */
  function ownerBox(doc, sub) {
    var owners = ownerNames(doc);
    var chips = owners.length
      ? owners.map(function (o, i) {
          return '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-blue-50 text-blue-700">' +
            esc(o) + (isStaff() ? ' <button type="button" onclick="mkoOwnerDel(' + i + ')" class="text-rose-600">✕</button>' : '') +
            '</span>';
        }).join(' ')
      : '<span class="text-[11px] text-amber-700">ยังไม่มีผู้รับผิดชอบ — อาจารย์เจ้าของวิชาจะไม่เห็นเอกสารนี้ในรายการ “วิชาของฉัน”</span>';

    var add = '';
    if (isStaff()) {
      var list = get('teacher').map(function (t) { return s(t.name); }).filter(Boolean).sort();
      add = '<div class="flex flex-wrap items-center gap-2 mt-2">' +
        '<select id="mkoOwnerPick" class="border rounded-lg px-2 py-1 text-xs">' +
          '<option value="">— เลือกอาจารย์ —</option>' +
          list.map(function (nm) { return '<option>' + esc(nm) + '</option>'; }).join('') +
        '</select>' +
        '<button type="button" onclick="mkoOwnerAdd()" class="px-3 py-1 rounded-lg border border-primary text-primary text-xs">+ เพิ่มผู้รับผิดชอบ</button>' +
      '</div>';
    }
    return '<div class="mt-3 pt-3 border-t border-gray-100">' +
      '<div class="text-[11px] text-gray-500 mb-1">ผู้รับผิดชอบเอกสาร' +
        (isStaff() ? '' : ' <span class="text-gray-400">(งานวิชาการเป็นผู้กำหนด)</span>') + '</div>' +
      chips + add +
    '</div>';
  }

  window.mkoOwnerAdd = async function () {
    var doc = docById(state().open);
    if (!doc || !isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var el = document.getElementById('mkoOwnerPick');
    var nm = s(el && el.value);
    if (!nm) { toast('ยังไม่ได้เลือกอาจารย์', 'error'); return; }
    var owners = ownerNames(doc);
    if (owners.indexOf(nm) > -1) { toast('มีชื่อนี้อยู่แล้ว', 'error'); return; }
    owners.push(nm);
    await saveDoc(doc, { owners: JSON.stringify(owners) }, 'เพิ่มผู้รับผิดชอบแล้ว');
  };

  window.mkoOwnerDel = async function (i) {
    var doc = docById(state().open);
    if (!doc || !isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var owners = ownerNames(doc);
    owners.splice(i, 1);
    await saveDoc(doc, { owners: JSON.stringify(owners) }, 'ลบผู้รับผิดชอบแล้ว');
  };

  /* ================================================================
     ช่องกรอกรายหมวด ตามแบบฟอร์มจริงของวิทยาลัย
     ชนิดช่อง : h=หัวข้อย่อย  t=ข้อความสั้น  a=ข้อความยาว
                c=ติ๊กเลือก (มีช่องขยายความ)  r=เลือกอย่างใดอย่างหนึ่ง (+ขยายความ)
                tb=ตารางเพิ่ม/ลบแถวได้  W=ตารางเครื่องมือและน้ำหนัก (ของเดิม)
     ข้อมูลเก็บใน sections เป็น { หมวด : { คีย์ช่อง : ค่า } }
     ของเดิมที่เก็บเป็นข้อความยาวก้อนเดียวยังอ่านได้ จะโผล่ในกล่อง "บันทึกเดิม" ท้ายหมวด
     ================================================================ */

  var GRADES_PRO = ['A', 'B+', 'B', 'C+', 'C', 'F'];            /* วิชาชีพ ผ่านที่ C */
  var GRADES_GE  = ['A', 'B+', 'B', 'C+', 'C', 'D+', 'D', 'F']; /* ศึกษาทั่วไป ผ่านที่ D */

  var T_PERSON = ['ชื่อ-สกุล', 'วุฒิการศึกษา', 'Email', 'เบอร์โทรศัพท์', 'ห้องทำงาน'];
  var T_PLO    = ['ผลลัพธ์การเรียนรู้ระดับหลักสูตร (PLOs)', 'ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)', 'ผลลัพธ์การเรียนรู้ระดับบทเรียน (LLOs)'];
  var T_IMPROVE = ['วัตถุประสงค์ของการพัฒนา/ปรับปรุง', 'ข้อมูล/หลักฐานหรือเหตุผลในการพัฒนา/ปรับปรุง', 'วิธีการพัฒนา/ปรับปรุง', 'ผู้รับผิดชอบ'];
  var T_NEXT   = ['ประเด็นที่จะวางแผนพัฒนา/ปรับปรุง', 'วัตถุประสงค์ของการพัฒนา/ปรับปรุง', 'ข้อมูล/หลักฐานหรือเหตุผล', 'วิธีการพัฒนา/ปรับปรุง', 'ผู้รับผิดชอบ'];
  var T_CLOWAY = ['ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)', 'วิธีการจัดประสบการณ์การเรียนรู้', 'วิธีการวัดผลลัพธ์การเรียนรู้'];
  var T_EVALBY = ['วิธีการ/เครื่องมือที่ใช้', 'ผู้ดำเนินการ', 'เวลาดำเนินการ'];
  var T_RESULT = ['ผลการประเมินรายวิชา', 'แนวทางการนำผลการประเมินไปปรับปรุง'];
  var T_BLUE   = ['ผลลัพธ์การเรียนรู้ที่คาดหวัง', 'บทที่/หัวข้อการสอน', 'รู้-จำ (ข้อ)', 'เข้าใจ (ข้อ)', 'ประยุกต์ใช้ (ข้อ)', 'รวม (ข้อ)'];
  var T_OSCE   = ['หัวเรื่อง', 'Technical skill', 'Communication skill', 'Clinical skill'];
  var T_PLAN3  = ['สัปดาห์/วันที่/เวลา', 'ห้อง/กลุ่ม', 'CLO', 'LLO', 'บทที่ / หัวข้อการสอน', 'วิธีการจัดประสบการณ์การเรียนรู้', 'การวัดผล — วิธีการ', 'การวัดผล — เครื่องมือ', 'อาจารย์ผู้สอน'];
  var T_PLAN4  = ['สัปดาห์ วันเดือนปี เวลา', 'เนื้อหา', 'วิธีการจัดประสบการณ์การเรียนรู้', 'วิธีการวัดผลลัพธ์การเรียนรู้', 'ผู้สอน'];
  var T_DUTY   = ['หน้าที่รับผิดชอบ', 'เวลาดำเนินการ'];
  var T_PREP   = ['วัตถุประสงค์ของการเตรียม', 'วิธีการเตรียม', 'ผลที่คาดว่าจะได้รับ'];
  var T_DIFF   = ['แผนที่กำหนดไว้', 'การดำเนินการที่ต่างจากแผน', 'เหตุผลที่ดำเนินการต่างจากแผน', 'ข้อเสนอแนะ/ข้อคิดเห็นเพื่อการวางแผนในอนาคต'];
  var T_VERIFY = ['วิธีการทวนสอบ', 'สรุปผล'];

  var DESIGN3 = [
    { k: 'd1', ty: 'c', l: 'นำปรัชญาการศึกษามาใช้ในการออกแบบการเรียนการสอน', d: 'อธิบายว่านำมาใช้อย่างไร' },
    { k: 'd2', ty: 'c', l: 'นำหลักจริยธรรมมาสอดแทรกในกิจกรรมการเรียนการสอน', d: 'อธิบายว่าสอดแทรกอย่างไร' },
    { k: 'd3', ty: 'c', l: 'นำแนวคิดปิงปองจราจรชีวิต 7 สี หรือ สบช.โมเดล มาบูรณาการหรือสอดแทรกในกิจกรรมการเรียนการสอน', d: 'อธิบายว่าบูรณาการอย่างไร' }
  ];

  /* ================================================================
     อ่านข้อมูลรูปเก่าของตารางหมวด 2 และหมวด 4 กลับมาเป็นตารางธรรมดา
     ----------------------------------------------------------------
     วันที่ 11 ธ.ค. 2569 เคยเปลี่ยนสองตารางนี้ไปสองรูปแล้วเปลี่ยนกลับ
       หมวด 2  v:2 โครงซ้อน PLO → CLO → LLO
               v:3 สามคอลัมน์อิสระ { plos:[], clos:[], llos:[] }
       หมวด 4  { theory:[[...]], lab:[[...]] } แยกภาคทฤษฎี/ภาคทดลอง
     เอกสารที่บันทึกไว้ในช่วงนั้นยังมีข้อมูลรูปเหล่านี้ค้างอยู่
     ถ้าอ่านไม่ออกตารางจะขึ้นว่าง แล้วถูกเขียนทับหายตอนกดบันทึกครั้งถัดไป
     ตัวนี้จึงคลี่ทุกรูปกลับเป็นตารางแถวละสามช่อง ไม่ให้ข้อความไหนหล่นหาย
     ================================================================ */
  function legacyRows(key, v) {
    if (Array.isArray(v)) return v;
    if (!v || typeof v !== 'object') return null;

    /* หมวด 4 : แยกภาคทฤษฎี/ภาคทดลอง — คืนเป็นแถวพร้อมแถวหัวข้อภาค
       ตรงกับฟอร์มกระดาษที่เขียนคำว่า "ภาคทฤษฎี" เป็นแถวหนึ่งในตาราง */
    if (Array.isArray(v.theory) || Array.isArray(v.lab)) {
      var out = [];
      [['theory', 'ภาคทฤษฎี'], ['lab', 'ภาคทดลอง']].forEach(function (pp) {
        var rows = (v[pp[0]] || []).filter(function (r) {
          return (r || []).some(function (c) { return s(c); });
        });
        if (!rows.length) return;
        out.push([pp[1], '', '']);
        rows.forEach(function (r) { out.push([s(r[0]), s(r[1]), s(r[2])]); });
      });
      return out;
    }

    /* หมวด 2 รูป v:3 : สามคอลัมน์ — จับคู่ตามลำดับแถว */
    if (Array.isArray(v.clos) && Array.isArray(v.llos)) {
      var n = Math.max((v.plos || []).length, v.clos.length, v.llos.length);
      var r3 = [];
      for (var i = 0; i < n; i++) {
        r3.push([s((v.plos || [])[i]), s(v.clos[i]), s(v.llos[i])]);
      }
      return r3;
    }

    /* หมวด 2 รูป v:2 : โครงซ้อน — คลี่ออก ใส่ข้อความเฉพาะแถวแรกของแต่ละกลุ่ม */
    if (Array.isArray(v.plos)) {
      var r2 = [];
      v.plos.forEach(function (P) {
        var clos = (P && P.clos && P.clos.length) ? P.clos : [{ clo: '', llos: [''] }];
        var firstP = true;
        clos.forEach(function (C) {
          var llos = (C && C.llos && C.llos.length) ? C.llos : [''];
          llos.forEach(function (L, li) {
            r2.push([firstP ? s(P.plo) : '', li === 0 ? s(C.clo) : '', s(L)]);
            firstP = false;
          });
        });
      });
      return r2;
    }
    return null;
  }

  /* ช่องนักศึกษาในหมวด 1 แยกเป็นสี่ช่อง ชั้นปี / รุ่น / ห้อง / จำนวน
     แยกช่องเพื่อให้ค่าแต่ละตัวนำไปใช้ต่อได้ และพิมพ์ออกเป็นบรรทัดเดียวได้เหมือนเดิม */
  var G_STUDENT = [
    { k: 'lv', l: 'ชั้นปี', ph: 'เช่น 1' },
    { k: 'batch', l: 'รุ่น', ph: 'เช่น 80' },
    { k: 'room', l: 'ห้อง / กลุ่ม', ph: 'เช่น A, B' },
    { k: 'n', l: 'จำนวนนักศึกษา (คน)', ph: 'เช่น 85' }
  ];

  /* รวมสี่ช่องเป็นข้อความบรรทัดเดียวสำหรับพิมพ์ออกและแสดงผล
     รองรับข้อมูลเดิมที่เคยเก็บเป็นข้อความก้อนเดียว จะได้ไม่ตกหล่น */
  /* บรรทัดนักศึกษาในหมวด 1 ข้อ 5 ตามถ้อยคำในไฟล์ตัวอย่าง
     "5. ชั้นปีที่ 1 รุ่น 80 ห้องที่ AB จำนวน 150 คน"
     ช่องไหนไม่ได้กรอกก็ข้ามไป ไม่พิมพ์ป้ายเปล่าออกมา */
  function stuLine(f1) {
    var g = (f1 && (f1.stug || f1.stu));
    if (typeof g === 'string') return s(g);
    g = g || {};
    var out = [];
    if (s(g.lv)) out.push('ชั้นปีที่ ' + s(g.lv));
    if (s(g.batch)) out.push('รุ่น ' + s(g.batch));
    if (s(g.room)) out.push('ห้องที่ ' + s(g.room));
    if (s(g.n)) out.push('จำนวน ' + s(g.n) + ' คน');
    return out.join(' ');
  }

  function gridText(v, defs) {
    if (typeof v === 'string') return s(v);
    if (!v || typeof v !== 'object') return '';
    var parts = [];
    (defs || G_STUDENT).forEach(function (g) {
      var x = s(v[g.k]);
      if (!x) return;
      parts.push(g.k === 'n' ? (x + ' คน') : (g.l.replace(/ *\/.*$/, '') + ' ' + x));
    });
    return parts.join(' · ');
  }

  var FIELDS = {
    'มคอ.3': {
      s1: [
        { k: 'program', ty: 'sel', l: '3. ประเภทของรายวิชา — หลักสูตร', src: 'program' },
        { k: 'cat', ty: 'sel', l: 'ประเภทของรายวิชา', src: 'cat' },
        { k: 'h41', ty: 'h', l: '4.1 อาจารย์ผู้รับผิดชอบรายวิชา' },
        { k: 'coord', ty: 'tb', cols: T_PERSON, fill: 'coord' },
        { k: 'h42', ty: 'h', l: '4.2 อาจารย์ผู้สอน (รวมอาจารย์พิเศษ)' },
        { k: 'teach', ty: 'tb', cols: T_PERSON },
        { k: 'stu', ty: 'g', l: '5. ชั้นปี / รุ่น / ห้อง / จำนวนนักศึกษา', g: G_STUDENT,
          note: 'กรอกแยกช่อง · ตรวจกับทะเบียนรายวิชาที่เปิดสอนในปีการศึกษาของเอกสารฉบับนี้' },
        { k: 'pre', ty: 't', l: '6. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisites)' },
        { k: 'co', ty: 't', l: '7. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisites)' },
        { k: 'h8', ty: 'h', l: '8. สถานที่เรียน' },
        { k: 'rooms', ty: 'tb', cols: ['สถานที่เรียน', 'ใช้กับห้อง/กลุ่ม'], fill: 'rooms',
          note: 'เรียนหลายที่ให้กดเพิ่มแถว แถวแรกเติมจากช่อง "ห้อง" ในรายวิชาที่เปิดสอนให้ก่อน' },
        { k: 'date', ty: 't', l: '9. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาครั้งล่าสุด' }
      ],
      s2: [
        { k: 'h1', ty: 'h', l: '1. ผลลัพธ์การเรียนรู้ระดับหลักสูตร (PLOs) ระดับรายวิชา (CLOs) และระดับบทเรียน (LLOs)' },
        { k: 'plo', ty: 'tb', cols: T_PLO },
        { k: 'h2', ty: 'h', l: '2. วัตถุประสงค์ในการพัฒนา/ปรับปรุงรายวิชา' },
        { k: 'imp', ty: 'tb', cols: T_IMPROVE },
        { k: 'h3', ty: 'h', l: 'การออกแบบรายวิชา' }
      ].concat(DESIGN3),
      s3: [
        { k: 'desc_th', ty: 'a', l: '1. คำอธิบายรายวิชา (ภาษาไทย)', rows: 6 },
        { k: 'desc_en', ty: 'a', l: 'คำอธิบายรายวิชา (ภาษาอังกฤษ)', rows: 6 },
        { k: 'h2', ty: 'h', l: '2. จำนวนชั่วโมงที่ใช้ต่อภาคการศึกษา' },
        /* สามช่องนี้พิมพ์ออกเป็นตารางสามคอลัมน์ตามแบบฟอร์มกระดาษ (ดู hoursTable)
           แต่บนหน้าจอยังเป็นช่องกรอกแยก เพราะกรอกง่ายกว่าตาราง */
        { k: 'hr_t', ty: 't', l: 'ภาคทฤษฎี (ชั่วโมง)' },
        { k: 'hr_p', ty: 't', l: 'ภาคทดลอง/ปฏิบัติ (ชั่วโมง)' },
        { k: 'hr_s', ty: 't', l: 'การศึกษาด้วยตนเอง (ชั่วโมง)' }
      ],
      s4: [
        { k: 'h1', ty: 'h', l: '1. วิธีการจัดประสบการณ์การเรียนรู้เพื่อพัฒนา CLOs และวิธีการวัดผลลัพธ์การเรียนรู้' },
        { k: 'way', ty: 'tb', cols: T_CLOWAY }
      ],
      s5: [
        { k: 'plan', ty: 'plan' },
        { k: 'h2', ty: 'h', l: '2. แผนการประเมินผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)' },
        { k: 'form', ty: 'a', l: 'ก. การประเมินเพื่อพัฒนาการเรียนรู้ (Formative Assessment)', rows: 5 },
        { k: 'summ', ty: 'a', l: 'ข. การประเมินเพื่อตัดสินผลการเรียนรู้ (Summative Assessment)', rows: 5 },
        { k: 'W', ty: 'W', l: '(1) เครื่องมือและน้ำหนักในการวัดและประเมินผล' },
        { k: 'h3', ty: 'h', l: '(2) ตารางวิเคราะห์การออกแบบการสร้างแบบทดสอบ (Test Blueprint)' },
        { k: 'bp_t', ty: 'tb', cols: T_BLUE, note: 'นอกวงเล็บ = จำนวนข้อสอบกลางภาค · ในวงเล็บ = จำนวนข้อสอบปลายภาค' },
        { k: 'bp_o', ty: 'tb', cols: T_OSCE, note: 'สำหรับรายวิชาที่มีการสอบทักษะทางคลินิก (OSCE) ถ้าไม่มีให้เว้นว่าง' },
        { k: 'grade', ty: 'a', l: '(3) การให้เกรด และการตัดสินผล', rows: 8 },
        { k: 'retake', ty: 'a', l: '(4) การสอบแก้ตัว (ถ้ารายวิชากำหนดให้มีการสอบแก้ตัว)', rows: 4 },
        { k: 'appeal', ty: 'a', l: '(5) การอุทธรณ์ของนักศึกษา', rows: 4 }
      ],
      s6: [
        { k: 'book', ty: 'a', l: '1. ตำราและเอกสารหลัก', rows: 8 },
        { k: 'sugg', ty: 'a', l: '2. เอกสารและข้อมูลแนะนำ', rows: 8 },
        { k: 'other', ty: 'a', l: '3. ทรัพยากรอื่น ๆ', rows: 5 }
      ],
      s7: [
        { k: 'e1', ty: 'a', l: '1. กลยุทธ์การประเมินประสิทธิผลของรายวิชาโดยนักศึกษา', rows: 4 },
        { k: 'e2', ty: 'a', l: '2. กลยุทธ์การประเมินการสอน', rows: 4 },
        { k: 'e3', ty: 'a', l: '3. การดำเนินการทบทวนและการวางแผนปรับปรุงประสิทธิผลของรายวิชา', rows: 8 }
      ]
    },

    'มคอ.4': {
      s1: [
        { k: 'program', ty: 'sel', l: '3. ประเภทของรายวิชา — หลักสูตร', src: 'program' },
        { k: 'cat', ty: 'sel', l: 'ประเภทของรายวิชา', src: 'cat' },
        { k: 'h41', ty: 'h', l: '4.1 อาจารย์ผู้รับผิดชอบวิชา' },
        { k: 'coord', ty: 'tb', cols: T_PERSON, fill: 'coord' },
        { k: 'h42', ty: 'h', l: '4.2 อาจารย์ผู้สอนภาคปฏิบัติ' },
        { k: 'teach', ty: 'tb', cols: T_PERSON },
        { k: 'stug', ty: 'g', l: '5. นักศึกษา — ชั้นปี / รุ่น / ห้อง / จำนวน', g: G_STUDENT,
          note: 'กรอกแยกช่อง · ตรวจกับทะเบียนรายวิชาที่เปิดสอนในปีการศึกษาของเอกสารฉบับนี้' },
        { k: 'stu', ty: 'a', l: 'ระยะเวลาฝึกปฏิบัติ และการแบ่งกลุ่ม', rows: 8 },
        { k: 'h8', ty: 'h', l: 'แหล่งฝึกปฏิบัติ' },
        { k: 'rooms', ty: 'tb', cols: ['แหล่งฝึก / สถานที่', 'ใช้กับกลุ่ม'], fill: 'rooms',
          note: 'ฝึกหลายแห่งให้กดเพิ่มแถว' },
        { k: 'pre', ty: 't', l: '6. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisites)' },
        { k: 'co', ty: 't', l: '7. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisites)' },
        { k: 'date', ty: 't', l: '8. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาฝึกประสบการณ์ภาคสนามครั้งล่าสุด' }
      ],
      s2: [
        { k: 'h1', ty: 'h', l: '1. ผลลัพธ์การเรียนรู้ระดับหลักสูตร (PLOs) ระดับรายวิชา (CLOs) และระดับบทเรียน (LLOs)' },
        { k: 'plo', ty: 'tb', cols: T_PLO },
        { k: 'h2', ty: 'h', l: '2. วัตถุประสงค์ในการพัฒนา/ปรับปรุงประสบการณ์ภาคสนาม' },
        { k: 'imp', ty: 'tb', cols: T_IMPROVE },
        { k: 'h3', ty: 'h', l: 'การออกแบบรายวิชา' }
      ].concat(DESIGN3).concat([
        { k: 'h4', ty: 'h', l: '3. วิธีการจัดประสบการณ์การฝึกภาคปฏิบัติ เพื่อพัฒนา CLOs และการวัดผลลัพธ์การเรียนรู้' },
        { k: 'way', ty: 'tb', cols: T_CLOWAY },
        { k: 'desc_th', ty: 'a', l: '4. คำอธิบายรายวิชา (ภาษาไทย)', rows: 6 },
        { k: 'desc_en', ty: 'a', l: 'คำอธิบายรายวิชา (ภาษาอังกฤษ)', rows: 6 },
        { k: 'hours', ty: 't', l: '5. จำนวนชั่วโมงที่ใช้ในการฝึกปฏิบัติ' },
        { k: 'book', ty: 'a', l: '6.1 ตำราหลัก (Required Texts)', rows: 6 },
        { k: 'sugg', ty: 'a', l: '6.2 เอกสารแนะนำ (Suggested Materials)', rows: 6 },
        { k: 'other', ty: 'a', l: '6.3 ทรัพยากรอื่น ๆ (ถ้ามี)', rows: 5 }
      ]),
      s3: [
        { k: 'plan', ty: 'plan' },
        { k: 'rotate', ty: 'a', l: '2. ตารางหมุนเวียนการฝึกประสบการณ์ภาคสนาม (ภาคผนวก)', rows: 8 },
        { k: 'h3', ty: 'h', l: '3. กิจกรรมของนักศึกษา / รายงานหรืองานที่นักศึกษาได้รับมอบหมาย' },
        { k: 'act', ty: 'tb', cols: ['ผลลัพธ์การเรียนรู้ในระดับรายวิชา (CLOs)', 'สัปดาห์ที่', 'กิจกรรมที่มอบหมายให้นักศึกษา', 'จำนวนประสบการณ์/ครั้ง', 'กำหนดวันจัดกิจกรรม/กำหนดวันส่งงาน'] },
        { k: 'h4', ty: 'h', l: '4. การติดตามผลลัพธ์การเรียนรู้การฝึกปฏิบัติ/ประสบการณ์ภาคสนามของนักศึกษา' },
        { k: 'track', ty: 'tb', cols: ['กิจกรรมการติดตาม', 'ระยะเวลาการติดตาม', 'ผู้รับผิดชอบ'] },
        { k: 'h5', ty: 'h', l: '5. หน้าที่รับผิดชอบของอาจารย์พิเศษผู้สอนภาคปฏิบัติ / อาจารย์พี่เลี้ยงในแหล่งฝึก' },
        { k: 'duty1', ty: 'tb', cols: T_DUTY },
        { k: 'h6', ty: 'h', l: '6. หน้าที่รับผิดชอบของอาจารย์ผู้สอนภาคปฏิบัติ / ประสบการณ์ภาคสนาม' },
        { k: 'duty2', ty: 'tb', cols: T_DUTY }
      ],
      s4: [
        { k: 'h1', ty: 'h', l: '1. กำหนดสถานที่ฝึกภาคปฏิบัติ/ประสบการณ์ภาคสนาม ซึ่งผ่านการรับรองการประเมินคุณภาพ' },
        { k: 'site', ty: 'tb', cols: ['แหล่งฝึก', 'ระดับของสถานบริการ', 'ประเภทการรับรองการประเมินคุณภาพสถานบริการ', 'วันที่ได้รับการรับรอง'] },
        { k: 'h2', ty: 'h', l: '2. การเตรียมนักศึกษา' },
        { k: 'prep_s', ty: 'tb', cols: T_PREP },
        { k: 'h3', ty: 'h', l: '3. การเตรียมอาจารย์ผู้สอนภาคปฏิบัติ / อาจารย์พี่เลี้ยง' },
        { k: 'prep_t', ty: 'tb', cols: T_PREP },
        { k: 'risk1', ty: 'a', l: '4 (1) ความเสี่ยงที่อาจจะเกิดขึ้นในการฝึกภาคปฏิบัติ/ประสบการณ์ภาคสนาม', rows: 5 },
        { k: 'risk2', ty: 'a', l: '4 (2) แนวทางการจัดการความเสี่ยง', rows: 8 },
        { k: 'guide', ty: 'a', l: '5. การเตรียมการในการแนะแนวและช่วยเหลือนักศึกษา', rows: 5 },
        { k: 'support', ty: 'a', l: '6. สิ่งสนับสนุนการเรียนรู้ที่ต้องการให้แหล่งฝึกภาคปฏิบัติ/ภาคสนามจัดให้กับนักศึกษา', rows: 5 }
      ],
      s5: [
        { k: 'form', ty: 'a', l: '1.1 ก. การประเมินเพื่อพัฒนาการเรียนรู้ (Formative Assessment) และการให้ข้อมูลป้อนกลับ', rows: 5 },
        { k: 'summ', ty: 'a', l: '1.1 ข. การประเมินเพื่อตัดสินผลการเรียนรู้ (Summative Assessment)', rows: 6 },
        { k: 'W', ty: 'W', l: '(1) เครื่องมือและน้ำหนักในการวัดและประเมินผล' },
        { k: 'h3', ty: 'h', l: '(2) ตารางวิเคราะห์หลักสูตร (Test Blueprint) : การสอบทักษะทางคลินิก (OSCE)' },
        { k: 'bp_o', ty: 'tb', cols: T_OSCE },
        { k: 'grade', ty: 'a', l: '(3) การให้เกรด และการตัดสินผล', rows: 8 },
        { k: 'retake', ty: 'a', l: '(4) การสอบแก้ตัว', rows: 4 },
        { k: 'appeal', ty: 'a', l: '2. การอุทธรณ์ของนักศึกษา', rows: 4 }
      ],
      s6: [
        { k: 'h1', ty: 'h', l: '1.1 กระบวนการประเมินจากนักศึกษา' },
        { k: 'ev1', ty: 'tb', cols: T_EVALBY },
        { k: 'h2', ty: 'h', l: '1.2 จากอาจารย์ผู้รับผิดชอบวิชา / อาจารย์ผู้สอนภาคปฏิบัติ / ผู้ที่เกี่ยวข้อง' },
        { k: 'ev2', ty: 'tb', cols: T_EVALBY },
        { k: 'h3', ty: 'h', l: '1.3 จากผู้รับบริการ / แหล่งฝึก / ผู้มีส่วนได้ส่วนเสีย' },
        { k: 'ev3', ty: 'tb', cols: T_EVALBY },
        { k: 'rev', ty: 'a', l: '2. กระบวนการทบทวนผลการประเมิน และการวางแผนปรับปรุง', rows: 8 },
        { k: 'verify', ty: 'a', l: '3. การทวนสอบผลลัพธ์การเรียนรู้ระดับรายวิชา', rows: 8 }
      ]
    },

    'มคอ.5': {
      s1: [
        { k: 'h1', ty: 'h', l: '3.1 อาจารย์ผู้ประสานงานรายวิชา' },
        { k: 'coord', ty: 'tb', cols: T_PERSON },
        { k: 'h2', ty: 'h', l: '3.2 อาจารย์ผู้สอน' },
        { k: 'teach', ty: 'tb', cols: T_PERSON },
        { k: 'h3', ty: 'h', l: '4. ความสอดคล้องของ PLO CLO และ LLO' },
        { k: 'plo', ty: 'tb', cols: T_PLO }
      ],
      s2: [
        { k: 'join', ty: 'a', l: '5.1 วิธีการให้นักศึกษามีส่วนร่วมในการเรียนการสอน (ระบุวิธีและผลลัพธ์)', rows: 6 },
        { k: 'h2', ty: 'h', l: '5.2 การบรรลุผลลัพธ์การเรียนรู้' },
        { k: 'reach', ty: 'tb', cols: ['ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)', 'กลยุทธ์การสอน', 'ผลลัพธ์ (บรรลุ / ไม่บรรลุ)', 'ระบุสาเหตุที่ไม่บรรลุและแนวทางการแก้ไข'] }
      ],
      s3: [
        { k: 'cov', ty: 'r', l: '6. สาระการสอน', o: ['สอนครอบคลุมทุกหัวข้อตามแผนการสอน', 'สอนไม่ครอบคลุมทุกหัวข้อตามแผนการสอน'], w: 1 },
        { k: 'cov_t', ty: 'tb', cols: ['หัวข้อการสอนที่ไม่ครอบคลุมตามแผน', 'เหตุผลที่สอนไม่ครอบคลุมตามแผน', 'การแก้ไข (ในระหว่าง/สิ้นสุดการเรียนการสอน)'], note: 'กรอกเฉพาะเมื่อสอนไม่ครอบคลุม' },
        { k: 'h2', ty: 'h', l: '7. การวัดและประเมินผล' },
        { k: 'meas', ty: 'tb', cols: ['ผลลัพธ์การเรียนรู้ระดับรายวิชา (CLOs)', 'วิธีการวัดและประเมินผล', 'ประสิทธิผล (มี / ต้องปรับปรุง)', 'แนวทางพัฒนา'] },
        { k: 'h3', ty: 'h', l: '7.1 ระดับคะแนน (เกรด)' },
        { k: 'grade', ty: 'tb', cols: ['ระดับคะแนน', 'จำนวน (คน)', 'คิดเป็นร้อยละ'], fixed: GRADES_GE },
        { k: 'appeal', ty: 'r', l: '7.2 การอุทธรณ์ / ร้องเรียน', o: ['ไม่มี', 'มี'], w: 1, d: 'ระบุจำนวนและประเด็น · การบริหารจัดการ' }
      ],
      s4: [
        { k: 'h1', ty: 'h', l: '8. การทวนสอบผลการเรียนรู้ในรายวิชา' },
        { k: 'verify', ty: 'tb', cols: T_VERIFY },
        { k: 'p1', ty: 'r', l: '9.1 ประเด็นปัญหา ด้านห้องเรียน / ทรัพยากรและสิ่งสนับสนุนการเรียนรู้', o: ['ไม่มี', 'มี'], w: 1, d: 'ระบุปัญหา และแนวทางการพัฒนา' },
        { k: 'p2', ty: 'r', l: '9.2 ประเด็นปัญหา ด้านอื่น ๆ', o: ['ไม่มี', 'มี'], w: 1, d: 'ระบุปัญหา และแนวทางการพัฒนา' }
      ],
      s5: [
        { k: 'h1', ty: 'h', l: '10.1 ผลการประเมินรายวิชาโดยผู้เรียน' },
        { k: 'by_s', ty: 'tb', cols: T_RESULT },
        { k: 'h2', ty: 'h', l: '10.2 ผลการประเมินรายวิชาโดยผู้สอน' },
        { k: 'by_t', ty: 'tb', cols: T_RESULT },
        { k: 'risk', ty: 'r', l: '11. รายงานผลการบริหารความเสี่ยงที่เกิดขึ้นในการจัดการเรียนการสอนและการวัดประเมินผล', o: ['ไม่มี', 'มี'], w: 1 },
        { k: 'risk_t', ty: 'tb', cols: ['ความเสี่ยงที่เกิดขึ้น', 'ผลการจัดการความเสี่ยง'], note: 'กรอกเฉพาะเมื่อเลือก "มี"' }
      ],
      s6: [
        { k: 'h1', ty: 'h', l: '12.1 การดำเนินการเพื่อปรับปรุงการจัดการเรียนการสอน ตามที่ระบุไว้ใน มคอ.3 หมวดที่ 2 ข้อ 2' },
        { k: 'done', ty: 'tb', cols: ['แผนการปรับปรุงที่กำหนดไว้ใน มคอ.3', 'ผลการดำเนินการและวิธีการ', 'เหตุผลที่ไม่ได้ปรับปรุง'] },
        { k: 'h2', ty: 'h', l: '12.2 ข้อเสนอแนะแผนการปรับปรุงสำหรับภาคเรียน/ปีการศึกษาต่อไป' },
        { k: 'next', ty: 'tb', cols: T_NEXT }
      ]
    },

    'มคอ.6': {
      s1: [
        { k: 'h1', ty: 'h', l: '4.1 รายชื่ออาจารย์ผู้รับผิดชอบรายวิชา' },
        { k: 'coord', ty: 'tb', cols: T_PERSON },
        { k: 'h2', ty: 'h', l: '4.2 อาจารย์ผู้สอนภาคปฏิบัติ' },
        { k: 'teach', ty: 'tb', cols: ['ชื่อ-สกุล', 'วุฒิการศึกษา', 'Email', 'เบอร์โทรศัพท์', 'แหล่งฝึก'] },
        { k: 'stug', ty: 'g', l: '5. นักศึกษา — ชั้นปี / รุ่น / ห้อง / จำนวน', g: G_STUDENT,
          note: 'กรอกแยกช่อง · ดึงจาก มคอ.4 ฉบับคู่กันให้เมื่อกดคัดลอก' },
        { k: 'stu', ty: 'a', l: 'ระยะเวลาฝึกปฏิบัติ และการแบ่งกลุ่ม', rows: 8 },
        { k: 'pre', ty: 't', l: '6. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisites)' },
        { k: 'co', ty: 't', l: '7. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisites)' },
        { k: 'date', ty: 't', l: '8. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาครั้งล่าสุด' },
        { k: 'h3', ty: 'h', l: '9. ความสอดคล้องของ PLO CLO และ LLO' },
        { k: 'plo', ty: 'tb', cols: T_PLO },
        { k: 'join', ty: 'a', l: '10.1 วิธีการให้นักศึกษามีส่วนร่วมในการเรียนการสอน (ระบุวิธีและผลลัพธ์)', rows: 5 },
        { k: 'h4', ty: 'h', l: '10.2 การบรรลุผลลัพธ์การเรียนรู้' },
        { k: 'reach', ty: 'tb', cols: ['ผลลัพธ์การเรียนรู้ในระดับรายวิชา (CLOs)', 'กลยุทธ์การสอน (วิธีการ+เทคนิคการสอน)', 'วิธีการประเมิน', 'ผลลัพธ์ (บรรลุ / ไม่บรรลุ)', 'ระบุสาเหตุที่ไม่บรรลุและแนวทางการแก้ไข'] },
        { k: 'cov', ty: 'r', l: '11. สาระการสอนและทักษะการปฏิบัติที่กำหนดไว้ในรายวิชา', o: ['สอนครอบคลุมทุกหัวข้อตามแผนการสอน', 'สอนไม่ครอบคลุมทุกหัวข้อตามแผนการสอน'], w: 1 },
        { k: 'cov_t', ty: 'tb', cols: ['สาระการสอนและทักษะที่ไม่บรรลุตามแผน', 'เหตุผลที่สอนไม่ครอบคลุมตามแผน', 'การแก้ไข'], note: 'กรอกเฉพาะเมื่อสอนไม่ครอบคลุม' }
      ],
      s2: [
        { k: 'prep_s', ty: 'r', l: '1. การเตรียมนักศึกษา', o: ['ตรงตามแผนการฝึกปฏิบัติที่ระบุใน มคอ.4', 'ต่างจากแผนการฝึกปฏิบัติ'], w: 1 },
        { k: 'prep_s_t', ty: 'tb', cols: ['แผนการเตรียมนักศึกษา', 'การเตรียมที่ต่างจากแผน', 'เหตุผลที่ดำเนินการต่างจากแผน', 'ข้อเสนอแนะ/ข้อคิดเห็นเพื่อการวางแผนในอนาคต'] },
        { k: 'prep_t', ty: 'r', l: '2. การเตรียมอาจารย์ผู้สอนภาคปฏิบัติ / อาจารย์พิเศษ (Preceptor) / อาจารย์พี่เลี้ยงในแหล่งฝึก', o: ['ตรงตามแผนการเตรียมอาจารย์ที่ระบุไว้', 'ต่างจากแผนการเตรียมอาจารย์'], w: 1 },
        { k: 'prep_t_t', ty: 'tb', cols: T_DIFF },
        { k: 'chg', ty: 'r', l: '3. การเปลี่ยนแปลงกิจกรรมการฝึกภาคปฏิบัติ', o: ['ไม่เปลี่ยนแปลง', 'เปลี่ยนแปลง'], w: 1 },
        { k: 'chg_t', ty: 'tb', cols: ['เรื่องที่เปลี่ยนแปลง (กิจกรรม/งานที่มอบหมาย · อาจารย์ผู้สอน · สิ่งอำนวยความสะดวก · อื่น ๆ)', 'การปฏิบัติที่ต่างจากแผน', 'เหตุผลที่ต่างจากแผน'] }
      ],
      s3: [
        { k: 'n1', ty: 't', l: '1. จำนวนนักศึกษาที่ลงทะเบียนเรียน/ส่งไปฝึกภาคปฏิบัติ/ประสบการณ์ภาคสนาม (คน)' },
        { k: 'n2', ty: 't', l: 'จำนวนนักศึกษาที่คงอยู่เมื่อสิ้นสุดการฝึกภาคปฏิบัติ/ประสบการณ์ภาคสนาม (คน)' },
        { k: 'n3', ty: 't', l: 'จำนวนนักศึกษาที่ถอน (W) (คน)' },
        { k: 'h2', ty: 'h', l: '2. การกระจายของระดับคะแนน (เกรด)' },
        { k: 'grade', ty: 'tb', cols: ['ระดับคะแนน', 'จำนวน (คน)', 'คิดเป็นร้อยละ'], fixed: GRADES_PRO }
      ],
      s4: [
        { k: 'adm', ty: 'r', l: '1. ปัญหาด้านบริหารของสถาบันการศึกษาและ/หรือสถานที่ฝึก', o: ['ไม่มี/ไม่พบ', 'มี'], w: 1 },
        { k: 'adm_t', ty: 'tb', cols: ['ปัญหาด้านบริหารของสถาบันการศึกษาและ/หรือสถานที่ฝึก', 'ผลกระทบต่อผลการเรียนรู้ของนักศึกษา', 'ข้อเสนอแนะ'] }
      ],
      s5: [
        { k: 'h1', ty: 'h', l: '1. ผลการประเมินรายวิชาภาคปฏิบัติโดยนักศึกษา' },
        { k: 'by_s', ty: 'tb', cols: ['ผลการประเมินการฝึกภาคปฏิบัติ', 'แนวทางการนำผลการประเมินไปปรับปรุง'] },
        { k: 'h2', ty: 'h', l: '2. ผลการประเมินรายวิชาภาคปฏิบัติโดยอาจารย์ผู้สอนภาคปฏิบัติ' },
        { k: 'by_t', ty: 'tb', cols: ['ผลการประเมินการฝึกภาคปฏิบัติ', 'แนวทางการนำผลการประเมินไปปรับปรุง'] },
        { k: 'h3', ty: 'h', l: '3. ผลการประเมินรายวิชาภาคปฏิบัติโดยอาจารย์พี่เลี้ยงในแหล่งฝึก' },
        { k: 'by_p', ty: 'tb', cols: ['ผลการประเมินการฝึกภาคปฏิบัติ', 'แนวทางการนำผลการประเมินไปปรับปรุง'] }
      ],
      s6: [
        { k: 'h1', ty: 'h', l: '1. การดำเนินการเพื่อปรับปรุงรายวิชาภาคปฏิบัติตามที่ระบุไว้ใน หมวดที่ 2 ข้อ 2' },
        { k: 'done', ty: 'tb', cols: ['แผนการปรับปรุงที่กำหนดไว้', 'ผลการดำเนินการและวิธีการ', 'ปัญหาอุปสรรค', 'แนวทางที่จะนำไปปรับปรุงการจัดการเรียนการสอนครั้งต่อไป'] },
        { k: 'h2', ty: 'h', l: '2. ข้อเสนอแผนการปรับปรุงสำหรับภาคเรียน/ปีการศึกษาต่อไป' },
        { k: 'next', ty: 'tb', cols: T_NEXT },
        { k: 'risk', ty: 'r', l: '3. รายงานผลการบริหารความเสี่ยงที่เกิดขึ้นในการจัดการเรียนการสอน', o: ['ไม่มี', 'มี'], w: 1 },
        { k: 'risk_t', ty: 'tb', cols: ['ความเสี่ยงที่เกิดขึ้น', 'ผลการจัดการความเสี่ยง'], note: 'กรอกเฉพาะเมื่อเลือก "มี"' }
      ]
    }
  };

  /* ---- รายการตัวเลือกที่ดึงจากข้อมูลหลักสูตร ---- */
  /* ชื่อหลักสูตรทั้งหมดที่มีในระบบ */
  function programOptions() {
    return get('curriculum').map(function (c) { return s(c.title_th); }).filter(Boolean);
  }
  /* กลุ่มรายวิชาตามโครงสร้างหลักสูตร — 7 กลุ่ม เช่น "วิชาเฉพาะ : วิชาชีพ (ภาคทฤษฎี)" */
  function catOptions(curYear) {
    var seen = {}, out = [];
    get('curriculum_course').forEach(function (c) {
      if (s(curYear) && s(c.curriculum_year) !== s(curYear)) return;
      var g = s(c.course_group);
      if (g && !seen[g]) { seen[g] = 1; out.push(g); }
    });
    return out.sort();
  }
  /* ค่าที่ระบบเดาให้ล่วงหน้า จับคู่ด้วยรหัสวิชาในโครงสร้างหลักสูตร */
  function suggestProgram(doc) {
    var c = get('curriculum').filter(function (x) { return s(x.curriculum_year) === s(doc.curriculum_year); })[0];
    return c ? s(c.title_th) : (programOptions()[0] || '');
  }
  function suggestCat(doc) {
    var row = get('curriculum_course').filter(function (x) {
      return s(x.course_code) === s(doc.subject_code) &&
             (!s(doc.curriculum_year) || s(x.curriculum_year) === s(doc.curriculum_year));
    })[0];
    return row ? s(row.course_group) : '';
  }

  function fieldsOf(docType, sec) { return (FIELDS[s(docType)] || {})[s(sec)] || null; }

  /* ค่าในหมวดหนึ่ง — รองรับของเดิมที่เก็บเป็นข้อความก้อนเดียว */
  function secVal(doc, sec) {
    var all = readJSON(doc.sections, {}) || {};
    var v = all[sec];
    if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    return {};
  }
  function secLegacy(doc, sec) {
    var v = (readJSON(doc.sections, {}) || {})[sec];
    return (typeof v === 'string') ? v : '';
  }
  /* หมวดนี้ถือว่ากรอกแล้วหรือยัง — มีค่าที่ไม่ว่างอย่างน้อยหนึ่งช่อง */
  function secFilled(doc, sec) {
    if (s(secLegacy(doc, sec))) return true;
    var v = secVal(doc, sec), k;
    for (k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (hasValue(v[k])) return true;
    }
    return false;
  }

  /* ค่านี้นับว่า "กรอกแล้ว" ไหม
     ช่องติ๊กและตัวเลือกเก็บเป็นออบเจกต์ { on:'', d:'' }
     เดิมใช้ s(x) ซึ่งแปลงออบเจกต์เป็น "[object Object]" ที่ไม่ว่าง
     หมวดที่มีช่องติ๊กจึงขึ้นเครื่องหมายถูกทันทีที่กดบันทึกครั้งแรก ทั้งที่ยังไม่ได้กรอกอะไร */
  function hasValue(x) {
    if (x === null || x === undefined) return false;
    if (Array.isArray(x)) {
      return x.some(function (r) {
        return Array.isArray(r) ? r.some(function (c) { return s(c); }) : hasValue(r);
      });
    }
    if (typeof x === 'object') {
      return Object.keys(x).some(function (k) { return hasValue(x[k]); });
    }
    return !!s(x);
  }

  /* ================================================================
     ขากลับ — ดึงข้อมูลที่ระบบมีอยู่แล้วมาเติมให้ใน มคอ.5 / มคอ.6
     หลักที่ยึดไว้
       · เติมเฉพาะช่องที่ "คำนวณได้" เช่น จำนวนคน ร้อยละ บรรลุ/ไม่บรรลุ
         ช่องที่เป็นความเห็นของอาจารย์ ระบบไม่แตะ เพราะเดาแทนไม่ได้
       · ไม่ลบของเดิม ถ้าช่องมีข้อความอยู่แล้วจะข้ามไป
       · บอกทุกครั้งว่าเติมอะไรไปบ้าง และดึงมาจากไหน
     ================================================================ */

  var AUTO_SRC = {
    grade:  'ผลการเรียน',
    headc:  'ผลการเรียน (นับหัวนักศึกษา และนับเกรด W)',
    reach:  'คะแนน CLO ในระบบประเมินผลหลักสูตร (PLOs)',
    meas:   'คะแนน CLO ในระบบ PLOs และตารางน้ำหนักใน มคอ.3/4',
    by_s:   'ระบบประเมินผลรายวิชา (ค่าเฉลี่ยรายด้าน)',
    done:   'แผนการปรับปรุงที่กำหนดไว้ใน มคอ.3/4 ของวิชาเดียวกัน',
    spec:   'มคอ.3/4 ของวิชาเดียวกัน ปี/ภาคเดียวกัน'
  };

  /* หมวดไหนของเอกสารชนิดไหน มีช่องให้ดึงอัตโนมัติบ้าง */
  var AUTO_MAP = {
    'มคอ.5': { s1: ['spec'], s2: ['reach'], s3: ['meas', 'grade'], s5: ['by_s'], s6: ['done'] },
    'มคอ.6': { s1: ['spec', 'reach'], s2: ['spec'], s3: ['headc', 'grade'], s5: ['by_s'], s6: ['done'] }
  };
  function autoKeys(docType, sec) { return (AUTO_MAP[s(docType)] || {})[s(sec)] || []; }

  function gradeRowsOf(code, year, sem) {
    return get('grade').filter(function (g) {
      return s(g.subject_code) === s(code) && s(g.academic_year) === s(year) && s(g.semester) === s(sem);
    });
  }

  /* ---- ก. ตารางการกระจายของระดับคะแนน ---- */
  function calcGrade(doc, fixed) {
    var rows = gradeRowsOf(doc.subject_code, doc.academic_year, doc.semester);
    if (!rows.length) return null;
    var cnt = {}, tot = 0;
    rows.forEach(function (g) {
      var k = s(g.grade).toUpperCase();
      if (!k) return;
      cnt[k] = (cnt[k] || 0) + 1;
      if (k !== 'W') tot++;                     /* ร้อยละคิดจากผู้ที่ได้เกรด ไม่รวมผู้ถอน */
    });
    return (fixed || []).map(function (gname) {
      var c = cnt[gname] || 0;
      /* ทศนิยม 2 ตำแหน่งเหมือนในแบบฟอร์มกระดาษ เช่น 97.30 / 2.70 */
      return [gname, c ? String(c) : '-', (c && tot) ? (Math.round(c / tot * 10000) / 100).toFixed(2) : '-'];
    });
  }

  /* ---- ข. จำนวนลงทะเบียน / คงอยู่ / ถอน ---- */
  function calcHeadcount(doc) {
    var rows = gradeRowsOf(doc.subject_code, doc.academic_year, doc.semester);
    if (!rows.length) return null;
    var w = rows.filter(function (g) { return s(g.grade).toUpperCase() === 'W'; }).length;
    return { n1: String(rows.length), n2: String(rows.length - w), n3: w ? String(w) : '-' };
  }

  /* ---- CLO ของวิชานี้ พร้อมอัตราผ่าน ----
     หนึ่ง CLO อาจมีหลายแถว (ภาคทฤษฎี/ภาคปฏิบัติ) นับว่าผ่านเมื่อ
     คะแนนรวมทุกแถว ≥ เกณฑ์ผ่านรวมทุกแถว และนับเฉพาะคนที่มีคะแนนครบทุกแถว
     ตรงกับวิธีที่หน้าประเมินผลหลักสูตรใช้ จะได้ไม่ได้ตัวเลขคนละชุด */
  async function cloPassRates(doc) {
    var rows = get('plo_clo').filter(function (c) {
      return s(c.subject_code) === s(doc.subject_code) &&
             s(c.academic_year) === s(doc.academic_year) &&
             s(c.semester) === s(doc.semester);
    });
    if (!rows.length) return null;

    var byCode = {};
    rows.forEach(function (c) {
      var k = s(c.clo_code) || '-';
      (byCode[k] = byCode[k] || []).push(c);
    });

    var ids = rows.map(cloRowId).filter(Boolean);
    if (!ids.length) return null;
    var res;
    try { res = await GSheetDB.client().rpc('ems_plo_scores', { clo_ids: ids }); }
    catch (e) { return { error: (e && e.message) || String(e) }; }
    if (res && res.error) return { error: res.error.message || 'อ่านคะแนนไม่สำเร็จ' };

    var sc = {};
    (res.data || []).forEach(function (x) {
      (sc[x.clo_id] = sc[x.clo_id] || {})[s(x.student_id)] = x.score;
    });

    var out = [];
    Object.keys(byCode).sort().forEach(function (code) {
      var parts = byCode[code];
      var stu = {};
      parts.forEach(function (c) {
        Object.keys(sc[cloRowId(c)] || {}).forEach(function (sid) { stu[sid] = (stu[sid] || 0) + 1; });
      });
      var tot = 0, pass = 0;
      Object.keys(stu).forEach(function (sid) {
        if (stu[sid] < parts.length) return;                /* คะแนนยังไม่ครบทุกส่วน */
        var got = 0, need = 0, ok = true;
        parts.forEach(function (c) {
          var v = (sc[cloRowId(c)] || {})[sid];
          if (v === null || v === undefined || s(v) === '') { ok = false; return; }
          got += num(v);
          need += num(c.pass_score);
        });
        if (!ok) return;
        tot++;
        if (got >= need) pass++;
      });
      out.push({
        code: code,
        stmt: s(parts[0].statement_th),
        plo: s(parts[0].plo_code),
        n: tot,
        pass: pass,
        pct: tot ? Math.round(pass / tot * 1000) / 10 : null,
        tools: parts.map(function (c) { return s(c.note); }).filter(Boolean).join(' · ')
      });
    });
    return out;
  }
  /* รหัสแถวจริงของ CLO — หน้าเว็บเก็บเป็น "plo_clo_20" บ้าง เป็นตัวเลขบ้าง */
  function cloRowId(c) {
    var ri = Number(c && c.__rowIndex);
    if (ri) return ri;
    var m = String((c && c.__backendId) || '').match(/(\d+)$/);
    return m ? Number(m[1]) : null;
  }

  /* เกณฑ์ที่ถือว่า "บรรลุ" ระดับรายวิชา — อ่านจาก plo_setting ของหลักสูตร
     ไม่ตั้งเลขตายตัวไว้ในโค้ด เพราะแต่ละหลักสูตรตั้งไม่เท่ากัน */
  function reachThreshold(doc) {
    var st = get('plo_setting').filter(function (p) {
      return !s(doc.curriculum_year) || s(p.curriculum_year) === s(doc.curriculum_year);
    });
    var vals = st.map(function (p) { return num(p.pass_percent); }).filter(function (v) { return v > 0; });
    if (!vals.length) return 60;
    return Math.round(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length);
  }

  /* ---- จ. ผลการประเมินรายวิชาโดยผู้เรียน ---- */
  var DIM_LABEL = {
    course: 'ด้านการจัดการเรียนการสอน', teacher: 'ด้านอาจารย์ผู้สอน',
    site: 'ด้านแหล่งฝึก', engage: 'ด้านการมีส่วนร่วมของผู้เรียน',
    support: 'ด้านสิ่งสนับสนุนการเรียนรู้', manage: 'ด้านการบริหารจัดการ'
  };
  async function calcEval(doc) {
    var form = get('eval_form').filter(function (f) {
      return s(f.subject_code) === s(doc.subject_code) &&
             s(f.academic_year) === s(doc.academic_year) &&
             s(f.semester) === s(doc.semester);
    })[0];
    if (!form) return { error: 'ยังไม่มีแบบประเมินรายวิชานี้ในปี/ภาคนี้' };
    var d;
    try { d = await GSheetDB.client().rpc('ems_eval_summary', { p_form: s(form.form_code) }); }
    catch (e) { return { error: (e && e.message) || String(e) }; }
    var v = d && d.data;
    if (!v || v.error) return { error: 'อ่านผลประเมินไม่ได้ (' + ((v && v.error) || 'ไม่ทราบสาเหตุ') + ')' };
    if (!v.visible) {
      return { error: 'ผลประเมินยังไม่เปิดให้ดู — ผู้ตอบ ' + (v.n || 0) + ' คน ต้องมีอย่างน้อย ' + (v.min || 0) + ' คน' };
    }
    var dims = (v.dimensions || []).filter(function (x) { return x.mean !== null && x.mean !== undefined; });
    if (!dims.length) return { error: 'ยังไม่มีคะแนนรายด้าน' };
    var rows = dims.map(function (x) {
      return [
        (DIM_LABEL[x.dimension] || s(x.dimension)) +
          ' ค่าเฉลี่ย ' + Number(x.mean).toFixed(2) + ' (SD = ' + Number(x.sd || 0).toFixed(2) + ')',
        ''
      ];
    });
    var ov = v.overall_item || {};
    if (ov.mean !== undefined && ov.mean !== null) {
      rows.push(['ภาพรวมทุกด้าน ค่าเฉลี่ย ' + Number(ov.mean).toFixed(2) +
        ' (SD = ' + Number(ov.sd || 0).toFixed(2) + ') จากผู้ตอบ ' + (v.n || 0) + ' คน', '']);
    }
    return { rows: rows };
  }

  /* ---- ฉ. แผนการปรับปรุงที่กำหนดไว้ใน มคอ.3/4 ---- */
  var PAIR_OF = { 'มคอ.5': 'มคอ.3', 'มคอ.6': 'มคอ.4' };
  function calcPrevPlan(doc) {
    var src = docOf(doc.subject_code, doc.academic_year, doc.semester, PAIR_OF[s(doc.doc_type)]);
    if (!src) return null;
    var imp = secVal(src, 's2').imp;
    if (!Array.isArray(imp)) return null;
    var rows = imp.filter(function (r) { return s((r || [])[0]); })
      .map(function (r) { return [s(r[0]), '', '']; });
    return rows.length ? rows : null;
  }

  /* ---- ดึงจาก มคอ.3/4 ของวิชาเดียวกัน ----
     หลายหัวข้อใน มคอ.5/6 เป็นหัวข้อเดียวกับใน มคอ.3/4 เป๊ะ ๆ
     เช่น รายชื่ออาจารย์ ตาราง PLO CLO LLO และกลยุทธ์การสอนรายข้อ CLO
     อาจารย์ไม่ควรต้องพิมพ์ใหม่ทั้งชุดตอนปิดภาค */
  function pairDoc(doc) {
    return docOf(doc.subject_code, doc.academic_year, doc.semester, PAIR_OF[s(doc.doc_type)]);
  }

  /* ช่องที่ลอกมาตรง ๆ ได้ : คีย์ปลายทาง -> [หมวดต้นทาง, คีย์ต้นทาง] */
  var FROM_SPEC = {
    'มคอ.5': {
      s1: { coord: ['s1', 'coord'], teach: ['s1', 'teach'], plo: ['s2', 'plo'] }
    },
    'มคอ.6': {
      s1: { coord: ['s1', 'coord'], teach: ['s1', 'teach'], plo: ['s2', 'plo'],
            stu: ['s1', 'stu'], stug: ['s1', 'stug'], pre: ['s1', 'pre'], co: ['s1', 'co'] },
      s2: { prep_s_t: ['s4', 'prep_s'], prep_t_t: ['s4', 'prep_t'] }
    }
  };

  /* ช่องที่เก็บเป็นวัตถุ ว่างหรือยัง — แยกตามชนิดของช่องนั้น */
  function objFieldEmpty(k, v) {
    if (v == null) return true;
    var rows = legacyRows(k, v);
    if (rows) return !notEmptyRows(rows);
    if (Array.isArray(v)) return !notEmptyRows(v);
    return !Object.keys(v).some(function (x) { return s(v[x]); });
  }

  function notEmptyRows(v) {
    return Array.isArray(v) && v.some(function (r) { return (r || []).some(function (c) { return s(c); }); });
  }

  /* รหัส CLO ที่เทียบกันได้ — ตัดคำว่า CLOs/CLO และช่องว่างทิ้ง เหลือแต่ตัวเลข เช่น 1.3.1 */
  function cloKey(v) {
    var m = s(v).match(/(\d+(?:\.\d+)+)/);
    return m ? m[1] : '';
  }

  /* กลยุทธ์การสอนและวิธีวัดรายข้อ CLO จากตาราง "วิธีการจัดประสบการณ์การเรียนรู้" ใน มคอ.3/4 */
  function wayMap(doc) {
    var src = pairDoc(doc);
    if (!src) return null;
    var secOfWay = (s(src.doc_type) === 'มคอ.4') ? 's2' : 's4';
    var way = legacyRows('way', secVal(src, secOfWay).way);
    if (!notEmptyRows(way)) return null;
    /* แถวหัวข้อภาค (ภาคทฤษฎี/ภาคทดลอง) ไม่มีรหัส CLO จึงถูกข้ามไปเองใน cloKey */
    var map = {};
    way.forEach(function (r) {
      var k = cloKey((r || [])[0]);
      if (!k) return;
      map[k] = { teach: s(r[1]), assess: s(r[2]) };
    });
    return Object.keys(map).length ? map : null;
  }

  /* เติมคอลัมน์กลยุทธ์/วิธีวัดลงในตารางที่สร้างจากคะแนน CLO
     เขียนเฉพาะช่องที่ยังว่าง ไม่ทับสิ่งที่อาจารย์แก้ไว้เอง */
  function fillFromWay(rows, map, colTeach, colAssess) {
    if (!map || !rows) return 0;
    var n = 0;
    rows.forEach(function (r) {
      var w = map[cloKey(r[0])];
      if (!w) return;
      if (colTeach !== null && !s(r[colTeach]) && w.teach) { r[colTeach] = w.teach; n++; }
      if (colAssess !== null && !s(r[colAssess]) && w.assess) { r[colAssess] = w.assess; n++; }
    });
    return n;
  }

  /* ลอกช่องตรง ๆ จาก มคอ.3/4 — ไม่ทับช่องที่มีข้อความอยู่แล้ว */
  function copyFromSpec(doc, sec, cur) {
    var plan = (FROM_SPEC[s(doc.doc_type)] || {})[s(sec)];
    if (!plan) return null;
    var src = pairDoc(doc);
    if (!src) return { missing: true };
    var out = {}, names = [];
    var defs = fieldsOf(doc.doc_type, sec) || [];
    Object.keys(plan).forEach(function (k) {
      var from = plan[k];
      var v = secVal(src, from[0])[from[1]];
      var already = (cur || {})[k];
      if (Array.isArray(v)) {
        if (!notEmptyRows(v) || notEmptyRows(already)) return;
        out[k] = JSON.parse(JSON.stringify(v));
      } else if (v && typeof v === 'object') {
        /* ตารางซ้อน (PLO/CLO/LLO) และตารางแยกภาค เก็บเป็นวัตถุ
           ถ้าเทียบด้วย s() จะได้ "[object Object]" แล้วลอกทับของที่กรอกไว้ */
        var srcEmpty = objFieldEmpty(k, v), dstEmpty = objFieldEmpty(k, already);
        if (srcEmpty || !dstEmpty) return;
        out[k] = JSON.parse(JSON.stringify(v));
      } else {
        if (!s(v) || s(already)) return;
        out[k] = s(v);
      }
      var def = defs.filter(function (x) { return x.k === k; })[0];
      names.push(def && def.l ? s(def.l).replace(/^\d+(\.\d+)*\s*/, '') : k);
    });
    return { vals: out, names: names };
  }

  /* ---- รวมร่าง : คำนวณค่าที่จะเติมของหมวดหนึ่ง ---- */
  async function autoValues(doc, sec, cur) {
    var keys = autoKeys(doc.doc_type, sec);
    var defs = fieldsOf(doc.doc_type, sec) || [];
    var out = {}, msg = [], warn = [];
    var rates = null;

    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var def = defs.filter(function (x) { return x.k === k; })[0];

      if (k === 'grade') {
        var g = calcGrade(doc, def && def.fixed);
        if (!g) { warn.push('ยังไม่มีผลการเรียนของวิชานี้ในปี/ภาคนี้'); continue; }
        out.grade = g; msg.push('ตารางการกระจายของระดับคะแนน'); continue;
      }
      if (k === 'headc') {
        var h = calcHeadcount(doc);
        if (!h) { warn.push('ยังไม่มีผลการเรียนของวิชานี้ในปี/ภาคนี้'); continue; }
        if (!s((cur || {}).n1)) out.n1 = h.n1;
        if (!s((cur || {}).n2)) out.n2 = h.n2;
        if (!s((cur || {}).n3)) out.n3 = h.n3;
        msg.push('จำนวนลงทะเบียน คงอยู่ และถอน (W)'); continue;
      }
      if (k === 'spec') {
        var cp = copyFromSpec(doc, sec, cur);
        if (!cp || cp.missing) {
          warn.push('ยังไม่พบ ' + PAIR_OF[s(doc.doc_type)] + ' ของวิชานี้ในปี/ภาคเดียวกัน');
          continue;
        }
        var kk = Object.keys(cp.vals);
        if (!kk.length) { warn.push('หัวข้อที่ลอกจาก ' + PAIR_OF[s(doc.doc_type)] + ' ได้ กรอกไว้แล้วทั้งหมด'); continue; }
        kk.forEach(function (x) { out[x] = cp.vals[x]; });
        msg.push('ลอกจาก ' + PAIR_OF[s(doc.doc_type)] + ' : ' + cp.names.join(' · '));
        continue;
      }
      if (k === 'reach' || k === 'meas') {
        if (rates === null) rates = await cloPassRates(doc);
        if (!rates) { warn.push('ยังไม่ได้กำหนด CLO ของวิชานี้ในระบบ PLOs'); continue; }
        if (rates.error) { warn.push('อ่านคะแนน CLO ไม่สำเร็จ : ' + rates.error); continue; }
        var lim = reachThreshold(doc);
        var done = rates.filter(function (r) { return r.n > 0; });
        if (!done.length) { warn.push('CLO ยังไม่มีคะแนนนักศึกษา จึงยังสรุปผลไม่ได้'); continue; }

        if (k === 'reach') {
          var nCol = ((def && def.cols) || []).length;
          var resIdx = (s(doc.doc_type) === 'มคอ.6') ? 3 : 2;    /* มคอ.6 มีคอลัมน์วิธีการประเมินแทรก */
          out.reach = rates.map(function (r) {
            var row = new Array(nCol).join('.').split('.');       /* อาเรย์ว่างยาวเท่าจำนวนคอลัมน์ */
            row[0] = r.code + (r.stmt ? ' ' + r.stmt : '');
            row[resIdx] = (r.n === 0) ? 'ยังไม่มีคะแนน'
              : (r.pct >= lim ? 'บรรลุ' : 'ไม่บรรลุ') + ' (ผ่าน ' + r.pass + ' จาก ' + r.n + ' คน = ' + r.pct.toFixed(1) + '%)';
            return row;
          });
          var wm = wayMap(doc);
          var nWay = (s(doc.doc_type) === 'มคอ.6')
            ? fillFromWay(out.reach, wm, 1, 2)      /* มคอ.6 : กลยุทธ์การสอน + วิธีการประเมิน */
            : fillFromWay(out.reach, wm, 1, null);  /* มคอ.5 : กลยุทธ์การสอน */
          msg.push('ผลบรรลุ/ไม่บรรลุรายข้อ CLO (เกณฑ์ ' + lim + '%)' +
            (nWay ? ' · กลยุทธ์การสอนจาก ' + PAIR_OF[s(doc.doc_type)] : ''));
        } else {
          var wmM = wayMap(doc);
          out.meas = rates.map(function (r) {
            var low = (r.n > 0 && r.pct < lim);
            var fromSpec = wmM && wmM[cloKey(r.code)] && wmM[cloKey(r.code)].assess;
            return [
              r.code + (r.stmt ? ' ' + r.stmt : ''),
              fromSpec || r.tools,
              low ? '⚑ ต้องปรับปรุง (ผ่าน ' + r.pct.toFixed(1) + '% ต่ำกว่าเกณฑ์ ' + lim + '%)'
                  : (r.n > 0 ? 'มี (ผ่าน ' + r.pct.toFixed(1) + '%)' : 'ยังไม่มีคะแนน'),
              ''
            ];
          });
          var nLow = rates.filter(function (r) { return r.n > 0 && r.pct < lim; }).length;
          msg.push('ประสิทธิผลของวิธีวัดและประเมินผล' + (nLow ? ' (ติดธง ' + nLow + ' ข้อ)' : '') +
            (wmM ? ' · วิธีวัดจาก ' + PAIR_OF[s(doc.doc_type)] : ''));
        }
        continue;
      }
      if (k === 'by_s') {
        var ev = await calcEval(doc);
        if (ev.error) { warn.push(ev.error); continue; }
        out.by_s = ev.rows; msg.push('ผลการประเมินรายวิชาโดยผู้เรียน'); continue;
      }
      if (k === 'done') {
        var pv = calcPrevPlan(doc);
        if (!pv) { warn.push('ยังไม่พบแผนการปรับปรุงใน ' + PAIR_OF[s(doc.doc_type)] + ' ของวิชานี้'); continue; }
        out.done = pv; msg.push('หัวแถวแผนการปรับปรุงจาก ' + PAIR_OF[s(doc.doc_type)]); continue;
      }
    }
    return { vals: out, msg: msg, warn: warn };
  }

  /* ปุ่มบนหัวหมวด */
  function autoBar(doc, sec, locked) {
    var keys = autoKeys(doc.doc_type, sec);
    if (!keys.length || locked) return '';
    var src = keys.map(function (k) { return AUTO_SRC[k]; }).filter(Boolean);
    var uniq = src.filter(function (v, i) { return src.indexOf(v) === i; });
    return '<div class="mt-2 mb-3 p-3 rounded-xl bg-sky-50 border border-sky-200">' +
      '<div class="flex flex-wrap items-center gap-2">' +
        '<button type="button" onclick="mkoAutoFill()" ' +
          'class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">ดึงข้อมูลจากระบบมาเติมให้</button>' +
        '<span class="text-[11px] text-sky-800">เติมเฉพาะช่องที่คำนวณได้ ช่องความเห็นของอาจารย์ระบบไม่แตะ</span>' +
      '</div>' +
      '<p class="text-[11px] text-gray-600 mt-2">แหล่งข้อมูล : ' + esc(uniq.join(' · ')) + '</p>' +
    '</div>';
  }

  window.mkoAutoFill = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }

    toast('กำลังดึงข้อมูล…', 'info');
    var cur = collectFields(doc.doc_type, st.sec);     /* สิ่งที่พิมพ์ค้างไว้ต้องไม่หาย */
    var r;
    try { r = await autoValues(doc, st.sec, cur); }
    catch (e) { toast('ดึงข้อมูลไม่สำเร็จ : ' + ((e && e.message) || e), 'error'); return; }

    Object.keys(r.vals).forEach(function (k) { cur[k] = r.vals[k]; });
    var all = readJSON(doc.sections, {}) || {};
    all[st.sec] = cur;

    if (!r.msg.length) {
      toast(r.warn[0] || 'ยังไม่มีข้อมูลให้ดึงในหมวดนี้', 'error');
      return;
    }
    var ok = await saveDoc(doc, { sections: JSON.stringify(all) }, '');
    if (!ok) return;
    toast('เติมให้แล้ว : ' + r.msg.join(' · ') + (r.warn.length ? ' — ข้าม : ' + r.warn.join(' · ') : ''), 'success');
  };

  /* ---------------- วาดช่องกรอกของหมวด ---------------- */
  var IN_CLS  = 'w-full border rounded-lg px-2 py-1.5 text-sm';
  var AREA_CLS = 'w-full border rounded-xl px-3 py-2 text-sm leading-relaxed';

  function fLabel(t) { return '<div class="text-xs font-medium text-gray-700 mb-1">' + esc(t) + '</div>'; }
  function fNote(t) { return t ? '<p class="text-[11px] text-gray-500 mt-1">' + esc(t) + '</p>' : ''; }

  function tableField(f, rows, locked) {
    var cols = f.cols || [];
    var fixed = f.fixed || null;
    if (fixed) {
      /* ตารางหัวข้อตายตัว เช่น ตารางเกรด — แถวเท่าเดิมเสมอ แก้ได้เฉพาะช่องตัวเลข */
      rows = fixed.map(function (g, i) {
        var r = (rows && rows[i]) || [];
        return [g].concat(cols.slice(1).map(function (_, j) { return s(r[j + 1]); }));
      });
    } else if (!rows || !rows.length) {
      rows = [cols.map(function () { return ''; })];
    }
    var head = '<tr class="bg-gray-50 text-gray-600 text-[11px]">' +
      cols.map(function (c) { return '<th class="px-2 py-1.5 text-left font-medium border border-gray-200">' + esc(c) + '</th>'; }).join('') +
      (locked || fixed ? '' : '<th class="px-1 border border-gray-200 w-8"></th>') + '</tr>';

    var body = rows.map(function (r, ri) {
      return '<tr>' + cols.map(function (c, ci) {
        if (fixed && ci === 0) {
          return '<td class="px-2 py-1 border border-gray-200 text-sm text-center font-medium bg-gray-50">' + esc(r[0]) + '</td>';
        }
        return '<td class="px-1 py-1 border border-gray-200 align-top">' +
          '<textarea rows="2" ' + (locked ? 'readonly ' : '') +
            'data-fk="' + esc(f.k) + '" data-fr="' + ri + '" data-fc="' + ci + '" ' +
            'style="width:100%;border:0;background:transparent;resize:vertical;font:inherit;padding:2px 4px" ' +
            'class="text-sm">' +
            esc(s(r[ci])) + '</textarea></td>';
      }).join('') +
      (locked || fixed ? '' :
        '<td class="px-1 border border-gray-200 text-center align-middle">' +
          '<button type="button" onclick="mkoRowDel(\'' + esc(f.k) + '\',' + ri + ')" ' +
            'class="text-rose-500 text-xs" title="ลบแถวนี้">✕</button></td>') +
      '</tr>';
    }).join('');

    return '<div class="overflow-x-auto"><table class="w-full border-collapse" style="min-width:560px">' +
      '<thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      (locked || fixed ? '' :
        '<button type="button" onclick="mkoRowAdd(\'' + esc(f.k) + '\')" ' +
          'class="mt-2 px-3 py-1 rounded-lg border border-primary text-primary text-xs">+ เพิ่มแถว</button>');
  }

  /* แถวตั้งต้นของตารางที่ดึงจากทะเบียน ใช้เมื่อผู้ใช้ยังไม่เคยกรอก */
  function seedRows(kind, doc, sub) {
    if (kind === 'coord') {
      return ownerNames(doc).map(function (nm) {
        var t = get('teacher').filter(function (x) { return s(x.name) === nm; })[0] || {};
        return [nm, '', s(t.email), s(t.phone) || s(t.tel), ''];
      });
    }
    if (kind === 'rooms') {
      var r = s(sub && sub.room);
      return r ? [[r, '']] : [];
    }
    return [];
  }

  /* ================================================================
     แผนการสอน — แยกภาคทฤษฎี/ภาคทดลอง และแยกห้องหรือกลุ่ม
     เก็บเป็น { theory:{ 'ห้อง A':[[...]], 'ห้อง B':[[...]] }, lab:{...}, _rooms:{theory:[...],lab:[...]} }
     แผนเก่าที่เป็นตารางเดียว จะย้ายมาอยู่ใต้ภาคทฤษฎีห้องแรกให้เอง ไม่หาย
     ================================================================ */
  var PLAN_COLS = {
    'มคอ.3': ['สัปดาห์/วันที่/เวลา', 'CLO', 'LLO', 'บทที่ / หัวข้อการสอน',
              'วิธีการจัดประสบการณ์การเรียนรู้', 'การวัดผล — วิธีการ', 'การวัดผล — เครื่องมือ', 'อาจารย์ผู้สอน'],
    'มคอ.4': ['สัปดาห์ วันเดือนปี เวลา', 'เนื้อหา', 'วิธีการจัดประสบการณ์การเรียนรู้',
              'วิธีการวัดผลลัพธ์การเรียนรู้', 'ผู้สอน']
  };
  var PART_LABEL = { theory: 'ภาคทฤษฎี', lab: 'ภาคทดลอง / ปฏิบัติ' };

  /* ภาคไหนที่วิชานี้มีจริง ดูจากชั่วโมง ไม่ใช่ป้ายในทะเบียน */
  function planParts(sub) {
    var out = [];
    if (num(sub && sub.hours_theory) > 0) out.push('theory');
    if (num(sub && sub.hours_lab) > 0) out.push('lab');
    return out.length ? out : ['theory'];
  }

  /* อ่านโครงแผนจากเอกสาร พร้อมย้ายข้อมูลรูปแบบเก่าเข้ามาให้ */
  function planData(doc, sec) {
    var raw = secVal(doc, sec).plan;
    var out = { theory: {}, lab: {}, _rooms: { theory: [], lab: [] } };
    if (Array.isArray(raw)) {
      /* รูปแบบเก่า : ตารางเดียว คอลัมน์แรก ๆ เคยมีช่อง "ห้อง/กลุ่ม" อยู่ตำแหน่งที่ 2 */
      var rows = raw.filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
      if (rows.length) {
        var first = s(rows[0][1]) || 'ห้องแรก';
        out.theory[first] = rows.map(function (r) { return r.slice(0, 1).concat(r.slice(2)); });
        out._rooms.theory = [first];
      }
      return out;
    }
    if (raw && typeof raw === 'object') {
      ['theory', 'lab'].forEach(function (p) {
        var g = raw[p];
        if (g && typeof g === 'object' && !Array.isArray(g)) {
          Object.keys(g).forEach(function (rm) { if (Array.isArray(g[rm])) out[p][rm] = g[rm]; });
        }
      });
      var rm = raw._rooms || {};
      ['theory', 'lab'].forEach(function (p) {
        var names = Array.isArray(rm[p]) ? rm[p].slice() : Object.keys(out[p]);
        Object.keys(out[p]).forEach(function (x) { if (names.indexOf(x) < 0) names.push(x); });
        out._rooms[p] = names;
      });
    }
    return out;
  }

  function planState(doc) {
    var st = state();
    if (!st.plan) st.plan = {};
    var key = s(doc.__rowIndex);
    if (!st.plan[key]) st.plan[key] = { part: '', room: '' };
    return st.plan[key];
  }

  window.mkoPlanPart = async function (p) {
    await keepDraft();
    var doc = docById(state().open);
    if (!doc) return;
    var ps = planState(doc);
    ps.part = p; ps.room = '';
    redraw();
  };
  window.mkoPlanRoom = async function (rm) {
    await keepDraft();
    var doc = docById(state().open);
    if (!doc) return;
    planState(doc).room = s(rm);
    redraw();
  };

  /* เพิ่มห้อง — ชื่อห้องพิมพ์เองได้อิสระ จะเป็น "ห้อง A" "กลุ่ม 1" หรือ "Ward อายุรกรรม" ก็ได้ */
  window.mkoPlanRoomAdd = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }
    var nm = s(window.prompt ? window.prompt('ชื่อห้องหรือกลุ่ม (พิมพ์ได้อิสระ เช่น ห้อง A, กลุ่ม 1, Ward อายุรกรรม)') : '');
    if (!nm) return;
    var ps = planState(doc);
    var part = ps.part || planParts(sub)[0];
    var pd = planData(doc, st.sec);
    if ((pd._rooms[part] || []).indexOf(nm) > -1) { toast('มีห้องชื่อนี้อยู่แล้ว', 'error'); return; }
    pd._rooms[part] = (pd._rooms[part] || []).concat([nm]);
    pd[part][nm] = pd[part][nm] || [];
    ps.part = part; ps.room = nm;
    await savePlan(doc, pd);
  };

  window.mkoPlanRoomDel = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var ps = planState(doc);
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }
    var part = ps.part || planParts(sub)[0], rm = ps.room;
    if (!rm) return;
    var ok = (typeof confirm !== 'function') || confirm('ลบห้อง "' + rm + '" พร้อมแผนการสอนทั้งหมดของห้องนี้');
    if (!ok) return;
    var pd = planData(doc, st.sec);
    delete pd[part][rm];
    pd._rooms[part] = (pd._rooms[part] || []).filter(function (x) { return x !== rm; });
    ps.room = '';
    await savePlan(doc, pd);
  };

  /* คัดลอกแผนจากห้องแรกของภาคเดียวกัน */
  window.mkoPlanCopy = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }
    var ps = planState(doc);
    var part = ps.part || planParts(sub)[0];
    var pd = planData(doc, st.sec);
    var names = pd._rooms[part] || [];
    var from = names[0], to = ps.room || names[0];
    if (!from || from === to) { toast('ห้องนี้เป็นห้องแรกอยู่แล้ว', 'error'); return; }
    var srcRows = (pd[part][from] || []).filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
    if (!srcRows.length) { toast('ห้อง ' + from + ' ยังไม่มีแผนให้คัดลอก', 'error'); return; }
    var cur = (pd[part][to] || []).filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
    if (cur.length) {
      var ok = (typeof confirm !== 'function') || confirm(
        'ห้อง ' + to + ' มีแผนอยู่แล้ว ' + cur.length + ' สัปดาห์\n\nคัดลอกทับด้วยแผนของห้อง ' + from + ' ' + srcRows.length + ' สัปดาห์');
      if (!ok) return;
    }
    pd[part][to] = JSON.parse(JSON.stringify(srcRows));
    await savePlan(doc, pd, 'คัดลอกแผนจาก ' + from + ' มาให้แล้ว ' + srcRows.length + ' สัปดาห์ — แก้วันที่ เวลา และผู้สอนที่ต่างกันได้เลย');
  };

  /* เพิ่ม/ลบแถวในตารางแผน — คีย์เป็น plan__<ภาค>__<ห้อง> */
  async function planRowOp(doc, key, fn) {
    var st = state();
    var parts = key.split('__');
    if (parts.length < 3) return;
    var part = parts[1], room = parts.slice(2).join('__');
    var cols = (PLAN_COLS[s(doc.doc_type)] || PLAN_COLS['มคอ.3']);
    var pd = planData(doc, st.sec);
    /* เก็บสิ่งที่พิมพ์ค้างไว้ในตารางก่อน แล้วค่อยเพิ่ม/ลบแถว */
    var cur = collectFields(doc.doc_type, st.sec, doc);
    if (cur && cur.plan) pd = cur.plan;
    pd[part] = pd[part] || {};
    pd[part][room] = fn(pd[part][room] || [], { cols: cols });
    if ((pd._rooms[part] || []).indexOf(room) < 0) {
      pd._rooms[part] = (pd._rooms[part] || []).concat([room]);
    }
    await savePlan(doc, pd);
  }

  async function savePlan(doc, pd, msg) {
    var st = state();
    var all = readJSON(doc.sections, {}) || {};
    var cur = (all[st.sec] && typeof all[st.sec] === 'object' && !Array.isArray(all[st.sec])) ? all[st.sec] : {};
    cur.plan = pd;
    all[st.sec] = cur;
    await saveDoc(doc, { sections: JSON.stringify(all) }, msg || '');
  }

  /* วาดส่วนแผนการสอน */
  function planBlock(doc, sub, sec, locked) {
    var docType = s(doc.doc_type);
    var cols = PLAN_COLS[docType] || PLAN_COLS['มคอ.3'];
    var parts = planParts(sub);
    var ps = planState(doc);
    var part = (parts.indexOf(ps.part) > -1) ? ps.part : parts[0];
    var pd = planData(doc, sec);
    var names = pd._rooms[part] || [];
    if (!names.length) { names = ['ห้องแรก']; pd[part] = pd[part] || {}; }
    var room = (names.indexOf(ps.room) > -1) ? ps.room : names[0];

    var partBar = (parts.length > 1)
      ? '<div class="flex flex-wrap items-center gap-2 mb-2">' +
          parts.map(function (p) {
            var on = p === part;
            return '<button type="button" onclick="mkoPlanPart(\'' + p + '\')" class="px-3 py-1.5 rounded-lg text-xs font-medium border ' +
              (on ? 'bg-primary text-white border-primary' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50') +
              '">' + esc(PART_LABEL[p]) + '</button>';
          }).join('') +
          '<span class="text-[11px] text-gray-500">วิชานี้มีทั้งสองภาค แยกแผนคนละตาราง</span>' +
        '</div>'
      : '<p class="text-[11px] text-gray-500 mb-2">วิชานี้มีเฉพาะ' + esc(PART_LABEL[part]) + '</p>';

    var roomBar = '<div class="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-gray-50 mb-2">' +
      '<span class="text-[11px] text-gray-600">ห้อง/กลุ่ม</span>' +
      names.map(function (rm) {
        var on = rm === room;
        return '<button type="button" onclick="mkoPlanRoom(\'' + esc(rm).replace(/'/g, '&#39;') + '\')" ' +
          'class="px-3 py-1 rounded-lg text-xs border ' +
          (on ? 'bg-primary text-white border-primary font-medium' : 'bg-white text-gray-600 border-gray-200') +
          '">' + esc(rm) + '</button>';
      }).join('') +
      (locked ? '' :
        '<button type="button" onclick="mkoPlanRoomAdd()" class="px-3 py-1 rounded-lg text-xs border border-primary text-primary">+ เพิ่มห้อง</button>' +
        (names.length > 1
          ? '<button type="button" onclick="mkoPlanRoomDel()" class="px-3 py-1 rounded-lg text-xs border border-rose-300 text-rose-700">ลบห้องนี้</button>'
          : '') +
        '<span class="ml-auto">' +
          actBtn({ label: 'คัดลอกแผนจาก ' + names[0], go: 'mkoPlanCopy()', kind: 'ghost',
                   on: room !== names[0],
                   why: 'ห้องนี้เป็นห้องแรก ให้กรอกห้องนี้ก่อน แล้วค่อยคัดลอกไปห้องอื่น' }) +
        '</span>') +
    '</div>';

    var fld = { k: 'plan__' + part + '__' + room, cols: cols };
    var rows = pd[part][room] || null;

    return '<div class="mt-3" data-plan="' + esc(part) + '|' + esc(room) + '">' +
      '<h4 class="font-semibold text-sm text-gray-800 mb-2 pb-1 border-b border-gray-100">1. แผนการสอน</h4>' +
      partBar + roomBar +
      tableField(fld, rows, locked) +
      '<p class="text-[11px] text-gray-500 mt-1">ตารางนี้เป็นของ ' + esc(PART_LABEL[part]) + ' ' + esc(room) +
        ' · เพิ่มห้องแล้วกดคัดลอกจากห้องแรกได้ ไม่ต้องพิมพ์ใหม่</p>' +
    '</div>';
  }

  function fieldsBlock(doc, sub, sp, sec, locked) {
    var defs = fieldsOf(doc.doc_type, sec);
    var secs = SECTIONS[s(doc.doc_type)] || [];
    var title = (secs.filter(function (x) { return x[0] === sec; })[0] || ['', sec])[1];
    if (!defs) return textBlock(doc, sec, locked);

    var val = secVal(doc, sec);
    var body = defs.map(function (f) {
      var v = val[f.k];
      if (f.ty === 'h') {
        return '<h4 class="font-semibold text-sm text-gray-800 mt-5 mb-2 pb-1 border-b border-gray-100">' + esc(f.l) + '</h4>';
      }
      if (f.ty === 'plan') return planBlock(doc, sub, sec, locked);
      if (f.ty === 'W') {
        return '<div class="mt-5 mb-2"><h4 class="font-semibold text-sm text-gray-800 pb-1 border-b border-gray-100">' + esc(f.l) + '</h4></div>' +
          weightBlock(doc, sub, sp, locked);
      }
      if (f.ty === 'sel') {
        /* เลือกจากข้อมูลหลักสูตร ถ้าค่าเดิมไม่อยู่ในรายการก็ยังเก็บไว้เป็นตัวเลือกพิเศษ ไม่ทำข้อมูลหาย */
        var list = (f.src === 'program') ? programOptions() : catOptions(doc.curriculum_year);
        var cur = s(v) || ((f.src === 'program') ? suggestProgram(doc) : suggestCat(doc));
        if (cur && list.indexOf(cur) < 0) list = [cur].concat(list);
        return '<div class="mt-3">' + fLabel(f.l) +
          '<select ' + (locked ? 'disabled ' : '') + 'data-fk="' + esc(f.k) + '" class="' + IN_CLS + '">' +
            '<option value="">— ยังไม่ระบุ —</option>' +
            list.map(function (o) {
              return '<option' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>';
            }).join('') +
          '</select>' +
          '<p class="text-[11px] text-gray-500 mt-1">' +
            esc(f.src === 'program' ? 'รายการมาจากข้อมูลหลักสูตร' : 'รายการมาจากกลุ่มรายวิชาในโครงสร้างหลักสูตร') +
            (s(v) ? '' : ' · ระบบเลือกให้ล่วงหน้าจากรหัสวิชา แก้เองได้') + '</p>' +
        '</div>';
      }
      if (f.ty === 't') {
        return '<div class="mt-3">' + fLabel(f.l) +
          '<input type="text" ' + (locked ? 'readonly ' : '') + 'data-fk="' + esc(f.k) + '" ' +
          'class="' + IN_CLS + '" value="' + esc(s(v)) + '">' + fNote(f.note) + '</div>';
      }
      /* หลายช่องเล็กเรียงกันในหัวข้อเดียว เก็บรวมเป็นวัตถุใต้คีย์เดียว
         ข้อมูลเดิมที่เป็นข้อความก้อนเดียวยังอ่านออกมาแสดงไว้ ไม่ทำหาย */
      if (f.ty === 'g') {
        var gdefs = f.g || [];
        var gv = (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
        var gOld = (typeof v === 'string') ? s(v) : '';
        return '<div class="mt-3">' + fLabel(f.l) +
          /* ใช้ sm: ไม่ใช่ md: เพราะเทสต์หมวด [23] ใช้ md:grid-cols-4 เป็นตัวชี้เลย์เอาต์เก่า */
          '<div class="grid grid-cols-2 sm:grid-cols-4 gap-2">' +
          gdefs.map(function (g) {
            return '<div>' +
              '<div class="text-[11px] text-gray-500 mb-1">' + esc(g.l) + '</div>' +
              '<input type="text" ' + (locked ? 'readonly ' : '') +
                'data-fk="' + esc(f.k) + '" data-fg="' + esc(g.k) + '" ' +
                'placeholder="' + esc(g.ph || '') + '" ' +
                'class="' + IN_CLS + '" value="' + esc(s(gv[g.k])) + '">' +
            '</div>';
          }).join('') +
          '</div>' +
          (gOld ? '<p class="text-[11px] text-amber-700 mt-1">ข้อความที่กรอกไว้เดิม · ' +
            esc(gOld) + ' — คัดลอกลงช่องด้านบนแล้วกดบันทึกหมวดนี้</p>' : '') +
          fNote(f.note) + '</div>';
      }
      if (f.ty === 'a') {
        return '<div class="mt-3">' + fLabel(f.l) +
          '<textarea rows="' + (f.rows || 5) + '" ' + (locked ? 'readonly ' : '') + 'data-fk="' + esc(f.k) + '" ' +
          'class="' + AREA_CLS + '">' + esc(s(v)) + '</textarea>' + fNote(f.note) + '</div>';
      }
      if (f.ty === 'c') {
        var on = s(v && v.on ? v.on : (typeof v === 'string' ? v : '')) === '1' || (v && v.on === true);
        var dt = (v && typeof v === 'object') ? s(v.d) : '';
        return '<div class="mt-3 p-3 rounded-xl bg-gray-50">' +
          '<label class="flex items-start gap-2 text-sm">' +
            '<input type="checkbox" ' + (locked ? 'disabled ' : '') + 'data-fk="' + esc(f.k) + '" data-fx="on" ' +
              (on ? 'checked ' : '') + 'class="mt-1">' +
            '<span>' + esc(f.l) + '</span></label>' +
          '<textarea rows="3" ' + (locked ? 'readonly ' : '') + 'data-fk="' + esc(f.k) + '" data-fx="d" ' +
            'class="' + AREA_CLS + ' mt-2" placeholder="' + esc(f.d || '') + '">' + esc(dt) + '</textarea>' +
        '</div>';
      }
      if (f.ty === 'r') {
        var pick = (v && typeof v === 'object') ? s(v.on) : s(v);
        var det = (v && typeof v === 'object') ? s(v.d) : '';
        return '<div class="mt-4">' + fLabel(f.l) +
          '<div class="flex flex-col gap-1">' + (f.o || []).map(function (o) {
            return '<label class="flex items-start gap-2 text-sm">' +
              '<input type="radio" ' + (locked ? 'disabled ' : '') + 'name="r_' + esc(f.k) + '" ' +
                'data-fk="' + esc(f.k) + '" data-fx="on" value="' + esc(o) + '" ' +
                (pick === o ? 'checked ' : '') + 'class="mt-1">' +
              '<span>' + esc(o) + '</span></label>';
          }).join('') + '</div>' +
          (f.d ? '<textarea rows="3" ' + (locked ? 'readonly ' : '') + 'data-fk="' + esc(f.k) + '" data-fx="d" ' +
            'class="' + AREA_CLS + ' mt-2" placeholder="' + esc(f.d) + '">' + esc(det) + '</textarea>' : '') +
          fNote(f.note) + '</div>';
      }
      if (f.ty === 'tb') {
        /* ข้อมูลที่บันทึกด้วยรูปใหม่ช่วงสั้น ๆ ต้องคลี่กลับเป็นแถวก่อน ไม่งั้นตารางขึ้นว่างแล้วหาย */
        var vr = legacyRows(f.k, v) || v;
        var rows = Array.isArray(vr) && vr.length ? vr : (f.fill ? seedRows(f.fill, doc, sub) : null);
        var seeded = f.fill && !(Array.isArray(vr) && vr.length) && rows && rows.length;
        return '<div class="mt-3">' + (f.l ? fLabel(f.l) : '') +
          tableField(f, (rows && rows.length) ? rows : null, locked) +
          (seeded ? '<p class="text-[11px] text-emerald-700 mt-1">เติมจากรายวิชาที่เปิดสอนและทะเบียนอาจารย์ให้แล้ว แก้ได้ · กดบันทึกหมวดนี้เพื่อเก็บไว้</p>' : '') +
          fNote(f.note) + '</div>';
      }
      return '';
    }).join('');

    var legacy = s(secLegacy(doc, sec));
    var legacyBox = legacy
      ? '<div class="mt-5 p-3 rounded-xl bg-amber-50 border border-amber-200">' +
          '<div class="text-xs font-medium text-amber-800 mb-1">บันทึกเดิมของหมวดนี้ (ก่อนแยกเป็นช่องย่อย)</div>' +
          '<textarea rows="6" readonly class="' + AREA_CLS + ' bg-white">' + esc(legacy) + '</textarea>' +
          '<p class="text-[11px] text-amber-700 mt-1">คัดลอกไปวางในช่องที่เหมาะสมด้านบนได้ ข้อความนี้จะหายไปเมื่อบันทึกหมวดนี้ครั้งถัดไป</p>' +
        '</div>'
      : '';

    return '<div data-sec="' + esc(sec) + '">' +
      '<h3 class="font-semibold text-sm mb-1">' + esc(title) + '</h3>' +
      '<p class="text-[11px] text-gray-500 mb-2">ช่องที่เว้นว่างไว้จะไม่ขึ้นในไฟล์ที่ส่งออก</p>' +
      autoBar(doc, sec, locked) +
      body + legacyBox +
      (locked ? '' :
        '<div class="flex items-center gap-2 mt-5 pt-4 border-t border-gray-100">' +
          '<button type="button" onclick="mkoSaveFields()" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">บันทึกหมวดนี้</button>' +
          '<span class="text-[11px] text-gray-500">บันทึกเฉพาะหมวดที่เปิดอยู่ หมวดอื่นไม่ถูกแตะ</span>' +
        '</div>') +
    '</div>';
  }

  /* อ่านค่าที่กรอกอยู่บนหน้าจอกลับมาเป็นออบเจกต์ */
  function collectFields(docType, sec, docArg) {
    var defs = fieldsOf(docType, sec) || [];
    var out = {};
    var root = document.querySelector('[data-sec="' + sec + '"]') || document;
    var doc0 = docArg || docById(state().open) || {};
    defs.forEach(function (f) {
      if (f.ty === 'h' || f.ty === 'W') return;      /* sel อ่านด้วย selector เดียวกับ t/a ได้ */
      if (f.ty === 'plan') {
        /* ตารางแผนใช้คีย์ประกอบ plan__<ภาค>__<ห้อง>
           อ่านเฉพาะตารางที่เปิดอยู่ แล้วเขียนกลับลงโครงเดิม ภาค/ห้องอื่นต้องไม่หาย */
        var pdNow = planData(doc0, sec);
        var holder = root.querySelector('[data-plan]');
        var pk = holder ? s(holder.getAttribute('data-plan')).split('|') : [];
        if (pk.length === 2) {
          var pcells = root.querySelectorAll('[data-fr][data-fk^="plan__"]');
          var prows = [];
          Array.prototype.forEach.call(pcells, function (el) {
            var r = parseInt(el.getAttribute('data-fr'), 10), c = parseInt(el.getAttribute('data-fc'), 10);
            if (!prows[r]) prows[r] = [];
            prows[r][c] = el.value;
          });
          prows = prows.filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
          pdNow[pk[0]] = pdNow[pk[0]] || {};
          pdNow[pk[0]][pk[1]] = prows;
          if ((pdNow._rooms[pk[0]] || []).indexOf(pk[1]) < 0) {
            pdNow._rooms[pk[0]] = (pdNow._rooms[pk[0]] || []).concat([pk[1]]);
          }
        }
        out[f.k] = pdNow;
        return;
      }
      if (f.ty === 'tb') {
        var cells = root.querySelectorAll('[data-fk="' + f.k + '"][data-fr]');
        var rows = [];
        Array.prototype.forEach.call(cells, function (el) {
          var r = parseInt(el.getAttribute('data-fr'), 10), c = parseInt(el.getAttribute('data-fc'), 10);
          if (!rows[r]) rows[r] = [];
          rows[r][c] = el.value;
        });
        if (f.fixed) rows.forEach(function (r, i) { if (r) r[0] = f.fixed[i]; });
        /* ตัดแถวที่ว่างทั้งแถวทิ้ง ยกเว้นตารางหัวข้อตายตัว */
        if (!f.fixed) rows = rows.filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
        out[f.k] = rows;
        return;
      }
      if (f.ty === 'c' || f.ty === 'r') {
        var o = {};
        if (f.ty === 'c') {
          var cb = root.querySelector('[data-fk="' + f.k + '"][data-fx="on"]');
          o.on = (cb && cb.checked) ? '1' : '';
        } else {
          var pick = root.querySelector('[data-fk="' + f.k + '"][data-fx="on"]:checked');
          o.on = pick ? pick.value : '';
        }
        var d = root.querySelector('textarea[data-fk="' + f.k + '"][data-fx="d"]');
        o.d = d ? d.value : '';
        out[f.k] = o;
        return;
      }
      if (f.ty === 'g') {
        /* ต้องอ่านทีละช่องย่อยด้วย data-fg ไม่งั้นตัวอ่านรวมด้านล่างจะหยิบมาแค่ช่องแรก */
        var go = {};
        (f.g || []).forEach(function (g) {
          var ge = root.querySelector('[data-fk="' + f.k + '"][data-fg="' + g.k + '"]');
          go[g.k] = ge ? ge.value : '';
        });
        out[f.k] = go;
        return;
      }
      var el = root.querySelector('[data-fk="' + f.k + '"]:not([data-fr]):not([data-fg])');
      out[f.k] = el ? el.value : '';
    });
    return out;
  }

  window.mkoSaveFields = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }
    var all = readJSON(doc.sections, {}) || {};
    all[st.sec] = collectFields(doc.doc_type, st.sec);
    await saveDoc(doc, { sections: JSON.stringify(all) }, 'บันทึกแล้ว');
  };

  /* เพิ่ม/ลบแถวตาราง — บันทึกสิ่งที่พิมพ์ค้างไว้ก่อนเสมอ จะได้ไม่หาย */
  async function rowOp(key, fn) {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) { toast('ไม่มีสิทธิ์แก้เอกสารฉบับนี้', 'error'); return; }
    var defs = fieldsOf(doc.doc_type, st.sec) || [];
    var f = defs.filter(function (x) { return x.k === key; })[0];
    /* ตารางแผนมีคีย์ประกอบ plan__<ภาค>__<ห้อง> ไม่ตรงกับคีย์ในสคีมา */
    if (!f && key.indexOf('plan__') === 0) { await planRowOp(doc, key, fn); return; }
    if (!f) return;
    var cur = collectFields(doc.doc_type, st.sec);
    /* ตารางซ้อนเก็บค่าเป็นวัตถุ ไม่ใช่ตารางสี่เหลี่ยม จึงอย่ายัด [] ทับ */
    cur[key] = fn(cur[key] == null ? [] : cur[key], f);
    var all = readJSON(doc.sections, {}) || {};
    all[st.sec] = cur;
    await saveDoc(doc, { sections: JSON.stringify(all) }, '');
  }
  window.mkoRowAdd = function (key) {
    return rowOp(key, function (rows, f) { rows.push((f.cols || []).map(function () { return ''; })); return rows; });
  };
  window.mkoRowDel = function (key, i) {
    return rowOp(key, function (rows) { rows.splice(i, 1); return rows; });
  };

  /* หมวดข้อความทั่วไป — รอบนี้เป็นช่องข้อความยาวต่อหนึ่งหมวด
     รอบถัดไปจะแตกเป็นช่องย่อยตามแบบฟอร์มจริงทีละหมวด */
  function textBlock(doc, key, locked) {
    var secs = SECTIONS[s(doc.doc_type)] || [];
    var title = (secs.filter(function (x) { return x[0] === key; })[0] || ['', key])[1];
    var val = s(readJSON(doc.sections, {})[key]);
    return '<div>' +
      '<h3 class="font-semibold text-sm mb-2">' + esc(title) + '</h3>' +
      '<textarea id="mkoText" rows="16" ' + (locked ? 'readonly ' : '') +
        'class="w-full border rounded-xl px-3 py-2 text-sm leading-relaxed" ' +
        'placeholder="พิมพ์เนื้อหาของหมวดนี้">' + esc(val) + '</textarea>' +
      (locked ? '' :
        '<div class="flex items-center gap-2 mt-3">' +
          '<button type="button" onclick="mkoSaveText()" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">บันทึกหมวดนี้</button>' +
          '<span class="text-[11px] text-gray-500">บันทึกเฉพาะหมวดที่เปิดอยู่ หมวดอื่นไม่ถูกแตะ</span>' +
        '</div>') +
    '</div>';
  }

  /* ปุ่มที่ "แสดงเสมอ" แม้ยังกดไม่ได้
     เดิมซ่อนปุ่มที่เงื่อนไขยังไม่ถึง ผลคือผู้ใช้ไม่รู้ว่าระบบทำสิ่งนั้นได้
     ตอนนี้แสดงเป็นปุ่มจาง พร้อมบอกว่าต้องทำอะไรก่อนจึงจะกดได้ */
  function actBtn(opt) {
    var on = !!opt.on;
    var cls = on
      ? (opt.kind === 'danger'
          ? 'px-3 py-1.5 rounded-xl border border-rose-300 text-rose-700 text-xs font-medium'
          : opt.kind === 'ghost'
            ? 'px-3 py-1.5 rounded-xl border border-primary text-primary text-xs font-medium'
            : 'px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium')
      : 'px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-gray-400 text-xs font-medium cursor-not-allowed';
    return '<button type="button"' + (on ? ' onclick="' + opt.go + '"' : ' disabled') +
      ' class="' + cls + '">' + esc(opt.label) + '</button>' +
      (on ? '' : '<span class="text-[11px] text-gray-500 ml-2">' + esc(opt.why || '') + '</span>');
  }

  /* หมวดน้ำหนัก — จุดเชื่อมไปยังระบบประเมินผลหลักสูตร */  function weightBlock(doc, sub, sp, locked) {
    var docType = s(doc.doc_type);
    var w = readJSON(doc.weights, blankWeights(docType));
    var tot = cloTotals(w, sp);
    var chk = weightCheck(w, sp);
    var guard = pushGuard(doc, doc.subject_code, doc.academic_year, doc.semester);
    var ro = locked ? ' readonly' : '';

    var head = '<div class="mb-3">' +
      '<h3 class="font-semibold text-sm">เครื่องมือและน้ำหนักในการวัดและประเมินผล</h3>' +
      '<p class="text-xs text-gray-500 mt-1">' +
        (w.kind === 'matrix'
          ? 'แบบ มคอ.4 — CLO เป็นคอลัมน์ เครื่องมือเป็นแถว ช่องกลางคือสัดส่วนที่เครื่องมือนั้นวัด CLO นั้น'
          : 'แบบ มคอ.3 — CLO เป็นแถว แยกคอลัมน์สอบกับชิ้นงาน และแยกภาคทฤษฎีกับภาคทดลอง') +
      '</p></div>';

    /* ---- รายการ CLO ---- */
    var cloRows = (w.clos || []).map(function (c, i) {
      return '<tr class="border-t border-gray-100">' +
        '<td class="px-2 py-1"><input value="' + esc(c.code) + '" data-clo="' + i + '" data-k="code"' + ro +
          ' class="w-24 border rounded-lg px-2 py-1 text-xs font-mono" placeholder="2.1.4"></td>' +
        '<td class="px-2 py-1"><input value="' + esc(c.plo_code) + '" data-clo="' + i + '" data-k="plo_code"' + ro +
          ' class="w-20 border rounded-lg px-2 py-1 text-xs" placeholder="PLO2"></td>' +
        '<td class="px-2 py-1"><input value="' + esc(c.statement) + '" data-clo="' + i + '" data-k="statement"' + ro +
          ' class="w-full border rounded-lg px-2 py-1 text-xs" placeholder="ข้อความ CLO ตามที่เขียนใน มคอ."></td>' +
        '<td class="px-2 py-1 text-center text-xs tabular-nums">' + (Math.round((tot[s(c.code)] || 0) * 100) / 100) + '</td>' +
        '<td class="px-2 py-1 text-center">' + (locked ? '' :
          '<button type="button" onclick="mkoCloDel(' + i + ')" class="text-rose-600 text-xs" title="ลบ CLO นี้">✕</button>') + '</td>' +
      '</tr>';
    }).join('');

    var cloTable = '<h4 class="text-xs font-semibold text-gray-600 mt-4 mb-1">CLO ของรายวิชา</h4>' +
      '<div class="ems-tablewrap overflow-x-auto border border-gray-200 rounded-xl">' +
      '<table class="w-full text-sm"><thead><tr class="bg-gray-50 text-gray-600 text-xs">' +
        '<th class="text-left px-2 py-2">รหัส CLO</th><th class="text-left px-2 py-2">PLO</th>' +
        '<th class="text-left px-2 py-2">ข้อความ CLO</th>' +
        '<th class="px-2 py-2">น้ำหนักรวม (ร้อยละ)</th><th class="px-2 py-2"></th>' +
      '</tr></thead><tbody>' + (cloRows ||
        '<tr><td colspan="5" class="px-2 py-4 text-center text-gray-400 text-xs">ยังไม่มี CLO</td></tr>') +
      '</tbody></table></div>' +
      (locked ? '' : '<button type="button" onclick="mkoCloAdd()" ' +
        'class="mt-2 px-3 py-1.5 rounded-lg border border-primary text-primary text-xs">+ เพิ่ม CLO</button>');

    /* ---- ตารางน้ำหนัก ---- */
    var wTable = (w.kind === 'matrix') ? matrixTable(w, ro, locked) : splitTables(w, ro, locked);

    /* ---- สรุปและปุ่มส่ง ---- */
    var sum = chk.ok
      ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">น้ำหนักครบถ้วน</span>'
      : '<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800"><ul class="list-disc pl-5">' +
        chk.msgs.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul></div>';

    /* ปุ่มส่ง/ถอน CLO ย้ายไปอยู่หน้ารายการแล้ว ข้าง ๆ ปุ่มคัดลอกจากปีก่อน
       เพราะส่งได้ต่อเมื่อรองผู้อำนวยการด้านวิชาการอนุมัติเอกสารแล้วเท่านั้น
       ตรงนี้เหลือแค่บอกสถานะ จะได้รู้ว่าตารางน้ำหนักพร้อมส่งหรือยัง */
    var pushBox = '<div class="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-600">' +
      (guard.blocked
        ? '<b>ส่งเข้า PLOs ไม่ได้</b> — ' + esc(guard.why)
        : chk.ok
          ? (s(doc.status) === 'อนุมัติ'
              ? '<b class="text-emerald-700">พร้อมส่งเข้า PLOs</b> — กดปุ่มได้ที่หน้ารายการ ในช่อง ' + esc(s(doc.doc_type))
              : 'ตารางน้ำหนักครบแล้ว · ปุ่มส่ง CLO เข้า PLOs จะขึ้นที่หน้ารายการ เมื่อรองผู้อำนวยการด้านวิชาการอนุมัติเอกสารฉบับนี้แล้ว')
          : 'แก้ตารางน้ำหนักให้ครบก่อน จึงจะส่งเข้า PLOs ได้') +
      '</div>';

    return head + cloTable + wTable +
      (locked ? '' : '<div class="mt-4 flex items-center gap-2">' +
        '<button type="button" onclick="mkoWeightSave()" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">บันทึกตารางน้ำหนัก</button>' +
        '<span class="text-[11px] text-gray-500">บันทึกก่อน ตัวเลขสรุปจึงจะอัปเดต</span></div>') +
      '<div class="mt-4">' + sum + '</div>' +
      '<div class="mt-3">' + pushBox + '</div>';
  }

  /* ตารางแบบ มคอ.4 — เครื่องมือเป็นแถว CLO เป็นคอลัมน์ */
  function matrixTable(w, ro, locked) {
    var clos = w.clos || [], tools = w.tools || [];
    var hd = clos.map(function (c) {
      return '<th class="px-1 py-2 text-[11px] font-mono text-center">' + esc(c.code) + '</th>';
    }).join('');
    var rows = tools.map(function (t, ti) {
      var cells = clos.map(function (c, ci) {
        return '<td class="px-1 py-1 text-center"><input type="number" min="0" step="0.5" ' +
          'value="' + esc(((t.w || [])[ci] || '') || '') + '" data-tool="' + ti + '" data-ci="' + ci + '"' + ro +
          ' class="w-14 border rounded-lg px-1 py-1 text-xs text-center"></td>';
      }).join('');
      var sum = (t.w || []).reduce(function (a, b) { return a + num(b); }, 0);
      return '<tr class="border-t border-gray-100">' +
        '<td class="px-2 py-1"><input value="' + esc(t.n) + '" data-tool="' + ti + '" data-k="n"' + ro +
          ' class="w-full min-w-[180px] border rounded-lg px-2 py-1 text-xs" placeholder="ชื่อเครื่องมือประเมิน"></td>' +
        cells +
        '<td class="px-2 py-1 text-center text-xs tabular-nums font-medium">' + (sum || '-') + '</td>' +
        '<td class="px-2 py-1"><input value="' + esc(t.due) + '" data-tool="' + ti + '" data-k="due"' + ro +
          ' class="w-24 border rounded-lg px-2 py-1 text-xs" placeholder="กำหนดส่ง"></td>' +
        '<td class="px-2 py-1"><input value="' + esc(t.fm) + '" data-tool="' + ti + '" data-k="fm"' + ro +
          ' class="w-28 border rounded-lg px-2 py-1 text-xs font-mono" placeholder="FM-01"></td>' +
        '<td class="px-2 py-1 text-center">' + (locked ? '' :
          '<button type="button" onclick="mkoToolDel(' + ti + ')" class="text-rose-600 text-xs">✕</button>') + '</td>' +
      '</tr>';
    }).join('');

    return '<h4 class="text-xs font-semibold text-gray-600 mt-5 mb-1">เครื่องมือและน้ำหนัก</h4>' +
      '<div class="ems-tablewrap overflow-x-auto border border-gray-200 rounded-xl">' +
      '<table class="w-full text-sm"><thead><tr class="bg-gray-50 text-gray-600 text-xs">' +
        '<th class="text-left px-2 py-2">วิธีการประเมิน</th>' + hd +
        '<th class="px-2 py-2">รวม</th><th class="px-2 py-2">กำหนดส่ง</th>' +
        '<th class="px-2 py-2">รหัสแบบประเมิน</th><th class="px-2 py-2"></th>' +
      '</tr></thead><tbody>' + (rows ||
        '<tr><td colspan="' + (clos.length + 5) + '" class="px-2 py-4 text-center text-gray-400 text-xs">ยังไม่มีเครื่องมือ</td></tr>') +
      '</tbody></table></div>' +
      (locked ? '' : '<button type="button" onclick="mkoToolAdd()" ' +
        'class="mt-2 px-3 py-1.5 rounded-lg border border-primary text-primary text-xs">+ เพิ่มเครื่องมือ</button>') +
      '<p class="text-[11px] text-gray-500 mt-2">รหัสแบบประเมินเป็นช่องพิมพ์อิสระ ไม่ผูกกับทะเบียนแบบฟอร์ม ' +
        'เพราะวิธีประเมินมีการปรับให้ชัดขึ้นอยู่เรื่อย ๆ</p>';
  }

  /* ตารางแบบ มคอ.3 — CLO เป็นแถว แยกภาคทฤษฎี/ทดลอง */
  function splitTables(w, ro, locked) {
    var clos = w.clos || [];
    var one = function (key, title, cols) {
      var arr = w[key] || [];
      var rows = clos.map(function (c, i) {
        var r = arr[i] || {};
        var cells = cols.map(function (cc) {
          return '<td class="px-1 py-1 text-center"><input type="number" min="0" step="0.5" ' +
            'value="' + esc(r[cc[0]] || '') + '" data-part="' + key + '" data-i="' + i + '" data-k="' + cc[0] + '"' + ro +
            ' class="w-16 border rounded-lg px-1 py-1 text-xs text-center"></td>';
        }).join('');
        return '<tr class="border-t border-gray-100">' +
          '<td class="px-2 py-1 font-mono text-xs">' + esc(c.code) + '</td>' + cells +
          '<td class="px-2 py-1"><input value="' + esc(r.note) + '" data-part="' + key + '" data-i="' + i + '" data-k="note"' + ro +
            ' class="w-full min-w-[180px] border rounded-lg px-2 py-1 text-xs" placeholder="ชื่อชิ้นงาน/ข้อสอบ"></td>' +
          '<td class="px-2 py-1"><input value="' + esc(r.due) + '" data-part="' + key + '" data-i="' + i + '" data-k="due"' + ro +
            ' class="w-24 border rounded-lg px-2 py-1 text-xs" placeholder="กำหนดส่ง"></td>' +
          '<td class="px-2 py-1"><input value="' + esc(r.fm) + '" data-part="' + key + '" data-i="' + i + '" data-k="fm"' + ro +
            ' class="w-28 border rounded-lg px-2 py-1 text-xs font-mono" placeholder="FM-01"></td>' +
        '</tr>';
      }).join('');
      var sum = 0;
      arr.forEach(function (r) { cols.forEach(function (cc) { sum += num(r && r[cc[0]]); }); });
      return '<h4 class="text-xs font-semibold text-gray-600 mt-5 mb-1">' + esc(title) +
          ' <span class="font-normal">— รวม ' + sum + '%' +
          (Math.round(sum * 100) / 100 === 100 ? '' : ' <span class="text-rose-600">(ต้องเท่ากับ 100)</span>') + '</span></h4>' +
        '<div class="ems-tablewrap overflow-x-auto border border-gray-200 rounded-xl">' +
        '<table class="w-full text-sm"><thead><tr class="bg-gray-50 text-gray-600 text-xs">' +
          '<th class="text-left px-2 py-2">CLO</th>' +
          cols.map(function (cc) { return '<th class="px-1 py-2">' + esc(cc[1]) + '</th>'; }).join('') +
          '<th class="text-left px-2 py-2">รายละเอียด</th><th class="px-2 py-2">กำหนดส่ง</th>' +
          '<th class="px-2 py-2">รหัสแบบประเมิน</th>' +
        '</tr></thead><tbody>' + (rows ||
          '<tr><td colspan="6" class="px-2 py-4 text-center text-gray-400 text-xs">เพิ่ม CLO ก่อน</td></tr>') +
        '</tbody></table></div>';
    };
    return one('theory', 'ภาคทฤษฎี', [['exam', 'สอบ %'], ['work', 'ชิ้นงาน %']]) +
           one('lab', 'ภาคทดลอง', [['work', 'ชิ้นงาน %']]);
  }

  /* ---------------- ตัวจัดการของหน้าแก้ไข ---------------- */
  window.mkoBack = async function () {
    await keepDraft();
    state().open = null;
    redraw();
  };
  /* ย้ายหมวดหรือออกจากเอกสาร — เก็บสิ่งที่พิมพ์ค้างไว้ให้ก่อนเสมอ
     เดิมวาดหน้าใหม่ทันที ข้อความที่ยังไม่กดบันทึกจึงหายไปทั้งหมด */
  async function keepDraft() {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    if (!fieldsOf(doc.doc_type, st.sec)) return;          /* หมวดที่ยังเป็นกล่องข้อความเดียว ไม่ต้องเก็บ */
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    if (!canEditDoc(doc, sub)) return;                    /* อ่านอย่างเดียว ไม่มีอะไรให้เก็บ */
    if (!document.querySelector('[data-sec="' + st.sec + '"]')) return;
    var cur = collectFields(doc.doc_type, st.sec);
    var all = readJSON(doc.sections, {}) || {};
    /* ไม่มีอะไรเปลี่ยน ก็ไม่ต้องยิงไปที่ฐานข้อมูล */
    if (JSON.stringify(all[st.sec] || {}) === JSON.stringify(cur)) return;
    all[st.sec] = cur;
    var rec = { type: 'course_spec', __rowIndex: doc.__rowIndex, updated_at: doc.updated_at,
                updated_by: me().name, sections: JSON.stringify(all) };
    var res = await GSheetDB.update(rec);
    if (!res || !res.isOk) { toast('เก็บข้อมูลที่กรอกค้างไว้ไม่สำเร็จ : ' + ((res && res.error) || ''), 'error'); return; }
    toast('เก็บข้อมูลที่กรอกค้างไว้ให้แล้ว', 'success');
  }

  window.mkoSec = async function (k) {
    await keepDraft();
    state().sec = k;
    redraw();
  };

  window.mkoSaveText = async function () {
    var st = state(), doc = docById(st.open);
    if (!doc) return;
    var el = document.getElementById('mkoText');
    if (!el) return;
    var secs = readJSON(doc.sections, {});
    secs[st.sec] = el.value;
    await saveDoc(doc, { sections: JSON.stringify(secs) }, 'บันทึกแล้ว');
  };

  async function saveDoc(doc, patch, okMsg) {
    var rec = Object.assign({ type: 'course_spec', __rowIndex: doc.__rowIndex,
      updated_at: doc.updated_at, updated_by: me().name }, patch);
    var res = await GSheetDB.update(rec);
    if (!res || !res.isOk) { toast((res && res.error) || 'บันทึกไม่สำเร็จ', 'error'); return false; }
    if (okMsg) toast(okMsg, 'success');
    redraw();
    return true;
  }

  /* อ่านค่าทุกช่องในตารางน้ำหนักกลับมาเป็นโครงสร้างเดียว */
  function collectWeights(doc) {
    var w = readJSON(doc.weights, blankWeights(s(doc.doc_type)));
    w.clos = w.clos || [];
    document.querySelectorAll('[data-clo]').forEach(function (el) {
      var i = +el.getAttribute('data-clo'), k = el.getAttribute('data-k');
      if (!w.clos[i]) w.clos[i] = {};
      w.clos[i][k] = el.value;
    });
    if (w.kind === 'matrix') {
      w.tools = w.tools || [];
      document.querySelectorAll('[data-tool]').forEach(function (el) {
        var i = +el.getAttribute('data-tool');
        if (!w.tools[i]) w.tools[i] = { w: [] };
        var k = el.getAttribute('data-k');
        if (k) { w.tools[i][k] = el.value; return; }
        var ci = +el.getAttribute('data-ci');
        w.tools[i].w = w.tools[i].w || [];
        w.tools[i].w[ci] = num(el.value);
      });
    } else {
      ['theory', 'lab'].forEach(function (part) { w[part] = w[part] || []; });
      document.querySelectorAll('[data-part]').forEach(function (el) {
        var part = el.getAttribute('data-part'), i = +el.getAttribute('data-i'), k = el.getAttribute('data-k');
        if (!w[part][i]) w[part][i] = {};
        w[part][i][k] = (k === 'exam' || k === 'work') ? num(el.value) : el.value;
      });
    }
    return w;
  }

  window.mkoWeightSave = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    await saveDoc(doc, { weights: JSON.stringify(collectWeights(doc)) }, 'บันทึกตารางน้ำหนักแล้ว');
  };

  window.mkoCloAdd = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    var w = collectWeights(doc);
    w.clos.push({ code: '', plo_code: '', statement: '' });
    if (w.kind === 'matrix') (w.tools || []).forEach(function (t) { t.w = t.w || []; t.w.push(0); });
    else { w.theory.push({}); w.lab.push({}); }
    await saveDoc(doc, { weights: JSON.stringify(w) }, '');
  };

  window.mkoCloDel = async function (i) {
    var doc = docById(state().open);
    if (!doc) return;
    var w = collectWeights(doc);
    w.clos.splice(i, 1);
    if (w.kind === 'matrix') (w.tools || []).forEach(function (t) { if (t.w) t.w.splice(i, 1); });
    else { (w.theory || []).splice(i, 1); (w.lab || []).splice(i, 1); }
    await saveDoc(doc, { weights: JSON.stringify(w) }, 'ลบ CLO แล้ว');
  };

  window.mkoToolAdd = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    var w = collectWeights(doc);
    w.tools = w.tools || [];
    w.tools.push({ n: '', due: '', fm: '', w: (w.clos || []).map(function () { return 0; }) });
    await saveDoc(doc, { weights: JSON.stringify(w) }, '');
  };

  window.mkoToolDel = async function (i) {
    var doc = docById(state().open);
    if (!doc) return;
    var w = collectWeights(doc);
    (w.tools || []).splice(i, 1);
    await saveDoc(doc, { weights: JSON.stringify(w) }, 'ลบเครื่องมือแล้ว');
  };

  /* ================================================================
     ส่ง CLO เข้าระบบประเมินผลหลักสูตร
     ยึดธรรมเนียมเดิมของตาราง plo_clo ที่ใช้อยู่จริง
       max_score = 100 · pass_score = 60   (64 จาก 91 แถวเดิมใช้ค่านี้)
       clo_code  = "CLO 2.1.4"  มีคำนำหน้า (82 จาก 91 แถวเดิม)
       plo_code  = "PLO2"       ไม่เว้นวรรค (91 จาก 91 แถวเดิม)
       วิชาที่มีทั้งทฤษฎีและทดลอง แยกเป็นคนละแถวด้วยช่อง section
     ถ้าเขียนคนละรูปแบบ ข้อมูลใหม่จะไม่เข้าคู่กับของเดิมและรายงานจะเพี้ยน
     ================================================================ */
  var PLO_MAX = 100;
  var PLO_PASS = 60;

  function cloCodeOut(v) {
    var x = s(v).replace(/^CLO\s*/i, '');
    return x ? ('CLO ' + x) : '';
  }
  function ploCodeOut(v) {
    var x = s(v).replace(/\s+/g, '');
    return /^PLO/i.test(x) ? ('PLO' + x.replace(/^PLO/i, '')) : (x ? ('PLO' + x) : '');
  }

  /* แตกตารางน้ำหนักเป็นรายการแถว plo_clo ที่จะสร้าง */
  function ploRowsFrom(doc, w) {
    var out = [], order = 0;
    var mk = function (c, section) {
      order++;
      return {
        type: 'plo_clo',
        curriculum_year: s(doc.curriculum_year),
        academic_year: s(doc.academic_year),
        semester: s(doc.semester),
        year_level: s(doc.year_level),
        batch: s(doc.batch),
        subject_code: s(doc.subject_code),
        subject_name: s(doc.subject_name),
        section: section,
        clo_code: cloCodeOut(c.code),
        statement_th: s(c.statement),
        plo_code: ploCodeOut(c.plo_code),
        max_score: String(PLO_MAX),
        pass_score: String(PLO_PASS),
        sort_order: order,
        note: 'สร้างจาก ' + s(doc.doc_type) + ' ฉบับที่ ' + s(doc.issue_no || '1'),
        updated_by: me().name
      };
    };
    (w.clos || []).forEach(function (c, i) {
      if (!s(c.code)) return;
      if (w.kind === 'matrix') { out.push(mk(c, '')); return; }
      var th = num((w.theory || [])[i] && w.theory[i].exam) + num((w.theory || [])[i] && w.theory[i].work);
      var lb = num((w.lab || [])[i] && w.lab[i].work);
      if (th > 0) out.push(mk(c, 'ทฤษฎี'));
      if (lb > 0) out.push(mk(c, 'ทดลอง'));
    });
    return out;
  }

  window.mkoPush = async function (id) {
    var doc = docById(id || state().open);
    if (!doc) return;
    /* ส่งได้ต่อเมื่ออนุมัติครบทุกขั้นแล้ว ก่อนหน้านั้นเนื้อหายังเปลี่ยนได้
       ถ้าส่งไปก่อน CLO ในระบบ PLOs จะไม่ตรงกับฉบับที่อนุมัติจริง */
    if (s(doc.status) !== 'อนุมัติ') {
      toast('ส่งได้เมื่อรองผู้อำนวยการด้านวิชาการอนุมัติเอกสารแล้วเท่านั้น', 'error');
      return;
    }
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    var sp = creditSplit(sub);
    var w = readJSON(doc.weights, blankWeights(s(doc.doc_type)));

    var guard = pushGuard(doc, doc.subject_code, doc.academic_year, doc.semester);
    if (guard.blocked) { toast(guard.why, 'error'); return; }
    var chk = weightCheck(w, sp);
    if (!chk.ok) { toast(chk.msgs[0] || 'ตารางน้ำหนักยังไม่ครบ', 'error'); return; }

    var rows = ploRowsFrom(doc, w);
    if (!rows.length) { toast('ไม่มี CLO ที่จะส่ง', 'error'); return; }

    var existing = cloRowsOf(doc.subject_code, doc.academic_year, doc.semester);
    var keyOf = function (r) { return s(r.clo_code) + '|' + s(r.section); };
    var byKey = {};
    existing.forEach(function (r) { byKey[keyOf(r)] = r; });

    /* ---- ให้ดูก่อนว่าจะเปลี่ยนอะไรบ้าง และกระทบนักศึกษากี่คน ----
       ส่งซ้ำลงแถวที่มีคะแนนอยู่แล้ว ผลบรรลุของนักศึกษาจะขยับตาม จึงต้องยืนยันอีกครั้ง */
    var willAdd = rows.filter(function (r) { return !byKey[keyOf(r)]; }).length;
    var willUpd = rows.length - willAdd;
    var impact = '';
    if (willUpd > 0) {
      var sc = await scoredCount(doc);
      if (sc.error) { toast('ตรวจคะแนนเดิมไม่สำเร็จ : ' + sc.error, 'error'); return; }
      if (sc.students > 0) {
        impact = '\n\nแถวเดิมมีคะแนนของนักศึกษาแล้ว ' + sc.students + ' คน (' + sc.n + ' รายการ)' +
          '\nระบบจะไม่แตะคะแนนเต็มและเกณฑ์ผ่านของแถวเดิม แก้เฉพาะข้อความ CLO และการผูก PLO' +
          '\nแต่ถ้าข้อความเปลี่ยน รายงานผลบรรลุจะอ่านต่างจากเดิม';
      }
    }
    var okPush = (typeof confirm !== 'function') || confirm(
      'ส่ง CLO เข้าระบบประเมินผลหลักสูตร\n\n' +
      'สร้างใหม่ ' + willAdd + ' แถว · อัปเดตแถวเดิม ' + willUpd + ' แถว' + impact);
    if (!okPush) return;

    var added = 0, updated = 0, failed = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], old = byKey[keyOf(r)];
      var res;
      if (old) {
        /* อัปเดตเฉพาะข้อความและการผูก PLO — ไม่แตะ max_score/pass_score ของแถวที่มีอยู่
           เพราะอาจมีคะแนนนักศึกษาผูกอยู่แล้ว การเปลี่ยนเกณฑ์จะทำให้ผลบรรลุเพี้ยนย้อนหลัง */
        res = await GSheetDB.update({
          type: 'plo_clo', __rowIndex: old.__rowIndex,
          statement_th: r.statement_th, plo_code: r.plo_code,
          note: r.note, updated_by: r.updated_by
        });
        if (res && res.isOk) updated++; else failed.push(r.clo_code);
      } else {
        res = await GSheetDB.create(r);
        if (res && res.isOk) added++; else failed.push(r.clo_code);
      }
    }

    if (failed.length) {
      toast('ส่งไม่สำเร็จบางรายการ : ' + failed.join(', '), 'error');
      return;
    }
    await saveDoc(doc, { plo_pushed_at: new Date().toISOString() },
      'ส่งเข้าระบบ PLOs แล้ว — สร้างใหม่ ' + added + ' แถว อัปเดต ' + updated + ' แถว');
  };

  /* ================================================================
     ขั้นอนุมัติ
     ไล่ตามลายเซ็นที่ปรากฏในเอกสารจริงทั้งสี่ฉบับ
       อาจารย์ผู้รับผิดชอบรายวิชา → ประธานสาขา → รองผู้อำนวยการด้านวิชาการ
     ตีกลับได้ทุกขั้นพร้อมเหตุผล และเก็บประวัติว่าใครทำอะไรเมื่อไร
     ================================================================ */
  var FLOW = [
    { st: 'ร่าง',             next: 'รอประธานสาขา',     roles: [],                              owner: true,  label: 'ส่งให้ประธานสาขาตรวจ' },
    { st: 'รอประธานสาขา',     next: 'รอรองผู้อำนวยการ', roles: ['deptHead', 'admin', 'academic'], owner: false, label: 'ประธานสาขารับรอง' },
    { st: 'รอรองผู้อำนวยการ', next: 'อนุมัติ',          roles: ['executive', 'admin', 'academic'], owner: false, label: 'รองผู้อำนวยการด้านวิชาการอนุมัติ' }
  ];

  function stepOf(status) {
    var k = s(status) || 'ร่าง';
    if (k === 'ตีกลับ') k = 'ร่าง';
    return FLOW.filter(function (f) { return f.st === k; })[0] || null;
  }
  function isOwner(doc) { return ownerNames(doc).some(isMeName); }
  /* ลงข้อมูลย้อนหลัง — เฉพาะผู้ดูแลระบบ และเฉพาะตอนเอกสารยังเป็นร่าง
     ใช้กับเอกสารของภาคที่ผ่านไปแล้ว ซึ่งประธานสาขารับรองบนกระดาษไปก่อนหน้านี้
     ไม่ใช่ทางลัดของงานปกติ จึงจำกัดไว้ที่บทบาทเดียว และต้องบันทึกร่องรอยไว้เสมอ */
  function canBackdate(doc) {
    return me().role === 'admin' && s(doc.status) === 'ร่าง';
  }
  /* เอกสารฉบับนี้เคยถูกข้ามขั้นไหม — อ่านจากประวัติ ไม่ได้เก็บเป็นคอลัมน์แยก */
  function skippedSteps(doc) {
    return (readJSON(doc.approvals, []) || [])
      .filter(function (a) { return a && a.skip; })
      .map(function (a) { return (a.skip === 1 || a.skip === true) ? 'รอประธานสาขา' : s(a.skip); });
  }

  function canAct(doc, sub) {
    var f = stepOf(doc.status);
    if (!f) return false;
    if (isStaff()) return true;                     // งานวิชาการทำแทนได้ทุกขั้น
    if (f.owner) return isOwner(doc);               // ขั้นส่งตรวจ เป็นของผู้รับผิดชอบ
    if (f.st === 'รอประธานสาขา') {
      if (me().role !== 'deptHead') return false;
      var sb = sub || subjectsOf(doc.academic_year, doc.semester)
        .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0];
      return sameDept(sb);                          // ประธานสาขารับรองเฉพาะวิชาในสาขาตน
    }
    if (f.st === 'รอรองผู้อำนวยการ') return isFinalApprover();
    return false;
  }

  /* รหัสตรวจสอบเอกสาร — ใช้คู่กับข้อความรับรองแทนการแปะรูปลายเซ็น
     รูปลายเซ็นที่เก็บเป็นไฟล์ ใครเข้าถึงได้ก็นำไปแปะเอกสารอื่นได้ ปลอมง่ายกว่า */
  function verifyCode() {
    var out = '', pool = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (var i = 0; i < 12; i++) {
      if (i && i % 4 === 0) out += '-';
      out += pool.charAt(Math.floor(Math.random() * pool.length));
    }
    return out;
  }

  var SIGN_LABEL = { e: 'อนุมัติอิเล็กทรอนิกส์', paper: 'พิมพ์เซ็นกระดาษแล้วแนบสแกน' };

  function approvalBlock(doc) {
    var log = readJSON(doc.approvals, []) || [];
    var f = stepOf(doc.status);
    var done = s(doc.status) === 'อนุมัติ';

    var skipped = skippedSteps(doc);
    var ladder = FLOW.map(function (x, i) {
      var passed = log.some(function (a) { return s(a.from) === x.st && s(a.action) === 'approve'; });
      var skip = skipped.indexOf(x.st) > -1;
      var now = !done && f && f.st === x.st;
      var cls = passed ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
              : skip ? 'bg-amber-50 border-amber-300 text-amber-800'
              : now ? 'bg-primary border-primary text-white'
              : 'bg-gray-50 border-gray-200 text-gray-500';
      return '<div class="flex-1 min-w-[180px] border rounded-xl px-3 py-2 text-xs ' + cls + '">' +
        '<div class="font-semibold">' + (i + 1) + '. ' + esc(x.label) + '</div>' +
        (passed ? '<div class="mt-0.5">ผ่านแล้ว</div>'
         : skip ? '<div class="mt-0.5">ข้ามขั้นนี้ — ลงข้อมูลย้อนหลัง</div>'
         : now ? '<div class="mt-0.5">รออยู่ขั้นนี้</div>' : '') +
      '</div>';
    }).join('');

    var hist = log.length
      ? '<div class="mt-3"><h4 class="text-xs font-semibold text-gray-600 mb-1">ประวัติการดำเนินการ</h4>' +
        '<ul class="text-[11px] text-gray-600 space-y-1">' + log.slice().reverse().map(function (a) {
          return '<li>' +
            '<span class="font-medium">' + esc(a.by || '-') + '</span> · ' +
            esc(a.action === 'approve' ? 'อนุมัติ'
                : a.action === 'submit' ? (a.skip ? 'ส่งตรงถึงรองผู้อำนวยการ (ข้ามขั้นประธานสาขา)' : 'ส่งตรวจ')
                : 'ตีกลับ') +
            ' · ' + esc(String(a.at || '').slice(0, 16).replace('T', ' ')) +
            (a.sign ? ' · ' + esc(SIGN_LABEL[a.sign] || a.sign) : '') +
            (a.code ? ' · รหัส <span class="font-mono">' + esc(a.code) + '</span>' : '') +
            (a.note ? ' — ' + esc(a.note) : '') +
          '</li>';
        }).join('') + '</ul></div>'
      : '';

    var act = '';
    if (done) {
      act = '<div class="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">' +
        'อนุมัติครบทุกขั้นแล้ว เอกสารถูกล็อก แก้ไขไม่ได้ หากต้องแก้ ให้งานวิชาการเปิดฉบับใหม่ (issue ถัดไป)' +
        (isStaff() ? ' <button type="button" onclick="mkoReopen()" class="ml-2 underline">เปิดแก้เป็นฉบับใหม่</button>' : '') +
      '</div>';
    } else if (canAct(doc)) {
      var isFirst = f && f.st === 'ร่าง';
      act = '<div class="mt-3 flex flex-wrap items-center gap-2">' +
        (isFirst
          ? '<button type="button" onclick="mkoSubmit()" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">ส่งให้ประธานสาขาตรวจ</button>' +
            (canBackdate(doc)
              ? '<button type="button" onclick="mkoSubmitSkip()" class="px-4 py-2 rounded-xl border border-amber-400 text-amber-700 text-sm font-medium">ลงข้อมูลย้อนหลัง — ส่งตรงถึงรองผู้อำนวยการ</button>'
              : '')
          : '<button type="button" onclick="mkoApprove(\'e\')" class="px-4 py-2 rounded-xl bg-primary text-white text-sm font-medium">อนุมัติในระบบ</button>' +
            '<button type="button" onclick="mkoApprove(\'paper\')" class="px-4 py-2 rounded-xl border border-primary text-primary text-sm font-medium">อนุมัติ แล้วเซ็นกระดาษ</button>' +
            '<button type="button" onclick="mkoReject()" class="px-4 py-2 rounded-xl border border-rose-300 text-rose-600 text-sm">ตีกลับให้แก้</button>') +
      '</div>' +
      (isFirst
        ? (canBackdate(doc)
            ? '<p class="text-[11px] text-amber-700 mt-2">ปุ่มสีส้มใช้กับเอกสารของภาคที่ผ่านไปแล้ว ซึ่งประธานสาขารับรองบนกระดาษไปก่อนหน้านี้ ' +
              'ระบบจะบันทึกไว้ในประวัติและพิมพ์กำกับท้ายเอกสารว่าข้ามขั้นประธานสาขา เพื่อให้ตรวจสอบย้อนกลับได้</p>'
            : '')
        : '<p class="text-[11px] text-gray-500 mt-2">' +
        '“อนุมัติในระบบ” จะพิมพ์ข้อความรับรองพร้อมรหัสตรวจสอบลงท้ายเอกสาร ไม่แปะรูปลายเซ็น ' +
        'ส่วน “เซ็นกระดาษ” ใช้เมื่อหน่วยงานภายนอกขอลายเซ็นหมึกจริง แล้วค่อยแนบไฟล์สแกนกลับ</p>');
    } else {
      act = '<p class="text-[11px] text-gray-500 mt-3">ขั้นนี้รอ' +
        esc(f ? f.label : '-') + ' — บัญชีของคุณยังดำเนินการในขั้นนี้ไม่ได้</p>';
    }

    return '<div class="bg-white rounded-2xl border border-blue-100 p-4">' +
      '<h3 class="font-semibold text-sm mb-2">ขั้นอนุมัติ</h3>' +
      '<div class="flex flex-wrap gap-2">' + ladder + '</div>' + act + hist +
    '</div>';
  }

  async function logStep(doc, entry, patch, msg) {
    var log = readJSON(doc.approvals, []) || [];
    log.push(entry);
    await saveDoc(doc, Object.assign({ approvals: JSON.stringify(log) }, patch), msg);
  }

  /* ด่านตรวจก่อนส่ง ใช้ร่วมกันทั้งส่งตามลำดับและส่งแบบลงย้อนหลัง
     การลงย้อนหลังข้ามได้แค่ "ผู้รับรอง" ไม่ได้ข้าม "ความครบถ้วนของเอกสาร" */
  function submitGuard(doc) {
    var w = readJSON(doc.weights, blankWeights(s(doc.doc_type)));
    if (!w.clos || !w.clos.length) { toast('ยังไม่ได้ใส่ CLO — เติมก่อนส่งตรวจ', 'error'); return false; }
    var missing = (SECTIONS[s(doc.doc_type)] || []).filter(function (x) {
      if (x[0] === 's1' && !fieldsOf(doc.doc_type, 's1')) return false;   // หมวด 1 ของ มคอ.3/4 ดึงอัตโนมัติ
      return !secFilled(doc, x[0]);
    });
    if (missing.length) {
      toast('ยังไม่ได้กรอก ' + missing.length + ' หมวด : ' + missing[0][1] + (missing.length > 1 ? ' ฯลฯ' : ''), 'error');
      return false;
    }
    return true;
  }

  window.mkoSubmit = async function () {
    var doc = docById(state().open);
    if (!doc || !canAct(doc)) { toast('ไม่มีสิทธิ์ในขั้นนี้', 'error'); return; }
    if (!submitGuard(doc)) return;
    await logStep(doc,
      { at: new Date().toISOString(), by: me().name, role: me().role, action: 'submit', from: 'ร่าง' },
      { status: 'รอประธานสาขา' }, 'ส่งให้ประธานสาขาตรวจแล้ว');
  };

  /* ลงข้อมูลย้อนหลัง — ข้ามขั้นประธานสาขา ไปรอรองผู้อำนวยการด้านวิชาการเลย */
  window.mkoSubmitSkip = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    if (!canBackdate(doc)) { toast('เฉพาะผู้ดูแลระบบ และเฉพาะเอกสารที่ยังเป็นร่าง', 'error'); return; }
    if (!submitGuard(doc)) return;
    var ok = (typeof confirm !== 'function') || confirm(
      'ข้ามขั้นประธานสาขา แล้วส่งตรงถึงรองผู้อำนวยการด้านวิชาการ\n\n' +
      'ใช้กับเอกสารที่รับรองบนกระดาษไปแล้วเท่านั้น\n' +
      'ระบบจะบันทึกชื่อผู้ดำเนินการไว้ในประวัติ และพิมพ์กำกับท้ายเอกสารว่าข้ามขั้นนี้');
    if (!ok) return;
    await logStep(doc, {
      at: new Date().toISOString(), by: me().name, role: me().role,
      action: 'submit', from: 'ร่าง', skip: 'รอประธานสาขา', to: 'รอรองผู้อำนวยการ',
      note: 'ลงข้อมูลย้อนหลังโดยผู้ดูแลระบบ ข้ามขั้นประธานสาขา'
    }, { status: 'รอรองผู้อำนวยการ' }, 'ส่งตรงถึงรองผู้อำนวยการแล้ว');
  };

  window.mkoApprove = async function (mode) {
    var doc = docById(state().open);
    if (!doc || !canAct(doc)) { toast('ไม่มีสิทธิ์ในขั้นนี้', 'error'); return; }
    var f = stepOf(doc.status);
    if (!f) return;
    var entry = {
      at: new Date().toISOString(), by: me().name, role: me().role,
      action: 'approve', from: f.st, sign: (mode === 'paper' ? 'paper' : 'e')
    };
    if (entry.sign === 'e') entry.code = verifyCode();
    var patch = { status: f.next };
    /* อนุมัติครบแล้วเดินเลขฉบับเอกสาร ให้ตรงกับรหัสควบคุมมุมขวาล่างของแบบฟอร์ม
       ตอนนี้พิมพ์มือ จึงเป็นจุดที่ผิดง่ายที่สุดเวลางานประกันคุณภาพถามว่าใช้ฉบับไหน */
    await logStep(doc, entry, patch,
      f.next === 'อนุมัติ' ? 'อนุมัติเรียบร้อย เอกสารถูกล็อกแล้ว' : 'รับรองแล้ว ส่งต่อขั้นถัดไป');

    /* อนุมัติครบแล้ว ไปติ๊กหน้าติดตามการส่งให้ เจ้าหน้าที่จะได้ไม่ต้องไล่ติ๊กซ้ำ
       ติ๊กไม่สำเร็จไม่ให้ล้มการอนุมัติ แค่บอกให้ไปติ๊กเอง */
    if (f.next === 'อนุมัติ') {
      /* แช่แข็งเนื้อเอกสาร ณ วินาทีที่อนุมัติ เป็นหลักฐานที่ไม่เปลี่ยนตามการแก้ภายหลัง
         สร้างจากสำเนาที่รวมรายการอนุมัติล่าสุดไว้แล้ว ไม่ใช่ตัวที่ยังค้างในหน่วยความจำ */
      var frozen = Object.assign({}, doc, {
        status: 'อนุมัติ',
        approvals: JSON.stringify((readJSON(doc.approvals, []) || []).concat([entry]))
      });
      var html = snapshotOf(frozen);
      if (html) {
        await saveDoc(doc, { approved_snapshot: html, approved_at: entry.at }, '');
      } else {
        toast('อนุมัติแล้ว แต่เก็บฉบับอนุมัติไว้เป็นหลักฐานไม่สำเร็จ', 'error');
      }
      var okTrack = await syncTracking(doc);
      toast(okTrack
        ? 'ติ๊กหน้าติดตามการส่ง (แฟ้มรายวิชา) ให้แล้ว'
        : 'อนุมัติแล้ว แต่ติ๊กหน้าติดตามการส่งไม่สำเร็จ — ต้องไปติ๊กเอง', okTrack ? 'success' : 'error');
    }
  };

  window.mkoReject = async function () {
    var doc = docById(state().open);
    if (!doc || !canAct(doc)) { toast('ไม่มีสิทธิ์ในขั้นนี้', 'error'); return; }
    var note = s(window.prompt ? window.prompt('เหตุผลที่ตีกลับ (ผู้รับผิดชอบจะเห็นข้อความนี้)') : '');
    if (!note) { toast('ต้องระบุเหตุผล จึงจะตีกลับได้', 'error'); return; }
    var f = stepOf(doc.status);
    await logStep(doc,
      { at: new Date().toISOString(), by: me().name, role: me().role, action: 'reject', from: f ? f.st : '', note: note },
      { status: 'ตีกลับ' }, 'ตีกลับให้แก้แล้ว');
  };

  window.mkoReopen = async function () {
    var doc = docById(state().open);
    if (!doc || !isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var note = s(window.prompt ? window.prompt('เหตุผลที่เปิดแก้เป็นฉบับใหม่') : '');
    if (!note) { toast('ต้องระบุเหตุผล', 'error'); return; }
    await logStep(doc,
      { at: new Date().toISOString(), by: me().name, role: me().role, action: 'reject', from: 'อนุมัติ', note: 'เปิดแก้ : ' + note },
      { status: 'ร่าง', issue_no: String((parseInt(s(doc.issue_no), 10) || 1) + 1) },
      'เปิดแก้เป็นฉบับถัดไปแล้ว');
  };

  /* ================================================================
     ส่งออกเอกสาร
     PDF  : เปิดหน้าต่างใหม่แล้วสั่งพิมพ์ — วิธีเดียวกับใบระเบียนแสดงผลการเรียน
     Word : ดาวน์โหลดเป็นไฟล์ .doc ที่ Word เปิดได้ (HTML ห่อด้วยส่วนหัวของ Word)
     ================================================================ */
  /* แปลงค่าที่กรอกในหมวดหนึ่งเป็น HTML สำหรับไฟล์ Word/PDF
     ช่องที่เว้นว่างไม่ถูกพิมพ์ออกไป เอกสารจะได้ไม่เต็มไปด้วยหัวข้อเปล่า */
  /* จำนวนชั่วโมงต่อภาคการศึกษา — ฟอร์มกระดาษเป็นตารางสามคอลัมน์
     คอลัมน์หัวเป็นชื่อภาค แถวล่างเป็นจำนวนชั่วโมง ไม่ใช่รายการสามบรรทัด */
  var HOUR_COLS = [
    ['hr_t', 'ภาคทฤษฎี'],
    ['hr_p', 'ภาคทดลอง /<br>การฝึกในห้องปฏิบัติการ'],
    ['hr_s', 'การศึกษาด้วยตนเอง']
  ];
  function hoursTable(val) {
    var any = HOUR_COLS.some(function (c) { return s(val[c[0]]); });
    if (!any) return '';
    return '<table>' +
      '<tr>' + HOUR_COLS.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr>' +
      '<tr>' + HOUR_COLS.map(function (c) {
        var v = s(val[c[0]]);
        return '<td style="text-align:center">' + (v ? esc(v) + ' ชั่วโมง' : '') + '</td>';
      }).join('') + '</tr></table>';
  }

  function secExportHTML(doc, sec, skipKeys) {
    var skip = skipKeys || [];
    var defs = fieldsOf(doc.doc_type, sec);
    var legacy = s(secLegacy(doc, sec));
    /* หมวดที่ยังเก็บเป็นข้อความก้อนเดียว (ของเดิม) ต้องพิมพ์ออกไปด้วย ไม่ใช่ตกหล่น */
    var legacyHTML = legacy ? '<div style="white-space:pre-wrap">' + esc(legacy) + '</div>' : '';
    if (!defs) return legacyHTML;
    var val = secVal(doc, sec);
    var out = legacy ? [legacyHTML] : [];
    defs.forEach(function (f) {
      var v = val[f.k];
      if (skip.indexOf(f.k) > -1) return;             /* พิมพ์ไปแล้วในส่วนหัวของหมวด 1 */
      if (f.ty === 'W') {
        var wtab = weightTableHTML(doc);
        if (wtab) out.push('<p class="lv1 b">' + esc(f.l) + '</p>' + wtab);
        return;
      }
      if (f.ty === 'plan') {
        /* พิมพ์แยกหัวข้อตามภาคและห้อง ตรงกับแบบฟอร์มกระดาษ */
        var pdx = planData(doc, sec);
        var colsx = PLAN_COLS[s(doc.doc_type)] || PLAN_COLS['มคอ.3'];
        var any = '';
        ['theory', 'lab'].forEach(function (pp) {
          (pdx._rooms[pp] || []).forEach(function (rm) {
            var rr = (pdx[pp][rm] || []).filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
            if (!rr.length) return;
            any += '<p class="lv1 b">แผนการสอน' + esc(PART_LABEL[pp]) + ' (' + esc(rm) + ')</p>' +
              '<table class="wide"><tr>' + colsx.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' +
              rr.map(function (r) {
                return '<tr>' + colsx.map(function (_, i) {
                  return '<td style="white-space:pre-wrap">' + esc(s(r[i])) + '</td>';
                }).join('') + '</tr>';
              }).join('') + '</table>';
          });
        });
        if (any) out.push(any);
        return;
      }
      if (f.ty === 'h') {
        out.push('<p class="lv1 b">' + esc(f.l) + '</p>');
        /* ใต้หัวข้อ "จำนวนชั่วโมงที่ใช้ต่อภาคการศึกษา" พิมพ์เป็นตารางสามคอลัมน์ */
        if (f.k === 'h2' && sec === 's3') out.push(hoursTable(val));
        return;
      }
      /* สามช่องชั่วโมงพิมพ์รวมในตารางด้านบนแล้ว ไม่ต้องพิมพ์ซ้ำทีละบรรทัด */
      if (f.k === 'hr_t' || f.k === 'hr_p' || f.k === 'hr_s') return;
      if (f.ty === 'g') {
        var gt = gridText(v, f.g);
        if (gt) out.push('<p class="lv1 b">' + esc(f.l) + '</p><p class="lv2">' + esc(gt) + '</p>');
        return;
      }
      if (f.ty === 'tb') {
        /* ข้อมูลรูปใหม่ที่ค้างอยู่ต้องคลี่กลับเป็นแถวก่อน ไม่งั้นตารางหายไปจากไฟล์ที่พิมพ์ออก */
        var vrx = legacyRows(f.k, v) || v;
        var rows = Array.isArray(vrx) ? vrx.filter(function (r) { return (r || []).some(function (c) { return s(c); }); }) : [];
        if (!rows.length) return;
        out.push('<table' + ((f.cols || []).length > 5 ? ' class="wide"' : '') + '><tr>' +
          (f.cols || []).map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' +
          rows.map(function (r) {
            return '<tr>' + (f.cols || []).map(function (_, i) {
              return '<td style="white-space:pre-wrap">' + esc(s(r[i])) + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</table>');
        return;
      }
      if (f.ty === 'c') {
        var on = v && v.on ? '☑' : '☐';
        var d = v && s(v.d);
        out.push('<p class="lv2">' + on + ' ' + esc(f.l) + '</p>' + (d ? '<div class="pre">' + esc(d) + '</div>' : ''));
        return;
      }
      if (f.ty === 'r') {
        var pick = v && s(v.on);
        if (!pick && !(v && s(v.d))) return;
        out.push('<p class="lv1 b">' + esc(f.l) + '</p>' +
          (f.o || []).map(function (o) {
            return '<p class="lv2">' + (o === pick ? '☑' : '☐') + ' ' + esc(o) + '</p>';
          }).join('') +
          (v && s(v.d) ? '<div class="pre">' + esc(v.d) + '</div>' : ''));
        return;
      }
      if (!s(v)) return;
      out.push('<p style="font-weight:700;margin:8px 0 2px">' + esc(f.l) + '</p>' +
        '<div style="white-space:pre-wrap">' + esc(s(v)) + '</div>');
    });
    /* มีแต่หัวข้อ ไม่มีเนื้อหา = ยังไม่ได้กรอก อย่าพิมพ์หัวข้อลอย ๆ */
    if (!out.some(function (x) { return x.indexOf('class="lv1 b"') < 0 || x.indexOf('<table') > -1 || x.indexOf('class="pre"') > -1; })) return '';
    return out.join('');
  }

  /* ตารางเครื่องมือและน้ำหนัก — พิมพ์ตรงตำแหน่งที่แบบฟอร์มกำหนด คือในหมวดแผนการประเมิน */
  function weightTableHTML(doc) {
    var w = readJSON(doc.weights, blankWeights(s(doc.doc_type)));
    var wt = '';

    if (w.clos && w.clos.length) {
      if (w.kind === 'matrix') {
        wt = '<table class="wide"><tr><th>วิธีการประเมิน</th>' +
          w.clos.map(function (c) { return '<th>' + esc(c.code) + '</th>'; }).join('') +
          '<th>ร้อยละ</th><th>กำหนดส่ง</th><th>แบบประเมิน</th></tr>' +
          (w.tools || []).map(function (t) {
            var sum = (t.w || []).reduce(function (a, b) { return a + num(b); }, 0);
            return '<tr><td>' + esc(t.n) + '</td>' +
              w.clos.map(function (c, ci) { return '<td style="text-align:center">' + (num((t.w || [])[ci]) || '') + '</td>'; }).join('') +
              '<td style="text-align:center">' + sum + '</td><td>' + esc(t.due) + '</td><td>' + esc(t.fm) + '</td></tr>';
          }).join('') + '</table>';
      } else {
        var part = function (key, title, cols) {
          var arr = w[key] || [];
          return '<p class="lv2 b">' + esc(title) + '</p><table class="wide"><tr><th>CLO</th>' +
            cols.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') +
            '<th>รายละเอียด</th><th>กำหนดส่ง</th><th>แบบประเมิน</th></tr>' +
            w.clos.map(function (c, i) {
              var r = arr[i] || {};
              return '<tr><td>' + esc(c.code) + '</td>' +
                cols.map(function (cc) { return '<td style="text-align:center">' + (num(r[cc[0]]) || '') + '</td>'; }).join('') +
                '<td>' + esc(r.note) + '</td><td>' + esc(r.due) + '</td><td>' + esc(r.fm) + '</td></tr>';
            }).join('') + '</table>';
        };
        wt = part('theory', 'ภาคทฤษฎี', [['exam', 'สอบ %'], ['work', 'ชิ้นงาน %']]) +
             part('lab', 'ภาคทดลอง', [['work', 'ชิ้นงาน %']]);
      }
    }
    return wt;
  }

  /* 2026-05-30T09:00:00Z -> 30 พ.ค. 2569 09:00 น. */
  function thShort(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) return String(iso || '').slice(0, 16).replace('T', ' ');
    var TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    return parseInt(m[3], 10) + ' ' + (TH[parseInt(m[2], 10) - 1] || '') + ' ' +
      (parseInt(m[1], 10) + 543) + ' ' + m[4] + ':' + m[5] + ' น.';
  }

  function docHTML(doc, sub) {
    var docType = s(doc.doc_type);
    var secs = readJSON(doc.sections, {});
    var w = readJSON(doc.weights, blankWeights(docType));
    var log = readJSON(doc.approvals, []) || [];
    var cur = (get('curriculum') || []).filter(function (c) {
      return !s(doc.curriculum_year) || s(c.curriculum_year) === s(doc.curriculum_year);
    })[0] || {};

    var ctr = function (t, b) { return '<p class="ctr' + (b ? ' b' : '') + '">' + esc(t) + '</p>'; };

    var head =
      '<p class="ctr"><img class="seal" alt="" src="' + SEAL + '"></p>' +
      ctr(s(cur.faculty) || 'คณะพยาบาลศาสตร์', 1) +
      ctr(s(cur.institute) || 'สถาบันพระบรมราชชนก กระทรวงสาธารณสุข', 1) +
      ctr('หลักสูตรพยาบาลศาสตรบัณฑิต', 1) +
      ctr(s(cur.college) || 'วิทยาลัยพยาบาลบรมราชชนนี กรุงเทพ', 1) +
      '<p class="ctr" style="letter-spacing:.12em">* * * * * * * * * * * * * * * * * *</p>' +
      '<p class="ctr b" style="margin-top:8pt">' + esc(DOC_TITLE[docType] || docType) + '</p>' +
      ctr('ปีการศึกษา ' + s(doc.academic_year) + ' ภาคการศึกษาที่ ' + s(doc.semester));

    /* หมวดที่ 1 — เรียงหัวข้อ 1-9 ตามแบบฟอร์มกระดาษ ไม่ใช่สรุปรวมย่อหน้าเดียว
       ข้อ 1-2 ดึงจากทะเบียน ข้อที่เหลืออ่านจากช่องที่อาจารย์กรอกในหมวด 1 */
    var f1 = secVal(doc, 's1');
    var isField = !!fieldsOf(docType, 's1');
    var practicum = (docType === 'มคอ.4' || docType === 'มคอ.6');
    var L1 = function (t) { return '<p class="lv1 b">' + esc(t) + '</p>'; };
    /* หัวข้อกับค่าอยู่บรรทัดเดียวกัน ตามไฟล์ตัวอย่างของวิทยาลัย
       เช่น "5. ชั้นปีที่ 1 รุ่น 80 ห้องที่ AB จำนวน 150 คน" ไม่ใช่ขึ้นบรรทัดใหม่ */
    var L1v = function (t, v) {
      return '<p class="lv1"><b>' + esc(t) + '</b> ' + esc(s(v)) + '</p>';
    };
    var L2 = function (t, v) {
      return '<p class="lv2">' + (t ? '<b>' + esc(t) + '</b> ' : '') + esc(s(v)) + '</p>';
    };
    var personTable = function (key) {
      var def = (fieldsOf(docType, 's1') || []).filter(function (x) { return x.k === key; })[0];
      var cols = (def && def.cols) || T_PERSON;
      var rows = (Array.isArray(f1[key]) ? f1[key] : [])
        .filter(function (r) { return (r || []).some(function (c) { return s(c); }); });
      if (!rows.length) return '<p class="lv2" style="color:#666">—</p>';
      return '<table><tr>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr>' +
        rows.map(function (r) {
          return '<tr>' + cols.map(function (_, i) { return '<td>' + esc(s(r[i])) + '</td>'; }).join('') + '</tr>';
        }).join('') + '</table>';
    };
    var n = 0, info = '<p class="ctr b" style="margin-top:12pt">หมวดที่ 1 ข้อมูลทั่วไป</p>';
    info +=
      L1(++n + '. รหัสและชื่อรายวิชา') +
      L2('รหัสวิชา', doc.subject_code) +
      L2('ชื่อรายวิชา (ภาษาไทย)', doc.subject_name) +
      L2('ชื่อรายวิชา (ภาษาอังกฤษ)', sub.subject_name_en) +
      L1(++n + '. จำนวนหน่วยกิต') +
      '<p class="lv2">' + esc(s(sub.credits)) + ' หน่วยกิต ' +
        esc(s(sub.credits) + '(' + s(sub.hours_theory) + '-' + s(sub.hours_lab) + '-' + s(sub.hours_self) + ')') + '</p>';
    if (isField) {
      info +=
        L1(++n + '. ' + (practicum ? 'หลักสูตรและประเภทของรายวิชา' : 'ประเภทของรายวิชา')) +
        L2('หลักสูตร', f1.program) +
        L2('ประเภทของรายวิชา', f1.cat) +
        L1(++n + '. อาจารย์ผู้รับผิดชอบรายวิชาและอาจารย์ผู้สอน') +
        '<p class="lv2 b">' + esc(n + '.1 อาจารย์ผู้รับผิดชอบ' + (practicum ? 'วิชา' : 'รายวิชา')) + '</p>' +
        personTable('coord') +
        '<p class="lv2 b">' + esc(n + '.2 อาจารย์ผู้สอน' + (practicum ? 'ภาคปฏิบัติ' : '')) + '</p>' +
        personTable('teach') +
        /* มคอ.3 ตามไฟล์ตัวอย่างขึ้นต้นด้วยตัวเลขแล้วต่อด้วยชั้นปีเลย
           ส่วน มคอ.4/6 แบบฟอร์มมีคำว่า "นักศึกษา" นำหน้า และมีย่อหน้าบรรยายต่อท้าย */
        L1v(++n + '.' + (practicum ? ' นักศึกษา' : ''), stuLine(f1)) +
        (practicum && s(f1.stu) ? '<div class="pre">' + esc(s(f1.stu)) + '</div>' : '') +
        L1v(++n + '. รายวิชาที่ต้องเรียนมาก่อน (Pre-requisites)', s(f1.pre) || 'ไม่มี') +
        L1v(++n + '. รายวิชาที่ต้องเรียนพร้อมกัน (Co-requisites)', s(f1.co) || 'ไม่มี');
      /* สถานที่เรียนเป็นตารางแล้ว เรียนหลายที่ก็พิมพ์ออกหลายบรรทัด
         ข้อมูลเก่าที่เคยเก็บเป็นข้อความเดียวในช่อง room ยังพิมพ์ออกได้ */
      var rms = Array.isArray(f1.rooms)
        ? f1.rooms.filter(function (r) { return s((r || [])[0]); }) : [];
      if (rms.length || s(f1.room)) {
        var head8 = ++n + '. ' + (practicum ? 'แหล่งฝึกปฏิบัติ' : 'สถานที่เรียน');
        if (rms.length) {
          /* แห่งแรกอยู่บรรทัดเดียวกับหัวข้อ ที่เหลือขึ้นบรรทัดใหม่ย่อหน้า */
          info += L1v(head8, s(rms[0][0]) + (s(rms[0][1]) ? ' — ' + s(rms[0][1]) : ''));
          rms.slice(1).forEach(function (r) {
            info += '<p class="lv2">' + esc(s(r[0])) + (s(r[1]) ? ' — ' + esc(s(r[1])) : '') + '</p>';
          });
        } else {
          info += L1v(head8, s(f1.room));
        }
      }
      info += L1v(++n + '. วันที่จัดทำหรือปรับปรุงรายละเอียดของรายวิชาครั้งล่าสุด', s(f1.date));
    } else {
      info +=
        L1v(++n + '. ชั้นปี / รุ่น', s(doc.year_level) + ' / ' + s(doc.batch)) +
        L1v(++n + '. อาจารย์ผู้รับผิดชอบรายวิชา', ownerNames(doc).join(', '));
    }


    var body = (SECTIONS[docType] || []).map(function (x) {
      if (x[0] === 's1') return isField ? secExportHTML(doc, 's1', ['program', 'cat', 'h41', 'coord', 'h42', 'teach', 'stu', 'stug', 'pre', 'co', 'h8', 'rooms', 'room', 'date']) : '';
      var inner = secExportHTML(doc, x[0]);
      return '<p class="sec">' + esc(x[1]) + '</p>' +
        (inner || '<p style="color:#666">— ยังไม่ได้กรอก —</p>');
    }).join('');

    var wt = '';   /* ตารางน้ำหนักพิมพ์อยู่ในหมวดของมันเอง ผ่าน secExportHTML */

    /* ท้ายเอกสาร — บล็อกลงชื่อสามขั้นตามแบบฟอร์มกระดาษ
       ขั้นที่อนุมัติในระบบแล้ว พิมพ์ชื่อพร้อมรหัสตรวจสอบแทนเส้นประ ไม่แปะรูปลายเซ็น
       ขั้นที่เลือก "เซ็นกระดาษ" และขั้นที่ยังไม่อนุมัติ เว้นเส้นประไว้ให้เซ็นจริง */
    var ROLE_LABEL = {
      'ร่าง': (docType === 'มคอ.5' || docType === 'มคอ.6') ? 'อาจารย์ผู้ประสานงานรายวิชา' : 'อาจารย์ผู้รับผิดชอบรายวิชา',
      'รอประธานสาขา': 'ประธานสาขาวิชา',
      'รอรองผู้อำนวยการ': 'รองผู้อำนวยการด้านวิชาการ'
    };
    var thDate = function (iso) {
      var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return { d: '', mo: '', y: '' };
      var TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
      return { d: String(parseInt(m[3], 10)), mo: TH[parseInt(m[2], 10) - 1] || '', y: String(parseInt(m[1], 10) + 543).slice(-2) };
    };
    var owners = ownerNames(doc);
    var signs = '<div class="sign">' + FLOW.map(function (x) {
      var a = log.filter(function (e) {
        return e.action === (x.st === 'ร่าง' ? 'submit' : 'approve') && s(e.from) === x.st && !e.skip;
      }).pop();
      var label = ROLE_LABEL[x.st] || x.label;
      var who = a ? s(a.by) : (x.st === 'ร่าง' ? owners.join(', ') : '');
      var skipped = skippedSteps(doc).indexOf(x.st) > -1;
      /* ขั้นที่ถูกข้ามเพราะลงข้อมูลย้อนหลัง ไม่พิมพ์ชื่อใครมาแทน */
      var line = (a && a.sign === 'e')
        ? '<span style="font-weight:700">' + esc(who) + '</span>'
        : '....................................................';
      var d = thDate(a && a.at);
      return '<div style="margin-top:20pt">' +
        '<p style="margin-left:2.5cm;white-space:nowrap">ลงชื่อ ' + line +
          ' <span style="font-size:14pt">(' + esc(label) + ')</span></p>' +
        '<p style="margin-left:3.6cm">( ' + (who ? esc(who) : '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;') + ' )</p>' +
        (a && a.sign === 'e'
          ? '<p style="margin-left:3.6cm;font-size:12pt">อนุมัติอิเล็กทรอนิกส์โดย ' + esc(who) + ' · รหัสตรวจสอบ ' +
            '<span style="font-family:monospace">' + esc(a.code || '-') + '</span></p>'
          : '') +
        (skipped
          ? '<p style="margin-left:3.6cm;font-size:12pt;color:#7c2d12">— ข้ามขั้นนี้ในระบบ ดูหมายเหตุการลงข้อมูลย้อนหลัง —</p>'
          : '<p style="margin-left:3.6cm">วันที่ ' + (d.d ? esc(d.d) : '..........') + ' / ' +
            (d.mo ? esc(d.mo) : '..........') + ' / ' + (d.y ? esc(d.y) : '..........') + '</p>') +
      '</div>';
    }).join('') + '</div>';

    /* ข้ามขั้นไหนไป ต้องเห็นบนกระดาษด้วย ไม่ใช่เห็นแต่ในระบบ */
    var SKIP_LABEL = {
      'รอประธานสาขา': 'ประธานสาขารับรอง',
      'รอรองผู้อำนวยการ': 'รองผู้อำนวยการด้านวิชาการอนุมัติ'
    };
    var skipNote = (log.filter(function (a) { return a && a.skip; })).map(function (a) {
      var st2 = (a.skip === 1 || a.skip === true) ? 'รอประธานสาขา' : s(a.skip);
      return '<div class="note">' +
        '<b>หมายเหตุ การลงข้อมูลย้อนหลัง</b><br>' +
        'เอกสารฉบับนี้บันทึกเข้าระบบย้อนหลังโดย ' + esc(a.by || '-') +
        ' เมื่อ ' + esc(thShort(a.at)) + ' ' +
        'โดยข้ามขั้น “' + esc(SKIP_LABEL[st2] || st2) + '” ในระบบ' +
        (s(a.to) ? ' และส่งตรงไปยังขั้น “' + esc(SKIP_LABEL[s(a.to)] || s(a.to)) + '”' : '') + '<br>' +
        'การรับรองในขั้นที่ข้ามไป อยู่ในเอกสารกระดาษฉบับเดิม' +
      '</div>';
    }).join('');

    /* ท้ายกระดาษสองชุด
       1) .pagefoot ตรึงล่างทุกหน้าตอนพิมพ์ (ซ่อนบนหน้าจอ) — ช่องกลางเป็นเลขหน้า
          ใน Word ใส่ฟิลด์ PAGE/NUMPAGES ให้ Word เติมเลขเอง
          ใน PDF ของเบราว์เซอร์ใส่เลขเองไม่ได้ จึงเว้นช่องกลางไว้
       2) .foot ท้ายเอกสารบนหน้าจอ เพื่อให้ดูตัวอย่างก่อนพิมพ์ได้ */
    var fL = 'BCN, Bangkok';
    var fR = esc(s(doc.doc_code) || '') + ' issue ' + esc(s(doc.issue_no) || '1');
    /* ช่องกลางเว้นว่างไว้ก่อน ไฟล์ Word จะถูกแทนที่ด้วยฟิลด์เลขหน้าของ Word เอง
       (ดู mkoExportWord) ส่วน PDF ของเบราว์เซอร์ใส่เลขหน้าเองไม่ได้ จึงปล่อยว่าง
       ไม่ใส่ขีดคาไว้ เพราะจะกลายเป็นขีดลอย ๆ กลางท้ายกระดาษทุกหน้า */
    var pageNo = '<span class="pageno"></span>';
    var footer =
      /* มีชุดเดียว คือชุดที่ตรึงล่างทุกหน้า
         ถ้าใส่ก้อนท้ายเอกสารซ้ำอีกชุด หน้าสุดท้ายจะมีท้ายกระดาษสองอัน */
      '<div class="pagefoot"><div class="foot">' +
        '<span>' + fL + '</span><span>' + pageNo + '</span><span>' + fR + '</span>' +
      '</div></div>';

    return head + info + body + wt + skipNote + signs + footer;
  }

  function exportDoc(doc) {
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    return docHTML(doc, sub);
  }

  /* ตราสัญลักษณ์สถาบันพระบรมราชชนก กลางหัวเอกสาร
     ฝังเป็น data URI ไม่ใช่ลิงก์ เพราะไฟล์ Word และเครื่องที่ไม่มีเน็ตต้องเห็นรูปด้วย
     ย่อเหลือกว้าง 140 จุด 64 สี ประมาณ 12 KB ต่อหนึ่งไฟล์ที่ส่งออก */
  var SEAL = 'data:image/png;base64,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';

  /* หน้าตาเอกสารให้ตรงกับแบบฟอร์มกระดาษของวิทยาลัย
     TH Sarabun New เป็นฟอนต์ราชการ ถ้าเครื่องไม่มีจะตกไปใช้ Sarabun จากเว็บ
     ขนาด 16pt ระยะขอบ 2.5 ซม. ตามระเบียบงานสารบรรณ */
  var DOC_CSS = "@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;600;700&display=swap');" +
    "*{font-family:'TH SarabunPSK','TH Sarabun New','THSarabunNew','Sarabun',sans-serif;box-sizing:border-box}" +
    "body{margin:0;font-size:16pt;line-height:1.35;color:#000}" +
    "p{margin:0 0 4pt}" +
    ".ctr{text-align:center}" +
    ".seal{width:2.2cm;height:auto;margin:0 auto 4pt}" +
    ".b{font-weight:700}" +
    ".sec{text-align:center;font-weight:700;margin:14pt 0 6pt}" +
    ".lv1{margin:6pt 0 2pt}" +
    ".lv2{margin:2pt 0 2pt 1.2cm}" +
    ".lv3{margin:2pt 0 2pt 2.0cm}" +
    ".pre{white-space:pre-wrap;margin:0 0 4pt 1.2cm}" +
    /* ขนาดตัวอักษรในตารางใกล้เคียงเนื้อความ และหัวตารางพื้นขาว ตามแบบฟอร์มกระดาษ
       ของเดิมใช้ 14pt/12pt กับพื้นเทา ซึ่งต่างจากไฟล์ตัวอย่างชัดเจน */
    "table{border-collapse:collapse;width:100%;font-size:16pt;margin:4pt 0 8pt}" +
    "th,td{border:1px solid #000;padding:3pt 5pt;vertical-align:top}" +
    "th{background:#fff;text-align:center;font-weight:700}" +
    "table.wide{font-size:14pt}" +
    ".sign{margin-top:24pt;page-break-inside:avoid}" +
    ".sign p{margin:0 0 2pt}" +
    ".note{border:1px solid #b45309;padding:4pt 6pt;font-size:14pt;color:#7c2d12;margin-top:14pt}" +
    /* ท้ายกระดาษ — ตรึงไว้ล่างสุดของทุกหน้าที่พิมพ์ ตามแบบฟอร์มกระดาษ
         ซ้าย  BCN, Bangkok
         กลาง  เลขหน้า (Word เติมเลขให้เอง ส่วน PDF ใช้ของเบราว์เซอร์)
         ขวา   รหัสเอกสาร issue
       เว้นที่ว่างท้ายหน้าไว้ด้วย padding-bottom ของ body ไม่งั้นเนื้อหาจะทับ */
    ".foot{border-top:1px solid #000;padding-top:2pt;font-size:14pt;" +
      "display:flex;justify-content:space-between}" +
    ".pagefoot{position:fixed;left:0;right:0;bottom:0}" +
    ".pageno{white-space:nowrap}" +
    "tr{page-break-inside:avoid}" +
    "thead{display:table-header-group}" +
    "@media screen{.pagefoot{display:none}}" +
    "@media print{@page{size:A4;margin:2cm 2cm 2cm 2.5cm}body{font-size:16pt;padding-bottom:1.2cm}}";

  /* ================================================================
     หลักฐานฉบับอนุมัติ
       1) ตอนอนุมัติครบ ระบบ "แช่แข็ง" เนื้อเอกสาร ณ วินาทีนั้นเก็บไว้
          เพราะสิ่งที่ผู้ประเมินต้องการคือ "ฉบับที่อนุมัติพูดว่าอะไร"
          ไม่ใช่สิ่งที่เอกสารพูดวันนี้ ถ้ามีใครแก้ทีหลัง หลักฐานต้องไม่เปลี่ยนตาม
          เก็บเป็น HTML ไม่ใช่ PDF เพราะเล็กกว่ามาก (หลักสิบ KB ต่อฉบับ)
          และ Supabase ของวิทยาลัยมีพื้นที่จำกัด
       2) ฉบับที่พิมพ์ออกไปเซ็นกระดาษ แนบไฟล์สแกนกลับได้
          เก็บใน Supabase Storage ถังปิด เปิดด้วยลิงก์ชั่วคราวอายุ 1 ชั่วโมง
          ไม่วางไฟล์ไว้ในโฟลเดอร์ของเว็บ เพราะลายเซ็นเป็นข้อมูลส่วนบุคคล
     ================================================================ */

  function hasSnapshot(doc) { return !!s(doc && doc.approved_snapshot); }
  function scanLink(doc) { return s(doc && doc.sign_scan); }

  /* กล่องหลักฐาน — แสดงใต้แถบส่งออกเอกสาร */
  /* แสดงกล่องนี้เสมอ ไม่ซ่อนตามสถานะ เพื่อให้ผู้ใช้เห็นว่าระบบเก็บหลักฐานและแนบสแกนได้ */
  function evidenceBox(doc) {
    var snap = hasSnapshot(doc);
    var link = scanLink(doc);
    var paper = (readJSON(doc.approvals, []) || []).some(function (a) { return a.sign === 'paper'; });
    var draft = s(doc.status) === 'ร่าง';
    var canAttach = (isStaff() || canAct(doc) || paper) && !draft;
    var attachWhy = draft ? 'ส่งตรวจก่อน จึงจะแนบไฟล์สแกนได้' : 'บทบาทของคุณแนบไฟล์ในเอกสารฉบับนี้ไม่ได้';

    var rows = '';
    if (snap) {
      rows += '<div class="flex flex-wrap items-center gap-2 mt-2">' +
        '<span class="px-2 py-0.5 rounded-full text-[11px] bg-emerald-50 text-emerald-700">เก็บฉบับอนุมัติไว้แล้ว</span>' +
        '<span class="text-[11px] text-gray-500">เมื่อ ' + esc(thShort(doc.approved_at)) + '</span>' +
        '<button type="button" onclick="mkoExportPdf(1)" class="px-3 py-1.5 rounded-xl border border-primary text-primary text-xs font-medium">เปิดฉบับอนุมัติ</button>' +
        '<button type="button" onclick="mkoExportWord(1)" class="px-3 py-1.5 rounded-xl border border-gray-300 text-gray-700 text-xs">ดาวน์โหลดฉบับอนุมัติเป็น Word</button>' +
      '</div>' +
      '<p class="text-[11px] text-gray-500 mt-1">ฉบับนี้ถูกแช่แข็งไว้ตั้งแต่วันอนุมัติ ถึงจะมีการเปิดแก้เป็นฉบับใหม่ ข้อความในนี้ก็ไม่เปลี่ยนตาม</p>';
    } else {
      rows += '<div class="flex flex-wrap items-center gap-2 mt-2">' +
        actBtn({ label: 'เก็บฉบับนี้ไว้เป็นหลักฐาน', go: 'mkoSnapshotNow()', kind: 'ghost',
                 on: isStaff() && s(doc.status) === 'อนุมัติ',
                 why: s(doc.status) !== 'อนุมัติ'
                   ? 'ระบบจะเก็บให้เองเมื่ออนุมัติครบทุกขั้น'
                   : 'เฉพาะงานวิชาการเท่านั้น' }) +
      '</div>' +
      '<p class="text-[11px] text-gray-500 mt-1">เมื่ออนุมัติครบ ระบบจะแช่แข็งเนื้อเอกสารเก็บไว้ให้เอง ' +
        'ปุ่มนี้มีไว้เผื่อเอกสารที่อนุมัติไปก่อนระบบจะเริ่มเก็บ</p>';
    }

    if (link) {
      rows += '<div class="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-gray-100">' +
        '<span class="px-2 py-0.5 rounded-full text-[11px] bg-sky-50 text-sky-700">มีไฟล์สแกนลายเซ็นแนบอยู่</span>' +
        '<button type="button" onclick="mkoScanOpen()" class="px-3 py-1.5 rounded-xl border border-primary text-primary text-xs font-medium">เปิดไฟล์สแกน</button>' +
        (isStaff() ? '<button type="button" onclick="mkoScanDel()" class="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-700 text-xs">ลบไฟล์สแกน</button>' : '') +
      '</div>' +
      '<p class="text-[11px] text-gray-500 mt-1">เปิดผ่านลิงก์ชั่วคราวอายุ 1 ชั่วโมง คนที่ไม่ได้ล็อกอินเปิดไม่ได้</p>';
    }

    rows += '<div class="mt-3 pt-3 border-t border-gray-100">' +
      '<label class="text-xs font-medium text-gray-700 block mb-1">' +
        (link ? 'เปลี่ยนไฟล์สแกนลายเซ็น' : 'แนบไฟล์สแกนลายเซ็น (เมื่อพิมพ์ออกไปเซ็นกระดาษ)') + '</label>' +
      '<div class="flex flex-wrap items-center gap-2">' +
        (canAttach ? '<input type="file" id="mkoScanFile" accept="application/pdf" class="text-xs">' : '') +
        actBtn({ label: 'อัปโหลด', go: 'mkoScanUp()', on: canAttach, kind: 'ghost', why: attachWhy }) +
      '</div>' +
      '<p class="text-[11px] text-gray-500 mt-1">เฉพาะไฟล์ PDF ไม่เกิน 20 MB · เก็บในที่เก็บไฟล์ปิดของระบบ ' +
        'ไม่ได้วางไว้ในโฟลเดอร์ของเว็บ</p>' +
    '</div>';

    return '<div class="bg-white rounded-2xl border border-blue-100 p-4">' +
      '<h3 class="font-semibold text-sm">หลักฐานฉบับอนุมัติ</h3>' + rows + '</div>';
  }

  /* แช่แข็งเนื้อเอกสาร — รับ doc ที่รวมรายการอนุมัติล่าสุดไว้แล้ว */
  function snapshotOf(doc) {
    var sub = subjectsOf(doc.academic_year, doc.semester)
      .filter(function (x) { return s(x.subject_code) === s(doc.subject_code); })[0] || {};
    try { return docHTML(doc, sub); } catch (e) { return ''; }
  }

  window.mkoSnapshotNow = async function () {
    var doc = docById(state().open);
    if (!doc || !isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var html = snapshotOf(doc);
    if (!html) { toast('สร้างฉบับแช่แข็งไม่สำเร็จ', 'error'); return; }
    await saveDoc(doc, {
      approved_snapshot: html,
      approved_at: new Date().toISOString(),
      approved_snapshot_note: 'เก็บย้อนหลังโดย ' + me().name
    }, 'เก็บฉบับปัจจุบันไว้เป็นหลักฐานแล้ว');
  };

  window.mkoScanUp = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    var el = document.getElementById('mkoScanFile');
    var file = el && el.files && el.files[0];
    if (!file) { toast('ยังไม่ได้เลือกไฟล์', 'error'); return; }
    toast('กำลังอัปโหลด…', 'info');
    var up = await GSheetDB.uploadFile('course_spec', s(doc.__rowIndex), file);
    if (!up || !up.isOk) { toast((up && up.error) || 'อัปโหลดไม่สำเร็จ', 'error'); return; }
    var log = readJSON(doc.approvals, []) || [];
    log.push({
      at: new Date().toISOString(), by: me().name, role: me().role,
      action: 'scan', note: 'แนบไฟล์สแกนลายเซ็น'
    });
    await saveDoc(doc, { sign_scan: up.link, approvals: JSON.stringify(log) }, 'แนบไฟล์สแกนแล้ว');
  };

  window.mkoScanOpen = async function () {
    var doc = docById(state().open);
    if (!doc) return;
    var r = await GSheetDB.fileUrl(scanLink(doc));
    if (!r || !r.isOk) { toast((r && r.error) || 'เปิดไฟล์ไม่สำเร็จ', 'error'); return; }
    if (window.open) window.open(r.url, '_blank');
  };

  window.mkoScanDel = async function () {
    var doc = docById(state().open);
    if (!doc || !isStaff()) { toast('เฉพาะงานวิชาการเท่านั้น', 'error'); return; }
    var ok = (typeof confirm !== 'function') || confirm('ลบไฟล์สแกนลายเซ็นของเอกสารฉบับนี้');
    if (!ok) return;
    try { await GSheetDB.deleteFile(scanLink(doc)); } catch (e) { /* ไม่มีไฟล์ก็ไม่เป็นไร */ }
    await saveDoc(doc, { sign_scan: '' }, 'ลบไฟล์สแกนแล้ว');
  };

  /* เนื้อเอกสารที่จะส่งออก — frozen=1 คือฉบับที่แช่แข็งไว้ตอนอนุมัติ */
  function exportBody(doc, frozen) {
    if (frozen && hasSnapshot(doc)) {
      return '<div class="note">ฉบับที่อนุมัติเมื่อ ' + esc(thShort(doc.approved_at)) +
        ' — เนื้อหาตรงตามวันที่อนุมัติ ไม่รวมการแก้ไขภายหลัง</div>' + s(doc.approved_snapshot);
    }
    return exportDoc(doc);
  }

  window.mkoExportPdf = function (frozen) {
    var doc = docById(state().open);
    if (!doc) return;
    var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>' +
      esc(s(doc.doc_type) + ' ' + s(doc.subject_code)) + '</title><style>' + DOC_CSS + '</style></head><body>' +
      exportBody(doc, frozen) + '<script>window.onload=function(){window.print()}<\/script></body></html>';
    var win = window.open('', '_blank');
    if (!win) { toast('เบราว์เซอร์บล็อกหน้าต่างใหม่ — อนุญาต Popup ก่อนจึงจะพิมพ์ PDF ได้', 'error'); return; }
    win.document.write(html);
    win.document.close();
  };

  window.mkoExportWord = function (frozen) {
    var doc = docById(state().open);
    if (!doc) return;
    /* .doc ที่เป็น HTML ห่อด้วยส่วนหัวของ Word — เปิดใน Word ได้และแก้ต่อได้
       ไม่ใช้ .docx จริงเพราะต้องพึ่งไลบรารีภายนอก ซึ่งระบบนี้ไม่ได้โหลดไว้ */
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"><title>' + esc(s(doc.doc_type)) + '</title>' +
      '<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->' +
      '<style>' + DOC_CSS + '</style></head><body>' +
      /* เติมฟิลด์เลขหน้าของ Word ลงช่องกลางท้ายกระดาษ
         Word แทนค่า PAGE และ NUMPAGES ให้เอง จึงได้ "3 – 22" ทุกหน้าเหมือนฟอร์มกระดาษ */
      exportBody(doc, frozen).replace('<span class="pageno"></span>',
        '<span style="mso-field-code:PAGE"></span> – <span style="mso-field-code:NUMPAGES"></span>') +
      '</body></html>';
    try {
      var blob = new Blob(['﻿', html], { type: 'application/msword' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = s(doc.doc_type).replace(/\./g, '') + '_' + s(doc.subject_code).replace(/\s+/g, '') + '_' +
        s(doc.academic_year) + '_' + s(doc.semester) + (frozen ? '_ฉบับอนุมัติ' : '') + '.doc';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
      toast('ดาวน์โหลดไฟล์ Word แล้ว', 'success');
    } catch (e) {
      toast('ดาวน์โหลดไม่สำเร็จ : ' + (e && e.message), 'error');
    }
  };

  /* ---------------- ต่อเข้ากับระบบเดิม ---------------- */
  (function () {
    var orig = window.getPageContent;
    if (typeof orig !== 'function') return;
    window.getPageContent = function (page) {
      if (page === 'courseSpec') {
        var st = state();
        return st.open ? window.courseSpecEditor(st.open) : window.courseSpecPage();
      }
      return orig.apply(this, arguments);
    };
  })();

  /* ============================================================
     API : รายชื่ออาจารย์จาก หมวดที่ 1 ของ มคอ.
     ------------------------------------------------------------
     ใช้โดยระบบประเมินผลรายวิชา (eval.js) เพื่อดึงรายชื่อ
     4.1 อาจารย์ผู้รับผิดชอบรายวิชา และ 4.2 อาจารย์ผู้สอน / อาจารย์พิเศษ
     มาเป็นรายชื่อผู้ถูกประเมิน โดยไม่ต้องพิมพ์ชื่ออีกรอบ
     เอกสารที่ "อนุมัติ" แล้วมาก่อน เพราะรายชื่อนิ่งแล้ว
     ============================================================ */
  function teacherList(code, year, sem) {
    var RANK = { 'อนุมัติ': 0, 'รองผู้อำนวยการด้านวิชาการ': 1, 'รอประธานสาขา': 2, 'ร่าง': 3 };
    var docs = docsOf(code, year, sem).slice().sort(function (a, b) {
      var ra = RANK[s(a.status)], rb = RANK[s(b.status)];
      if (ra === undefined) ra = 9;
      if (rb === undefined) rb = 9;
      if (ra !== rb) return ra - rb;
      return s(b.updated_at).localeCompare(s(a.updated_at));
    });
    var seen = {}, out = [];
    docs.forEach(function (doc) {
      var v = secVal(doc, 's1');
      [['coord', 'อาจารย์ผู้รับผิดชอบรายวิชา'], ['teach', 'อาจารย์ผู้สอน']].forEach(function (p) {
        var rows = v[p[0]];
        if (!Array.isArray(rows)) return;
        rows.forEach(function (r) {
          if (!Array.isArray(r)) return;
          var n = s(r[0]);
          if (!n) return;
          var key = n.replace(/\s+/g, ' ');
          if (seen[key]) return;
          seen[key] = 1;
          out.push({
            name: key, role: p[1],
            qual: s(r[1]), email: s(r[2]), phone: s(r[3]), note: s(r[4]),
            doc_type: s(doc.doc_type), status: s(doc.status)
          });
        });
      });
    });
    return out;
  }
  /* ระบบอื่นเรียกผ่าน window โดยตรง ไม่ต้องผูกกับ window.MKO */
  window.mkoTeacherList = teacherList;

  /* ============================================================
     คงข้อมูลที่กรอกค้างไว้ เมื่อเผลอกดเมนูหลักอื่น
     ------------------------------------------------------------
     navigateTo() ใน app.js เป็นทางผ่านเดียวของการเปลี่ยนเมนู
     จึงห่อไว้ให้เก็บข้อมูลในหมวดที่กำลังกรอกลงฐานข้อมูลก่อน
     collectFields() อ่าน DOM แบบ synchronous จึงเก็บค่าครบก่อน DOM ถูกทิ้ง
     แล้วเปลี่ยนหน้าได้เลย ไม่ต้องหน่งรอการเขียนฐานข้อมูล
     ============================================================ */
  (function hookNavigate() {
    var orig = window.navigateTo;
    if (typeof orig !== 'function' || orig.__mkoKeep) return;
    var wrap = function (page) {
      var A = app(), st = A && A._mko;
      if (st && st.open) {
        try { var p = keepDraft(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
        /* ไปเมนู มคอ. คนละชนิด หรือเมนูอื่นนอกโมดูล จึงปิดเอกสารที่เปิดอยู่
           ข้อมูลไม่หาย เพราะถูกเก็บลงฐานข้อมูลแล้ว เปิดเอกสารเดิมซ้ำก็เห็นครบ */
        var dt = viewDocType(page), doc = docById(st.open);
        if (!dt || !doc || s(doc.doc_type) !== dt) st.open = null;
      }
      return orig.apply(this, arguments);
    };
    wrap.__mkoKeep = true;
    window.navigateTo = wrap;
  })();

  /* เปิดให้เทสต์และส่วนอื่นเรียกใช้ตรรกะเดียวกันได้ ไม่ต้องก๊อปสูตรไปอีกชุด */
  window.MKO = {
    kindOf: kindOf,
    creditSplit: creditSplit,
    cloTotals: cloTotals,
    weightCheck: weightCheck,
    passRatioOf: passRatioOf,
    defaultPassRatio: defaultPassRatio,
    pushGuard: pushGuard,
    readJSON: readJSON,
    blankWeights: blankWeights,
    cloCodeOut: cloCodeOut,
    ploCodeOut: ploCodeOut,
    ploRowsFrom: ploRowsFrom,
    PLO_MAX: PLO_MAX,
    PLO_PASS: PLO_PASS,
    FLOW: FLOW,
    stepOf: stepOf,
    canAct: canAct,
    isOwner: isOwner,
    verifyCode: verifyCode,
    docHTML: docHTML,
    DOC_CSS: DOC_CSS,
    autoKeys: autoKeys,
    secFilled: secFilled,
    viewHasSubject: viewHasSubject,
    copyFromSpec: copyFromSpec,
    wayMap: wayMap,
    cloKey: cloKey,
    priorDocs: priorDocs,
    nameList: nameList,
    teacherList: teacherList,
    ownerNames: ownerNames,
    trackRowOf: trackRowOf,
    hasSnapshot: hasSnapshot,
    exportBody: exportBody,
    syncTracking: syncTracking,
    scoredCount: scoredCount,
    copyableSections: copyableSections,
    autoValues: autoValues,
    SECTIONS: SECTIONS,
    DOC_TITLE: DOC_TITLE,
    SPEC_OF: SPEC_OF,
    REPORT_OF: REPORT_OF
  };
})();
