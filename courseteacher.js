/* ================================================================
   courseteacher.js — ผู้สอนรายวิชา
   ----------------------------------------------------------------
   ทำไมมีไฟล์นี้
     เดิมระบบไม่มีที่เก็บว่า "ใครสอนวิชาอะไร" มีแต่ช่องข้อความ subject.coordinator
     ซึ่งเก็บผู้ประสานงาน และต้องจับคู่ด้วยการค้นชื่อแบบข้อความ
     พิมพ์คำนำหน้าไม่ตรงก็หลุดทันที โดยไม่มีข้อความเตือนใด ๆ
     ตาราง course_teacher ผูกด้วยเลขประจำแถว (subject_ref, teacher_ref)
     หน้านี้คือที่ที่งานวิชาการจัดการข้อมูลนั้น

   หลักการของหน้าจอ
     ไม่มีช่องให้พิมพ์ชื่อเลย เลือกจากทะเบียนอย่างเดียว — ต้นเหตุของปัญหาคือชื่อที่พิมพ์ไม่ตรงกัน
     แยกอาจารย์ประจำ (teacher) กับอาจารย์พิเศษ (special_teacher) ด้วยคนละช่องอ้างอิง
     แถวที่ย้ายมาจากข้อมูลเดิมแล้วจับคู่ไม่ได้ ไม่ซ่อนและไม่ลบ แต่ติดป้ายให้เห็นว่าต้องจัดการ

   สิทธิ์บังคับที่ฐานข้อมูล (RLS) ไม่ใช่แค่ซ่อนปุ่ม
     อ่าน  : บุคลากรทุกคน (ems.is_staff)
     เขียน : ผู้ดูแลระบบ งานวิชาการ งานทะเบียน (ems.is_full)
   ================================================================ */
(function () {
  'use strict';

  function s(v) { return String(v == null ? '' : v).trim(); }
  function esc(v) { return (typeof htmlEsc === 'function') ? htmlEsc(v) : s(v); }
  function get(t) { return (typeof getDataByType === 'function' ? getDataByType(t) : []) || []; }
  function toast(m, k) { if (typeof showToast === 'function') showToast(m, k || 'success'); }

  /* หน้าที่ในรายวิชา — ต้องตรงกับ check constraint ของตาราง course_teacher
     ถ้าเพิ่มที่นี่โดยไม่แก้ฐานข้อมูล จะบันทึกไม่ผ่านและผู้ใช้จะงง */
  var ROLES = ['ผู้ประสานงาน', 'ผู้สอน', 'ผู้สอนภาคทฤษฎี', 'ผู้นิเทศภาคปฏิบัติ'];

  function canEdit() {
    var r = s(APP.currentRole);
    return r === 'admin' || r === 'academic' || r === 'registrar';
  }

  function subjectById(backendId) {
    return get('subject').filter(function (x) { return x.__backendId === backendId; })[0] || null;
  }
  function rowsOf(subjectRef) {
    return get('course_teacher')
      .filter(function (x) { return s(x.subject_ref) === s(subjectRef); })
      .sort(function (a, b) {
        var ia = ROLES.indexOf(s(a.role)), ib = ROLES.indexOf(s(b.role));
        if (ia !== ib) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        return s(a.teacher_name).localeCompare(s(b.teacher_name), 'th');
      });
  }

  /* นับผู้รับผิดชอบไว้แสดงในตารางรายวิชา โดยไม่ต้องเปิดหน้าต่าง */
  window.ctCount = function (subjectRef) {
    var r = rowsOf(subjectRef);
    var c = r.filter(function (x) { return s(x.role) === 'ผู้ประสานงาน'; }).length;
    return { coord: c, other: r.length - c, total: r.length };
  };

  /* รายชื่อให้เลือก : อาจารย์ประจำก่อน แล้วอาจารย์พิเศษ */
  function registry() {
    var out = [];
    get('teacher').forEach(function (t) {
      if (!s(t.name)) return;
      out.push({ v: 'T:' + s(t.__rowIndex), name: s(t.name), kind: 'ประจำ', note: s(t.department) });
    });
    get('special_teacher').forEach(function (t) {
      if (!s(t.name)) return;
      out.push({ v: 'S:' + s(t.__rowIndex), name: s(t.name), kind: 'พิเศษ', note: s(t.agency) });
    });
    return out;
  }

  function kindTag(r) {
    if (s(r.teacher_ref)) return '<span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs whitespace-nowrap">อาจารย์ประจำ</span>';
    if (s(r.special_teacher_ref)) return '<span class="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs whitespace-nowrap">อาจารย์พิเศษ</span>';
    return '<span class="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-xs whitespace-nowrap">ไม่พบในทะเบียน</span>';
  }
  function roleTag(r) {
    var coord = s(r.role) === 'ผู้ประสานงาน';
    return coord
      ? '<span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs whitespace-nowrap">' + esc(r.role) + '</span>'
      : '<span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs whitespace-nowrap">' + esc(r.role) + '</span>';
  }

  function bodyHTML(sub) {
    var list = rowsOf(sub.__rowIndex);
    var edit = canEdit();
    var items = list.length ? list.map(function (r) {
      return '<li class="flex items-center gap-2 flex-wrap border rounded-xl px-3 py-2">' +
        '<span class="flex-1">' + esc(r.teacher_name) +
          (s(r.teacher_ref) || s(r.special_teacher_ref) ? '' :
            '<span class="block text-xs text-gray-400">ย้ายมาจากช่องผู้ประสานงานเดิม ยังไม่ได้ผูกกับทะเบียน</span>') +
        '</span>' + roleTag(r) + kindTag(r) +
        (edit ? '<button onclick="ctRemove(\'' + esc(r.__backendId) + '\')" class="text-red-400 hover:text-red-600 text-xs border border-red-200 rounded-lg px-2 py-1">ลบ</button>' : '') +
      '</li>';
    }).join('') : '';

    var empty = list.length ? '' :
      '<div class="text-center text-sm text-gray-500 border border-dashed rounded-xl py-5">ยังไม่มีผู้รับผิดชอบรายวิชานี้</div>';

    var addBox = !edit ? '' :
      '<div class="border-t pt-3 mt-3">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
          '<div><label class="block text-xs text-gray-600 mb-1">เลือกอาจารย์จากทะเบียน</label>' +
            '<select id="ctPerson" class="w-full border rounded-xl px-3 py-2 text-sm">' +
              registry().map(function (p) {
                return '<option value="' + esc(p.v) + '">' + esc(p.name) +
                  (p.note ? ' — ' + esc(p.note) : '') + (p.kind === 'พิเศษ' ? ' (อาจารย์พิเศษ)' : '') + '</option>';
              }).join('') +
            '</select></div>' +
          '<div><label class="block text-xs text-gray-600 mb-1">หน้าที่ในรายวิชา</label>' +
            '<select id="ctRole" class="w-full border rounded-xl px-3 py-2 text-sm">' +
              ROLES.map(function (r) { return '<option' + (r === 'ผู้สอน' ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') +
            '</select></div>' +
        '</div>' +
        '<div class="flex gap-2 mt-3 flex-wrap">' +
          '<button onclick="ctAdd(\'' + esc(sub.__backendId) + '\')" class="px-4 py-2 bg-primary text-white rounded-xl hover:bg-primaryDark text-sm">เพิ่มเข้ารายวิชานี้</button>' +
          '<button onclick="ctCopyPrev(\'' + esc(sub.__backendId) + '\')" class="px-4 py-2 border rounded-xl text-sm text-gray-600 hover:bg-gray-50">คัดลอกจากภาคก่อน</button>' +
        '</div></div>';

    var readOnly = edit ? '' :
      '<div class="text-xs text-gray-500 mt-3">ดูได้อย่างเดียว — การแก้ไขทำได้โดยผู้ดูแลระบบ งานวิชาการ และงานทะเบียน</div>';

    return '<div class="space-y-2">' +
      '<div class="text-xs text-gray-500">' + esc(sub.subject_code) + ' · ' + esc(sub.subject_name) +
        ' · ภาค ' + esc(sub.semester) + '/' + esc(sub.academic_year) + '</div>' +
      (items ? '<ul id="ctList" class="space-y-2">' + items + '</ul>' : '') + empty + addBox + readOnly +
    '</div>';
  }

  window.ctOpen = function (backendId) {
    var sub = subjectById(backendId);
    if (!sub) { toast('ไม่พบรายวิชานี้', 'error'); return; }
    showModal('ผู้สอนรายวิชา', bodyHTML(sub));
  };

  function reopen(backendId) {
    var sub = subjectById(backendId);
    if (sub) showModal('ผู้สอนรายวิชา', bodyHTML(sub));
    if (typeof renderCurrentPage === 'function') renderCurrentPage();
  }

  window.ctAdd = async function (backendId) {
    var sub = subjectById(backendId);
    if (!sub) return;
    var pv = s((document.getElementById('ctPerson') || {}).value);
    var role = s((document.getElementById('ctRole') || {}).value);
    if (!pv || !role) { toast('ยังไม่ได้เลือกอาจารย์หรือหน้าที่', 'error'); return; }

    var who = registry().filter(function (p) { return p.v === pv; })[0];
    if (!who) { toast('ไม่พบอาจารย์ที่เลือก', 'error'); return; }

    var dup = rowsOf(sub.__rowIndex).some(function (r) {
      return s(r.teacher_name) === who.name && s(r.role) === role;
    });
    if (dup) { toast('ท่านนี้อยู่ในรายวิชานี้ด้วยหน้าที่เดียวกันอยู่แล้ว', 'error'); return; }

    var id = pv.slice(2);
    var rec = {
      type: 'course_teacher',
      subject_ref: sub.__rowIndex,
      teacher_name: who.name,
      role: role
    };
    if (pv.charAt(0) === 'T') rec.teacher_ref = id; else rec.special_teacher_ref = id;

    var res = await GSheetDB.create(rec);
    if (!res || !res.isOk) { toast((res && res.error) || 'บันทึกไม่สำเร็จ', 'error'); return; }
    toast('เพิ่ม ' + who.name + ' เป็น' + role + 'แล้ว');
    reopen(backendId);
  };

  window.ctRemove = async function (rowBackendId) {
    var r = get('course_teacher').filter(function (x) { return x.__backendId === rowBackendId; })[0];
    if (!r) return;
    var sub = get('subject').filter(function (x) { return s(x.__rowIndex) === s(r.subject_ref); })[0];
    var warn = s(r.role) === 'ผู้ประสานงาน'
      ? '\n\nท่านนี้เป็นผู้ประสานงาน เมื่อระบบเชื่อมการตรวจสิทธิ์กับตารางนี้แล้ว ท่านจะกรอกเกรดวิชานี้ไม่ได้'
      : '';
    if (!confirm('ลบ ' + s(r.teacher_name) + ' ออกจากรายวิชานี้' + warn)) return;

    var res = await GSheetDB.remove({ type: 'course_teacher', __rowIndex: r.__rowIndex });
    if (!res || !res.isOk) { toast((res && res.error) || 'ลบไม่สำเร็จ', 'error'); return; }
    toast('ลบแล้ว');
    if (sub) reopen(sub.__backendId);
  };

  /* คัดลอกผู้สอนจากรายวิชารหัสเดียวกันที่เปิดก่อนหน้านี้
     ตาราง course_teacher ผูกกับ subject.id ซึ่งแยกตามปี/ภาคอยู่แล้ว
     เปิดวิชาเดิมปีถัดไปจึงไม่สืบทอดเอง ปุ่มนี้ลดภาระการกรอกซ้ำ */
  window.ctCopyPrev = async function (backendId) {
    var sub = subjectById(backendId);
    if (!sub) return;

    var sameCode = get('subject').filter(function (x) {
      return s(x.subject_code) === s(sub.subject_code) && s(x.__rowIndex) !== s(sub.__rowIndex);
    });
    // เรียงจากใหม่ไปเก่า แล้วหยิบรุ่นที่มีผู้สอนบันทึกไว้แล้วรุ่นแรก
    sameCode.sort(function (a, b) {
      var ka = s(a.academic_year) + s(a.semester), kb = s(b.academic_year) + s(b.semester);
      return kb.localeCompare(ka);
    });
    var src = null, srcRows = [];
    for (var i = 0; i < sameCode.length; i++) {
      var rs = rowsOf(sameCode[i].__rowIndex);
      if (rs.length) { src = sameCode[i]; srcRows = rs; break; }
    }
    if (!src) { toast('ไม่พบผู้สอนของรายวิชารหัสนี้ในภาคก่อนหน้า', 'error'); return; }

    var have = rowsOf(sub.__rowIndex);
    var added = 0, skipped = 0;
    for (var j = 0; j < srcRows.length; j++) {
      var r = srcRows[j];
      var dup = have.some(function (h) {
        return s(h.teacher_name) === s(r.teacher_name) && s(h.role) === s(r.role);
      });
      if (dup) { skipped++; continue; }
      var rec = {
        type: 'course_teacher', subject_ref: sub.__rowIndex,
        teacher_name: s(r.teacher_name), role: s(r.role)
      };
      if (s(r.teacher_ref)) rec.teacher_ref = s(r.teacher_ref);
      else if (s(r.special_teacher_ref)) rec.special_teacher_ref = s(r.special_teacher_ref);
      var res = await GSheetDB.create(rec);
      if (res && res.isOk) added++;
    }
    toast('คัดลอกจากภาค ' + s(src.semester) + '/' + s(src.academic_year) + ' มาแล้ว ' + added + ' ท่าน' +
      (skipped ? ' (ข้ามที่มีอยู่แล้ว ' + skipped + ')' : '') + ' — ตรวจแล้วแก้ได้ก่อนใช้งานจริง');
    reopen(backendId);
  };
})();
