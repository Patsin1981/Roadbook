/* Rally Roadbook — app logic v1.2 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var APP_VER = '2.23.1';
  var KEY = 'rb.project.v1', NKEY = 'rb.nav.v1', RKEY = 'rb.rec.v1', LKEY = 'rb.lang', SKEY = 'rb.settings.v1', MKEY = 'rb.meta.v1';
  var COLORS = ['#0050B3', '#D0021B', '#007A3D', '#7A3EB1', '#E07000', '#00838F'];
  var TYPES = ['START', 'TULIP', 'TC', 'PC', 'CP', 'DANGER', 'INFO', 'FINISH', 'STOP', 'SVCIN', 'SVCOUT', 'PFIN', 'PFOUT', 'RGIN', 'RGOUT'];
  // WRC map colours: special stage red, road section blue, evacuation yellow; service / parc fermé are marked by their controls
  var KINDS = ['ss', 'liaison', 'service', 'pf', 'evac'];
  var KIND_COLOR = { ss: '#D0021B', liaison: '#0050B3', service: '#0050B3', pf: '#0050B3', evac: '#E6B800' };
  function kindOf(st) { return st && KINDS.indexOf(st.kind) >= 0 ? st.kind : 'ss'; }
  function stageColor(st) { return KIND_COLOR[kindOf(st)]; }
  var BRANCH_SET = [-135, -90, -45, 0, 45, 90, 135];
  var OSRM = 'https://router.project-osrm.org/route/v1/driving/';

  // ---------- Storage ----------
  var store = (function () {
    try { localStorage.setItem('rb.t', '1'); localStorage.removeItem('rb.t'); return localStorage; }
    catch (e) {
      console.warn('localStorage not available, using in-memory storage:', e.message);
      var m = {};
      return { getItem: function (k) { return k in m ? m[k] : null; }, setItem: function (k, v) { m[k] = v; }, removeItem: function (k) { delete m[k]; }, mem: true };
    }
  })();

  // ---------- Settings ----------
  var DEF = {
    lang: null, night: 'off', navDec: 2, alerts: [300, 100, 50], sound: true, vib: true, map: true, rec: true,
    offRoute: 40, navAcc: 50, recAcc: 30, markFx: true, layer: 'osm', drawSnap: true,
    clockOffset: 0, tsdFmt: 's', partial: 'point', hold: true, backup: true,
    paper: 'A5', coordFmt: 'ddm', xlPhotos: true, refMark: true, lineW: '4.5', xlLang: 'both', xlPageNo: 'off', xlFont: 'large', splitBox: 0, curve: 'sharp', navApp: 'gmaps',
    theme: 'royal'
  };
  var CFG = (function () {
    var raw = null, c = {};
    try { raw = store.getItem(SKEY); c = JSON.parse(raw || '{}') || {}; } catch (e) {}
    var o = Object.assign({}, DEF, c);
    if (!raw) { // carry over options saved by v1.1
      try {
        var n = JSON.parse(store.getItem(NKEY) || 'null');
        if (n) { ['sound', 'vib', 'map', 'rec'].forEach(function (k) { if (k in n) o[k] = n[k]; }); if (n.night) o.night = 'on'; }
        o.lang = store.getItem(LKEY) || null;
      } catch (e) {}
    }
    return o;
  })();
  function saveCfg() { try { store.setItem(SKEY, JSON.stringify(CFG)); } catch (e) {} }
  var META = (function () { try { return JSON.parse(store.getItem(MKEY) || 'null') || {}; } catch (e) { return {}; } })();
  function saveMeta() { try { store.setItem(MKEY, JSON.stringify(META)); } catch (e) {} }
  function isNight() {
    if (CFG.night === 'on') return true;
    if (CFG.night === 'auto') { var h = new Date().getHours(); return h >= 18 || h < 6; }
    return false;
  }
  function applyNight() { document.body.classList.toggle('night', S.mode !== 'org' && isNight()); }
  
  // ---------- Theme Colors ----------
  var THEMES = {
    // bb / bb2 / bbInk = สีปุ่มหลักของธีมกลางวัน (v2.22) — ปุ่มที่เลือก, ช่องระยะจุดถัดไป, เส้นกรอบ
    royal: { mark: '#4169E1', red: '#E74C3C', blue: '#4169E1', nightMark: '#5A7DC7', bb: '#1E7BFF', bb2: '#6FB0FF', bbInk: '#fff' },
    green: { mark: '#00B894', red: '#FF7675', blue: '#0984E3', nightMark: '#00A884', bb: '#00A884', bb2: '#55EFC4', bbInk: '#fff' },
    speed: { mark: '#FF6F00', red: '#D32F2F', blue: '#1976D2', nightMark: '#E65100', bb: '#F26B00', bb2: '#FFB074', bbInk: '#fff' },
    champion: { mark: '#FFD700', red: '#DC143C', blue: '#2C3E50', nightMark: '#C0A000', bb: '#F2C200', bb2: '#FFE066', bbInk: '#000' }
  };
  function applyTheme() {
    var theme = THEMES[CFG.theme] || THEMES.royal;
    document.documentElement.style.setProperty('--mark', theme.mark);
    document.documentElement.style.setProperty('--red', theme.red);
    document.documentElement.style.setProperty('--blue', theme.blue);
    document.documentElement.style.setProperty('--nightMark', theme.nightMark);
    document.documentElement.style.setProperty('--bb', theme.bb);
    document.documentElement.style.setProperty('--bb2', theme.bb2);
    document.documentElement.style.setProperty('--bbInk', theme.bbInk);
    
    // Update theme-color in meta tag
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.mark);
  }
  function alerts() { return (CFG.alerts || []).map(Number).filter(function (x) { return x > 0; }).sort(function (a, b) { return b - a; }); }

  // ---------- i18n ----------
  var LANG = CFG.lang || ((navigator.language || 'th').slice(0, 2) === 'th' ? 'th' : 'en');
  if (!I18N[LANG]) LANG = 'th';
  function t(k, v) {
    var s = (I18N[LANG] && I18N[LANG][k]) || I18N.th[k] || k;
    if (v) Object.keys(v).forEach(function (n) { s = s.split('{' + n + '}').join(v[n]); });
    return s;
  }
  function applyI18n() {
    document.documentElement.lang = LANG;
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) { el.placeholder = t(el.dataset.i18nPh); });
    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    $('fLayer').textContent = S.sat ? t('fab.map') : t('fab.sat');
    buildDlgLabels();
  }
  function setLang(l) { LANG = l; CFG.lang = l; saveCfg(); applyI18n(); renderAll(); if ($('setDlg').open) renderSettings(); }

  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }
  // roadbook distances use 3 decimals; the driving display uses the chosen setting
  function fmtKm(km, dec) { dec = dec == null ? 3 : dec; return km == null || !isFinite(km) ? '--.' + '---'.slice(0, dec) : km.toFixed(dec); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function rallyNow() { return Date.now() + (CFG.clockOffset || 0); }
  function fmtTod(ms) { var d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }

  // Buttons that change distance or timing mid-stage need a press-and-hold when that setting is on
  function act(el, fn, holdable) {
    var timer = null, fired = false;
    var need = function () { return holdable && CFG.hold; };
    el.addEventListener('click', function (e) {
      if (!need() || e.detail === 0) { fn.call(el, e); return; }
      if (!fired) toast(t('hold.hint'), 1500);
      fired = false;
    });
    el.addEventListener('pointerdown', function () {
      if (!need()) return;
      fired = false; el.classList.remove('holding'); void el.offsetWidth; el.classList.add('holding');
      timer = setTimeout(function () { fired = true; el.classList.remove('holding'); if (navigator.vibrate) navigator.vibrate(40); fn.call(el); }, 500);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
      el.addEventListener(ev, function () { clearTimeout(timer); el.classList.remove('holding'); });
    });
  }
  function topDialog() { var d = document.querySelectorAll('dialog[open]'); return d.length ? d[d.length - 1] : null; }
  function toast(msg, ms) {
    var el = $('toast'), host = topDialog() || document.body;
    if (el.parentNode !== host) host.appendChild(el); // an open dialog sits above the page, so the message must live inside it
    el.textContent = msg; el.hidden = false; el.onclick = null;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, ms || 2600);
  }
  // In-app replacement for confirm()/prompt(): resolves true / the typed text, or null when cancelled
  var askState = null;
  function ask(o) {
    if (askState) { askState.resolve(null); askState = null; }
    $('askTitle').textContent = o.title || '';
    $('askBody').textContent = o.body || ''; $('askBody').hidden = !o.body;
    $('askField').hidden = o.input == null;
    if (o.input != null) { $('askLbl').textContent = o.label || ''; $('askIn').value = o.input; }
    $('askOk').textContent = o.ok || t('common.ok'); $('askNo').textContent = o.cancel || t('common.cancel');
    $('askOk').className = o.danger ? 'danger-fill' : 'primary';
    $('askAlt').hidden = !o.alt; $('askAlt').textContent = o.alt || '';
    // o.choices: several answers as full-width buttons, the promise resolves with the chosen value
    var ch = $('askChoices'); ch.hidden = !o.choices; $('askOk').hidden = !!o.choices;
    ch.innerHTML = (o.choices || []).map(function (c, i) { return '<button type="button" data-ch="' + i + '"' + (c.primary ? ' class="primary"' : '') + '>' + RB.esc(c.label) + (c.note ? '<small>' + RB.esc(c.note) + '</small>' : '') + '</button>'; }).join('');
    ch.onclick = function (e) { var b = e.target.closest('[data-ch]'); if (b) askDone(o.choices[+b.dataset.ch].v); };
    return new Promise(function (resolve) {
      askState = { resolve: resolve, input: o.input != null };
      $('askDlg').showModal();
      if (o.input != null) setTimeout(function () { $('askIn').focus(); $('askIn').select(); }, 50);
    });
  }
  function askDone(v) { var st = askState; askState = null; if ($('askDlg').open) $('askDlg').close(); if (st) st.resolve(v); }
  $('askOk').onclick = function () { askDone(askState && askState.input ? $('askIn').value : true); };
  $('askNo').onclick = function () { askDone(null); };
  $('askAlt').onclick = function () { askDone('alt'); };
  $('askIn').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('askOk').click(); } };
  $('askDlg').addEventListener('cancel', function (e) { e.preventDefault(); askDone(null); });

  function typeName(type) { return type === 'TULIP' ? 'Tulip' : type === 'DANGER' ? t('type.danger') : type === 'INFO' ? 'Info' : RB.ZONE_CODES[type] ? t('type.' + type) : type; }
  function fmtClock(s) { s = Math.max(0, Math.floor(s)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' : '') + (m < 10 && h ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; }

  // ---------- Project ----------
  function newProject() { return { v: 1, name: t('proj.new'), stages: [] }; }
  function load() { try { var s = store.getItem(KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
  var saveT;
  function save() {
    clearTimeout(saveT);
    if (!META.dirtySince) { META.dirtySince = Date.now(); saveMeta(); }
    saveT = setTimeout(function () { try { store.setItem(KEY, JSON.stringify(P)); } catch (e) { toast(t('err.storageFull'), 5000); } }, 300);
    gcPhotos();
  }
  var S = { mode: 'org', stageId: null, sel: null, addMode: false, suggest: [], sat: false, ctrlOnly: false, draw: null };
  var P = load() || newProject();
  // v2.11: preset wording เฉียงซ้าย / เฉียงขวา became เบี่ยงซ้าย / เบี่ยงขวา; old points are converted when a project opens
  function fixWords(pr) {
    var n = 0;
    (pr.stages || []).forEach(function (st) { (st.points || []).forEach(function (p) {
      if (p.th && /เฉียง(?=ซ้าย|ขวา)/.test(p.th)) { p.th = p.th.replace(/เฉียง(?=ซ้าย|ขวา)/g, 'เบี่ยง'); n++; }
    }); });
    return n;
  }
  // v2.16: STOP is its own type (after the FINISH, outside the SS). Before that a STOP was entered or imported as a
  // FINISH box; such a box (code or imported name says STOP, not FINISH) becomes STOP when a project opens.
  function fixStops(pr) {
    var n = 0;
    (pr.stages || []).forEach(function (st) { (st.points || []).forEach(function (p) {
      if (p.type !== 'FINISH') return;
      var txt = (p.code || '') + ' ' + (p.note || '');
      var codeFin = /FINISH/i.test(p.code || '') && !/^FINISH$/i.test(p.code); // plain "FINISH" is only the default code an import gave it
      if (/\bSTOP\b/i.test(txt) && !codeFin && !/FINISH/i.test(p.note || '')) { p.type = 'STOP'; if (!p.code || /^FINISH$/i.test(p.code)) p.code = 'STOP'; n++; }
    }); });
    return n;
  }
  var fixedStops = fixStops(P);
  if (fixWords(P) + fixedStops) { try { store.setItem(KEY, JSON.stringify(P)); } catch (e) {} }
  // reopen on the stage that was in use last time (falls back to the first one)
  S.stageId = (function () {
    var last = null; try { last = store.getItem('rb.lastStage'); } catch (e) {}
    return P.stages.some(function (x) { return x.id === last; }) ? last : P.stages[0] ? P.stages[0].id : null;
  })();
  function rememberStage() { try { if (S.stageId) store.setItem('rb.lastStage', S.stageId); } catch (e) {} }
  var cumCache = new WeakMap();
  function stage() { return P.stages.filter(function (s) { return s.id === S.stageId; })[0] || null; }
  function cumOf(st) { var c = cumCache.get(st.track); if (!c) { c = RB.buildCum(st.track); cumCache.set(st.track, c); } return c; }
  function lenOf(st) { var c = cumOf(st); return c.length ? c[c.length - 1] : 0; }
  function fac(st) { return st && st.factor > 0 ? st.factor : 1; }
  function pts(st) { return RB.sortedPoints(st); }
  function addStage(name, track, points) {
    var st = { id: uid(), name: name, kind: 'ss', track: track, factor: 1, tsd: [], points: points || [] };
    if (typeof curBook === 'function' && curBook()) curBook().legs.push(st.id); // new legs join the book being worked on
    P.stages.push(st); save(); return st;
  }
  function nextStageName() { return 'SS' + (P.stages.length + 1); }

  // ---------- Map ----------
  var map = L.map('map', { zoomControl: false, preferCanvas: true }).setView([13.75, 100.5], 6);
  var osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, crossOrigin: 'anonymous', attribution: '&copy; OpenStreetMap' }).addTo(map);
  var sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 18, crossOrigin: 'anonymous', attribution: 'Imagery &copy; Esri' });
  var gTracks = L.layerGroup().addTo(map), gPins = L.layerGroup().addTo(map), gSug = L.layerGroup().addTo(map), gNav = L.layerGroup().addTo(map), gRec = L.layerGroup().addTo(map), gDraw = L.layerGroup().addTo(map), gArrows = L.layerGroup().addTo(map), gEdit = L.layerGroup().addTo(map), gNames = L.layerGroup().addTo(map), gPlaces = L.layerGroup().addTo(map);
  var draftMarker = null;
  function dot() { return L.divIcon({ className: '', html: '<div class="gpsdot"></div>', iconSize: [20, 20] }); }

  function setLayer(on) {
    if (on === S.sat) return;
    S.sat = on;
    if (on) { map.removeLayer(osm); sat.addTo(map); } else { map.removeLayer(sat); osm.addTo(map); }
    $('fLayer').textContent = on ? t('fab.map') : t('fab.sat');
    $('fImgOff').hidden = !on;
    applyImgOff(); if ($('ptDlg').open) drawPtMap();
  }
  $('fLayer').onclick = function () { setLayer(!S.sat); };
  $('fFit').onclick = fitStage;
  function fitStage() { var st = stage(); if (st && st.track.length) map.fitBounds(L.latLngBounds(st.track), { padding: [24, 24] }); }
  $('fAdd').onclick = function () { setAdd(!S.addMode); };
  function setAdd(on) {
    if (on) setPlaceMode(false);
    S.addMode = on; $('fAdd').setAttribute('aria-pressed', on); $('addHint').hidden = !on;
    map.getContainer().style.cursor = on ? 'crosshair' : '';
  }
  $('fFilter').onclick = function () { S.ctrlOnly = !S.ctrlOnly; this.setAttribute('aria-pressed', S.ctrlOnly); drawPins(); };
  $('fLocate').onclick = function () {
    if (!navigator.geolocation) return toast(t('err.noGps'));
    navigator.geolocation.getCurrentPosition(function (p) {
      var ll = [p.coords.latitude, p.coords.longitude];
      gNav.clearLayers(); L.marker(ll, { icon: dot(), interactive: false }).addTo(gNav);
      map.setView(ll, Math.max(map.getZoom(), 16));
    }, function (e) { toast(t('err.locate') + ': ' + e.message); }, { enableHighAccuracy: true, timeout: 15000 });
  };

  map.on('click', function (e) {
    if ($('ptDlg').open) return; // the box editor is open: the map is only for looking
    if (S.mode !== 'org') return;
    if (S.draw) return drawAdd(e.latlng.lat, e.latlng.lng);
    if (S.edit) return editTap(e.latlng);
    if (S.imgOff) return;
    if (S.placeMode) { setPlaceMode(false); return openPlace({ lat: e.latlng.lat, lon: e.latlng.lng }, true); }
    if (!S.addMode) return;
    var st = stage(); if (!st) return toast(t('err.needGpx'));
    var r = RB.project(st.track, cumOf(st), e.latlng.lat, e.latlng.lng);
    if (r.off > 60) return toast(t('err.farFromTrack', { m: Math.round(r.off) }));
    openPoint(newPointAt(st, r.d), true);
  });

  function newPointAt(st, d, angle, type) {
    var p = RB.pointAt(st.track, cumOf(st), d);
    var a = angle != null ? angle : RB.angleAt(st.track, cumOf(st), d, 30);
    type = type || (pts(st).length ? 'TULIP' : 'START');
    var ang = type === 'START' ? null : (Math.abs(a) < 12 ? 0 : Math.round(a / 5) * 5);
    var pre = type === 'TULIP' ? RB.nearestPreset(ang) : null;
    var pt = { id: uid(), d: d, lat: p[0], lon: p[1], type: type, danger: 1, angle: ang, branches: [], th: pre ? pre.th : '', en: pre ? pre.en : '', note: '', code: '', time: '' };
    if (RB.isControl(pt)) pt.code = RB.suggestCode(st.points, pt);
    if (CFG.curve && CFG.curve !== 'sharp') { pt.curve = CFG.curve; if (pt.curve === 'gps') refreshShape(st, pt, 200); }
    return pt;
  }
  // tulip from the real road: recomputed whenever the point moves along the route
  function refreshShape(st, p, len) {
    if (p.curve !== 'gps') return;
    len = len || (p.shape && p.shape.len) || 200;
    var r = RB.roadShape(st.track, cumOf(st), p.d, len);
    if (r) { r.len = len; if (p.osm) r.side = sideRoads(st, p.osm, r.tf); delete r.tf; p.shape = r; } else { p.curve = 'sharp'; delete p.shape; }
  }

  // An SS leg that carries road sections too (an SS merged with its Free run): only START → FINISH is the
  // special stage; the road before the START and after the FINISH keeps the Free run colour.
  // Returns [{track, color, ss}] pieces in driving order.
  // where the special stage itself runs inside an SS leg (metres along the track): START .. first FINISH after it;
  // the rest of a merged leg (road / Free run before or after) is not SS
  function ssRange(st) {
    if (kindOf(st) !== 'ss' || !st.track || st.track.length < 2) return null;
    var cum = cumOf(st), L0 = cum[cum.length - 1], ps = st.points || [];
    // the SS ends at the first FINISH after its START: a FINISH box, or any control whose code says FINISH
    // (a box set to another type by mistake, e.g. Regroup in with code "SS3, SS7 FINISH", still counts).
    // The STOP comes after the FINISH and is outside the SS; only when there is no FINISH at all does the SS end there.
    var isStart = function (p) { return p.type === 'START'; };
    var isFin = function (p) { return p.type === 'FINISH' || (RB.isControl(p) && p.type !== 'STOP' && /FINISH/i.test(p.code || '')); };
    var isStop = function (p) { return p.type === 'STOP' || (RB.isControl(p) && /STOP/i.test(p.code || '')); };
    var st0 = ps.filter(isStart).map(function (p) { return p.d; });
    var a = st0.length ? Math.min.apply(null, st0) : 0;
    var fin = ps.filter(function (p) { return isFin(p) && p.d > a + 30; }).map(function (p) { return p.d; });
    if (!fin.length) fin = ps.filter(function (p) { return isStop(p) && p.d > a + 30; }).map(function (p) { return p.d; });
    var b = fin.length ? Math.min.apply(null, fin) : L0;
    return { a: a, b: b, L: L0 };
  }
  function legPieces(st) {
    var tr = st.track, col = stageColor(st);
    if (kindOf(st) !== 'ss' || tr.length < 2) return [{ track: tr, color: col, ss: kindOf(st) === 'ss' }];
    var cum = cumOf(st), rg = ssRange(st), a = rg.a, b = rg.b, L0 = rg.L;
    if (b <= a) return [{ track: tr, color: col, ss: true }];
    var cut = function (from, to) {
      var out = [RB.pointAt(tr, cum, from)];
      for (var i = 0; i < tr.length; i++) if (cum[i] > from && cum[i] < to) out.push(tr[i]);
      out.push(RB.pointAt(tr, cum, to)); return out;
    };
    var road = KIND_COLOR.liaison, out = [];
    if (a > 30) out.push({ track: cut(0, a), color: road, ss: false });
    out.push({ track: a > 30 || b < L0 - 30 ? cut(a > 30 ? a : 0, b < L0 - 30 ? b : L0) : tr, color: col, ss: true });
    if (b < L0 - 30) out.push({ track: cut(b, L0), color: road, ss: false });
    return out;
  }
  function drawTracks() {
    gTracks.clearLayers();
    // every leg in its WRC colour; where one leg ends away from where the next starts (recording paused at
    // service / parc fermé) a thin dashed grey line shows the connection — it is never counted as distance
    // "All lines" off (default): only the selected leg is drawn, so lines that share roads don't get in the way;
    // the dashed links to the legs before and after it stay, they are where a Free run gets joined on
    var only = !CFG.allLines && S.stageId, extra = shownLegs();
    P.stages.forEach(function (st, i) {
      var nx = P.stages[i + 1];
      if (nx && st.track.length && nx.track.length && (!only || st.id === S.stageId || nx.id === S.stageId || (extra[st.id] && extra[nx.id]))) {
        var a = st.track[st.track.length - 1], b = nx.track[0], gap = RB.hav(a, b);
        if (gap > 20 && gap < 50000) {
          L.polyline([a, b], { color: '#555', weight: 2, dashArray: '4 6', opacity: .8, interactive: false }).addTo(gTracks);
          // wide invisible line on top so the gap is easy to tap: offers to join the two legs
          if (S.mode === 'org' && !S.draw && !S.edit) L.polyline([a, b], { color: '#000', weight: 22, opacity: 0.01 }).on('click', function (e) { L.DomEvent.stop(e); joinGap(i); }).addTo(gTracks);
        }
      }
      if (st.id === S.stageId || (only && !extra[st.id]) || !inBook(st)) return;
      L.polyline(st.track, { color: '#fff', weight: 6, opacity: .7, interactive: false }).addTo(gTracks);
      legPieces(st).forEach(function (pc) { L.polyline(pc.track, { color: pc.color, weight: 3.5, opacity: .85, interactive: false }).addTo(gTracks); });
      // Free run / service legs have no name tag; tapping the line shows the name for a moment
      if (kindOf(st) !== 'ss' && st.track.length > 1) L.polyline(st.track, { color: '#000', weight: 20, opacity: 0.01 }).on('click', function (e) {
        if (S.draw || S.edit || S.imgOff || S.addMode) return; // the tap belongs to the open tool
        L.DomEvent.stop(e); tapName(st, e.latlng);
      }).addTo(gTracks);
    });
    var st = stage();
    if (st) {
      L.polyline(st.track, { color: '#fff', weight: 10, opacity: .95, interactive: false }).addTo(gTracks);
      legPieces(st).forEach(function (pc) { L.polyline(pc.track, { color: pc.color, weight: 6, interactive: false }).addTo(gTracks); });
    }
    drawArrows(); drawNames();
  }
  // ---------- Places: marks off the route (HQ, service park, hospital ...) ----------
  // Kept in P.places = [{id, lat, lon, icon, name, note, photos}]; no km, not in the roadbook, but on the map,
  // in the Overview pictures, in KML / GPX, and one tap away from Google Maps / Waze.
  var PLACE_ICONS = [['hq', 'HQ', '#000000'], ['service', 'SVC', '#0050B3'], ['parc', 'PF', '#0050B3'], ['fuel', 'FUEL', '#2E7D32'],
    ['hospital', 'H', '#D0021B'], ['ambulance', '+', '#D0021B'], ['marshal', 'MAR', '#E65100'], ['spectator', 'VIEW', '#6A1B9A'],
    ['hotel', 'HOTEL', '#5D4037'], ['parking', 'P', '#1565C0'], ['other', '•', '#455A64']];
  function placeIcon(id) { for (var i = 0; i < PLACE_ICONS.length; i++) if (PLACE_ICONS[i][0] === id) return PLACE_ICONS[i]; return PLACE_ICONS[PLACE_ICONS.length - 1]; }
  function placeTitle(pl) { var ic = placeIcon(pl.icon); return pl.name ? (ic[0] === 'other' ? pl.name : ic[1] + ' ' + pl.name) : t('plc.' + ic[0]); }
  function setPlaceMode(on) {
    if (on && S.addMode) setAdd(false);
    S.placeMode = on; $('fPlace').setAttribute('aria-pressed', on); $('placeHint').hidden = !on;
    map.getContainer().style.cursor = on ? 'crosshair' : '';
  }
  $('fPlace').onclick = function () { setPlaceMode(!S.placeMode); };
  // "Lines" button: the selected leg is always drawn; tick other legs to draw them with it (kept with the project)
  function shownLegs() { var m = {}; (P.showLegs || []).forEach(function (id) { m[id] = 1; }); return m; }
  function linesBtn() {
    var n = (P.showLegs || []).filter(function (id) { return id !== S.stageId && P.stages.some(function (st) { return st.id === id; }); }).length;
    $('fAllLines').textContent = CFG.allLines ? t('lines.btnAll') : n ? t('lines.btnN', { n: n + 1 }) : t('fab.allLines');
    $('fAllLines').setAttribute('aria-pressed', !!CFG.allLines || n > 0);
  }
  function linesFill() {
    var list = curBook() ? bookStages(curBook()) : P.stages, on = shownLegs();
    $('linesList').innerHTML = '<label><input type="checkbox" id="linesEvery"' + (CFG.allLines ? ' checked' : '') + '> <b>' + t('lines.every') + '</b></label>' +
      list.map(function (st) {
        var sel = st.id === S.stageId;
        return '<label class="' + (CFG.allLines ? 'off' : '') + '"><input type="checkbox" data-line="' + st.id + '"' + (sel || on[st.id] ? ' checked' : '') + (sel || CFG.allLines ? ' disabled' : '') + '> <span><i class="kdot" style="background:' + stageColor(st) + '"></i> ' +
          RB.esc(st.name) + (sel ? ' <small>(' + t('lines.current') + ')</small>' : '') + '</span></label>';
      }).join('');
  }
  function linesApply() { save(); saveCfg(); linesBtn(); drawTracks(); }
  $('fAllLines').onclick = function () { linesFill(); $('linesDlg').showModal(); };
  $('linesList').onchange = function (e) {
    if (e.target.id === 'linesEvery') { CFG.allLines = e.target.checked; linesFill(); return linesApply(); }
    var c = e.target.closest('[data-line]'); if (!c) return;
    var id = c.dataset.line; P.showLegs = (P.showLegs || []).filter(function (x) { return x !== id; }); if (c.checked) P.showLegs.push(id);
    linesApply();
  };
  $('linesNear').onclick = function () { // the legs before and after the selected one, in running order
    var list = curBook() ? bookStages(curBook()) : driveOrder(P.stages), i = list.map(function (st) { return st.id; }).indexOf(S.stageId);
    CFG.allLines = false; P.showLegs = [list[i - 1], list[i + 1]].filter(Boolean).map(function (st) { return st.id; });
    linesFill(); linesApply();
  };
  $('linesAll').onclick = function () { CFG.allLines = true; linesFill(); linesApply(); };
  $('linesNone').onclick = function () { CFG.allLines = false; P.showLegs = []; linesFill(); linesApply(); };
  linesBtn();
  // the hint itself: no tapping on the map, take a pasted link / coordinates instead (starts at the map centre)
  $('placeHint').onclick = function () { var c = map.getCenter(); setPlaceMode(false); openPlace({ lat: c.lat, lon: c.lng }, true, true); };
  function drawPlaces() {
    gPlaces.clearLayers();
    var small = map.getZoom() < 13;
    (P.places || []).forEach(function (pl) {
      var ic = placeIcon(pl.icon);
      var m = L.marker([pl.lat, pl.lon], { draggable: S.mode === 'org', keyboard: false, zIndexOffset: 500,
        icon: L.divIcon({ className: 'plc-icon', iconSize: [0, 0], iconAnchor: [0, 0],
          html: '<div class="plc' + (small ? ' small' : '') + '" style="--c:' + ic[2] + '"><b>' + RB.esc(ic[1]) + '</b>' + (pl.name ? '<span>' + RB.esc(pl.name) + '</span>' : '') + '</div>' }) }).addTo(gPlaces);
      m.on('click', function (e) { L.DomEvent.stop(e); if (S.draw || S.edit || S.imgOff) return; openPlace(pl, false); });
      m.on('dragend', function () { var ll = m.getLatLng(); pl.lat = +ll.lat.toFixed(6); pl.lon = +ll.lng.toFixed(6); save(); toast(t('pl.moved'), 2000); });
    });
  }
  // "13.0912, 101.6034", "13.0912 101.6034" or a Google Maps link (…@13.09,101.60… / q=13.09,101.60 / !3d13.09!4d101.60)
  function parseLatLon(s) {
    s = String(s || '').trim(); if (!s) return null;
    try { s = decodeURIComponent(s); } catch (e) {}
    var m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(s) || /[@=](-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(s) || /(-?\d{1,2}\.\d{3,})\s*[, ]\s*(-?\d{1,3}\.\d{3,})/.exec(s);
    if (!m) return null;
    var la = +m[1], lo = +m[2];
    return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? [la, lo] : null;
  }
  var PL = null, plOrig = null, plIsNew = false;
  function openPlace(pl, isNew, focusPaste) {
    plOrig = isNew ? null : pl; plIsNew = !!isNew;
    PL = JSON.parse(JSON.stringify(pl)); PL.icon = PL.icon || 'hq'; PL.photos = PL.photos || [];
    $('plTitle').textContent = t(isNew ? 'pl.new' : 'pl.edit');
    $('plIcons').innerHTML = PLACE_ICONS.map(function (ic) { return '<button type="button" data-ic="' + ic[0] + '" style="--c:' + ic[2] + '"><b>' + RB.esc(ic[1]) + '</b>' + t('plc.' + ic[0]) + '</button>'; }).join('');
    $('plName').value = PL.name || ''; $('plNote').value = PL.note || ''; $('plPaste').value = '';
    $('plDel').hidden = isNew; plSync(); plPhotos();
    $('plDlg').showModal();
    if (focusPaste) setTimeout(function () { $('plPaste').focus(); }, 50);
  }
  function plSync() {
    $('plIcons').querySelectorAll('[data-ic]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.ic === PL.icon); });
    $('plPos').textContent = (+PL.lat).toFixed(5) + ', ' + (+PL.lon).toFixed(5);
  }
  $('plIcons').onclick = function (e) { var b = e.target.closest('[data-ic]'); if (b && PL) { PL.icon = b.dataset.ic; plSync(); } };
  $('plPaste').oninput = function () {
    var ll = parseLatLon(this.value); if (!ll || !PL) return;
    PL.lat = ll[0]; PL.lon = ll[1]; plSync(); toast(t('pl.posSet'), 1500);
  };
  $('plHere').onclick = function () {
    if (!navigator.geolocation) return toast(t('err.noGps'));
    toast(t('pl.locating'), 8000);
    navigator.geolocation.getCurrentPosition(function (p) {
      if (!PL) return;
      PL.lat = +p.coords.latitude.toFixed(6); PL.lon = +p.coords.longitude.toFixed(6); plSync(); toast(t('pl.posSet'), 1500);
    }, function () { toast(t('err.noGps'), 4000); }, { enableHighAccuracy: true, timeout: 15000 });
  };
  function plPhotos() {
    $('plPhList').innerHTML = PL.photos.map(function (x, i) {
      return '<div class="ph"><img data-ph="' + x.id + '" alt=""><div class="ph-ctl"><button type="button" class="danger-btn" data-phdel="' + i + '" aria-label="' + t('common.delete') + '">×</button></div></div>';
    }).join('');
    fillImgs($('plPhList'));
  }
  $('plPhList').onclick = function (e) {
    var x = e.target.closest('[data-phdel]'), im = e.target.closest('img[data-ph]');
    if (x) { PL.photos.splice(+x.dataset.phdel, 1); plPhotos(); } else if (im) openPhoto(im.dataset.ph, placeTitle(PL));
  };
  function addPlFiles(files) {
    if (!PL || !files.length) return;
    var target = PL; phBusy++; toast(t('ph.saving'), 20000);
    files.slice(0, PH_MAX).reduce(function (pr, f) {
      return pr.then(function () { return RBP.add(f).then(function (rec) { if (PL === target) { PL.photos.push({ id: rec.id }); plPhotos(); } }); });
    }, Promise.resolve()).then(function () { toast(t('ph.added'), 1500); }).catch(function () { toast(t('ph.fail'), 5000); }).then(function () { phBusy--; });
  }
  $('inPlCam').onchange = function () { addPlFiles([].slice.call(this.files)); this.value = ''; };
  $('inPlGal').onchange = function () { addPlFiles([].slice.call(this.files)); this.value = ''; };
  $('plOk').onclick = function () {
    if (!PL) return;
    PL.name = $('plName').value.trim(); PL.note = $('plNote').value.trim();
    PL.lat = +(+PL.lat).toFixed(6); PL.lon = +(+PL.lon).toFixed(6);
    P.places = P.places || [];
    if (plIsNew) { PL.id = 'pl' + uid(); P.places.push(PL); } else { var i = P.places.indexOf(plOrig); if (i >= 0) P.places[i] = PL; }
    save(); drawPlaces(); $('plDlg').close(); PL = null; gcPhotos();
  };
  $('plDel').onclick = function () {
    ask({ title: t('pl.delTitle', { n: placeTitle(PL) }), ok: t('common.delete'), danger: true }).then(function (ok) {
      if (!ok) return;
      P.places = (P.places || []).filter(function (x) { return x !== plOrig; });
      save(); drawPlaces(); $('plDlg').close(); PL = null; gcPhotos();
    });
  };
  $('plGo').onclick = function () { if (PL) openDirections(PL.lat, PL.lon); };
  $('plDlg').addEventListener('close', function () { PL = null; });
  // labels for the Overview pictures: the places inside the picture's area
  function placeLabels(box) {
    return (P.places || []).filter(function (pl) { return !box || (pl.lat <= box.n && pl.lat >= box.s && pl.lon <= box.e && pl.lon >= box.w); })
      .map(function (pl) { var ic = placeIcon(pl.icon); return { lat: pl.lat, lon: pl.lon, title: placeTitle(pl), kind: 'PLACE', fill: ic[2], ink: '#fff' }; });
  }

  // ---------- Stage name tags ----------
  // Every SS gets a small red tag pointing at its start. Tags are laid out in screen space; one that would cover
  // another is shown as a dot until you zoom in. The selected SS goes first so its tag always shows.
  var nameCtx = document.createElement('canvas').getContext('2d');
  function nameLayout() {
    var z = map.getZoom(), out = [], placed = [];
    nameCtx.font = '700 15px "Barlow Condensed", ' + getComputedStyle(document.body).fontFamily;
    P.stages.filter(function (st) { return kindOf(st) === 'ss' && st.track.length > 1 && st.name && inBook(st) && (CFG.allLines || !S.stageId || st.id === S.stageId || shownLegs()[st.id]); })
      .sort(function (a, b) { return (b.id === S.stageId) - (a.id === S.stageId); })
      .forEach(function (st) {
        var q = map.project(st.track[0], z), x = q.x + OFF, y = q.y + OFF;
        var w = Math.ceil(nameCtx.measureText(dispName(st)).width * 1.1) + 20, h = 22; // a little wider than measured: Thai falls back to another font
        var box = { x: x - w / 2, y: y - 9 - h, w: w, h: h + 9 };
        var show = st.id === S.stageId || !placed.some(function (b) { return rectsOverlap(b, box); });
        if (show) placed.push(box);
        out.push({ st: st, x: x, y: y, w: w, box: box, show: show });
      });
    return out;
  }
  function drawNames() {
    gNames.clearLayers();
    if (S.draw || S.edit) return;
    nameLayout().forEach(function (n) {
      var sel = n.st.id === S.stageId, c = stageColor(n.st);
      var html = n.show ? '<div class="ssn' + (sel ? ' sel' : '') + '" style="--c:' + c + '">' + RB.esc(dispName(n.st)) + '</div>'
        : '<div class="ssdot" style="--c:' + c + '"></div>';
      var m = L.marker(n.st.track[0], { keyboard: false, zIndexOffset: sel ? 400 : 300, icon: L.divIcon({ className: 'ssn-icon', html: html, iconSize: [0, 0], iconAnchor: [0, 0] }) }).addTo(gNames);
      // tapping another SS's tag selects that SS
      m.on('click', function (e) { L.DomEvent.stop(e); if (S.draw || S.edit || S.imgOff) return; if (!sel) selectStage(n.st.id, false); });
    });
  }
  var tapTimer = null;
  function tapName(st, ll) {
    gNames.eachLayer(function (l) { if (l._tap) gNames.removeLayer(l); });
    var c = stageColor(st), m = L.marker(ll, { interactive: false, keyboard: false, zIndexOffset: 600, icon: L.divIcon({ className: 'ssn-icon', iconSize: [0, 0], iconAnchor: [0, 0],
      html: '<div class="ssn tap' + (kindOf(st) === 'evac' ? ' dark' : '') + '" style="--c:' + c + '">' + RB.esc(st.name || '') + ' · ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km</div>' }) });
    m._tap = true; m.addTo(gNames);
    clearTimeout(tapTimer); tapTimer = setTimeout(function () { gNames.removeLayer(m); }, 3500);
  }
  // small arrows along the selected route every ~90 px, so it is clear which way it runs
  function drawArrows() {
    gArrows.clearLayers();
    var st = stage(); if (!st || st.track.length < 2) return;
    var z = map.getZoom(), c = map.getCenter(), mpp = 156543.03392 * Math.cos(c.lat * Math.PI / 180) / Math.pow(2, z);
    var cum = cumOf(st), L0 = cum[cum.length - 1], step = Math.max(30, 90 * mpp);
    if (L0 / step > 300) step = L0 / 300;
    var view = map.getBounds().pad(0.2), html = '<svg viewBox="0 0 20 20" width="18" height="18"><path d="M10 2 L17 16 L10 12 L3 16 Z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    for (var d = step / 2; d < L0; d += step) {
      var p = RB.pointAt(st.track, cum, d); if (!view.contains(p)) continue;
      var a = RB.pointAt(st.track, cum, Math.max(0, d - 6)), b = RB.pointAt(st.track, cum, Math.min(L0, d + 6));
      var brg = RB.bearing(a, b);
      L.marker(p, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'tarr', html: '<div style="transform:rotate(' + brg.toFixed(0) + 'deg)">' + html + '</div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(gArrows);
    }
  }
  map.on('zoomend moveend', function () { drawArrows(); if (S.edit) editRender(); applyImgOff(); });
  // ---------- Map pins with label decluttering ----------
  // Control labels are laid out in screen space each time the zoom changes:
  // 1) full label (code + km + time) placed where it doesn't overlap, with a leader line to the point
  // 2) if anything still overlaps: code-only labels
  // 3) if still overlapping: nearby controls share one label ("START / FINISH"); tapping it zooms in
  // Numbered tulip pins that would sit on top of another pin or a label are hidden until you zoom in.
  var OFF = 100000; // layout is done in shifted, unbounded space so labels of off-screen points still get placed
  function labelSize(code, lines) {
    var w = Math.max(code.length * 10.5, Math.max.apply(null, lines.map(function (l) { return l.length * 7.6; }).concat([0]))) + 18;
    return { w: Math.ceil(w), h: 24 + lines.length * 16 };
  }
  function layoutControls(st, ctrls) {
    var f = fac(st), z = map.getZoom();
    var base = ctrls.map(function (p) { var q = map.project([p.lat, p.lon], z); return { p: p, x: q.x + OFF, y: q.y + OFF }; });
    var dots = base.map(function (b) { return { x: b.x - 9, y: b.y - 9, w: 18, h: 18 }; })
      .concat(nameLayout().filter(function (n) { return n.show; }).map(function (n) { return n.box; })); // keep clear of SS name tags
    function attempt(mode, groups) {
      var items = groups.map(function (g) {
        var code = g.map(function (b) { return dispCode(b.p) || b.p.type; }).join(' / ');
        var lines = mode === 'full' && g.length === 1 ? [fmtKm(g[0].p.d * f / 1000) + ' km'].concat(g[0].p.time ? [g[0].p.time] : []) : [];
        var sz = labelSize(code, lines), cx = 0, cy = 0;
        g.forEach(function (b) { cx += b.x; cy += b.y; });
        return { g: g, code: code, lines: lines, x: cx / g.length, y: cy / g.length, w: sz.w, h: sz.h, gap: 12 };
      });
      RBO.placeLabels(items, 1e12, 1e12, dots);
      return { items: items, forced: items.filter(function (i) { return i.box.forced || items.some(function (o) { return o !== i && rectsOverlap(i.box, o.box); }); }).length };
    }
    var single = base.map(function (b) { return [b]; });
    var r = attempt('full', single);
    if (r.forced) r = attempt('code', single);
    if (r.forced) {
      // merge controls whose points are within 70 px of each other
      var groups = [], used = [];
      base.forEach(function (b, i) {
        if (used[i]) return; var g = [b]; used[i] = true;
        base.forEach(function (o, j) { if (!used[j] && Math.hypot(o.x - b.x, o.y - b.y) < 70) { g.push(o); used[j] = true; } });
        groups.push(g);
      });
      r = attempt('code', groups);
    }
    return r.items;
  }
  function rectsOverlap(a, b) { return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }
  function ctrlIcon(it) {
    var b = it.box, lx = b.x - it.x, ly = b.y - it.y, single = it.g.length === 1, p = it.g[0].p;
    var cls = single ? p.type : 'MULTI';
    var ex = Math.max(lx + 6, Math.min(lx + b.w - 6, 0)), ey = ly > 0 ? ly : ly + b.h < 0 ? ly + b.h : ly + b.h / 2;
    var html = '<svg class="lead" width="1" height="1"><line x1="0" y1="0" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '"/></svg>' +
      '<i class="cdot ' + cls + '"></i>' +
      '<div class="ctl-tag ' + cls + (single && S.sel === p.id ? ' sel' : '') + '" style="left:' + lx.toFixed(1) + 'px;top:' + ly.toFixed(1) + 'px;min-width:' + b.w + 'px;height:' + b.h + 'px">' +
      '<b>' + RB.esc(it.code) + (it.g.some(function (g) { return phList(g.p).length; }) ? '<i class="phm"></i>' : '') + '</b>' + it.lines.map(function (l) { return '<span>' + RB.esc(l) + '</span>'; }).join('') + '</div>';
    return L.divIcon({ className: 'ctl-icon', html: html, iconSize: [0, 0], iconAnchor: [0, 0] });
  }
  function drawPins() {
    gPins.clearLayers();
    var st = stage(); if (!st || S.draw || S.edit) return;
    var all = pts(st), ctrls = all.filter(RB.isControl), z = map.getZoom();
    var items = layoutControls(st, ctrls), blocked = [];
    items.forEach(function (it) {
      blocked.push(it.box);
      var single = it.g.length === 1, p = it.g[0].p, b0 = it.g[0];
      var ll = single ? [p.lat, p.lon] : map.unproject([it.x - OFF, it.y - OFF], z);
      var m = L.marker(ll, { draggable: single && S.mode === 'org', autoPan: true, icon: ctrlIcon(it), zIndexOffset: 500 }).addTo(gPins);
      if (single) {
        m.on('click', function () { if (S.mode === 'org' && !S.draw) { S.sel = p.id; renderRB(); drawPins(); openPoint(p, false); } });
        m.on('dragend', function () {
          var q = m.getLatLng(), r = RB.project(st.track, cumOf(st), q.lat, q.lng);
          p.d = r.d; p.lat = r.lat; p.lon = r.lon; refreshShape(st, p); save(); drawPins(); renderRB();
          toast(t('toast.moved', { km: fmtKm(p.d * fac(st) / 1000) }));
        });
      } else {
        m.on('click', function () { map.fitBounds(L.latLngBounds(it.g.map(function (g) { return [g.p.lat, g.p.lon]; })), { padding: [80, 80], maxZoom: 18 }); });
      }
      void b0;
    });
    if (S.ctrlOnly && S.mode === 'org') return;
    var shown = [];
    all.forEach(function (p, i) {
      if (RB.isControl(p)) return;
      var q = map.project([p.lat, p.lon], z), x = q.x + OFF, y = q.y + OFF, r = { x: x - 15, y: y - 15, w: 30, h: 30 };
      var keep = p.id === S.sel || !(shown.some(function (o) { return Math.hypot(o.x - x, o.y - y) < 26; }) || blocked.some(function (bx) { return rectsOverlap(r, bx); }));
      if (!keep) return;
      shown.push({ x: x, y: y });
      var m = L.marker([p.lat, p.lon], { draggable: S.mode === 'org', autoPan: true, icon: L.divIcon({ className: '', html: '<div class="pin ' + p.type + (S.sel === p.id ? ' sel' : '') + (phList(p).length ? ' hasph' : '') + '">' + (i + 1) + '</div>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(gPins);
      m.on('click', function () { if (S.mode === 'org' && !S.draw) { S.sel = p.id; renderRB(); drawPins(); openPoint(p, false); } });
      m.on('dragend', function () {
        var ll = m.getLatLng(), r2 = RB.project(st.track, cumOf(st), ll.lat, ll.lng);
        p.d = r2.d; p.lat = r2.lat; p.lon = r2.lon; refreshShape(st, p); save(); drawPins(); renderRB();
        toast(t('toast.moved', { km: fmtKm(p.d * fac(st) / 1000) }));
      });
    });
  }
  map.on('zoomend', function () { drawNames(); drawPins(); drawPlaces(); });
  function drawSuggest() {
    gSug.clearLayers();
    var st = stage(); if (!st || S.mode !== 'org') return;
    S.suggest.forEach(function (s) {
      var theme = THEMES[CFG.theme] || THEMES.royal;
      var c = L.circleMarker([s.lat, s.lon], { radius: 11, color: '#000', weight: 2, dashArray: '3 3', fillColor: theme.mark, fillOpacity: .5 }).addTo(gSug);
      c.on('click', function () { openPoint(newPointAt(st, s.d, s.angle), true); });
    });
  }

  // ---------- Header / modes ----------
  function renderStageSel() {
    var sel = $('stageSel'); sel.innerHTML = ''; sel.disabled = false;
    if (!P.stages.length) sel.innerHTML = '<option value="" disabled>' + RB.esc(t('stage.none')) + '</option>';
    renderBookSel();
    var b = curBook();
    (b ? bookStages(b) : P.stages).forEach(function (st) {
      var o = document.createElement('option'); o.value = st.id;
      o.textContent = st.name + '  ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km'; sel.appendChild(o);
    });
    var imp = document.createElement('option'); imp.value = '__import'; imp.textContent = t('stage.import'); sel.appendChild(imp);
    sel.value = S.stageId || '';
  }
  $('stageSel').onchange = function () {
    if (this.value === '__import') { this.value = S.stageId || ''; $('inAny').click(); return; }
    selectStage(this.value, true);
  };
  // one picker for both kinds of file: route files (.gpx) and backup files (.json)
  $('inAny').onchange = function () { var list = Array.prototype.slice.call(this.files || []); this.value = ''; importAnyFiles(list); };
  // files shared to the app from LINE / Files / Drive arrive through the service worker (share target)
  if (/[?&]shared=1/.test(location.search) && window.caches) {
    history.replaceState(null, '', location.pathname);
    caches.open('rb-share').then(function (c) {
      return c.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) {
          return c.match(k).then(function (r) { return r.blob().then(function (b) { return new File([b], decodeURIComponent(r.headers.get('x-name') || 'shared'), { type: b.type }); }); });
        })).then(function (files) { return caches.delete('rb-share').then(function () { return files; }); });
      });
    }).then(function (files) {
      if (!files.length) return toast(t('share.none'), 4000);
      setTimeout(function () { importAnyFiles(files); }, 300);
    }).catch(function () { toast(t('share.none'), 4000); });
  }
  function importAnyFiles(list) {
    // a shared file may come without a usual name: look inside, a backup starts with "{"
    var odd = list.filter(function (f) { return !/\.(json|gpx|kml|kmz)$/i.test(f.name); });
    if (odd.length) {
      return Promise.all(odd.map(function (f) { return f.slice(0, 200).text().then(function (x) { return { f: f, json: /^\s*\{/.test(x) }; }); })).then(function (r) {
        var rest = list.filter(function (f) { return odd.indexOf(f) < 0; });
        r.forEach(function (x) { rest.push(x.json ? new File([x.f], (x.f.name || 'shared') + '.json') : x.f); });
        importAnyFiles(rest.filter(function (f) { return /\.(json|gpx|kml|kmz)$/i.test(f.name) || odd.indexOf(f) >= 0; }).map(function (f) { return /\.(json|gpx|kml|kmz)$/i.test(f.name) ? f : new File([f], f.name + '.gpx'); }));
      });
    }
    var backups = list.filter(function (f) { return /\.json$/i.test(f.name); }), gpx = list.filter(function (f) { return !/\.json$/i.test(f.name); }); // gpx, kml or kmz
    if (gpx.length) importGpxFiles(gpx);
    if (backups.length) {
      var fr = new FileReader();
      fr.onload = function () { try { openProjectText(fr.result, backups[0].name); } catch (e) { toast(t('err.notProject')); } };
      fr.readAsText(backups[0]);
    }
  };
  function selectStage(id, fit) {
    if (S.toolCancel && id !== S.stageId) S.toolCancel();
    S.stageId = id; rememberStage(); S.sel = null; S.suggest = [];
    navResetMatch(); renderAll(); if (fit) fitStage();
  }
  document.querySelectorAll('.mode button').forEach(function (b) { b.onclick = function () { setMode(b.dataset.mode); }; });
  function setMode(m) {
    if (S.draw && m !== 'org') {
      if (S.draw.wps.length > 1) { drawCancel(function () { setMode(m); }); return; }
      drawEnd();
    }
    if (m !== 'org' && S.toolCancel) S.toolCancel(); // leaving the plan screen closes a line tool without keeping it
    S.mode = m; setAdd(false); setPlaceMode(false);
    ['org', 'rec', 'nav'].forEach(function (x) { document.body.classList.toggle('mode-' + x, x === m); });
    document.querySelectorAll('.mode button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.mode === m); });
    if (draftMarker) { map.removeLayer(draftMarker); draftMarker = null; }
    gNav.clearLayers(); gpsMarker = accCircle = null;
    if (m === 'nav') navDrawStatic();
    recDrawAll();
    drawTracks(); drawPins(); drawPlaces(); drawSuggest(); renderNav(); renderRec();
    setTimeout(function () {
      map.invalidateSize();
      var f = m === 'nav' ? N.fix : m === 'rec' ? R.fix : null;
      if (f && N.follow) map.setView([f.lat, f.lon], Math.max(map.getZoom(), 16));
    }, 60);
  }
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
      ['rb', 'stage', 'file'].forEach(function (k) { $('tab-' + k).hidden = k !== b.dataset.tab; });
    };
  });

  // ---------- Roadbook list ----------
  function tagHTML(p) {
    var w = p.type !== 'DANGER' && p.warn ? '<span class="tag WARN">' + '!'.repeat(p.warn) + '</span>' : '';
    return w + tagMain(p);
  }
  function tagMain(p) {
    if (p.type === 'TULIP') return '';
    if (p.type === 'DANGER') return '<span class="tag DANGER">' + t('type.danger') + ' ' + '!'.repeat(p.danger || 1) + '</span>';
    var txt = RB.isControl(p) ? (dispCode(p) || p.type) + (p.time ? '  ' + p.time : '') : typeName(p.type);
    return '<span class="tag ' + p.type + '">' + RB.esc(txt) + '</span>';
  }
  function symsHTML(p, size) {
    var a = (p.sym || []).filter(function (id) { return RBS.BY[id]; });
    return a.length ? '<span class="syms-inline">' + a.map(function (id) { return RBS.svg(id, size); }).join('') + '</span>' : '';
  }
  function instr(p) { var a = LANG === 'th' ? [p.th, p.en] : [p.en, p.th]; return { main: a[0] || a[1] || '', sub: a[0] ? a[1] : '' }; }
  var DUP_M = 20; // boxes closer than this to the previous one are usually a double mark
  function isDup(prev, p, f) { return !!prev && (p.d - prev.d) * f < DUP_M && !(RB.isControl(prev) && RB.isControl(p)); }
  function rowHTML(p, i, prevKm, f, dup) {
    var km = p.d * f / 1000, ins = instr(p);
    return '<div class="rb-row' + (p.type === 'DANGER' ? ' danger' : '') + (RB.isControl(p) ? ' ctrl' : '') + (dup ? ' dup' : '') + (S.sel === p.id ? ' sel' : '') + '" data-id="' + p.id + '">' +
      '<div><span class="rb-no">#' + (i + 1) + '</span><span class="rb-tot">' + fmtKm(km) + '</span><span class="rb-par">' + fmtKm(km - prevKm) + '</span></div>' +
      '<div class="rb-tulip">' + RB.tulipOf(p, { size: 56 }) + '</div>' +
      '<div class="rb-text">' + tagHTML(p) + (dup ? '<span class="dupw">' + t('rb.dup', { m: Math.round((km - prevKm) * 1000) }) + '</span>' : '') + (p.place ? '<span><b>' + RB.esc(p.place) + '</b></span>' : '') + (ins.main ? '<span>' + RB.esc(ins.main) + '</span>' : '') + (ins.sub ? '<span class="en">' + RB.esc(ins.sub) + '</span>' : '') + (p.note ? '<span class="en">' + RB.esc(p.note) + '</span>' : '') + symsHTML(p, 26) + thumbsHTML(p) + '</div></div>';
  }
  function renderRB() {
    var el = $('tab-rb'), st = stage();
    if (!st) {
      el.innerHTML = '<div class="empty"><b>' + t('rb.emptyTitle') + '</b>' + t('rb.emptyBody') +
        '<label class="btn">' + t('file.importGpx') + '<input type="file" accept=".gpx,.kml,.kmz,application/gpx+xml,application/vnd.google-earth.kml+xml,application/vnd.google-earth.kmz,application/xml,text/xml" multiple hidden id="inGpx2"></label>' +
        '<button id="eRec">' + t('rb.startRec') + '</button><button id="eDraw">' + t('rb.startDraw') + '</button></div>';
      $('inGpx2').onchange = function () { importGpxFiles(this.files); this.value = ''; };
      $('eRec').onclick = function () { setMode('rec'); };
      $('eDraw').onclick = drawStart;
      return;
    }
    var ps = pts(st), f = fac(st);
    if (!ps.length) { el.innerHTML = '<div class="empty"><b>' + t('rb.noPoints', { name: RB.esc(st.name) }) + '</b>' + t('rb.noPointsBody') + '</div>'; return; }
    var prev = 0, h = '';
    ps.forEach(function (p, i) { h += rowHTML(p, i, prev, f, isDup(ps[i - 1], p, f)); prev = p.d * f / 1000; });
    el.innerHTML = h;
    fillImgs(el);
    el.querySelectorAll('.rb-row').forEach(function (r) {
      r.onclick = function (e) {
        var p = st.points.filter(function (x) { return x.id === r.dataset.id; })[0];
        var im = e.target.closest('img[data-ph]');
        if (im) { openPhoto(im.dataset.ph, photoCaption(st, p)); return; }
        S.sel = p.id; map.setView([p.lat, p.lon], Math.max(map.getZoom(), 17)); renderRB(); drawPins(); openPoint(p, false);
      };
    });
  }

  // ---------- Splitting into legs ----------
  function legName(sg) {
    var lab = function (p) { return p ? (dispCode(p) || typeName(p.type)) : ''; };
    if (sg.kind === 'ss') return lab(sg.startP) || 'SS';
    if (sg.kind === 'service') return t('kind.service');
    if (sg.kind === 'pf') return lab(sg.startP) || t('kind.pf');
    return (lab(sg.startP) || 'Start') + ' → ' + (lab(sg.endP) || 'End');
  }
  function replaceStage(st, parts) {
    var idx = P.stages.indexOf(st);
    var made = parts.map(function (pt) {
      pt.points.forEach(function (q) { q.id = uid(); });
      return { id: uid(), name: pt.name, kind: pt.kind, color: KIND_COLOR[pt.kind], track: pt.track, factor: st.factor || 1, tsd: [], points: pt.points, section: st.section, leg: st.leg };
    });
    P.stages.splice.apply(P.stages, [idx, 1].concat(made));
    save(); selectStage(made[0].id, true);
    return made;
  }
  function autoSplit(st) {
    var plan = RB.planSplit(st), f = fac(st);
    if (plan.length < 2) return toast(t('split.none'), 5000);
    var list = plan.map(function (sg, i) { return (i + 1) + '. ' + t('kind.' + sg.kind) + '  ' + legName(sg) + '  ' + fmtKm((sg.b - sg.a) * f / 1000) + ' km'; }).join('\n');
    ask({ title: t('split.confirmTitle', { n: plan.length }), body: list + '\n\n' + t('split.confirmNote'), ok: t('split.go') }).then(function (ok) {
      if (!ok) return;
      var parts = plan.map(function (sg) { var r = RB.sliceStage(st, sg.a, sg.b); return { name: legName(sg), kind: sg.kind, track: r.track, points: r.points }; });
      replaceStage(st, parts); toast(t('split.done', { n: parts.length }), 4000);
    });
  }
  function splitAt(st, d) {
    var L0 = lenOf(st);
    if (d < 5 || d > L0 - 5) return toast(t('split.edge'));
    ask({ title: t('split.hereTitle'), body: t('split.hereBody', { km: fmtKm(d * fac(st) / 1000) }), ok: t('split.go') }).then(function (ok) {
      if (!ok) return;
      var a = RB.sliceStage(st, 0, d), b = RB.sliceStage(st, d, L0), k = kindOf(st);
      if ($('ptDlg').open) $('ptDlg').close();
      replaceStage(st, [{ name: st.name + ' (1)', kind: k, track: a.track, points: a.points }, { name: st.name + ' (2)', kind: k, track: b.track, points: b.points }]);
    });
  }

  // ---------- Stage panel ----------
  function renderStagePanel() {
    var el = $('tab-stage'), st = stage();
    if (!st) { el.innerHTML = '<div class="empty">' + t('stage.needGpx') + '</div>'; return; }
    var f = fac(st), L0 = lenOf(st);
    var tsdRows = (st.tsd || []).map(function (s, i) {
      return '<tr><td><input inputmode="decimal" data-tsd="' + i + '" data-k="fromKm" value="' + s.fromKm + '"></td><td><input inputmode="decimal" data-tsd="' + i + '" data-k="kmh" value="' + s.kmh + '"></td><td><button data-tsddel="' + i + '">' + t('common.delete') + '</button></td></tr>';
    }).join('');
    el.innerHTML =
      '<div class="group"><label class="field">' + t('stage.name') + '<input id="sName" value="' + RB.esc(dispName(st)) + '"></label>' +
      (curBook() ? '<p class="note">' + RB.esc(t('book.nameNote', { b: curBook().name, n: st.name })) + '</p>' : '') +
      '<span class="set-lbl">' + t('kind.label') + '</span><div class="seg wide kinds">' + KINDS.map(function (k) {
        return '<button type="button" data-kind="' + k + '" aria-pressed="' + (kindOf(st) === k) + '"><i class="kdot" style="background:' + KIND_COLOR[k] + '"></i>' + t('kind.' + k) + '</button>';
      }).join('') + '</div>' +
      '<div class="row2"><label class="field">Section<input id="sSection" value="' + RB.esc(st.section || '') + '"></label><label class="field">Leg<input id="sLeg" value="' + RB.esc(st.leg || '') + '"></label></div>' +
      '<button type="button" id="sGo" class="go-btn">' + t('go.start') + '</button>' +
      '<div class="row2"><button type="button" id="sToSvc">' + t('svc.to') + '</button><button type="button" id="sFromSvc">' + t('svc.from') + '</button></div>' +
      '<div class="row2"><button type="button" id="sEdit">' + t('tool.edit') + '</button><button type="button" id="sSnap">' + t('tool.snap') + '</button></div>' +
      '<div class="row2"><button type="button" id="sReverse">' + t('tool.reverse') + '</button>' + (st.trackOrig ? '<button type="button" id="sRestore">' + t('tool.restore') + '</button>' : '<span></span>') + '</div>' +
      '<button type="button" id="sCopy">' + t('copy.btn') + '</button>' +
      (P.stages[P.stages.indexOf(st) + 1] ? '<button type="button" id="sMerge">' + t('merge.next', { b: RB.esc(P.stages[P.stages.indexOf(st) + 1].name) }) + '</button>' : '') +
      '<div class="kv"><span>' + t('stage.lenGps') + '</span><b>' + (L0 / 1000).toFixed(3) + ' km</b><span>' + t('stage.lenAdj') + '</span><b>' + (L0 * f / 1000).toFixed(3) + ' km</b><span>' + t('stage.nPoints') + '</span><b>' + st.points.length + '</b></div></div>' +

      '<div class="group"><h3>' + t('stage.calTitle') + '</h3>' +
      '<label class="field">' + t('stage.factor') + '<input id="sFac" inputmode="decimal" value="' + f.toFixed(4) + '"></label>' +
      '<div class="row2"><label class="field">' + t('stage.calGps') + '<input id="cGps" inputmode="decimal" placeholder="' + (L0 / 1000).toFixed(2) + '"></label><label class="field">' + t('stage.calOdo') + '<input id="cOdo" inputmode="decimal"></label></div>' +
      '<button id="cApply">' + t('stage.calApply') + '</button><p class="note">' + t('stage.calNote') + '</p></div>' +

      '<div class="group"><h3>' + t('stage.detTitle') + '</h3>' +
      '<label class="field">' + t('stage.detThr') + '<select id="sThr"><option value="25">25°</option><option value="35" selected>35°</option><option value="50">50°</option></select></label>' +
      '<div class="row2"><button id="sDetect">' + t('stage.detShow') + '</button><button id="sClear">' + t('stage.detHide') + '</button></div>' +
      '<button id="sAddAll">' + t('stage.detAddAll') + '</button><p class="note" id="sDetNote">' + t('stage.detNote') + '</p></div>' +

      '<div class="group"><h3>' + t('split.title') + '</h3><button id="sSplit">' + t('split.auto') + '</button><p class="note">' + t('split.note') + '</p></div>' +

      '<div class="group"><h3>' + t('stage.trimTitle') + '</h3>' +
      '<div class="row2"><label class="field">' + t('stage.trimFrom') + '<input id="tFrom" inputmode="decimal" value="0.00"></label><label class="field">' + t('stage.trimTo') + '<input id="tTo" inputmode="decimal" value="' + (L0 * f / 1000).toFixed(2) + '"></label></div>' +
      '<button id="tApply">' + t('stage.trimApply') + '</button><p class="note">' + t('stage.trimNote') + '</p></div>' +

      '<div class="group"><h3>' + t('stage.tsdTitle') + '</h3>' +
      '<table class="tsd-table"><thead><tr><th>' + t('stage.tsdFrom') + '</th><th>km/h</th><th></th></tr></thead><tbody>' + tsdRows + '</tbody></table>' +
      '<button id="tsdAdd">' + t('stage.tsdAdd') + '</button><p class="note">' + t('stage.tsdNote') + '</p></div>' +

      '<div class="group"><h3>Overview</h3><button id="sOverview">' + t('ov.png') + '</button><p class="note">' + t('ov.note') + '</p></div>' +
      '<div class="group"><button id="sDel" class="danger-btn">' + t('stage.delete') + '</button></div>';

    $('sName').onchange = function () { st.name = unmapText(this.value.trim()) || st.name; save(); renderStageSel(); drawNames(); drawPins(); };
    $('sSection').onchange = function () { st.section = this.value.trim(); save(); };
    $('sOverview').onclick = exportOverviewPng;
    $('sGo').onclick = function () { var a = stageStart(st); openDirections(a[0], a[1]); };
    $('sEdit').onclick = function () { editStart(st); };
    $('sToSvc').onclick = function () { svcLine(st, 'to'); };
    $('sFromSvc').onclick = function () { svcLine(st, 'from'); };
    $('sSnap').onclick = function () { snapStage(st); };
    $('sReverse').onclick = function () { reverseStage(st); };
    if ($('sMerge')) $('sMerge').onclick = function () { mergeNext(P.stages.indexOf(st), false); };
    $('sCopy').onclick = function () { copyStage(st); };
    if ($('sRestore')) $('sRestore').onclick = function () {
      ask({ title: t('tool.restoreTitle'), body: t('tool.restoreBody'), ok: t('tool.restore') }).then(function (ok) { if (ok) { var o = st.trackOrig; delete st.trackOrig; setTrack(st, o, false); toast(t('tool.restored')); } });
    };
    $('sLeg').onchange = function () { st.leg = this.value.trim(); save(); };
    el.querySelectorAll('[data-kind]').forEach(function (b) { b.onclick = function () { st.kind = b.dataset.kind; save(); drawTracks(); renderStagePanel(); }; });
    $('sSplit').onclick = function () { autoSplit(st); };
    $('sFac').onchange = function () {
      var v = parseFloat(this.value); if (!(v > 0.8 && v < 1.2)) { toast(t('err.factorRange')); this.value = f.toFixed(4); return; }
      st.factor = v; save(); renderAll();
    };
    $('cApply').onclick = function () {
      var g = parseFloat($('cGps').value) || L0 / 1000, o = parseFloat($('cOdo').value);
      if (!(o > 0 && g > 0)) return toast(t('err.needOdo'));
      var v = o / g; if (!(v > 0.8 && v < 1.2)) return toast(t('err.calOff'));
      st.factor = +v.toFixed(4); save(); renderAll(); toast(t('toast.factor', { f: st.factor.toFixed(4) }));
    };
    $('sDetect').onclick = function () {
      var have = pts(st);
      S.suggest = RB.detectTurns(st.track, cumOf(st), { threshold: +$('sThr').value }).filter(function (s) { return !have.some(function (p) { return Math.abs(p.d - s.d) < 40; }); });
      drawSuggest(); $('sDetNote').textContent = t('stage.detFound', { n: S.suggest.length });
    };
    $('sClear').onclick = function () { S.suggest = []; drawSuggest(); };
    $('sAddAll').onclick = function () {
      if (!S.suggest.length) return toast(t('err.detFirst'));
      ask({ title: t('confirm.addAll', { n: S.suggest.length }), ok: t('common.add') }).then(function (ok) {
        if (!ok) return;
        S.suggest.forEach(function (s) { st.points.push(newPointAt(st, s.d, s.angle, 'TULIP')); });
        S.suggest = []; save(); renderAll(); toast(t('toast.addedCheck'), 4000);
      });
    };
    $('tApply').onclick = function () {
      var a = parseFloat($('tFrom').value) * 1000 / f, b = parseFloat($('tTo').value) * 1000 / f;
      if (!(isFinite(a) && isFinite(b) && b - a > 20)) return toast(t('err.trimRange'));
      var drop = st.points.filter(function (p) { return p.d < a - 0.5 || p.d > b + 0.5; }).length;
      ask({ title: t('confirm.trimTitle'), body: t('confirm.trim', { a: (a * f / 1000).toFixed(3), b: (b * f / 1000).toFixed(3), n: drop }), ok: t('stage.trimApply'), danger: drop > 0 }).then(function (ok) {
        if (!ok) return;
        var r = RB.trimStage(st, a, b); st.track = r.track; st.points = r.points;
        S.suggest = []; navResetMatch(); save(); renderAll(); fitStage(); toast(t('toast.trimmed'));
      });
    };
    el.querySelectorAll('[data-tsd]').forEach(function (inp) {
      inp.onchange = function () { var v = parseFloat(inp.value); if (isFinite(v)) { st.tsd[+inp.dataset.tsd][inp.dataset.k] = v; save(); } };
    });
    el.querySelectorAll('[data-tsddel]').forEach(function (b) { b.onclick = function () { st.tsd.splice(+b.dataset.tsddel, 1); save(); renderStagePanel(); }; });
    $('tsdAdd').onclick = function () {
      st.tsd = st.tsd || []; var last = st.tsd[st.tsd.length - 1];
      st.tsd.push({ fromKm: last ? +(last.fromKm + 1).toFixed(2) : 0, kmh: last ? last.kmh : 40 }); save(); renderStagePanel();
    };
    $('sDel').onclick = function () {
      ask({ title: t('confirm.delStageTitle', { name: st.name }), body: t('confirm.delStage', { n: st.points.length }), ok: t('common.delete'), danger: true }).then(function (ok) {
        if (!ok) return;
        P.stages = P.stages.filter(function (x) { return x !== st; }); S.stageId = P.stages[0] ? P.stages[0].id : null; save(); renderAll(); fitStage();
      });
    };
  }

  // ---------- Point dialog ----------
  var D = null, Dorig = null, Dnew = false, DautoCode = false, DthPrev = '', enOldTh = '';
  function buildDlgLabels() {
    $('ptTypes').innerHTML = TYPES.map(function (k) { return '<button type="button" data-type="' + k + '">' + typeName(k) + '</button>'; }).join('');
    $('ptPresets').innerHTML = RB.PRESETS.map(function (p) { return '<button type="button" data-a="' + p.a + '" title="' + (LANG === 'th' ? p.th : p.en) + '">' + RB.tulipSVG(p.a, [], { size: 40, stroke: 7 }) + '</button>'; }).join('') +
      '<button type="button" data-a="none" title="' + t('pt.noArrow') + '">' + RB.tulipSVG(null, [], { size: 40, stroke: 7 }) + '</button>';
    $('ptBranches').innerHTML = BRANCH_SET.map(function (a) { return '<button type="button" data-b="' + a + '" aria-label="' + a + '°">' + RB.tulipSVG(null, [a], { size: 28, stroke: 7 }) + '</button>'; }).join('');
    var groups = [['ctrl', t('sym.gCtrl')], ['road', t('sym.gRoad')], ['sign', t('sym.gSign')], ['mark', t('sym.gMark')]];
    stkPickBase = '<button type="button" data-stk-add="label" class="stk-label"><span class="lbl-board">ABC</span><span>' + t('stk.label') + '</span></button>' +
      RBS.LIST.map(function (x) { return '<button type="button" data-stk-add="' + x.id + '">' + RBS.svg(x.id, 30) + '<span>' + RB.esc(LANG === 'th' ? x.th : x.en) + '</span></button>'; }).join('');
    $('ptSyms').innerHTML = groups.map(function (g) {
      return '<h4>' + g[1] + '</h4><div class="symgrid">' + RBS.LIST.filter(function (x) { return x.g === g[0]; }).map(function (x) {
        return '<button type="button" data-sym="' + x.id + '" aria-pressed="false">' + RBS.svg(x.id, 32) + '<span>' + RB.esc(LANG === 'th' ? x.th : x.en) + '</span></button>';
      }).join('') + '</div>';
    }).join('');
    if (D) syncDlg();
  }
  (function wireDlg() {
    $('ptTypes').onclick = function (e) {
      var b = e.target.closest('[data-type]'); if (!b) return;
      D.type = b.dataset.type;
      if (RB.isControl(D) && (!D.code || DautoCode)) { D.code = RB.suggestCode(stage().points, D); DautoCode = true; }
      if (D.type === 'STOP') addStopSigns(D);
      if (!RB.isControl(D) && DautoCode) { D.code = ''; }
      syncDlg();
    };
    $('ptDanger').onclick = function (e) {
      var b = e.target.closest('[data-lv]'); if (!b) return;
      var lv = +b.dataset.lv;
      if (D.type === 'DANGER') D.danger = Math.max(1, lv); else if (lv) D.warn = lv; else delete D.warn;
      syncDlg();
    };
    $('ptPresets').onclick = function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var oldPre = RB.nearestPreset(D.angle);
      D.angle = b.dataset.a === 'none' ? null : +b.dataset.a;
      var pre = RB.nearestPreset(D.angle);
      if (pre && (!D.th || (oldPre && D.th === oldPre.th))) D.th = pre.th;
      if (pre && (!D.en || (oldPre && D.en === oldPre.en))) D.en = pre.en; DthPrev = D.th || '';
      syncDlg();
    };
    $('ptAngle').oninput = function () { D.angle = +this.value; syncDlg(true); };
    $('ptRound').onclick = function () { D.round = !D.round; syncDlg(); };
    $('ptGo').onclick = function () { if (D) openDirections(D.lat, D.lon); };
    $('ptCurve').onclick = function (e) {
      var b = e.target.closest('[data-curve]'); if (!b) return;
      if (b.dataset.curve === 'hand' && !(D.hand && D.hand.pts && D.hand.pts.length >= 2)) return padOpen('route'); // nothing drawn yet: open the drawing screen
      D.curve = b.dataset.curve;
      if (D.curve === 'gps') { refreshShape(stage(), D, (D.shape && D.shape.len) || 200); if (D.curve !== 'gps') toast(t('pt.shapeNone')); }
      syncDlg();
    };
    $('ptShapeLen').onclick = function (e) { var b = e.target.closest('[data-slen]'); if (b) { refreshShape(stage(), D, +b.dataset.slen); syncDlg(); } };
    $('ptLead').onclick = function (e) { var b = e.target.closest('[data-lead]'); if (!b) return; if (b.dataset.lead === 'auto') delete D.lead; else D.lead = +b.dataset.lead; syncDlg(); };
    $('ptSplit').onclick = function () { splitAt(stage(), D.d); };
    $('ptRoad').onclick = function (e) { var b = e.target.closest('[data-road]'); if (b) { D.road = b.dataset.road; syncDlg(); } };
    $('ptSyms').onclick = function (e) {
      var b = e.target.closest('[data-sym]'); if (!b) return;
      var a = D.sym = (D.sym || []).slice(), i = a.indexOf(b.dataset.sym);
      if (i >= 0) a.splice(i, 1); else a.push(b.dataset.sym);
      syncDlg();
    };
    $('ptBranches').onclick = function (e) {
      var b = e.target.closest('[data-b]'); if (!b) return; var a = +b.dataset.b, i = D.branches.indexOf(a);
      if (i >= 0) { D.branches.splice(i, 1); if (D.bopt) delete D.bopt[a]; } else D.branches.push(a); syncDlg();
    };
    document.querySelectorAll('[data-nudge]').forEach(function (b) {
      b.onclick = function () {
        var st = stage(), f = fac(st), nd = Math.max(0, Math.min(lenOf(st), D.d + (+b.dataset.nudge) / f));
        var p = RB.pointAt(st.track, cumOf(st), nd); D.d = nd; D.lat = p[0]; D.lon = p[1]; refreshShape(st, D); syncDlg(); showDraft(); drawPtMap();
      };
    });
    // ---------- แปลช่องไทย -> ช่อง EN อัตโนมัติ (translate.js) ----------
    // เติม EN ให้เมื่อช่อง EN ว่าง หรือยังเป็นคำแปลอัตโนมัติของข้อความไทยเดิม; ถ้าพิมพ์ EN เอง จะไม่ทับ
    var EN_DELAY_MS = 450, enTimer = null, enReq = 0;
    function enIsAuto(oldTh) {
      if (!D.en) return true;
      return !!(window.RBT && oldTh && D.en === RBT.dict(oldTh).text);
    }
    function autoEn() {
      if (!window.RBT || !D) return;
      if (enTimer === null) enOldTh = DthPrev; // ข้อความไทยก่อนเริ่มพิมพ์รอบนี้
      clearTimeout(enTimer);
      enTimer = setTimeout(function () {
        enTimer = null;
        if (!D) return; // กล่องปิดไปแล้ว
        var oldTh = enOldTh, th = D.th || '';
        DthPrev = th;
        if (!enIsAuto(oldTh)) return;
        var r = RBT.dict(th), my = D, id = ++enReq;
        D.en = r.text; $('ptEn').value = r.text;
        if (r.complete || !th.trim() || !navigator.onLine) return;
        RBT.online(th).then(function (txt) {
          // ยังเป็นกล่องเดิม ข้อความไทยไม่เปลี่ยน และ EN ยังเป็นค่าที่ระบบเติม
          if (id !== enReq || D !== my || !$('ptDlg').open || (D.th || '') !== th || D.en !== r.text) return;
          D.en = txt; $('ptEn').value = txt;
        }).catch(function (e) { console.warn('[translate] online failed:', e && e.message); });
      }, EN_DELAY_MS);
    }
    var fmap = { ptTh: 'th', ptEn: 'en', ptNote: 'note', ptCode: 'code', ptTime: 'time', ptPlace: 'place' };
    Object.keys(fmap).forEach(function (id) {
      $(id).oninput = function () { D[fmap[id]] = id === 'ptCode' ? unmapText(this.value.toUpperCase()) : this.value; if (id === 'ptCode') DautoCode = false; if (id === 'ptTh') autoEn(); };
      $(id).onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); this.blur(); } };
    });
    $('ptSave').onclick = function () {
      var st = stage();
      D.code = (D.code || '').trim();
      if (!D.photos || !D.photos.length) delete D.photos;
      if (D.curve !== 'gps') { delete D.shape; delete D.osm; }
      if (D.stk && !D.stk.length) delete D.stk;
      if (D.bopt && !Object.keys(D.bopt).length) delete D.bopt;
      if (Dnew) st.points.push(D); else { if (!D.photos) delete Dorig.photos; if (typeof D.lead !== 'number') delete Dorig.lead; if (!D.shape) delete Dorig.shape; ['osm', 'stk', 'bopt', 'hand'].forEach(function (k) { if (!D[k]) delete Dorig[k]; }); Object.assign(Dorig, D); }
      S.sel = D.id; save(); $('ptDlg').close(); renderAll();
    };
    $('ptDel').onclick = function () {
      var st = stage(), id = D.id;
      var go = function () { st.points = st.points.filter(function (p) { return p.id !== id; }); S.sel = null; save(); if ($('ptDlg').open) $('ptDlg').close(); renderAll(); };
      if (Dnew) return go();
      ask({ title: t('confirm.delPoint'), ok: t('common.delete'), danger: true }).then(function (ok) { if (ok) go(); });
    };
    $('ptDlg').addEventListener('close', function () { if (draftMarker) { map.removeLayer(draftMarker); draftMarker = null; } D = null; gcPhotos(); });
  })();
  // ---- side road options, things in the tulip, side roads from the map ----
  var Dsel = -1, drag = null;
  function renderBopt() {
    var bs = (D.branches || []).slice().sort(function (a, b) { return a - b; }), bo = D.bopt || {};
    $('ptBopt').innerHTML = bs.map(function (b) {
      var o = bo[b] || {}, off = o.o || 0;
      return '<div class="bopt" data-bk="' + b + '"><span class="bico">' + RB.tulipSVG(null, [b], { size: 26, stroke: 7 }) + '</span>' +
        '<button type="button" data-bo="c" aria-pressed="' + !!o.c + '">' + t('b.curve') + '</button><button type="button" data-bo="t" aria-pressed="' + !!o.t + '">' + t('b.thick') + '</button><button type="button" data-bo="g" aria-pressed="' + !!o.g + '">' + t('b.gravel') + '</button>' +
        '<button type="button" data-bs="-6" aria-label="▼">▼</button><span class="boff">' + (off ? t(off < 0 ? 'b.before' : 'b.after', { n: Math.abs(off) }) : t('b.at')) + '</span><button type="button" data-bs="6" aria-label="▲">▲</button></div>';
    }).join('');
  }
  $('ptBopt').onclick = function (e) {
    var row = e.target.closest('[data-bk]'), b = e.target.closest('button'); if (!row || !b || !D) return;
    D.bopt = D.bopt || {}; var k = row.dataset.bk, o = D.bopt[k] = D.bopt[k] || {};
    if (b.dataset.bo) o[b.dataset.bo] = !o[b.dataset.bo];
    if (b.dataset.bs) o.o = Math.max(-24, Math.min(24, (o.o || 0) + +b.dataset.bs));
    Object.keys(o).forEach(function (x) { if (!o[x]) delete o[x]; }); if (!Object.keys(o).length) delete D.bopt[k];
    syncDlg();
  };
  function renderStkCtl() { $('ptStkCtl').hidden = !(D.stk && D.stk[Dsel]); }
  $('ptStkAdd').onclick = function () { var pk = $('ptStkPick'); if (pk.hidden) stkPickFill(); pk.hidden = !pk.hidden; };
  // the user's own symbols first (long-press / right-click deletes one), then the built-in ones
  function stkPickFill() {
    var mine = (P.mySym || []).map(function (m) { return '<button type="button" class="mine" data-stk-add="' + m.id + '" data-mine="1">' + RB.mySymSVG(m.id, 30) + '<span>' + RB.esc(m.name) + '</span></button>'; }).join('');
    $('ptStkPick').innerHTML = mine + (stkPickBase || '') + (mine ? '<p class="note" style="grid-column:1/-1">' + t('stk.delHint') + '</p>' : '');
  }
  var stkPickBase; // built-in part of the picker, filled when the language is set

  // ---------- Hand drawing on the tulip (full screen, finger or mouse) ----------
  // Strokes live with the box as D.draw = [{w: 'n' | 'k', p: [[x, y], ...]}] in tulip units (-50..50),
  // so they come out on screen, in the Excel roadbook and in exported pictures, and survive re-exports.
  // Symbols stamped on in this screen go to the same list as "things in the tulip" (D.stk = [{id, x, y, s, r, f}]),
  // so they stay separate pieces: move, resize, turn or delete them any time, here or in the point dialog.
  var PD = null;
  var PAD_STK_MIN = 6, PAD_STK_MAX = 60, PAD_RECENT = 8, PAD_EDGE = 48;
  // A route drawn by hand (tools "เส้นทาง" / "ถนนแยก") is kept as D.hand = { pts: corners, at: km corner, side: [{p, major, gravel}], prev: arrow style before }
  // and shown when D.curve = 'hand'; core.js turns it into a road shape, so side roads, leader and exports work as for a GPS shape.
  var PAD_SNAP = 15, PAD_GRAB = 4.5;
  // pen colours for hand lines (black = no colour stored, drawn in the tulip's ink); kept for next time in CFG.padColor
  var PAD_COLORS = [['#000000', 'pad.cBlack'], ['#D0021B', 'pad.cRed'], ['#1565C0', 'pad.cBlue'], ['#0B8A3A', 'pad.cGreen'], ['#8B5A2B', 'pad.cBrown'], ['#F28C00', 'pad.cOrange']];
  // pen options (kept for next time in CFG): kind free / straight / curve, width thin / medium / thick, dashed, arrow head, colour
  function padPenKind() { return CFG.penKind || 'free'; }
  function padColorsFill() {
    var cur = CFG.padColor || '#000000';
    var opt = function (key, val, on, label) { return '<button type="button" data-popt="' + key + '" data-pv="' + val + '" aria-pressed="' + on + '">' + label + '</button>'; };
    var g = function (h) { return '<span class="pad-optg">' + h + '</span>'; };
    $('padColors').innerHTML =
      g(opt('kind', 'free', padPenKind() === 'free', t('pad.kFree')) + opt('kind', 'line', padPenKind() === 'line', t('pad.kLine')) + opt('kind', 'curve', padPenKind() === 'curve', t('pad.kCurve'))) +
      g(opt('w', 'n', (CFG.penW || 'n') === 'n', t('pad.wN')) + opt('w', 'm', CFG.penW === 'm', t('pad.wM')) + opt('w', 'k', CFG.penW === 'k', t('pad.wK'))) +
      g(opt('pat', '', !CFG.penPat, t('pad.pNorm')) + opt('pat', 'rail', CFG.penPat === 'rail', t('pad.pRail')) + opt('pat', 'dual', CFG.penPat === 'dual', t('pad.pDual'))) +
      g(opt('dash', 1, !!CFG.padDash, t('pad.dashS')) + opt('arrow', 1, !!CFG.penArrow, t('pad.arrowS'))) +
      PAD_COLORS.map(function (c) {
        return '<button type="button" data-pcol="' + c[0] + '" style="background:' + c[0] + '" title="' + t(c[1]) + '" aria-label="' + t(c[1]) + '" aria-pressed="' + (c[0] === cur) + '"></button>';
      }).join('');
  }
  // the curve being drawn: a quadratic from a to b bent through the middle point m; its three handles stay until another line starts
  var PAD_CURVE_N = 16;
  function padCurvePts(ce) {
    var a = ce.a, b = ce.b, c = [2 * ce.m[0] - (a[0] + b[0]) / 2, 2 * ce.m[1] - (a[1] + b[1]) / 2], out = [];
    for (var i = 0; i <= PAD_CURVE_N; i++) { var u = i / PAD_CURVE_N, v = 1 - u; out.push([+(v * v * a[0] + 2 * v * u * c[0] + u * u * b[0]).toFixed(1), +(v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]).toFixed(1)]); }
    return out;
  }
  function padCurveLive() { return PD.cedit && PD.strokes.indexOf(PD.cedit.s) >= 0 ? PD.cedit : null; }
  function padOpen(tool) {
    if (!D) return;
    PD = { strokes: JSON.parse(JSON.stringify(D.draw || [])), stk: JSON.parse(JSON.stringify(D.stk || [])), hand: D.hand ? JSON.parse(JSON.stringify(D.hand)) : null,
      hist: [], tool: typeof tool === 'string' ? tool : 'pen', cur: null, cedit: null, changed: false, sel: -1, stamp: null, rsel: -1, ssel: -1 };
    $('pad').showModal(); padSymsFill(); padColorsFill(); padTools(); padSize(); padRender();
  }
  // the symbol bar: recently stamped, the user's own, then the built-in ones by group (landmarks first: most used when drawing)
  function padSymsFill() {
    var name = function (x) { return RB.esc(LANG === 'th' ? x.th : x.en); };
    var btn = function (id, icon, label, mine) { return '<button type="button" data-pstk="' + id + '"' + (mine ? ' class="mine"' : '') + ' aria-pressed="false" title="' + label + '">' + icon + '<span>' + label + '</span></button>'; };
    var mineList = P.mySym || [], byMine = {}; mineList.forEach(function (m) { byMine[m.id] = m; });
    var one = function (id) {
      if (byMine[id]) return btn(id, RB.mySymSVG(id, 30), RB.esc(byMine[id].name), true);
      return RBS.BY[id] ? btn(id, RBS.svg(id, 30), name(RBS.BY[id])) : '';
    };
    var recent = (CFG.padRecent || []).map(one).join(''), h = '';
    if (recent) h += '<h5>' + t('pad.recent') + '</h5>' + recent;
    if (mineList.length) h += '<h5>' + t('pad.mine') + '</h5>' + mineList.map(function (m) { return one(m.id); }).join('');
    [['mark', 'sym.gMark'], ['road', 'sym.gRoad'], ['sign', 'sym.gSign'], ['ctrl', 'sym.gCtrl']].forEach(function (g) {
      h += '<h5>' + t(g[1]) + '</h5>' + RBS.LIST.filter(function (x) { return x.g === g[0]; }).map(function (x) { return one(x.id); }).join('');
    });
    $('padSyms').innerHTML = h;
  }
  function padSize() {
    if (!PD) return;
    var a = $('padArea'), z = Math.floor(Math.min(a.clientWidth, a.clientHeight));
    a.style.setProperty('--pz', z + 'px');
    padBgDraw(); padMapDraw();
  }
  function padHandOn() { return !!(PD && PD.hand && PD.hand.pts.length >= 2); }
  // the tulip under the drawing: with the route being drawn when there is one; pieces and pen lines are on the top layer
  function padBgDraw() {
    var z = Math.floor(parseFloat(getComputedStyle($('padArea')).getPropertyValue('--pz')) || 300), q = Object.assign({}, D, { stk: PD.stk });
    if (padHandOn()) { q.curve = 'hand'; q.hand = PD.hand; } else if (q.curve === 'hand') q.curve = (D.hand && D.hand.prev) || 'sharp';
    $('padBg').innerHTML = RB.tulipOf(q, { size: z, ink: '#000', noDraw: true, noStk: true });
  }
  // direction from a to b turned to the nearest 15°, same length
  function padSnap(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), g = Math.round(Math.atan2(dx, -dy) / (PAD_SNAP * Math.PI / 180)) * PAD_SNAP * Math.PI / 180;
    return [padClamp(a[0] + Math.sin(g) * L), padClamp(a[1] - Math.cos(g) * L)];
  }
  function padSegDist(pt, a, b) { // distance from pt to segment a-b, and the nearest point on it
    var dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, tt = L2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L2)) : 0;
    var q = [a[0] + tt * dx, a[1] + tt * dy]; return { d: Math.hypot(pt[0] - q[0], pt[1] - q[1]), q: q };
  }
  function padVertHit(pt) {
    var h = PD.hand, best = -1, bd = PAD_GRAB; if (!h) return -1;
    h.pts.forEach(function (v, i) { var d = Math.hypot(pt[0] - v[0], pt[1] - v[1]); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  function padSideHit(pt) {
    var h = PD.hand, best = -1, bd = 3.5; if (!h || !h.side) return -1;
    h.side.forEach(function (sd, i) { for (var k = 1; k < sd.p.length; k++) { var r = padSegDist(pt, sd.p[k - 1], sd.p[k]); if (r.d < bd) { bd = r.d; best = i; } } });
    return best;
  }
  // a side road starts on the route: at a corner when close to one, otherwise on the nearest part of the line
  function padOnRoute(pt) {
    var h = PD.hand, v = padVertHit(pt); if (v >= 0) return h.pts[v].slice();
    var best = null, bd = 6;
    for (var i = 1; i < h.pts.length; i++) { var r = padSegDist(pt, h.pts[i - 1], h.pts[i]); if (r.d < bd) { bd = r.d; best = r.q; } }
    return best ? [padClamp(best[0]), padClamp(best[1])] : pt;
  }
  // symbols that sit across the road: when stamped on the drawn route they take the direction of that part of it
  var PAD_ALIGN = { bridge: 1, bridgeU: 1, zebra: 1, rail: 1 };
  function padAlign(k) {
    var h = PD.hand; if (!padHandOn()) return;
    var best = null, bd = 5, lines = [h.pts].concat((h.side || []).map(function (sd) { return sd.p; })); // the route first, then the side roads
    lines.forEach(function (L) { for (var i = 1; i < L.length; i++) { var r = padSegDist([k.x, k.y], L[i - 1], L[i]); if (r.d < bd) { bd = r.d; best = { a: L[i - 1], b: L[i], q: r.q }; } } });
    if (!best) return;
    var g = Math.round(Math.atan2(best.b[0] - best.a[0], -(best.b[1] - best.a[1])) * 180 / Math.PI) % 180; // a bridge looks the same both ways
    if (g > 90) g -= 180; if (g <= -90) g += 180;
    k.x = padClamp(best.q[0]); k.y = padClamp(best.q[1]); if (g) k.r = g;
  }
  function padRouteKind() { return CFG.routeKind || 'line'; }
  // side roads are drawn the same three ways (มือ / ตรง / โค้ง); a curved one keeps sd.cv {a, b, m} so it can be bent again later
  function padSideKind() { return CFG.sideKind || 'line'; }
  function padNearPt(pts, p) { var bi = 0, bd = 1e9; pts.forEach(function (v, i) { var d = Math.hypot(v[0] - p[0], v[1] - p[1]); if (d < bd) { bd = d; bi = i; } }); return { i: bi, d: bd }; }
  // distance point of a drawn route: where it passes closest to the middle of the box (where the usual junction is), unless set by hand
  function padAutoKm(h) { if (h.atSet || h.pts.length < 3) return; h.at = Math.max(1, Math.min(h.pts.length - 2, padNearPt(h.pts, [0, 0]).i)); }
  // finger line → smooth route: drop jitter, round off three times (Chaikin), points every 4 units; the ends stay where the finger was
  function padSmooth(raw) {
    var p = padThin(raw, 1.4);
    for (var it = 0; it < 3 && p.length > 2; it++) {
      var q = [p[0]];
      for (var i = 0; i < p.length - 1; i++) { var a = p[i], b = p[i + 1]; q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]); }
      q.push(p[p.length - 1]); p = q;
    }
    var out = [p[0]], acc = 0;
    for (var k = 1; k < p.length; k++) { acc += Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]); if (acc >= 4 || k === p.length - 1) { out.push(p[k]); acc = 0; } }
    return out.map(function (v) { return [+v[0].toFixed(1), +v[1].toFixed(1)]; });
  }
  // the route while it is being drawn (and when the finger lifts): replaces PD.hand, keeping the side roads
  function padRouteDraft(mv, fin) {
    var side = mv.prev && mv.prev.side ? mv.prev.side : [], h;
    if (mv.draw === 'free') h = { mode: 'free', pts: fin ? padSmooth(mv.raw) : mv.raw.slice(), side: side };
    else { var a = mv.raw[0], b = mv.raw[1] || a; h = { mode: 'curve', cv: { a: a, b: b, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }, side: side }; h.pts = padCurvePts(h.cv); }
    padAutoKm(h); PD.hand = h; PD.rsel = -1;
  }
  function padKmCorner() { var h = PD.hand; return !h ? -1 : h.at != null ? h.at : h.pts.length > 2 ? 1 : -1; }
  // The real ground under the tulip, turned the same way: the box sits where the tulip's lines meet and the way
  // in points down to the start dot. A "real road" tulip uses its own fit to the GPS line, so it lines up exactly;
  // other tulips use 100 tulip units = CFG.padMapM metres (− / + changes it). Only a guide: never printed.
  function padMapDraw() {
    var cv = $('padMap'), on = CFG.padMap !== false; $('pad').classList.toggle('withmap', on);
    $('padMapBtn').setAttribute('aria-pressed', on); cv.hidden = !on; $('padMapOp').value = CFG.padMapOp || 55;
    if (!on || !PD || !D) return;
    var st = stage(); if (!st || st.track.length < 2) return;
    var z = Math.floor(parseFloat(getComputedStyle($('padArea')).getPropertyValue('--pz')) || 300), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(z * dpr); cv.style.opacity = (CFG.padMapOp || 55) / 100;
    var g = cv.getContext('2d'), W = cv.width, cum = cumOf(st), L0 = cum[cum.length - 1], d = Math.max(0, Math.min(L0, D.d));
    // lat/lon → tulip units
    var toU, M = CFG.padMapM || 120;
    var shp = D.curve === 'gps' ? RB.roadShape(st.track, cum, d, (D.shape && D.shape.len) || 200) : null;
    if (shp && shp.tf) toU = function (la, lo) { return RB.shapeXY(shp.tf, la, lo); };
    else {
      var a = RB.pointAt(st.track, cum, Math.max(0, d - 30)), b = RB.pointAt(st.track, cum, Math.min(L0, Math.max(d, 30)));
      if (d < 30) { a = RB.pointAt(st.track, cum, d); b = RB.pointAt(st.track, cum, Math.min(L0, d + 30)); }
      var h = RB.bearing(a, b) * Math.PI / 180, ch = Math.cos(h), sh = Math.sin(h), kx = 111320 * Math.cos(D.lat * Math.PI / 180), ky = 110540;
      toU = function (la, lo) { var x = (lo - D.lon) * kx, y = (la - D.lat) * ky; return [(x * ch - y * sh) / M * 100, -(x * sh + y * ch) / M * 100]; };
    }
    var toC = function (u) { return [(u[0] + 50) * W / 100, (u[1] + 50) * W / 100]; };
    // affine map from Mercator pixels (zoom Z) to canvas pixels, from three nearby points
    var layer = S.sat ? 'sat' : 'osm', Ly = RBO.LAYERS[layer], off = S.sat ? offsetAt(D.lat, D.lon) : null;
    var p0 = [D.lat, D.lon], p1 = [D.lat, D.lon + 0.0005], p2 = [D.lat + 0.0005, D.lon];
    var c0 = toC(toU(p0[0], p0[1])), c1 = toC(toU(p1[0], p1[1])), c2 = toC(toU(p2[0], p2[1]));
    var cpm = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) / (0.0005 * 111320 * Math.cos(D.lat * Math.PI / 180)); // canvas px per metre
    var Z = Ly.max; for (; Z > 12; Z--) { if (Math.pow(2, Z) / (156543.03392 * Math.cos(D.lat * Math.PI / 180)) < cpm * 1.2) { Z = Math.min(Ly.max, Z + 1); break; } }
    var m0 = RBO.project(p0[0], p0[1], Z), m1 = RBO.project(p1[0], p1[1], Z), m2 = RBO.project(p2[0], p2[1], Z);
    // solve c = A·m + t
    var ax = m1.x - m0.x, ay = m1.y - m0.y, bx = m2.x - m0.x, by = m2.y - m0.y, det = ax * by - ay * bx;
    if (!det) return;
    var A11 = ((c1[0] - c0[0]) * by - (c2[0] - c0[0]) * ay) / det, A12 = ((c2[0] - c0[0]) * ax - (c1[0] - c0[0]) * bx) / det;
    var A21 = ((c1[1] - c0[1]) * by - (c2[1] - c0[1]) * ay) / det, A22 = ((c2[1] - c0[1]) * ax - (c1[1] - c0[1]) * bx) / det;
    var ppm = Math.pow(2, Z) / (156543.03392 * Math.cos(D.lat * Math.PI / 180)), shx = off ? off.e * ppm : 0, shy = off ? -off.n * ppm : 0;
    var T = 256, R = W / cpm * ppm, max = Math.pow(2, Z), jobs = [], my = padMapDraw.n = (padMapDraw.n || 0) + 1;
    for (var tx = Math.floor((m0.x - R) / T); tx <= Math.floor((m0.x + R) / T); tx++) for (var ty = Math.floor((m0.y - R) / T); ty <= Math.floor((m0.y + R) / T); ty++) (function (tx, ty) {
      jobs.push(pmTile(Ly.url.replace('{z}', Z).replace('{x}', ((tx % max) + max) % max).replace('{y}', ty)).then(function (im) { return { im: im, x: tx * T + shx, y: ty * T + shy }; }));
    })(tx, ty);
    Promise.all(jobs).then(function (tiles) {
      if (my !== padMapDraw.n) return;
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e8e4da'; g.fillRect(0, 0, W, W);
      g.setTransform(A11, A21, A12, A22, c0[0] - A11 * m0.x - A12 * m0.y, c0[1] - A21 * m0.x - A22 * m0.y);
      tiles.forEach(function (tl) { if (tl.im) g.drawImage(tl.im, tl.x, tl.y, T + 0.6, T + 0.6); });
      g.setTransform(1, 0, 0, 1, 0, 0);
      // the recorded line, thin, so the drawing can follow it
      var pts = st.track.filter(function (q, i) { return Math.abs(cum[i] - d) < 600; }).map(function (q) { return toC(toU(q[0], q[1])); });
      g.strokeStyle = stageColor(st); g.globalAlpha = 0.8; g.lineWidth = Math.max(2, W / 160); g.lineJoin = g.lineCap = 'round'; g.beginPath();
      pts.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); g.globalAlpha = 1;
    });
  }
  $('padMapBtn').onclick = function () { CFG.padMap = CFG.padMap === false; saveCfg(); padMapDraw(); };
  $('padMapOp').oninput = function () { CFG.padMapOp = +this.value; $('padMap').style.opacity = this.value / 100; };
  $('padMapOp').onchange = function () { saveCfg(); };
  document.querySelector('.pad-mapctl').addEventListener('click', function (e) {
    var b = e.target.closest('[data-pmz]'); if (!b) return;
    CFG.padMapM = Math.max(30, Math.min(600, Math.round((CFG.padMapM || 120) * (+b.dataset.pmz > 0 ? 0.75 : 1.333)))); saveCfg(); padMapDraw();
  });
  window.addEventListener('resize', padSize);
  function padTools() {
    $('padTool').querySelectorAll('[data-tool]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.tool === PD.tool); });
    $('padSvg').classList.toggle('erase', PD.tool === 'erase');
    $('padSvg').classList.toggle('stk', PD.tool === 'stk');
    $('padSyms').hidden = $('padStkCtl').hidden = PD.tool !== 'stk';
    $('padRtCtl').hidden = PD.tool !== 'route' && PD.tool !== 'side';
    $('padColors').hidden = PD.tool !== 'pen';
    var rk = padRouteKind();
    var sk = padSideKind(), sdT = PD.tool === 'side', kk = sdT ? sk : rk;
    $('padRtHint').textContent = t(sdT ? (sk === 'free' ? 'pad.sideFree' : sk === 'curve' ? 'pad.sideCurve' : 'pad.sideHint') : rk === 'free' ? 'pad.routeFree' : rk === 'curve' ? 'pad.routeCurve' : 'pad.routeHint');
    $('padRtKinds').hidden = PD.tool !== 'route' && !sdT;
    $('padRtKinds').innerHTML = '<span class="pad-optg">' + [['free', 'pad.kFree'], ['line', 'pad.kLine'], ['curve', 'pad.kCurve']].map(function (k) {
      return '<button type="button" ' + (sdT ? 'data-sk' : 'data-rk') + '="' + k[0] + '" aria-pressed="' + (kk === k[0]) + '">' + t(k[1]) + '</button>'; }).join('') + '</span>';
    $('padSyms').querySelectorAll('[data-pstk]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.pstk === PD.stamp); });
  }
  function padRender() {
    var w = RB.lineW(), list = PD.cur ? PD.strokes.concat([PD.cur]) : PD.strokes, on = PD.tool === 'stk' && PD.stk[PD.sel];
    $('padSvg').innerHTML = RB.stkSVG(PD.stk, { interactive: true, sel: on ? PD.sel : -1 }) + RB.strokesSVG(list, '#000', Math.max(1.6, w * 0.5).toFixed(1), w.toFixed(1)) + padHandMarks();
    var h = PD.hand, rt = PD.tool === 'route', sdOn = PD.tool === 'side' && h && h.side && h.side[PD.ssel];
    var dense = h && (h.mode === 'free' || h.mode === 'curve'), inner = h && !dense && PD.rsel > 0 && PD.rsel < h.pts.length - 1;
    $('padRtBtns').hidden = !rt || !h || !h.pts.length;
    $('padRtBtns').querySelector('[data-rkm]').hidden = !inner;
    $('padRtBtns').querySelector('[data-rround]').hidden = !inner;
    if (inner) $('padRtBtns').querySelector('[data-rround]').setAttribute('aria-pressed', !!(h.rc && h.rc[PD.rsel]));
    $('padRtBtns').querySelector('[data-rdel]').hidden = !(h && !dense && PD.rsel >= 0);
    $('padSdBtns').hidden = !sdOn;
    if (sdOn) $('padSdBtns').querySelectorAll('[data-sst]').forEach(function (b) { var sd = h.side[PD.ssel]; b.setAttribute('aria-pressed', b.dataset.sst === (sd.dual ? 'dual' : sd.gravel ? 'gravel' : sd.major ? 'major' : 'minor')); });
    // the adjust buttons show only while a piece is picked; turning and mirroring are for symbols, not name boards
    $('padStkBtns').hidden = !on; $('padStkHint').hidden = !!on;
    if (on) $('padStkBtns').querySelectorAll('[data-pr],[data-pf]').forEach(function (b) { b.hidden = PD.stk[PD.sel].id === 'label'; });
  }
  // handles for the route corners (square = distance point, filled = picked) and the picked side road; never printed
  function padHandMarks() {
    var h = PD.hand, s = '', f = function (v) { return (+v).toFixed(1); };
    var ce = PD.tool === 'pen' && padCurveLive();
    if (ce) [ce.a, ce.m, ce.b].forEach(function (v, i) { s += '<circle cx="' + f(v[0]) + '" cy="' + f(v[1]) + '" r="' + (i === 1 ? 3.2 : 2.4) + '" fill="' + (i === 1 ? '#0050B3' : '#fff') + '" stroke="#0050B3" stroke-width="0.9"/>'; });
    if (!h) return s;
    if (PD.tool === 'route') {
      if (h.pts.length > 1) s += '<polyline points="' + h.pts.map(function (v) { return f(v[0]) + ',' + f(v[1]); }).join(' ') + '" fill="none" stroke="#0050B3" stroke-width="0.6" stroke-dasharray="1.5 1.5"/>';
      var km = padKmCorner();
      if (h.mode === 'free' || h.mode === 'curve') {
        var ends = [0, h.pts.length - 1];
        ends.forEach(function (i) { var v = h.pts[i]; s += '<circle cx="' + f(v[0]) + '" cy="' + f(v[1]) + '" r="2.4" fill="#fff" stroke="#0050B3" stroke-width="0.9"/>'; });
        if (h.mode === 'curve' && h.cv) s += '<circle cx="' + f(h.cv.m[0]) + '" cy="' + f(h.cv.m[1]) + '" r="3.2" fill="#0050B3" stroke="#0050B3" stroke-width="0.9"/>';
        if (km > 0) { var kv = h.pts[km]; s += '<rect x="' + f(kv[0] - 2.6) + '" y="' + f(kv[1] - 2.6) + '" width="5.2" height="5.2" fill="#fff" stroke="#0050B3" stroke-width="0.9"/>'; }
        return s;
      }
      h.pts.forEach(function (v, i) {
        var fill = i === PD.rsel ? '#0050B3' : '#fff';
        s += i === km ? '<rect x="' + f(v[0] - 2.6) + '" y="' + f(v[1] - 2.6) + '" width="5.2" height="5.2" fill="' + fill + '" stroke="#0050B3" stroke-width="0.9"/>'
          : '<circle cx="' + f(v[0]) + '" cy="' + f(v[1]) + '" r="2.6" fill="' + fill + '" stroke="#0050B3" stroke-width="0.9"/>';
      });
    } else if (PD.tool === 'side' && h.side && h.side[PD.ssel]) {
      var sdq = h.side[PD.ssel], q = sdq.p;
      s += '<polyline points="' + q.map(function (v) { return f(v[0]) + ',' + f(v[1]); }).join(' ') + '" fill="none" stroke="#0050B3" stroke-width="1.4" stroke-dasharray="2 1.5"/>';
      if (sdq.cv) s += '<circle cx="' + f(sdq.cv.m[0]) + '" cy="' + f(sdq.cv.m[1]) + '" r="3.2" fill="#0050B3" stroke="#0050B3" stroke-width="0.9"/>'; // drag to bend again
    }
    return s;
  }
  function padPt(e) {
    var r = $('padSvg').getBoundingClientRect();
    return [+(((e.clientX - r.left) / r.width) * 100 - 50).toFixed(1), +(((e.clientY - r.top) / r.height) * 100 - 50).toFixed(1)];
  }
  function padKeep() { PD.hist.push(JSON.stringify({ s: PD.strokes, k: PD.stk, h: PD.hand })); if (PD.hist.length > 60) PD.hist.shift(); PD.changed = true; }
  // the placed piece under the finger, the top one first; turned pieces are checked in their own (unturned) frame
  function padStkHit(pt) {
    for (var i = PD.stk.length - 1; i >= 0; i--) {
      var k = PD.stk[i], z = k.s || 18, hw = z / 2, hh = z / 2, dx = pt[0] - k.x, dy = pt[1] - k.y;
      if (k.id === 'label') { hh = z * 0.25; hw = Math.max(14, (k.t || '').length * z * 0.5 * 0.47 + 5) / 2; }
      else if (k.r) { var a = -k.r * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a), rx = dx * c - dy * sn; dy = dx * sn + dy * c; dx = rx; }
      if (Math.abs(dx) <= hw + 2 && Math.abs(dy) <= hh + 2) return i;
    }
    return -1;
  }
  function padClamp(v) { return Math.round(Math.max(-PAD_EDGE, Math.min(PAD_EDGE, v)) * 10) / 10; }
  function padRemember(id) { // recently stamped symbols come first in the bar next time
    CFG.padRecent = [id].concat((CFG.padRecent || []).filter(function (x) { return x !== id; })).slice(0, PAD_RECENT); saveCfg();
  }
  function padThin(p, tol) { // drop points that sit on the line between their neighbours
    if (p.length < 3) return p;
    var keep = [p[0]], last = p[0];
    for (var i = 1; i < p.length - 1; i++) {
      var a = last, b = p[i + 1], q = p[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      if (Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / L > tol) { keep.push(q); last = q; }
    }
    keep.push(p[p.length - 1]); return keep;
  }
  function padHit(pt) { // the stroke nearest the point, within reach of a fingertip
    var best = -1, bd = 4;
    PD.strokes.forEach(function (st, i) {
      for (var k = 0; k < st.p.length; k++) {
        var a = st.p[k], b = st.p[k + 1] || a, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
        var tt = L2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / L2)) : 0;
        var d = Math.hypot(pt[0] - a[0] - tt * dx, pt[1] - a[1] - tt * dy);
        if (d < bd) { bd = d; best = i; }
      }
    });
    return best;
  }
  // bigger / smaller for the picked piece; the size is remembered for the next stamp
  function padStkSize(step) {
    var k = PD && PD.stk[PD.sel]; if (!k) return;
    padKeep(); k.s = Math.max(PAD_STK_MIN, Math.min(PAD_STK_MAX, (k.s || 18) + step));
    if (k.id !== 'label') { CFG.padStkS = k.s; saveCfg(); }
    padRender();
  }
  (function wirePad() {
    var svg = $('padSvg'), down = false, mv = null;
    // eraser: a pen line first (thin, harder to hit), otherwise a placed piece
    var erase = function (p) {
      var h = padHit(p);
      if (h >= 0) { padKeep(); PD.strokes.splice(h, 1); padRender(); return; }
      var k = padStkHit(p); if (k >= 0) { padKeep(); PD.stk.splice(k, 1); PD.sel = -1; padRender(); return; }
      var sd = padSideHit(p); if (sd >= 0) { padKeep(); PD.hand.side.splice(sd, 1); PD.ssel = -1; padBgDraw(); padRender(); }
    };
    svg.addEventListener('pointerdown', function (e) {
      if (!PD) return;
      e.preventDefault(); down = true; try { svg.setPointerCapture(e.pointerId); } catch (x) {}
      var p = padPt(e);
      if (PD.tool === 'erase') return erase(p);
      if (PD.tool === 'route') {
        var rk = padRouteKind(), hh = PD.hand, isDense = hh && (hh.mode === 'free' || hh.mode === 'curve');
        if (isDense) {
          // a route drawn by finger / as a curve: drag the bend handle, tap on the line to move the distance point,
          // anywhere else starts the route again (side roads stay)
          if (hh.mode === 'curve' && hh.cv && Math.hypot(p[0] - hh.cv.m[0], p[1] - hh.cv.m[1]) < 5) { mv = { bend: true, kept: false }; return; }
          var near = padNearPt(hh.pts, p);
          if (near.d < 3.5) { padKeep(); hh.at = Math.max(1, Math.min(hh.pts.length - 2, near.i)); hh.atSet = 1; mv = null; padBgDraw(); padRender(); return; }
        }
        if (rk !== 'line' || isDense) {
          if (rk === 'line') { padKeep(); PD.hand = { pts: [], side: hh ? hh.side || [] : [] }; }
          else { mv = { draw: rk, raw: [[padClamp(p[0]), padClamp(p[1])]], prev: hh, kept: false }; return; }
        }
        // on a corner: pick it and drag; elsewhere: a new corner at the end (the first tap is the start dot)
        if (!PD.hand) PD.hand = { pts: [], side: [] };
        var h = PD.hand, vi = padVertHit(p);
        if (vi >= 0) { PD.rsel = vi; mv = { v: vi, kept: false }; }
        else {
          padKeep(); h.pts.push(h.pts.length ? padSnap(h.pts[h.pts.length - 1], p) : [padClamp(p[0]), padClamp(p[1])]); if (h.rc) h.rc.push(0);
          PD.rsel = h.pts.length - 1; mv = { v: PD.rsel, kept: true };
        }
        padBgDraw(); padRender(); return;
      }
      if (PD.tool === 'side') {
        if (!padHandOn()) { mv = null; return toast(t('pad.needRoute')); }
        var cur = PD.hand.side && PD.hand.side[PD.ssel];
        if (cur && cur.cv && Math.hypot(p[0] - cur.cv.m[0], p[1] - cur.cv.m[1]) < 5) { mv = { s: PD.ssel, bend: true, kept: false }; return; }
        var si = padSideHit(p);
        if (si >= 0) { PD.ssel = si; mv = null; padRender(); return; }
        padKeep(); PD.hand.side = PD.hand.side || [];
        var a0 = padOnRoute(p); PD.hand.side.push({ p: [a0, a0.slice()] }); PD.ssel = PD.hand.side.length - 1; mv = { s: PD.ssel, kind: padSideKind(), raw: [a0] };
        padRender(); return;
      }
      if (PD.tool === 'stk') {
        // on a placed piece: pick it and drag; on empty space: stamp the chosen symbol there (and keep dragging it)
        var hit = padStkHit(p);
        if (hit >= 0) { PD.sel = hit; mv = { dx: PD.stk[hit].x - p[0], dy: PD.stk[hit].y - p[1], kept: false }; }
        else if (PD.stamp) {
          padKeep(); var ns = { id: PD.stamp, x: padClamp(p[0]), y: padClamp(p[1]), s: CFG.padStkS || 16 };
          if (PAD_ALIGN[PD.stamp]) padAlign(ns); // a bridge dropped on the drawn route turns to follow it
          PD.stk.push(ns);
          PD.sel = PD.stk.length - 1; mv = { dx: 0, dy: 0, kept: true }; padRemember(PD.stamp);
        } else { PD.sel = -1; mv = null; toast(t('pad.stkPick')); }
        padRender(); return;
      }
      if (PD.tool !== 'pen') return;
      // a curve being bent: its handles (ends, middle) can be dragged; anywhere else starts a new line
      var ce = padCurveLive();
      if (ce) {
        var hk = ['a', 'm', 'b'].filter(function (k) { return Math.hypot(p[0] - ce[k][0], p[1] - ce[k][1]) < 5; })[0];
        if (hk) { mv = { ch: hk, kept: false }; return; }
      }
      PD.cedit = null;
      PD.cur = { w: CFG.penW || 'n', p: [p] };
      if (CFG.padColor && CFG.padColor !== '#000000') PD.cur.c = CFG.padColor;
      if (CFG.padDash) PD.cur.d = 1;
      if (CFG.penArrow) PD.cur.a = 1;
      if (CFG.penPat) PD.cur.t = CFG.penPat;
      if (padPenKind() !== 'free') PD.cur.p.push(p);
      padRender();
    });
    svg.addEventListener('pointermove', function (e) {
      if (!PD || !down) return;
      var p = padPt(e);
      if (PD.tool === 'erase') return erase(p);
      if (PD.tool === 'route' && mv && (mv.draw || mv.bend)) {
        var q0 = [padClamp(p[0]), padClamp(p[1])];
        if (mv.bend) { if (!mv.kept) { padKeep(); mv.kept = true; } PD.hand.cv.m = q0; PD.hand.pts = padCurvePts(PD.hand.cv); padAutoKm(PD.hand); }
        else if (mv.draw === 'free') { var lr = mv.raw[mv.raw.length - 1]; if (Math.hypot(q0[0] - lr[0], q0[1] - lr[1]) < 0.8) return; mv.raw.push(q0); padRouteDraft(mv); }
        else { mv.raw[1] = q0; padRouteDraft(mv); }
        padBgDraw(); padRender(); return;
      }
      if (PD.tool === 'route' && mv && PD.hand) {
        var hp = PD.hand.pts; if (!mv.kept) { padKeep(); mv.kept = true; }
        hp[mv.v] = mv.v ? padSnap(hp[mv.v - 1], p) : [padClamp(p[0]), padClamp(p[1])];
        padBgDraw(); padRender(); return;
      }
      if (PD.tool === 'side' && mv && PD.hand && PD.hand.side[mv.s]) {
        var sdm = PD.hand.side[mv.s], pq = [padClamp(p[0]), padClamp(p[1])];
        if (mv.bend) { if (!mv.kept) { padKeep(); mv.kept = true; sdm = PD.hand.side[mv.s]; } sdm.cv.m = pq; sdm.p = padCurvePts(sdm.cv); }
        else if (mv.kind === 'free') { var lr2 = mv.raw[mv.raw.length - 1]; if (Math.hypot(pq[0] - lr2[0], pq[1] - lr2[1]) < 0.8) return; mv.raw.push(pq); sdm.p = mv.raw.slice(); }
        else if (mv.kind === 'curve') { var ca0 = sdm.p[0]; sdm.cv = { a: ca0, b: pq, m: [(ca0[0] + pq[0]) / 2, (ca0[1] + pq[1]) / 2] }; sdm.p = padCurvePts(sdm.cv); }
        else sdm.p[1] = padSnap(sdm.p[0], p);
        padBgDraw(); padRender(); return;
      }
      if (PD.tool === 'stk') {
        var k = PD.stk[PD.sel]; if (!mv || !k) return;
        if (!mv.kept) { padKeep(); mv.kept = true; } // one undo step per drag
        k.x = padClamp(p[0] + mv.dx); k.y = padClamp(p[1] + mv.dy); padRender(); return;
      }
      if (PD.tool === 'pen' && mv && mv.ch && padCurveLive()) {
        var ce2 = PD.cedit; if (!mv.kept) { padKeep(); mv.kept = true; ce2 = PD.cedit; }
        if (mv.ch === 'm') ce2.m = [padClamp(p[0]), padClamp(p[1])];
        else { var mid0 = [(ce2.a[0] + ce2.b[0]) / 2, (ce2.a[1] + ce2.b[1]) / 2]; ce2[mv.ch] = [padClamp(p[0]), padClamp(p[1])]; // an end moves: the bend moves with the middle of the line
          var mid1 = [(ce2.a[0] + ce2.b[0]) / 2, (ce2.a[1] + ce2.b[1]) / 2]; ce2.m = [ce2.m[0] + mid1[0] - mid0[0], ce2.m[1] + mid1[1] - mid0[1]]; }
        ce2.s.p = padCurvePts(ce2); padRender(); return;
      }
      if (!PD.cur) return;
      if (padPenKind() !== 'free') PD.cur.p[1] = p;
      else { var l = PD.cur.p[PD.cur.p.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.8) return; PD.cur.p.push(p); }
      padRender();
    });
    var up = function () {
      if (!PD || !down) return;
      down = false;
      if (PD.tool === 'route' && mv && mv.draw) {
        var ok = mv.draw === 'free' ? mv.raw.length > 3 : mv.raw[1] && Math.hypot(mv.raw[1][0] - mv.raw[0][0], mv.raw[1][1] - mv.raw[0][1]) > 8;
        if (ok) { var keepH = PD.hand; PD.hand = mv.prev; padKeep(); PD.hand = keepH; padRouteDraft(mv, true); }
        else PD.hand = mv.prev;
        mv = null; padBgDraw(); padRender(); return;
      }
      if (PD.tool === 'side' && mv && PD.hand && PD.hand.side[mv.s]) {
        var sdu = PD.hand.side[mv.s], q2 = sdu.p, e2 = q2[q2.length - 1];
        if (!mv.bend && Math.hypot(e2[0] - q2[0][0], e2[1] - q2[0][1]) < 4 && (mv.kind !== 'free' || mv.raw.length < 4)) { PD.hand.side.splice(mv.s, 1); PD.hist.pop(); PD.ssel = -1; }
        else if (mv.kind === 'free') sdu.p = padSmooth(mv.raw); // finger line: smoothed like a route drawn by finger, starts where it touched the route
        padBgDraw(); padRender();
      }
      mv = null;
      if (PD.cur) {
        var c = PD.cur, kind = padPenKind(); PD.cur = null;
        if (kind === 'free') c.p = padThin(c.p, 0.35);
        if (kind === 'free' || Math.hypot(c.p[1][0] - c.p[0][0], c.p[1][1] - c.p[0][1]) > 1) {
          padKeep(); PD.strokes.push(c);
          if (kind === 'curve') { PD.cedit = { s: c, a: c.p[0], b: c.p[1], m: [(c.p[0][0] + c.p[1][0]) / 2, (c.p[0][1] + c.p[1][1]) / 2] }; c.p = padCurvePts(PD.cedit); }
        }
        padRender();
      }
    };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    // mouse wheel over the box resizes the picked piece (notebook)
    svg.addEventListener('wheel', function (e) {
      if (!PD || PD.tool !== 'stk' || !PD.stk[PD.sel]) return;
      e.preventDefault(); padStkSize(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    $('padTool').onclick = function (e) {
      var b = e.target.closest('[data-tool]'); if (!b || !PD) return;
      var was = PD.tool;
      PD.tool = b.dataset.tool; PD.cedit = null;
      padTools(); padRender();
      var rows = function (x) { return x === 'stk' ? 's' : x === 'route' || x === 'side' ? 'r' : x === 'pen' ? 'p' : ''; };
      if (rows(was) !== rows(PD.tool)) padSize(); // the symbol bar / route buttons take room from the box
    };
    // notebook: the normal mouse wheel scrolls the symbol bar sideways
    $('padSyms').addEventListener('wheel', function (e) { if (!e.deltaX && e.deltaY) { e.preventDefault(); this.scrollLeft += e.deltaY; } }, { passive: false });
    // picking a colour also picks the pen again when another tool was in use
    // pen options: kind / width are one-of; dashed and arrow head are on/off; a colour dot picks the colour.
    // A curve still being bent takes the new width / colour / dash / arrow too.
    $('padColors').onclick = function (e) {
      var b = e.target.closest('[data-pcol],[data-popt]'); if (!b || !PD) return;
      var k = b.dataset.popt, ce = padCurveLive();
      if (b.dataset.pcol) CFG.padColor = b.dataset.pcol;
      else if (k === 'kind') { CFG.penKind = b.dataset.pv; if (CFG.penKind === 'curve') toast(t('pad.curveHint'), 4500); }
      else if (k === 'w') CFG.penW = b.dataset.pv;
      else if (k === 'dash') CFG.padDash = !CFG.padDash;
      else if (k === 'arrow') CFG.penArrow = !CFG.penArrow;
      else if (k === 'pat') { CFG.penPat = b.dataset.pv || ''; if (CFG.penPat) toast(t('pad.patHint'), 4500); }
      if (ce && k !== 'kind') {
        padKeep(); ce = PD.cedit; var s2 = ce.s;
        s2.w = CFG.penW || 'n'; if (CFG.padColor && CFG.padColor !== '#000000') s2.c = CFG.padColor; else delete s2.c;
        if (CFG.padDash) s2.d = 1; else delete s2.d; if (CFG.penArrow) s2.a = 1; else delete s2.a;
        if (CFG.penPat) s2.t = CFG.penPat; else delete s2.t;
      }
      if (k === 'kind') PD.cedit = null;
      saveCfg(); padColorsFill(); padRender();
    };
    $('padSyms').onclick = function (e) {
      var b = e.target.closest('[data-pstk]'); if (!b || !PD) return;
      PD.stamp = PD.stamp === b.dataset.pstk ? null : b.dataset.pstk; PD.sel = -1;
      padTools(); padRender();
    };
    $('padStkBtns').onclick = function (e) {
      var b = e.target.closest('button'), k = PD && PD.stk[PD.sel]; if (!b || !k) return;
      if (b.dataset.ps) return padStkSize(+b.dataset.ps);
      padKeep();
      if (b.dataset.pr) { k.r = (((k.r || 0) + +b.dataset.pr) % 360 + 360) % 360; if (k.r > 180) k.r -= 360; if (!k.r) delete k.r; }
      else if (b.dataset.pf) { if (k.f) delete k.f; else k.f = 1; }
      else if (b.dataset.pdup) { var c = JSON.parse(JSON.stringify(k)); c.x = padClamp(k.x + 6); c.y = padClamp(k.y + 6); PD.stk.push(c); PD.sel = PD.stk.length - 1; }
      else if (b.dataset.pdel) { PD.stk.splice(PD.sel, 1); PD.sel = -1; }
      padRender();
    };
    $('padUndo').onclick = function () {
      if (!PD || !PD.hist.length) return;
      var h = JSON.parse(PD.hist.pop());
      if (Array.isArray(h)) { PD.strokes = h; } else { PD.strokes = h.s; PD.stk = h.k; if ('h' in h) PD.hand = h.h; }
      if (!PD.stk[PD.sel]) PD.sel = -1;
      if (!PD.hand || !PD.hand.pts[PD.rsel]) PD.rsel = -1;
      if (!PD.hand || !PD.hand.side || !PD.hand.side[PD.ssel]) PD.ssel = -1;
      padBgDraw(); padRender();
    };
    $('padClear').onclick = function () {
      if (PD && (PD.strokes.length || PD.stk.length || PD.hand)) { padKeep(); PD.strokes = []; PD.stk = []; PD.hand = null; PD.sel = PD.rsel = PD.ssel = -1; padBgDraw(); padRender(); }
    };
    $('padRtKinds').onclick = function (e) {
      var b = e.target.closest('[data-rk],[data-sk]'); if (!b || !PD) return;
      if (b.dataset.sk) CFG.sideKind = b.dataset.sk; else { CFG.routeKind = b.dataset.rk; PD.rsel = -1; }
      saveCfg(); padTools(); padRender();
    };
    $('padRtBtns').onclick = function (e) {
      var b = e.target.closest('button'), h = PD && PD.hand; if (!b || !h) return;
      padKeep();
      if (b.dataset.rclr) { PD.hand = null; PD.rsel = PD.ssel = -1; }
      else if (b.dataset.rround && PD.rsel > 0) { h.rc = h.rc || h.pts.map(function () { return 0; }); h.rc[PD.rsel] = h.rc[PD.rsel] ? 0 : 1; }
      else if (b.dataset.rkm && PD.rsel > 0) h.at = PD.rsel;
      else if (b.dataset.rdel && h.pts[PD.rsel]) {
        h.pts.splice(PD.rsel, 1); if (h.rc) h.rc.splice(PD.rsel, 1);
        if (h.at != null) { if (h.at === PD.rsel) delete h.at; else if (h.at > PD.rsel) h.at--; }
        PD.rsel = -1; if (!h.pts.length) PD.hand = null;
      }
      padBgDraw(); padRender();
    };
    $('padSdBtns').onclick = function (e) {
      var b = e.target.closest('button'), sd = PD && PD.hand && PD.hand.side && PD.hand.side[PD.ssel]; if (!b || !sd) return;
      padKeep();
      if (b.dataset.sdel) { PD.hand.side.splice(PD.ssel, 1); PD.ssel = -1; }
      else { delete sd.major; delete sd.gravel; delete sd.dual; if (b.dataset.sst === 'major') sd.major = 1; if (b.dataset.sst === 'gravel') sd.gravel = 1; if (b.dataset.sst === 'dual') sd.dual = 1; }
      padBgDraw(); padRender();
    };
    $('padDone').onclick = function () {
      if (!PD) return;
      if (PD.strokes.length) D.draw = PD.strokes; else delete D.draw;
      if (PD.stk.length) D.stk = PD.stk; else delete D.stk;
      if (padHandOn()) { if (D.curve !== 'hand') PD.hand.prev = D.curve || 'sharp'; D.hand = PD.hand; D.curve = 'hand'; }
      else { if (D.curve === 'hand') D.curve = (D.hand && D.hand.prev) || 'sharp'; delete D.hand; }
      Dsel = -1; $('pad').close(); PD = null; syncDlg();
    };
    $('padCancel').onclick = function () {
      if (!PD) return;
      var close = function () { $('pad').close(); PD = null; };
      if (!PD.changed) return close();
      ask({ title: t('pad.discard'), ok: t('pad.discardOk'), cancel: t('pad.keep'), danger: true }).then(function (ok) { if (ok) close(); });
    };
    // keep what was drawn as one of the user's own symbols, fitted into the 0..100 symbol box
    $('padSave').onclick = function () {
      if (!PD) return;
      var pieces = PD.stk.filter(function (q) { return q.id !== 'label'; }); // name boards stay out: their text belongs to one place
      if (!PD.strokes.length && !pieces.length) return toast(t('pad.empty'));
      ask({ title: t('pad.save'), input: '', label: t('pad.saveAsk') }).then(function (name) {
        if (!name || !name.trim()) return;
        var xs = [], ys = [];
        PD.strokes.forEach(function (st) { st.p.forEach(function (q) { xs.push(q[0]); ys.push(q[1]); }); });
        pieces.forEach(function (q) { var h = (q.s || 18) / 2 * (q.r ? Math.SQRT2 : 1); xs.push(q.x - h, q.x + h); ys.push(q.y - h, q.y + h); });
        var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        var k = 80 / Math.max(x1 - x0, y1 - y0, 8), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        var fx = function (v) { return +(50 + (v - cx) * k).toFixed(1); }, fy = function (v) { return +(50 + (v - cy) * k).toFixed(1); };
        var strokes = PD.strokes.map(function (st) { var o = { w: st.w, p: st.p.map(function (q) { return [fx(q[0]), fy(q[1])]; }) }; if (st.c) o.c = st.c; if (st.d) o.d = 1; if (st.a) o.a = 1; return o; });
        var m = { id: 'my' + uid(), name: name.trim(), strokes: strokes };
        if (pieces.length) m.stk = pieces.map(function (q) { var o = { id: q.id, x: fx(q.x), y: fy(q.y), s: +((q.s || 18) * k).toFixed(1) }; if (q.r) o.r = q.r; if (q.f) o.f = 1; return o; });
        P.mySym = (P.mySym || []).concat([m]);
        RB.setMySym(P.mySym); save(); padSymsFill(); padTools(); toast(t('pad.saved', { n: name.trim() }), 4000);
      });
    };
  })();
  $('ptDraw').onclick = padOpen;
  $('pad').addEventListener('cancel', function (e) { e.preventDefault(); $('padCancel').click(); }); // Esc / back = Cancel
  $('ptStkPick').oncontextmenu = function (e) {
    var b = e.target.closest('[data-mine]'); if (!b) return;
    e.preventDefault();
    var id = b.dataset.stkAdd, m = (P.mySym || []).filter(function (x) { return x.id === id; })[0]; if (!m) return;
    ask({ title: t('stk.delMine', { n: m.name }), body: t('stk.delMineBody'), ok: t('common.delete'), danger: true }).then(function (ok) {
      if (!ok) return;
      P.mySym = P.mySym.filter(function (x) { return x !== m; }); RB.setMySym(P.mySym); save(); stkPickFill(); syncDlg();
    });
  };
  $('ptStkPick').onclick = function (e) {
    var b = e.target.closest('[data-stk-add]'); if (!b || !D) return;
    var add = function (k) { D.stk = (D.stk || []).concat([k]); Dsel = D.stk.length - 1; $('ptStkPick').hidden = true; syncDlg(); };
    if (b.dataset.stkAdd === 'label') {
      ask({ title: t('stk.labelAsk'), input: D.place || D.th || '', label: t('stk.labelAsk') }).then(function (txt) { if (txt && txt.trim()) add({ id: 'label', t: txt.trim(), x: 22, y: 6, s: 22 }); });
    } else add({ id: b.dataset.stkAdd, x: 24, y: 8, s: 18 });
  };
  $('ptStkCtl').onclick = function (e) {
    var b = e.target.closest('button'); if (!b || !D || !D.stk || !D.stk[Dsel]) return;
    if (b.id === 'ptStkDel') { D.stk.splice(Dsel, 1); Dsel = -1; if (!D.stk.length) delete D.stk; }
    else D.stk[Dsel].s = Math.max(8, Math.min(44, (D.stk[Dsel].s || 18) + +b.dataset.z));
    syncDlg();
  };
  // drag things around in the preview (finger or mouse); tulip units are −50…50 across the box
  function unitXY(e) { var r = $('ptPreview').querySelector('svg').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 100 - 50, (e.clientY - r.top) / r.height * 100 - 50]; }
  $('ptPreview').addEventListener('pointerdown', function (e) {
    if (!D) return;
    var g = e.target.closest('[data-stk]');
    if (!g) { if (Dsel >= 0) { Dsel = -1; syncDlg(); } return; }
    Dsel = +g.dataset.stk; var k = D.stk[Dsel], u = unitXY(e);
    drag = { dx: k.x - u[0], dy: k.y - u[1] };
    try { this.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault(); syncDlg();
  });
  $('ptPreview').addEventListener('pointermove', function (e) {
    if (!drag || !D || !D.stk || !D.stk[Dsel]) return;
    var u = unitXY(e), k = D.stk[Dsel];
    k.x = Math.round(Math.max(-46, Math.min(46, u[0] + drag.dx))); k.y = Math.round(Math.max(-46, Math.min(46, u[1] + drag.dy)));
    $('ptPreview').innerHTML = RB.tulipOf(D, { size: 150, ink: '#000', interactive: true, selStk: Dsel });
  });
  ['pointerup', 'pointercancel'].forEach(function (ev) { $('ptPreview').addEventListener(ev, function () { drag = null; }); });
  // side roads from OpenStreetMap around the point (needs internet once; kept with the point afterwards)
  var SKIP_HW = { footway: 1, cycleway: 1, steps: 1, pedestrian: 1, bridleway: 1, corridor: 1, path: 1, platform: 1, proposed: 1, construction: 1, elevator: 1 };
  function sideRoads(st, osm, tf) {
    var cum = cumOf(st), out = [];
    osm.forEach(function (w) {
      var on = w.p.map(function (q) { var r = RB.project(st.track, cum, q[0], q[1]); return r && r.off < 15; });
      var run = null;
      var flush = function () { if (run && run.length > 1) out.push({ p: run, major: /^(motorway|trunk|primary|secondary)/.test(w.h), gravel: w.h === 'track' || /unpaved|gravel|dirt|ground|sand|earth/.test(w.s || '') }); run = null; };
      w.p.forEach(function (q, i) {
        var xy = RB.shapeXY(tf, q[0], q[1]);
        if (on[i]) { if (run) { run.push(xy); flush(); } return; }
        if (!run) { run = []; if (i > 0 && on[i - 1]) run.push(RB.shapeXY(tf, w.p[i - 1][0], w.p[i - 1][1])); }
        run.push(xy);
      });
      flush();
    });
    // keep only lines that reach into the box
    return out.filter(function (sd) { return sd.p.some(function (q) { return Math.abs(q[0]) < 50 && Math.abs(q[1]) < 50; }); });
  }
  function fetchSideRoads() {
    var st = stage(), target = D; if (!st || !D) return;
    if (D.curve !== 'gps') { D.curve = 'gps'; refreshShape(st, D, 200); if (D.curve !== 'gps') return toast(t('pt.shapeNone')); }
    $('ptOsmMsg').textContent = t('osm.loading');
    osmRoads(D.lat, D.lon, 150, function (k) { if (D === target) $('ptOsmMsg').textContent = t('osm.trying', { n: k + 1 }); }).then(function (j) {
      if (D !== target) return;
      try {
        var nodes = {}; (j.elements || []).forEach(function (el) { if (el.type === 'node') nodes[el.id] = [+el.lat.toFixed(6), +el.lon.toFixed(6)]; });
        D.osm = (j.elements || []).filter(function (el) { return el.type === 'way' && el.tags && el.tags.highway && !SKIP_HW[el.tags.highway] && el.nodes; })
          .map(function (w) { return { h: w.tags.highway, s: w.tags.surface || '', p: w.nodes.map(function (id) { return nodes[id]; }).filter(Boolean) }; })
          .filter(function (w) { return w.p.length > 1; });
        refreshShape(st, D);
      } catch (e) { if (window.console) console.error(e); delete D.osm; $('ptOsmMsg').textContent = t('osm.bad', { e: String(e && e.message || e) }); return; }
      var n = D.shape && D.shape.side ? D.shape.side.length : 0;
      $('ptOsmMsg').textContent = n ? t('osm.done', { n: n }) : t('osm.none');
      if (!n) delete D.osm;
      syncDlg();
    }).catch(function (e) {
      if (D !== target) return;
      $('ptOsmMsg').textContent = !navigator.onLine ? t('osm.fail') : t('osm.busy', { e: e && e.message ? e.message : '' });
    });
  }
  // OpenStreetMap road data around a point. Tried in turn until one answers:
  // the OpenStreetMap main database (small box, read once per tap), then the Overpass servers, which are often overloaded.
  // Every source returns the same shape: { elements: [node {id,lat,lon}, way {nodes,tags}] }.
  var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  var osmFirst = 0; // the source that answered last time goes first
  function osmRoads(lat, lon, r, onTry) {
    var dy = r / 111195, dx = r / (111195 * Math.cos(lat * Math.PI / 180)), f = function (v) { return v.toFixed(6); };
    var q = '[out:json][timeout:15];way[highway](around:' + r + ',' + f(lat) + ',' + f(lon) + ');(._;>;);out body;';
    var src = [{ url: 'https://api.openstreetmap.org/api/0.6/map.json?bbox=' + [f(lon - dx), f(lat - dy), f(lon + dx), f(lat + dy)].join(','), name: 'osm' }]
      .concat(OVERPASS.map(function (u) { return { url: u, post: 'data=' + encodeURIComponent(q), name: u.split('/')[2].split('.').slice(-2, -1)[0] }; }));
    var errs = [];
    function attempt(k) {
      if (k >= src.length) return Promise.reject(new Error(errs.join(', ')));
      var i = (osmFirst + k) % src.length, s = src[i];
      if (k && onTry) onTry(k);
      var ctrl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);
      var opt = s.post ? { method: 'POST', body: s.post, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : {};
      if (ctrl) opt.signal = ctrl.signal;
      return fetch(s.url, opt)
        .then(function (res) { if (!res.ok) throw new Error(String(res.status)); return res.json(); })
        .then(function (j) { clearTimeout(to); if (!j || !j.elements) throw new Error('data'); osmFirst = i; return j; })
        .catch(function (e) { clearTimeout(to); errs.push(s.name + ' ' + (e && e.name === 'AbortError' ? 'timeout' : (e && e.message) || 'net')); return attempt(k + 1); });
    }
    return attempt(0);
  }
  $('ptOsm').onclick = fetchSideRoads;
  $('ptOsmClear').onclick = function () { if (!D) return; delete D.osm; if (D.shape) delete D.shape.side; $('ptOsmMsg').textContent = ''; syncDlg(); };
  function openPoint(p, isNew) {
    if ($('ptDlg').open) { if (D && Dorig === p) return; return toast(t('pt.busy'), 2500); } // one box at a time
    Dsel = -1; drag = null; $('ptStkPick').hidden = true; $('ptOsmMsg').textContent = ''; if ($('pad').open) $('pad').close(); PD = null;
    Dorig = p; Dnew = isNew; D = JSON.parse(JSON.stringify(p)); D.branches = D.branches || []; D.code = D.code || ''; D.time = D.time || '';
    DautoCode = isNew && !!D.code;
    $('ptTh').value = D.th || ''; $('ptEn').value = D.en || ''; $('ptNote').value = D.note || ''; $('ptPlace').value = D.place || '';
    DthPrev = D.th || '';
    $('ptDel').textContent = isNew ? t('pt.discard') : t('pt.delete');
    $('ptSplit').hidden = isNew;
    $('ptSymWrap').open = !!(D.sym && D.sym.length);
    D.photos = D.photos || []; renderPtPhotos();
    syncDlg(); showDraft();
    // not modal: the map stays usable (pan, zoom) next to / above the editor; the box is brought into view
    var dlg = $('ptDlg'); dlg.classList.remove('mini', 'sheet-full'); $('ptMini').textContent = t('pt.viewMap');
    var hd = document.querySelector('header'); dlg.style.top = innerWidth >= 900 && hd ? Math.round(hd.getBoundingClientRect().bottom) + 'px' : '';
    dlg.show(); dlg.scrollTop = 0;
    requestAnimationFrame(function () { ptReveal(D); drawPtMap(); });
  }
  // ---------- Map around the box, turned so the way in points up (like the tulip) ----------
  var PZ = 18, pmImgs = {};
  function pmTile(url) {
    if (pmImgs[url]) return pmImgs[url];
    return (pmImgs[url] = new Promise(function (ok) { var im = new Image(); im.crossOrigin = 'anonymous'; im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = url; }));
  }
  function drawPtMap() {
    var cv = $('ptMap'); if (!cv || !D || !$('ptDlg').open) return;
    var st = stage(); if (!st || st.track.length < 2) return;
    var g = cv.getContext('2d'), W = cv.width, H = cv.height, cum = cumOf(st), L0 = cum[cum.length - 1];
    var d = Math.max(0, Math.min(L0, D.d)), a = RB.pointAt(st.track, cum, Math.max(0, d - 30)), b = RB.pointAt(st.track, cum, Math.max(d, Math.min(L0, Math.max(d, 30))));
    if (d < 30) { a = RB.pointAt(st.track, cum, d); b = RB.pointAt(st.track, cum, Math.min(L0, d + 30)); }
    var head = RB.bearing(a, b), rot = -head * Math.PI / 180, layer = S.sat ? 'sat' : 'osm', Ly = RBO.LAYERS[layer];
    var z = Math.min(PZ, Ly.max), c = RBO.project(D.lat, D.lon, z), R = Math.ceil(Math.hypot(W, H) / 2) + 2;
    var sh = S.sat ? offsetAt(D.lat, D.lon) : null, ppm = Math.pow(2, z) / (156543.03392 * Math.cos(D.lat * Math.PI / 180));
    var shx = sh ? sh.e * ppm : 0, shy = sh ? -sh.n * ppm : 0, T = 256, jobs = [], my = drawPtMap.n = (drawPtMap.n || 0) + 1;
    var tx0 = Math.floor((c.x - R) / T), tx1 = Math.floor((c.x + R) / T), ty0 = Math.floor((c.y - R) / T), ty1 = Math.floor((c.y + R) / T), max = Math.pow(2, z);
    for (var tx = tx0; tx <= tx1; tx++) for (var ty = ty0; ty <= ty1; ty++) (function (tx, ty) {
      jobs.push(pmTile(Ly.url.replace('{z}', z).replace('{x}', ((tx % max) + max) % max).replace('{y}', ty)).then(function (im) { return { im: im, x: tx * T - c.x + shx, y: ty * T - c.y + shy }; }));
    })(tx, ty);
    Promise.all(jobs).then(function (tiles) {
      if (my !== drawPtMap.n) return; // a newer drawing started
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#e8e4da'; g.fillRect(0, 0, W, H);
      g.translate(W / 2, H * 0.58); g.rotate(rot);
      tiles.forEach(function (tl) { if (tl.im) g.drawImage(tl.im, tl.x, tl.y, T + 0.5, T + 0.5); });
      var px = function (q) { var p = RBO.project(q[0], q[1], z); return [p.x - c.x, p.y - c.y]; };
      var near = st.track.filter(function (q, i) { return Math.abs(cum[i] - d) < 900; }).map(px);
      g.lineJoin = 'round'; g.lineCap = 'round';
      [['#fff', 9], [stageColor(st), 5]].forEach(function (s2) { g.strokeStyle = s2[0]; g.lineWidth = s2[1]; g.beginPath(); near.forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke(); });
      g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); g.stroke();
      g.setTransform(1, 0, 0, 1, 0, 0);
      // the way in, pointing up, like the foot of the tulip
      g.fillStyle = 'rgba(0,0,0,.75)'; g.beginPath(); g.moveTo(W / 2, H * 0.58 + 26); g.lineTo(W / 2 - 9, H * 0.58 + 44); g.lineTo(W / 2 + 9, H * 0.58 + 44); g.closePath(); g.fill();
      // north
      g.save(); g.translate(28, 28); g.rotate(rot); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill();
      g.fillStyle = '#D0021B'; g.beginPath(); g.moveTo(0, -16); g.lineTo(6, 2); g.lineTo(-6, 2); g.closePath(); g.fill();
      g.fillStyle = '#000'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, 14); g.restore();
    });
  }
  document.querySelector('.ptmap-ctl').onclick = function (e) { var b = e.target.closest('[data-pz]'); if (!b) return; PZ = Math.max(15, Math.min(19, PZ + +b.dataset.pz)); drawPtMap(); };

  // put the box in the middle of the part of the map the editor does not cover
  function ptReveal(p) {
    if (!p || !$('ptDlg').open) return;
    var mr = map.getContainer().getBoundingClientRect(), dr = $('ptDlg').getBoundingClientRect();
    var x0 = mr.left, x1 = mr.right, y0 = mr.top, y1 = mr.bottom;
    if (!$('ptDlg').classList.contains('mini')) {
      if (dr.top > mr.top + 40 && dr.left <= mr.left + 10) y1 = Math.min(y1, dr.top);   // bottom sheet
      else if (dr.left > mr.left + 40) x1 = Math.min(x1, dr.left);                        // side panel
    }
    var want = L.point((x0 + x1) / 2 - mr.left, (y0 + y1) / 2 - mr.top), now = map.latLngToContainerPoint([p.lat, p.lon]);
    map.panBy(now.subtract(want), { animate: true, duration: 0.3 });
  }
  $('ptMini').onclick = function () { var d = $('ptDlg'); d.classList.toggle('mini'); d.classList.remove('sheet-full'); this.textContent = t(d.classList.contains('mini') ? 'pt.back' : 'pt.viewMap'); };
  $('ptGrab').onclick = function () { var d = $('ptDlg'); if (d.classList.contains('mini')) return $('ptMini').click(); d.classList.toggle('sheet-full'); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && $('ptDlg').open && !document.querySelector('dialog[open]:modal')) $('ptDlg').close(); });
  function showDraft() {
    if (draftMarker) map.removeLayer(draftMarker);
    draftMarker = L.circleMarker([D.lat, D.lon], { radius: 9, color: '#D0021B', weight: 3, fillOpacity: 0 }).addTo(map);
    if (!map.getBounds().pad(-0.1).contains(draftMarker.getLatLng())) map.panTo(draftMarker.getLatLng());
  }
  function syncDlg(fromSlider) {
    var st = stage(); if (!D || !st) return;
    $('ptKm').textContent = fmtKm(D.d * fac(st) / 1000);
    document.querySelectorAll('#ptTypes [data-type]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.type === D.type); });
    $('ptCtrl').hidden = !RB.isControl(D);
    $('ptCode').value = dispCode(D) || ''; $('ptTime').value = D.time || '';
    $('ptDanger').hidden = false; $('ptLv0').hidden = D.type === 'DANGER'; // any box can carry ! / !! / !!!
    document.querySelectorAll('#ptDanger [data-lv]').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.lv === RB.warnOf(D)); });
    document.querySelectorAll('#ptPresets [data-a]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.a === 'none' ? D.angle == null : +b.dataset.a === D.angle); });
    document.querySelectorAll('#ptBranches [data-b]').forEach(function (b) { b.setAttribute('aria-pressed', D.branches.indexOf(+b.dataset.b) >= 0); });
    if (!fromSlider) $('ptAngle').value = D.angle == null ? 0 : D.angle;
    $('ptAngleOut').textContent = D.angle == null ? t('pt.none') : (D.angle > 0 ? '+' : '') + D.angle + '°';
    $('ptPreview').innerHTML = RB.tulipOf(D, { size: 150, ink: '#000', interactive: true, selStk: Dsel });
    renderBopt(); renderStkCtl();
    $('ptOsm').hidden = $('ptOsmClear').hidden = (D.curve || 'sharp') !== 'gps';
    if (!$('ptOsm').hidden) $('ptOsmClear').hidden = !D.osm;
    $('ptRound').setAttribute('aria-pressed', !!D.round);
    var cv = D.curve || 'sharp';
    document.querySelectorAll('#ptCurve [data-curve]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.curve === cv); });
    $('ptShapeLen').hidden = cv !== 'gps';
    document.querySelectorAll('#ptShapeLen [data-slen]').forEach(function (b) { b.setAttribute('aria-pressed', !!D.shape && +b.dataset.slen === D.shape.len); });
    document.querySelectorAll('#ptLead [data-lead]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lead === 'auto' ? typeof D.lead !== 'number' : +b.dataset.lead === D.lead); });
    document.querySelectorAll('#ptRoad [data-road]').forEach(function (b) { b.setAttribute('aria-pressed', (D.road || 'tarmac') === b.dataset.road); });
    var sy = D.sym || [];
    document.querySelectorAll('#ptSyms [data-sym]').forEach(function (b) { b.setAttribute('aria-pressed', sy.indexOf(b.dataset.sym) >= 0); });
    $('ptSymCount').textContent = sy.length ? '(' + sy.length + ')' : '';
    $('ptTh').value = D.th || ''; $('ptEn').value = D.en || '';
  }

  // ---------- Photos (stored on this phone in IndexedDB; points keep only { id, book }) ----------
  var PH_MAX = 3, phBusy = 0, gcT = null;
  function phList(p) { return (p && p.photos) || []; }
  function livePhotoIds(onlyProject) {
    var a = [], seen = {};
    var add = function (id) { if (id && !seen[id]) { seen[id] = 1; a.push(id); } };
    P.stages.forEach(function (st) { (st.points || []).forEach(function (p) { phList(p).forEach(function (x) { add(x.id); }); }); });
    (P.places || []).forEach(function (pl) { (pl.photos || []).forEach(function (x) { add(x.id); }); });
    if (!onlyProject && PL) (PL.photos || []).forEach(function (x) { add(x.id); });
    if (!onlyProject) {
      if (typeof R !== 'undefined' && R) (R.marks || []).forEach(function (m) { (m.photos || []).forEach(add); });
      if (D) phList(D).forEach(function (x) { add(x.id); });
    }
    return a;
  }
  // forget pictures nothing points to any more (deleted points, discarded recce, cancelled edits)
  function gcPhotos() {
    clearTimeout(gcT);
    gcT = setTimeout(function () { if (phBusy) return gcPhotos(); RBP.gc(livePhotoIds()); }, 2000);
  }
  function instrText(p) { var a = LANG === 'th' ? [p.th, p.en] : [p.en, p.th]; return a[0] || a[1] || ''; }
  function photoCaption(st, p) {
    var ps = pts(st), i = ps.map(function (q) { return q.id; }).indexOf(p.id), km = fmtKm(p.d * fac(st) / 1000, CFG.navDec) + ' km', txt = instrText(p);
    if (RB.isControl(p)) return [(p.code || p.type), p.place || txt, p.time, km].filter(Boolean).join('  ·  ');
    return [i >= 0 ? t('ph.box', { n: i + 1 }) : '', km, txt].filter(Boolean).join('  ·  ');
  }
  function thumbsHTML(p) {
    var a = phList(p);
    return a.length ? '<span class="rb-ph">' + a.map(function (x) { return '<img data-ph="' + x.id + '" class="' + (x.book ? '' : 'off') + '" alt="">'; }).join('') + '</span>' : '';
  }
  function fillImgs(root) {
    root.querySelectorAll('img[data-ph]').forEach(function (img) {
      RBP.url(img.dataset.ph).then(function (u) { if (u) img.src = u; else img.alt = '?'; });
    });
  }
  function openPhoto(id, cap) {
    RBP.url(id).then(function (u) {
      if (!u) return toast(t('ph.missing'), 4000);
      $('phImg').src = u; $('phCap').textContent = cap || ''; $('phDlg').showModal();
    });
  }
  $('phImg').onclick = function () { $('phDlg').close(); };
  function renderPtPhotos() {
    if (!D) return;
    var a = D.photos || [];
    $('ptPhCount').textContent = a.length ? '(' + a.length + '/' + PH_MAX + ')' : '';
    $('ptPhList').innerHTML = a.map(function (x, i) {
      return '<div class="ph"><img data-ph="' + x.id + '" alt="">' +
        '<div class="ph-ctl"><button type="button" data-book="' + i + '" aria-pressed="' + !!x.book + '">' + t('ph.book') + '</button>' +
        '<button type="button" class="danger-btn" data-phdel="' + i + '" aria-label="' + t('common.delete') + '">×</button></div></div>';
    }).join('');
    $('ptPhBtns').hidden = a.length >= PH_MAX;
    fillImgs($('ptPhList'));
  }
  $('ptPhList').onclick = function (e) {
    if (!D) return;
    var b = e.target.closest('[data-book]'), x = e.target.closest('[data-phdel]'), im = e.target.closest('img[data-ph]');
    if (b) { var ph = D.photos[+b.dataset.book]; ph.book = !ph.book; renderPtPhotos(); }
    else if (x) { D.photos.splice(+x.dataset.phdel, 1); renderPtPhotos(); }
    else if (im) { var st = stage(); openPhoto(im.dataset.ph, st ? photoCaption(st, D) : ''); }
  };
  function addPtFiles(files) {
    if (!D || !files.length) return;
    var room = PH_MAX - D.photos.length, list = files.slice(0, Math.max(0, room)), target = D;
    if (files.length > room) toast(t('ph.max', { n: PH_MAX }), 3500);
    if (!list.length) return;
    phBusy++; toast(t('ph.saving'), 20000);
    list.reduce(function (pr, f) {
      return pr.then(function () {
        return RBP.add(f).then(function (rec) {
          if (D !== target) return; // dialog was closed meanwhile; the picture is cleaned up later
          D.photos.push({ id: rec.id, book: RB.isControl(D) }); renderPtPhotos();
        });
      });
    }, Promise.resolve()).then(function () { toast(t('ph.added'), 1500); })
      .catch(function () { toast(t('ph.fail'), 5000); })
      .then(function () { phBusy--; });
  }
  $('inPhCam').onchange = function () { addPtFiles([].slice.call(this.files)); this.value = ''; };
  $('inPhGal').onchange = function () { addPtFiles([].slice.call(this.files)); this.value = ''; };

  // pictures from the gallery that carry a GPS position go to the nearest roadbook point
  $('inPhGps').onchange = function () { var f = [].slice.call(this.files); this.value = ''; importGeoPhotos(f); };
  function importGeoPhotos(files) {
    if (!files.length) return;
    if (!P.stages.length) return toast(t('err.noStage'));
    var res = { att: 0, made: 0, noGps: 0, far: 0, fail: 0 }, loose = [], i = 0;
    phBusy++; toast(t('ph.importing', { n: files.length }), 60000);
    function next() {
      if (i >= files.length) return Promise.resolve();
      var f = files[i++];
      return RBP.add(f).then(function (rec) {
        if (rec.lat == null) { res.noGps++; return RBP.del(rec.id); }
        var best = null;
        P.stages.forEach(function (st) {
          if (!st.track || st.track.length < 2) return;
          var r = RB.project(st.track, cumOf(st), rec.lat, rec.lon);
          if (r && (!best || r.off < best.r.off)) best = { st: st, r: r };
        });
        if (!best || best.r.off > 300) { res.far++; return RBP.del(rec.id); }
        var near = null;
        best.st.points.forEach(function (p) { var dd = Math.abs(p.d - best.r.d); if (dd <= 50 && phList(p).length < PH_MAX && (!near || dd < near.dd)) near = { p: p, dd: dd }; });
        if (near) { near.p.photos = phList(near.p).concat([{ id: rec.id, book: RB.isControl(near.p) }]); res.att++; return; }
        loose.push({ st: best.st, d: best.r.d, id: rec.id });
      }).catch(function () { res.fail++; }).then(next);
    }
    next().then(function () {
      if (!loose.length) return;
      return ask({ title: t('ph.looseTitle', { n: loose.length }), body: t('ph.looseBody'), ok: t('ph.looseOk') }).then(function (ok) {
        if (!ok) return;
        var made = [];
        loose.forEach(function (x) {
          var p = made.filter(function (q) { return q.st === x.st && Math.abs(q.p.d - x.d) <= 50 && q.p.photos.length < PH_MAX; })[0];
          if (p) { p.p.photos.push({ id: x.id, book: false }); return; }
          var np = newPointAt(x.st, x.d, null, 'INFO'); np.th = ''; np.en = ''; np.angle = null; np.photos = [{ id: x.id, book: false }];
          x.st.points.push(np); made.push({ st: x.st, p: np }); res.made++;
        });
        res.att += loose.length;
      });
    }).then(function () {
      phBusy--; save(); renderAll();
      toast(t('ph.importDone', { a: res.att, b: res.made, c: res.noGps, d: res.far }), 7000);
    });
  }

  // ---------- Draw route ----------
  function drawStart() {
    if (S.mode !== 'org') setMode('org');
    setAdd(false); S.suggest = []; drawSuggest();
    S.draw = { wps: [], segs: [], snap: CFG.drawSnap !== false, warned: false };
    $('drawBar').hidden = false; $('fDraw').hidden = true; $('fAdd').hidden = true; $('fFilter').hidden = true;
    gPins.clearLayers(); gNames.clearLayers(); map.getContainer().style.cursor = 'crosshair';
    mapFull(true); drawRender();
  }
  // drawing and line tools take the whole screen for the map; the panel comes back when they close
  function mapFull(on) {
    if (document.body.classList.contains('mapfull') === on) return;
    var c = map.getCenter(); document.body.classList.toggle('mapfull', on);
    map.invalidateSize({ pan: false }); map.panTo(c, { animate: false });
  }
  function drawEnd() {
    S.draw = null; gDraw.clearLayers();
    $('drawBar').hidden = true; $('fDraw').hidden = false; $('fAdd').hidden = false; $('fFilter').hidden = false;
    map.getContainer().style.cursor = ''; mapFull(false); drawNames(); drawPins();
  }
  function drawCancel(then) {
    var fin = function () { drawEnd(); if (typeof then === 'function') then(); };
    if (!S.draw || S.draw.wps.length < 2) return fin();
    ask({ title: t('confirm.drawCancel'), ok: t('confirm.drawDiscard'), cancel: t('confirm.drawKeep'), danger: true }).then(function (ok) { if (ok) fin(); });
  }
  $('fDraw').onclick = drawStart;
  $('dCancel').onclick = function () { drawCancel(); };
  $('dSnap').onclick = function () { if (S.draw) { S.draw.snap = true; drawRender(); } };
  $('dLine').onclick = function () { if (S.draw) { S.draw.snap = false; drawRender(); } };
  $('dUndo').onclick = function () {
    var d = S.draw; if (!d || !d.wps.length) return;
    if (d.join) {
      if (d.wps.length <= 2) return;
      d.wps.splice(d.wps.length - 2, 1); d.segs = d.wps.slice(1).map(function () { return { pts: null }; });
      d.wps.forEach(function (w, i) { if (i) routeSeg(i - 1); }); return drawRender();
    }
    d.wps.pop(); d.segs.pop(); drawRender();
  };
  $('dDone').onclick = function () {
    var d = S.draw; if (!d) return;
    if (d.segs.some(function (s) { return s.busy; })) return toast(t('draw.wait'));
    var track = drawTrack();
    if (track.length < 2) return toast(t('err.drawShort'));
    var len = 0; for (var k = 1; k < track.length; k++) len += RB.hav(track[k - 1], track[k]);
    var join = d.join, defName = join && join.name ? join.name : join ? 'Free run ' + (P.stages.filter(function (x) { return kindOf(x) === 'liaison'; }).length + 1) : nextStageName();
    ask({ title: t('draw.saveTitle'), body: t('draw.saveBody', { km: (len / 1000).toFixed(3), n: d.wps.length }), input: defName, label: t('prompt.stageName'), ok: t('fin.create') }).then(function (name) {
      if (name == null || !S.draw) return;
      var st = addStage(name.trim() || defName, RB.cleanTrack(track, 1));
      if (join) {
        // the new leg is added last; move it next to the leg it joins (after it, or before it for "Service to SSx")
        st.kind = 'liaison'; P.stages.splice(P.stages.indexOf(st), 1);
        P.stages.splice(join.before != null ? join.before : join.after + 1, 0, st); save();
      }
      drawEnd(); selectStage(st.id, true); toast(t('toast.stageCreated', { name: st.name, km: (lenOf(st) / 1000).toFixed(3) }), 3500);
    });
  };
  function drawTrack() {
    var d = S.draw, out = [];
    if (!d || !d.wps.length) return out;
    out.push([d.wps[0].lat, d.wps[0].lon]);
    d.segs.forEach(function (s) { (s.pts || []).slice(1).forEach(function (p) { out.push(p); }); });
    return out;
  }
  function straight(a, b) { return [[a.lat, a.lon], [b.lat, b.lon]]; }
  function routeSeg(i) {
    var d = S.draw, a = d.wps[i], b = d.wps[i + 1], seg = d.segs[i];
    if (!a || !b || !seg) return;
    seg.pts = straight(a, b);
    if (!b.snap) { seg.busy = false; drawRender(); return; }
    seg.busy = true; var token = seg.token = uid();
    var ctrl = window.AbortController ? new AbortController() : null;
    var to = setTimeout(function () { if (ctrl) ctrl.abort(); }, 9000);
    fetch(OSRM + a.lon + ',' + a.lat + ';' + b.lon + ',' + b.lat + '?overview=full&geometries=geojson', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        if (!S.draw || seg.token !== token) return;
        var g = j.routes && j.routes[0] && j.routes[0].geometry;
        if (!g || g.coordinates.length < 2) throw new Error('noroute');
        var p = g.coordinates.map(function (c) { return [c[1], c[0]]; });
        p[0] = [a.lat, a.lon]; p[p.length - 1] = [b.lat, b.lon];
        // snapped route that wanders far beyond a straight hop usually means "no road here"
        var direct = RB.hav([a.lat, a.lon], [b.lat, b.lon]), routed = j.routes[0].distance;
        if (direct > 50 && routed > direct * 4 + 1500) { seg.far = true; }
        seg.pts = p;
      })
      .catch(function () {
        if (!S.draw || seg.token !== token) return;
        seg.failed = true;
        if (!S.draw.warned) { S.draw.warned = true; toast(t('draw.snapFail'), 4500); }
      })
      .then(function () { clearTimeout(to); if (S.draw && seg.token === token) { seg.busy = false; drawRender(); } });
  }
  function drawAdd(lat, lon) {
    var d = S.draw;
    if (d.join) {
      // joining two legs: both ends stay put, a tap adds a point the road must pass through (just before the far end)
      d.wps.splice(d.wps.length - 1, 0, { lat: lat, lon: lon, snap: d.snap, via: true });
      d.segs = d.wps.slice(1).map(function () { return { pts: null }; });
      d.wps.forEach(function (w, i) { if (i) routeSeg(i - 1); });
      return drawRender();
    }
    d.wps.push({ lat: lat, lon: lon, snap: d.snap });
    if (d.wps.length > 1) { d.segs.push({ pts: null }); routeSeg(d.wps.length - 2); }
    drawRender();
  }
  // tap on the dashed gap between two legs → a Free run leg that joins them, by road or straight
  function joinGap(i) {
    var A = P.stages[i], B = P.stages[i + 1]; if (!A || !B) return;
    var a = A.track[A.track.length - 1], b = B.track[0];
    ask({ title: t('join.title', { a: A.name, b: B.name }), body: t('join.body', { km: (RB.hav(a, b) / 1000).toFixed(2) }), choices: [
      { v: 'road', label: t('join.road'), note: t('join.roadNote'), primary: true }, { v: 'line', label: t('join.line'), note: t('join.lineNote') },
      { v: 'merge', label: t('merge.btn'), note: t('merge.note', { b: B.name, a: A.name }) }] }).then(function (r) {
      if (!r) return;
      if (r === 'merge') return mergeNext(i, true);
      drawStart();
      var d = S.draw; d.snap = r === 'road'; d.join = { after: i };
      d.wps = [{ lat: a[0], lon: a[1], snap: d.snap, fixed: true }, { lat: b[0], lon: b[1], snap: d.snap, fixed: true }];
      d.segs = [{ pts: null }]; routeSeg(0); drawRender();
      toast(t('join.hint'), 5000);
    });
  }
  // ---------- Line to / from Service ----------
  // Where service is: places with the SVC icon, legs of kind Service (their start) and SVC IN boxes.
  // Spots closer than 150 m to one already found count as the same service park.
  function serviceSpots() {
    var out = [], add = function (lat, lon, name) {
      if (lat == null || lon == null) return;
      if (out.some(function (o) { return RB.hav([o.lat, o.lon], [lat, lon]) < 150; })) return;
      out.push({ lat: lat, lon: lon, name: name });
    };
    (P.places || []).forEach(function (pl) { if (pl.icon === 'service') add(pl.lat, pl.lon, placeTitle(pl)); });
    P.stages.forEach(function (st) {
      if (kindOf(st) === 'service' && st.track.length) add(st.track[0][0], st.track[0][1], st.name);
      (st.points || []).forEach(function (p) { if (p.type === 'SVCIN') add(p.lat, p.lon, st.name + ' ' + t('type.SVCIN')); });
    });
    return out;
  }
  // short name of a leg for the new leg's name: "SS3" out of "SS3 Ban Nong Muang", else the whole name
  function legTag(st) { var m = /SS\s*\d+/i.exec(st.name || ''); return m ? m[0].replace(/\s+/g, '') : (st.name || ''); }
  // dir 'to': from the end of this leg to service (new leg after it); 'from': service to the start of this leg (before it)
  function svcLine(st, dir) {
    if (!st.track || st.track.length < 2) return toast(t('err.drawShort'));
    var spots = serviceSpots();
    if (!spots.length) return toast(t('svc.none'), 6000);
    var end = dir === 'to' ? st.track[st.track.length - 1] : st.track[0];
    spots.forEach(function (o) { o.km = RB.hav(end, [o.lat, o.lon]) / 1000; });
    spots.sort(function (a, b) { return a.km - b.km; });
    var pick = spots.length === 1 ? Promise.resolve(0) : ask({ title: t('svc.pick'), choices: spots.map(function (o, i) {
      return { v: i, label: o.name, note: t('svc.dist', { km: o.km.toFixed(1) }), primary: i === 0 };
    }) });
    pick.then(function (i) {
      if (i == null || !P.stages.includes(st)) return;
      var o = spots[i], idx = P.stages.indexOf(st), sv = { lat: o.lat, lon: o.lon, snap: true, fixed: true };
      var leg = { lat: end[0], lon: end[1], snap: true, fixed: true };
      drawStart();
      var d = S.draw; d.snap = true;
      d.join = dir === 'to' ? { after: idx, name: legTag(st) + ' to Service' } : { before: idx, name: 'Service to ' + legTag(st) };
      d.wps = dir === 'to' ? [leg, sv] : [sv, leg];
      d.segs = [{ pts: null }]; routeSeg(0); drawRender();
      map.fitBounds(L.latLngBounds([[d.wps[0].lat, d.wps[0].lon], [d.wps[1].lat, d.wps[1].lon]]).pad(0.2), { animate: false });
      toast(t('join.hint'), 5000);
    });
  }
  function drawRender() {
    var d = S.draw; if (!d) return;
    $('dSnap').setAttribute('aria-pressed', d.snap); $('dLine').setAttribute('aria-pressed', !d.snap);
    gDraw.clearLayers();
    d.segs.forEach(function (s, i) {
      if (!s.pts) return;
      var b = d.wps[i + 1];
      L.polyline(s.pts, { color: '#fff', weight: 8, opacity: .9, interactive: false }).addTo(gDraw);
      L.polyline(s.pts, { color: s.failed || s.far ? '#D0021B' : '#0050B3', weight: 4, dashArray: b.snap && !s.failed ? null : '8 6', opacity: s.busy ? .5 : 1, interactive: false }).addTo(gDraw);
    });
    d.wps.forEach(function (w, i) {
      var lbl = d.join ? (i === 0 ? 'A' : i === d.wps.length - 1 ? 'B' : i) : (i === 0 ? 'S' : i);
      var m = L.marker([w.lat, w.lon], { draggable: !w.fixed, icon: L.divIcon({ className: '', html: '<div class="wp' + (i === 0 || w.fixed ? ' first' : '') + '">' + lbl + '</div>', iconSize: [26, 26], iconAnchor: [13, 13] }) }).addTo(gDraw);
      m.on('dragend', function () {
        var ll = m.getLatLng(); w.lat = ll.lat; w.lon = ll.lng;
        if (i > 0) routeSeg(i - 1); if (i < d.segs.length) routeSeg(i);
        drawRender();
      });
    });
    var tr = drawTrack(), len = 0;
    for (var k = 1; k < tr.length; k++) len += RB.hav(tr[k - 1], tr[k]);
    $('drawKm').textContent = (len / 1000).toFixed(2) + ' km';
    var bad = d.segs.some(function (s) { return s.failed || s.far; });
    $('drawMsg').textContent = d.segs.some(function (s) { return s.busy; }) ? t('draw.routing') : bad ? t('draw.checkRed') : d.wps.length ? t('draw.hintMore') : t('draw.hint');
  }

  // ---------- Route tools: edit by hand, snap to roads, reverse, satellite picture alignment ----------
  // New track for a leg: every box keeps its place on the ground and gets its km from the new line.
  function setTrack(st, track, keepOrig) {
    if (keepOrig && !st.trackOrig) st.trackOrig = st.track;
    st.track = track; var cum = cumOf(st);
    st.points.forEach(function (p) { var r = RB.project(track, cum, p.lat, p.lon); if (r) { p.d = r.d; p.lat = r.lat; p.lon = r.lon; } refreshShape(st, p); });
    save(); navResetMatch(); renderAll();
  }
  function toolBar(title, msg, btns) {
    $('toolBar').hidden = !title; S.toolCancel = null; if (!title) return;
    btns.forEach(function (b) { if (b.label === t('common.cancel')) S.toolCancel = b.fn; });
    $('toolTitle').textContent = title; $('toolMsg').textContent = msg || '';
    $('toolBtns').innerHTML = btns.map(function (b, i) { return '<button type="button" data-tb="' + i + '"' + (b.cls ? ' class="' + b.cls + '"' : '') + (b.pressed != null ? ' aria-pressed="' + b.pressed + '"' : '') + '>' + b.label + '</button>'; }).join('');
    $('toolBtns').onclick = function (e) { var x = e.target.closest('[data-tb]'); if (x) btns[+x.dataset.tb].fn(); };
  }
  function toolMode(on) {
    ['fDraw', 'fAdd', 'fFilter'].forEach(function (id) { $(id).hidden = on; });
    mapFull(on);
    if (on) { setAdd(false); S.suggest = []; drawSuggest(); }
  }

  // reverse: the end becomes the start; START and FINISH swap, km of every box counted the other way
  function reverseStage(st) {
    var turns = st.points.filter(function (p) { return !RB.isControl(p) && p.angle; }).length;
    ask({ title: t('tool.revTitle'), body: t('tool.revBody') + (turns ? '\n\n' + t('tool.revTurns', { n: turns }) : ''), ok: t('tool.reverse') }).then(function (ok) {
      if (!ok) return;
      reverseCore(st);
      save(); navResetMatch(); renderAll(); toast(t('tool.reversed'), 4000);
    });
  }
  function reverseCore(st) {
      var L0 = lenOf(st);
      st.track = st.track.slice().reverse();
      if (st.trackOrig) st.trackOrig = st.trackOrig.slice().reverse();
      st.points.forEach(function (p) {
        p.d = Math.max(0, L0 - p.d);
        if (p.type === 'START' || p.type === 'FINISH') {
          var to = p.type === 'START' ? 'FINISH' : 'START';
          if (!p.code || p.code === p.type) p.code = to;
          p.type = to; p.angle = to === 'START' ? null : 0;
        }
        refreshShape(st, p);
      });
  }

  // ---------- Merge a leg with the next one into one leg ----------
  // The first leg keeps its name, kind and calibration; the second leg's boxes move over with their km counted on.
  // Every choice is asked: direction of the second line, how to cross the gap, and the boxes left in the middle.
  function mergeNext(i, fromGap) {
    var A = P.stages[i], B = P.stages[i + 1];
    if (!A || !B || A.track.length < 2 || B.track.length < 2) return toast(t('merge.none'));
    var aEnd = A.track[A.track.length - 1];
    var step0 = fromGap ? Promise.resolve(true) : ask({ title: t('merge.title', { a: A.name, b: B.name }), body: t('merge.body', { a: A.name, b: B.name }), ok: t('merge.btn') });
    step0.then(function (ok) {
      if (!ok) return null;
      // 1. second line recorded the other way? (its end is much nearer the first line's end than its start)
      var dS = RB.hav(aEnd, B.track[0]), dE = RB.hav(aEnd, B.track[B.track.length - 1]);
      if (dE < dS / 2 && dS > 50) return ask({ title: t('merge.revTitle'), body: t('merge.revBody', { b: B.name, s: fmtM(dS), e: fmtM(dE) }), ok: t('merge.revYes'), alt: t('merge.revNo') })
        .then(function (r) { if (!r) return null; if (r === true) reverseCore(B); return true; });
      return true;
    }).then(function (ok) {
      if (!ok) return null;
      // 2. the gap between the two lines
      var gap = RB.hav(aEnd, B.track[0]);
      if (gap <= 5) return [];
      return ask({ title: t('merge.gapTitle', { m: fmtM(gap) }), body: t('merge.gapBody'), choices: [
        { v: 'road', label: t('join.road'), note: t('join.roadNote'), primary: true }, { v: 'line', label: t('join.line'), note: t('merge.lineNote') }] })
        .then(function (r) {
          if (!r) return null;
          if (r === 'line') return [];
          toast(t('merge.routing'), 15000);
          return fetch(OSRM + aEnd[1] + ',' + aEnd[0] + ';' + B.track[0][1] + ',' + B.track[0][0] + '?overview=full&geometries=geojson')
            .then(function (res) { return res.json(); })
            .then(function (j) { $('toast').hidden = true; var c = j && j.routes && j.routes[0] && j.routes[0].geometry.coordinates; if (!c) throw new Error('no route'); return c.map(function (q) { return [+q[1].toFixed(6), +q[0].toFixed(6)]; }); })
            .catch(function () { $('toast').hidden = true; return ask({ title: t('merge.noRoad'), ok: t('join.line') }).then(function (r2) { return r2 ? [] : null; }); });
        });
    }).then(function (conn) {
      if (!conn) return null;
      // 3. FINISH of the first line and START of the second would sit in the middle
      var LA = lenOf(A), mid = A.points.filter(function (p) { return p.type === 'FINISH' && LA - p.d < 50; })
        .concat(B.points.filter(function (p) { return p.type === 'START' && p.d < 50; }));
      if (!mid.length) return { conn: conn, drop: [] };
      return ask({ title: t('merge.midTitle'), body: t('merge.midBody', { list: mid.map(function (p) { return p.code || p.type; }).join(', ') }), ok: t('merge.midDel'), alt: t('merge.midKeep') })
        .then(function (r) { return r ? { conn: conn, drop: r === true ? mid : [] } : null; });
    }).then(function (o) {
      if (!o) return;
      var tr = A.track.concat(o.conn, B.track), clean = [];
      tr.forEach(function (q) { var l = clean[clean.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) clean.push(q); });
      var off = 0, bi = A.track.length + o.conn.length; // where the second line starts in the joined line
      for (var k = 1; k < A.track.length + o.conn.length + 1 && k < tr.length; k++) off += RB.hav(tr[k - 1], tr[k]);
      var drop = {}; o.drop.forEach(function (p) { drop[p.id] = 1; });
      var fA = fac(A);
      A.points = A.points.filter(function (p) { return !drop[p.id]; })
        .concat(B.points.filter(function (p) { return !drop[p.id]; }).map(function (p) { p.d += off; return p; }));
      if (B.tsd && B.tsd.length) A.tsd = (A.tsd || []).concat(B.tsd.map(function (r) { return Object.assign({}, r, { fromKm: +(r.fromKm + off * fA / 1000).toFixed(2) }); }));
      A.track = clean; delete A.trackOrig; void bi;
      P.stages.splice(i + 1, 1);
      A.points.forEach(function (p) { refreshShape(A, p); });
      S.stageId = A.id; save(); navResetMatch(); renderAll();
      toast(t('merge.done', { b: B.name, a: A.name, km: (lenOf(A) * fA / 1000).toFixed(2) }), 5000);
    });
  }
  function fmtM(m) { return m < 1000 ? Math.round(m) + ' ' + t('unit.m') : (m / 1000).toFixed(2) + ' km'; }

  // snap to roads (OpenStreetMap map matching). Roads missing from the map keep the recorded line.
  var OSRM_MATCH = 'https://router.project-osrm.org/match/v1/driving/';
  function snapStage(st) {
    var cum = cumOf(st), L0 = lenOf(st), step = 15, samp = [];
    for (var d = 0; d < L0; d += step) samp.push(RB.pointAt(st.track, cum, d));
    samp.push(st.track[st.track.length - 1]);
    var chunks = [], CH = matchMax;
    for (var i = 0; i < samp.length - 1; i += CH - 1) chunks.push(samp.slice(i, i + CH));
    toast(t('tool.snapping'), 30000);
    var outPts = [], matched = 0;
    var run = chunks.reduce(function (pr, ch) {
      return pr.then(function () {
        return matchChunk(ch, !matchNoRad, 0).then(function (j) {
          var tps = j.tracepoints || [], ms = j.matchings || [], used = {};
          // walk the samples in order: a matched sample brings its whole matched road once, an unmatched one stays as recorded
          var mi = ch.map(function (p, k) { return tps[k] ? tps[k].matchings_index : -1; });
          var inside = function (k) { // an unmatched sample inside one matched stretch is covered by that road already
            var a = k, b = k; while (a >= 0 && mi[a] < 0) a--; while (b < mi.length && mi[b] < 0) b++;
            return a >= 0 && b < mi.length && mi[a] === mi[b];
          };
          ch.forEach(function (p, k) {
            var tp = tps[k];
            if (!tp) { if (!inside(k)) outPts.push(p); return; }
            matched++;
            if (used[tp.matchings_index]) return;
            used[tp.matchings_index] = 1;
            (ms[tp.matchings_index].geometry.coordinates || []).forEach(function (c) { outPts.push([c[1], c[0]]); });
          });
        });
      });
    }, Promise.resolve());
    run.then(function () {
      $('toast').hidden = true;
      var tr = RB.cleanTrack(outPts, 1);
      if (!matched || tr.length < 2) return toast(t('tool.snapNone'), 5000);
      // preview: new line green over the old one dashed; keep or drop
      toolMode(true); gEdit.clearLayers();
      L.polyline(st.track, { color: '#555', weight: 4, dashArray: '6 6', interactive: false }).addTo(gEdit);
      L.polyline(tr, { color: '#fff', weight: 9, interactive: false }).addTo(gEdit);
      L.polyline(tr, { color: '#0B8A3A', weight: 5, interactive: false }).addTo(gEdit);
      var len = 0; for (var k = 1; k < tr.length; k++) len += RB.hav(tr[k - 1], tr[k]);
      var pct = Math.min(100, Math.round(matched / samp.length * 100)); // chunks share one sample at each joint
      var close = function () { gEdit.clearLayers(); toolBar(null); toolMode(false); };
      toolBar(t('tool.snapPreview'), t('tool.snapStats', { pct: pct, a: (L0 / 1000).toFixed(3), b: (len / 1000).toFixed(3) }), [
        { label: t('common.cancel'), fn: close },
        { label: t('tool.snapUse'), cls: 'primary', fn: function () { close(); setTrack(st, tr, true); toast(t('tool.snapDone'), 4000); } }
      ]);
    }).catch(function (e) {
      $('toast').hidden = true;
      // the server takes fewer points per request than we sent: halve the piece size and start again
      if (e && e.code === 'TooBig' && matchMax > 10) { matchMax = Math.max(10, Math.floor(matchMax / 2)); return snapStage(st); }
      toast(navigator.onLine === false ? t('tool.snapFail') : t('tool.snapErr', { e: (e && e.message) || '' }), 7000);
    });
  }
  // one request to the public OSRM server. "No road matches here" is an answer, not a failure: those samples stay
  // as recorded. The server allows about one request a second, so a busy answer waits and tries again.
  var matchMax = 90; // points per request; lowered by itself if the server says TooBig
  var matchNoRad = false; // the server refused our search radius once: leave it to the server's default from then on
  function matchChunk(ch, withRadius, tries) {
    var url = OSRM_MATCH + ch.map(function (p) { return p[1].toFixed(6) + ',' + p[0].toFixed(6); }).join(';') +
      '?geometries=geojson&overview=full&gaps=ignore&tidy=true' + (withRadius ? '&radiuses=' + ch.map(function () { return 25; }).join(';') : '');
    var wait = function (ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); };
    return wait(tries ? 1500 * tries : 1100).then(function () { return fetch(url); }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (j.code === 'Ok') return j;
        if (j.code === 'NoMatch' || j.code === 'NoSegment') return { tracepoints: [], matchings: [] };
        if (withRadius && (j.code === 'InvalidValue' || j.code === 'InvalidOptions' || j.code === 'InvalidQuery')) { matchNoRad = true; return matchChunk(ch, false, 0); }
        if ((r.status === 429 || r.status >= 500) && tries < 2) return matchChunk(ch, withRadius, tries + 1);
        var err = new Error((j.code || r.status) + (j.message ? ': ' + j.message : '')); err.code = j.code; throw err;
      });
    });
  }

  // edit by hand: drag the dots on the line, tap a dot to remove it, tap the line to add one
  function editStart(st) {
    if (S.mode !== 'org') setMode('org');
    S.edit = { st: st, track: st.track.slice(), undo: [], sel: -1 };
    toolMode(true); gPins.clearLayers(); gNames.clearLayers(); editRender();
  }
  function editEnd() { S.edit = null; gEdit.clearLayers(); toolBar(null); toolMode(false); renderAll(); }
  function editRender() {
    var E = S.edit; if (!E) return;
    gEdit.clearLayers();
    L.polyline(E.track, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(gEdit);
    L.polyline(E.track, { color: '#E07000', weight: 5, interactive: false }).addTo(gEdit);
    var b = map.getBounds().pad(0.1), idx = [];
    E.track.forEach(function (p, i) { if (b.contains(p)) idx.push(i); });
    // handles only when they are far enough apart on screen to grab one; otherwise ask to zoom in
    var px = 0; for (var q = 1; q < idx.length; q++) px += map.latLngToContainerPoint(E.track[idx[q]]).distanceTo(map.latLngToContainerPoint(E.track[idx[q - 1]]));
    var many = idx.length > 400 || (idx.length > 1 && px / (idx.length - 1) < 14);
    if (!many) idx.forEach(function (i) {
      var m = L.marker(E.track[i], { draggable: true, icon: L.divIcon({ className: '', html: '<div class="vtx' + (E.sel === i ? ' sel' : '') + '"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(gEdit);
      m.on('dragstart', function () { E.undo.push(E.track.slice()); });
      m.on('drag', function () { var ll = m.getLatLng(); E.track[i] = [+ll.lat.toFixed(7), +ll.lng.toFixed(7)]; });
      m.on('dragend', function () { E.sel = -1; editRender(); });
      m.on('click', function (ev) { L.DomEvent.stop(ev); E.sel = E.sel === i ? -1 : i; editRender(); });
    });
    var len = 0; for (var k = 1; k < E.track.length; k++) len += RB.hav(E.track[k - 1], E.track[k]);
    var btns = [{ label: t('draw.undo'), fn: function () { if (E.undo.length) { E.track = E.undo.pop(); E.sel = -1; editRender(); } } }];
    if (E.sel >= 0) btns.push({ label: t('tool.delVtx'), cls: 'danger-btn', fn: function () {
      if (E.track.length <= 2) return; E.undo.push(E.track.slice()); E.track.splice(E.sel, 1); E.sel = -1; editRender();
    } });
    btns.push({ label: t('common.cancel'), fn: editEnd });
    btns.push({ label: t('draw.done'), cls: 'primary', fn: function () {
      var st = E.st, tr = E.track.slice(), changed = E.undo.length > 0;
      editEnd(); if (changed) { setTrack(st, tr, true); toast(t('tool.editDone'), 3500); }
    } });
    toolBar(t('tool.edit') + '  ' + (len / 1000).toFixed(3) + ' km', many ? t('tool.zoomIn') : t('tool.editHint'), btns);
  }
  function editTap(ll) {
    var E = S.edit, st = E.st, tr = E.track, r = RB.project(tr, RB.buildCum(tr), ll.lat, ll.lng);
    var mpp = 156543.03392 * Math.cos(ll.lat * Math.PI / 180) / Math.pow(2, map.getZoom());
    if (!r || r.off > 22 * mpp) { E.sel = -1; return editRender(); }
    E.undo.push(tr.slice()); tr.splice(r.i + 1, 0, [+r.lat.toFixed(7), +r.lon.toFixed(7)]); E.sel = r.i + 1; editRender();
  }

  // satellite picture alignment: some areas are drawn 10–20 m off; move the picture (never the route) to match
  function offsetAt(lat, lon) {
    var best = null;
    (P.imgOff || []).forEach(function (o) { var d = RB.hav([lat, lon], [o.lat, o.lon]); if (d < 15000 && (!best || d < best.d)) best = { d: d, o: o }; });
    return best ? best.o : null;
  }
  function applyImgOff() {
    var el = sat.getContainer && sat.getContainer(); if (!el) return;
    var c = map.getCenter(), o = S.sat ? offsetAt(c.lat, c.lng) : null;
    if (!o || (!o.e && !o.n)) { el.style.transform = ''; return; }
    var ppm = Math.pow(2, map.getZoom()) / (156543.03392 * Math.cos(c.lat * Math.PI / 180));
    el.style.transform = 'translate(' + (o.e * ppm).toFixed(1) + 'px,' + (-o.n * ppm).toFixed(1) + 'px)';
  }
  function imgOffStart() {
    if (!S.sat) setLayer(true);
    var c = map.getCenter(), o = offsetAt(c.lat, c.lng);
    if (!o) { o = { lat: +c.lat.toFixed(5), lon: +c.lng.toFixed(5), e: 0, n: 0 }; P.imgOff = (P.imgOff || []).concat([o]); }
    S.imgOff = { o: o, step: 1, before: { e: o.e, n: o.n } };
    toolMode(true); imgOffRender();
  }
  function imgOffRender() {
    var I = S.imgOff; if (!I) return;
    var o = I.o, mv = function (de, dn) { return function () { o.e = Math.round((o.e + de * I.step) * 10) / 10; o.n = Math.round((o.n + dn * I.step) * 10) / 10; applyImgOff(); imgOffRender(); }; };
    var end = function (keep) {
      return function () {
        if (!keep) { o.e = I.before.e; o.n = I.before.n; }
        if (!o.e && !o.n) P.imgOff = (P.imgOff || []).filter(function (x) { return x !== o; });
        S.imgOff = null; toolBar(null); toolMode(false); applyImgOff(); save();
      };
    };
    toolBar(t('off.title'), t('off.now', { e: (o.e >= 0 ? t('off.east') : t('off.west')) + ' ' + Math.abs(o.e), n: (o.n >= 0 ? t('off.north') : t('off.south')) + ' ' + Math.abs(o.n) }), [
      { label: '↑', fn: mv(0, 1) }, { label: '↓', fn: mv(0, -1) }, { label: '←', fn: mv(-1, 0) }, { label: '→', fn: mv(1, 0) },
      { label: '1 m', pressed: I.step === 1, fn: function () { I.step = 1; imgOffRender(); } }, { label: '5 m', pressed: I.step === 5, fn: function () { I.step = 5; imgOffRender(); } },
      { label: t('off.reset'), fn: function () { o.e = 0; o.n = 0; applyImgOff(); imgOffRender(); } },
      { label: t('common.cancel'), fn: end(false) }, { label: t('draw.done'), cls: 'primary', fn: end(true) }
    ]);
  }
  $('fImgOff').onclick = imgOffStart;
  sat.on('load tileload', function () { if (S.sat) applyImgOff(); });

  // ---------- Files ----------
  function download(name, text, mime) { return saveBlob(name, new Blob([text], { type: mime })); }
  // Every exported file goes through here. On a phone a file made after a wait (map pictures, Excel) is often
  // dropped silently, because the browser no longer counts it as the user's tap. So on a phone the file is
  // offered in a dialog: one tap opens the phone's share sheet (LINE, Drive, Files = save), the other saves it
  // to Downloads. A computer saves straight away.
  function saveDirect(name, blob) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function shareFile(name, blob) {
    if (!navigator.canShare || !window.File) return null;
    var types = [blob.type, /\.(gpx|kml|json|csv|txt)$/i.test(name) ? 'text/plain' : null, 'application/octet-stream'];
    for (var i = 0; i < types.length; i++) {
      if (!types[i]) continue;
      try { var f = new File([blob], name, { type: types[i] }); if (navigator.canShare({ files: [f] })) return f; } catch (e) {}
    }
    return null;
  }
  function saveBlob(name, blob) {
    var phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (!phone) { saveDirect(name, blob); return Promise.resolve(true); }
    var f = shareFile(name, blob), mb = blob.size / 1048576;
    var size = mb >= 1 ? mb.toFixed(1) + ' MB' : Math.max(1, Math.round(blob.size / 1024)) + ' KB';
    var ch = [{ v: 'dl', label: t('save.download'), note: t('save.downloadNote') }];
    if (f) ch.unshift({ v: 'share', label: t('save.share'), note: t('save.shareNote'), primary: true });
    else ch[0].primary = true;
    return ask({ title: t('save.title'), body: name + '  (' + size + ')', choices: ch }).then(function (r) {
      if (r === 'share') return navigator.share({ files: [f], title: name }).then(function () { return true; }).catch(function (e) {
        if (e && e.name === 'AbortError') return false; // closed the share sheet
        saveDirect(name, blob); return true;
      });
      if (r === 'dl') { saveDirect(name, blob); toast(t('save.inDownloads'), 4000); return true; }
      return false;
    });
  }
  function safeName(s) { return String(s).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'roadbook'; }
  function guessType(name) {
    var n = (name || '').toUpperCase().trim();
    var own = /#\d+\s+(.+)$/.exec(n); if (own) n = own[1]; // our own export: "SS6 บ้านหนองม่วง #8 TULIP" → the part after #8
    if (/^TULIP\b/.test(n)) return 'TULIP';
    if (/\bSTOP\b/.test(n) && !/FINISH|\bFIN\b/.test(n)) return 'STOP'; // the STOP after the flying finish
    if (/FINISH|\bFIN\b|STOP/.test(n)) return 'FINISH';
    if (/START|^SS\s*\d+$/.test(n)) return 'START'; // "SS3" alone is a start; "SS3 bridge" is just a note
    if (/\bTC/.test(n)) return 'TC'; if (/\bPC/.test(n)) return 'PC'; if (/\bCP/.test(n)) return 'CP';
    if (/DANGER|!/.test(n)) return 'DANGER';
    return 'INFO';
  }
  // ---- route files: GPX (Geo Tracker and others), KML / KMZ (Google My Maps, Google Earth) ----
  // Each track becomes a stage. Marked points in the file and START / FINISH boxes are offered afterwards, never forced.
  function importParsed(g, fname, out) {
    var base = fname.replace(/\.(gpx|kml|kmz)$/i, '');
    g.tracks.forEach(function (tk, i) {
      var tr = RB.cleanTrack(tk.pts, 2);
      if (tr.length < 2) return;
      var st = addStage(tk.name || (base + (g.tracks.length > 1 ? ' ' + (i + 1) : '')), tr), cum = cumOf(st);
      // "Free run SS1 to SS2", "HQ to SS1", "Liaison ..." are road sections, not special stages
      if (tk.name && /free\s*run|liaison|\bto\b|\s(?:ไป)\s/i.test(tk.name) && !/^SS\s*\d+(?:\s+SS\s*\d+)*\s+(?!to\b)/i.test(tk.name)) st.kind = 'liaison';
      out.stages.push(st);
      g.waypoints.forEach(function (w) {
        if (!isFinite(w.lat) || !isFinite(w.lon)) return;
        var r = RB.project(tr, cum, w.lat, w.lon);
        if (r && r.off <= 40) out.wpts.push({ st: st, w: w, r: r });
      });
    });
  }
  // a STOP box carries the STOP sign in Information and a small one on the arrow where the cars stop (WRC style);
  // both are ordinary pieces, so they can be moved or removed
  var STOP_STK = { id: 'stop', x: 9, y: -9, s: 12 };
  function addStopSigns(p) {
    if ((p.sym || []).indexOf('stop') < 0) p.sym = (p.sym || []).concat(['stop']);
    if (!(p.stk || []).some(function (k) { return k.id === 'stop'; })) p.stk = (p.stk || []).concat([Object.assign({}, STOP_STK)]);
  }
  function wptPoint(x) {
    var st = x.st, w = x.w, r = x.r, tr = st.track, cum = cumOf(st);
    var ty = guessType(w.name), an = RB.angleAt(tr, cum, r.d, 30);
    an = ty === 'START' ? null : Math.abs(an) < 12 ? 0 : Math.round(an / 5) * 5;
    var m = /\b(TC|PC|CP)\s*\d+[A-Z]?/i.exec(w.name || '');
    var o = { id: uid(), d: r.d, lat: r.lat, lon: r.lon, type: ty, danger: 1, angle: an, branches: [], th: '', en: '', note: w.name || '',
      code: m ? m[0].replace(/\s+/g, '').toUpperCase() : (ty === 'START' || ty === 'FINISH' || ty === 'STOP' ? ty : ''), time: '' };
    if (ty === 'STOP') addStopSigns(o);
    return o;
  }
  // KMZ is a zip with the KML inside; read it with the browser's own inflate (no library)
  function kmzText(buf) {
    var v = new DataView(buf), n = buf.byteLength, eocd = -1;
    for (var i = n - 22; i >= Math.max(0, n - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) return Promise.reject(new Error('zip'));
    var cnt = v.getUint16(eocd + 10, true), off = v.getUint32(eocd + 16, true), dec = new TextDecoder();
    for (var k = 0; k < cnt; k++) {
      var meth = v.getUint16(off + 10, true), csz = v.getUint32(off + 20, true), nl = v.getUint16(off + 28, true), xl = v.getUint16(off + 30, true), cl = v.getUint16(off + 32, true), lho = v.getUint32(off + 42, true);
      var name = dec.decode(new Uint8Array(buf, off + 46, nl));
      if (/\.kml$/i.test(name)) {
        var start = lho + 30 + v.getUint16(lho + 26, true) + v.getUint16(lho + 28, true), data = new Uint8Array(buf, start, csz);
        if (meth === 0) return Promise.resolve(dec.decode(data));
        if (meth !== 8 || !window.DecompressionStream) return Promise.reject(new Error('inflate'));
        return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      }
      off += 46 + nl + xl + cl;
    }
    return Promise.reject(new Error('nokml'));
  }
  function readRouteFile(f) {
    var kmz = /\.kmz$/i.test(f.name);
    return (kmz ? f.arrayBuffer().then(kmzText) : f.text()).then(function (text) {
      var isKml = kmz || /\.kml$/i.test(f.name) || /<kml[\s>]/i.test(text.slice(0, 2000));
      return isKml ? RB.parseKML(text) : RB.parseGPX(text);
    });
  }
  function importGpxFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var out = { stages: [], wpts: [] };
    Promise.all(list.map(function (f) {
      return readRouteFile(f).then(function (g) { importParsed(g, f.name, out); })
        .catch(function () { toast(t(/\.kmz$/i.test(f.name) ? 'err.kmz' : 'err.readFile', { f: f.name }), 5000); });
    })).then(function () {
      if (!out.stages.length) return toast(t('err.noTrack'), 4000);
      save(); selectStage(out.stages[0].id, true);
      var made = 0, wp = 0;
      // 1) points marked in the file (Geo Tracker markers, My Maps pins) near the route
      var step1 = !out.wpts.length ? Promise.resolve() : ask({ title: t('imp.wptTitle', { n: out.wpts.length }), body: t('imp.wptBody'), ok: t('imp.wptOk') }).then(function (ok) {
        if (!ok) return;
        out.wpts.forEach(function (x) { x.st.points.push(wptPoint(x)); wp++; });
      });
      step1.then(function () {
        // 2) START / FINISH boxes at the ends of each new route, unless the file already gave them
        var need = out.stages.filter(function (st) {
          var ps = st.points, L0 = lenOf(st);
          return !ps.some(function (p) { return p.type === 'START' && p.d < 30; }) || !ps.some(function (p) { return (p.type === 'FINISH' && p.d > L0 - 30) || p.type === 'STOP'; });
        });
        if (!need.length) return;
        return ask({ title: t('imp.sfTitle'), body: t('imp.sfBody', { n: need.length }), ok: t('imp.sfOk') }).then(function (ok) {
          if (!ok) return;
          need.forEach(function (st) {
            var L0 = lenOf(st);
            if (!st.points.some(function (p) { return p.type === 'START' && p.d < 30; })) { var a = newPointAt(st, 0, null, 'START'); a.th = ''; a.en = ''; st.points.push(a); made++; }
            // a route that ends at a STOP gets no FINISH at its end: the FINISH is before the STOP (the check before export asks for it)
            if (!st.points.some(function (p) { return (p.type === 'FINISH' && p.d > L0 - 30) || p.type === 'STOP'; })) { var b = newPointAt(st, L0, 0, 'FINISH'); b.th = ''; b.en = ''; st.points.push(b); made++; }
          });
        });
      }).then(function () {
        save(); renderAll();
        toast(t('toast.imported', { n: out.stages.length }) + (wp ? t('toast.importedWpt', { n: wp }) : '') + (made ? t('imp.sfMade', { n: made }) : ''), 4000);
      });
    });
  }
  $('inGpx').onchange = function () { importGpxFiles(this.files); this.value = ''; };
  $('inJson').onchange = function () {
    var f = this.files[0]; this.value = ''; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        openProjectText(fr.result, f.name);
      } catch (e) { toast(t('err.notProject')); }
    };
    fr.readAsText(f);
  };
  // backup text (with or without photos), then saved as a download or handed to the share sheet (Google Drive etc.)
  function buildBackup(withPh) {
    var d = new Date(), day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    if (withPh !== true) return Promise.resolve({ name: safeName(P.name) + '_' + day + '.json', text: JSON.stringify(P), n: 0 });
    var ids = livePhotoIds(true);
    if (!ids.length) { toast(t('ph.noneToPack')); return buildBackup(false); }
    toast(t('ph.packing', { n: ids.length }), 60000);
    return Promise.all(ids.map(function (id) { return RBP.b64(id).then(function (x) { return x ? [id, { b64: x.b64, w: x.w, h: x.h }] : null; }).catch(function () { return null; }); }))
      .then(function (list) {
        var o = Object.assign({}, P, { photoData: {} }), n = 0;
        list.forEach(function (e) { if (e) { o.photoData[e[0]] = e[1]; n++; } });
        return { name: safeName(P.name) + '_' + day + '_photos.json', text: JSON.stringify(o), n: n };
      });
  }
  function backupDone() { META.dirtySince = null; META.backupAt = Date.now(); saveMeta(); }
  function backupJson(withPh) {
    return buildBackup(withPh).then(function (b) {
      download(b.name, b.text, 'application/json'); backupDone();
      if (b.n) toast(t('ph.packed', { n: b.n }), 4000);
    }).catch(function () { toast(t('ph.fail'), 5000); });
  }
  $('bSaveJson').onclick = function () { backupJson(false); };
  $('bSaveJsonPh').onclick = function () { backupJson(true); };
  function openProjectText(text, fname) {
    var o = JSON.parse(text); if (!o || !Array.isArray(o.stages)) throw 0;
    var pd = o.photoData || null; delete o.photoData;
    var apply = function () {
      if (!pd) return apply2();
      var ids = Object.keys(pd); phBusy++;
      toast(t('ph.unpacking', { n: ids.length }), 60000);
      Promise.all(ids.map(function (id) { return RBP.fromB64(id, pd[id].b64, { w: pd[id].w, h: pd[id].h, t: Date.now() }).catch(function () {}); }))
        .then(function () { phBusy--; apply2(); });
    };
    var apply2 = function () { fixWords(o); var nStop = fixStops(o); if (nStop) setTimeout(function () { toast(t('toast.stopFixed', { n: nStop }), 6000); }, 2500); P = o; S.stageId = P.stages[0] ? P.stages[0].id : null; save(); META.dirtySince = null; saveMeta(); renderAll(); fitStage(); toast(t('toast.opened', { name: P.name || fname })); };
    if (!P.stages.length) return apply();
    ask({ title: t('confirm.replaceTitle'), body: t('confirm.replace', { name: o.name || fname, cur: P.name, n: P.stages.length }), ok: t('confirm.replaceOk'), danger: true }).then(function (ok) { if (ok) apply(); });
  }
  $('bCsv').onclick = function () {
    if (!P.stages.length) return toast(t('err.noStage'));
    var body = exportList().map(function (st, i) { var c = RB.stageCSV(st); return i ? c.split('\r\n').slice(1).join('\r\n') : c; }).join('\r\n');
    download(fileBase() + '_roadbook.csv', '﻿' + body, 'text/csv;charset=utf-8');
  };
  // ---------- Event info & logos (per project; logos also kept in a library on this device) ----------
  var LOGO_KEY = 'rb.logos.v1', MAX_LOGOS = 5;
  function ev() { P.event = P.event || { title: '', date: '', place: '', logos: [] }; P.event.logos = P.event.logos || []; return P.event; }
  function logoLib() { try { return JSON.parse(store.getItem(LOGO_KEY) || '[]'); } catch (e) { return []; } }
  function saveLogoLib(a) { try { store.setItem(LOGO_KEY, JSON.stringify(a.slice(0, 20))); return true; } catch (e) { toast(t('err.storageFull'), 5000); return false; } }
  function shrinkImage(file) { // keep logos small: longest side 400 px, PNG keeps transparency
    return new Promise(function (ok, bad) {
      var fr = new FileReader();
      fr.onload = function () {
        var im = new Image();
        im.onload = function () {
          var k = Math.min(1, 400 / Math.max(im.width || 400, im.height || 400)), w = Math.max(1, Math.round((im.width || 400) * k)), h = Math.max(1, Math.round((im.height || 400) * k));
          var c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h);
          ok(c.toDataURL('image/png'));
        };
        im.onerror = bad; im.src = fr.result;
      };
      fr.onerror = bad; fr.readAsDataURL(file);
    });
  }
  function renderEvent() {
    var e = ev();
    $('evTitle').value = e.title || ''; $('evDate').value = e.date || ''; $('evPlace').value = e.place || '';
    $('evLogos').innerHTML = e.logos.length ? e.logos.map(function (src, i) {
      return '<div class="logo"><img src="' + src + '" alt=""><div class="lbtns">' +
        '<button type="button" data-lmove="' + i + '" data-dir="-1" aria-label="←"' + (i ? '' : ' disabled') + '>←</button>' +
        '<button type="button" data-lmove="' + i + '" data-dir="1" aria-label="→"' + (i < e.logos.length - 1 ? '' : ' disabled') + '>→</button>' +
        '<button type="button" data-ldel="' + i + '" aria-label="' + t('common.delete') + '">✕</button></div></div>';
    }).join('') : '<span class="empty-note">' + t('ev.noLogos') + '</span>';
    var lib = logoLib();
    $('logoLib').innerHTML = lib.length ? lib.map(function (src, i) {
      return '<div class="logo" data-lpick="' + i + '"><img src="' + src + '" alt=""><div class="lbtns"><button type="button" data-lrm="' + i + '">' + t('ev.libRemove') + '</button></div></div>';
    }).join('') : '<span class="empty-note">' + t('ev.libEmpty') + '</span>';
  }
  ['evTitle', 'evDate', 'evPlace'].forEach(function (id) {
    $(id).onchange = function () { ev()[{ evTitle: 'title', evDate: 'date', evPlace: 'place' }[id]] = this.value.trim(); save(); };
  });
  $('inLogo').onchange = function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = '';
    var e = ev(), room = MAX_LOGOS - e.logos.length;
    if (room <= 0) return toast(t('ev.max', { n: MAX_LOGOS }));
    Promise.all(files.slice(0, room).map(shrinkImage)).then(function (list) {
      var lib = logoLib();
      list.forEach(function (d) { e.logos.push(d); if (lib.indexOf(d) < 0) lib.unshift(d); });
      saveLogoLib(lib); save(); renderEvent();
    }).catch(function () { toast(t('ev.badImage')); });
  };
  $('evLogos').onclick = function (x) {
    var e = ev(), b = x.target.closest('button'); if (!b) return;
    if (b.dataset.ldel != null) { e.logos.splice(+b.dataset.ldel, 1); }
    else if (b.dataset.lmove != null) { var i = +b.dataset.lmove, j = i + (+b.dataset.dir), tmp = e.logos[i]; e.logos[i] = e.logos[j]; e.logos[j] = tmp; }
    save(); renderEvent();
  };
  $('bLogoLib').onclick = function () { var open = $('logoLib').hidden; $('logoLib').hidden = !open; this.setAttribute('aria-expanded', open); renderEvent(); };
  $('logoLib').onclick = function (x) {
    var lib = logoLib(), rm = x.target.closest('[data-lrm]');
    if (rm) { x.stopPropagation(); lib.splice(+rm.dataset.lrm, 1); saveLogoLib(lib); return renderEvent(); }
    var pk = x.target.closest('[data-lpick]'); if (!pk) return;
    var e = ev(), d = lib[+pk.dataset.lpick];
    if (e.logos.indexOf(d) >= 0) return toast(t('ev.already'));
    if (e.logos.length >= MAX_LOGOS) return toast(t('ev.max', { n: MAX_LOGOS }));
    e.logos.push(d); save(); renderEvent();
  };

  // ---------- Stage overview picture ----------
  function overviewLabels(st) {
    var f = fac(st);
    return pts(st).filter(RB.isControl).map(function (p) {
      return { lat: p.lat, lon: p.lon, title: p.code || p.type, sub: fmtKm(p.d * f / 1000, CFG.navDec) + ' km', kind: p.type };
    }).concat(kindOf(st) === 'ss' && st.name && st.track.length ? [{ lat: st.track[0][0], lon: st.track[0][1], title: st.name, kind: 'NAME', fill: stageColor(st), ink: '#fff' }] : []);
  }
  function renderOverview(st, w, h) {
    var i = P.stages.indexOf(st), extra = [P.stages[i - 1], P.stages[i + 1]].filter(function (x) { return x && kindOf(x) === 'liaison'; })
      .map(function (x) { return { track: x.track, color: stageColor(x) }; });
    var mid = st.track[Math.floor(st.track.length / 2)], sh = S.sat && mid ? offsetAt(mid[0], mid[1]) : null;
    var bn = -90, bs = 90, be = -180, bw = 180;
    st.track.forEach(function (p) { bn = Math.max(bn, p[0]); bs = Math.min(bs, p[0]); be = Math.max(be, p[1]); bw = Math.min(bw, p[1]); });
    var my = (bn - bs) * 0.2 + 0.002, mx = (be - bw) * 0.2 + 0.002;
    var pieces = legPieces(st);
    var ssPiece = pieces.filter(function (pc) { return pc.ss; })[0]; // the picture frames the special stage itself
    // ...unless that piece is only a small part of the leg (e.g. a "Finish to Service" leg left as SS whose only
    // "SS" part is FINISH → STOP): then frame the whole leg, or the picture zooms into a few metres
    var trLen = function (tr) { var s = 0; for (var k = 1; k < tr.length; k++) s += RB.hav(tr[k - 1], tr[k]); return s; };
    if (ssPiece && pieces.length > 1 && trLen(ssPiece.track) < 0.25 * trLen(st.track)) ssPiece = null;
    var opts = { track: pieces.length > 1 && ssPiece ? ssPiece.track : st.track, lines: pieces.length > 1 ? pieces.map(function (pc) { return { track: pc.track, color: pc.color, width: pc.ss ? 9 : 7 }; }) : null, labels: overviewLabels(st).concat(placeLabels({ n: bn + my, s: bs - my, e: be + mx, w: bw - mx })), color: stageColor(st), layer: S.sat ? 'sat' : 'osm', w: w, h: h, extra: extra, shift: sh ? { e: sh.e, n: sh.n } : null };
    var fontReady = document.fonts && document.fonts.load ? document.fonts.load('bold 26px "Barlow Condensed"').catch(function () {}) : Promise.resolve();
    return fontReady.then(function () { return RBO.render(opts); }).then(function (cv) {
      try { cv.toDataURL('image/png'); return cv; } // a tile without CORS would block reading the picture
      catch (e) { opts.noTiles = true; return RBO.render(opts).then(function (c2) { c2.missingTiles = -1; return c2; }); }
    });
  }
  function canvasB64(cv) { return cv.toDataURL('image/png').split(',')[1]; }
  function imgSize(src) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok({ w: im.width, h: im.height }); }; im.onerror = function () { ok({ w: 100, h: 100 }); }; im.src = src; }); }
  // One overview page: logos + event + stage title on top, the map fills the rest.
  // Shaped like the printable area of an A5 / A4 portrait page (1 : 1.38), so it prints full-page (PNG and Excel alike).
  var OV_PAGE_W = 1200, OV_PAGE_H = Math.round(1200 * 1.38);
  function overviewPage(st) {
    var e = ev(), W = OV_PAGE_W, H = OV_PAGE_H, font = '"Barlow Condensed", Tahoma, sans-serif';
    var title = 'Overview ' + st.name + '   ' + fmtKm(lenOf(st) * fac(st) / 1000, CFG.navDec) + ' km';
    // the title shrinks to fit, then wraps to a second line (keeps "km" on the page)
    var mg = document.createElement('canvas').getContext('2d'), fs = 40, lines = [title];
    var fontReady = document.fonts && document.fonts.load ? document.fonts.load('bold 40px "Barlow Condensed"').catch(function () {}) : Promise.resolve();
    return fontReady.then(function () {
      var maxW = W - 48, fit = function (sz) { mg.font = 'bold ' + sz + 'px ' + font; return mg.measureText(title).width <= maxW; };
      while (fs > 30 && !fit(fs)) fs -= 2;
      if (!fit(fs)) {
        fs = 36; mg.font = 'bold ' + fs + 'px ' + font;
        var words = title.split(' '), cur = '', out = [];
        words.forEach(function (w) { var tr = cur ? cur + ' ' + w : w; if (cur && mg.measureText(tr).width > maxW) { out.push(cur); cur = w; } else cur = tr; });
        if (cur) out.push(cur); lines = out.slice(0, 2);
      }
      var head = 104 + lines.length * (fs + 8) + 14;
      return Promise.all([renderOverview(st, W, H - head), Promise.all(e.logos.map(function (src) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; }); }))])
        .then(function (r) {
          var map = r[0], logos = r[1];
          var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var g = cv.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
          var ls = logos.filter(Boolean), x = 20;
          ls.forEach(function (im) { var hh = 80, ww = im.width * hh / im.height; g.drawImage(im, x, 14, ww, hh); x += ww + 16; });
          var tx = ls.length ? x + 10 : 24;
          g.fillStyle = '#000'; g.textBaseline = 'top'; g.textAlign = 'left';
          g.font = '600 26px ' + font; g.fillText([e.title, e.date].filter(Boolean).join('   '), tx, 22);
          if (e.place) g.fillText(e.place, tx, 56);
          g.font = 'bold ' + fs + 'px ' + font;
          lines.forEach(function (ln, i) { g.fillText(ln, 24, 104 + i * (fs + 8)); });
          g.drawImage(map, 0, head);
          cv.missingTiles = map.missingTiles; cv.sat = !!S.sat;
          return cv;
        });
    });
  }
  function exportOverviewPng() {
    var st = stage(); if (!st) return toast(t('err.noStage'));
    var bk = curBook(); if (bk) st = viewStage(st, bookMap(bk)); // names and codes as in this book
    toast(t('ov.building'), 8000);
    overviewPage(st).then(function (cv) {
      var d = new Date(), day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      cv.toBlob(function (blob) {
        if (cv.missingTiles) toast(t('ov.partial'), 6000);
        saveBlob(safeName(st.name) + '_overview_' + day + '.png', blob);
      }, 'image/png');
    }).catch(function () { toast(t('ov.fail'), 5000); });
  }

  // ---------- Whole-event overview: one big picture of every leg, to pan and zoom on a phone ----------
  // Long side ~6000 px (iPhone/iPad Safari stop at ~16 million pixels, so ~4000 there). Saved as JPEG to keep the
  // file small enough to send; in LINE it must go as a file, a photo gets shrunk.
  // 13 colours that stay apart from each other on satellite and on a road map (style 'color' / 'both')
  var LEG_COLORS = ['#E6194B', '#3CB44B', '#FFB000', '#4363D8', '#F58231', '#911EB4', '#00B5C8', '#F032E6', '#7FBF00', '#C2185B', '#008080', '#9A6324', '#1A1A80'];
  function gpxPlaces() { return (P.places || []).map(function (pl) { return { lat: pl.lat, lon: pl.lon, name: placeTitle(pl), desc: pl.note || '', color: placeIcon(pl.icon)[2] }; }); }
  // lines (WRC colours or one colour per leg), running-number badges and control / SS-name / place labels for every leg
  function evoParts(legs, style, colorOf) {
      var lines = [];
      legs.forEach(function (st, i) {
        var pcs = style === 'num' ? legPieces(st) : [{ track: st.track, color: colorOf(st, i), ss: kindOf(st) === 'ss' }];
        pcs.forEach(function (pc) { lines.push({ track: pc.track, color: pc.color, width: pc.ss ? 9 : 6 }); });
      });
      // the running number on each leg, in the middle and every ~5 km; a leg driven twice (same road) shows both numbers
      var badges = [], same = function (a, b) {
        var la = lenOf(a), lb = lenOf(b);
        return Math.abs(la - lb) < Math.max(80, la * 0.03) && RB.hav(a.track[0], b.track[0]) < 60 && RB.hav(a.track[a.track.length - 1], b.track[b.track.length - 1]) < 60;
      };
      if (style !== 'color') legs.forEach(function (st, i) {
        var twins = legs.map(function (o2, j) { return j; }).filter(function (j) { return j === i || same(legs[j], st); });
        if (twins[0] !== i) return; // drawn with the first of the pair
        var text = twins.map(function (j) { return pad2(j + 1); }).join('/'), L = lenOf(st), cum = cumOf(st), n = Math.max(1, Math.round(L / 5000));
        for (var q = 0; q < n; q++) {
          var target = L * (q + 0.5) / n, k = 0; while (k < cum.length - 1 && cum[k] < target) k++;
          badges.push({ lat: st.track[k][0], lon: st.track[k][1], text: text, color: colorOf(st, i), ink: '#fff' });
        }
      });
      var labels = [];
      legs.forEach(function (st) {
        // short labels on the whole-event map (full names are in the list above it): "SS3, SS7", and a START / FINISH
        // that does not say which SS gets the stage in front of it ("SS5, SS9 FINISH")
        var ssn = kindOf(st) === 'ss' ? shortSS(st.name) : '';
        var named = false; // the START label already says which SS: no second red tag at the same spot
        pts(st).filter(function (p) { return RB.isControl(p) && p.type !== 'STOP'; }).forEach(function (p) { // STOP sits next to the FINISH: left off the whole-event map
          var tt = p.code || p.type;
          if (ssn && /^(START|FINISH|STOP)\b/i.test(tt) && !/SS\s*\d/i.test(tt)) tt = ssn + ' ' + tt;
          if (ssn && p.type === 'START') named = true;
          labels.push({ lat: p.lat, lon: p.lon, title: tt, kind: p.type });
        });
        if (ssn && !named) labels.push({ lat: st.track[0][0], lon: st.track[0][1], title: ssn, kind: 'NAME', fill: stageColor(st), ink: '#fff' });
      });
      // only the places that matter on the whole-event map (HQ, service, parc fermé, fuel, medical …), not landmarks
      labels = labels.concat(placeLabels(null).filter(function (l, i) { return (P.places[i] || {}).icon !== 'other'; }));
    return { lines: lines, badges: badges, labels: labels };
  }
  function shortSS(name) {
    var m = String(name || '').match(/SS\s*\d+/gi);
    return m ? m.map(function (x) { return x.replace(/\s+/g, '').toUpperCase(); }).join(', ') : String(name || '');
  }
  // special-stage km only (START .. FINISH), not the Free run merged onto an SS leg
  function ssKmOf(st) {
    var r = ssRange(st); if (!r) return 0;
    return (r.b > r.a ? r.b - r.a : r.L) * fac(st);
  }
  // The whole-event overview as one book page (first page of the Excel book): shaped like the printable
  // area of an A5 / A4 page, title + every leg with its length on top, the map fills the rest.
  function eventPage(legs) {
    var layer = S.sat ? 'sat' : 'osm', style = CFG.evoStyle || 'num';
    var colorOf = function (st, i) { return style === 'num' ? stageColor(st) : LEG_COLORS[i % LEG_COLORS.length]; };
    var W = 1600, H = Math.round(W * 1.38), K = 1.15, font = '"Barlow Condensed", Tahoma, sans-serif';
    var fs = 30, lh = Math.round(fs * 1.3), ev0 = ev(), bk = curBook();
    var mg = document.createElement('canvas').getContext('2d');
    var fontReady = document.fonts && document.fonts.load ? document.fonts.load('bold 26px "Barlow Condensed"').catch(function () {}) : Promise.resolve();
    return fontReady.then(function () {
      mg.font = '600 ' + fs + 'px ' + font;
      var entry = function (st, i) { return pad2(i + 1) + '  ' + st.name + '  ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km'; };
      var widest = Math.max.apply(null, legs.map(function (st, i) { return mg.measureText(entry(st, i)).width; }));
      var colW = Math.round(widest + fs * 2.4), cols = Math.max(1, Math.min(2, Math.floor((W - 2 * fs) / colW)));
      colW = Math.floor((W - 2 * fs) / cols);
      var rows = Math.ceil(legs.length / cols), top = 104, head = top + 46 + rows * lh + 16;
      var parts = evoParts(legs, style, colorOf);
      var logos = Promise.all(ev0.logos.map(function (src) { return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; }); }));
      var mid = parts.lines[0].track[Math.floor(parts.lines[0].track.length / 2)], sh = layer === 'sat' && mid ? offsetAt(mid[0], mid[1]) : null;
      var opts = { lines: parts.lines, labels: parts.labels, badges: parts.badges, layer: layer, w: W, h: H - head, pad: 90, k: K, shift: sh ? { e: sh.e, n: sh.n } : null };
      var render = RBO.render(opts).then(function (map) {
        try { map.getContext('2d').getImageData(0, 0, 1, 1); return map; } catch (x) { opts.noTiles = true; return RBO.render(opts); }
      });
      return Promise.all([render, logos]).then(function (r) {
        var map = r[0], ls = r[1].filter(Boolean);
        var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var g = cv.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        var x = 24; ls.forEach(function (im) { var hh = 80, ww = im.width * hh / im.height; g.drawImage(im, x, 14, ww, hh); x += ww + 16; });
        var tx = ls.length ? x + 10 : 24;
        g.fillStyle = '#000'; g.textBaseline = 'top'; g.textAlign = 'left';
        g.font = 'bold 40px ' + font; g.fillText((ev0.title || P.name || 'Rally') + (bk && (ev0.title || '').indexOf(bk.name) < 0 ? '   ' + bk.name : ''), tx, 14);
        g.font = '600 26px ' + font; g.fillText([ev0.date, ev0.place].filter(Boolean).join('   '), tx, 62);
        var total = legs.reduce(function (sum, st) { return sum + lenOf(st) * fac(st); }, 0), ssKm = legs.reduce(function (sum, st) { return sum + ssKmOf(st); }, 0);
        g.font = 'bold 38px ' + font; g.fillText('Overview   ' + t('evo.total', { km: (total / 1000).toFixed(1), ss: (ssKm / 1000).toFixed(1) }), 24, top);
        legs.forEach(function (st, i) {
          var c = Math.floor(i / rows), rr = i % rows, x0 = fs + c * colW, y = top + 46 + rr * lh; // down the first column, then the second
          g.fillStyle = colorOf(st, i); g.fillRect(x0, y + lh * 0.3, fs * 1.1, Math.max(4, fs * (style === 'num' ? 0.28 : 0.45)));
          g.fillStyle = '#000'; g.font = '600 ' + fs + 'px ' + font;
          var txt = pad2(i + 1) + '  ' + st.name, km = '  ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km', maxW = colW - fs * 1.8;
          while (g.measureText(txt + km).width > maxW && txt.length > 6) txt = txt.slice(0, -2) + '…';
          g.fillText(txt + km, x0 + fs * 1.5, y);
        });
        g.drawImage(map, 0, head);
        cv.missingTiles = map.missingTiles; cv.sat = layer === 'sat';
        return cv;
      });
    });
  }
  function exportEventOverview(layerIn, styleIn) {
    var legs = (curBook() ? bookStages(curBook()) : driveOrder(P.stages)).filter(function (st) { return st.track.length > 1; });
    if (!legs.length) return toast(t('err.noStage'));
    var pick = layerIn ? Promise.resolve(layerIn) : ask({ title: t('evo.title'), body: t('evo.body'), choices: [
      { v: 'sat', label: t('evo.sat'), note: t('evo.satNote'), primary: true }, { v: 'osm', label: t('evo.osm'), note: t('evo.osmNote') }] });
    return pick.then(function (layer) {
      if (!layer) return;
      var style = styleIn || CFG.evoStyle || 'num';
      var colorOf = function (st, i) { return style === 'num' ? stageColor(st) : LEG_COLORS[i % LEG_COLORS.length]; };
      var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      var LONG = ios ? 4000 : 6000, PAD = 140, all = [].concat.apply([], legs.map(function (st) { return st.track; }))
        .concat((P.places || []).map(function (pl) { return [pl.lat, pl.lon]; })); // places widen the frame
      var n = -90, so = 90, e = -180, w = 180;
      all.forEach(function (p) { n = Math.max(n, p[0]); so = Math.min(so, p[0]); e = Math.max(e, p[1]); w = Math.min(w, p[1]); });
      // the sharpest map zoom whose tiles, drawn at 50–100 % size, make the long side about LONG
      var maxZ = layer === 'sat' ? 17 : 18, z = maxZ, a, b, span, fit = 1;
      for (; z > 4; z--) { a = RBO.project(n, w, z); b = RBO.project(so, e, z); span = Math.max(b.x - a.x, b.y - a.y); if (span * 0.5 <= LONG - 2 * PAD) break; }
      fit = Math.min(1, (LONG - 2 * PAD) / Math.max(span, 1));
      var Wm = Math.round(Math.max((b.x - a.x) * fit + 2 * PAD, LONG * 0.55)), Hm = Math.round(Math.max((b.y - a.y) * fit + 2 * PAD, LONG * 0.55));
      var K = Math.max(Wm, Hm) / 2600; // text and lines grow with the picture so they read the same when zoomed
      var parts = evoParts(legs, style, colorOf), lines = parts.lines, badges = parts.badges, labels = parts.labels;
      var mid = all[Math.floor(all.length / 2)], sh = layer === 'sat' ? offsetAt(mid[0], mid[1]) : null;
      toast(t('evo.loading', { p: 0 }), 600000);
      var opts = { lines: lines, labels: labels, badges: badges, layer: layer, w: Wm, h: Hm, pad: PAD, k: K, zoom: z, fit: fit, shift: sh ? { e: sh.e, n: sh.n } : null,
        onTile: function (d, tot) { if (d % 10 === 0 || d === tot) toast(t('evo.loading', { p: Math.round(d / tot * 100) }), 600000); } };
      var fontReady = document.fonts && document.fonts.load ? document.fonts.load('bold 26px "Barlow Condensed"').catch(function () {}) : Promise.resolve();
      fontReady.then(function () { return RBO.render(opts); }).then(function (map) {
        try { map.getContext('2d').getImageData(0, 0, 1, 1); } catch (x) { opts.noTiles = true; return RBO.render(opts); }
        return map;
      }).then(function (map) {
        // header: event, date, then every leg in running order with its length, in columns
        var ev0 = ev(), font = '"Barlow Condensed", Tahoma, sans-serif', fs = Math.round(30 * K), lh = Math.round(fs * 1.35);
        var entry = function (st, i) { return pad2(i + 1) + '  ' + st.name + '  ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km'; };
        var mg = document.createElement('canvas').getContext('2d'); mg.font = '600 ' + Math.round(fs * 0.9) + 'px ' + font;
        var widest = Math.max.apply(null, legs.map(function (st, i) { return mg.measureText(entry(st, i)).width; }));
        var colW = Math.round(widest + fs * 2.6), cols = Math.max(1, Math.min(legs.length, Math.floor((Wm - fs) / colW))), rows = Math.ceil(legs.length / cols);
        if (cols === 1) colW = Wm - 2 * fs;
        var head = Math.round(fs * 4) + rows * lh + Math.round(fs * 0.8);
        var cv = document.createElement('canvas'); cv.width = Wm; cv.height = Hm + head; var g = cv.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
        g.fillStyle = '#000'; g.textBaseline = 'top'; g.textAlign = 'left';
        g.font = 'bold ' + Math.round(fs * 1.6) + 'px ' + font;
        g.fillText((ev0.title || P.name || 'Rally') + (curBook() ? '   ' + curBook().name : '') + '   Overview', fs, Math.round(fs * 0.6));
        g.font = '600 ' + fs + 'px ' + font;
        var total = legs.reduce(function (sum, st) { return sum + lenOf(st) * fac(st); }, 0), ssKm = legs.reduce(function (sum, st) { return sum + ssKmOf(st); }, 0);
        g.fillText([ev0.date, ev0.place, t('evo.total', { km: (total / 1000).toFixed(1), ss: (ssKm / 1000).toFixed(1) })].filter(Boolean).join('    '), fs, Math.round(fs * 2.4));
        legs.forEach(function (st, i) {
          var c = i % cols, r = Math.floor(i / cols), x = fs + c * colW, y = Math.round(fs * 4) + r * lh;
          g.fillStyle = colorOf(st, i); g.fillRect(x, y + lh * 0.25, fs * 1.2, Math.max(4, fs * (style === 'num' ? 0.28 : 0.45)));
          g.fillStyle = '#000'; g.font = '600 ' + Math.round(fs * 0.9) + 'px ' + font;
          var txt = pad2(i + 1) + '  ' + st.name, km = '  ' + (lenOf(st) * fac(st) / 1000).toFixed(2) + ' km', maxW = colW - fs * 1.8;
          while (g.measureText(txt + km).width > maxW && txt.length > 6) txt = txt.slice(0, -2) + '…';
          g.fillText(txt + km, x + fs * 1.6, y);
        });
        g.drawImage(map, 0, head);
        var d = new Date(), day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
        cv.toBlob(function (blob) {
          if (!blob) return toast(t('evo.tooBig'), 6000);
          toast(map.missingTiles ? t('ov.partial') : t('evo.done', { w: cv.width, h: cv.height, mb: (blob.size / 1048576).toFixed(1) }), 7000);
          saveBlob(fileBase() + '_overview_all_' + day + '.jpg', blob);
        }, 'image/jpeg', 0.9);
      }).catch(function () { toast(t('ov.fail'), 5000); });
    });
  }

  // ---------- Excel export (event SS Form layout) ----------
  var scriptCache = {};
  function loadScript(src) {
    if (!scriptCache[src]) scriptCache[src] = new Promise(function (ok, bad) {
      var el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = function () { delete scriptCache[src]; bad(new Error(src)); };
      document.head.appendChild(el);
    });
    return scriptCache[src];
  }
  function tulipPng(p) {
    return new Promise(function (resolve) {
      var size = 300, svg = RB.tulipOf(p, { size: size, ink: '#000' });
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas'); c.width = c.height = size;
        var g = c.getContext('2d'); g.drawImage(img, 0, 0, size, size); // transparent, so the SS tint shows through
        resolve(c.toDataURL('image/png').split(',')[1]);
      };
      img.onerror = function () { resolve('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }
  // whole Excel / PDF direction box: tulip in the middle, box number in a small square bottom-left (WRC); transparent so the SS tint shows
  // p2: second instruction of a split box — a diagonal line, the first tulip top-left, the second bottom-right
  function svgImg(svg) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  }
  function drawBox(g, p, no, w, h, p2, k) {
    k = k || 1;
    return Promise.all([svgImg(RB.tulipOf(p, { size: 300, ink: '#000' })), p2 ? svgImg(RB.tulipOf(p2, { size: 300, ink: '#000' })) : null]).then(function (im) {
      if (!p2) {
        var sz = Math.min(w - 8, h - 12, 190);
        if (im[0]) g.drawImage(im[0], (w - sz) / 2 * k, (h - sz) / 2 * k - 6 * k, sz * k, sz * k);
      } else {
        g.strokeStyle = '#000'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(0, h * k); g.lineTo(w * k, 0); g.stroke();
        var s2 = Math.min(w * 0.52, h * 0.6);
        if (im[0]) g.drawImage(im[0], (w * 0.3 - s2 / 2) * k, (h * 0.31 - s2 / 2) * k, s2 * k, s2 * k);
        if (im[1]) g.drawImage(im[1], (w * 0.7 - s2 / 2) * k, (h * 0.69 - s2 / 2) * k, s2 * k, s2 * k);
      }
      var bs = 30, x = 6, y = h - bs - 6;
      g.fillStyle = '#fff'; g.fillRect(x * k, y * k, bs * k, bs * k);
      g.strokeStyle = '#000'; g.lineWidth = 2 * k; g.strokeRect(x * k, y * k, bs * k, bs * k);
      g.fillStyle = '#000'; g.font = 'bold ' + (String(no).length > 2 ? 15 : 19) * k + 'px Tahoma, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(no), (x + bs / 2) * k, (y + bs / 2 + 1) * k);
    });
  }
  function boxPng(p, no, w, h, p2) {
    var k = 2, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k;
    return drawBox(cv.getContext('2d'), p, no, w, h, p2, k).then(function () { return { b64: cv.toDataURL('image/png').split(',')[1], w: w, h: h }; });
  }
  // the diagonal of a split box across a number column (Excel)
  function diagPng(w, h) {
    var k = 2, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k;
    var g = cv.getContext('2d'); g.strokeStyle = '#000'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(0, h * k); g.lineTo(w * k, 0); g.stroke();
    return Promise.resolve({ b64: cv.toDataURL('image/png').split(',')[1], w: w, h: h });
  }
  // small lines of bold text as a transparent picture (Excel "Next" note under Partial)
  function textPng(lines, w) {
    var k = 2, lh = 18, h = lines.length * lh + 4, cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k;
    var g = cv.getContext('2d'); g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'top';
    lines.forEach(function (l, i) {
      var fs = i ? 12 : 14; g.font = 'bold ' + fs * k + 'px Tahoma, Arial, sans-serif';
      while (fs > 7 && g.measureText(l).width > (w - 4) * k) { fs--; g.font = 'bold ' + fs * k + 'px Tahoma, Arial, sans-serif'; }
      g.fillText(l, w / 2 * k, (2 + i * lh) * k);
    });
    return Promise.resolve({ b64: cv.toDataURL('image/png').split(',')[1], w: w, h: h });
  }
  function symbolsPng(p) {
    var ids = (p.sym || []).filter(function (id) { return RBS.BY[id]; });
    if (!ids.length) return Promise.resolve(null);
    var S1 = 120, gap = 12, cv = document.createElement('canvas'); cv.width = ids.length * S1 + (ids.length - 1) * gap; cv.height = S1;
    var g = cv.getContext('2d');
    return Promise.all(ids.map(function (id, i) {
      return new Promise(function (ok) {
        var im = new Image();
        im.onload = function () { g.drawImage(im, i * (S1 + gap), 0, S1, S1); ok(); };
        im.onerror = ok;
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(RBS.svg(id, S1));
      });
    })).then(function () { return { b64: cv.toDataURL('image/png').split(',')[1], w: cv.width, h: cv.height }; });
  }
  // ---------- Data checks before export: things that make the book wrong without anyone noticing ----------
  // SS numbers that no SS leg has (typo "SS77"), an SS leg without START / FINISH, two STARTs
  // every SS has a STOP after its FINISH (WRC: outside the SS, a few hundred metres on). The STOP is in the same leg,
  // or, when the leg was cut at the FINISH, near the start of the next leg in driving order.
  var STOP_MIN = 100, STOP_MAX = 1000;
  function checkStop(st, fin, next) {
    var ps = st.points || [], L0 = lenOf(st), stops = ps.filter(function (p) { return p.type === 'STOP'; }), out = [];
    if (fin && stops.some(function (p) { return p.d < fin.d - 1; })) out.push(t('chk.stopFirst', { leg: st.name }));
    if (!fin) return out;
    var after = stops.filter(function (p) { return p.d > fin.d - 1; }).sort(function (a, b) { return a.d - b.d; })[0], gap = null;
    if (after) gap = after.d - fin.d;
    else if (fin.d > L0 - 30 && next) {
      var nx = (next.points || []).filter(function (p) { return p.type === 'STOP' && p.d <= STOP_MAX * 1.5; }).sort(function (a, b) { return a.d - b.d; })[0];
      if (nx) gap = (L0 - fin.d) + nx.d;
    }
    if (gap === null) out.push(t('chk.noStop', { leg: st.name }));
    else if (gap < STOP_MIN || gap > STOP_MAX) out.push(t('chk.stopGap', { leg: st.name, m: Math.round(gap), a: STOP_MIN, b: STOP_MAX }));
    return out;
  }
  function dataChecks() {
    var legs = P.stages.filter(inBook), out = [], valid = {};
    legs.forEach(function (st) { if (kindOf(st) === 'ss') (String(st.name || '').match(/SS\s*\d+/gi) || []).forEach(function (m) { valid[+m.replace(/\D/g, '')] = 1; }); });
    var nums = Object.keys(valid).map(Number).sort(function (a, b) { return a - b; });
    var range = nums.length ? 'SS' + nums.join(', SS') : '';
    var badSS = function (txt) { return (String(txt || '').match(/SS\s*\d+/gi) || []).filter(function (m) { return !valid[+m.replace(/\D/g, '')]; }); };
    if (nums.length) legs.forEach(function (st) {
      badSS(st.name).forEach(function (m) { out.push(t('chk.badSS', { leg: st.name, ss: m, list: range })); });
      (st.points || []).forEach(function (p, i) {
        [p.code, p.place, p.th, p.en].forEach(function (x) { badSS(x).forEach(function (m) { out.push(t('chk.badSSpt', { leg: st.name, no: i + 1, ss: m, list: range })); }); });
      });
    });
    var ordered = driveOrder(legs);
    ordered.forEach(function (st, li) {
      if (kindOf(st) !== 'ss') return;
      var ps = st.points || [], starts = ps.filter(function (p) { return p.type === 'START'; }).length;
      var finList = ps.filter(function (p) { return p.type === 'FINISH' || (RB.isControl(p) && p.type !== 'STOP' && /FINISH/i.test(p.code || '')); }).sort(function (a, b) { return a.d - b.d; });
      if (!starts) out.push(t('chk.noStart', { leg: st.name }));
      if (starts > 1) out.push(t('chk.twoStart', { leg: st.name, n: starts }));
      if (!finList.length) out.push(t('chk.noFinish', { leg: st.name }));
      if (finList.length > 1) out.push(t('chk.twoFinish', { leg: st.name, n: finList.length }));
      checkStop(st, finList[0], ordered[li + 1]).forEach(function (m) { out.push(m); });
    });
    return out.filter(function (x, i, a) { return a.indexOf(x) === i; });
  }
  function findDups() {
    var out = [];
    P.stages.forEach(function (st) {
      var ps = pts(st), f = fac(st);
      ps.forEach(function (p, i) { if (isDup(ps[i - 1], p, f)) out.push({ st: st, p: p, no: i + 1, m: Math.round((p.d - ps[i - 1].d) * f) }); });
    });
    return out;
  }
  function exportXlsx(force) { return exportBook('xlsx', force); }
  function exportBook(fmt, force) {
    if (!P.stages.length) return toast(t('err.noStage'));
    if (force !== true && force !== 'checked') {
      var probs = dataChecks();
      if (probs.length) return ask({ title: t('chk.title', { n: probs.length }), body: probs.slice(0, 10).join('\n') + (probs.length > 10 ? '\n…' : '') + '\n\n' + t('chk.body'), ok: t('xl.dupGo'), cancel: t('xl.dupFix') })
        .then(function (ok) { if (ok) return exportBook(fmt, 'checked'); });
    }
    var dups = force === true ? [] : findDups();
    if (dups.length) {
      var list = dups.slice(0, 8).map(function (x) { return x.st.name + '  #' + x.no + '  (' + x.m + ' m)'; }).join('\n') + (dups.length > 8 ? '\n…' : '');
      return ask({ title: t('xl.dupTitle', { n: dups.length }), body: t('xl.dupBody', { list: list, m: DUP_M }), ok: t('xl.dupGo'), cancel: t('xl.dupFix') }).then(function (ok) {
        if (ok) return exportBook(fmt, true);
        var x = dups[0]; selectStage(x.st.id, false); S.sel = x.p.id;
        document.querySelector('.tabs [data-tab=rb]').click();
        map.setView([x.p.lat, x.p.lon], Math.max(map.getZoom(), 17)); renderRB(); drawPins();
        var row = document.querySelector('.rb-row.sel'); if (row) row.scrollIntoView({ block: 'center' });
      });
    }
    if (fmt === 'pdf') return exportPdf();
    var btn = $('bXlsx'); btn.disabled = true; toast(t('xl.building'), 8000);
    loadScript('vendor/exceljs/exceljs.min.js').then(function () {
      var stages = exportList().map(function (st) { return Object.assign({}, st, { _len: lenOf(st) }); });
      var e = ev(), missing = 0;
      return Promise.all(e.logos.map(function (src) { return imgSize(src).then(function (sz) { return { b64: src.split(',')[1], w: sz.w, h: sz.h }; }); }))
        .then(function (logos) {
          return RBX.build(window.ExcelJS, {
            project: P, stages: stages, cfg: CFG, t: t, lang: LANG, tulipPng: tulipPng, boxPng: boxPng, diagPng: diagPng, textPng: textPng, isControl: RB.isControl, symbolsPng: symbolsPng,
            photo: CFG.xlPhotos === false ? null : function (id) { return RBP.b64(id).catch(function () { return null; }); },
            instr: function (p) { return instrText(p); },
            ssRange: ssRange,
            // whole-event overview as the first page of the book (legs in this book, in driving order)
            eventOverview: function () {
              var legs = stages.filter(function (st) { return st.track && st.track.length > 1; });
              if (!legs.length) return Promise.resolve(null);
              return eventPage(legs).then(function (cv) {
                if (cv.missingTiles) missing++;
                return { b64: cv.sat ? cv.toDataURL('image/jpeg', 0.88).split(',')[1] : canvasB64(cv), ext: cv.sat ? 'jpeg' : 'png', w: cv.width, h: cv.height };
              }).catch(function () { return null; });
            },
            book: curBook() ? curBook().name : '',
            event: { title: e.title, date: e.date, place: e.place, logos: logos },
            overview: function (st) {
              // the whole page as one picture (same as the PNG button); satellite pages as JPEG to keep the file small
              return overviewPage(st).then(function (cv) {
                if (cv.missingTiles) missing++;
                var jpg = cv.sat;
                return { b64: jpg ? cv.toDataURL('image/jpeg', 0.88).split(',')[1] : canvasB64(cv), ext: jpg ? 'jpeg' : 'png', w: cv.width, h: cv.height, page: true };
              })
                .catch(function () { return null; });
            }
          });
        }).then(function (buf) { if (missing) setTimeout(function () { toast(t('ov.partial'), 6000); }, 3600); return buf; });
    }).then(function (buf) {
      var d = new Date(), day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      toast(t('xl.done', { n: P.stages.length }), 3500);
      saveBlob(fileBase() + '_roadbook_' + day + '.xlsx', blob);
    }).catch(function (e) { toast(t('xl.fail') + (e && e.message ? ' (' + e.message + ')' : ''), 6000); })
      .then(function () { btn.disabled = false; });
  }
  $('bXlsx').onclick = function () { exportXlsx(); };
  // the same book as a PDF (A5 / A4 from the paper setting), drawn by the app: no Google Sheets step
  function exportPdf() {
    var btn = $('bPdf'); btn.disabled = true; toast(t('pdf.building'), 60000);
    var stages = exportList().map(function (st) { return Object.assign({}, st, { _len: lenOf(st) }); }), missing = 0;
    var legs = stages.filter(function (st) { return st.track && st.track.length > 1; });
    var mark = function (cv) { if (cv && cv.missingTiles) missing++; return cv; };
    return RBPDF.build({
      project: P, stages: stages, cfg: CFG, t: t, isControl: RB.isControl, ssRange: ssRange, drawBox: drawBox,
      book: curBook() ? curBook().name : '',
      instr: function (p) { return instrText(p); },
      photo: CFG.xlPhotos === false ? null : function (id) { return RBP.b64(id).catch(function () { return null; }); },
      eventCanvas: legs.length ? function () { return eventPage(legs).then(mark); } : null,
      overviewCanvas: function (st) { return overviewPage(st).then(mark); },
      progress: function (n) { toast(t('pdf.page', { n: n }), 60000); }
    }).then(function (blob) {
      var d = new Date(), day = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
      toast(t('pdf.done'), 3500);
      if (missing) setTimeout(function () { toast(t('ov.partial'), 6000); }, 3600);
      return saveBlob(fileBase() + '_roadbook_' + day + '.pdf', blob);
    }).catch(function (e) { toast(t('pdf.fail') + (e && e.message ? ' (' + e.message + ')' : ''), 6000); })
      .then(function () { btn.disabled = false; });
  }
  $('bPdf').onclick = function () { exportBook('pdf'); };
  $('bGpxOut').onclick = function () {
    if (!P.stages.length) return toast(t('err.noStage'));
    sortStagesAsk(true).then(function (list) {
      if (!list) return;
      download(fileBase() + '.gpx', RB.stageGPX(list, { controlsOnly: true, numbered: true, colorOf: stageColor, places: gpxPlaces() }), 'application/gpx+xml');
    });
  };
  $('bSortStages').onclick = function () { sortStagesAsk(false); };
  // KML for Google My Maps: import it once there, then share the map link; it opens in the Google Maps app
  $('bEvOverview').onclick = function () { exportEventOverview(); };
  $('bKmlOut').onclick = function () {
    if (!P.stages.length) return toast(t('err.noStage'));
    sortStagesAsk(true).then(function (list) {
      if (!list) return;
      download(fileBase() + '.kml', RB.stageKML(list, { name: P.name, numbered: true, colorOf: stageColor, places: gpxPlaces(), kindName: function (st) { return t('kind.' + kindOf(st)); } }), 'application/vnd.google-earth.kml+xml').then(function (ok) {
      if (ok) ask({ title: t('kml.title'), body: t('kml.body'), ok: t('kml.open') }).then(function (ok) { if (ok) window.open('https://www.google.com/maps/d/', '_blank', 'noopener'); });
      });
    });
  };

  // ---------- Books: one set of routes, one running order per group ----------
  // P.books = [{id, name, order: [road SS numbers in the order this group runs them], legs: [stage ids]}].
  // Roads, boxes and arrows are shared; a book renumbers "SS n" and "TC n" in names and codes by its order
  // (TC n is the time control before SS n), keeps its own legs (its Free runs) and is exported on its own.
  function books() { return P.books || (P.books = []); }
  function curBook() { var id = P.curBook; if (!id) return null; return books().filter(function (b) { return b.id === id; })[0] || null; }
  function bookMap(b) { var m = {}; (b && b.order || []).forEach(function (n, i) { m[n] = i + 1; }); return m; }
  function mapText(s, m) {
    if (!s || !m) return s;
    return String(s).replace(/\b(SS|TC)(\s*)(\d+)/gi, function (all, k, sp, n) { return k + sp + (m[+n] != null ? m[+n] : n); });
  }
  function viewStage(st, m) {
    var keys = ['code', 'place', 'th', 'en']; // any text that may name an SS or TC
    return Object.assign({}, st, { name: mapText(st.name, m), points: (st.points || []).map(function (p) {
      var q = null; keys.forEach(function (k) { if (p[k] && /\b(SS|TC)\s*\d/i.test(p[k])) { q = q || Object.assign({}, p); q[k] = mapText(p[k], m); } });
      return q || p;
    }) });
  }
  function bookStages(b) {
    var m = bookMap(b), ids = b.legs || [];
    return driveOrder(P.stages.filter(function (st) { return ids.indexOf(st.id) >= 0; }).map(function (st) { return viewStage(st, m); }));
  }
  // what the user types while a book is open is in that book's numbers: store it in the road numbers
  function unmapText(s) {
    var b = curBook(); if (!b || !s) return s;
    var m = bookMap(b), inv = {}; Object.keys(m).forEach(function (k) { inv[m[k]] = +k; });
    return String(s).replace(/\b(SS|TC)(\s*)(\d+)/gi, function (all, k, sp, n) { return k + sp + (inv[+n] != null ? inv[+n] : n); });
  }
  function inBook(st) { var b = curBook(); return !b || (b.legs || []).indexOf(st.id) >= 0; }
  function dispName(st) { var b = curBook(); return b ? mapText(st.name, bookMap(b)) : st.name; }
  function dispCode(p) { var b = curBook(); return b && p.code ? mapText(p.code, bookMap(b)) : p.code; }
  function exportList() { var b = curBook(); return b ? bookStages(b) : P.stages; }
  function fileBase() { var b = curBook(); return safeName(P.name + (b ? ' ' + b.name : '')); }
  function renderBookSel() {
    var sel = $('bookSel'), list = books();
    sel.hidden = !list.length;
    sel.innerHTML = '<option value="">' + RB.esc(t('book.allLegs')) + '</option>' + list.map(function (b) { return '<option value="' + b.id + '">' + RB.esc(b.name) + '</option>'; }).join('');
    sel.value = curBook() ? P.curBook : ''; sel.classList.toggle('on', !!curBook());
  }
  $('bookSel').onchange = function () {
    P.curBook = this.value || null; save();
    var b = curBook();
    if (b && (b.legs || []).indexOf(S.stageId) < 0) { var first = bookStages(b)[0]; if (first) S.stageId = first.id; }
    renderAll(); toast(b ? t('book.on', { b: b.name }) : t('book.off'), 2500);
  };
  function renderBookList() {
    $('bookList').innerHTML = books().map(function (b) {
      return '<div class="book-row"><b>' + RB.esc(b.name) + '</b><small>' + (b.legs || []).length + ' ' + t('book.legsN') + '</small><button type="button" data-book="' + b.id + '">' + t('common.edit') + '</button></div>';
    }).join('');
  }
  $('bookList').onclick = function (e) { var x = e.target.closest('[data-book]'); if (x) openBook(books().filter(function (b) { return b.id === x.dataset.book; })[0]); };
  $('bBookAdd').onclick = function () {
    // start from every leg and the SS numbers as they are now (1, 2, 3 ...); the user puts in this group's order
    var nums = []; P.stages.forEach(function (st) { (st.name.match(/SS\s*(\d+)/gi) || []).forEach(function (x) { var n = +x.replace(/\D/g, ''); if (nums.indexOf(n) < 0) nums.push(n); }); });
    nums.sort(function (a, b) { return a - b; });
    openBook({ name: 'Group ' + (books().length + 1), order: nums, legs: P.stages.map(function (st) { return st.id; }) }, true);
  };
  var BK = null, bkOrig = null, bkNew = false;
  function openBook(b, isNew) {
    if (!b) return;
    bkOrig = isNew ? null : b; bkNew = !!isNew; BK = JSON.parse(JSON.stringify(b));
    $('bookTitle').textContent = t(isNew ? 'book.new' : 'book.edit');
    $('bookName').value = BK.name || ''; $('bookOrder').value = (BK.order || []).join(' ');
    $('bookDel').hidden = isNew; bookPreview(); $('bookDlg').showModal();
  }
  function bookPreview() {
    var nums = ($('bookOrder').value.match(/\d+/g) || []).map(Number), m = {};
    nums.forEach(function (n, i) { m[n] = i + 1; });
    BK.order = nums;
    var changed = nums.filter(function (n, i) { return n !== i + 1; }).map(function (n) { return 'SS' + n + ' → SS' + m[n]; });
    var dup = nums.filter(function (n, i) { return nums.indexOf(n) !== i; });
    $('bookMapNote').textContent = dup.length ? t('book.dup', { n: dup.join(', ') }) : changed.length ? t('book.map', { list: changed.join(',  ') }) : t('book.same');
    $('bookLegs').innerHTML = driveOrder(P.stages.map(function (st) { return viewStage(st, m); })).map(function (v) {
      var on = (BK.legs || []).indexOf(v.id) >= 0, real = P.stages.filter(function (x) { return x.id === v.id; })[0];
      return '<label class="' + (on ? '' : 'off') + '"><input type="checkbox" data-leg="' + v.id + '"' + (on ? ' checked' : '') + '> <span><b>' + RB.esc(v.name) + '</b>' +
        (v.name !== real.name ? '<br><small>' + RB.esc(t('book.was', { n: real.name })) + '</small>' : '') + '</span></label>';
    }).join('');
  }
  $('bookOrder').oninput = bookPreview;
  $('bookLegs').onchange = function (e) {
    var c = e.target.closest('[data-leg]'); if (!c) return;
    var id = c.dataset.leg; BK.legs = (BK.legs || []).filter(function (x) { return x !== id; }); if (c.checked) BK.legs.push(id);
    c.closest('label').classList.toggle('off', !c.checked);
  };
  $('bookAll').onclick = function () { BK.legs = P.stages.map(function (st) { return st.id; }); bookPreview(); };
  $('bookNone').onclick = function () { BK.legs = []; bookPreview(); };
  $('bookOk').onclick = function () {
    BK.name = $('bookName').value.trim() || 'Group'; bookPreview();
    if (bkNew) { BK.id = 'bk' + uid(); books().push(BK); } else { var i = books().indexOf(bkOrig); if (i >= 0) P.books[i] = BK; }
    save(); $('bookDlg').close(); renderAll();
  };
  $('bookDel').onclick = function () {
    ask({ title: t('book.delTitle', { b: bkOrig.name }), body: t('book.delBody'), ok: t('common.delete'), danger: true }).then(function (ok) {
      if (!ok) return;
      P.books = books().filter(function (b) { return b !== bkOrig; }); if (P.curBook === bkOrig.id) P.curBook = null;
      save(); $('bookDlg').close(); renderAll();
    });
  };
  // ---------- Copy a leg (e.g. a Free run that only one group drives) ----------
  function copyStage(st) {
    ask({ title: t('copy.title'), input: dispName(st) + ' (2)', label: t('copy.name') }).then(function (name) {
      if (!name || !name.trim()) return null;
      return ask({ title: t('copy.what'), choices: [{ v: 'all', label: t('copy.all'), note: t('copy.allNote'), primary: true }, { v: 'line', label: t('copy.line'), note: t('copy.lineNote') }] })
        .then(function (what) { return what ? { name: name.trim(), what: what } : null; });
    }).then(function (o) {
      if (!o) return;
      var c = JSON.parse(JSON.stringify(st));
      c.id = 's' + uid(); c.name = unmapText(o.name); delete c.trackOrig;
      if (o.what === 'line') { c.points = []; c.tsd = []; } else c.points.forEach(function (p) { p.id = 'p' + uid(); });
      c.track = st.track.map(function (q) { return q.slice(); });
      P.stages.splice(P.stages.indexOf(st) + 1, 0, c);
      var b = curBook(); if (b) b.legs.push(c.id); // made while working on a book: it belongs to that book
      save(); selectStage(c.id, false); toast(t('copy.done', { n: c.name }), 3000);
    });
  }

  // ---------- Running order of the legs ----------
  // From the SS numbers in the names: "SS3 ..." runs at 3, "Free run SS3 to SS4" just after SS3,
  // "HQ to SS1" / "Service to SS3" just before the SS they go to. A leg without numbers follows the leg
  // whose end is nearest its start. Equal places keep the order they have now.
  function driveOrder(list) {
    var num = function (x) { var m = /SS\s*(\d+)/i.exec(x || ''); return m ? +m[1] : null; };
    var keyed = list.map(function (st, i) {
      var n = st.name || '', parts = n.split(/\s+(?:to|ไป|→|->)\s+/i), k = null;
      if (parts.length > 1) {
        var a = num(parts[0]), b = num(parts.slice(1).join(' '));
        // "SS4 to SS5" sits between them; "SS4 to Service" comes before it and "Service to SS5" after it
        k = a != null && b != null ? a + 0.5 : a != null ? a + 0.3 : b != null ? b - 0.3 : null;
      } else k = num(n);
      return { st: st, i: i, k: k };
    });
    var withKey = keyed.filter(function (x) { return x.k != null; }).sort(function (a, b) { return a.k - b.k || a.i - b.i; });
    var out = withKey.map(function (x) { return x.st; });
    keyed.filter(function (x) { return x.k == null; }).forEach(function (x) {
      var s0 = x.st.track[0], best = -1, bd = 2000; // within 2 km of the end of a leg already placed
      out.forEach(function (o, j) { if (!s0 || !o.track.length) return; var d = RB.hav(o.track[o.track.length - 1], s0); if (d < bd) { bd = d; best = j; } });
      if (best < 0) { // nothing ends near it: maybe it leads into a leg (a start before everything)
        var e0 = x.st.track[x.st.track.length - 1], bi = -1, be = 2000;
        out.forEach(function (o, j) { if (!e0 || !o.track.length) return; var d = RB.hav(e0, o.track[0]); if (d < be) { be = d; bi = j; } });
        if (bi >= 0) return out.splice(bi, 0, x.st);
        return out.push(x.st);
      }
      out.splice(best + 1, 0, x.st);
    });
    return out;
  }
  // shows the running order; resolves with the list to use (forExport: the file can use it without changing the project)
  function sortStagesAsk(forExport) {
    if (forExport && curBook()) return Promise.resolve(bookStages(curBook())); // a book is already in its running order
    var list = driveOrder(P.stages), same = list.every(function (st, i) { return st === P.stages[i]; });
    if (same) { if (!forExport) toast(t('order.same')); return Promise.resolve(list); }
    var w = String(list.length).length < 2 ? 2 : String(list.length).length;
    var body = list.map(function (st, i) { return ('000' + (i + 1)).slice(-w) + '  ' + st.name; }).join('\n');
    var q = { title: t('order.title'), body: t('order.body') + '\n\n' + body, ok: t('order.ok') };
    if (forExport) q.choices = [{ v: true, label: t('order.ok'), primary: true }, { v: 'alt', label: t('order.fileOnly') }];
    return ask(q).then(function (r) {
      if (!r) return null;
      if (r === true) { P.stages = list; save(); renderAll(); toast(t('order.done')); }
      return list;
    });
  }
  $('bLogOut').onclick = exportLog;
  $('projName').onchange = function () { P.name = this.value.trim() || P.name; save(); };
  $('bNewProj').onclick = function () {
    ask({ title: t('file.newProj'), body: t('confirm.newProj', { name: P.name, n: P.stages.length }), ok: t('confirm.newProjOk'), danger: true }).then(function (ok) {
      if (!ok) return;
      P = newProject(); S.stageId = null; save(); renderAll();
    });
  };
  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; $('bInstall').hidden = false; });
  $('bInstall').onclick = function () { if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; $('bInstall').hidden = true; } };

  // ---------- Shared GPS helpers ----------
  var wakeLock = null;
  function keepAwake() {
    if (!('wakeLock' in navigator) || !(N.on || R.on)) return;
    navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; }).catch(function () {});
  }
  function releaseAwake() { if (!N.on && !R.on && wakeLock) { wakeLock.release().catch(function () {}); wakeLock = null; } }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && (N.on || R.on)) keepAwake(); });
  function gpsAllowed() {
    if (!navigator.geolocation) { toast(t('err.noGps')); return false; }
    if (location.protocol === 'http:' && location.hostname !== 'localhost') { toast(t('err.https'), 4000); return false; }
    return true;
  }
  var audio = null;
  function beep(freq, n, force) {
    if (!CFG.sound && !force) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      for (var i = 0; i < n; i++) {
        var o = audio.createOscillator(), g = audio.createGain(), tt = audio.currentTime + i * 0.22;
        o.frequency.value = freq; o.type = 'square'; g.gain.setValueAtTime(0.25, tt); g.gain.setValueAtTime(0, tt + 0.14);
        o.connect(g); g.connect(audio.destination); o.start(tt); o.stop(tt + 0.16);
      }
    } catch (e) {}
  }
  function unlockAudio() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {} }
  var gpsMarker = null, accCircle = null;
  function showFix(ll, acc) {
    if (!gpsMarker) {
      accCircle = L.circle(ll, { radius: acc, color: '#0050B3', weight: 1, fillOpacity: .08, interactive: false }).addTo(gNav);
      gpsMarker = L.marker(ll, { icon: dot(), interactive: false }).addTo(gNav);
    } else { gpsMarker.setLatLng(ll); accCircle.setLatLng(ll).setRadius(acc); }
    if (N.follow && (S.mode === 'rec' || CFG.map)) map.setView(ll, Math.max(map.getZoom(), 16), { animate: false });
  }
  map.on('dragstart', function () { if (S.mode !== 'org') { N.follow = false; $('fFollow').setAttribute('aria-pressed', 'false'); } });
  $('fFollow').onclick = function () {
    N.follow = true; this.setAttribute('aria-pressed', 'true');
    var f = S.mode === 'rec' ? R.fix : N.fix; if (f) map.setView([f.lat, f.lon], Math.max(map.getZoom(), 16));
  };

  // ---------- Recce recorder ----------
  var R = loadRec();
  function loadRec() {
    var d = { pts: [], marks: [], startT: null, elapsed: 0, segT: null, dist: 0 };
    try { var s = JSON.parse(store.getItem(RKEY) || 'null'); if (s) Object.assign(d, s); } catch (e) {}
    d.on = false; d.watch = null; d.fix = null;
    if (d.segT) { d.elapsed += 0; d.segT = null; } // app was closed while recording: treat as paused
    return d;
  }
  var recSaveT;
  function saveRec(now) {
    clearTimeout(recSaveT);
    var w = function () { try { store.setItem(RKEY, JSON.stringify({ pts: R.pts, marks: R.marks, startT: R.startT, elapsed: R.elapsed + (R.segT ? Date.now() - R.segT : 0), dist: R.dist })); } catch (e) {} };
    if (now) w(); else recSaveT = setTimeout(w, 1500);
  }
  function recElapsed() { return (R.elapsed + (R.segT ? Date.now() - R.segT : 0)) / 1000; }
  var recLine = null;
  function recDrawAll() {
    gRec.clearLayers(); recLine = null;
    if (S.mode !== 'rec') return;
    recLine = L.polyline(R.pts.map(function (p) { return [p[0], p[1]]; }), { color: '#D0021B', weight: 5, interactive: false }).addTo(gRec);
    R.marks.forEach(recDrawMark);
  }
  function recDrawMark(m) {
    var cls = m.k === 'danger' ? 'DANGER' : m.k === 'ctrl' ? 'TC' : 'TULIP';
    L.marker([m.lat, m.lon], { interactive: false, icon: L.divIcon({ className: '', html: '<div class="pin ' + cls + '">' + (m.k === 'danger' ? '!' : m.k === 'ctrl' ? 'C' : 'T') + '</div>', iconSize: [28, 28], iconAnchor: [14, 14] }) }).addTo(gRec);
  }
  $('rStart').onclick = function () {
    if (R.on) { recPause(); return; }
    if (!gpsAllowed()) return;
    if (N.on) stopGps();
    unlockAudio();
    if (!R.startT) { R.startT = Date.now(); R.elapsed = 0; R.dist = 0; R.pts = []; R.marks = []; }
    R.on = true; R.segT = Date.now(); R.lastAcc = null;
    R.watch = navigator.geolocation.watchPosition(recFix, function (e) {
      if (e.code === 1) { recPause(); toast(t('err.perm'), 5000); }
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    keepAwake(); N.follow = true; $('fFollow').setAttribute('aria-pressed', 'true'); saveRec(true); renderRec();
  };
  function recPause() {
    if (R.watch != null) navigator.geolocation.clearWatch(R.watch);
    R.watch = null; R.on = false; if (R.segT) { R.elapsed += Date.now() - R.segT; R.segT = null; }
    saveRec(true); releaseAwake(); renderRec();
  }
  function recFix(pos) {
    var c = pos.coords, ts = pos.timestamp || Date.now(), prev = R.fix;
    var spd = c.speed != null && c.speed >= 0 ? c.speed : (prev ? RB.hav([prev.lat, prev.lon], [c.latitude, c.longitude]) / Math.max(0.5, (ts - prev.t) / 1000) : 0);
    R.fix = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, spd: spd, t: ts };
    if (c.accuracy <= CFG.recAcc) {
      var last = R.pts[R.pts.length - 1], ll = [c.latitude, c.longitude];
      var step = last ? RB.hav([last[0], last[1]], ll) : 0;
      // skip jitter while stopped, and single implausible jumps (> 70 m/s);
      // after 3 jumps in a row the earlier point was the bad one, so accept the new position
      var jump = last && step / Math.max(0.5, (ts - last[2]) / 1000) >= 70;
      if (jump && (R.rej = (R.rej || 0) + 1) < 3) { /* wait for more fixes */ }
      else if (!last || jump || step >= Math.max(3, c.accuracy * 0.5)) {
        R.rej = 0;
        R.pts.push([+c.latitude.toFixed(7), +c.longitude.toFixed(7), ts]); R.dist += jump ? 0 : step;
        if (recLine) recLine.addLatLng(ll); saveRec();
      }
    }
    if (S.mode === 'rec') showFix([c.latitude, c.longitude], c.accuracy);
    renderRec();
  }
  document.querySelectorAll('.mark').forEach(function (b) {
    b.onclick = function () {
      if (!R.on) return toast(t('rec.needStart'));
      var f = R.fix; if (!f) return toast(t('rec.waitGps'));
      var m = { lat: f.lat, lon: f.lon, t: Date.now(), k: b.dataset.k, km: R.dist / 1000 };
      R.marks.push(m); if (S.mode === 'rec') recDrawMark(m);
      if (CFG.markFx) { if (navigator.vibrate) navigator.vibrate(80); beep(1200, 1, true); }
      saveRec(true); renderRec(); toast(t('rec.marked', { k: t('mark.' + m.k), km: fmtKm(m.km, 2) }), 1500);
      offerRecPhoto(m);
    };
  });
  // Finish screen: recording keeps running until "Create stage" is pressed, so "Keep recording" loses nothing
  $('rFinish').onclick = function () {
    if (R.pts.length < 2) return toast(t('rec.tooShort'));
    var c = { turn: 0, danger: 0, ctrl: 0 }; R.marks.forEach(function (m) { c[m.k]++; });
    $('finDist').textContent = fmtKm(R.dist / 1000);
    $('finTime').textContent = fmtClock(recElapsed());
    $('finMarks').textContent = t('fin.marks', { a: c.turn, b: c.danger, c: c.ctrl });
    $('finName').value = nextStageName();
    $('finDlg').showModal();
  };
  $('finBack').onclick = function () { $('finDlg').close(); };
  $('finName').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('finOk').click(); } };
  $('finOk').onclick = function () {
    if (R.on) recPause();
    $('rPhoto').hidden = true;
    var name = $('finName').value.trim() || nextStageName();
    var tr = RB.cleanTrack(R.pts.map(function (p) { return [p[0], p[1]]; }), 2);
    if (tr.length < 2) { $('finDlg').close(); return toast(t('rec.tooShort')); }
    $('finDlg').close();
    var st = addStage(name, tr), cum = cumOf(st);
    R.marks.forEach(function (m) {
      var r = RB.project(tr, cum, m.lat, m.lon), d = r.d;
      var type = m.k === 'danger' ? 'DANGER' : m.k === 'ctrl' ? 'TC' : 'TULIP';
      if (type === 'TULIP') {
        // the button is usually pressed a moment after the junction: snap to the sharpest bend from 60 m before to 20 m after
        var best = null;
        for (var x = Math.max(0, d - 60); x <= Math.min(lenOf(st), d + 20); x += 5) {
          var a = RB.angleAt(tr, cum, x, 25); if (!best || Math.abs(a) > Math.abs(best.a)) best = { d: x, a: a };
        }
        if (best && Math.abs(best.a) >= 25) d = best.d;
      }
      var p = newPointAt(st, d, null, type);
      if (type !== 'TULIP') { p.th = ''; p.en = ''; p.angle = type === 'DANGER' ? 0 : null; }
      if (m.photos && m.photos.length) p.photos = m.photos.slice(0, PH_MAX).map(function (id) { return { id: id, book: RB.isControl(p) }; });
      st.points.push(p);
    });
    var n = R.marks.length;
    R = loadRec(); R.pts = []; R.marks = []; R.startT = null; R.elapsed = 0; R.dist = 0;
    try { store.removeItem(RKEY); } catch (e) {}
    save(); setMode('org'); selectStage(st.id, true);
    toast(t('toast.recDone', { name: st.name, km: (lenOf(st) / 1000).toFixed(3), n: n }), 4500);
  };
  // after a mark, offer a photo of that spot for a few seconds
  var recPhT = null, recPhMark = null;
  function offerRecPhoto(m) {
    recPhMark = m;
    $('rPhotoTxt').textContent = t('ph.recShoot', { k: t('mark.' + m.k), km: fmtKm(m.km, 2) }) + ((m.photos || []).length ? '  (' + m.photos.length + ')' : '');
    $('rPhoto').hidden = (m.photos || []).length >= PH_MAX;
    clearTimeout(recPhT); recPhT = setTimeout(function () { $('rPhoto').hidden = true; }, 10000);
  }
  $('inRecPh').onchange = function () {
    var f = this.files[0], m = recPhMark; this.value = '';
    if (!f || !m) return;
    clearTimeout(recPhT); $('rPhoto').hidden = true;
    phBusy++; toast(t('ph.saving'), 20000);
    RBP.add(f, { lat: m.lat, lon: m.lon }).then(function (rec) {
      m.photos = (m.photos || []).concat([rec.id]); saveRec(true);
      toast(t('ph.added'), 1500);
      if (R.marks.indexOf(m) >= 0) offerRecPhoto(m);
    }).catch(function () { toast(t('ph.fail'), 5000); }).then(function () { phBusy--; });
  };
  $('rDiscard').onclick = function () {
    if (!R.pts.length && !R.marks.length) return;
    ask({ title: t('confirm.recDiscardTitle'), body: t('confirm.recDiscard', { km: fmtKm(R.dist / 1000), n: R.marks.length }), ok: t('rec.discard'), danger: true }).then(function (ok) {
      if (!ok) return;
      if (R.on) recPause();
      R.pts = []; R.marks = []; R.startT = null; R.elapsed = 0; R.dist = 0;
      try { store.removeItem(RKEY); } catch (e) {}
      $('rPhoto').hidden = true; gcPhotos();
      recDrawAll(); renderRec();
    });
  };
  function renderRec() {
    $('rStart').textContent = R.on ? t('rec.pause') : R.startT ? t('rec.resume') : t('rec.start');
    $('rStart').classList.toggle('primary', !R.on);
    if (S.mode !== 'rec') return;
    $('rDist').textContent = fmtKm(R.dist / 1000, CFG.navDec);
    $('rTime').textContent = fmtClock(recElapsed());
    var g = $('rGps');
    if (!R.on) { g.textContent = t('gps.off'); g.className = ''; }
    else if (!R.fix) { g.textContent = t('gps.wait'); g.className = 'warn'; }
    else { g.textContent = 'GPS ±' + Math.round(R.fix.acc) + ' m'; g.className = R.fix.acc > CFG.recAcc ? 'warn' : ''; }
    $('rSpeed').textContent = R.fix && R.on ? Math.round(R.fix.spd * 3.6) + ' km/h' : '-- km/h';
    $('rState').textContent = R.on ? t('rec.recording') : R.startT ? t('rec.paused') : '';
    $('rState').className = R.on ? 'rec-on' : '';
    var c = { turn: 0, danger: 0, ctrl: 0 }; R.marks.forEach(function (m) { c[m.k]++; });
    $('cTurn').textContent = c.turn; $('cDanger').textContent = c.danger; $('cCtrl').textContent = c.ctrl;
    $('rFinish').disabled = R.pts.length < 2; $('rDiscard').disabled = !R.pts.length && !R.marks.length;
    document.querySelectorAll('.mark').forEach(function (b) { b.disabled = !R.on; });
  }

  // ---------- Navigator ----------
  var N = loadNav();
  function loadNav() {
    var d = { offset: {}, tsdStart: {}, log: [] };
    try { var s = JSON.parse(store.getItem(NKEY) || 'null'); if (s) Object.assign(d, s); } catch (e) {}
    d.on = false; d.matcher = null; d.d = null; d.fix = null; d.follow = true; d.alerted = {}; d.manualBase = null;
    return d;
  }
  var navSaveT;
  function saveNav() {
    clearTimeout(navSaveT);
    navSaveT = setTimeout(function () {
      try { store.setItem(NKEY, JSON.stringify({ offset: N.offset, tsdStart: N.tsdStart, log: N.log.slice(-20000) })); } catch (e) {}
    }, 1000);
  }
  function navResetMatch() { N.matcher = null; N.d = null; N.alerted = {}; N.manualBase = null; }
  function matcher() { var st = stage(); if (!st) return null; if (!N.matcher) N.matcher = new RB.Matcher(st.track, cumOf(st), { maxOff: CFG.offRoute, maxAcc: CFG.navAcc }); return N.matcher; }
  function offOf() { return N.offset[S.stageId] || 0; }
  function rawPos() { return N.d == null ? null : N.d + offOf(); }
  var trail = null;
  function navDrawStatic() {
    trail = L.polyline(N.log.slice(-3000).map(function (p) { return [p[0], p[1]]; }), { color: '#000', weight: 2, dashArray: '4 4', interactive: false }).addTo(gNav);
  }

  $('bGps').onclick = function () {
    if (N.on) return stopGps();
    if (!stage()) return toast(t('err.needStage'));
    if (!gpsAllowed()) return;
    if (R.on) return toast(t('err.recBusy'), 3500);
    unlockAudio();
    N.on = true; N.watch = navigator.geolocation.watchPosition(onFix, onGpsErr, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    keepAwake(); renderNav();
  };
  function stopGps() {
    if (N.watch != null) navigator.geolocation.clearWatch(N.watch);
    N.on = false; N.watch = null; releaseAwake(); renderNav();
  }
  function onGpsErr(e) {
    if (e.code === 1) { stopGps(); toast(t('err.perm'), 5000); }
    else { $('dGps').textContent = e.code === 3 ? t('gps.wait') : t('gps.err'); $('dGps').className = 'warn'; }
  }
  function onFix(pos) {
    var c = pos.coords, ts = pos.timestamp || Date.now(), prev = N.fix;
    var spd = c.speed != null && c.speed >= 0 ? c.speed : (prev ? RB.hav([prev.lat, prev.lon], [c.latitude, c.longitude]) / Math.max(0.5, (ts - prev.t) / 1000) : 0);
    N.fix = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, spd: spd, t: ts };
    if (CFG.rec && c.accuracy <= CFG.navAcc) {
      var last = N.log[N.log.length - 1];
      if (!last || RB.hav([last[0], last[1]], [c.latitude, c.longitude]) >= 3) { N.log.push([+c.latitude.toFixed(7), +c.longitude.toFixed(7), ts]); if (trail && S.mode === 'nav') trail.addLatLng([c.latitude, c.longitude]); saveNav(); }
    }
    var m = matcher(), r = m ? m.update(c.latitude, c.longitude, c.accuracy, spd) : null;
    if (r) { N.d = r.d; N.match = r; }
    if (S.mode === 'nav') showFix([c.latitude, c.longitude], c.accuracy);
    checkAlerts(); renderNav();
  }
  function navState() {
    var st = stage(); if (!st) return null;
    var f = fac(st), ps = pts(st), x = rawPos(), next = null, then = null, prev = null;
    if (x != null) {
      for (var i = 0; i < ps.length; i++) { if (ps[i].d > x + 5) { next = ps[i]; then = ps[i + 1] || null; prev = ps[i - 1] || null; break; } }
      if (!next && ps.length) prev = ps[ps.length - 1];
    } else { next = ps[0] || null; then = ps[1] || null; }
    return { st: st, f: f, ps: ps, x: x, next: next, then: then, prev: prev, km: x == null ? null : x * f / 1000 };
  }
  function checkAlerts() {
    var s = navState(); if (!s || !s.next || s.x == null || (N.match && N.match.offRoute)) return;
    var dist = (s.next.d - s.x) * s.f, A = alerts();
    for (var i = A.length - 1; i >= 0; i--) {
      var th = A[i], k = s.next.id + ':' + th;
      if (dist <= th && !N.alerted[k]) {
        A.forEach(function (t2) { if (t2 >= th) N.alerted[s.next.id + ':' + t2] = true; });
        // nearest threshold = loudest; the box flashes on the last one
        var lvl = Math.min(3, A.length - i), close = i === A.length - 1;
        beep([800, 1100, 1400][lvl - 1], lvl);
        var wl = RB.warnOf(s.next); // ! / !! / !!!: as many fast high beeps after the usual ones
        if (wl && (close || i === 0)) setTimeout(function () { beep(1900, wl); }, lvl * 220 + 180);
        if (CFG.vib && navigator.vibrate) navigator.vibrate(lvl === 3 ? [200, 80, 200, 80, 200] : lvl === 2 ? [150, 80, 150] : [150]);
        var box = $('dNext'); box.classList.remove('flash'); void box.offsetWidth; if (close) box.classList.add('flash');
        break;
      }
    }
  }
  function boxFill(p, s, kmId, tulipId, textId, inId) {
    if (!p) { $(tulipId).innerHTML = ''; $(textId).innerHTML = inId ? t('nav.noNext') : ''; $(kmId).textContent = ''; if (inId) $(inId).textContent = '--'; return; }
    var idx = s.ps.indexOf(p) + 1, ink = isNight() && !inId ? '#fff' : '#000', ins = instr(p);
    $(kmId).textContent = '#' + idx + '  ' + fmtKm(p.d * s.f / 1000);
    $(tulipId).innerHTML = RB.tulipOf(p, { size: inId ? (innerWidth >= 900 ? 128 : 100) : 52, ink: ink }); // bigger next arrow (v2.22 look)
    $(textId).innerHTML = tagHTML(p) + (ins.main ? '<span>' + RB.esc(ins.main) + '</span>' : '') + (p.note ? '<span class="en">' + RB.esc(p.note) + '</span>' : '') + symsHTML(p, inId ? 34 : 24);
    if (inId) {
      var dist = s.x == null ? null : (p.d - s.x) * s.f;
      var v = dist == null ? '--' : dist >= 1000 ? (dist / 1000).toFixed(2) : String(Math.max(0, Math.round(dist / 10) * 10));
      $(inId).innerHTML = v + (dist == null ? '' : '<small>' + (dist >= 1000 ? 'km' : 'm') + '</small>');
      $(inId).classList.toggle('long', v.length > 3); // ตัวเลขยาวใช้ตัวเล็กลง ให้เห็นครบในช่อง
    }
  }
  // directions in the phone's map app from where we are to a point (needs internet; the roadbook itself does not)
  function stageStart(st) { var p = pts(st)[0]; return p && p.d < 50 ? [p.lat, p.lon] : st.track[0]; }
  function compass(b) { return ['↑ N', '↗ NE', '→ E', '↘ SE', '↓ S', '↙ SW', '← W', '↖ NW'][Math.round(((b % 360) + 360) % 360 / 45) % 8]; }
  function openDirections(lat, lon) {
    var ll = (+lat).toFixed(6) + ',' + (+lon).toFixed(6);
    var url = CFG.navApp === 'waze' ? 'https://waze.com/ul?ll=' + ll + '&navigate=yes' : 'https://www.google.com/maps/dir/?api=1&destination=' + ll + '&travelmode=driving';
    window.open(url, '_blank');
  }
  $('bGo').onclick = function () { var st = stage(); if (st) { var a = stageStart(st); openDirections(a[0], a[1]); } };
  function renderNav() {
    applyNight();
    document.body.classList.toggle('nomap', !CFG.map);
    $('bGps').textContent = N.on ? t('nav.gpsStop') : t('nav.gpsStart'); $('bGps').classList.toggle('primary', !N.on);
    if (S.mode !== 'nav') return;
    var s = navState();
    $('dTotal').textContent = fmtKm(s ? s.km : null, CFG.navDec);
    var base = 0;
    if (s && s.x != null) {
      // partial distance restarts at every roadbook point, or only at control points
      s.ps.forEach(function (p) { if (p.d <= s.x + 5 && (CFG.partial !== 'ctrl' || RB.isControl(p))) base = p.d * s.f / 1000; });
    }
    if (N.manualBase != null && N.manualBase > base) base = N.manualBase;
    $('dPartial').textContent = fmtKm(s && s.km != null ? Math.max(0, s.km - base) : null, CFG.navDec);
    var g = $('dGps');
    if (!N.on) { g.textContent = t('gps.off'); g.className = ''; }
    else if (!N.fix) { g.textContent = t('gps.wait'); g.className = 'warn'; }
    else { g.textContent = 'GPS ±' + Math.round(N.fix.acc) + ' m'; g.className = N.fix.acc > 20 ? 'warn' : ''; }
    $('dSpeed').textContent = N.fix ? Math.round(N.fix.spd * 3.6) + ' km/h' : '-- km/h';
    $('dRec').textContent = CFG.rec && N.on ? t('nav.logged', { n: N.log.length }) : '';
    var off = N.on && N.match && N.match.offRoute && N.fix;
    $('dOff').hidden = !off; if (off) $('dOffM').textContent = Math.round(N.match.off) + ' m';
    // not on the route yet (driving to the stage): how far the start is, and a button to get directions
    var go = null, stg = stage();
    if (N.on && N.fix && stg && stg.track.length && (N.d == null || (N.match && N.match.offRoute && N.match.off > 300))) {
      var a0 = stageStart(stg), dist = RB.hav([N.fix.lat, N.fix.lon], a0);
      if (dist > 300) go = { km: (dist / 1000).toFixed(1), dir: compass(RB.bearing([N.fix.lat, N.fix.lon], a0)) };
    }
    $('dGo').hidden = !go; if (go) $('dGoTxt').textContent = t('go.far', go);
    if (go) $('dOff').hidden = true; // still driving to the stage: the blue bar says it better than "off route"
    renderClock(s);
    if (!s) { boxFill(null, null, 'dNextKm', 'dNextTulip', 'dNextText', 'dNextIn'); boxFill(null, null, 'dThenKm', 'dThenTulip', 'dThenText'); $('dTsd').hidden = true; $('bTsd').hidden = true; return; }
    boxFill(s.next, s, 'dNextKm', 'dNextTulip', 'dNextText', 'dNextIn');
    boxFill(s.then, s, 'dThenKm', 'dThenTulip', 'dThenText');
    var tsd = s.st.tsd && s.st.tsd.length, t0 = N.tsdStart[s.st.id];
    $('dTsd').hidden = !tsd; $('bTsd').hidden = !tsd;
    if (tsd) {
      $('bTsd').textContent = t0 ? t('nav.tsdRunning') : t('nav.tsdStart');
      var sp = s.km != null ? RB.tsdSpeedAt(s.st.tsd, s.km) : null;
      $('dTsdSpeed').textContent = t('nav.target') + ' ' + (sp ? sp + ' km/h' : '--');
      var el = $('dTsdDelta');
      if (t0 && s.km != null) {
        var elapsed = (Date.now() - t0) / 1000, dlt = elapsed - RB.tsdIdeal(s.st.tsd, s.km);
        el.textContent = (dlt >= 0 ? '+' : '−') + (CFG.tsdFmt === 'cmin' ? (Math.abs(dlt) / 60).toFixed(2) + ' min' : Math.abs(dlt).toFixed(1) + ' s');
        el.className = 'tsd-d ' + (dlt > 0.5 ? 'late' : dlt < -0.5 ? 'early' : '');
        $('dTsdElapsed').textContent = (dlt > 0.5 ? t('nav.late') : dlt < -0.5 ? t('nav.early') : t('nav.onTime')) + '  ' + fmtClock(elapsed);
      } else { el.textContent = '--'; el.className = 'tsd-d'; $('dTsdElapsed').textContent = t('nav.tsdHint'); }
    }
  }
  // Rally clock (phone time + offset set to the official clock) and countdown to the next timed control
  function renderClock(s) {
    $('dClock').textContent = fmtTod(rallyNow());
    var due = $('dDue'), nx = null;
    if (s) s.ps.forEach(function (p) { if (!nx && RB.isControl(p) && /^\d{1,2}:\d{2}/.test(p.time || '') && (s.x == null || p.d > s.x + 5)) nx = p; });
    if (!nx) { due.textContent = ''; due.className = 'due'; return; }
    var hm = nx.time.split(':'), now = new Date(rallyNow()), d = new Date(now);
    d.setHours(+hm[0], +hm[1], +(hm[2] || 0), 0);
    var left = Math.round((d - now) / 1000);
    if (left < -43200) left += 86400; else if (left > 43200) left -= 86400;
    due.textContent = (nx.code || nx.type) + ' ' + nx.time + '  ' + (left >= 0 ? t('clock.in') + ' ' + fmtClock(left) : t('clock.over') + ' ' + fmtClock(-left));
    due.className = 'due' + (left < 0 ? ' late' : left <= 60 ? ' soon' : '');
  }
  setInterval(function () {
    if (S.mode === 'nav') { if (N.tsdStart[S.stageId]) renderNav(); else renderClock(navState()); }
    if (S.mode !== 'org' && CFG.night === 'auto') applyNight();
    if ($('setDlg').open && $('sClock')) $('sClock').textContent = fmtTod(rallyNow());
    if (S.mode === 'rec' && R.on) $('rTime').textContent = fmtClock(recElapsed());
  }, 500);

  act($('partialCell'), function () { var s = navState(); if (s && s.km != null) { N.manualBase = s.km; renderNav(); toast(t('toast.partialZero')); } }, true);
  act($('bSync'), function () {
    var s = navState(); if (!s || N.d == null) return toast(t('err.noPos'));
    var best = null; s.ps.forEach(function (p) { var dd = Math.abs(p.d - s.x); if (!best || dd < best.dd) best = { p: p, dd: dd }; });
    if (!best || best.dd * s.f > 400) return toast(t('err.noNearPoint'));
    N.offset[S.stageId] = best.p.d - N.d; N.alerted = {}; N.manualBase = null; saveNav(); renderNav();
    toast(t('toast.synced', { n: s.ps.indexOf(best.p) + 1, km: fmtKm(best.p.d * s.f / 1000) }));
  }, true);
  function nudge(m) { var st = stage(); if (!st) return; N.offset[S.stageId] = offOf() + m / fac(st); saveNav(); renderNav(); }
  act($('bMinus'), function () { nudge(-10); }, true);
  act($('bPlus'), function () { nudge(10); }, true);
  act($('bTsd'), function () {
    var id = S.stageId; if (!id) return;
    if (N.tsdStart[id]) { toast(t('toast.tsdAlready')); return; }
    N.tsdStart[id] = Date.now(); saveNav(); renderNav(); beep(1000, 1); toast(t('toast.tsdStarted'));
  }, true);
  $('bMore').onclick = function () { $('moreDlg').showModal(); };
  $('oSet').onclick = function () { $('moreDlg').close(); openSettings(); };
  act($('oTsdReset'), function () { delete N.tsdStart[S.stageId]; saveNav(); renderNav(); toast(t('toast.tsdReset')); }, true);
  act($('oOffReset'), function () { delete N.offset[S.stageId]; saveNav(); renderNav(); toast(t('toast.offReset')); }, true);
  $('oLog').onclick = exportLog;
  $('oLogClear').onclick = function () {
    ask({ title: t('confirm.logClear'), body: t('confirm.logClearBody', { n: N.log.length }), ok: t('more.logClear'), danger: true }).then(function (ok) {
      if (ok) { N.log = []; saveNav(); gNav.clearLayers(); gpsMarker = accCircle = null; navDrawStatic(); renderNav(); }
    });
  };
  function exportLog() {
    if (!N.log.length) return toast(t('err.noLog'));
    var st = stage(), nm = (st ? st.name : 'run') + '_' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '');
    download(safeName(nm) + '.gpx', RB.logGPX(nm, N.log), 'application/gpx+xml');
  }

  // ---------- Settings screen ----------
  var swReg = null, offerUpdate = function () {};
  function segH(key, opts) {
    return '<div class="seg wide" data-seg="' + key + '">' + opts.map(function (o) {
      return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (String(CFG[key]) === String(o[0])) + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function chkH(key, label) { return '<label class="check"><input type="checkbox" data-chk="' + key + '"' + (CFG[key] ? ' checked' : '') + '> <span>' + label + '</span></label>'; }
  function numH(key, label, unit, min, max) { return '<label class="field num">' + label + '<span><input inputmode="numeric" data-num="' + key + '" data-min="' + min + '" data-max="' + max + '" value="' + CFG[key] + '"> ' + unit + '</span></label>'; }
  function rowH(label, ctl) { return '<div class="set-row"><span class="set-lbl">' + label + '</span>' + ctl + '</div>'; }
  function grpH(title, body, note) { return '<section class="group"><h3>' + title + '</h3>' + body + (note ? '<p class="note">' + note + '</p>' : '') + '</section>'; }
  function renderSettings() {
    var A = CFG.alerts || DEF.alerts;
    var langs = Object.keys(I18N).map(function (k) { return [k, I18N[k]._name]; });
    var off = CFG.clockOffset || 0, offS = (off >= 0 ? '+' : '−') + (Math.abs(off) / 1000).toFixed(0) + ' s';
    $('setBody').innerHTML =
      grpH(t('set.general'),
        rowH(t('file.lang'), '<div class="seg wide" id="sLang">' + langs.map(function (l) { return '<button type="button" data-lang="' + l[0] + '" aria-pressed="' + (l[0] === LANG) + '">' + l[1] + '</button>'; }).join('') + '</div>') +
        rowH(t('set.theme'), segH('theme', [['royal', t('theme.royal')], ['green', t('theme.green')], ['speed', t('theme.speed')], ['champion', t('theme.champion')]])) +
        rowH(t('set.night'), segH('night', [['off', t('set.off')], ['on', t('set.on')], ['auto', t('set.nightAuto')]])) +
        rowH(t('set.navDec'), segH('navDec', [[2, '0.00'], [3, '0.000']])),
        t('set.decNote')) +

      grpH(t('set.clock'),
        '<div class="clock-set"><b id="sClock">' + fmtTod(rallyNow()) + '</b><span>' + t('set.offset') + ' ' + offS + '</span></div>' +
        '<div class="row2"><label class="field">' + t('set.clockIn') + '<input id="sClockIn" type="time" step="1"></label><button type="button" id="sClockSet" class="primary">' + t('set.clockSet') + '</button></div>' +
        '<div class="row3"><button type="button" data-off="-1000">−1 s</button><button type="button" data-off="1000">+1 s</button><button type="button" data-off="0">' + t('set.clockClear') + '</button></div>' +
        rowH(t('set.tsdFmt'), segH('tsdFmt', [['s', t('set.sec')], ['cmin', t('set.cmin')]])),
        t('set.clockNote')) +

      grpH(t('set.nav'),
        '<div class="alerts"><span class="set-lbl">' + t('set.alerts') + '</span><div class="row3">' + [0, 1, 2].map(function (i) { return '<input inputmode="numeric" data-alert="' + i + '" value="' + (A[i] || '') + '" aria-label="' + t('set.alerts') + ' ' + (i + 1) + '">'; }).join('') + '</div></div>' +
        chkH('sound', t('more.sound')) + chkH('vib', t('more.vib')) + chkH('map', t('more.map')) + chkH('rec', t('more.rec')) +
        rowH(t('set.partial'), segH('partial', [['point', t('set.partialPoint')], ['ctrl', t('set.partialCtrl')]])) +
        chkH('hold', t('set.hold')) +
        numH('offRoute', t('set.offRoute'), 'm', 15, 200) + numH('navAcc', t('set.navAcc'), 'm', 10, 200),
        t('set.navNote')) +

      grpH(t('set.rec'), chkH('markFx', t('set.markFx')) + numH('recAcc', t('set.recAcc'), 'm', 5, 100), t('set.recNote')) +

      grpH(t('set.map'),
        rowH(t('set.layer'), segH('layer', [['osm', t('fab.map')], ['sat', t('fab.sat')]])) +
        rowH(t('set.drawMode'), segH('drawSnap', [[true, t('draw.snap')], [false, t('draw.line')]])) +
        rowH(t('set.navApp'), segH('navApp', [['gmaps', 'Google Maps'], ['waze', 'Waze']])) +
        '<div class="set-row"><span class="set-lbl" id="sTiles">' + t('set.tilesCounting') + '</span><button type="button" id="sTilesClear">' + t('set.tilesClear') + '</button></div>') +

      grpH(t('set.docs'),
        rowH(t('set.paper'), segH('paper', [['A5', 'A5'], ['A4', 'A4']])) +
        rowH(t('set.coordFmt'), segH('coordFmt', [['ddm', "N 15° 30.123'"], ['dec', '15.502050']])) +
        rowH(t('set.curve'), segH('curve', [['sharp', t('curve.sharp')], ['soft', t('curve.soft')], ['wide', t('curve.wide')], ['gps', t('curve.gps')]])) +
        rowH(t('set.lineW'), segH('lineW', [['6', t('lineW.thick')], ['4.5', t('lineW.mid')], ['3.5', t('lineW.thin')]])) +
        rowH(t('set.xlLang'), segH('xlLang', [['both', t('xlLang.both')], ['th', 'ไทย'], ['en', 'English']])) +
        rowH(t('set.xlFont'), segH('xlFont', [['normal', t('xlFont.normal')], ['large', t('xlFont.large')], ['xl', t('xlFont.xl')]])) +
        rowH(t('set.xlPageNo'), segH('xlPageNo', [['off', t('xlPageNo.off')], ['on', t('xlPageNo.on')]])) +
        rowH(t('set.splitM'), segH('splitBox', [['0', t('splitM.off')], ['50', '≤ 50 m'], ['100', '≤ 100 m'], ['200', '≤ 200 m']])) +
        chkH('refMark', t('set.refMark')) + chkH('xlPhotos', t('set.xlPhotos')),
        '<button type="button" id="sSaveDrive">' + t('set.saveDrive') + '</button>',
        t('set.docsNote')) +

      grpH(t('set.data'),
        chkH('backup', t('set.backupRemind')) +
        '<p class="note" id="sBackupInfo">' + (META.backupAt ? t('set.lastBackup', { d: new Date(META.backupAt).toLocaleString(LANG === 'th' ? 'th-TH' : 'en-GB') }) : t('set.neverBackup')) + '</p>' +
        '<div class="row2"><button type="button" id="sBackup">' + t('file.saveJson') + '</button><button type="button" id="sBackupPh">' + t('file.saveJsonPh') + '</button></div>' +
        '<p class="note" id="sStore"></p>') +

      grpH(t('set.about'),
        '<div class="kv"><span>' + t('set.version') + '</span><b>' + APP_VER + '</b></div>' +
        '<button type="button" id="sUpdate">' + t('set.checkUpdate') + '</button><button type="button" id="sForceUpdate">' + t('set.forceUpdate') + '</button><p class="note" id="sUpdMsg" role="status"></p>');

    var body = $('setBody');
    body.querySelectorAll('[data-seg]').forEach(function (g) {
      g.onclick = function (e) {
        var b = e.target.closest('[data-v]'); if (!b) return;
        var k = g.dataset.seg, v = b.dataset.v;
        CFG[k] = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v;
        cfgChanged(k); renderSettings();
      };
    });
    $('sLang').onclick = function (e) { var b = e.target.closest('[data-lang]'); if (b) setLang(b.dataset.lang); };
    body.querySelectorAll('[data-chk]').forEach(function (c) { c.onchange = function () { CFG[c.dataset.chk] = c.checked; cfgChanged(c.dataset.chk); }; });
    body.querySelectorAll('[data-num]').forEach(function (inp) {
      inp.onchange = function () {
        var v = parseFloat(inp.value), lo = +inp.dataset.min, hi = +inp.dataset.max;
        if (!(v >= lo && v <= hi)) { toast(t('set.range', { a: lo, b: hi })); inp.value = CFG[inp.dataset.num]; return; }
        CFG[inp.dataset.num] = Math.round(v); cfgChanged(inp.dataset.num);
      };
    });
    body.querySelectorAll('[data-alert]').forEach(function (inp) {
      inp.onchange = function () {
        var a = (CFG.alerts || DEF.alerts).slice(), v = parseFloat(inp.value);
        a[+inp.dataset.alert] = v > 0 && v <= 2000 ? Math.round(v) : 0;
        if (!a.some(function (x) { return x > 0; })) { toast(t('set.alertNeed')); inp.value = (CFG.alerts || [])[+inp.dataset.alert] || ''; return; }
        CFG.alerts = a; cfgChanged('alerts');
      };
    });
    $('sClockSet').onclick = function () {
      var v = $('sClockIn').value; if (!v) return toast(t('set.clockNeed'));
      var hm = v.split(':'), now = new Date(), d = new Date(now);
      d.setHours(+hm[0], +hm[1], +(hm[2] || 0), 0);
      var o = d - now; if (o > 43200000) o -= 86400000; else if (o < -43200000) o += 86400000;
      CFG.clockOffset = o; cfgChanged('clockOffset'); renderSettings(); toast(t('set.clockDone', { t: fmtTod(rallyNow()) }));
    };
    body.querySelectorAll('[data-off]').forEach(function (b) {
      b.onclick = function () { var d = +b.dataset.off; CFG.clockOffset = d ? (CFG.clockOffset || 0) + d : 0; cfgChanged('clockOffset'); renderSettings(); };
    });
    $('sBackup').onclick = function () { backupJson(false); renderSettings(); };
    $('sBackupPh').onclick = function () { backupJson(true).then(renderSettings); };
    $('sSaveDrive').onclick = function () { saveToDrive(); };
    $('sTilesClear').onclick = function () {
      if (!window.caches) return;
      ask({ title: t('set.tilesClearTitle'), body: t('set.tilesConfirm'), ok: t('set.tilesClear'), danger: true }).then(function (ok) {
        if (ok) caches.delete('rb-tiles').then(function () { renderSettings(); toast(t('set.tilesCleared')); });
      });
    };
    $('sUpdate').onclick = checkForUpdate;
    $('sForceUpdate').onclick = function () {
      // ask the server for the newest files, switch to them as soon as they are in, then reload
      if (!swReg) return toast(t('set.noUpdate'), 3000);
      updMsg(t('set.checking'));
      swReg.update().catch(function () {}).then(function () {
        var w = swReg.waiting || swReg.installing;
        if (!w) return updMsg(t('set.upToDate', { v: APP_VER }));
        var go = function () { if (swReg.waiting) swReg.waiting.postMessage('skip'); };
        if (swReg.waiting) go(); else w.addEventListener('statechange', function () { if (w.state === 'installed') go(); });
        toast(t('toast.update'), 5000);
      });
    };
    if (window.caches) caches.open('rb-tiles').then(function (c) { return c.keys(); }).then(function (k) { if ($('sTiles')) $('sTiles').textContent = t('set.tiles', { n: k.length }); }).catch(function () {});
    else $('sTiles').textContent = '';
    if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) {
      if ($('sStore')) $('sStore').textContent = t('set.storage', { mb: ((e.usage || 0) / 1048576).toFixed(1) });
    }).catch(function () {});
  }
  function cfgChanged(k) {
    saveCfg();
    RB.setRef(CFG.refMark !== false); RB.setLineW(CFG.lineW);
    if (k === 'lineW') renderAll();
    if (k === 'layer') setLayer(CFG.layer === 'sat');
    if ((k === 'offRoute' || k === 'navAcc') && N.matcher) { N.matcher.maxOff = CFG.offRoute; N.matcher.maxAcc = CFG.navAcc; }
    if (k === 'map') setTimeout(function () { map.invalidateSize(); }, 60);
    if (k === 'alerts') N.alerted = {};
    if (k === 'theme') applyTheme();
    applyNight(); renderAll();
  }
  function openSettings() { renderSettings(); $('setDlg').showModal(); }
  $('bSet').onclick = openSettings;
  $('setReset').onclick = function () {
    ask({ title: t('set.reset'), body: t('set.resetConfirm'), ok: t('set.reset') }).then(function (ok) {
      if (!ok) return;
      var keep = { lang: CFG.lang, clockOffset: CFG.clockOffset };
      CFG = Object.assign({}, DEF, keep); saveCfg();
      setLayer(false); if (N.matcher) { N.matcher.maxOff = CFG.offRoute; N.matcher.maxAcc = CFG.navAcc; }
      applyTheme(); applyNight(); renderAll(); renderSettings(); toast(t('set.resetDone'));
    });
  };
  function updMsg(msg) { var el = $('sUpdMsg'); if (el) el.textContent = msg; }
  function checkForUpdate() {
    if (!swReg) return updMsg(t('set.noUpdate'));
    updMsg(t('set.checking'));
    swReg.update().then(function () {
      setTimeout(function () {
        if (swReg.waiting || swReg.installing) {
          updMsg(t('set.updateReady'));
          if (swReg.waiting) offerUpdate(swReg.waiting);
        } else updMsg(t('set.upToDate', { v: APP_VER }));
      }, 1500);
    }).catch(function () { updMsg(t('set.updateFail')); });
  }

  // ---------- Save to Google Drive ----------
  function saveToDrive() {
    buildBackup(true).then(function (b) {
      var file = new File([b.text], b.name, { type: 'application/json' });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        return navigator.share({ title: P.name, files: [file] }).then(backupDone).catch(function (e) {
          if (e && e.name === 'AbortError') return; // closed the share sheet
          toast(t('set.driveError'), 3000);
        });
      }
      // no share sheet with files here (most computers): save the file instead
      download(b.name, b.text, 'application/json'); backupDone(); toast(t('set.driveNotSupported'), 4000);
    }).catch(function () { toast(t('ph.fail'), 3000); });
  }

  // ---------- Render all ----------
  function renderAll() {
    RB.setMySym(P.mySym); drawPlaces(); renderBookList(); linesBtn();
    $('projName').value = P.name || '';
    $('storeNote').textContent = store.mem ? t('file.storeMem') : t('file.storeOk');
    renderStageSel(); drawTracks(); drawPins(); drawSuggest(); renderRB(); renderStagePanel(); renderNav(); renderRec(); renderEvent();
  }
  setLayer(CFG.layer === 'sat');
  RB.setRef(CFG.refMark !== false); RB.setLineW(CFG.lineW);
  // road shapes are redrawn with the current rules each time the app opens
  P.stages.forEach(function (st) { (st.points || []).forEach(function (p) { if (p.curve === 'gps') refreshShape(st, p); }); });
  applyI18n(); applyTheme(); renderAll(); fitStage();
  if (fixedStops) setTimeout(function () { toast(t('toast.stopFixed', { n: fixedStops }), 6000); }, 600);
  if (R.startT) toast(t('rec.restored'), 4000);
  else if (CFG.backup && P.stages.length && META.dirtySince && Date.now() - META.dirtySince > 86400000) {
    toast(t('backup.remind'), 15000); $('toast').onclick = function () { $('toast').hidden = true; backupJson(false); };
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  // ---------- Service worker ----------
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    offerUpdate = function (w) {
      if (!w || !navigator.serviceWorker.controller) return;
      toast(t('toast.update'), 600000);
      $('toast').onclick = function () { w.postMessage('skip'); };
    };
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      swReg = reg;
      // a version downloaded while the app was closed waits here; offer it on every open
      if (reg.waiting) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        nw && nw.addEventListener('statechange', function () { if (nw.state === 'installed') offerUpdate(nw); });
      });
      var check = function () { reg.update().catch(function () {}); };
      check();
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') check(); });
    }).catch(function () {});
    var reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (!reloaded) { reloaded = true; location.reload(); } });
  }
  // test hook, only with ?debug in the address
  if (/[?&]debug\b/.test(location.search)) window.__rb = { get P() { return P; }, get S() { return S; }, evo: function (l, st) { return exportEventOverview(l, st); }, evPage: function () { return eventPage(driveOrder(P.stages).filter(function (st) { return st.track.length > 1; })).then(function (c) { return c.toDataURL('image/png'); }); }, evPage: function () { return eventPage(driveOrder(P.stages).filter(function (st) { return st.track.length > 1; })).then(function (c) { return c.toDataURL('image/png'); }); }, map: map, sat: sat, selectStage: selectStage };
})();
