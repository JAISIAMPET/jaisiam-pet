/* JAISIAM PET — rescue-service.js
 * Service layer for emergency reports. The UI (js/emergency.js) talks ONLY to window.RescueService.
 * Active adapter today: "local-prototype" (browser localStorage, this device only, NO volunteer notification).
 * To go live: implement supabaseAdapter below, then call RescueService.use('supabase').
 * Never put a service_role key in front-end code; only the public anon key + Row Level Security. */
(function (global) {
  'use strict';

  const STATUSES = [
    { key: 'waiting', th: 'รอความช่วยเหลือ' },
    { key: 'responding', th: 'อาสาสมัครกำลังไปช่วย' },
    { key: 'transporting', th: 'กำลังนำส่งรักษา' },
    { key: 'safe', th: 'ปลอดภัยแล้ว' }
  ];
  const ANIMALS = ['dog', 'cat', 'other'];
  const SEVERITIES = ['critical', 'urgent', 'watch'];
  const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  const PHOTO_MAX = 5 * 1024 * 1024;
  const TH_BOUNDS = { latMin: 5.5, latMax: 20.6, lngMin: 97.3, lngMax: 105.7 };

  class RescueError extends Error {
    constructor(code, message) { super(message || code); this.code = code; }
  }

  /* ---------- validation (shared by UI and adapters) ---------- */
  function validateReport(v) {
    const e = {};
    if (!ANIMALS.includes(v.animal)) e.animal = 'เลือกชนิดสัตว์';
    if (!SEVERITIES.includes(v.severity)) e.severity = 'เลือกระดับความฉุกเฉิน';
    const d = (v.description || '').trim();
    if (d.length < 10) e.description = 'อธิบายอาการหรือเหตุการณ์อย่างน้อย 10 ตัวอักษร';
    else if (d.length > 500) e.description = 'ยาวเกิน 500 ตัวอักษร';
    const place = (v.place || '').trim();
    const loc = v.location;
    if (loc) {
      const ok = Number.isFinite(loc.lat) && Number.isFinite(loc.lng) &&
        loc.lat >= TH_BOUNDS.latMin && loc.lat <= TH_BOUNDS.latMax &&
        loc.lng >= TH_BOUNDS.lngMin && loc.lng <= TH_BOUNDS.lngMax;
      if (!ok) e.location = 'ตำแหน่งอยู่นอกประเทศไทย เลือกตำแหน่งใหม่';
    } else if (place.length < 5) {
      e.location = 'ปักหมุดบนแผนที่ ใช้ GPS หรือพิมพ์สถานที่อย่างน้อย 5 ตัวอักษร';
    }
    if (place.length > 200) e.location = 'คำอธิบายสถานที่ยาวเกิน 200 ตัวอักษร';
    const p = v.photo;
    if (p) {
      if (!PHOTO_TYPES.includes(p.type)) e.photo = 'ใช้ไฟล์ JPG, PNG หรือ WebP เท่านั้น';
      else if (p.size > PHOTO_MAX) e.photo = 'ไฟล์ใหญ่เกิน 5 MB';
    }
    const n = (v.name || '').trim();
    if (n.length < 2 || n.length > 60) e.name = 'กรอกชื่อ 2–60 ตัวอักษร';
    const phone = (v.phone || '').replace(/[\s-]/g, '');
    if (!/^0\d{8,9}$/.test(phone)) e.phone = 'กรอกเบอร์โทรไทย 9–10 หลัก เช่น 0812345678';
    if (!v.consent) e.consent = 'ต้องยอมรับก่อนบันทึกเคส';
    return e;
  }

  /* ---------- case ID ---------- */
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
  function generateCaseId(exists) {
    const now = new Date();
    const ymd = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
    for (let i = 0; i < 10; i++) {
      const b = crypto.getRandomValues(new Uint8Array(6));
      const code = Array.from(b, x => ALPHA[x % ALPHA.length]).join('');
      const id = 'JSP-' + ymd + '-' + code;
      if (!exists || !exists(id)) return id;
    }
    throw new RescueError('ID_FAILED', 'สร้างรหัสเคสไม่สำเร็จ');
  }

  function normalizeId(s) { return String(s || '').trim().toUpperCase(); }

  /* ---------- adapter: local prototype ---------- */
  const KEY = 'jaisiam.rescue.cases.v1';
  const localAdapter = {
    name: 'local-prototype',
    isPrototype: true,
    notifiesVolunteers: false,
    _read() {
      try { return JSON.parse(localStorage.getItem(KEY) || '[]'); }
      catch (err) { throw new RescueError('STORAGE_UNAVAILABLE', 'เบราว์เซอร์นี้ไม่อนุญาตให้บันทึกข้อมูลในเครื่อง'); }
    },
    _write(list) {
      try { localStorage.setItem(KEY, JSON.stringify(list)); }
      catch (err) { throw new RescueError('STORAGE_UNAVAILABLE', 'บันทึกข้อมูลในเครื่องไม่ได้ (พื้นที่เต็มหรือถูกบล็อก)'); }
    },
    async list() { return this._read().sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },
    async get(id) { return this._read().find(c => c.id === normalizeId(id)) || null; },
    async create(v) {
      const errors = validateReport(v);
      if (Object.keys(errors).length) throw new RescueError('VALIDATION', 'ข้อมูลไม่ถูกต้อง');
      const list = this._read();
      const id = generateCaseId(x => list.some(c => c.id === x));
      const at = new Date().toISOString();
      const rec = {
        id, createdAt: at, status: 'waiting',
        history: [{ status: 'waiting', at }],
        animal: v.animal, severity: v.severity,
        description: v.description.trim(), place: (v.place || '').trim(),
        location: v.location ? { lat: +v.location.lat.toFixed(6), lng: +v.location.lng.toFixed(6), accuracy: v.location.accuracy || null, source: v.location.source } : null,
        // The prototype does NOT keep the image. Supabase: upload to a private Storage bucket and save the path.
        photo: v.photo ? { name: v.photo.name, size: v.photo.size, stored: false } : null,
        contact: { name: v.name.trim(), phone: v.phone.replace(/[\s-]/g, '') },
        prototype: true
      };
      list.push(rec);
      this._write(list);
      return rec;
    },
    // DEMO ONLY: real status changes must come from volunteers/admins via the backend.
    async advanceDemo(id) {
      const list = this._read();
      const c = list.find(x => x.id === normalizeId(id));
      if (!c) throw new RescueError('NOT_FOUND', 'ไม่พบเคส');
      const i = STATUSES.findIndex(s => s.key === c.status);
      if (i >= STATUSES.length - 1) return c;
      c.status = STATUSES[i + 1].key;
      c.history.push({ status: c.status, at: new Date().toISOString(), demo: true });
      this._write(list);
      return c;
    },
    async clearAll() { try { localStorage.removeItem(KEY); } catch (e) { throw new RescueError('STORAGE_UNAVAILABLE'); } }
  };

  /* ---------- adapter: Supabase (NOT IMPLEMENTED) ----------
   * Plan: table rescue_cases(id text pk, created_at, status, animal, severity, description, place,
   *   lat, lng, accuracy, photo_path, contact_name, contact_phone, reporter_user_id)
   *   + table rescue_case_events(case_id, status, at, actor_id) for history.
   * RLS: anon INSERT only; reading by case ID via an RPC that returns non-contact fields;
   *   volunteers/admins authenticate and update status. Photos: private bucket + signed URLs.
   * Config via window.JAISIAM_CONFIG = { supabaseUrl, supabaseAnonKey } (public values only). */
  const notReady = () => { throw new RescueError('NOT_IMPLEMENTED', 'ยังไม่ได้เชื่อมต่อ Supabase'); };
  const supabaseAdapter = {
    name: 'supabase', isPrototype: false, notifiesVolunteers: false, // set true only when a real notifier exists
    list: notReady, get: notReady, create: notReady, advanceDemo: notReady, clearAll: notReady
  };

  let active = localAdapter;
  global.RescueService = {
    STATUSES, TH_BOUNDS, RescueError,
    validateReport, generateCaseId, normalizeId,
    use(name) { active = name === 'supabase' ? supabaseAdapter : localAdapter; },
    get adapter() { return active; },
    listCases: () => active.list(),
    getCase: id => active.get(id),
    createReport: v => active.create(v),
    advanceStatusDemo: id => active.advanceDemo(id),
    clearLocalData: () => active.clearAll()
  };
})(window);
                                                                                
