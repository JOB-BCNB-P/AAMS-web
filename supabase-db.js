/* ================================================================
   supabase-db.js — เลเยอร์ฐานข้อมูล Supabase (แทนที่ gsheet-db.js)
   ----------------------------------------------------------------
   ออกแบบให้ "หน้าตา API เหมือน GSheetDB เดิมทุกฟังก์ชัน"
   จึงประกาศเป็น window.GSheetDB ด้วย → app.js เดิม (9 แสนบรรทัด)
   ทำงานต่อได้โดยแทบไม่ต้องแก้

   หลักการ
     • ทุกตารางเก็บเป็น text ทั้งหมด (เหมือนที่เคยได้จาก Google Sheets)
     • คอลัมน์ที่ยังไม่ได้ประกาศในฐานข้อมูล → เก็บลง extra (jsonb) อัตโนมัติ
       ทำให้เพิ่มฟิลด์ใหม่ในฟอร์มได้ทันทีโดยข้อมูลไม่หาย
     • __rowIndex = คอลัมน์ id ของ Postgres (แทนเลขแถวในชีต)
     • สิทธิ์การเข้าถึงบังคับที่ฐานข้อมูล (RLS) ไม่ใช่ที่เบราว์เซอร์
   ================================================================ */

const EMSDB = (() => {
  'use strict';

  const CFG = window.EMS_CONFIG || {};
  const PAGE = 1000;                       // Supabase คืนสูงสุด 1000 แถว/ครั้ง

  // ชื่อ "type" ที่ app.js ใช้  ↔  ชื่อตารางจริงใน Postgres
  const TABLE_OF = { user: 'app_user' };
  const TYPE_OF  = { app_user: 'user' };
  const tbl  = t => TABLE_OF[t] || t;
  const type = t => TYPE_OF[t]  || t;

  const SHEET_TABS = [
    'student', 'teacher', 'subject', 'schedule',
    'grade', 'eng_result', 'leave',
    'tracking', 'result_tracking', 'grade_tracking', 'file_tracking',
    'announcement', 'user', 'doc_request', 'permission',
    'teacher_directory', 'directory_summary', 'login_log',
    'special_teacher', 'alumni', 'council_exam',
    // password_log ไม่โหลดแล้ว — ถอดหน้าบันทึกการเปลี่ยนรหัสผ่านออก (เข้าระบบด้วยอีเมลวิทยาลัย) ข้อมูลเดิมยังอยู่ในฐานข้อมูล
    'survey_config', 'survey_question', 'survey_response',
    'support_ticket',
    'workload_plan', 'workload_student', 'workload_rate',
    'curriculum', 'curriculum_course', 'curriculum_plo', 'curriculum_map',
    // หมายเหตุ: ไม่ใส่ plo_score เพราะเป็นคะแนนรายคน อาจมีหลายหมื่นแถว
    // หน้าเว็บดึงเฉพาะที่ต้องใช้ผ่าน ems_plo_scores() แทน
    'plo_setting', 'plo_band', 'plo_clo',
    'course_teacher',   // ผู้รับผิดชอบรายวิชา : รายวิชา × อาจารย์ × หน้าที่
    'course_spec',      // มคอ.3/4/5/6 รายวิชา — sections/weights เก็บเป็นข้อความ JSON
    'app_setting',      // ค่าตั้งที่ผู้ดูแลแก้ได้เอง เช่น จำนวนสัปดาห์ต่อภาคการศึกษา
    'practicum_site',   // แหล่งฝึกภาคปฏิบัติ : รายวิชา × แหล่งฝึก × หอผู้ป่วย × พี่เลี้ยง
    'user_profile',     // ข้อมูลส่วนตัวที่ผู้ใช้แต่ละคนแก้เอง (ชื่อ เบอร์โทร รูป ลายเซ็น)
    // ระบบประเมินผลรายวิชา — เฉพาะโครงของแบบประเมิน
    // คำตอบรายคน (eval_response / eval_answer) อ่านเมื่อเปิดหน้ารายงานเท่านั้น
    'eval_itemset', 'eval_item', 'eval_form', 'eval_target', 'eval_heading',
    'eval_group',       // กลุ่มย่อยของวิชาปฏิบัติ พร้อมรายชื่อนักศึกษาในกลุ่ม
    // ระบบให้คำปรึกษานักศึกษา + ข้อมูลประกอบที่ยังไม่มีที่เก็บเดิม
    'counsel_session', 'counsel_student', 'counsel_option',
    'student_health', 'student_conduct',
    'homeroom'          // ห้องเรียนประจำรายชั้นปี (เดิมเก็บในเครื่อง จึงไม่ข้ามอุปกรณ์)
  ];

  // ระลอกที่ 2 — ตารางใหญ่ที่ไม่จำเป็นต้องมีตอนเปิดหน้าแรก
  // โหลดต่อเป็นเบื้องหลังหลังหน้าจอขึ้นแล้ว (grade มีหมื่นกว่าแถว)
  const HEAVY_TABS = new Set(['grade', 'eng_result', 'survey_response', 'login_log', 'password_log']);

  // ตารางที่นักศึกษาไม่มีสิทธิ์อ่าน — ข้ามไปเลยเพื่อไม่ให้เสียเวลาเรียกฟรี
  const STUDENT_SKIP = new Set([
    'teacher', 'teacher_directory', 'directory_summary', 'special_teacher',
    'alumni', 'council_exam',   // ผลสอบสภาฯ เป็นข้อมูลของรายงาน นักศึกษาไม่ต้องโหลด
    'app_user', 'user', 'login_log', 'password_log',
    'tracking', 'result_tracking', 'grade_tracking', 'file_tracking',
    'doc_request',
    'plo_setting', 'plo_band', 'plo_clo',
    'course_spec',     // มคอ. เป็นเอกสารของอาจารย์ นักศึกษาไม่มีสิทธิ์อ่าน (RLS กันไว้แล้ว)
    'practicum_site',  // นักศึกษาไม่มีสิทธิ์อ่าน (RLS กันไว้แล้ว) จึงไม่ต้องเรียกให้เสียเวลา
    'eval_group',      // ในตารางมีรายชื่อนักศึกษาทั้งกลุ่ม นักศึกษาจึงถามชื่อกลุ่มของตัวเอง
                       // ผ่าน ems_eval_my_groups() แทน ไม่ต้องเห็นรายชื่อเพื่อนทั้งห้อง
    'counsel_session', 'counsel_student', 'counsel_option', 'student_conduct'
    // หมายเหตุ: student_health ไม่ได้ข้าม เพราะนักศึกษาดูข้อมูลสุขภาพของตัวเองได้ (RLS กันไว้แล้ว)
  ]);

  const META = ['id', 'created_at', 'updated_at', 'extra', 'auth_user_id'];

  let sb = null;                 // Supabase client
  let _schema = {};              // { table: [columns] }
  let _nonString = {};           // { table: [คอลัมน์ที่ไม่ใช่ข้อความ] } — ค่าว่างต้องส่งเป็น null
  let _allData = [];
  let _onDataChanged = null;
  let _profile = null;           // ผลจาก ems_whoami()
  let _heavyPromise = null;      // การโหลดตารางใหญ่ในเบื้องหลัง

  /* ---------------- utils ---------------- */
  const s = v => (v === null || v === undefined) ? '' : String(v);

  function client() {
    if (sb) return sb;
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('ยังโหลดไลบรารี Supabase ไม่สำเร็จ — ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต');
    }
    sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    window.__sb = sb;
    return sb;
  }

  // แปลงแถวจากฐานข้อมูล → object แบนแบบเดิม (มี type / __rowIndex)
  function toRow(tableName, r) {
    const out = { type: type(tableName), __rowIndex: r.id, __backendId: tableName + '_' + r.id };
    Object.keys(r).forEach(k => {
      if (k === 'extra' || k === 'id' || k === 'auth_user_id') return;
      out[k] = s(r[k]);
    });
    if (r.extra && typeof r.extra === 'object') {
      Object.keys(r.extra).forEach(k => { if (out[k] === undefined || out[k] === '') out[k] = s(r.extra[k]); });
    }
    return out;
  }

  // แยก payload เป็น { คอลัมน์จริง, extra } ตามโครงสร้างตารางจริง
  function splitPayload(tableName, obj) {
    const known = _schema[tableName] || [];
    const cols = {}, extra = {};
    Object.keys(obj || {}).forEach(k => {
      if (k === 'type' || k === '__backendId' || k === '__rowIndex' || k === 'id' || k === 'extra') return;
      const raw = (obj[k] === null || obj[k] === undefined) ? '' : String(obj[k]);
      // คอลัมน์เวลาของฐานข้อมูล: ค่าว่างต้องไม่ถูกส่งไป (Postgres แปลง "" เป็นวันที่ไม่ได้)
      if (k === 'created_at' || k === 'updated_at') { if (raw.trim()) cols[k] = raw.trim(); return; }
      if (known.includes(k) && !META.includes(k)) {
        // คอลัมน์ตัวเลข/วันที่/บูลีน : ค่าว่างต้องเป็น null ไม่ใช่ "" (Postgres แปลงไม่ได้)
        cols[k] = (raw.trim() === '' && (_nonString[tableName] || []).includes(k)) ? null : raw;
        return;
      }
      extra[k] = raw;
    });
    return { cols, extra };
  }

  async function mergeExtra(tableName, id, extra) {
    if (!extra || !Object.keys(extra).length) return null;
    const { data } = await client().from(tableName).select('extra').eq('id', id).maybeSingle();
    return Object.assign({}, (data && data.extra) || {}, extra);
  }

  /* ---------------- READ ----------------
     อ่านหน้าแรกพร้อมนับจำนวนแถวทั้งหมดในคำขอเดียว
     ถ้ามีมากกว่า 1 หน้า จึงยิงหน้าที่เหลือ "พร้อมกันทุกหน้า"
     (เดิมอ่านทีละหน้าเรียงกัน — ตาราง 12,000 แถว = รอ 13 รอบต่อกัน)     */
  async function fetchTable(tableName) {
    const first = await client()
      .from(tableName)
      .select('*', { count: 'exact' })
      .order('id', { ascending: true })
      .range(0, PAGE - 1);

    if (first.error) {
      // ไม่มีสิทธิ์อ่าน = ไม่ใช่ข้อผิดพลาดร้ายแรง (RLS ทำงานถูกต้อง)
      if (/permission|denied|row-level/i.test(first.error.message)) return [];
      throw new Error(tableName + ': ' + first.error.message);
    }

    const rows = first.data || [];
    const total = (first.count === null || first.count === undefined) ? rows.length : first.count;

    if (total > rows.length && rows.length === PAGE) {
      const reqs = [];
      for (let from = PAGE; from < total; from += PAGE) {
        reqs.push(client().from(tableName).select('*')
          .order('id', { ascending: true }).range(from, from + PAGE - 1));
      }
      const rest = await Promise.all(reqs);
      rest.forEach(r => { if (!r.error && r.data) rows.push(...r.data); });
    }

    return rows.map(r => toRow(tableName, r));
  }

  // ดึงหลายตารางในคำขอเดียวผ่านฟังก์ชัน ems_fetch บนเซิร์ฟเวอร์
  // (เพดาน 1,000 แถวต่อคำขอไม่มีผลกับ RPC — ตาราง 12,000 แถวจึงมาในรอบเดียว)
  // ถ้าเรียกไม่สำเร็จด้วยเหตุใดก็ตาม จะถอยไปใช้วิธีเดิมทีละตารางโดยอัตโนมัติ
  async function _loadTabs(tabs, replace) {
    const tableNames = tabs.map(tbl);
    let out = null;

    try {
      const { data, error } = await client().rpc('ems_fetch', { tabs: tableNames });
      if (!error && data && typeof data === 'object') {
        out = [];
        const missing = [];
        tableNames.forEach(tn => {
          const rows = data[tn];
          if (Array.isArray(rows)) rows.forEach(r => out.push(toRow(tn, r)));
          else missing.push(tn);
        });
        // ตารางที่ ems_fetch ไม่รู้จัก จะไม่ถูกส่งกลับมาเลย
        // ถ้าปล่อยผ่าน หน้าจอจะขึ้นว่า "ยังไม่มีข้อมูล" ทั้งที่ข้อมูลอยู่ครบในฐานข้อมูล
        // จึงตามอ่านตารางที่ขาดไปทีละตารางแทน
        if (missing.length) {
          console.warn('[EMSDB] ems_fetch ไม่ส่งตารางเหล่านี้กลับมา — ตามอ่านทีละตาราง:', missing.join(', '));
          const back = await Promise.allSettled(missing.map(tn => fetchTable(tn)));
          back.forEach((res, i) => {
            if (res.status === 'fulfilled') out.push(...res.value);
            else console.warn('[EMSDB] อ่านตาราง "' + missing[i] + '" ไม่สำเร็จ:', res.reason && res.reason.message);
          });
        }
      } else if (error) {
        console.warn('[EMSDB] ems_fetch ใช้ไม่ได้ — ถอยไปใช้วิธีเดิม:', error.message);
      }
    } catch (err) {
      console.warn('[EMSDB] ems_fetch ผิดพลาด — ถอยไปใช้วิธีเดิม:', err && err.message);
    }

    if (out === null) {
      const settled = await Promise.allSettled(tabs.map(t => fetchTable(tbl(t))));
      out = [];
      settled.forEach((res, i) => {
        if (res.status === 'fulfilled') out.push(...res.value);
        else console.warn('[EMSDB] อ่านตาราง "' + tabs[i] + '" ไม่สำเร็จ:', res.reason && res.reason.message);
      });
    }

    if (replace) _allData = out;
    else _allData = _allData.concat(out);
    if (_onDataChanged) _onDataChanged(_allData);
    return out;
  }

  // โหลดข้อมูล 2 ระลอก: ระลอกแรกคือสิ่งที่ต้องใช้เปิดหน้าจอ (คืนค่าทันทีที่เสร็จ)
  // ระลอกสองคือตารางใหญ่ ทำต่อเป็นเบื้องหลังแล้วสั่งวาดหน้าจอใหม่เมื่อครบ
  async function fetchAllData() {
    const isStu = (_profile && _profile.role) === 'student';
    const usable = SHEET_TABS.filter(t => !(isStu && STUDENT_SKIP.has(tbl(t))));
    const light = usable.filter(t => !HEAVY_TABS.has(tbl(t)));
    const heavy = usable.filter(t => HEAVY_TABS.has(tbl(t)));

    const t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    await _loadTabs(light, true);
    const t1 = (window.performance && performance.now) ? performance.now() : Date.now();
    console.log('[EMSDB] ระลอกที่ 1 — ' + light.length + ' ตาราง ใน 1 คำขอ · ' + Math.round(t1 - t0) + ' ms · ' + _allData.length + ' แถว');

    _heavyPromise = _loadTabs(heavy, false).then(rows => {
      const t2 = (window.performance && performance.now) ? performance.now() : Date.now();
      console.log('[EMSDB] ระลอกที่ 2 — ' + heavy.length + ' ตาราง ใน 1 คำขอ · ' + Math.round(t2 - t1) + ' ms · +' + rows.length + ' แถว');
      return rows;
    }).catch(err => { console.warn('[EMSDB] ระลอกที่ 2 ไม่สำเร็จ:', err); return []; });

    return _allData;
  }

  // รอให้ตารางใหญ่โหลดครบ (ใช้ก่อนออกรายงานที่ต้องใช้ผลการเรียนทั้งหมด)
  async function whenFullyLoaded() { try { await _heavyPromise; } catch (e) { } return _allData; }

  async function refreshTab(t) {
    const table = tbl(t);
    let rows = null;
    try {
      const { data, error } = await client().rpc('ems_fetch', { tabs: [table] });
      if (!error && data && Array.isArray(data[table])) rows = data[table].map(r => toRow(table, r));
    } catch (err) { /* ถอยไปใช้วิธีเดิม */ }
    if (rows === null) rows = await fetchTable(table);
    _allData = _allData.filter(d => d.type !== type(table));
    _allData.push(...rows);
    if (_onDataChanged) _onDataChanged(_allData);
  }

  /* ดึงหลายตารางใหม่ในคำขอเดียว — ใช้กับการอัปเดตอัตโนมัติ (app-patch.js ส่วนที่ 13)
     ถ้าข้อมูลไม่เปลี่ยนเลย จะไม่สั่งวาดหน้าจอใหม่ หน้าจอจึงไม่กระพริบ/ไม่เลื่อนตำแหน่งโดยไม่จำเป็น
     คืน { changed: true/false } */
  async function refreshTabs(list) {
    const isStu = (_profile && _profile.role) === 'student';
    const tabs = (list || []).filter(t => SHEET_TABS.indexOf(t) > -1 && !(isStu && STUDENT_SKIP.has(tbl(t))));
    if (!tabs.length) return { changed: false };
    const tables = tabs.map(tbl);
    const sig = rows => rows.map(r => r.__rowIndex + ':' + (r.updated_at || '') + ':' + (r.leave_status || '')).sort().join('|');
    const { data, error } = await client().rpc('ems_fetch', { tabs: tables });
    if (error || !data || typeof data !== 'object') throw new Error((error && error.message) || 'ems_fetch ไม่สำเร็จ');
    let changed = false;
    tables.forEach(tn => {
      if (!Array.isArray(data[tn])) return;          // ตารางที่อ่านไม่ได้ — คงข้อมูลเดิมไว้
      const ty = type(tn);
      const rows = data[tn].map(r => toRow(tn, r));
      const before = _allData.filter(d => d.type === ty);
      if (before.length === rows.length && sig(before) === sig(rows)) return;
      changed = true;
      _allData = _allData.filter(d => d.type !== ty);
      _allData.push(...rows);
    });
    if (changed && _onDataChanged) _onDataChanged(_allData);
    return { changed };
  }

  /* ---------------- WRITE ---------------- */
  // เลขบัตรประชาชนนักศึกษาเก็บแยกตาราง student_private (เห็นได้เฉพาะ admin/academic/registrar)
  async function saveNationalId(studentRowId, nid) {
    const clean = String(nid || '').replace(/\D/g, '');
    if (clean.length !== 13) return;
    await client().from('student_private')
      .upsert({ student_ref: studentRowId, national_id: clean, updated_at: new Date().toISOString() },
              { onConflict: 'student_ref' });
  }

  /* ---------------- LINE NOTIFY ---------------- */
  // ค่าที่ถือว่า "ติ๊กให้ส่ง LINE" (รองรับรูปแบบเดิมจาก Google Sheet)
  const LINE_YES = ['✓', '✔', 'true', 'yes', 'y', '1', 'ส่ง', 'แจ้ง'];
  function wantsLine(v) { return LINE_YES.includes(String(v == null ? '' : v).trim().toLowerCase()); }

  // เรียก Edge Function ส่งประกาศเข้ากลุ่ม LINE (ไม่ให้ล้มการบันทึกถ้าส่งไม่สำเร็จ)
  async function notifyLine(table, id, obj) {
    if (table !== 'announcement' || !id) return null;
    if (!wantsLine(obj && obj.line_notify)) return null;
    try {
      const { data, error } = await client().functions.invoke('line-notify', { body: { announcement_id: id } });
      if (error) {
        let detail = (error && error.message) || 'ส่ง LINE ไม่สำเร็จ';
        try { const j = await error.context.json(); if (j && j.error) detail = j.error; } catch (e) { }
        return { isOk: false, error: detail };
      }
      if (data && data.skipped) return { isOk: true, skipped: String(data.skipped) };
      if (data && data.isOk === false) return { isOk: false, error: data.error || 'ส่ง LINE ไม่สำเร็จ' };
      return { isOk: true, sent: Number((data && (data['ส่งสำเร็จ'] ?? data.sent)) || 0) };
    } catch (e) {
      return { isOk: false, error: String((e && e.message) || e) };
    }
  }
  /* ---------------- เซสชันหมดอายุระหว่างใช้งาน ----------------
     โทเค็นของ Supabase มีอายุ 1 ชั่วโมง ถ้าเปิดหน้าค้างไว้ข้ามชั่วโมง
     (พักหน้าจอ สลับแท็บ เครื่องหลับ) การต่ออายุอัตโนมัติอาจไม่ทันรอบที่กดบันทึก
     คำสั่งเขียนจะถูกปฏิเสธด้วย 401 ทั้งที่สิทธิ์ของบัญชีถูกต้องทุกอย่าง
     จึงต่ออายุให้หนึ่งครั้งแล้วลองใหม่ ผู้ใช้จะไม่เห็นอะไรเลยนอกจากบันทึกสำเร็จ */
  function isAuthErr(e) {
    const code = String((e && e.code) || '');
    const msg = String((e && e.message) || '');
    return code === 'PGRST301' || code === '401'
        || /jwt|token|expired|not authenticated|invalid claim/i.test(msg);
  }
  async function reauth() {
    try {
      const { data, error } = await client().auth.refreshSession();
      return !error && !!(data && data.session);
    } catch (e) { return false; }
  }
  // ลองคำสั่งเขียนใหม่หนึ่งครั้งถ้าพลาดเพราะโทเค็นหมดอายุ
  async function writeOnce(run) {
    let res = await run();
    if (res && res.error && isAuthErr(res.error) && await reauth()) res = await run();
    return res;
  }

  async function create(obj, opts) {
    const t = obj && obj.type;
    if (!t) return { isOk: false, error: 'ไม่ระบุประเภทข้อมูล (type)' };
    const table = tbl(t);
    const nid = (table === 'student') ? obj.national_id : null;
    const { cols, extra } = splitPayload(table, obj);
    delete cols.national_id; delete extra.national_id;

    const payload = Object.assign({}, cols);
    if (Object.keys(extra).length) payload.extra = extra;

    /* ตารางบันทึกเหตุการณ์ (login_log, password_log) ตั้งสิทธิ์อ่านไว้เฉพาะผู้ดูแลระบบ
       ถ้าขอให้ส่งแถวที่เพิ่งเพิ่มกลับมาด้วย คนบทบาทอื่นจะอ่านไม่ได้
       ฐานข้อมูลจะถือว่าคำสั่งไม่สำเร็จแล้วยกเลิกการเพิ่มนั้นไปทั้งหมด
       จึงมีโหมด noReturn ไว้สำหรับตารางแบบนี้ : เพิ่มอย่างเดียว ไม่ต้องอ่านกลับ */
    if (opts && opts.noReturn) {
      const { error: e0 } = await writeOnce(function () { return client().from(table).insert(payload); });
      if (e0) return { isOk: false, error: friendly(e0) };
      if (!(opts && opts.noRefresh)) await refreshTab(t);
      return { isOk: true, message: 'บันทึกแล้ว' };
    }

    const { data, error } = await writeOnce(function () {
      return client().from(table).insert(payload).select('id').single();
    });
    if (error) return { isOk: false, error: friendly(error) };
    if (nid) { try { await saveNationalId(data.id, nid); } catch (e) { /* ไม่ให้ล้มทั้งรายการ */ } }
    const lineRes = await notifyLine(table, data.id, obj);
    if (!(opts && opts.noRefresh)) await refreshTab(t);
    let msg = 'บันทึกแล้ว';
    if (lineRes && lineRes.isOk && !lineRes.skipped) msg += ' · ส่งเข้า LINE แล้ว (' + lineRes.sent + ' ช่องทาง)';
    else if (lineRes && !lineRes.isOk) msg += ' · แต่ส่ง LINE ไม่สำเร็จ: ' + lineRes.error;
    return { isOk: true, rowIndex: data.id, message: msg };
  }

  /* ตารางที่หลายหน้าจอเขียนร่วมกัน และมีคนเขียนได้หลายสิบคน
     ก่อนบันทึกจะตรวจว่ามีใครแก้แถวนี้ไปหลังจากเราเปิดหน้ามาแล้วหรือยัง
     ถ้ามี จะไม่บันทึกทับ แต่บอกให้ผู้ใช้ดึงค่าล่าสุดมาก่อน
     ตารางอื่นไม่ตรวจ เพราะมีคนเขียนได้ไม่กี่คนและไม่คุ้มกับการยิงเพิ่มอีกหนึ่งครั้ง */
  const GUARD_TABLES = new Set(['course_spec', 'plo_clo', 'grade', 'file_tracking']);

  // คืนข้อความเตือนถ้าแถวถูกแก้ไปแล้ว  คืน null ถ้าบันทึกต่อได้
  async function staleWarning(table, id, mine) {
    if (!GUARD_TABLES.has(table)) return null;
    // แถวเก่าที่ยังไม่เคยมี updated_at ข้ามการตรวจ ไม่งั้นจะแก้ไม่ได้เลย
    if (!mine) return null;
    const { data, error } = await client()
      .from(table).select('updated_at').eq('id', id).maybeSingle();
    if (error || !data || !data.updated_at) return null;      // อ่านไม่ได้ก็ไม่ขวางการบันทึก
    const now = String(data.updated_at).trim(), had = String(mine).trim();
    /* เทียบเฉพาะเมื่อค่าที่หน้าจอถืออยู่เป็นเวลารูปแบบเดียวกับที่ฐานข้อมูลส่งมาเท่านั้น
       ถ้าหน้าจอประกอบ object ขึ้นมาเองแล้วใส่ค่าเป็นรูปแบบอื่น จะข้ามการตรวจ
       ยอมพลาดการเตือนบางกรณี ดีกว่าขึ้นเตือนผิด ๆ จนบันทึกไม่ได้ */
    const ISO = /^\d{4}-\d{2}-\d{2}T/;
    if (!ISO.test(had) || !ISO.test(now)) return null;
    if (now === had) return null;
    return 'ข้อมูลนี้ถูกแก้ไขโดยผู้ใช้อื่นหลังจากท่านเปิดหน้านี้ ระบบจึงยังไม่บันทึกทับ ' +
           'กรุณารีเฟรชหน้าจอ (F5) เพื่อดึงค่าล่าสุด แล้วแก้ไขอีกครั้ง';
  }

  async function update(obj, opts) {
    const t = obj && obj.type, id = obj && obj.__rowIndex;
    if (!t || !id) return { isOk: false, error: 'ไม่พบรหัสแถวที่จะแก้ไข' };
    const table = tbl(t);
    const nid = (table === 'student') ? obj.national_id : null;
    const { cols, extra } = splitPayload(table, obj);
    delete cols.national_id; delete extra.national_id;

    /* เวลาที่หน้าจอถืออยู่ : เอาจาก object ที่ส่งมาก่อน ถ้าไม่มีก็ย้อนไปดูแถวที่โหลดไว้
       บางหน้าประกอบ object ขึ้นมาใหม่เฉพาะช่องที่แก้ จึงไม่มี updated_at ติดมาด้วย */
    let mine = obj.updated_at;
    if (!mine) {
      const cached = _allData.find(d => d.type === t && String(d.__rowIndex) === String(id));
      mine = cached && cached.updated_at;
    }
    const stale = await staleWarning(table, id, mine);
    if (stale) return { isOk: false, error: stale, stale: true };

    const payload = Object.assign({}, cols);
    const merged = await mergeExtra(table, id, extra);
    if (merged) payload.extra = merged;

    const { error } = await writeOnce(function () {
      return client().from(table).update(payload).eq('id', id);
    });
    if (error) return { isOk: false, error: friendly(error) };
    if (nid) { try { await saveNationalId(id, nid); } catch (e) { /* ignore */ } }
    const lineRes = await notifyLine(table, id, obj);
    if (!(opts && opts.noRefresh)) await refreshTab(t);
    let msg = 'แก้ไขแล้ว';
    if (lineRes && lineRes.isOk && !lineRes.skipped) msg += ' · ส่งเข้า LINE แล้ว (' + lineRes.sent + ' ช่องทาง)';
    else if (lineRes && !lineRes.isOk) msg += ' · แต่ส่ง LINE ไม่สำเร็จ: ' + lineRes.error;
    return { isOk: true, rowIndex: id, message: msg };
  }

  async function remove(obj) {
    const t = obj && obj.type, id = obj && obj.__rowIndex;
    if (!t || !id) return { isOk: false, error: 'ไม่พบรหัสแถวที่จะลบ' };
    const { error } = await writeOnce(function () {
      return client().from(tbl(t)).delete().eq('id', id);
    });
    if (error) return { isOk: false, error: friendly(error) };
    await refreshTab(t);
    return { isOk: true, message: 'ลบแล้ว' };
  }

  async function createMany(objs) {
    const list = objs || [];
    if (!list.length) return { isOk: true, ok: 0, fail: 0 };
    const t = list[0].type, table = tbl(t);
    const rows = list.map(o => {
      const { cols, extra } = splitPayload(table, o);
      delete cols.national_id; delete extra.national_id;
      const p = Object.assign({}, cols);
      if (Object.keys(extra).length) p.extra = extra;
      return p;
    });
    // ทำให้ทุกแถวมีคอลัมน์ครบชุดเดียวกัน — PostgREST รวมชื่อคอลัมน์จากทุกแถวเป็นชุดเดียว
    // แถวที่ขาดคอลัมน์จะกลายเป็น NULL แทนที่จะได้ค่าเริ่มต้นของตาราง
    const allKeys = new Set();
    rows.forEach(r => Object.keys(r).forEach(k => allKeys.add(k)));
    const nowIso = new Date().toISOString();
    const normalized = rows.map(r => {
      const o = {};
      allKeys.forEach(k => {
        if (Object.prototype.hasOwnProperty.call(r, k)) o[k] = r[k];
        else if (k === 'created_at' || k === 'updated_at') o[k] = nowIso;
        else if (k === 'extra') o[k] = {};
        else o[k] = '';
      });
      return o;
    });

    let ok = 0, fail = 0, lastErr = '';
    for (let i = 0; i < normalized.length; i += 500) {    // แบ่งชุดละ 500 แถว
      const chunk = normalized.slice(i, i + 500);
      const { error } = await client().from(table).insert(chunk);
      if (error) { fail += chunk.length; lastErr = friendly(error); }
      else ok += chunk.length;
    }
    await refreshTab(t);
    return { isOk: fail === 0, ok, fail, error: lastErr || undefined };
  }

  async function updateMany(objs) {
    const list = objs || [];
    if (!list.length) return { isOk: true, ok: 0, fail: 0 };
    const t = list[0].type;
    let ok = 0, fail = 0, lastErr = '';
    // ทำทีละ 20 รายการพร้อมกัน เร็วกว่าวนทีละแถว แต่ไม่ถล่มเซิร์ฟเวอร์
    for (let i = 0; i < list.length; i += 20) {
      const res = await Promise.all(list.slice(i, i + 20).map(o => update(o, { noRefresh: true })));
      res.forEach(r => { if (r && r.isOk) ok++; else { fail++; lastErr = (r && r.error) || ''; } });
    }
    await refreshTab(t);
    return { isOk: fail === 0, ok, fail, error: lastErr || undefined };
  }

  // เขียนแถวใหม่แบบไม่ดึงข้อมูลกลับ (ใช้กับ login_log)
  // ใช้กับตารางบันทึกเหตุการณ์ : เพิ่มอย่างเดียว ไม่อ่านกลับ ไม่โหลดตารางใหม่
  async function appendNoRefresh(obj) {
    try { return await create(obj, { noRefresh: true, noReturn: true }); }
    catch (err) { return { isOk: false, error: String(err) }; }
  }

  function friendly(error) {
    const m = String((error && error.message) || error || '');
    if (/duplicate key.*uq_survey_response_once/i.test(m)) return 'คุณได้ทำแบบประเมินของปีการศึกษานี้ไปแล้ว';
    // ตรวจเซสชันก่อนเรื่องสิทธิ์ เพราะโทเค็นหมดอายุมักถูกรายงานปนกันมา
    // แล้วผู้ใช้จะไปไล่แก้สิทธิ์ทั้งที่แค่ต้องเข้าสู่ระบบใหม่
    if (/JWT|token|expired|not authenticated|invalid claim|PGRST301/i.test(m))
      return 'เซสชันหมดอายุ กรุณารีเฟรชหน้าจอ (F5) แล้วลองใหม่ ถ้ายังไม่ได้ให้ออกจากระบบแล้วเข้าใหม่';
    if (/row-level security|permission denied/i.test(m))   return 'บัญชีของคุณไม่มีสิทธิ์ดำเนินการนี้';
    return m;
  }

  /* ---------------- AUTH ---------------- */
  async function loadSchema() {
    const { data, error } = await client().rpc('ems_schema');
    if (!error && data) {
      // คีย์ "__nonstring" ไม่ใช่ตาราง แต่เป็นบัญชีคอลัมน์ที่ไม่ใช่ข้อความของแต่ละตาราง
      _nonString = data.__nonstring || {};
      _schema = data;
    }
  }

  let _authBlock = null;   // เหตุผลที่บัญชีถูกปิดกั้น (จบการศึกษา/ลาออก/ปิดใช้งาน)
  async function loadProfile() {
    const { data, error } = await client().rpc('ems_whoami');
    _authBlock = (!error && data && data.blocked) ? (data.reason || 'บัญชีนี้ถูกปิดการใช้งาน') : null;
    _profile = (!error && data && data.found) ? data : null;
    return _profile;
  }
  function authBlockReason() { return _authBlock; }

  // เข้าสู่ระบบบุคลากรด้วยอีเมล + รหัสผ่าน
  // payload = { identifier (อีเมล), password }
  async function login(payload) {
    try {
      const email = String((payload && payload.identifier) || '').trim().toLowerCase();
      const password = String((payload && payload.password) || '');
      if (!email || !password) return { isOk: false, error: 'กรุณากรอกอีเมลและรหัสผ่าน' };

      const { error } = await client().auth.signInWithPassword({ email, password });
      if (error) return { isOk: false, error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' };

      await loadSchema();
      const p = await loadProfile();
      if (!p) {
        const why = authBlockReason();
        await client().auth.signOut();
        return { isOk: false, error: why || 'บัญชีนี้ยังไม่ได้ถูกกำหนดสิทธิ์ในระบบ กรุณาติดต่อผู้ดูแลระบบ' };
      }
      return { isOk: true, user: p };
    } catch (err) { return { isOk: false, error: String(err) }; }
  }

  // เข้าสู่ระบบด้วยบัญชี Google ของวิทยาลัย (@bcn.ac.th)
  async function loginWithGoogle() {
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await client().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, queryParams: { hd: CFG.ALLOWED_DOMAIN || 'bcn.ac.th', prompt: 'select_account' } }
    });
    return error ? { isOk: false, error: error.message } : { isOk: true };
  }

  // เข้าสู่ระบบนักศึกษาด้วยเลขบัตรประชาชน (ตรวจฝั่งเซิร์ฟเวอร์ผ่าน Edge Function)
  /* เข้าระบบด้วยเลขบัตรประชาชนถูกยกเลิกแล้ว (29 ก.ย. 2569)
     นักศึกษาใช้บัญชี Google ของวิทยาลัยเหมือนบุคลากร — รหัสนักศึกษา@bcn.ac.th
     Edge Function "student-login" ถูกปิดที่ฝั่งเซิร์ฟเวอร์ด้วย จึงไม่เหลือทางเข้าด้วยเลขบัตร
     เลขบัตรยังเก็บไว้ในตาราง student_private เป็นประวัติ อ่านได้ผ่าน ems_student_nid()
     ซึ่งคืนค่าที่ปิดบังสามตัวท้ายมาแล้ว และเปิดให้เฉพาะผู้ดูแลระบบ */

  async function studentRefresh() {
    await fetchAllData();
    return { isOk: true, student: (_profile && _profile.student) || null };
  }

  async function logout() {
    try { await client().auth.signOut(); } catch (e) { /* ignore */ }
    _profile = null; _allData = [];
  }

  function profile() { return _profile; }

  async function currentSession() {
    const { data } = await client().auth.getSession();
    return data && data.session ? data.session : null;
  }

  /* -------- ลืม/เปลี่ยนรหัสผ่านด้วย OTP ทางอีเมล -------- */
  async function requestPasswordOtp(email) {
    try {
      if (_profile && _profile.role === 'student') {
        return { isOk: false, error: 'นักศึกษาไม่สามารถเปลี่ยนรหัสผ่านได้ — ใช้เลขบัตรประชาชนในการเข้าสู่ระบบ' };
      }
      const addr = String(email || '').trim().toLowerCase();
      if (!addr) return { isOk: false, error: 'กรุณากรอกอีเมล' };
      // อีเมลของบัญชีนักศึกษาเป็นโดเมนภายใน ไม่ใช่อีเมลจริง — ไม่ให้ขอลิงก์
      if (addr.indexOf('@' + (CFG.STUDENT_EMAIL_DOMAIN || 'student.bcnb.local')) > -1) {
        return { isOk: false, error: 'บัญชีนักศึกษาไม่สามารถตั้งรหัสผ่านใหม่ได้' };
      }
      await client().auth.resetPasswordForEmail(addr);
      // ตอบเหมือนกันเสมอ เพื่อไม่ให้เดาได้ว่าอีเมลใดมีอยู่จริง
      return { isOk: true, message: 'หากอีเมลนี้มีอยู่ในระบบ ระบบได้ส่งรหัสยืนยันไปแล้ว' };
    } catch (err) { return { isOk: false, error: String(err) }; }
  }

  async function resetPasswordOtp(payload) {
    try {
      const email = String((payload && payload.email) || '').trim().toLowerCase();
      const token = String((payload && payload.code) || '').trim();
      const newPw = String((payload && payload.newPassword) || '');
      if (!email || !token || !newPw) return { isOk: false, error: 'ข้อมูลไม่ครบ' };
      if (newPw.length < 8) return { isOk: false, error: 'รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร' };

      const { error: vErr } = await client().auth.verifyOtp({ email, token, type: 'recovery' });
      if (vErr) return { isOk: false, error: 'รหัสยืนยันไม่ถูกต้องหรือหมดอายุ' };

      const { error: uErr } = await client().auth.updateUser({ password: newPw });
      if (uErr) return { isOk: false, error: uErr.message };

      try {
        await client().from('password_log').insert({
          timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
          email, action: String((payload && payload.source) || 'reset'),
          user_name: (_profile && _profile.name) || '', role: (_profile && _profile.role) || ''
        });
      } catch (e) { /* ไม่ให้ล้มเพราะบันทึกประวัติ */ }

      return { isOk: true, message: 'ตั้งรหัสผ่านใหม่สำเร็จ' };
    } catch (err) { return { isOk: false, error: String(err) }; }
  }

  // เปลี่ยนรหัสผ่านขณะล็อกอินอยู่ (ไม่ต้องใช้ OTP)
  // นักศึกษาเปลี่ยนไม่ได้ — ใช้เลขบัตรประชาชนเป็นรหัสผ่านตายตัวตามนโยบายของวิทยาลัย
  async function changePassword(newPw) {
    if (_profile && _profile.role === 'student') {
      return { isOk: false, error: 'นักศึกษาไม่สามารถเปลี่ยนรหัสผ่านได้ — ใช้เลขบัตรประชาชนในการเข้าสู่ระบบ' };
    }
    if (String(newPw || '').length < 8) return { isOk: false, error: 'รหัสผ่านใหม่ต้องยาวอย่างน้อย 8 ตัวอักษร' };
    const { error } = await client().auth.updateUser({ password: String(newPw) });
    return error ? { isOk: false, error: error.message } : { isOk: true, message: 'เปลี่ยนรหัสผ่านสำเร็จ' };
  }

  /* -------- ไฟล์แนบ PDF ของหน้าติดตามการส่ง --------
     เก็บใน Supabase Storage ถังปิด ชื่อไฟล์ตั้งตามรหัสแถว
     เช่น tracking/57.pdf → อัปโหลดซ้ำทับไฟล์เดิมทันที ไม่เกิดไฟล์ค้าง
     ในฐานข้อมูลเก็บเป็นข้อความสั้น ๆ ว่า  sb:tracking/57.pdf
     (ลิงก์ https เดิมที่เคยกรอกไว้ยังใช้งานได้ตามปกติ)              */
  const FILE_BUCKET = 'tracking-files';
  const FILE_PREFIX = 'sb:';
  const MAX_FILE_BYTES = 20 * 1024 * 1024;

  function isStoredFile(link) { return typeof link === 'string' && link.indexOf(FILE_PREFIX) === 0; }
  function filePathOf(link) { return isStoredFile(link) ? link.slice(FILE_PREFIX.length) : ''; }

  async function uploadFile(tableName, rowId, file) {
    if (!file) return { isOk: false, error: 'ยังไม่ได้เลือกไฟล์' };
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) {
      return { isOk: false, error: 'รองรับเฉพาะไฟล์ PDF เท่านั้น' };
    }
    if (file.size > MAX_FILE_BYTES) {
      return { isOk: false, error: 'ไฟล์ใหญ่เกิน 20 MB (ไฟล์นี้ ' + (file.size / 1048576).toFixed(1) + ' MB)' };
    }
    const path = tableName + '/' + rowId + '.pdf';
    const { error } = await client().storage.from(FILE_BUCKET)
      .upload(path, file, { upsert: true, contentType: 'application/pdf', cacheControl: '0' });
    if (error) {
      if (/row-level security|not authorized|Unauthorized/i.test(error.message)) {
        return { isOk: false, error: 'บัญชีของคุณไม่มีสิทธิ์อัปโหลดไฟล์' };
      }
      return { isOk: false, error: error.message };
    }
    return { isOk: true, link: FILE_PREFIX + path, path };
  }

  // สร้างลิงก์ชั่วคราวสำหรับเปิดไฟล์ (อายุ 1 ชั่วโมง) — คนที่ไม่ได้ล็อกอินเปิดไม่ได้
  async function fileUrl(link, opts) {
    const path = filePathOf(link);
    if (!path) return { isOk: false, error: 'ไม่ใช่ไฟล์ในระบบ' };
    const { data, error } = await client().storage.from(FILE_BUCKET)
      .createSignedUrl(path, 3600, (opts && opts.download) ? { download: opts.download } : undefined);
    if (error) return { isOk: false, error: error.message };
    return { isOk: true, url: data.signedUrl };
  }

  async function deleteFile(link) {
    const path = filePathOf(link);
    if (!path) return { isOk: true };
    const { error } = await client().storage.from(FILE_BUCKET).remove([path]);
    return error ? { isOk: false, error: error.message } : { isOk: true };
  }

  /* -------- แบบประเมินความพึงพอใจ -------- */
  async function surveySubmit(payload) {
    try {
      const p = payload || {};
      const row = {
        type: 'survey_response',
        resp_id: 'R' + Date.now(),
        academic_year: String(p.academic_year || '').trim(),
        role: String(p.role || ''),
        role_label: String(p.role_label || ''),
        respondent_key: String(p.respondent_key || '').trim(),
        respondent_name: String(p.respondent_name || ''),
        year_level: String(p.year_level || ''),
        device: String(p.device || ''),
        frequency: String(p.frequency || ''),
        answers_json: JSON.stringify(p.answers || {}),
        overall_avg: String(p.overall_avg || ''),
        submitted_at: new Date().toISOString().slice(0, 19).replace('T', ' ')
      };
      if (!row.academic_year) return { isOk: false, error: 'ไม่พบปีการศึกษา' };
      if (!row.respondent_key) return { isOk: false, error: 'ไม่พบข้อมูลผู้ตอบ' };

      const r = await create(row);
      if (!r.isOk) {
        if (/row-level security|สิทธิ์/i.test(r.error || '')) {
          return { isOk: false, error: 'แบบประเมินของปีการศึกษา ' + row.academic_year + ' ยังไม่เปิด หรือปิดรับแล้ว' };
        }
        return r;
      }
      return { isOk: true, message: 'บันทึกแบบประเมินเรียบร้อย', resp_id: row.resp_id };
    } catch (err) { return { isOk: false, error: String(err) }; }
  }

  /* ---------------- INIT / เข้ากันได้กับโค้ดเดิม ---------------- */
  async function init(config, onDataChanged) {
    _onDataChanged = onDataChanged;
    try {
      client();
      // อ่านโครงสร้างตารางได้เฉพาะผู้ที่เข้าสู่ระบบแล้ว — ถ้ายังไม่ล็อกอินให้ข้ามไปก่อน
      // (กันไม่ให้ขึ้น 401 ในคอนโซลตอนอยู่หน้าเข้าสู่ระบบ เดี๋ยวจะโหลดให้เองหลังล็อกอิน)
      const { data: s0 } = await client().auth.getSession();
      if (s0 && s0.session) await loadSchema();
      return { isOk: true };
    } catch (err) {
      return { isOk: false, error: String(err && err.message || err) };
    }
  }

  // ระบบเดิมเคยถามหน้าตั้งค่า Google Sheet — ตอนนี้ไม่ต้องแล้ว จึงคืนค่าสำเร็จเสมอ
  function getStoredConfig() { return { spreadsheetId: 'supabase', scriptUrl: 'supabase' }; }
  function storeConfig() { /* ไม่ใช้แล้ว */ }
  function clearConfig() { /* ไม่ใช้แล้ว */ }
  function extractSheetId(v) { return v || 'supabase'; }

  function hasWriteAccess() {
    const r = _profile && _profile.role;
    return !!r && r !== 'student';
  }
  function clearSession() { _allData = []; }
  function destroy() { _allData = []; _profile = null; }

  async function debugTab(t) {
    try {
      const rows = await fetchTable(tbl(t));
      return { status: 'ok', rowCount: rows.length, firstRow: rows[0] || null };
    } catch (err) { return { error: String(err.message || err) }; }
  }

  return {
    // ---- API เดิม (ชื่อเดียวกับ GSheetDB) ----
    init, refresh: fetchAllData, destroy, clearSession, debugTab, hasWriteAccess,
    login, studentRefresh, appendNoRefresh,
    requestPasswordOtp, resetPasswordOtp, surveySubmit,
    create, createMany, update, updateMany, delete: remove,
    getStoredConfig, storeConfig, clearConfig, extractSheetId,
    SHEET_TABS,
    // ---- ของใหม่ที่ Supabase มีเพิ่ม ----
    loginWithGoogle, logout, profile, currentSession, changePassword, whenFullyLoaded,
    uploadFile, fileUrl, deleteFile, isStoredFile, filePathOf, MAX_FILE_BYTES,
    loadProfile, authBlockReason, loadSchema, refreshTab, refreshTabs, client,
    // ส่งประกาศเข้า LINE ด้วยตัวเอง (ใช้ตอนอยากส่งซ้ำ): EMSDB.sendLineNow(id)
    sendLineNow: (id) => notifyLine('announcement', id, { line_notify: '✓' })
  };
})();

// ให้ app.js เดิมเรียกใช้ได้โดยไม่ต้องแก้ชื่อ
window.GSheetDB = EMSDB;
window.EMSDB = EMSDB;
