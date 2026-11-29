/* Roadbook → PDF (A5 / A4), straight from the app: the same book as the Excel file (event overview,
   SS overviews, control photos, roadbook pages of 5 boxes, pictures), each page drawn on a canvas and
   stored as one picture, so Thai text looks exactly as on screen and no fonts have to be embedded.
   Uses the shared helpers of export-xlsx.js (RBX.boxes, RBX.infoParts, RBX.legHead…). */
(function (root) {
  'use strict';
  var DPI = 200, MM = DPI / 25.4;            // canvas pixels per millimetre
  var FONT = 'Tahoma, "Noto Sans Thai", "Leelawadee UI", Sarabun, sans-serif';
  var PT = 136 / 629;                        // the Excel page width (629 pt) printed on 136 mm of A5
  var ROWS = 5, TINT = '#DCEFFA', BAND = '#0B2A6B', RED = '#D0021B';

  function svgImg(svg) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
  }
  function jpgImg(b64) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = 'data:image/jpeg;base64,' + b64; });
  }
  function fmtN(v, dec) { return (Math.abs(v) < 0.0005 ? 0 : v).toFixed(dec); }

  // ---------- text ----------
  var seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  function pieces(s) { return seg ? Array.from(seg.segment(s), function (x) { return x.segment; }) : s.split(/(\s+)/); }
  // wrap one paragraph to maxW (Thai has no spaces: break between words, or between letters as a last resort)
  function wrap(g, text, maxW) {
    var out = [];
    String(text).split('\n').forEach(function (para) {
      var cur = '';
      pieces(para).forEach(function (w) {
        var tr = cur + w;
        if (cur && g.measureText(tr).width > maxW) { out.push(cur.replace(/\s+$/, '')); cur = w.replace(/^\s+/, ''); }
        else cur = tr;
        while (g.measureText(cur).width > maxW && cur.length > 1) {
          var n = cur.length; while (n > 1 && g.measureText(cur.slice(0, n)).width > maxW) n--;
          out.push(cur.slice(0, n)); cur = cur.slice(n);
        }
      });
      out.push(cur);
    });
    return out;
  }
  function font(size, bold) { return (bold ? 'bold ' : '') + Math.max(1, size).toFixed(1) + 'px ' + FONT; }
  // text in a box: one line, shrunk to fit the width
  function textFit(g, s, x, y, w, size, o) {
    o = o || {}; s = String(s == null ? '' : s);
    if (!s) return;
    var sz = size; g.font = font(sz, o.bold);
    while (sz > size * 0.45 && g.measureText(s).width > w) { sz *= 0.94; g.font = font(sz, o.bold); }
    g.fillStyle = o.color || '#000'; g.textBaseline = 'middle';
    g.textAlign = o.align || 'center';
    var tx = o.align === 'left' ? x : o.align === 'right' ? x + w : x + w / 2;
    g.fillText(s, tx, y);
  }

  function Book(ctx) {
    var cfg = ctx.cfg, t = ctx.t;
    var A4 = cfg.paper === 'A4', PW = A4 ? 210 : 148, PH = A4 ? 297 : 210;
    var K = PW / 148;                          // A4 is the A5 layout made bigger, like Excel fit-to-width
    var W = Math.round(PW * MM), H = Math.round(PH * MM), u = MM * K; // u: pixels per "A5 millimetre"
    var pages = [], pageNo = 0;
    var dec = cfg.navDec === 3 ? 3 : 2;
    var foot = RBX.footLabel(ctx);

    function newPage() {
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      pageNo++;
      return { cv: cv, g: g };
    }
    function footer(g) {
      var s = foot + (cfg.xlPageNo === 'on' ? '   ' + pageNo : '');
      if (s.trim()) textFit(g, s, 6 * u, H - 4.5 * u, W - 12 * u, 2.4 * u, { color: '#000' });
    }
    function line(g, x1, y1, x2, y2, w, dash) {
      g.strokeStyle = '#000'; g.lineWidth = (w || 0.25) * u; g.setLineDash(dash ? [0.6 * u, 0.6 * u] : []);
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
    }
    function rect(g, x, y, w, h, fill) {
      if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); }
      g.strokeStyle = '#000'; g.lineWidth = 0.25 * u; g.strokeRect(x, y, w, h);
    }
    // finished page: stored as JPEG (photos, maps) or as compressed RGB (sharp lines and text)
    function finish(p, photo) {
      footer(p.g);
      return encode(p.cv, photo).then(function (img) { pages.push(img); if (ctx.progress) ctx.progress(pages.length); });
    }

    // ---------- a full-page picture (event overview, SS overview) ----------
    function picturePage(cv) {
      var p = newPage(), mx = 6 * u, top = 6 * u, aw = W - 2 * mx, ah = H - top - 9 * u;
      var k = Math.min(aw / cv.width, ah / cv.height), w = cv.width * k, h = cv.height * k;
      p.g.drawImage(cv, mx + (aw - w) / 2, top, w, h);
      return finish(p, !!cv.sat);
    }

    // ---------- photo pages: control photos 2 a page, other pictures 2 x 2 ----------
    function photoPages(title, items, perRow) {
      var per = perRow * 2, chain = Promise.resolve();
      for (var i = 0; i < items.length; i += per) (function (list) {
        chain = chain.then(function () {
          var p = newPage(), g = p.g, mx = 8 * u, x0 = mx, y = 7 * u, aw = W - 2 * mx;
          textFit(g, title, x0, y + 3 * u, aw, 4.2 * u, { bold: true, align: 'left' });
          y += 9 * u;
          var cellW = aw / perRow, capH = perRow === 1 ? 6 * u : 8 * u, gap = 3 * u;
          var imgH = (H - y - 12 * u - 2 * (capH + gap)) / 2;
          return Promise.all(list.map(function (it) { return ctx.photo(it.id).then(function (im) { return im ? jpgImg(im.b64) : null; }); })).then(function (ims) {
            list.forEach(function (it, k) {
              var col = k % perRow, row = Math.floor(k / perRow), x = x0 + col * cellW, yy = y + row * (capH + imgH + gap);
              g.font = font((perRow === 1 ? 3.2 : 2.7) * u, true); g.fillStyle = '#000'; g.textAlign = 'left'; g.textBaseline = 'bottom';
              var cl = wrap(g, it.cap, cellW - 2 * u).slice(0, 2);
              cl.forEach(function (l, j) { g.fillText(l, x + u, yy + capH - (cl.length - 1 - j) * 3.2 * u - 0.6 * u); });
              var bx = x + u, by = yy + capH, bw = cellW - 2 * u, bh = imgH - u;
              rect(g, bx, by, bw, bh);
              var im = ims[k];
              if (!im) { textFit(g, '(no photo)', bx, by + bh / 2, bw, 3 * u, { color: '#888' }); return; }
              var s = Math.min((bw - 2 * u) / im.width, (bh - 2 * u) / im.height), iw = im.width * s, ih = im.height * s;
              g.drawImage(im, bx + (bw - iw) / 2, by + (bh - ih) / 2, iw, ih);
            });
            return finish(p, true);
          });
        });
      })(items.slice(i, i + per));
      return chain;
    }

    // ---------- roadbook pages of one leg ----------
    function legPages(st, ps, bxs, inSS, seeNo, f) {
      var isSS = (st.kind || 'ss') === 'ss', lh = RBX.legHead(st, ps, ctx);
      // columns in Excel character widths (C … L), spread over the page width
      var cw = [15.5, 11, 27.4, 2.4, 16.8, 9.2, 9, 11, 13, isSS ? 4.5 : 1], sum = cw.reduce(function (a, b) { return a + b; }, 0);
      var mx = 6 * u, aw = W - 2 * mx, X = [mx];
      cw.forEach(function (w, i) { X.push(X[i] + w / sum * aw); });
      var col = function (a, b) { return { x: X[a], w: X[b + 1] - X[a] }; }; // a, b: 0 = C … 9 = L
      var r1 = 22 * PT * u, rh = 44.4 * PT * u, gapH = 15 * PT * u, th = 20 * PT * u;
      var top = 7 * u, headEnd = top + r1 + 3 * rh + gapH + 2 * th;
      var boxH = (H - headEnd - 9 * u) / ROWS;
      var nf = RBX.XL_FONT[cfg.xlFont] || RBX.XL_FONT.large, sf = RBX.XL_SPLIT[cfg.xlFont] || RBX.XL_SPLIT.large;
      var P = function (pt) { return pt * PT * u; };  // Excel font size (pt) → pixels on this page
      var chain = Promise.resolve();
      var nPages = Math.max(1, Math.ceil(bxs.length / ROWS));
      for (var pi = 0; pi < nPages; pi++) (function (pi) {
        chain = chain.then(function () {
          var p = newPage(), g = p.g, y = top;
          // ---- header block ----
          var c1 = col(0, 4), c2 = col(5, 8);
          textFit(g, (ctx.project && ctx.project.name) || '', c1.x, y + r1 * 0.6, c1.w, P(10), { align: 'left' });
          if (ctx.book) textFit(g, ctx.book, c2.x, y + r1 * 0.55, c2.w, P(15), { bold: true, align: 'right' });
          y += r1;
          var capVal = function (cap, val, yy) {
            var c = col(0, 2); rect(g, c.x, yy, c.w, rh);
            g.font = font(P(9)); var cwid = g.measureText(cap + '   ').width;
            textFit(g, cap, c.x + 1.2 * u, yy + rh / 2, cwid, P(9), { align: 'left' });
            textFit(g, val, c.x + 1.2 * u + cwid, yy + rh / 2, c.w - cwid - 2.4 * u, P(16), { bold: true, align: 'left' });
          };
          capVal('From', lh.from, y); capVal('To', lh.to, y + rh); capVal(isSS ? 'Special stage' : 'Liaison', st.name, y + 2 * rh);
          var cell = function (a, b, yy, hh, txt, size, o) { var c = col(a, b); rect(g, c.x, yy, c.w, hh); if (txt != null && txt !== '') textFit(g, txt, c.x + 0.8 * u, yy + hh / 2, c.w - 1.6 * u, P(size), o); };
          // G..I = 4..6 in this table (C=0, D=1, E=2, F=3, G=4, H=5, I=6, J=7, K=8)
          var lab = function (a, b, yy, txt) { var c = col(a, b); rect(g, c.x, yy, c.w, rh); textFit(g, txt, c.x + 0.8 * u, yy + rh / 2, c.w - 1.6 * u, P(11), { align: 'left' }); };
          lab(3, 4, y, 'Distance'); cell(5, 5, y, rh, fmtN(lh.total, dec), 16, { bold: true }); cell(6, 6, y, rh, 'KM', 11);
          lab(3, 4, y + rh, 'Time Allowed'); cell(5, 5, y + rh, rh, lh.timeA == null ? '' : lh.timeA, 16, { bold: true }); cell(6, 6, y + rh, rh, 'Min', 11);
          lab(3, 4, y + 2 * rh, 'Average speed'); cell(5, 5, y + 2 * rh, rh, lh.avg ? fmtN(lh.avg, 2) : '', 16, { bold: true }); cell(6, 6, y + 2 * rh, rh, 'km/h', 11);
          cell(7, 7, y, 2 * rh, 'Leg No.', 10); cell(8, 8, y, 2 * rh, lh.leg, 16, { bold: true });
          var cs = col(7, 7); rect(g, cs.x, y + 2 * rh, cs.w, rh);
          g.font = font(P(10)); g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('Section', cs.x + cs.w / 2, y + 2.5 * rh - P(6)); g.fillText('No.', cs.x + cs.w / 2, y + 2.5 * rh + P(6));
          cell(8, 8, y + 2 * rh, rh, lh.section, 16, { bold: true });
          y += 3 * rh + gapH;
          // ---- table header ----
          var hc = function (a, b, yy, hh, txt) { var c = col(a, b); rect(g, c.x, yy, c.w, hh, '#F2F2F2'); var ls = String(txt).split('\n'); ls.forEach(function (l, j) { textFit(g, l, c.x + 0.5 * u, yy + hh / 2 + (j - (ls.length - 1) / 2) * P(13), c.w - u, P(12), { bold: true }); }); };
          hc(0, 1, y, th, 'ระยะทาง'); hc(0, 0, y + th, th, 'Total'); hc(1, 1, y + th, th, 'Partial');
          hc(2, 2, y, 2 * th, 'Direction'); hc(3, 7, y, 2 * th, 'Information'); hc(8, 8, y, 2 * th, 'Distance\nregress');
          y += 2 * th;
          // ---- boxes ----
          var list = bxs.slice(pi * ROWS, pi * ROWS + ROWS), y0 = y;
          // one box after another: the direction picture moves and scales the canvas while it draws
          var seq = Promise.resolve();
          list.forEach(function (bx, j) { seq = seq.then(function () { return drawOne(bx, j); }); });
          function drawOne(bx, j) {
            var k = pi * ROWS + j, by = y0 + j * boxH, split = bx.length === 2;
            var cD = col(2, 2), cT = col(0, 0), cP = col(1, 1), cR = col(8, 8), cI = col(3, 7);
            if (bx.some(inSS)) { g.fillStyle = TINT; g.fillRect(cD.x, by, cD.w, boxH); }
            [cT, cP, cD, cI, cR].forEach(function (c) { rect(g, c.x, by, c.w, boxH); });
            var lastP = ps[ps.length - 1];
            bx.forEach(function (pt, h) {
              var km = pt.d * f / 1000, idx = ps.indexOf(pt), part = idx > 0 ? km - ps[idx - 1].d * f / 1000 : km;
              var reg = (lastP.d - pt.d) * f / 1000;
              if (!split) {
                textFit(g, fmtN(km, dec), cT.x + u, by + boxH / 2, cT.w - 2 * u, P(nf.tot), { bold: true });
                textFit(g, fmtN(part, dec), cP.x + u, by + boxH / 2, cP.w - 2 * u, P(nf.num));
                textFit(g, fmtN(reg, dec), cR.x + u, by + boxH / 2, cR.w - 2 * u, P(nf.num));
              } else {
                // first values top-left, second bottom-right, the diagonal between them
                var pageEnd = j === list.length - 1 && k < bxs.length - 1;
                var yy = h ? by + boxH - P(sf.tot) * 0.75 : by + P(sf.tot) * 0.75;
                var put = function (c, v, size, bold, y2) {
                  if (h) textFit(g, v, c.x + c.w * 0.25, y2 || yy, c.w * 0.75 - u, P(size), { bold: bold, align: 'right' });
                  else textFit(g, v, c.x + u, y2 || yy, c.w * 0.75 - u, P(size), { bold: bold, align: 'left' });
                };
                put(cT, fmtN(km, dec), sf.tot, true);
                put(cP, fmtN(part, dec), sf.num, false, h && pageEnd ? by + boxH * 0.5 + P(sf.num) : 0); // "Next" sits at the bottom
                put(cR, fmtN(reg, dec), sf.num, false);
              }
            });
            if (split) {
              [cT, cP, cR].forEach(function (c) { line(g, c.x, by + boxH, c.x + c.w, by, 0.3); });
              line(g, cI.x, by + boxH / 2, cI.x + cI.w, by + boxH / 2, 0.2, true);
            }
            // information
            var infoJobs = bx.map(function (pt, h) {
              var iy = split ? by + h * boxH / 2 : by, ih = split ? boxH / 2 : boxH;
              return infoBox(g, pt, cI.x, iy, cI.w, ih, split ? 0.8 : 1, nf, seeNo, P);
            });
            // "Next" under Partial on the last box of the page
            if (j === list.length - 1 && k < bxs.length - 1) {
              var nx = (bxs[k + 1][0].d - bx[bx.length - 1].d) * f / 1000, nl = ['Next ' + nx.toFixed(dec)];
              if (nx <= 0.2) nl.push('TURN QUICKLY');
              nl.forEach(function (l, m) { textFit(g, l, cP.x + 0.5 * u, by + boxH - (nl.length - m) * P(13) + P(4), cP.w - u, P(m ? 9.5 : 10.5), { bold: true }); });
            }
            var dw = Math.round(cD.w / u * 6.6), dh = Math.round(boxH / u * 6.6); // drawBox units (≈ Excel pixels)
            var dirJob = Promise.all(infoJobs).then(function () {
              g.save(); g.translate(cD.x + 0.3 * u, by + 0.3 * u); var s = (cD.w - 0.6 * u) / dw; g.scale(s, s);
              return ctx.drawBox(g, bx[0], k + 1, dw, (boxH - 0.6 * u) / s, bx[1], 1).then(function () { g.restore(); }, function () { g.restore(); });
            });
            return Promise.all(infoJobs.concat([dirJob]));
          }
          return seq.then(function () {
            // the SS band on the page edge
            if (isSS && [].concat.apply([], list).some(inSS)) {
              var c = col(9, 9), hh = list.length * boxH;
              g.fillStyle = BAND; g.fillRect(c.x, y0, c.w, hh);
              g.save(); g.translate(c.x + c.w / 2, y0 + hh / 2); g.rotate(-Math.PI / 2);
              textFit(g, RBX.shortSS(st.name), -hh / 2 + u, 0, hh - 2 * u, P(16), { bold: true, color: '#fff' });
              g.restore();
            }
            if (!bxs.length) textFit(g, t('xl.noPoints'), col(3, 7).x, y0 + boxH / 2, col(3, 7).w, P(14));
            return finish(p, false);
          });
        });
      })(pi);
      return chain;
    }
    // information box: code / time / place, instruction (Thai + English), note, GPS; symbols along the bottom
    function infoBox(g, pt, x, y, w, h, sc, nf, seeNo, P) {
      var ip = RBX.infoParts(pt, ctx, seeNo), red = ip.red;
      var ids = (pt.sym || []).filter(function (id) { return root.RBS && RBS.BY[id]; });
      var symH = ids.length ? Math.min(h * 0.32, P(46 * 0.75 * (sc < 1 ? 0.6 : 1))) : 0;
      var pad = 0.8 * u, aw = w - 2 * pad, ah = h - 2 * pad - (symH ? symH + 0.6 * u : 0);
      var layout = function (k) {
        var out = [], tot = 0;
        ip.parts.forEach(function (x) {
          var sz = (x.role === 'main' ? nf.th : x.role === 'second' ? nf.en : 16) * sc * k;
          g.font = font(P(sz));
          wrap(g, x.text, aw).forEach(function (l) { out.push({ t: l, sz: P(sz), c: red ? RED : x.role === 'second' ? '#333' : '#000' }); tot += P(sz) * 1.22; });
        });
        return { lines: out, h: tot };
      };
      var k = 1, L = layout(k);
      while (L.h > ah && k > 0.55) { k *= 0.92; L = layout(k); }
      var yy = symH ? y + pad : y + (h - L.h) / 2;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      L.lines.forEach(function (l) { g.font = font(l.sz); g.fillStyle = l.c; g.fillText(l.t, x + w / 2, yy + l.sz * 0.61); yy += l.sz * 1.22; });
      if (!ids.length) return Promise.resolve();
      return Promise.all(ids.map(function (id) { return svgImg(RBS.svg(id, 120)); })).then(function (ims) {
        var gap = symH * 0.12, tw = ims.length * symH + (ims.length - 1) * gap, s = Math.min(1, (aw) / tw), sh = symH * s;
        var sx = x + (w - (ims.length * sh + (ims.length - 1) * gap * s)) / 2, sy = y + h - pad - sh;
        ims.forEach(function (im, i) { if (im) g.drawImage(im, sx + i * (sh + gap * s), sy, sh, sh); });
      });
    }

    function run() {
      var chain = Promise.resolve();
      if (ctx.eventCanvas) chain = chain.then(function () { return ctx.eventCanvas().then(function (cv) { if (cv) return picturePage(cv); }).catch(function () {}); });
      ctx.stages.forEach(function (st) {
        var kind = st.kind || 'ss';
        if (kind === 'service' || kind === 'pf') return; // zones have no roadbook page of their own (WRC)
        var isSS = kind === 'ss', f = st.factor > 0 ? st.factor : 1;
        if (ctx.overviewCanvas && isSS) chain = chain.then(function () { return ctx.overviewCanvas(st).then(function (cv) { if (cv) return picturePage(cv); }).catch(function () {}); });
        var ps = st.points.slice().sort(function (a, b) { return a.d - b.d; });
        var ssR = isSS && ctx.ssRange ? ctx.ssRange(st) : null;
        var inSS = function (p) { return isSS && (!ssR || ssR.b <= ssR.a || (p.d >= ssR.a - 1 && p.d <= ssR.b + 1)); };
        var bxs = RBX.boxes(ps, f, cfg, ctx.isControl), boxNo = {};
        bxs.forEach(function (b, k) { b.forEach(function (p) { boxNo[p.id] = k + 1; }); });
        var ctrlPh = [], otherPh = [], seeNo = {};
        if (ctx.photo) ps.forEach(function (p) {
          (p.photos || []).filter(function (x) { return x.book; }).forEach(function (x) {
            var km = RBX.kmTxt(p.d * f / 1000, cfg), txt = ctx.instr ? ctx.instr(p) : (p.th || p.en || '');
            if (ctx.isControl(p)) ctrlPh.push({ id: x.id, cap: [p.code || p.type, p.place || txt, p.time, km].filter(Boolean).join('   ') });
            else { otherPh.push({ id: x.id, cap: [t('ph.box', { n: boxNo[p.id] }), km, txt].filter(Boolean).join('  ·  ') }); seeNo[p.id] = boxNo[p.id]; }
          });
        });
        if (ctrlPh.length) chain = chain.then(function () { return photoPages(st.name + '  ' + t('xl.ctrlPhotos'), ctrlPh, 1); });
        chain = chain.then(function () { return legPages(st, ps, bxs, inSS, seeNo, f); });
        if (otherPh.length) chain = chain.then(function () { return photoPages(st.name + '  ' + t('xl.pictures'), otherPh, 2); });
      });
      return chain.then(function () { return pdf(pages, PW, PH); });
    }
    return { run: run };
  }

  // ---------- page pictures ----------
  function bytesOf(blob) { return blob.arrayBuffer ? blob.arrayBuffer().then(function (b) { return new Uint8Array(b); }) : new Response(blob).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function encode(cv, photo) {
    var w = cv.width, h = cv.height;
    var asJpeg = function (q) { return new Promise(function (ok) { cv.toBlob(ok, 'image/jpeg', q); }).then(bytesOf).then(function (d) { return { w: w, h: h, data: d, filter: 'DCTDecode' }; }); };
    if (photo || typeof CompressionStream === 'undefined') return asJpeg(photo ? 0.85 : 0.93);
    // text and lines: raw RGB, deflated (sharp, and small because pages are mostly white)
    var px = cv.getContext('2d').getImageData(0, 0, w, h).data, rgb = new Uint8Array(w * h * 3);
    for (var i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
    var cs = new CompressionStream('deflate');
    var out = new Response(new Blob([rgb]).stream().pipeThrough(cs)).arrayBuffer();
    return out.then(function (b) { return { w: w, h: h, data: new Uint8Array(b), filter: 'FlateDecode' }; }, function () { return asJpeg(0.93); });
  }

  // ---------- a small PDF writer: one full-page picture per page ----------
  function pdf(pages, PW, PH) {
    var enc = new TextEncoder(), parts = [], off = 0, xref = [];
    var put = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); off += b.length; };
    var pw = (PW / 25.4 * 72).toFixed(2), ph = (PH / 25.4 * 72).toFixed(2);
    var n = pages.length, kids = [];
    // objects: 1 catalog, 2 page tree, then per page: page, content, image
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    var obj = function (id, body) { xref[id] = off; put(id + ' 0 obj\n'); body(); put('\nendobj\n'); };
    obj(1, function () { put('<< /Type /Catalog /Pages 2 0 R >>'); });
    obj(2, function () { put('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>'); });
    pages.forEach(function (pg, i) {
      var pid = 3 + i * 3, cid = pid + 1, iid = pid + 2;
      obj(pid, function () { put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im' + i + ' ' + iid + ' 0 R >> >> /Contents ' + cid + ' 0 R >>'); });
      var cs = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im' + i + ' Do Q';
      obj(cid, function () { put('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
      obj(iid, function () {
        put('<< /Type /XObject /Subtype /Image /Width ' + pg.w + ' /Height ' + pg.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /' + pg.filter + ' /Length ' + pg.data.length + ' >>\nstream\n');
        put(pg.data); put('\nendstream');
      });
    });
    var xs = off, total = 3 + n * 3;
    var x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var k = 1; k < total; k++) x += String(xref[k]).padStart(10, '0') + ' 00000 n \n';
    put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xs + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }

  root.RBPDF = { build: function (ctx) { return Book(ctx).run(); }, pdf: pdf };
})(this);
