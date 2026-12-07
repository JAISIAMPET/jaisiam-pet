/* JAISIAM PET — emergency.js (UI). Talks only to window.RescueService. */
(() => {
  'use strict';
  const S = window.RescueService;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtTime = iso => new Date(iso).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });

  const ANIMALS = [['dog', 'สุนัข', '🐕'], ['cat', 'แมว', '🐈'], ['other', 'สัตว์อื่น ๆ', '🐾']];
  const SEVS = [
    ['critical', 'วิกฤต', 'เลือดออกมาก หมดสติ หายใจลำบาก หรือถูกรถชนเมื่อสักครู่'],
    ['urgent', 'เร่งด่วน', 'บาดเจ็บ เดินไม่ได้ แต่ยังมีสติ'],
    ['watch', 'ควรดูแล', 'ป่วย ผอม แผลเล็ก ยังเคลื่อนไหวได้']
  ];
  const aLabel = k => (ANIMALS.find(a => a[0] === k) || [])[1] || k;
  const sLabel = k => (SEVS.find(a => a[0] === k) || [])[1] || k;
  const stLabel = k => S.STATUSES.find(s => s.key === k).th;

  const st = { location: null, photo: null, photoUrl: null, draft: null, map: null, marker: null };

  /* ---------- radio cards ---------- */
  $('#animalOpts').innerHTML = ANIMALS.map(([v, t, i]) => `
    <label class="cursor-pointer"><input type="radio" name="animal" value="${v}" class="peer sr-only">
    <span class="flex flex-col items-center justify-center min-h-[72px] rounded-xl border-2 border-gold/50 bg-white text-sm font-medium peer-checked:bg-wine peer-checked:text-cream peer-checked:border-wine peer-focus-visible:outline peer-focus-visible:outline-4 peer-focus-visible:outline-gold">
    <span class="text-2xl" aria-hidden="true">${i}</span>${t}</span></label>`).join('');
  $('#sevOpts').innerHTML = SEVS.map(([v, t, d]) => `
    <label class="block cursor-pointer"><input type="radio" name="severity" value="${v}" class="peer sr-only">
    <span class="block rounded-xl border-2 border-gold/50 bg-white p-3 peer-checked:bg-wine peer-checked:text-cream peer-checked:border-wine peer-focus-visible:outline peer-focus-visible:outline-4 peer-focus-visible:outline-gold">
    <span class="font-semibold">${t}</span><span class="block text-sm opacity-90">${d}</span></span></label>`).join('');

  /* ---------- tabs / screens ---------- */
  const screens = ['form', 'confirm', 'success'];
  function showScreen(name) {
    screens.forEach(n => $('#screen-' + n).classList.toggle('hidden', n !== name));
    const h = $('#h-' + name); h.focus({ preventScroll: false }); window.scrollTo({ top: 0 });
    if (name === 'form' && st.map) setTimeout(() => st.map.invalidateSize(), 50);
  }
  function showView(v) {
    const track = v === 'track';
    $('#view-report').classList.toggle('hidden', track);
    $('#view-track').classList.toggle('hidden', !track);
    [['report', !track], ['track', track]].forEach(([k, on]) => {
      const b = $('#tab-' + k);
      b.setAttribute('aria-selected', on);
      b.className = 'btn flex-1 border-2 border-wine ' + (on ? 'bg-wine text-cream' : 'text-wine');
    });
    if (track) loadTracking(); else if (st.map) setTimeout(() => st.map.invalidateSize(), 50);
  }
  const route = () => showView(location.hash === '#track' ? 'track' : 'report');
  $('#tab-report').onclick = () => { location.hash = '#report'; };
  $('#tab-track').onclick = () => { location.hash = '#track'; };
  window.addEventListener('hashchange', route);

  /* ---------- map ---------- */
  function setLocation(lat, lng, source, accuracy) {
    st.location = { lat, lng, source, accuracy: accuracy || null };
    const src = source === 'gps' ? `GPS${accuracy ? ' ความแม่นยำประมาณ ±' + Math.round(accuracy) + ' ม.' : ''}` : 'ปักหมุดบนแผนที่';
    $('#locInfo').innerHTML = `ตำแหน่งที่เลือก: <strong>${lat.toFixed(5)}, ${lng.toFixed(5)}</strong> (${src}) <button type="button" id="clearLoc" class="underline text-wine ml-1 min-h-[44px]">ล้างตำแหน่ง</button>`;
    $('#clearLoc').onclick = clearLocation;
    if (st.map) {
      if (!st.marker) {
        st.marker = L.marker([lat, lng], { draggable: true, keyboard: true, title: 'หมุดตำแหน่งสัตว์' }).addTo(st.map);
        st.marker.on('dragend', () => { const p = st.marker.getLatLng(); setLocation(p.lat, p.lng, 'map'); });
      } else st.marker.setLatLng([lat, lng]);
    }
  }
  function clearLocation() {
    st.location = null;
    if (st.marker) { st.marker.remove(); st.marker = null; }
    $('#locInfo').textContent = 'ยังไม่ได้เลือกตำแหน่ง แตะแผนที่เพื่อปักหมุด';
  }
  function initMap() {
    if (typeof L === 'undefined') {
      $('#map').innerHTML = '<p class="p-4 text-sm">โหลดแผนที่ไม่สำเร็จ (ตรวจสอบอินเทอร์เน็ต) คุณยังแจ้งเหตุได้โดยพิมพ์สถานที่หรือใช้ GPS</p>';
      $('#map').style.height = 'auto'; $('#pinCenter').disabled = true; return;
    }
    st.map = L.map('map', { zoomControl: true }).setView([13.7563, 100.5018], 11);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(st.map);
    tiles.on('tileerror', () => { $('#mapErr').textContent = 'โหลดภาพแผนที่บางส่วนไม่สำเร็จ คุณยังพิมพ์สถานที่หรือใช้ GPS ได้'; });
    tiles.on('load', () => { $('#mapErr').textContent = ''; });
    st.map.on('click', e => setLocation(e.latlng.lat, e.latlng.lng, 'map'));
  }
  $('#pinCenter').onclick = () => { if (st.map) { const c = st.map.getCenter(); setLocation(c.lat, c.lng, 'map'); } };

  $('#gpsBtn').onclick = () => {
    const btn = $('#gpsBtn'), info = $('#locInfo');
    if (!navigator.geolocation) { info.textContent = 'อุปกรณ์นี้ไม่รองรับ GPS กรุณาปักหมุดหรือพิมพ์สถานที่'; return; }
    btn.disabled = true; info.textContent = 'กำลังค้นหาตำแหน่ง... (ต้องอนุญาตการเข้าถึงตำแหน่ง)';
    navigator.geolocation.getCurrentPosition(p => {
      btn.disabled = false;
      setLocation(p.coords.latitude, p.coords.longitude, 'gps', p.coords.accuracy);
      if (st.map) st.map.setView([p.coords.latitude, p.coords.longitude], 17);
    }, err => {
      btn.disabled = false;
      info.textContent = ({ 1: 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง เปิดสิทธิ์ในการตั้งค่าเบราว์เซอร์ หรือปักหมุดบนแผนที่แทน', 2: 'หาตำแหน่งไม่ได้ ลองออกที่โล่งหรือปักหมุดบนแผนที่', 3: 'หาตำแหน่งนานเกินไป ลองใหม่หรือปักหมุดบนแผนที่' })[err.code] || 'หาตำแหน่งไม่สำเร็จ';
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  /* ---------- photo ---------- */
  function clearPhoto() {
    if (st.photoUrl) URL.revokeObjectURL(st.photoUrl);
    st.photo = null; st.photoUrl = null; $('#photo').value = ''; $('#photoPrev').classList.add('hidden');
  }
  $('#photo').onchange = e => {
    const f = e.target.files[0];
    if (st.photoUrl) URL.revokeObjectURL(st.photoUrl);
    st.photo = f || null; st.photoUrl = null;
    const err = f ? S.validateReport({ photo: f }).photo : '';
    $('#e-photo').textContent = err || '';
    if (f && !err) { st.photoUrl = URL.createObjectURL(f); $('#photoImg').src = st.photoUrl; $('#photoPrev').classList.remove('hidden'); }
    else $('#photoPrev').classList.add('hidden');
    if (err) { st.photo = null; e.target.value = ''; }
  };
  $('#photoRemove').onclick = () => { clearPhoto(); $('#photo').focus(); };
  $('#description').oninput = e => { $('#c-description').textContent = e.target.value.length + '/500'; };

  /* ---------- form values / validation ---------- */
  const val = () => ({
    animal: ($('input[name=animal]:checked') || {}).value,
    severity: ($('input[name=severity]:checked') || {}).value,
    description: $('#description').value, place: $('#place').value,
    location: st.location, photo: st.photo,
    name: $('#name').value, phone: $('#phone').value, consent: $('#consent').checked
  });
  const FIELDS = { animal: ['f-animal', 'ชนิดสัตว์'], severity: ['f-severity', 'ระดับความฉุกเฉิน'], description: ['description', 'อาการและเหตุการณ์'], location: ['place', 'ตำแหน่ง'], photo: ['photo', 'รูปถ่าย'], name: ['name', 'ชื่อผู้แจ้ง'], phone: ['phone', 'เบอร์โทร'], consent: ['consent', 'การยินยอม'] };
  function showErrors(errors) {
    Object.keys(FIELDS).forEach(k => {
      const p = $('#e-' + k); if (p) p.textContent = errors[k] || '';
      const el = $('#' + FIELDS[k][0]); if (el) el.setAttribute('aria-invalid', errors[k] ? 'true' : 'false');
    });
    const keys = Object.keys(errors), box = $('#errSummary');
    box.classList.toggle('hidden', !keys.length);
    box.innerHTML = keys.length ? `<p class="font-semibold text-wine">กรุณาแก้ ${keys.length} รายการ</p><ul class="mt-1 list-disc pl-5 text-sm">${keys.map(k => `<li><a class="underline" href="#${FIELDS[k][0]}" data-f="${FIELDS[k][0]}">${FIELDS[k][1]}: ${esc(errors[k])}</a></li>`).join('')}</ul>` : '';
    if (keys.length) { box.focus(); box.scrollIntoView({ block: 'center' }); }
  }
  $('#errSummary').onclick = e => {
    const a = e.target.closest('a[data-f]'); if (!a) return; e.preventDefault();
    const el = $('#' + a.dataset.f); (el.matches('fieldset') ? el.querySelector('input') : el).focus();
  };

  $('#rescueForm').onsubmit = e => {
    e.preventDefault();
    const v = val(), errors = S.validateReport(v);
    showErrors(errors);
    if (Object.keys(errors).length) return;
    st.draft = v; renderConfirm(v); $('#submitErr').classList.add('hidden'); showScreen('confirm');
  };

  function renderConfirm(v) {
    const loc = v.location ? `${v.location.lat.toFixed(5)}, ${v.location.lng.toFixed(5)} <a class="underline text-wine" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${v.location.lat}&mlon=${v.location.lng}#map=17/${v.location.lat}/${v.location.lng}">เปิดใน OpenStreetMap</a>` : 'ไม่ได้ปักหมุด';
    const rows = [
      ['ชนิดสัตว์', esc(aLabel(v.animal))], ['ระดับ', esc(sLabel(v.severity))], ['อาการ', esc(v.description.trim())],
      ['ตำแหน่ง', loc + (v.place.trim() ? '<br>' + esc(v.place.trim()) : '')],
      ['รูปถ่าย', v.photo ? `<img src="${st.photoUrl}" alt="รูปที่แนบ" class="h-20 w-20 rounded-lg object-cover">` : 'ไม่มี'],
      ['ผู้แจ้ง', esc(v.name.trim()) + ' · ' + esc(v.phone.trim())]
    ];
    $('#confirmList').innerHTML = rows.map(([k, x]) => `<div class="py-2 grid grid-cols-[6rem_1fr] gap-2"><dt class="font-semibold">${k}</dt><dd class="break-words">${x}</dd></div>`).join('');
  }
  $('#backEdit').onclick = () => showScreen('form');

  const ERR_TH = { STORAGE_UNAVAILABLE: 'บันทึกในเครื่องไม่ได้ (พื้นที่เต็มหรือเบราว์เซอร์บล็อก) ลองปิดโหมดส่วนตัวแล้วลองใหม่', VALIDATION: 'ข้อมูลไม่ถูกต้อง กลับไปแก้ไขแล้วลองใหม่', NOT_IMPLEMENTED: 'ยังไม่ได้เชื่อมต่อระบบหลังบ้าน' };
  $('#confirmBtn').onclick = async () => {
    const b = $('#confirmBtn'); b.disabled = true; $('#backEdit').disabled = true;
    $('#confirmSpin').classList.remove('hidden'); $('#confirmTxt').textContent = 'กำลังบันทึก...';
    $('#submitErr').classList.add('hidden');
    try {
      const rec = await S.createReport(st.draft);
      $('#caseId').textContent = rec.id; $('#copyMsg').textContent = '';
      showScreen('success');
    } catch (err) {
      const m = $('#submitErr'); m.textContent = ERR_TH[err.code] || 'เกิดข้อผิดพลาดที่ไม่คาดคิด ลองอีกครั้ง'; m.classList.remove('hidden'); m.focus?.();
    } finally {
      b.disabled = false; $('#backEdit').disabled = false; $('#confirmSpin').classList.add('hidden'); $('#confirmTxt').textContent = 'ยืนยันและบันทึกเคส';
    }
  };

  $('#copyId').onclick = async () => {
    const id = $('#caseId').textContent;
    try { await navigator.clipboard.writeText(id); $('#copyMsg').textContent = 'คัดลอกแล้ว'; }
    catch { $('#copyMsg').textContent = 'คัดลอกอัตโนมัติไม่ได้ กดค้างที่รหัสเพื่อคัดลอก'; }
  };
  $('#newReport').onclick = () => {
    $('#rescueForm').reset(); clearPhoto(); clearLocation(); st.draft = null; showErrors({}); $('#c-description').textContent = '0/500'; showScreen('form');
  };
  $('#goTrack').onclick = () => { location.hash = '#track'; };

  /* ---------- tracking ---------- */
  function caseCard(c) {
    const idx = S.STATUSES.findIndex(s => s.key === c.status);
    const steps = S.STATUSES.map((s, i) => `<li ${i === idx ? 'aria-current="step"' : ''} class="flex items-center gap-3 py-1 ${i <= idx ? 'font-semibold text-wine' : 'text-ink/50'}">
      <span class="h-6 w-6 shrink-0 rounded-full border-2 flex items-center justify-center text-xs ${i <= idx ? 'bg-wine border-wine text-cream' : 'border-ink/30'}" aria-hidden="true">${i < idx ? '✓' : i + 1}</span>
      <span>${s.th}${i === idx ? ' <span class="sr-only">(สถานะปัจจุบัน)</span>' : ''}</span></li>`).join('');
    const hist = c.history.map(h => `<li>${fmtTime(h.at)} — ${stLabel(h.status)}${h.demo ? ' (จำลอง)' : ''}</li>`).join('');
    return `<article class="card" aria-label="เคส ${esc(c.id)}">
      <div class="flex justify-between gap-2"><h3 class="font-display font-bold text-wine break-all">${esc(c.id)}</h3><span class="text-xs rounded-full bg-wine-light text-wine px-2 py-1 h-fit">${esc(sLabel(c.severity))}</span></div>
      <p class="text-sm text-ink/70">${esc(aLabel(c.animal))} · แจ้งเมื่อ ${fmtTime(c.createdAt)}</p>
      <p class="mt-2 text-sm">${esc(c.description)}</p>
      <ol class="mt-3" aria-label="สถานะเคส">${steps}</ol>
      <details class="mt-2 text-sm"><summary class="min-h-[44px] flex items-center cursor-pointer">ประวัติสถานะ</summary><ul class="pl-4 list-disc">${hist}</ul></details>
      <div class="mt-3 rounded-lg border-2 border-dashed border-gold-dark p-2 text-xs">
        <p><strong>ตัวทดสอบสำหรับนักพัฒนา:</strong> สถานะจริงต้องมาจากอาสาสมัคร/ผู้ดูแลผ่านระบบหลังบ้าน ปุ่มนี้เปลี่ยนสถานะในเครื่องนี้เท่านั้น</p>
        <button data-adv="${esc(c.id)}" class="btn-s mt-2 !min-h-[44px] text-sm" ${idx === S.STATUSES.length - 1 ? 'disabled' : ''}>จำลองเลื่อนสถานะ</button>
      </div></article>`;
  }
  async function loadTracking(focusId) {
    const list = $('#trackList'); $('#findMsg').textContent = '';
    list.innerHTML = '<p class="text-center py-6" role="status">กำลังโหลดเคส...</p>';
    try {
      const cases = await S.listCases();
      $('#clearData').classList.toggle('hidden', !cases.length);
      list.innerHTML = cases.length ? cases.map(caseCard).join('') : `<div class="card text-center py-8"><p class="text-4xl" aria-hidden="true">🐾</p><p class="font-semibold mt-2">ยังไม่มีเคสในเครื่องนี้</p><p class="text-sm text-ink/70 mt-1">เมื่อบันทึกเคส จะแสดงที่นี่</p><a href="#report" class="btn-p mt-4">แจ้งสัตว์บาดเจ็บ</a></div>`;
      if (focusId) { $('#h-track').focus(); }
    } catch (err) {
      list.innerHTML = `<div class="card text-center" role="alert"><p class="font-semibold text-wine">โหลดเคสไม่สำเร็จ</p><p class="text-sm mt-1">${esc(ERR_TH[err.code] || 'ลองอีกครั้ง')}</p><button id="retryTrack" class="btn-s mt-3">ลองใหม่</button></div>`;
      $('#retryTrack').onclick = () => loadTracking();
    }
  }
  $('#trackList').onclick = async e => {
    const b = e.target.closest('button[data-adv]'); if (!b) return;
    b.disabled = true;
    try { await S.advanceStatusDemo(b.dataset.adv); await loadTracking(); }
    catch (err) { $('#findMsg').textContent = ERR_TH[err.code] || 'เปลี่ยนสถานะไม่สำเร็จ'; b.disabled = false; }
  };
  $('#findForm').onsubmit = async e => {
    e.preventDefault();
    const id = S.normalizeId($('#findId').value), msg = $('#findMsg');
    if (!/^JSP-\d{8}-[A-Z2-9]{6}$/.test(id)) { msg.textContent = 'รูปแบบรหัสไม่ถูกต้อง เช่น JSP-20261207-AB23CD'; $('#findId').setAttribute('aria-invalid', 'true'); return; }
    $('#findId').setAttribute('aria-invalid', 'false'); msg.textContent = '';
    try {
      const c = await S.getCase(id);
      if (!c) { msg.textContent = 'ไม่พบเคสนี้ในเครื่องนี้ (ต้นแบบเก็บข้อมูลเฉพาะในเครื่องที่แจ้งเหตุ)'; return; }
      $('#trackList').innerHTML = caseCard(c) + '<button id="showAll" class="btn-s w-full">ดูเคสทั้งหมด</button>';
      $('#showAll').onclick = () => { $('#findId').value = ''; loadTracking(); };
    } catch (err) { msg.textContent = ERR_TH[err.code] || 'ค้นหาไม่สำเร็จ ลองอีกครั้ง'; }
  };
  $('#clearData').onclick = async () => {
    if (!$('#clearData').dataset.sure) { $('#clearData').dataset.sure = '1'; $('#clearData').textContent = 'แตะอีกครั้งเพื่อยืนยันการลบ'; return; }
    delete $('#clearData').dataset.sure; $('#clearData').textContent = 'ลบข้อมูลเคสทั้งหมดในเครื่องนี้';
    try { await S.clearLocalData(); loadTracking(); } catch (err) { $('#findMsg').textContent = ERR_TH[err.code] || 'ลบไม่สำเร็จ'; }
  };

  /* ---------- boot ---------- */
  initMap();
  route();
})();
      
