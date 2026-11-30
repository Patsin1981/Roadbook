/* Roadbook → Excel in the event's "SS Form" layout (one sheet per stage).
   Columns: B No. | C Total | D Partial | E Direction (tulip image) | F:J Information | K Distance regress
   Total and regress are live formulas, so editing a Partial value in Excel updates the rest. */
(function (root) {
  'use strict';
  var FONT = 'Tahoma';
  var THIN = { style: 'thin', color: { argb: 'FF000000' } };
  var BOX = { top: THIN, left: THIN, bottom: THIN, right: THIN };
  var ROWS_PER_PAGE = 5;      // matches the printed form and the WRC roadbook
  var DATA_ROW_H = 126;       // points: 5 boxes a page with room to spare, so Google Sheets and printers that ignore
                              // the manual page breaks still put 5 (not 4) boxes on each A5 / A4 page
  var ROW_PX = DATA_ROW_H * 4 / 3;
  var DIR_W = 27.4, DIR_PX = Math.floor(DIR_W * 7 + 5); // direction column (E) in characters and in pixels
  var FIRST = 8;
  var TOT_W = 15.5, INFO_G = 16.8; // Total column widened for the bigger numbers, taken from the information box (page width unchanged)
  // instruction text sizes (pt) for the "font size in the Excel book" setting
  // numbers in a split box are smaller: two values share the cell with the diagonal line
  var XL_SPLIT = { normal: { tot: 14, num: 12 }, large: { tot: 17, num: 14 }, xl: { tot: 19, num: 16 } };
  var XL_FONT = { normal: { th: 16, en: 13, tot: 20, num: 16 }, large: { th: 20, en: 16, tot: 26, num: 20 }, xl: { th: 24, en: 18, tot: 28, num: 22 } };              // first data row

  // page numbers are off by default: the printed book has other pages too and is numbered when it is put together
  // footer: the same on every page (Google Sheets prints one footer for the whole file), so no stage name in it
  function footLabel(ctx) {
    var n = (ctx.project && ctx.project.name) || '', b = ctx.book || '';
    return b && n.toLowerCase().indexOf(b.toLowerCase()) < 0 ? n + ' \u2013 ' + b : n;
  }
  function footer(ctx) { return '&C&"Tahoma"&9' + footLabel(ctx) + pageNo(ctx.cfg); }
  // short stage label for the page-edge band: "SS3, SS7" out of "SS3, SS7 คลองตะเคียน"
  function shortSS(name) {
    var m = String(name || '').match(/SS\s*\d+/gi);
    return m ? m.map(function (s) { return s.replace(/\s+/g, '').toUpperCase(); }).join(', ') : name;
  }
  function pageNo(cfg) { return cfg.xlPageNo === 'on' ? '   &P' : ''; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function ddm(v, pos, neg) {
    var h = v >= 0 ? pos : neg, a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
    return h + ' ' + d + '° ' + (m < 10 ? '0' : '') + m.toFixed(3) + "'";
  }
  function coordText(p, fmt) {
    return fmt === 'dec' ? p.lat.toFixed(6) + ', ' + p.lon.toFixed(6) : ddm(p.lat, 'N', 'S') + '\n' + ddm(p.lon, 'E', 'W');
  }
  function sheetName(name, used) {
    var base = String(name || 'Stage').replace(/[\\\/\?\*\[\]:]/g, ' ').trim().slice(0, 28) || 'Stage', n = base, i = 2;
    while (used[n.toLowerCase()]) n = base.slice(0, 26) + ' ' + (i++);
    used[n.toLowerCase()] = 1; return n;
  }
  function minutesBetween(a, b) {
    if (!/^\d{1,2}:\d{2}/.test(a || '') || !/^\d{1,2}:\d{2}/.test(b || '')) return null;
    var x = a.split(':'), y = b.split(':');
    var m = (+y[0] * 60 + +y[1]) - (+x[0] * 60 + +x[1]);
    if (m <= 0) m += 1440;
    return m;
  }
  function cellStyle(c, o) {
    c.font = { name: FONT, size: o.size || 12, bold: !!o.bold, color: o.color ? { argb: o.color } : undefined };
    c.alignment = { horizontal: o.h || 'center', vertical: o.v || 'middle', wrapText: true };
    if (o.border !== false) c.border = BOX;
    if (o.fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: o.fill } };
    if (o.fmt) c.numFmt = o.fmt;
  }
  function boxRange(ws, r1, c1, r2, c2) {
    for (var r = r1; r <= r2; r++) for (var c = c1; c <= c2; c++) ws.getCell(r, c).border = BOX;
  }

  // ---- photo pages: control photos (2 a page) before a leg, other pictures (2 x 2) after it ----
  var EMU = 9525, PCOL_W = 10, PCOL_PX = 75; // Excel draws a width-10 column 75 px wide
  function photoSheet(wb, ctx, name, title, items, perRow, used, jobs) {
    var cfg = ctx.cfg;
    var ws = wb.addWorksheet(sheetName(name, used), {
      pageSetup: {
        paperSize: cfg.paper === 'A4' ? 9 : 11, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
        margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.4, header: 0.15, footer: 0.15 }
      },
      views: [{ showGridLines: false }]
    });
    ws.headerFooter.oddFooter = footer(ctx);
    var cols = [{ width: 2 }]; for (var i = 0; i < 8; i++) cols.push({ width: PCOL_W }); cols.push({ width: 2 });
    ws.columns = cols;
    ws.mergeCells(1, 2, 1, 9);
    var tc = ws.getCell(1, 2); tc.value = title; cellStyle(tc, { size: 16, bold: true, border: false, h: 'left' });
    ws.getRow(1).height = 30;
    var span = 8 / perRow, capH = perRow === 1 ? 24 : 34, imgH = perRow === 1 ? 255 : 215, r = 2, capRow = 0, imgRow = 0;
    items.forEach(function (it, k) {
      var col = k % perRow, gridRow = Math.floor(k / perRow);
      if (col === 0) {
        if (gridRow > 0 && gridRow % 2 === 0) ws.getRow(r - 1).addPageBreak();
        capRow = r; imgRow = r + 1;
        ws.getRow(capRow).height = capH; ws.getRow(imgRow).height = imgH; ws.getRow(r + 2).height = 10;
        r += 3;
      }
      var c1 = 2 + col * span, c2 = c1 + span - 1;
      ws.mergeCells(capRow, c1, capRow, c2); ws.mergeCells(imgRow, c1, imgRow, c2);
      var cap = ws.getCell(capRow, c1); cap.value = it.cap;
      cellStyle(cap, { size: perRow === 1 ? 13 : 11, bold: true, border: false, h: 'left', v: 'bottom' });
      boxRange(ws, imgRow, c1, imgRow, c2);
      (function (c1, imgRow) {
        jobs.push(ctx.photo(it.id).then(function (img) {
          if (!img) { var c = ws.getCell(imgRow, c1); c.value = '(no photo)'; cellStyle(c, { size: 11, color: 'FF888888' }); return; }
          var boxW = span * PCOL_PX * 0.9 - 10, boxH = imgH * 4 / 3 - 14, k = Math.min(boxW / img.w, boxH / img.h);
          var w = Math.round(img.w * k), h = Math.round(img.h * k), x = 5 + (boxW - w) / 2, y = 5 + (boxH - h) / 2;
          var id = wb.addImage({ base64: img.b64, extension: 'jpeg' });
          ws.addImage(id, {
            tl: { nativeCol: c1 - 1 + Math.floor(x / PCOL_PX), nativeColOff: Math.round((x % PCOL_PX) * EMU), nativeRow: imgRow - 1, nativeRowOff: Math.round(y * EMU) },
            ext: { width: w, height: h }, editAs: 'oneCell'
          });
        }));
      })(c1, imgRow);
    });
    return ws;
  }
  function kmTxt(v, cfg) { return v.toFixed(cfg.navDec === 3 ? 3 : 2) + ' km'; }

  // ---- shared with the PDF book (book-pdf.js) ----
  // boxes of the book: two instructions closer than cfg.splitBox (off by default since v2.12.1: it merged too many boxes) share one box, split by a
  // diagonal line (WRC). Controls (TC, START, FINISH…) always get a box of their own.
  function splitLimit(cfg) { var m = +cfg.splitBox || 0; return m > 0 ? m : 0; }
  function boxes(ps, f, cfg, isControl) {
    var lim = splitLimit(cfg), out = [];
    var ok = function (p) { return !isControl(p) && p.type !== 'START' && p.type !== 'FINISH'; };
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], q = ps[i + 1];
      if (lim && q && i > 0 && ok(p) && ok(q) && (q.d - p.d) * f <= lim + 0.5) { out.push([p, q]); i++; }
      else out.push([p]);
    }
    return out;
  }
  // information box text: [{ text, role: 'base' | 'main' | 'second' }], red for danger points
  function infoParts(p, ctx, seeNo) {
    var cfg = ctx.cfg, t = ctx.t, lines = [], out = [];
    var xl = cfg.xlLang || 'both', second = '';
    var main = xl === 'en' ? (p.en || p.th) : xl === 'th' ? (p.th || p.en) : (p.th || p.en);
    if (xl === 'both' && p.th && p.en && p.en.trim() !== p.th.trim()) second = p.en;
    var code = p.code || (ctx.isControl(p) ? p.type : '');
    // don't repeat the code when the instruction already says it (e.g. code START, text "START SS1")
    if (code && main && main.toUpperCase().indexOf(code.toUpperCase()) >= 0) code = '';
    var wl = p.type === 'DANGER' ? (p.danger || 1) : (p.warn || 0), head = (wl ? '!'.repeat(wl) + ' ' : '') + code;
    if (head.trim() || p.time) lines.push((head.trim() + (p.time ? '  ' + p.time : '')).trim());
    if (p.place) lines.push(p.place);
    var after = [];
    if (p.note) after.push(p.note);
    if (ctx.isControl(p)) after.push(coordText(p, cfg.coordFmt));
    if (seeNo && seeNo[p.id]) after.push('(' + t('xl.seePhoto', { n: seeNo[p.id] }) + ')');
    if (lines.length) out.push({ text: lines.join('\n'), role: 'base' });
    if (main) out.push({ text: main, role: 'main' });
    if (second) out.push({ text: second, role: 'second' });
    if (after.length) out.push({ text: after.join('\n'), role: 'base' });
    return { red: p.type === 'DANGER', parts: out };
  }
  // header block of a leg page (From / To / Distance / Time allowed / Average / Leg / Section)
  function legHead(st, ps, ctx) {
    var f = st.factor > 0 ? st.factor : 1, isSS = (st.kind || 'ss') === 'ss';
    var ctrls = ps.filter(ctx.isControl);
    var from = ps[0], to = ctrls.length ? ctrls[ctrls.length - 1] : ps[ps.length - 1];
    var label = function (p) {
      if (!p) return '';
      // header shows code + place (not the turn instruction), e.g. "TC1 บ้านโคกสูง"
      var s = p.code || (ctx.isControl(p) ? p.type : '');
      var place = (p.place || '').trim();
      if (!s && !place) place = p.th || p.en || '';
      return (s && place && place.indexOf(s) < 0 ? s + ' ' + place : s || place).trim();
    };
    var total = ps.length ? ps[ps.length - 1].d * f / 1000 : (st.track && st.track.length ? (st._len || 0) * f / 1000 : 0);
    var timeA = from && to ? minutesBetween(from.time, to.time) : null;
    var speed = st.tsd && st.tsd.length ? st.tsd[0].kmh : null;
    return { isSS: isSS, from: label(from), to: label(to), total: total, timeA: timeA, avg: timeA ? total / (timeA / 60) : speed, leg: st.leg || '', section: st.section || '' };
  }

  // ctx: { project, stages, cfg, t, tulipPng(point) -> Promise<base64>, isControl, typeLabel }
  function build(ExcelJS, ctx) {
    var wb = new ExcelJS.Workbook();
    wb.creator = 'Rally Roadbook';
    wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    var used = {}, t = ctx.t, cfg = ctx.cfg;
    var fmt = cfg.navDec === 3 ? '0.000' : '0.00';
    var jobs = [];

    var ev = ctx.event || { logos: [] };
    // first page of the book: the whole-event overview (one picture shaped like the page)
    if (ctx.eventOverview) {
      var eo = wb.addWorksheet(sheetName('Overview', used), {
        pageSetup: {
          paperSize: cfg.paper === 'A4' ? 9 : 11, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true,
          margins: { left: 0.3, right: 0.3, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 }
        },
        views: [{ showGridLines: false }]
      });
      eo.headerFooter.oddFooter = footer(ctx);
      eo.columns = [{ width: 2 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 2 }];
      jobs.push(ctx.eventOverview().then(function (img) {
        if (!img) { eo.getCell('B2').value = 'Overview'; eo.getCell('B3').value = t('xl.noOverview'); return; }
        var W = 7 * 11 * 7.2, H = W * img.h / img.w, id = wb.addImage({ base64: img.b64, extension: img.ext || 'png' });
        eo.addImage(id, { tl: { col: 1, row: 0 }, ext: { width: W, height: H }, editAs: 'oneCell' });
        var c = eo.getCell(Math.ceil(H / 20) + 1, 8); c.value = ' '; c.font = { name: FONT, size: 8, color: { argb: 'FFFFFFFF' } };
      }));
    }
    ctx.stages.forEach(function (st) {
      var kind = st.kind || 'ss';
      if (kind === 'service' || kind === 'pf') return; // zones have no roadbook page of their own (WRC)
      var isSS = kind === 'ss';
      var f = st.factor > 0 ? st.factor : 1;
      // ---- Overview sheet (same order as the event book: overview, then the stage roadbook) ----
      if (ctx.overview && isSS) {
        var ov = wb.addWorksheet(sheetName('Overview ' + st.name, used), {
          pageSetup: {
            paperSize: cfg.paper === 'A4' ? 9 : 11, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true,
            margins: { left: 0.3, right: 0.3, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 }
          },
          views: [{ showGridLines: false }]
        });
        ov.headerFooter.oddFooter = footer(ctx);
        ov.columns = [{ width: 2 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 11 }, { width: 2 }];
        // the page is one picture (logos, titles and map drawn by the app), as wide as the page:
        // its shape matches the printable area, so it fills one page with fit-to-width (Google Sheets) or fit-to-page (Excel)
        var stripW = 7 * 11 * 7.2;
        (function (ov, st) {
          jobs.push(ctx.overview(st).then(function (img) {
            if (!img) { ov.getCell('B2').value = 'Overview ' + st.name; ov.getCell('B3').value = t('xl.noOverview'); return; }
            var id = wb.addImage({ base64: img.b64, extension: img.ext || 'png' }), W = stripW, H = W * img.h / img.w;
            ov.addImage(id, { tl: { col: 1, row: 0 }, ext: { width: W, height: H }, editAs: 'oneCell' });
            // an (invisible) cell under the picture so every program prints the whole picture
            var endRow = Math.ceil(H / 20) + 1, c = ov.getCell(endRow, 8);
            c.value = ' '; c.font = { name: FONT, size: 8, color: { argb: 'FFFFFFFF' } };
          }));
        })(ov, st);
      }
      var ps = st.points.slice().sort(function (a, b) { return a.d - b.d; });
      // a merged leg (SS + Free run / road): only the special-stage part gets the SS tint and edge band
      var ssR = isSS && ctx.ssRange ? ctx.ssRange(st) : null;
      var inSS = function (p) { return isSS && (!ssR || ssR.b <= ssR.a || (p.d >= ssR.a - 1 && p.d <= ssR.b + 1)); };
      // photos marked "in book": controls get their own page before the roadbook, the rest go to a pictures page after it
      var bxs = boxes(ps, f, cfg, ctx.isControl), boxNo = {};
      bxs.forEach(function (b, k) { b.forEach(function (p) { boxNo[p.id] = k + 1; }); });
      var ctrlPh = [], otherPh = [], seeNo = {};
      if (ctx.photo) ps.forEach(function (p) {
        (p.photos || []).filter(function (x) { return x.book; }).forEach(function (x) {
          var km = kmTxt(p.d * f / 1000, cfg), txt = ctx.instr ? ctx.instr(p) : (p.th || p.en || '');
          if (ctx.isControl(p)) ctrlPh.push({ id: x.id, cap: [p.code || p.type, p.place || txt, p.time, km].filter(Boolean).join('   ') });
          else { otherPh.push({ id: x.id, cap: [t('ph.box', { n: boxNo[p.id] }), km, txt].filter(Boolean).join('  ·  ') }); seeNo[p.id] = boxNo[p.id]; }
        });
      });
      if (ctrlPh.length) photoSheet(wb, ctx, st.name + ' ' + t('xl.ctrlPhotos'), st.name + '  ' + t('xl.ctrlPhotos'), ctrlPh, 1, used, jobs);
      var ws = wb.addWorksheet(sheetName(st.name, used), {
        pageSetup: {
          paperSize: cfg.paper === 'A4' ? 9 : 11, orientation: 'portrait',
          fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
          margins: { left: 0.25, right: 0.25, top: 0.3, bottom: 0.4, header: 0.15, footer: 0.15 }
        },
        views: [{ state: 'frozen', ySplit: 7, showGridLines: false }]
      });
      ws.pageSetup.printTitlesRow = '1:7';
      ws.headerFooter.oddFooter = footer(ctx);
      ws.columns = [
        // B is only a spacer now: the box number sits inside the direction box (WRC), so E gets the room
        { width: 1.5 }, { width: 1.5 }, { width: TOT_W }, { width: 11 }, { width: DIR_W },
        { width: 2.4 }, { width: INFO_G }, { width: 9.2 }, { width: 9 }, { width: 11 }, { width: 13 }, { width: isSS ? 4.5 : 1 }
      ];
      // ---- header block (rows 2-4) ----
      var lh = legHead(st, ps, ctx);
      var total = lh.total, timeA = lh.timeA, speed = st.tsd && st.tsd.length ? st.tsd[0].kmh : null;
      ws.getRow(1).height = 22;
      ws.mergeCells('C1:G1'); ws.mergeCells('H1:K1');
      var e1 = ws.getCell('C1'); e1.value = (ctx.project && ctx.project.name) || ''; cellStyle(e1, { size: 10, border: false, h: 'left', v: 'bottom' });
      if (ctx.book) { var g1 = ws.getCell('H1'); g1.value = ctx.book; cellStyle(g1, { size: 15, bold: true, border: false, h: 'right', v: 'bottom' }); }
      [2, 3, 4].forEach(function (r) { ws.getRow(r).height = 44.4; });
      ws.mergeCells('C2:E2'); ws.mergeCells('C3:E3'); ws.mergeCells('C4:E4');
      ws.mergeCells('J2:J3'); ws.mergeCells('K2:K3');
      // small caption + big value in one cell, e.g. "From  TC1 บ้านโคกสูง"
      var capVal = function (cap, val) { return { richText: [{ text: cap + '   ', font: { name: FONT, size: 9 } }, { text: val || '', font: { name: FONT, size: 16, bold: true } }] }; };
      var hv = [
        ['C2', capVal('From', lh.from), { size: 16, bold: true, h: 'left' }],
        ['C3', capVal('To', lh.to), { size: 16, bold: true, h: 'left' }],
        ['C4', capVal(isSS ? 'Special stage' : 'Liaison', st.name), { size: 16, bold: true, h: 'left' }],
        ['G2', 'Distance', { size: 11, h: 'left' }], ['H2', +total.toFixed(3), { size: 16, bold: true, fmt: fmt }], ['I2', 'KM', { size: 11 }],
        ['G3', 'Time Allowed', { size: 11, h: 'left' }], ['H3', timeA, { size: 16, bold: true }], ['I3', 'Min', { size: 11 }],
        ['G4', 'Average speed', { size: 11, h: 'left' }], ['I4', 'km/h', { size: 11 }],
        ['J2', 'Leg No.', { size: 10 }], ['K2', st.leg || '', { size: 16, bold: true }],
        ['J4', 'Section\nNo.', { size: 10 }], ['K4', st.section || '', { size: 16, bold: true }]
      ];
      hv.forEach(function (x) { var c = ws.getCell(x[0]); if (x[1] != null && x[1] !== '') c.value = x[1]; cellStyle(c, x[2]); });
      ['K2', 'K4'].forEach(function (k) { var c = ws.getCell(k); c.alignment = { horizontal: 'center', vertical: 'middle', shrinkToFit: true }; }); // e.g. "SECTION 1" stays on one line
      // leg distance = Total of the last box, so it follows any Partial edited in Excel
      if (ps.length) {
        var lastKm = (ps[ps.length - 1].d - 0) * f / 1000;
        ws.getCell('H2').value = { formula: 'C' + (FIRST + ps.length - 1), result: +lastKm.toFixed(3) };
        total = lastKm;
      }
      var avg = ws.getCell('H4');
      // same rule as the old form: distance / (time / 60); fall back to the TSD speed set in the app
      avg.value = timeA ? { formula: 'IF(H3>0,H2/(H3/60),"")', result: +(total / (timeA / 60)).toFixed(2) } : speed;
      cellStyle(avg, { size: 16, bold: true, fmt: '0.00' });
      boxRange(ws, 2, 3, 4, 11);
      // ---- table header (rows 6-7) ----
      ws.getRow(6).height = 20; ws.getRow(7).height = 20;
      ws.mergeCells('C6:D6'); ws.mergeCells('E6:E7'); ws.mergeCells('F6:J7'); ws.mergeCells('K6:K7');
      [['C6', 'ระยะทาง'], ['C7', 'Total'], ['D7', 'Partial'], ['E6', 'Direction'], ['F6', 'Information'], ['K6', 'Distance\nregress']]
        .forEach(function (x) { var c = ws.getCell(x[0]); c.value = x[1]; cellStyle(c, { size: 12, bold: true, fill: 'FFF2F2F2' }); });
      boxRange(ws, 6, 3, 7, 11);

      // ---- one box per instruction, or two close instructions in one split box (two half-height rows) ----
      // every point keeps its own row, so Total / Partial / Regress stay live formulas
      var last = FIRST + ps.length - 1, prevKm = 0, r = FIRST;
      var nf = XL_FONT[cfg.xlFont] || XL_FONT.large, sf = XL_SPLIT[cfg.xlFont] || XL_SPLIT.large;
      var DASH = { style: 'dotted', color: { argb: 'FF000000' } };
      bxs.forEach(function (bx, k) {
        var split = bx.length === 2, r0 = r, rowPt = split ? DATA_ROW_H / 2 : DATA_ROW_H, rowPx = rowPt * 4 / 3;
        var pageEnd = (k + 1) % ROWS_PER_PAGE === 0 && k < bxs.length - 1;
        bx.forEach(function (p, h) {
          var km = p.d * f / 1000, part = r === FIRST ? km : km - prevKm;
          prevKm = km;
          ws.getRow(r).height = rowPt;
          // cumulative total is rebuilt from rounded partials so the printed column always adds up
          var cTotal = ws.getCell(r, 3), cPart = ws.getCell(r, 4), cReg = ws.getCell(r, 11);
          cPart.value = +part.toFixed(3);
          cTotal.value = r > FIRST ? { formula: 'C' + (r - 1) + '+D' + r, result: +km.toFixed(3) } : { formula: 'D' + r, result: +part.toFixed(3) };
          cReg.value = r === last ? 0 : { formula: 'K' + (r + 1) + '+D' + (r + 1), result: +((ps[ps.length - 1].d - p.d) * f / 1000).toFixed(3) };
          // number sizes follow the "font size in the Excel book" setting, like the instruction
          if (!split) {
            cellStyle(cTotal, { size: nf.tot, bold: true, fmt: fmt });
            cellStyle(cPart, { size: nf.num, fmt: fmt });
            cellStyle(cReg, { size: nf.num, fmt: fmt });
          } else {
            // split box: first values top-left, second bottom-right, a diagonal line (picture) between them
            var al = h ? { h: 'right', v: 'bottom' } : { h: 'left', v: 'top' };
            if (h && pageEnd) al = { h: 'right', v: 'top' }; // "Next" sits at the bottom of the box
            [[cTotal, sf.tot, true], [cPart, sf.num, false], [cReg, sf.num, false]].forEach(function (x) {
              cellStyle(x[0], { size: x[1], bold: x[2], fmt: fmt, h: al.h, v: al.v });
              x[0].alignment = { horizontal: al.h, vertical: al.v, indent: 0 };
              x[0].border = h ? { left: THIN, right: THIN, bottom: THIN } : { top: THIN, left: THIN, right: THIN };
            });
          }
          // information: danger marks, control code + time, instruction, note, GPS at controls
          ws.mergeCells(r, 6, r, 10);
          var ip = infoParts(p, ctx, seeNo), info = ws.getCell(r, 6), red = ip.red, sc = split ? 0.8 : 1;
          cellStyle(info, { size: Math.round(16 * sc), bold: false, color: red ? 'FFD0021B' : undefined });
          // one cell, several sizes: code / place and note / GPS stay 16, the instruction follows the font-size setting
          var base = { name: FONT, size: Math.round(16 * sc), color: { argb: red ? 'FFD0021B' : 'FF000000' } };
          var rt = [];
          ip.parts.forEach(function (x) {
            var font = x.role === 'main' ? Object.assign({}, base, { size: Math.round(nf.th * sc) })
              : x.role === 'second' ? Object.assign({}, base, { size: Math.round(nf.en * sc), color: { argb: red ? 'FFD0021B' : 'FF333333' } }) : base;
            rt.push({ text: (rt.length ? '\n' : '') + x.text, font: font });
          });
          info.value = rt.length ? { richText: rt } : '';
          boxRange(ws, r, 6, r, 10);
          if (split) for (var c = 6; c <= 10; c++) { var b0 = ws.getCell(r, c).border; ws.getCell(r, c).border = Object.assign({}, b0, h ? { top: DASH } : { bottom: DASH }); }
          if (ctx.symbolsPng && p.sym && p.sym.length) {
            info.alignment = { horizontal: 'center', vertical: 'top', wrapText: true };
            (function (r, rowPx) {
              jobs.push(ctx.symbolsPng(p).then(function (im) {
                if (!im) return;
                // symbols sit along the bottom of the information box, like the WRC book
                var hh = split ? 28 : 46, ww = im.w * hh / im.h, boxW = 2.4 * 7 + INFO_G * 7 + 9.2 * 7 + 9 * 7 + 11 * 7;
                if (ww > boxW - 12) { hh = hh * (boxW - 12) / ww; ww = boxW - 12; }
                var id = wb.addImage({ base64: im.b64, extension: 'png' });
                ws.addImage(id, { tl: { nativeCol: 5, nativeColOff: 4 * 9525, nativeRow: r - 1, nativeRowOff: Math.round((rowPx - hh - (split ? 4 : 8)) * 9525) }, ext: { width: ww, height: hh }, editAs: 'oneCell' });
              }));
            })(r, rowPx);
          }
          r++;
        });
        var rEnd = r - 1;
        // last box of a printed page: "Next" distance under Partial (WRC); drawn as a picture so Partial stays a number for the formulas
        if (pageEnd) {
          ws.getRow(rEnd).addPageBreak();
          var lp = bx[bx.length - 1], nx = (bxs[k + 1][0].d - lp.d) * f / 1000, nl = ['Next ' + nx.toFixed(cfg.navDec === 3 ? 3 : 2)];
          if (nx <= 0.2) nl.push('TURN QUICKLY');
          if (ctx.textPng) (function (rEnd, rowPx) {
            jobs.push(ctx.textPng(nl, 76).then(function (im) {
              var id = wb.addImage({ base64: im.b64, extension: 'png' });
              ws.addImage(id, { tl: { nativeCol: 3, nativeColOff: 2 * 9525, nativeRow: rEnd - 1, nativeRowOff: Math.round(Math.max(0, rowPx - im.h - 6) * 9525) }, ext: { width: im.w, height: im.h }, editAs: 'oneCell' });
            }));
          })(rEnd, rowPx);
        }
        if (split) {
          ws.mergeCells(r0, 5, rEnd, 5);
          // the diagonal through Total, Partial and Regress
          if (ctx.diagPng) [[3, TOT_W], [4, 11], [11, 13]].forEach(function (x) {
            var w = Math.floor(x[1] * 7 + 5), hh = Math.round(ROW_PX);
            jobs.push(ctx.diagPng(w, hh).then(function (im) {
              var id = wb.addImage({ base64: im.b64, extension: 'png' });
              ws.addImage(id, { tl: { nativeCol: x[0] - 1, nativeColOff: 0, nativeRow: r0 - 1, nativeRowOff: 0 }, ext: { width: w, height: hh }, editAs: 'oneCell' });
            }));
          });
        }
        var dir = ws.getCell(r0, 5);
        dir.border = BOX;
        if (bx.some(inSS)) {
          // WRC special-stage pages: tinted direction box (distance to the finish is already in Distance regress)
          dir.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCEFFA' } };
        }
        if (isSS && (k % ROWS_PER_PAGE === 0)) {
          var pg = bxs.slice(k, k + ROWS_PER_PAGE), pgPts = [].concat.apply([], pg);
          if (pgPts.some(inSS)) {
            // "SS" band on the page edge so the stage is found quickly when flipping the book
            // the whole height of the page's boxes, short label ("SS3, SS7") so it is never cut off
            var r2 = r0 + pgPts.length - 1;
            if (r2 > r0) ws.mergeCells(r0, 12, r2, 12);
            var band = ws.getCell(r0, 12);
            band.value = shortSS(st.name);
            band.font = { name: FONT, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
            band.alignment = { horizontal: 'center', vertical: 'middle', textRotation: 90 };
            band.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B2A6B' } };
          }
        }
        // tulip(s) + box number in a small square at the bottom-left, the whole direction box as one transparent picture
        if (ctx.boxPng) jobs.push(ctx.boxPng(bx[0], k + 1, DIR_PX - 4, Math.round(ROW_PX) - 4, bx[1]).then(function (im) {
          var id = wb.addImage({ base64: im.b64, extension: 'png' });
          ws.addImage(id, { tl: { nativeCol: 4, nativeColOff: 2 * 9525, nativeRow: r0 - 1, nativeRowOff: 2 * 9525 }, ext: { width: im.w, height: im.h }, editAs: 'oneCell' });
        }));
        else jobs.push(ctx.tulipPng(bx[0]).then(function (b64) {
          var id = wb.addImage({ base64: b64, extension: 'png' }), sz = 148;
          ws.addImage(id, { tl: { nativeCol: 4, nativeColOff: 4 * 9525, nativeRow: r0 - 1, nativeRowOff: Math.round((ROW_PX - sz) / 2 * 9525) }, ext: { width: sz, height: sz }, editAs: 'oneCell' });
        }));
      });
      if (!ps.length) { ws.getCell('F8').value = t('xl.noPoints'); }
      if (otherPh.length) photoSheet(wb, ctx, st.name + ' ' + t('xl.pictures'), st.name + '  ' + t('xl.pictures'), otherPh, 2, used, jobs);
    });
    return Promise.all(jobs).then(function () { return wb.xlsx.writeBuffer(); });
  }

  root.RBX = { build: build, ddm: ddm, coordText: coordText, minutesBetween: minutesBetween, boxes: boxes, infoParts: infoParts, legHead: legHead, shortSS: shortSS, footLabel: footLabel, kmTxt: kmTxt, XL_FONT: XL_FONT, XL_SPLIT: XL_SPLIT };
})(this);
