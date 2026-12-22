/* ============================================================
   H-Track — charts.js
   Lightweight canvas charts (no external dependencies, RTL aware)
   ============================================================ */
(function (global) {
  'use strict';

  var U = global.HT.Utils;
  var registry = [];

  var C = {
    turq: '#2ee0c0',
    turq2: '#14b9a0',
    turqLight: '#7ff5e0',
    gold: '#d8b26a',
    blue: '#7fd8ff',
    warn: '#f3b743',
    red: '#ff5d6b',
    grid: 'rgba(255,255,255,.07)',
    text: '#9ba7b5',
    textDim: '#69737f'
  };

  function paint(canvas, drawFn) {
    if (!canvas) return;
    var entry = null;
    for (var i = 0; i < registry.length; i++) { if (registry[i].canvas === canvas) { entry = registry[i]; break; } }
    if (!entry) { entry = { canvas: canvas, draw: drawFn }; registry.push(entry); }
    else { entry.draw = drawFn; }
    render(entry);
  }

  function render(entry) {
    var c = entry.canvas;
    if (!c || !c.isConnected) return;
    var rect = c.getBoundingClientRect();
    var w = Math.round(rect.width) || c.clientWidth || 300;
    var h = Math.round(rect.height) || 250;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    var ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    try { entry.draw(ctx, w, h); } catch (e) { console.error('[H-Track] chart error', e); }
  }

  function redrawAll() {
    registry.forEach(function (entry) { render(entry); });
  }
  window.addEventListener('resize', U.debounce(redrawAll, 160));

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function gradient(ctx, x0, y0, x1, y1, c1, c2) {
    var g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    return g;
  }

  /* ---------------- progress ring ---------------- */
  function ring(canvas, pct, opts) {
    opts = opts || {};
    paint(canvas, function (ctx, w, h) {
      var cx = w / 2, cy = h / 2;
      var lw = opts.lineWidth || 14;
      var r = Math.min(w, h) / 2 - lw / 2 - 4;
      var p = U.clamp(Number(pct) || 0, 0, 100);

      ctx.lineCap = 'round';
      ctx.lineWidth = lw;
      ctx.strokeStyle = 'rgba(255,255,255,.07)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      if (p > 0) {
        ctx.strokeStyle = gradient(ctx, cx - r, cy - r, cx + r, cy + r, C.turqLight, C.turq2);
        ctx.shadowColor = 'rgba(46,224,192,.45)';
        ctx.shadowBlur = 18;
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (p / 100) * Math.PI * 2);
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (opts.ticks) {
        for (var i = 0; i < 60; i++) {
          var a = (i / 60) * Math.PI * 2 - Math.PI / 2;
          var long = i % 5 === 0;
          var r1 = r - lw / 2 - 4, r2 = r1 - (long ? 7 : 4);
          ctx.beginPath();
          ctx.strokeStyle = long ? 'rgba(216,178,106,.55)' : 'rgba(255,255,255,.13)';
          ctx.lineWidth = long ? 1.6 : 1;
          ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          ctx.stroke();
        }
      }
    });
  }

  /* ---------------- vertical bars ---------------- */
  function bars(canvas, data, opts) {
    opts = opts || {};
    paint(canvas, function (ctx, w, h) {
      if (!data || !data.length) { drawEmpty(ctx, w, h, opts.emptyText || 'لا توجد بيانات بعد'); return; }
      var padT = 18, padB = 30, padS = 8;
      var chartH = h - padT - padB;
      var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat([opts.min || 0]));
      if (max <= 0) max = 1;
      var slot = (w - padS * 2) / data.length;
      var barW = Math.min(opts.barWidth || 30, slot * 0.56);

      /* grid lines */
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      for (var g = 0; g <= 3; g++) {
        var gy = padT + (chartH / 3) * g;
        ctx.beginPath();
        ctx.moveTo(padS, gy);
        ctx.lineTo(w - padS, gy);
        ctx.stroke();
      }

      data.forEach(function (d, i) {
        var cx = padS + slot * (i + 0.5);
        var bh = (d.value / max) * chartH;
        var top = padT + chartH - bh;

        ctx.fillStyle = 'rgba(255,255,255,.035)';
        roundRect(ctx, cx - slot / 2 + 3, padT, slot - 6, chartH, 8);
        ctx.fill();

        if (d.value > 0) {
          var g2 = gradient(ctx, cx, top, cx, padT + chartH, C.turqLight, C.turq2);
          ctx.fillStyle = d.color || g2;
          roundRect(ctx, cx - barW / 2, top, barW, Math.max(3, bh), 7);
          ctx.fill();
          ctx.save();
          ctx.shadowColor = 'rgba(46,224,192,.3)';
          ctx.shadowBlur = 10;
          ctx.fill();
          ctx.restore();
        }

        ctx.fillStyle = C.text;
        ctx.font = '600 11px Tajawal, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(d.label, cx, h - padB / 2 - 2);

        if (opts.showValues !== false && d.value > 0) {
          ctx.fillStyle = '#e9eef4';
          ctx.font = '700 11.5px Tajawal, sans-serif';
          ctx.fillText(opts.valueFormat ? opts.valueFormat(d.value) : String(d.value), cx, Math.max(10, top - 10));
        }
      });
    });
  }

  /* ---------------- line / area ---------------- */
  function line(canvas, points, opts) {
    opts = opts || {};
    paint(canvas, function (ctx, w, h) {
      if (!points || points.length < 2) { drawEmpty(ctx, w, h, opts.emptyText || 'أضف مهاماً ليظهر الرسم'); return; }
      var padT = 18, padB = 30, padS = 26;
      var chartH = h - padT - padB;
      var values = points.map(function (p) { return p.value; }).filter(function (v) { return typeof v === 'number' && isFinite(v); });
      var max = Math.max.apply(null, values.concat([100]));
      if (opts.max) max = Math.max(max, opts.max);

      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      for (var g = 0; g <= 4; g++) {
        var gy = padT + (chartH / 4) * g;
        ctx.beginPath();
        ctx.moveTo(padS, gy);
        ctx.lineTo(w - 10, gy);
        ctx.stroke();
        ctx.fillStyle = C.textDim;
        ctx.font = '600 10px Tajawal, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(Math.round((max / 4) * (4 - g)) + '%', 4, gy);
      }

      var step = (w - padS - 12) / (points.length - 1);
      function px(i) { return w - 10 - i * step; }
      function py(v) { return padT + chartH - (v / max) * chartH; }

      /* area: keep gaps for days without task data */
      var area = ctx.createLinearGradient(0, padT, 0, padT + chartH);
      area.addColorStop(0, 'rgba(46,224,192,.30)');
      area.addColorStop(1, 'rgba(46,224,192,0)');
      var segment = [];
      function fillAreaSegment() {
        if (segment.length < 2) { segment = []; return; }
        ctx.beginPath();
        ctx.moveTo(px(segment[0]), py(points[segment[0]].value));
        segment.slice(1).forEach(function (i) { ctx.lineTo(px(i), py(points[i].value)); });
        ctx.lineTo(px(segment[segment.length - 1]), padT + chartH);
        ctx.lineTo(px(segment[0]), padT + chartH);
        ctx.closePath();
        ctx.fillStyle = area;
        ctx.fill();
        segment = [];
      }
      points.forEach(function (p, i) {
        if (typeof p.value === 'number' && isFinite(p.value)) segment.push(i);
        else fillAreaSegment();
      });
      fillAreaSegment();

      /* line: restart each segment after a missing value */
      ctx.beginPath();
      var started = false;
      points.forEach(function (p, i) {
        if (typeof p.value !== 'number' || !isFinite(p.value)) { started = false; return; }
        if (started) ctx.lineTo(px(i), py(p.value));
        else { ctx.moveTo(px(i), py(p.value)); started = true; }
      });
      ctx.strokeStyle = gradient(ctx, 0, 0, w, 0, C.turq2, C.turqLight);
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();

      points.forEach(function (p, i) {
        if (typeof p.value !== 'number' || !isFinite(p.value)) return;
        ctx.beginPath();
        ctx.arc(px(i), py(p.value), 3.4, 0, Math.PI * 2);
        ctx.fillStyle = '#08110f';
        ctx.fill();
        ctx.strokeStyle = C.turq;
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      ctx.fillStyle = C.text;
      ctx.font = '600 10.5px Tajawal, sans-serif';
      ctx.textAlign = 'center';
      var every = Math.ceil(points.length / 7);
      points.forEach(function (p, i) {
        if (i % every === 0 || i === points.length - 1) ctx.fillText(p.label, px(i), h - padB / 2);
      });
    });
  }

  /* ---------------- donut ---------------- */
  function donut(canvas, slices, opts) {
    opts = opts || {};
    paint(canvas, function (ctx, w, h) {
      var total = slices.reduce(function (s, x) { return s + x.value; }, 0);
      if (!total) { drawEmpty(ctx, w, h, opts.emptyText || 'لا توجد جلسات مسجّلة'); return; }
      var cx = w / 2, cy = h / 2 - 6;
      var r = Math.min(w, h) / 2 - 24;
      var lw = Math.max(18, r * 0.3);
      ctx.lineWidth = lw;
      ctx.lineCap = 'butt';
      var start = -Math.PI / 2;
      slices.forEach(function (s) {
        var frac = s.value / total;
        if (frac <= 0) return;
        ctx.beginPath();
        ctx.strokeStyle = s.color;
        ctx.arc(cx, cy, r, start, start + frac * Math.PI * 2);
        ctx.stroke();
        start += frac * Math.PI * 2;
      });

      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = '800 26px Tajawal, sans-serif';
      ctx.fillText(opts.centerValue || (Math.round(total * 10) / 10), cx, cy - 4);
      ctx.fillStyle = C.textDim;
      ctx.font = '600 11.5px Tajawal, sans-serif';
      ctx.fillText(opts.centerLabel || 'ساعة', cx, cy + 18);

      /* legend */
      var ly = h - 16;
      var items = slices.filter(function (s) { return s.value > 0; });
      ctx.font = '600 11.5px Tajawal, sans-serif';
      var widths = items.map(function (s) { return ctx.measureText(s.label).width + 22; });
      var totalW = widths.reduce(function (a, b) { return a + b; }, 0);
      var lx = cx + totalW / 2;
      ctx.textAlign = 'right';
      items.forEach(function (s, i) {
        lx -= widths[i];
        ctx.fillStyle = s.color;
        roundRect(ctx, lx - 10, ly - 5, 9, 9, 3);
        ctx.fill();
        ctx.fillStyle = C.text;
        ctx.fillText(s.label, lx - 15, ly);
      });
    });
  }

  /* ---------------- horizontal bars ---------------- */
  function hbars(canvas, data, opts) {
    opts = opts || {};
    paint(canvas, function (ctx, w, h) {
      if (!data || !data.length) { drawEmpty(ctx, w, h, opts.emptyText || 'لا توجد بيانات'); return; }
      var padS = 56, padE = 40, top = 10, gap = 12;
      var rowH = Math.max(18, (h - top * 2 - gap * (data.length - 1)) / data.length);
      var max = Math.max.apply(null, data.map(function (d) { return d.value; }).concat([1]));
      var labelW = 52;
      data.forEach(function (d, i) {
        var y = top + i * (rowH + gap);
        var bw = (w - labelW - padE) * (d.value / max);
        ctx.fillStyle = C.text;
        ctx.font = '600 12px Tajawal, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(d.label, w - 6, y + rowH / 2);
        ctx.fillStyle = 'rgba(255,255,255,.05)';
        roundRect(ctx, 8, y + rowH * 0.18, w - labelW - padE - 8, rowH * 0.64, rowH * 0.32);
        ctx.fill();
        if (d.value > 0) {
          ctx.fillStyle = gradient(ctx, w, 0, 8, 0, d.color || C.turqLight, C.turq2);
          roundRect(ctx, 8, y + rowH * 0.18, Math.max(4, bw), rowH * 0.64, rowH * 0.32);
          ctx.fill();
        }
        ctx.fillStyle = '#e9eef4';
        ctx.font = '700 11.5px Tajawal, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(opts.valueFormat ? opts.valueFormat(d.value) : String(d.value), 12, y + rowH / 2);
      });
    });
  }

  function drawEmpty(ctx, w, h, text) {
    ctx.fillStyle = C.textDim;
    ctx.font = '600 13px Tajawal, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, h / 2);
  }

  global.HT = global.HT || {};
  global.HT.Charts = { ring: ring, bars: bars, line: line, donut: donut, hbars: hbars, redrawAll: redrawAll, colors: C };
})(window);
