/* Roadbook: แปลคำสั่งไทย -> อังกฤษ อัตโนมัติ (ช่อง ptTh -> ptEn)
   Author: Patsin, 2026-12-01
   1) dict(th): แปลด้วยพจนานุกรม roadbook ในตัว (ออฟไลน์) คืน { text, complete }
      complete = false ถ้ามีคำไทยที่พจนานุกรมไม่รู้จัก
   2) online(th): แปลทั้งประโยคผ่าน MyMemory (ฟรี ไม่ต้องใช้ key) ใช้เมื่อ dict ไม่ครบและมีเน็ต
   Works in browser (window.RBT) and node (module.exports) สำหรับทดสอบ */
(function (root) {
  'use strict';
  var ONLINE_URL = 'https://api.mymemory.translated.net/get?langpair=th|en&q=';
  var ONLINE_TIMEOUT_MS = 6000;

  // พจนานุกรม: วลีเต็มใส่ไว้ด้วย เพราะไทยเรียง นาม+คุณศัพท์ กลับกับอังกฤษ (บ่อน้ำลึก = Deep pond)
  var DICT = {
    // ทิศทาง (ตรงกับ PRESETS ใน core.js)
    'เลี้ยวซ้ายหักศอก': 'Sharp left', 'เลี้ยวขวาหักศอก': 'Sharp right',
    'เลี้ยวซ้าย': 'Turn left', 'เลี้ยวขวา': 'Turn right',
    'เบี่ยงซ้าย': 'Bear left', 'เบี่ยงขวา': 'Bear right',
    'ชิดซ้าย': 'Keep left', 'ชิดขวา': 'Keep right',
    'ตรงไป': 'Straight on', 'กลับรถ': 'U-turn',
    // ทางแยก / จุด
    'สามแยก': 'T-junction', 'สี่แยก': 'Crossroads', 'ทางแยก': 'Junction', 'แยก': 'Junction',
    'วงเวียน': 'Roundabout', 'จุดเช็คเวลา': 'Time Control (TC)', 'จุดตรวจผ่าน': 'Passage Control (PC)',
    'จุดเริ่ม': 'Start', 'เส้นชัย': 'Finish', 'จุดพัก': 'Rest stop', 'เติมน้ำมัน': 'Refuel',
    'ปั๊มน้ำมัน': 'Fuel station', 'เขตชุมชน': 'Village', 'หมู่บ้าน': 'Village',
    // ผิวทาง / สภาพทาง
    'ทางลูกรัง': 'Gravel', 'ลูกรัง': 'Gravel', 'ทางดิน': 'Dirt track', 'ทางลาดยาง': 'Tarmac',
    'ทางคอนกรีต': 'Concrete', 'ทางแคบ': 'Narrow road', 'ทางขรุขระ': 'Rough road',
    'ทางลื่น': 'Slippery road', 'ทางชัน': 'Steep slope', 'ขึ้นเนิน': 'Uphill', 'ลงเนิน': 'Downhill',
    'เนินบังสายตา': 'Blind crest', 'โค้งหักศอก': 'Hairpin', 'โค้งอันตราย': 'Dangerous bend',
    'ข้ามน้ำ': 'Water crossing', 'ข้ามสะพาน': 'Cross bridge', 'ข้ามทางรถไฟ': 'Cross railway',
    'ลูกระนาด': 'Speed bump', 'บ่อน้ำลึก': 'Deep pond', 'สะพานแคบ': 'Narrow bridge',
    // คำเตือน
    'ระวัง': 'Caution:', 'อันตรายมาก': 'Extreme danger:', 'อันตราย': 'Danger:',
    'ห้ามตัด': 'Do not cut', 'จำกัดความเร็ว': 'Speed limit', 'ช้าลง': 'Slow down',
    // คำเดี่ยว
    'บ่อน้ำ': 'pond', 'บ่อ': 'pond', 'หลุม': 'pothole', 'แอ่งน้ำ': 'puddle',
    'สะพาน': 'bridge', 'ทางรถไฟ': 'railway', 'เนิน': 'crest', 'โค้ง': 'bend',
    'ร่อง': 'rut', 'คูน้ำ': 'ditch', 'ลำธาร': 'stream', 'คลอง': 'canal',
    'ต้นไม้': 'tree', 'เสาไฟ': 'power pole', 'วัด': 'temple', 'โรงเรียน': 'school',
    'ประตู': 'gate', 'รั้ว': 'fence', 'ทราย': 'sand', 'โคลน': 'mud', 'หิน': 'rocks',
    'ด้านซ้าย': 'on left', 'ด้านขวา': 'on right', 'ซ้าย': 'left', 'ขวา': 'right',
    'ลึก': 'deep', 'แคบ': 'narrow', 'ชัน': 'steep', 'ลื่น': 'slippery',
    'ใหญ่': 'large', 'เล็ก': 'small', 'ยาว': 'long', 'ทาง': 'road', 'และ': 'and'
  };
  // คุณศัพท์ไทยที่ตามหลังคำนาม -> ย้ายไปหน้าคำนามตอนแปล
  var ADJ = { 'ลึก': 1, 'แคบ': 1, 'ชัน': 1, 'ลื่น': 1, 'ใหญ่': 1, 'เล็ก': 1, 'ยาว': 1 };
  // รูปแบบที่มีตัวเลข (ทำก่อนตัดคำ)
  var RULES = [
    [/ออก(?:ทาง)?ที่\s*(\d+)/g, ', exit $1'],
    [/อีก\s*(\d+(?:\.\d+)?)\s*(?:ม\.|เมตร)/g, ' in $1 m '],
    [/(\d+(?:\.\d+)?)\s*(?:กม\.|กิโล(?:เมตร)?)/g, ' $1 km '],
    [/(\d+(?:\.\d+)?)\s*(?:ม\.|เมตร)/g, ' $1 m ']
  ];
  var KEYS = Object.keys(DICT).sort(function (a, b) { return b.length - a.length; });

  function capFirst(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function lowFirst(s) { return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; } // ไม่แตะตัวย่อ TC, PC

  /* แปลด้วยพจนานุกรม: th (string) -> { text, complete } */
  function dict(th) {
    var src = String(th || '').trim();
    if (!src) return { text: '', complete: true };
    if (DICT[src]) return { text: capFirst(DICT[src]), complete: true };
    var s = src;
    RULES.forEach(function (r) { s = s.replace(r[0], r[1]); });

    var tokens = [], complete = true, i = 0;
    while (i < s.length) {
      if (/\s/.test(s[i])) { i++; continue; }
      var key = null;
      for (var k = 0; k < KEYS.length; k++) if (s.startsWith(KEYS[k], i)) { key = KEYS[k]; break; }
      if (key) { tokens.push({ th: key, en: DICT[key] }); i += key.length; continue; }
      var m = s.slice(i).match(/^[^฀-๿\s]+/); // ตัวเลข / อังกฤษ / ! เก็บไว้ตามเดิม
      if (m) { tokens.push({ th: m[0], en: m[0] }); i += m[0].length; continue; }
      complete = false; i++; // ไทยที่ไม่รู้จัก
    }
    for (var j = 1; j < tokens.length; j++) {
      if (ADJ[tokens[j].th] && !ADJ[tokens[j - 1].th]) { var tmp = tokens[j - 1]; tokens[j - 1] = tokens[j]; tokens[j] = tmp; }
    }
    var words = tokens.map(function (t, n) { return n === 0 ? t.en : lowFirst(t.en); });
    var text = words.join(' ').replace(/\s+([,.])/g, '$1').replace(/^,\s*/, '').replace(/,(\S)/g, ', $1').trim();
    return { text: capFirst(text), complete: complete };
  }

  /* แปลออนไลน์: th -> Promise<string> (reject ถ้าเน็ตไม่มี / timeout / API error) */
  function online(th) {
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var to = setTimeout(function () { if (ctl) ctl.abort(); }, ONLINE_TIMEOUT_MS);
    return fetch(ONLINE_URL + encodeURIComponent(th), ctl ? { signal: ctl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        clearTimeout(to);
        var out = (j && j.responseStatus === 200 && j.responseData && j.responseData.translatedText) || '';
        if (!out) throw new Error('empty translation');
        return capFirst(out.trim());
      }, function (e) { clearTimeout(to); throw e; });
  }

  var api = { dict: dict, online: online, DICT: DICT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RBT = api;
})(typeof window !== 'undefined' ? window : this);
