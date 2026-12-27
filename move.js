/* ย้ายแอปจาก GitHub Pages ไป Cloudflare (v2.23)
   Purpose : แอปทำเล่มย้ายจาก https://patsin1981.github.io/Roadbook/ ไป https://roadbook.trackgridstudio.com/
             ข้อมูล (โปรเจกต์ localStorage rb.* + รูป IndexedDB rb-photos) ผูกกับที่อยู่ จึงต้องส่งข้ามไปเอง
   How     : ที่อยู่เดิม — แสดงแถบ "ย้ายข้อมูล" กดแล้วเปิดที่อยู่ใหม่ (?move=1) แล้วส่งข้อมูลด้วย postMessage
             ที่อยู่ใหม่ — เปิดจากที่อยู่เดิม (มี window.opener) บอกว่าพร้อม รับข้อมูล เขียนลงเครื่อง แล้วโหลดหน้าใหม่
             ตรวจ origin ทั้งสองฝั่ง; ถ้าส่งไม่ได้ (เช่นเปิดจากแอปที่ติดตั้ง) ใช้ "สำรองข้อมูล + รูป" แล้วเปิดไฟล์ที่ที่อยู่ใหม่แทน
   Author  : Patsin · 2026-12-27 */
(function () {
  'use strict';
  var OLD_ORIGIN = 'https://patsin1981.github.io';
  var NEW_ORIGIN = 'https://roadbook.trackgridstudio.com';
  var NEW_URL = NEW_ORIGIN + '/';
  var KEY_PREFIX = 'rb.';            // คีย์ localStorage ของแอปทำเล่ม (แอป Nav ใช้ rbn. ไม่ยุ่ง)
  var PH_DB = 'rb-photos', PH_STORE = 'p';
  var HIDE_KEY = 'rb.moveHide';      // ซ่อนแถบไว้ 1 วันเมื่อกด "ภายหลัง"

  var TH = (localStorage.getItem('rb.lang') || (navigator.language || 'th').slice(0, 2)) !== 'en';
  function T(th, en) { return TH ? th : en; }

  // ---------- อ่าน / เขียน ข้อมูล ----------
  // อ่านรูปทั้งหมดจาก IndexedDB (คืน [] ถ้าไม่มีฐาน)
  function readPhotos() {
    return new Promise(function (ok) {
      if (!window.indexedDB) return ok([]);
      var rq = indexedDB.open(PH_DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(PH_STORE, { keyPath: 'id' }); };
      rq.onerror = function () { ok([]); };
      rq.onsuccess = function () {
        try {
          var g = rq.result.transaction(PH_STORE, 'readonly').objectStore(PH_STORE).getAll();
          g.onsuccess = function () { ok(g.result || []); };
          g.onerror = function () { ok([]); };
        } catch (e) { ok([]); }
      };
    });
  }
  // เขียนรูปลง IndexedDB (ทับ id เดิม)
  function writePhotos(list) {
    return new Promise(function (ok, bad) {
      if (!list.length) return ok(0);
      var rq = indexedDB.open(PH_DB, 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore(PH_STORE, { keyPath: 'id' }); };
      rq.onerror = function () { bad(rq.error); };
      rq.onsuccess = function () {
        var x = rq.result.transaction(PH_STORE, 'readwrite'), s = x.objectStore(PH_STORE);
        list.forEach(function (r) { s.put(r); });
        x.oncomplete = function () { ok(list.length); };
        x.onerror = x.onabort = function () { bad(x.error || new Error('photos')); };
      };
    });
  }
  // เก็บทุกคีย์ rb.* จาก localStorage
  function readKeys() {
    var o = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(KEY_PREFIX) === 0 && k !== HIDE_KEY) o[k] = localStorage.getItem(k);
    }
    return o;
  }
  // จำนวนช่วงในโปรเจกต์ (ใช้บอกผู้ใช้ / ตรวจว่ามีข้อมูลอยู่แล้วไหม)
  function stageCount(text) {
    try { var p = JSON.parse(text || 'null'); return p && p.stages ? p.stages.length : 0; } catch (e) { return 0; }
  }

  // ---------- แถบบนสุด ----------
  function bar(html) {
    var d = document.createElement('div');
    d.id = 'moveBar';
    d.setAttribute('role', 'status');
    d.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:5000;background:#0B1D38;color:#fff;border:2px solid #1E7BFF;' +
      'border-radius:12px;padding:12px 14px;font:15px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45)';
    d.innerHTML = html;
    document.body.appendChild(d);
    return d;
  }
  var BTN = 'style="min-height:44px;margin:8px 8px 0 0;padding:0 14px;border-radius:10px;border:1px solid #2A4F86;background:#12284D;color:#fff;font:600 15px system-ui"';
  var BTNP = 'style="min-height:44px;margin:8px 8px 0 0;padding:0 14px;border-radius:10px;border:0;background:#1E7BFF;color:#fff;font:700 15px system-ui"';

  // ---------- ฝั่งที่อยู่เดิม (github.io) ----------
  function oldSide() {
    var hide = +localStorage.getItem(HIDE_KEY) || 0;
    if (hide > Date.now()) return;
    var n = stageCount(localStorage.getItem('rb.project.v1'));
    var d = bar('<b>' + T('แอปย้ายที่อยู่แล้ว', 'The app has moved') + '</b> → <a style="color:#6FB0FF" href="' + NEW_URL + '">roadbook.trackgridstudio.com</a><br>' +
      T('กด "ย้ายข้อมูล" เพื่อส่งโปรเจกต์ (' + n + ' ช่วง) และรูปไปที่อยู่ใหม่ แล้วใช้แอปที่ที่อยู่ใหม่ต่อ ที่อยู่นี้จะปิดในภายหลัง',
        'Press "Move data" to send the project (' + n + ' sections) and photos to the new address, then use the app there. This address will close later.') +
      '<div id="moveMsg" style="margin-top:6px;color:#9DB4D6"></div>' +
      '<button type="button" id="moveGo" ' + BTNP + '>' + T('ย้ายข้อมูล', 'Move data') + '</button>' +
      '<button type="button" id="moveLater" ' + BTN + '>' + T('ภายหลัง', 'Later') + '</button>');
    var msg = d.querySelector('#moveMsg');
    d.querySelector('#moveLater').onclick = function () { localStorage.setItem(HIDE_KEY, String(Date.now() + 864e5)); d.remove(); };
    d.querySelector('#moveGo').onclick = function () {
      var w = window.open(NEW_URL + '?move=1', '_blank');
      if (!w) { msg.textContent = T('เปิดหน้าใหม่ไม่ได้ (ถูกบล็อก) — ใช้ไฟล์ > สำรองข้อมูล + รูป แล้วเปิดไฟล์นั้นที่ที่อยู่ใหม่', 'Could not open the new page (blocked) — use File > Backup with photos and open that file at the new address'); return; }
      msg.textContent = T('กำลังรอหน้าใหม่ ...', 'Waiting for the new page ...');
      var sent = false, done = false;
      var timer = setTimeout(function () {
        if (!done) msg.textContent = T('หน้าใหม่ไม่ตอบ — ถ้าเปิดจากแอปที่ติดตั้งไว้ ให้เปิดที่อยู่เดิมใน Chrome แล้วกดอีกครั้ง หรือใช้ไฟล์ > สำรองข้อมูล + รูป',
          'The new page did not answer — if you opened this from the installed app, open the old address in Chrome and try again, or use File > Backup with photos');
      }, 20000);
      window.addEventListener('message', function on(e) {
        if (e.origin !== NEW_ORIGIN || !e.data) return;
        // หน้าใหม่อาจโหลดซ้ำเองตอนติดตั้ง service worker ครั้งแรก แล้วบอก "พร้อม" อีกรอบ: ส่งซ้ำได้ (เขียนทับค่าเดิม)
        if (e.data.t === 'rb-move-ready' && !done) {
          sent = true;
          msg.textContent = T('กำลังส่งข้อมูล ...', 'Sending data ...');
          readPhotos().then(function (ph) {
            w.postMessage({ t: 'rb-move-data', keys: readKeys(), photos: ph }, NEW_ORIGIN);
          });
        } else if (e.data.t === 'rb-move-done') {
          done = true;
          clearTimeout(timer);
          window.removeEventListener('message', on);
          msg.innerHTML = T('ย้ายเรียบร้อย: ' + e.data.stages + ' ช่วง, รูป ' + e.data.photos + ' รูป — ใช้แอปที่ <a style="color:#6FB0FF" href="' + NEW_URL + '">ที่อยู่ใหม่</a> ต่อได้เลย (ถ้าติดตั้งแอปไว้ ให้ติดตั้งใหม่จากที่อยู่ใหม่)',
            'Moved: ' + e.data.stages + ' sections, ' + e.data.photos + ' photos — carry on at the <a style="color:#6FB0FF" href="' + NEW_URL + '">new address</a> (if you installed the app, install it again from there)');
          localStorage.setItem('rb.movedAt', String(Date.now()));
        } else if (e.data.t === 'rb-move-cancel') {
          clearTimeout(timer);
          msg.textContent = T('ยกเลิกที่หน้าใหม่ — ข้อมูลที่ที่อยู่ใหม่ไม่เปลี่ยน', 'Cancelled on the new page — nothing changed there');
        }
      });
    };
  }

  // ---------- ฝั่งที่อยู่ใหม่ (Cloudflare) ----------
  function newSide() {
    if (!/[?&]move=1\b/.test(location.search)) return;
    // รับเสร็จแล้วแต่หน้าโหลดซ้ำ (service worker ติดตั้งครั้งแรก) หรือไม่ได้เปิดจากที่อยู่เดิม: เปิดแอปปกติ
    if (sessionStorage.getItem('rb.moveDone') === '1' || !window.opener) {
      try { sessionStorage.removeItem('rb.moveDone'); } catch (err) {}
      history.replaceState(null, '', location.pathname);
      return;
    }
    var d = bar(T('กำลังรับข้อมูลจากที่อยู่เดิม ...', 'Receiving data from the old address ...'));
    window.addEventListener('message', function on(e) {
      if (e.origin !== OLD_ORIGIN || !e.data || e.data.t !== 'rb-move-data') return;
      window.removeEventListener('message', on);
      var keys = e.data.keys || {}, photos = Array.isArray(e.data.photos) ? e.data.photos : [];
      var incoming = stageCount(keys['rb.project.v1']), here = stageCount(localStorage.getItem('rb.project.v1'));
      var again = sessionStorage.getItem('rb.moveGot') === '1'; // รอบซ้ำหลังหน้าโหลดใหม่ ไม่ต้องถามอีก
      if (here > 0 && !again && !confirm(T('ที่อยู่ใหม่มีโปรเจกต์อยู่แล้ว (' + here + ' ช่วง) แทนที่ด้วยข้อมูลจากที่อยู่เดิม (' + incoming + ' ช่วง)?\nแนะนำ: สำรองข้อมูลที่นี่ก่อน ถ้าไม่แน่ใจกด ยกเลิก',
        'The new address already has a project (' + here + ' sections). Replace it with the one from the old address (' + incoming + ' sections)?\nIf unsure, press Cancel and back it up first.'))) {
        e.source.postMessage({ t: 'rb-move-cancel' }, OLD_ORIGIN);
        d.remove();
        return;
      }
      try {
        Object.keys(keys).forEach(function (k) { if (k.indexOf(KEY_PREFIX) === 0) localStorage.setItem(k, keys[k]); });
      } catch (err) {
        d.textContent = T('เขียนข้อมูลไม่ได้ (พื้นที่เต็ม?) — ใช้ไฟล์สำรองแทน', 'Could not save (storage full?) — use a backup file instead');
        return;
      }
      try { sessionStorage.setItem('rb.moveGot', '1'); } catch (err) {}
      writePhotos(photos).catch(function () { return 0; }).then(function (np) {
        try { sessionStorage.setItem('rb.moveDone', '1'); } catch (err) {}
        e.source.postMessage({ t: 'rb-move-done', stages: incoming, photos: np }, OLD_ORIGIN);
        d.textContent = T('รับข้อมูลแล้ว: ' + incoming + ' ช่วง, รูป ' + np + ' รูป — กำลังเปิดแอป ...', 'Received: ' + incoming + ' sections, ' + np + ' photos — opening the app ...');
        setTimeout(function () { try { sessionStorage.removeItem('rb.moveGot'); sessionStorage.removeItem('rb.moveDone'); } catch (err) {} location.replace(NEW_URL); }, 1200);
      });
    });
    window.opener.postMessage({ t: 'rb-move-ready' }, OLD_ORIGIN);
  }

  function start() {
    if (location.origin === OLD_ORIGIN) oldSide();
    else if (location.origin === NEW_ORIGIN) newSide();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
