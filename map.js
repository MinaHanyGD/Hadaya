/* ============================================================
   map.js — محرك خريطة منطقة الخدمة (SVG) + ربطها بإحداثيات جوجل
   ============================================================ */
'use strict';
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const VB = { w: 1000, h: 700 };
  const ZORDER = ['1', '2', '4', '5', '6'];

  // أسماء الشوارع الرئيسية (x,y بإحداثيات الخريطة 1000×700 ، r = زاوية الدوران)
  const MAIN_LABELS = [
    ["سكة الوايلي", 522.0, 41.5, 0],
    ["سكة الوايلي", 743.9, 34.1, 0],
    ["سكة الوايلي", 918.7, 34.1, -1],
    ["الخليج المصري", 253.7, 82.1, -38],
    ["الخليج المصري", 152.0, 159.3, -62],
    ["الخليج المصري", 126.0, 230.1, -76],
    ["الخليج المصري", 82.1, 378.9, -84],
    ["الخليج المصري", 52.8, 519.5, -84],
    ["محمد صالح", 248.0, 134.1, 24],
    ["محمد صالح", 333.3, 163.4, 30],
    ["مرزوق مرزوق", 170.7, 261.0, 5],
    ["مرزوق مرزوق", 263.4, 301.6, 22],
    ["ترعة حمزة", 97.6, 556.9, -3],
    ["ترعة حمزة", 239.8, 561.0, -3],
    ["ترعة حمزة", 364.2, 522.0, -50],
    ["ترعة حمزة", 458.5, 534.1, -45],
    ["شارع المدارس", 388.6, 118.7, 82],
    ["شارع المدارس", 398.4, 203.3, 62],
    ["شارع المدارس", 585.4, 402.4, 0],
    ["الشيخ الفيومي", 628.5, 118.7, 68],
    ["قاسم أمين", 780.5, 85.4, 18],
    ["قاسم أمين", 706.5, 130.1, 32],
    ["قاسم أمين", 728.5, 240.7, 30],
    ["قاسم أمين", 806.5, 272.4, 10],
    ["شارع ولي العهد", 854.5, 170.7, -80],
    ["شارع ولي العهد", 869.1, 386.2, -82],
    ["مصر والسودان", 941.5, 327.6, -84],
    ["علي شعراوي", 743.9, 408.9, -88],
    ["علي شعراوي", 752.8, 513.8, -85],
    ["الشيخ الأشموني", 606.5, 458.5, 0],
    ["الشيخ الأشموني", 806.5, 458.5, 0],
    ["نجيب شكور", 703.3, 564.2, -1],
    ["نجيب شكور", 828.5, 548.8, -1],
    ["روفائيل سليمان", 517.1, 426.8, -80],
    ["إسكندر مسعود", 259.3, 460.2, 32]
  ];
  const CHURCH = { x: 569.1, y: 370.7 };

  // نقط الضبط (مرجع للإحداثيات الحقيقية) — مكانها على الخريطة + اسمها للبحث في جوجل ماب
  const ANCHORS = [
    { id: "church", x: 569.1, y: 370.7, name: "كنيسة السيدة العذراء مريم بالمليحة (مكان صورة الكنيسة على الخريطة)", q: "كنيسة السيدة العذراء مريم المليحة حدائق القبة القاهرة" },
    { id: "w", x: 113.8, y: 264.2, name: "بداية شارع مرزوق مرزوق من ناحية الخليج المصري (يسار الخريطة)", q: "تقاطع مرزوق مرزوق والخليج المصري حدائق القبة القاهرة" },
    { id: "nw", x: 365.9, y: 28.5, name: "تقاطع سكة الوايلي مع شارع المدارس (أعلى الوسط)", q: "تقاطع سكة الوايلي وشارع المدارس حدائق القبة القاهرة" },
    { id: "ne", x: 835.8, y: 40.7, name: "تقاطع سكة الوايلي مع شارع ولي العهد (أعلى اليمين)", q: "تقاطع سكة الوايلي وشارع ولي العهد القاهرة" },
    { id: "e", x: 835.8, y: 274.0, name: "تقاطع قاسم أمين مع شارع ولي العهد (يمين)", q: "تقاطع قاسم أمين وشارع ولي العهد حدائق القبة القاهرة" },
    { id: "s", x: 512.2, y: 390.2, name: "بداية شارع المدارس الأفقي عند شارع روفائيل سليمان (أسفل الوسط)", q: "تقاطع شارع المدارس وروفائيل سليمان المليحة القاهرة" }
  ];

  /* ---------- ربط الخريطة بالإحداثيات (affine بأقل مربعات) ---------- */
  const Geo = {
    T: null, // {a,b,c,d,e,f,lat0,k}
    fit(points) {            // points: [{x,y,lat,lng}]
      if (points.length < 3) return null;
      const lat0 = points.reduce((s, p) => s + p.lat, 0) / points.length, k = Math.cos(lat0 * Math.PI / 180);
      const rows = points.map(p => [p.lng * k, p.lat, 1]);
      const solve = (vals) => {   // يحل [X,Y,1]·[m,n,t] = v
        const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
        rows.forEach((r, i) => { for (let a = 0; a < 3; a++) { B[a] += r[a] * vals[i]; for (let b = 0; b < 3; b++) A[a][b] += r[a] * r[b]; } });
        return gauss(A, B);
      };
      const sx = solve(points.map(p => p.x)), sy = solve(points.map(p => p.y));
      if (!sx || !sy) return null;
      const T = { a: sx[0], b: sx[1], c: sx[2], d: sy[0], e: sy[1], f: sy[2], lat0, k };
      const det = T.a * T.e - T.b * T.d;
      if (!isFinite(det) || Math.abs(det) < 1e-6) return null;
      // خطأ الضبط بالأمتار تقريبًا
      let err = 0;
      points.forEach(p => { const q = Geo.toLL(p.x, p.y, T); err += Math.pow(Geo.dist(p.lat, p.lng, q.lat, q.lng), 2); });
      T.rms = Math.sqrt(err / points.length);
      return T;
    },
    toXY(lat, lng, T = Geo.T) { const X = lng * T.k, Y = lat; return { x: T.a * X + T.b * Y + T.c, y: T.d * X + T.e * Y + T.f }; },
    toLL(x, y, T = Geo.T) {
      const det = T.a * T.e - T.b * T.d, u = x - T.c, v = y - T.f;
      const X = (T.e * u - T.b * v) / det, Y = (-T.d * u + T.a * v) / det;
      return { lat: Y, lng: X / T.k };
    },
    dist(la1, ln1, la2, ln2) {
      const R = 6371000, r = Math.PI / 180, dp = (la2 - la1) * r, dl = (ln2 - ln1) * r;
      const a = Math.sin(dp / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(dl / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(a));
    },
  };
  function gauss(A, B) {
    const n = 3, M = A.map((r, i) => [...r, B[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
      if (Math.abs(M[p][i]) < 1e-12) return null;
      [M[i], M[p]] = [M[p], M[i]];
      for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  /* ---------- أدوات SVG ---------- */
  const el = (n, a = {}, p) => {
    const e = document.createElementNS(NS, n);
    for (const k in a) e.setAttribute(k, a[k]);
    if (p) p.appendChild(e); return e;
  };
  let DATA = null;
  async function load() {
    if (DATA) return DATA;
    DATA = await (await fetch('map-data.json')).json();
    return DATA;
  }

  /* ---------- رسم الخريطة ---------- */
  class ServiceMap {
    constructor(host, opt = {}) {
      this.host = host; this.opt = opt; this.pins = new Map(); this.sel = null;
      this.view = { x: 0, y: 0, w: VB.w, h: VB.h };
      this.svg = el('svg', { viewBox: `0 0 ${VB.w} ${VB.h}`, class: 'smap', role: 'img', 'aria-label': 'خريطة منطقة خدمة كنيسة السيدة العذراء مريم بالمليحة', preserveAspectRatio: 'xMidYMid meet' });
      host.appendChild(this.svg);
      this.build();
      if (!opt.static) this.bindGestures();
    }
    build() {
      const s = this.svg, d = DATA;
      const defs = el('defs', {}, s);
      defs.innerHTML = `
        <filter id="sh-${uid}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#10302c" flood-opacity=".32"/></filter>
        <filter id="blk-${uid}" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx=".5" dy=".9" stdDeviation=".35" flood-color="#10302c" flood-opacity=".16"/></filter>
        <pattern id="dots-${uid}" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".9" class="dotp"/></pattern>
        <path id="route-${uid}" d=""/>`;
      this.gBg = el('g', {}, s);
      el('rect', { x: -400, y: -300, width: 1800, height: 1300, class: 'm-bg' }, this.gBg);
      el('rect', { x: -400, y: -300, width: 1800, height: 1300, fill: `url(#dots-${uid})`, opacity: .6 }, this.gBg);
      // مناطق (تظليل خفيف)
      const gz = el('g', { class: 'm-zones' }, s);
      ZORDER.forEach(z => { if (d.zones[z]) el('path', { d: d.zones[z], class: 'm-zone z' + z, 'data-z': z }, gz); });
      // بلوكات
      const gb = el('g', { class: 'm-blocks', filter: `url(#blk-${uid})` }, s);
      Object.keys(d.blocks).forEach(z => el('path', { d: d.blocks[z], class: 'm-blk z' + z }, gb));
      // الأحزمة الرئيسية (الشوارع الكبيرة)
      const gr = el('g', { class: 'm-roads' }, s);
      d.bands.forEach(p => el('path', { d: p, class: 'm-road-case', 'fill-rule': 'evenodd' }, gr));
      d.bands.forEach(p => el('path', { d: p, class: 'm-road', 'fill-rule': 'evenodd' }, gr));
      // أسماء الشوارع الرئيسية
      const gl = el('g', { class: 'm-main-labels' }, s);
      MAIN_LABELS.forEach(([t, x, y, r]) => { const e = el('text', { x, y, transform: `rotate(${r} ${x} ${y})`, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, gl); e.textContent = t; });
      // أسماء شوارع صغيرة (بتظهر لما نقرّب)
      this.gStreets = el('g', { class: 'm-street-labels' }, s);
      (d.streets || []).forEach(st => { const e = el('text', { x: st.x, y: st.y, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, this.gStreets); e.textContent = st.n; });
      // شوارع مسجلة من غير إحداثيات دقيقة على الخريطة
      if (d.unmappedStreets && d.unmappedStreets.length) {
        const gl = el('g', { class: 'm-street-legend' }, s);
        el('rect', { x: 55, y: 642, width: 890, height: 48, rx: 8, class: 'm-street-legend-bg' }, gl);
        const title = el('text', { x: 500, y: 657, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'm-street-legend-title' }, gl);
        title.textContent = 'شوارع مسجلة من غير موقع دقيق';
        const names = el('text', { x: 500, y: 678, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'm-street-legend-names' }, gl);
        names.textContent = d.unmappedStreets.join(' · ');
      }
      // أرقام المناطق
      const gn = el('g', { class: 'm-zone-badges' }, s);
      ZORDER.forEach(z => {
        const p = d.seeds[z]; if (!p) return;
        const g = el('g', { class: 'm-zb z' + z, transform: `translate(${p[0]} ${p[1] - 14})`, 'data-z': z }, gn);
        el('circle', { r: 13, class: 'zb-bg', filter: `url(#sh-${uid})` }, g);
        const t = el('text', { class: 'zb-t', 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 1 }, g); t.textContent = z;
      });
      // الكنيسة
      const gc = el('g', { class: 'm-church', transform: `translate(${CHURCH.x} ${CHURCH.y})` }, s);
      el('circle', { r: 15, class: 'ch-bg', filter: `url(#sh-${uid})` }, gc);
      gc.insertAdjacentHTML('beforeend', '<g transform="translate(-9 -9) scale(.75)" class="ch-ic"><path d="M12 2v5M10 4.2h4"/><path d="M6 21V12l6-5 6 5v9z"/><path d="M10 21v-5a2 2 0 0 1 4 0v5"/></g>');
      const ct = el('text', { y: 25, 'text-anchor': 'middle', class: 'ch-t' }, gc); ct.textContent = 'الكنيسة';
      // طبقات الدبابيس
      this.gAnch = el('g', { class: 'm-anchors' }, s);
      this.gRoute = el('g', { class: 'm-route-layer' }, s);
      this.gPins = el('g', { class: 'm-pins' }, s);
      this.gMe = el('g', { class: 'm-me-layer' }, s);
      this.zoomClass();
    }
    /* ---- الكاميرا ---- */
    setView(v, animate = true) {
      const asp = VB.w / VB.h;
      let { x, y, w, h } = v;
      if (w / h > asp) { const nh = w / asp; y -= (nh - h) / 2; h = nh; } else { const nw = h * asp; x -= (nw - w) / 2; w = nw; }
      w = Math.min(Math.max(w, 70), 2200); h = w / asp;
      const to = { x, y, w, h };
      cancelAnimationFrame(this._raf);
      if (!animate || matchMedia('(prefers-reduced-motion:reduce)').matches) { this.view = to; this.apply(); return; }
      const from = { ...this.view }, t0 = performance.now(), dur = 520;
      const ease = t => 1 - Math.pow(1 - t, 3);
      const step = (now) => {
        const t = Math.min(1, (now - t0) / dur), e = ease(t);
        this.view = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e };
        this.apply(); if (t < 1) this._raf = requestAnimationFrame(step);
      };
      this._raf = requestAnimationFrame(step);
    }
    apply() { const v = this.view; this.svg.setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`); this.zoomClass(); }
    zoomClass() { const z = VB.w / this.view.w; this.svg.classList.toggle('zin', z > 1.9); this.svg.classList.toggle('zmid', z > 1.25); this.svg.style.setProperty('--k', (1 / Math.max(1, z * .62)).toFixed(3)); }
    fitAll() { this.setView({ x: 40, y: 30, w: 920, h: 644 }); }
    fitPoints(pts, pad = 60, minW = 150) {
      if (!pts.length) return this.fitAll();
      let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x)), y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
      let w = Math.max(x1 - x0 + pad * 2, minW), h = Math.max(y1 - y0 + pad * 2, minW / (VB.w / VB.h));
      this.setView({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - h / 2, w, h });
    }
    zoomBy(f) { const v = this.view, cx = v.x + v.w / 2, cy = v.y + v.h / 2, w = v.w / f, h = v.h / f; this.setView({ x: cx - w / 2, y: cy - h / 2, w, h }); }
    bindGestures() {
      const sv = this.svg, P = new Map(); let last = null;
      const pt = (e) => { const r = sv.getBoundingClientRect(), v = this.view, sc = Math.max(v.w / r.width, v.h / r.height); return { sc, rx: r.left + r.width / 2, ry: r.top + r.height / 2, cx: v.x + v.w / 2, cy: v.y + v.h / 2 }; };
      sv.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('[data-pin]')) return; sv.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = null; this.moved = false; });
      sv.addEventListener('pointermove', e => {
        if (!P.has(e.pointerId)) return;
        const prev = P.get(e.pointerId), cur = { x: e.clientX, y: e.clientY }; P.set(e.pointerId, cur);
        const r = sv.getBoundingClientRect(), v = this.view, sc = Math.max(v.w / r.width, v.h / r.height);
        if (P.size === 1) {
          this.moved = this.moved || Math.hypot(cur.x - prev.x, cur.y - prev.y) > 1;
          this.view = { ...v, x: v.x - (cur.x - prev.x) * sc, y: v.y - (cur.y - prev.y) * sc }; this.apply();
        } else if (P.size === 2) {
          const [a, b] = [...P.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (last) { const f = dist / last; const w = Math.min(Math.max(v.w / f, 70), 2200), h = w / (VB.w / VB.h); this.view = { x: v.x + (v.w - w) / 2, y: v.y + (v.h - h) / 2, w, h }; this.apply(); }
          last = dist;
        }
      });
      const up = e => { P.delete(e.pointerId); last = null; };
      sv.addEventListener('pointerup', up); sv.addEventListener('pointercancel', up);
      sv.addEventListener('wheel', e => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.25 : .8); }, { passive: false });
    }
    /* ---- دبابيس ---- */
    clearPins() { this.gPins.replaceChildren(); this.pins.clear(); }
    addPin(k, o = {}) {
      if (k.x == null) return;
      const g = el('g', { class: 'pin z' + k.zone + (o.done ? ' done' : '') + (o.sel ? ' sel' : '') + (o.dim ? ' dim' : ''), transform: `translate(${k.x} ${k.y})`, 'data-pin': k.id, tabindex: o.dim ? -1 : 0, role: 'button', 'aria-label': k.name }, this.gPins);
      const inner = el('g', { class: 'pin-in' }, g);
      if (o.sel) { el('circle', { r: 16, class: 'pin-pulse' }, inner); }
      if (o.dim) {
        el('circle', { r: 3.4, class: 'pin-dot' }, inner);
      } else {
        el('path', { d: 'M0 0C-7 -9 -10 -13 -10 -19a10 10 0 0 1 20 0C10 -13 7 -9 0 0z', class: 'pin-body', filter: `url(#sh-${uid})` }, inner);
        el('circle', { cx: 0, cy: -19, r: 4.2, class: 'pin-hole' }, inner);
        if (o.done) { const c = el('path', { d: 'M-3 -19.2l2.2 2.2 4-4.4', class: 'pin-tick' }, inner); }
      }
      if (o.onClick) g.addEventListener('click', ev => { if (this.moved) return; ev.stopPropagation(); o.onClick(k); });
      this.pins.set(k.id, g);
      return g;
    }
    showAnchors(list, n) {
      this.gAnch.replaceChildren();
      list.forEach((a, i) => {
        const g = el('g', { transform: `translate(${a.x} ${a.y})`, class: 'anch' + (a.on ? ' on' : '') }, this.gAnch);
        el('circle', { r: 11, class: 'anch-bg', filter: `url(#sh-${uid})` }, g);
        const t = el('text', { class: 'anch-t', 'text-anchor': 'middle', 'dominant-baseline': 'central', y: 1 }, g); t.textContent = i + 1;
      });
    }
    setMe(xy, o = {}) {
      this.gMe.replaceChildren();
      if (!xy) return;
      const g = el('g', { class: 'me', transform: `translate(${xy.x} ${xy.y})` }, this.gMe);
      if (o.acc) el('circle', { r: Math.min(Math.max(o.acc * (VB.w / 640) / 3, 8), 60), class: 'me-acc' }, g);
      el('circle', { r: 11, class: 'me-pulse' }, g);
      el('circle', { r: 7.5, class: 'me-dot', filter: `url(#sh-${uid})` }, g);
      const t = el('text', { y: -17, class: 'me-t', 'text-anchor': 'middle' }, g); t.textContent = 'أنت هنا';
    }
    setRoute(pts) {
      this.gRoute.replaceChildren();
      if (!pts || pts.length < 2) return;
      const d = 'M' + pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L');
      el('path', { d, class: 'route-case' }, this.gRoute);
      el('path', { d, class: 'route' }, this.gRoute);
    }
    destroy() { cancelAnimationFrame(this._raf); this.host.replaceChildren(); }
  }
  let uid = Math.random().toString(36).slice(2, 7);

  window.SMap = { ServiceMap, Geo, load, ANCHORS, ZORDER, VB, CHURCH };
})();
