/* ============================================================
   هدايا العيد — خدمة براعم
   البيانات متاحة من data.json والموقع يفتح مباشرة.
   الحضور وتسليم الهدايا بيتقروا ويتكتبوا على نفس Google Sheet.
   ============================================================ */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, c = '') => `<svg class="ic ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};
const AR = n => Number(n).toLocaleString('ar-EG');
const { ServiceMap, Geo, ANCHORS } = SMap;

/* ---------- المناطق ---------- */
const ORDER = ['1', '2', '3', '4', '6', '8', '9', '7', '5', 'm', 'o', 'n'];   // ترتيب بيمشي مع القرب الجغرافي
const ZINFO = {
  1: 'محمد عسكر · أسامة خليل · محيي الدين عطية', 2: 'محمد عبد الحليم · مختار سالم · عبد الشافي حسن',
  3: 'البشرى · أبو سيف · فايق جبريل · مرزوق', 4: 'عطوه حسن · المرديني · فخري سيدهم · ترعة حمزة',
  5: 'فوزي كيرلس · دياب فهمي · الكواكبي · عاصم', 6: 'الشيخ الأشموني · محمود سامي عامر · نجيب شكور',
  7: 'قاسم أمين · الشيخ الشيمي · الشيخ الفيومي', 8: 'علي شعراوي · حامد رضوان · الشيخ الأشموني',
  9: 'ولي العهد · المنفلوطي · علي بهجت · مصر والسودان',
  m: 'عناوين في المليحة بس اسم الشارع مش مرسوم على الخريطة', o: 'عناوين بعيدة (جيزة، إسكندرية، شبرا الخيمة…)', n: 'لسه مفيش عنوان مسجّل',
};
const zName = z => /^\d$/.test(z) ? 'منطقة ' + z : ({ m: 'المليحة — شارع غير مرسوم', o: 'خارج منطقة الخدمة', n: 'من غير عنوان' }[z]);
const zNum = z => /^\d$/.test(z) ? z : ({ m: '؟', o: '↗', n: '–' }[z]);
const zKey = k => String(k.zone ?? 'n');

/* ---------- الحالة ---------- */
let D = null, K = [], KM = new Map();
let ATT = {}, GIFT = {}, CFGS = {}, SS = 'off', LASTF = 0;
let Q = LS.get('eid.q', []);
let ME = null, WATCH = null, T = null;
const UI = { q: '', f: 'all', sort: 'zone', showAll: LS.get('eid.all', false), zone: 'all' };
let PAGE = null, CURMAP = null, MODALMAP = null;

/* ---------- تحميل البيانات ---------- */
async function loadData() {
  return (await fetch('data.json', { cache: 'no-cache' })).json();
}

/* ---------- الاتصال بجوجل شيت ---------- */
async function pull() {
  const C = D.config; if (!C.api) { SS = 'off'; return; }
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch(C.api + (C.api.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(C.key) + '&_=' + Date.now(), { signal: ac.signal });
    const j = await r.json();
    if (!j.ok) throw Error(j.err || 'خطأ');
    const att = {};
    for (const c in j.tabs || {}) (j.tabs[c].rows || []).forEach(r => {
      const n = r.slice(2).filter(v => v === 'ح').length;
      if (n) att[r[0]] = (att[r[0]] || 0) + n;
    });
    ATT = att; GIFT = j.gifts || {}; CFGS = j.cfg || {};
    Q.forEach(o => { if (o.t === 'gift') { if (o.v) GIFT[o.id] = { ts: o.ts, by: o.by }; else delete GIFT[o.id]; } });
    LS.set('eid.sh', { ATT, GIFT, CFGS, at: Date.now() });
    SS = 'ok'; LASTF = Date.now();
    adoptGeo();
  } catch (e) { console.warn('pull', e); SS = SS === 'ok' ? 'ok' : 'err'; }
  finally { clearTimeout(tm); }
}
let flushing = false;
async function flush() {
  const C = D?.config; if (flushing || !Q.length || !C?.api) return;
  flushing = true;
  try {
    const batch = Q.slice();
    const r = await fetch(C.api, { method: 'POST', body: JSON.stringify({ key: C.key, ops: batch }) });
    const j = await r.json();
    if (j && j.ok) { Q = Q.filter(o => !batch.includes(o)); LS.set('eid.q', Q); SS = 'ok'; }
    else throw Error(j?.err || 'فشل');
  } catch (e) { console.warn('flush', e); SS = 'err'; }
  finally { flushing = false; paintStatus(); }
}
function enqueue(op) {
  if (op.t === 'gift') Q = Q.filter(o => !(o.t === 'gift' && o.id === op.id));
  if (op.t === 'cfg') Q = Q.filter(o => !(o.t === 'cfg' && o.k === op.k));
  Q.push(op); LS.set('eid.q', Q); flush();
}
setInterval(() => { if (D && Q.length) flush(); }, 15000);
addEventListener('online', () => { if (D) { flush(); refresh(true); } });

/* ---------- ضبط الخريطة على إحداثيات حقيقية ---------- */
function loadGeo() {
  const g = LS.get('eid.geo', null);
  const pts = [];
  if (g?.pts) ANCHORS.forEach(a => { const p = g.pts[a.id]; if (p && isFinite(p.lat) && isFinite(p.lng)) pts.push({ x: a.x, y: a.y, lat: p.lat, lng: p.lng }); });
  T = pts.length >= 3 ? Geo.fit(pts) : null; Geo.T = T;
}
function adoptGeo() {
  const sg = CFGS.geo, lg = LS.get('eid.geo', null);
  if (sg?.pts && (!lg || (sg.ts || 0) > (lg.ts || 0))) { LS.set('eid.geo', sg); loadGeo(); }
}
const kll = k => (T && k.x != null) ? Geo.toLL(k.x, k.y) : null;
function distOf(k) { const p = kll(k); return (p && ME) ? Geo.dist(ME.lat, ME.lng, p.lat, p.lng) : null; }
const fmtD = m => m < 950 ? AR(Math.round(m / 10) * 10) + ' م' : AR((m / 1000).toFixed(1)) + ' كم';
const kidAvatar = (k, extra = '') => k.photo
  ? `<img class="av ${extra}" src="${esc(k.photo)}" alt="${esc(k.name)}" loading="lazy">`
  : `<div class="av ${extra}">${esc(k.name.trim()[0] || '؟')}</div>`;

/* ---------- أدوات البيانات ---------- */
const attended = k => (ATT[k.id] || 0) > 0;
const isDone = k => !!GIFT[k.id];
const pool = () => K.filter(k => UI.showAll || attended(k));
function sortKids(a, b) {
  const sa = (a.street || '~') + String(a.addr.match(/^\s*(\d+)/)?.[1] ?? '').padStart(4, '0'), sb = (b.street || '~') + String(b.addr.match(/^\s*(\d+)/)?.[1] ?? '').padStart(4, '0');
  return sa.localeCompare(sb, 'ar') || a.name.localeCompare(b.name, 'ar');
}
function groups(list) {
  const m = {}; list.forEach(k => (m[zKey(k)] = m[zKey(k)] || []).push(k));
  return ORDER.filter(z => m[z]).map(z => ({ z, list: m[z].sort(sortKids) }));
}
function stats(list = pool()) { const done = list.filter(isDone).length; return { n: list.length, done, left: list.length - done, pct: list.length ? Math.round(done / list.length * 100) : 0 }; }
function phoneLine(k) {
  const a = [];
  if (k.mom) a.push(['ماما', k.mom]); if (k.dad) a.push(['بابا', k.dad]);
  return a;
}
const waLink = n => 'https://wa.me/' + (n.startsWith('0') ? '2' + n : n);
const cleanAddr = k => {
  let a = k.addr.replace(/[،;؛]/g, '،');
  if (k.street) { const num = a.match(/^\s*(\d+)/)?.[1]; return `${num ? num + ' ' : ''}شارع ${k.street}`; }
  return a.split(' - ')[0];
};
function gAddr(k) {
  if (k.street) { const num = k.addr.match(/^\s*(\d+)/)?.[1]; return `${num ? num + ' ' : ''}شارع ${k.street}، المليحة، حدائق القبة، القاهرة`; }
  let a = k.addr.split(' - ')[0].replace(/(شقة|الدور|دور)\s*\S+/g, '').replace(/[؛،\s]+$/g, '').trim();
  if (!/القاهرة|الجيزة|الإسكندرية|القليوبية|الاسكندرية/.test(a)) a += (k.zone === 'm' ? '، المليحة، حدائق القبة' : '') + '، القاهرة';
  return a;
}
const gDir = k => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(gAddr(k)) + '&travelmode=walking';
const gOpen = k => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(gAddr(k));

/* ---------- واجهة: أدوات ---------- */
function toast(t) { const e = $('#toast'); e.innerHTML = `<span>${esc(t)}</span>`; clearTimeout(toast.t); toast.t = setTimeout(() => e.replaceChildren(), 2600); }
function paintStatus() { const b = $('#rf'); if (b) b.title = SS === 'ok' ? 'متصل بجوجل شيت — اضغط للتحديث' : SS === 'err' ? 'مفيش اتصال — اضغط للمحاولة' : 'غير متصل'; }

/* ---------- الصفحات ---------- */
const NAV = [['home', 'home', 'الرئيسية'], ['list', 'list', 'الكروت'], ['map', 'map', 'الخريطة'], ['setup', 'settings', 'الإعدادات']];
function buildNav() {
  $('#nav').innerHTML = NAV.map(([h, i, t]) => `<a href="#${h}" data-h="${h}">${icon(i)}<span>${t}</span></a>`).join('');
  $('#tabs').innerHTML = NAV.map(([h, i, t]) => `<a href="#${h}" data-h="${h}">${icon(i)}<span>${t}</span></a>`).join('');
}
function route() {
  if (!D) return;
  const [h, arg] = (location.hash.slice(1) || 'home').split('/');
  PAGE = NAV.some(n => n[0] === h) ? h : 'home';
  $$('#nav a,#tabs a').forEach(a => a.classList.toggle('on', a.dataset.h === PAGE));
  render(arg ? decodeURIComponent(arg) : null);
}
function render(arg) {
  CURMAP?.destroy(); CURMAP = null;
  const v = $('#view');
  const fn = { home: pHome, list: pList, map: pMap, setup: pSetup }[PAGE];
  v.innerHTML = `<div class="page">${fn(arg)}</div>`;
  requestAnimationFrame(() => { $('.page', v)?.classList.add('in'); $$('.pbar i,.ring').forEach(e => e); });
  const after = { home: null, list: null, map: aMap, setup: aSetup }[PAGE]; after?.();
  scrollTo(0, 0);
}
function banner() {
  if (SS === 'ok' && !UI.showAll && K.some(attended)) return '';
  const ms = [];
  if (!D.config.api) ms.push('الموقع مش متربط بجوجل شيت.');
  else if (SS !== 'ok') ms.push(`مفيش اتصال بجوجل شيت دلوقتي، فمش قادر أعرف مين حضر. <a href="#" data-act="refresh">جرّب تاني</a> أو شغّل «عرض كل الأطفال» من <a href="#setup">الإعدادات</a>.`);
  else if (!K.some(attended)) ms.push('لسه ماتسجّلش حضور لأي طفل في الشيت، فمفيش كروت تظهر.');
  return ms.length ? `<div class="warnbar">${icon('alert')}<div>${ms.join(' ')}</div></div>` : '';
}
function ring(p) { const L = 100; return `<svg class="ring" viewBox="0 0 36 36" style="--L:${L};--o:${L - p}"><circle class="tr" cx="18" cy="18" r="15.9155"/><circle class="fg" cx="18" cy="18" r="15.9155"/><text x="18" y="20.6" text-anchor="middle">${AR(p)}٪</text></svg>`; }

function pHome() {
  const s = stats(), g = groups(pool());
  return `${banner()}
  <section class="hero">
    <div class="card hero-main">
      <h1>${icon('gift')}<span>هدايا العيد</span></h1>
      <p>كل الأطفال اللي حضروا معانا ولو مرة، متقسّمين بالمناطق اللي جنب بعض عشان الدور يبقى أسرع. دوس على الطفل وهتلاقي مكانه على الخريطة والطريق ليه.</p>
      <div class="meta-row"><span class="chip">${icon('users')} ${AR(s.n)} طفل</span><span class="chip">${icon('map')} ${AR(g.filter(x => /\d/.test(x.z)).length)} مناطق</span><a class="chip" href="#list">${icon('list')} افتح الكروت</a></div>
    </div>
    <div class="card hero-side">${ring(s.pct)}<b>اتسلّم ${AR(s.done)} من ${AR(s.n)}</b><span class="sub">${s.left ? 'فاضل ' + AR(s.left) + ' هدية' : 'كل الهدايا اتسلّمت 🎉'}</span></div>
  </section>
  <section class="stats">
    <div class="card st"><span class="e">${icon('users')}</span><div><b>${AR(s.n)}</b><small>حضروا ولو مرة</small></div></div>
    <div class="card st ok"><span class="e">${icon('checkc')}</span><div><b>${AR(s.done)}</b><small>اتسلّمت</small></div></div>
    <div class="card st gold"><span class="e">${icon('gift')}</span><div><b>${AR(s.left)}</b><small>متبقية</small></div></div>
  </section>
  <h2>${icon('map')} المناطق</h2>
  <div class="zgrid">${g.map(({ z, list }) => { const t = stats(list); return `<a class="card zc z${z}" href="#list/${z}">
      <h3><span class="znum">${zNum(z)}</span>${zName(z)}</h3><div class="zs">${esc(ZINFO[z] || '')}</div>
      <div class="pbar"><i style="--w:${t.pct}%"></i></div><div class="row"><span>${AR(t.n)} طفل</span><span>${t.left ? 'متبقي ' + AR(t.left) : 'خلصت ✓'}</span></div></a>`; }).join('') || `<div class="card empty">${icon('gift')}<b>مفيش أطفال تتعرض لسه</b></div>`}</div>`;
}

function kidCard(k) {
  const done = isDone(k), n = ATT[k.id] || 0, d = distOf(k), ph = phoneLine(k), z = zKey(k);
  return `<article class="card kid z${z}${done ? ' done' : ''}" data-id="${k.id}">
    ${done ? `<span class="done-mark">${icon('check')} اتسلّمت</span>` : ''}
    ${kidAvatar(k)}
    <div class="inf"><h3>${esc(k.name)}</h3>
      <div class="meta"><span class="tag">${esc(k.cls)}</span>${k.active ? '' : '<span class="tag off">غير نشط</span>'}<span>حضر ${AR(n)} ${n === 1 ? 'مرة' : n === 2 ? 'مرتين' : n <= 10 ? 'مرات' : 'مرة'}</span>${d != null ? `<span class="dist">${icon('nav')} ${fmtD(d)}</span>` : ''}</div>
      <div class="addr">${icon('pin')}<span>${k.addr ? esc(cleanAddr(k)) : 'مفيش عنوان مسجّل'}${k.street ? `<small>${esc(zName(z))} · شارع ${esc(k.street)}</small>` : ''}</span></div>
      ${ph.length ? `<div class="phones">${ph.map(([w, n]) => `<span class="ph"><a href="tel:${n}" aria-label="اتصال بـ ${w}">${icon('phone')}<span class="who">${w}</span><b>${esc(n)}</b></a><a href="${waLink(n)}" target="_blank" rel="noopener" aria-label="واتساب ${w}">${icon('chat')}</a></span>`).join('')}</div>` : '<div class="phones sub">مفيش رقم تليفون</div>'}
    </div>
    <div class="acts">
      <button class="b pri sm" data-act="detail" data-id="${k.id}">${icon('map')} تفاصيل والخريطة</button>
      <button class="b sm ${done ? 'done' : 'gold'}" data-act="gift" data-id="${k.id}">${done ? icon('check') + ' اتسلّمت' : icon('gift') + ' تم تسليم الهدية'}</button>
    </div></article>`;
}

function pList(arg) {
  UI.zone = arg ? (arg === 'all' ? 'all' : arg) : 'all';
  const base = pool(), all = groups(base);
  let list = base.filter(k => {
    if (UI.f === 'done' && !isDone(k)) return false; if (UI.f === 'left' && isDone(k)) return false;
    if (UI.zone !== 'all' && zKey(k) !== UI.zone) return false;
    if (UI.q) { const q = UI.q.replace(/\s+/g, ' ').trim(); if (!(k.name + ' ' + k.addr + ' ' + k.mom + ' ' + k.dad + ' ' + k.cls).includes(q)) return false; }
    return true;
  });
  const near = UI.sort === 'near' && T && ME;
  const chips = `<div class="chips"><button class="${UI.zone === 'all' ? 'on' : ''}" data-act="zone" data-z="all">الكل <small>${AR(base.length)}</small></button>${all.map(({ z, list: l }) => `<button class="zd z${z} ${UI.zone === z ? 'on' : ''}" data-act="zone" data-z="${z}">${zName(z).replace('المليحة — ', '').replace('خارج منطقة الخدمة', 'بعيد')} <small>${AR(l.length)}</small></button>`).join('')}</div>`;
  let body;
  if (!list.length) body = `<div class="card empty">${icon('search')}<b>مفيش نتايج</b><span class="sub">جرّب تغيّر البحث أو الفلتر</span></div>`;
  else if (near) {
    list.sort((a, b) => (distOf(a) ?? 1e9) - (distOf(b) ?? 1e9));
    body = `<div class="cards">${list.map(kidCard).join('')}</div>`;
  } else {
    body = groups(list).map(({ z, list: l }) => { const t = stats(groups(base).find(x => x.z === z).list); return `<div class="zhead z${z}"><span class="znum">${zNum(z)}</span><div><h3>${zName(z)}</h3><div class="zs">${esc(ZINFO[z] || '')}</div></div>
      <div class="zp">${AR(t.done)}/${AR(t.n)} اتسلّم<div class="pbar"><i style="--w:${t.pct}%"></i></div></div></div><div class="cards">${l.map(kidCard).join('')}</div>`; }).join('');
  }
  const s = stats(list);
  return `${banner()}<h2>${icon('list')} الكروت <span class="sub">(${AR(list.length)})</span></h2>
    <div class="tb"><input id="q" type="search" placeholder="ابحث بالاسم أو العنوان أو التليفون…" value="${esc(UI.q)}" aria-label="بحث">
      <select id="ff" aria-label="فلتر"><option value="all">كل الحالات</option><option value="left" ${UI.f === 'left' ? 'selected' : ''}>لسه ماتسلّمتش</option><option value="done" ${UI.f === 'done' ? 'selected' : ''}>اتسلّمت</option></select>
      <select id="ss" aria-label="الترتيب"><option value="zone">ترتيب بالمناطق (الأقرب لبعض)</option><option value="near" ${UI.sort === 'near' ? 'selected' : ''}>الأقرب ليّا ${T ? '' : '(محتاج ضبط الخريطة)'}</option></select></div>
    ${chips}${body}`;
}

function pMap() {
  return `${banner()}<h2>${icon('map')} خريطة المنطقة</h2>
  <div class="chips" id="mchips"></div>
  <div class="mapbox tall" id="mapbox">
    <div class="mctl"><button data-m="in" aria-label="تكبير">${icon('plus')}</button><button data-m="out" aria-label="تصغير">${icon('minus')}</button><button data-m="all" aria-label="الخريطة كلها">${icon('map')}</button><button data-m="me" aria-label="موقعي" id="mme">${icon('locate')}</button></div>
    <div class="mleg"><span><i style="background:var(--gold)"></i>متبقي</span><span><i style="background:var(--ok)"></i>اتسلّمت</span><span><i style="background:var(--blue)"></i>أنت</span></div>
    <div id="mhost"></div><div id="mmini"></div>
  </div>
  <p class="sub" style="margin-top:10px">مكان كل دبوس تقريبي على مستوى الشارع. اضغط على دبوس عشان تشوف صاحبه وتفتح الطريق في جوجل ماب.</p>`;
}
function aMap() {
  const host = $('#mhost'); const m = CURMAP = new ServiceMap(host);
  let zsel = UI.mapZone || 'all';
  const draw = () => {
    m.clearPins(); const list = pool().filter(k => k.x != null);
    list.forEach(k => m.addPin(k, { done: isDone(k), onClick: openMini }));
    m.setMe(ME && T ? Geo.toXY(ME.lat, ME.lng) : null, { acc: ME?.acc });
  };
  const chips = () => { const g = groups(pool()).filter(x => /\d/.test(x.z)); $('#mchips').innerHTML = `<button class="${zsel === 'all' ? 'on' : ''}" data-mz="all">الكل</button>` + g.map(({ z, list }) => `<button class="zd z${z} ${zsel === z ? 'on' : ''}" data-mz="${z}">منطقة ${z} <small>${AR(list.length)}</small></button>`).join(''); };
  const fit = () => { if (zsel === 'all') m.fitAll(); else m.fitPoints(pool().filter(k => zKey(k) === zsel && k.x != null), 55, 190); };
  draw(); chips(); fit();
  $('#mchips').onclick = e => { const b = e.target.closest('[data-mz]'); if (!b) return; zsel = UI.mapZone = b.dataset.mz; chips(); fit(); $('#mmini').replaceChildren(); };
  $('#mapbox').querySelector('.mctl').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    ({ in: () => m.zoomBy(1.5), out: () => m.zoomBy(1 / 1.5), all: () => { zsel = 'all'; chips(); m.fitAll(); }, me: () => locate(true) }[b.dataset.m])();
  };
  m.onMe = () => m.setMe(ME && T ? Geo.toXY(ME.lat, ME.lng) : null, { acc: ME?.acc });
  m.redraw = draw;
  function openMini(k) {
    $$('.pin.sel', host).forEach(p => p.classList.remove('sel')); m.pins.get(k.id)?.classList.add('sel');
    $('#mmini').innerHTML = `<div class="card mini">${kidAvatar(k, `z${zKey(k)}`)}<div><h4>${esc(k.name)}</h4><small>${esc(zName(zKey(k)))} · ${esc(cleanAddr(k))}</small></div><button class="b pri sm" data-act="detail" data-id="${k.id}">تفاصيل</button></div>`;
    m.fitPoints([k], 90, 230);
  }
}

/* ---------- الإعدادات + ضبط الخريطة ---------- */
function pSetup() {
  const g = LS.get('eid.geo', null), pts = g?.pts || {};
  const rows = ANCHORS.map((a, i) => { const p = pts[a.id]; return `<div class="card crow ${p ? 'ok' : ''}" data-a="${a.id}"><span class="n">${i + 1}</span><p>${esc(a.name)}</p>
    <div class="in"><input inputmode="decimal" dir="ltr" placeholder="مثال: 30.0912, 31.2845" value="${p ? p.lat.toFixed(6) + ', ' + p.lng.toFixed(6) : ''}" aria-label="إحداثيات النقطة ${i + 1}">
    <a class="b sm" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.q)}">${icon('ext')} دوّر عليها في جوجل ماب</a>
    <button class="b sm" data-act="here" data-a="${a.id}">${icon('locate')} أنا واقف هنا</button></div></div>`; }).join('');
  return `<h2>${icon('settings')} الإعدادات</h2>
  <div class="card" style="padding:16px 20px;margin-bottom:16px;display:flex;gap:14px;flex-wrap:wrap;align-items:center">
    <span class="pill ${SS === 'ok' ? 'ok' : SS === 'err' ? 'bad' : 'wait'}">${SS === 'ok' ? '● متصل بجوجل شيت' : SS === 'err' ? '● مفيش اتصال' : '● غير مربوط'}</span>
    <span class="pill ${T ? 'ok' : 'wait'}">${T ? '● الخريطة مضبوطة (دقة ~' + AR(Math.round(T.rms)) + ' م)' : '● الخريطة لسه مش مضبوطة'}</span>
    ${Q.length ? `<span class="pill wait">${AR(Q.length)} تسجيل مستني يتبعت</span>` : ''}
    <label style="display:inline-flex;gap:8px;align-items:center;margin-inline-start:auto;font-size:14px"><input type="checkbox" id="showall" ${UI.showAll ? 'checked' : ''}> عرض كل الأطفال (مش بس اللي حضر)</label>
  </div>
  <div class="twocol">
    <div>
      <h2 style="margin-top:0">${icon('locate')} ضبط الخريطة على جوجل ماب <span class="sub">(مرة واحدة)</span></h2>
      <div class="steps" style="margin-bottom:14px"><div class="card"><span class="e">${icon('route')}</span><h3>ليه محتاجه؟</h3><p>عشان مكانك الحقيقي (من الـ GPS) يظهر على الخريطة المرسومة ويترسم الطريق للطفل. محتاج 3 نقط على الأقل من الـ 5 (كل ما تضيف أكتر الدقة تزيد).</p></div>
      <div class="card"><span class="e">${icon('pin')}</span><h3>إزاي؟</h3><p>دوس «دوّر عليها في جوجل ماب»، اضغط مطوّلًا على النقطة نفسها، انسخ الأرقام اللي بتظهر فوق (مثل 30.09, 31.28) والصقها هنا. الأرقام على الخريطة اللي جنبك بتوريك مكان كل نقطة.</p></div></div>
      <div class="cal">${rows}</div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="b pri" data-act="savegeo">${icon('check')} حفظ الضبط</button><button class="b" data-act="cleargeo">${icon('undo')} مسح الضبط</button></div>
      <p class="sub" id="calmsg" style="margin-top:10px"></p>
    </div>
    <div class="mapbox" id="calmap"></div>
  </div>
  <h2>${icon('settings')} البيانات</h2>
  <div class="card" style="padding:16px 20px"><p class="sub" style="line-height:1.9">لتحديث بيانات الأطفال استبدل ملف data.json من الإكسيل بحسب خطوات ملف README.</p></div>`;
}
function aSetup() {
  const m = CURMAP = new ServiceMap($('#calmap'), {}); m.fitAll();
  const upd = () => { const g = LS.get('eid.geo', null)?.pts || {}; m.showAnchors(ANCHORS.map(a => ({ x: a.x, y: a.y, on: !!g[a.id] }))); };
  upd();
  $('#showall').onchange = e => { UI.showAll = e.target.checked; LS.set('eid.all', UI.showAll); toast(UI.showAll ? 'هيظهروا كل الأطفال' : 'هيظهر اللي حضر بس'); };
}
function parseLL(s) {
  s = String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[٫]/g, '.');
  const m = s.match(/(-?\d{1,3}\.\d+)\s*[,،;\s]\s*(-?\d{1,3}\.\d+)/); if (!m) return null;
  const lat = +m[1], lng = +m[2]; if (lat < 20 || lat > 33 || lng < 24 || lng > 37) return null; return { lat, lng };
}
function saveGeo() {
  const pts = {}; let bad = 0;
  $$('.crow').forEach(r => { const v = $('input', r).value.trim(); if (!v) return; const p = parseLL(v); if (p) pts[r.dataset.a] = p; else { bad++; $('input', r).style.borderColor = 'var(--bad)'; } });
  const n = Object.keys(pts).length, msg = $('#calmsg');
  if (bad) { msg.textContent = 'في إحداثيات مش مفهومة (الصيغة: 30.0912, 31.2845).'; return; }
  if (n < 3) { msg.textContent = 'محتاج 3 نقط على الأقل.'; return; }
  const v = { ts: Date.now(), pts }; LS.set('eid.geo', v); loadGeo();
  if (!T) { msg.textContent = 'النقط دي على خط مستقيم تقريبًا — اختار نقط متفرقة أكتر.'; return; }
  enqueue({ t: 'cfg', k: 'geo', v }); route();
  toast(`اتحفظ ✓ دقة الضبط حوالي ${AR(Math.round(T.rms))} متر`);
}

/* ---------- تفاصيل الطفل ---------- */
let CURK = null, RT = { key: '' };
function openKid(id) {
  const k = KM.get(id); if (!k) return; CURK = k;
  const z = zKey(k), done = isDone(k), n = ATT[k.id] || 0, g = GIFT[k.id], ph = phoneLine(k);
  const hasMap = k.x != null;
  $('#mc').innerHTML = `<div class="mh z${z}" style="--zc:var(--z${z})">${kidAvatar(k)}<div><h2>${esc(k.name)}</h2>
      <div class="meta"><span class="tag">${esc(k.cls)}</span>${k.year ? `<span>${esc(k.year)}</span>` : ''}<span>حضر ${AR(n)} ${n === 1 ? 'مرة' : n === 2 ? 'مرتين' : 'مرات'}</span></div></div></div>
    <div class="kv"><div><small>المنطقة</small><b>${esc(zName(z))}</b></div><div><small>العنوان</small><b>${k.addr ? esc(k.addr) : 'مفيش عنوان'}</b></div>
      ${k.notes ? `<div><small>ملاحظات</small><b>${esc(k.notes)}</b></div>` : ''}${done ? `<div><small>اتسلّمت</small><b>${new Date(g.ts || Date.now()).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}${g.by ? ' · ' + esc(g.by) : ''}</b></div>` : ''}</div>
    ${ph.length ? `<div class="phones" style="margin:0 0 6px">${ph.map(([w, n]) => `<span class="ph"><a href="tel:${n}">${icon('phone')}<span class="who">${w}</span><b>${esc(n)}</b></a><a href="${waLink(n)}" target="_blank" rel="noopener" aria-label="واتساب">${icon('chat')}</a></span>`).join('')}</div>` : ''}
    <div id="rinfo"></div>
    ${hasMap ? `<div class="mapbox" id="kmap"><div class="mctl"><button data-m="in" aria-label="تكبير">${icon('plus')}</button><button data-m="out" aria-label="تصغير">${icon('minus')}</button><button data-m="fit" aria-label="كل المنطقة">${icon('map')}</button><button data-m="me" aria-label="موقعي">${icon('locate')}</button></div><div id="khost"></div></div>
      <p class="sub" style="margin:-4px 0 10px">${k.approx ? 'مكان الدبوس تقريبي على مستوى الشارع. ' : ''}للوصول بالظبط افتح جوجل ماب من الزر تحت.</p>`
      : `<div class="note" style="margin:12px 0">${icon('alert')}<span>${z === 'o' ? 'العنوان ده بعيد عن منطقة الخدمة فمش على الخريطة المرسومة. استخدم جوجل ماب.' : z === 'm' ? 'الشارع ده في المليحة بس اسمه مش مكتوب على الخريطة اللي معانا، استخدم جوجل ماب.' : 'مفيش عنوان مسجّل للطفل ده. كلّم الأهل.'}</span></div>`}
    <div class="mbtns">
      ${k.addr ? `<a class="b pri" target="_blank" rel="noopener" href="${gDir(k)}">${icon('route')} الطريق في جوجل ماب</a><a class="b" target="_blank" rel="noopener" href="${gOpen(k)}">${icon('ext')} افتح الموقع</a>` : ''}
      ${ph[0] ? `<a class="b" href="tel:${ph[0][1]}">${icon('phone')} اتصال</a>` : ''}
      ${k.addr ? `<button class="b" data-act="copy">${icon('copy')} نسخ العنوان</button>` : ''}
    </div>
    <div style="margin-top:12px"><button class="b lg2 ${done ? 'done' : 'gold'}" data-act="gift" data-id="${k.id}">${done ? icon('check') + ' اتسلّمت — اضغط للتراجع' : icon('gift') + ' تم تسليم الهدية'}</button></div>`;
  $('#modal').hidden = false; document.body.style.overflow = 'hidden'; $('#modal .sheet').scrollTop = 0;
  if (hasMap) setupKidMap(k); updateRoute(k);
}
function setupKidMap(k) {
  MODALMAP?.destroy(); const m = MODALMAP = new ServiceMap($('#khost'));
  const z = zKey(k);
  pool().filter(o => o.x != null && o.id !== k.id).forEach(o => m.addPin(o, { dim: true, done: isDone(o) }));
  m.addPin(k, { sel: true, done: isDone(k) });
  m.setMe(ME && T ? Geo.toXY(ME.lat, ME.lng) : null, { acc: ME?.acc });
  m.focusK = () => m.fitPoints([k], 85, 200);
  m.focusK();
  $('#kmap .mctl').onclick = e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    ({ in: () => m.zoomBy(1.5), out: () => m.zoomBy(1 / 1.5), fit: () => m.fitAll(), me: () => locate(true) }[b.dataset.m])();
  };
}
async function updateRoute(k) {
  const box = $('#rinfo'); if (!box || !CURK || CURK.id !== k.id) return;
  const m = MODALMAP, dest = kll(k);
  if (!ME) { box.innerHTML = k.x != null ? `<div class="rinfo">${icon('locate')}<span>${T ? 'دوس زر الموقع عشان تظهر على الخريطة ويترسم الطريق للطفل.' : 'الخريطة محتاجة ضبط مرة واحدة عشان يظهر مكانك عليها <a href="#setup" data-act="close" style="color:var(--p-ink);font-weight:600;text-decoration:underline">(اضبطها من هنا)</a>. جوجل ماب شغال عادي.'}</span><button class="b sm" data-act="locate" style="margin-inline-start:auto">${icon('locate')} موقعي</button></div>` : ''; m?.setRoute(null); return; }
  if (!T || !dest) { box.innerHTML = `<div class="rinfo">${icon('nav')}<span>مكانك اتحدد (دقة ${AR(Math.round(ME.acc || 0))} م). اضبط الخريطة عشان تظهر عليها.</span></div>`; return; }
  const me = Geo.toXY(ME.lat, ME.lng), air = Geo.dist(ME.lat, ME.lng, dest.lat, dest.lng);
  m?.setMe(me, { acc: ME.acc });
  box.innerHTML = `<div class="rinfo">${icon('route')}<span>بحسب الطريق…</span></div>`;
  const ck = [ME.lat.toFixed(4), ME.lng.toFixed(4), k.id].join();
  let r = RT.key === ck ? RT.r : null;
  if (!r) { r = await osrm(ME, dest); RT = { key: ck, r }; }
  if (!CURK || CURK.id !== k.id) return;
  const far = air > 6000;
  if (r) {
    const pts = r.coords.map(([lng, lat]) => Geo.toXY(lat, lng));
    if (!far) m?.setRoute(pts);
    box.innerHTML = `<div class="rinfo">${icon('route')}<span><b>${fmtD(r.dist)}</b> · حوالي <b>${AR(Math.max(1, Math.round(r.dur / 60)))} دقيقة مشي</b>${far ? ' — إنت بعيد عن المنطقة، افتح جوجل ماب' : ''}</span></div>`;
    if (!far) m?.fitPoints([...pts, { x: dest ? k.x : 0, y: k.y }].filter(p => isFinite(p.x)), 55, 220);
  } else {
    if (!far) m?.setRoute([me, { x: k.x, y: k.y }]);
    box.innerHTML = `<div class="rinfo">${icon('nav')}<span>المسافة المباشرة <b>${fmtD(air)}</b>${far ? ' — إنت بعيد عن المنطقة' : ' (خط مستقيم، مفيش اتصال بخدمة الطرق)'}</span></div>`;
    if (!far) m?.fitPoints([me, { x: k.x, y: k.y }], 60, 220);
  }
}
async function osrm(a, b) {
  const hosts = ['https://routing.openstreetmap.de/routed-foot', 'https://router.project-osrm.org'];
  for (const h of hosts) {
    try {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 7000);
      const r = await fetch(`${h}/route/v1/${h.includes('foot') ? 'driving' : 'foot'}/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`, { signal: ac.signal });
      clearTimeout(tm); const j = await r.json();
      if (j.routes?.[0]) return { coords: j.routes[0].geometry.coordinates, dist: j.routes[0].distance, dur: j.routes[0].duration };
    } catch (e) { }
  }
  return null;
}
function closeModal() { $('#modal').hidden = true; document.body.style.overflow = ''; MODALMAP?.destroy(); MODALMAP = null; CURK = null; }

/* ---------- الموقع (GPS) ---------- */
function locate(force) {
  if (!navigator.geolocation) { toast('المتصفح ده مش بيدعم تحديد الموقع'); return; }
  if (WATCH != null && !force) { stopLocate(); return; }
  if (WATCH != null) return;
  $('#loc').classList.add('on');
  WATCH = navigator.geolocation.watchPosition(p => {
    const first = !ME; ME = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy };
    if (first) toast(T ? 'اتحدد مكانك ✓' : 'اتحدد مكانك — اضبط الخريطة عشان يظهر عليها');
    CURMAP?.onMe?.(); if (CURK) updateRoute(CURK);
    if (PAGE === 'list' && UI.sort === 'near' && first) route();
  }, e => { stopLocate(); toast(e.code === 1 ? 'لازم تسمح للمتصفح بالوصول لموقعك' : 'مقدرتش أحدد موقعك'); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function stopLocate() { if (WATCH != null) navigator.geolocation.clearWatch(WATCH); WATCH = null; ME = null; $('#loc').classList.remove('on'); CURMAP?.onMe?.(); if (CURK) updateRoute(CURK); }

/* ---------- تسليم الهدية ---------- */
function askName() {
  return new Promise(res => {
    const sheet = $('#modal'), prev = $('#mc').innerHTML, wasHidden = sheet.hidden;
    const old = CURK;
    $('#mc').innerHTML = `<div class="mh"><div class="lg" style="width:56px;height:56px;font-size:26px;animation:none">${icon('gift')}</div><div><h2>اسمك إيه؟</h2><p class="sub">هيتسجّل جنب كل هدية بتسلّمها.</p></div></div>
      <input id="byn" style="width:100%;min-height:48px;border-radius:12px;border:1px solid var(--line-2);padding:10px 14px;font:inherit;background:var(--surface);color:var(--ink)" placeholder="اسمك" autocomplete="name"><div class="mbtns"><button class="b pri" id="bok">حفظ</button></div>`;
    sheet.hidden = false; $('#byn').focus();
    const ok = () => { const v = $('#byn').value.trim(); if (!v) return; LS.set('eid.by', v); if (wasHidden) { sheet.hidden = true; } else { $('#mc').innerHTML = prev; } res(v); if (old && !wasHidden) openKid(old.id); };
    $('#bok').onclick = ok; $('#byn').onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
}
async function toggleGift(id) {
  const k = KM.get(id); if (!k) return;
  const was = isDone(k);
  if (was && !confirm('تلغي تسجيل التسليم للطفل ده؟')) return;
  let by = LS.get('eid.by', '');
  if (!was && !by) { by = await askName(); if (!by) return; }
  const ts = Date.now();
  if (was) delete GIFT[id]; else GIFT[id] = { ts, by };
  LS.set('eid.sh', { ATT, GIFT, CFGS, at: LASTF });
  enqueue({ t: 'gift', id, name: k.name, cls: k.cls, v: was ? 0 : 1, by, ts });
  toast(was ? 'اتلغى التسليم' : 'اتسجّلت: تم تسليم الهدية ✓');
  if (CURK && CURK.id === id) { const c = CURK; openKid(c.id); }
  const keepScroll = scrollY; route(); scrollTo(0, keepScroll);
}

/* ---------- الأحداث ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const a = t.dataset.act, id = t.dataset.id;
  if (a === 'detail') { e.preventDefault(); openKid(id); }
  else if (a === 'gift') toggleGift(id);
  else if (a === 'zone') {
    UI.zone = t.dataset.z;
    const hash = '#list/' + encodeURIComponent(UI.zone);
    if (location.hash === hash) route();
    else location.hash = hash;
  }
  else if (a === 'refresh') { e.preventDefault(); refresh(); }
  else if (a === 'close') closeModal();
  else if (a === 'locate') locate(true);
  else if (a === 'copy') { try { await navigator.clipboard.writeText(CURK.addr); toast('اتنسخ العنوان ✓'); } catch { toast('مقدرتش أنسخ'); } }
  else if (a === 'here') {
    const row = t.closest('.crow'), inp = $('input', row);
    navigator.geolocation.getCurrentPosition(p => { inp.value = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6); toast('اتسجّل مكانك الحالي — دوس حفظ'); }, () => toast('لازم تسمح بالوصول للموقع'), { enableHighAccuracy: true, timeout: 20000 });
  }
  else if (a === 'savegeo') saveGeo();
  else if (a === 'cleargeo') { LS.del('eid.geo'); loadGeo(); enqueue({ t: 'cfg', k: 'geo', v: null }); route(); toast('اتمسح الضبط'); }
});
$('#mx').onclick = closeModal;
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
document.addEventListener('input', e => {
  if (e.target.id === 'q') { UI.q = e.target.value; clearTimeout(UI.t); UI.t = setTimeout(() => { const p = e.target.selectionStart; route(); const q = $('#q'); q.focus(); q.setSelectionRange(p, p); }, 220); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'ff') { UI.f = e.target.value; route(); }
  if (e.target.id === 'ss') { UI.sort = e.target.value; if (UI.sort === 'near' && !ME) { locate(true); } route(); }
});
$('#loc').onclick = () => locate();
$('#rf').onclick = () => refresh();
addEventListener('hashchange', () => { if (!$('#modal').hidden) closeModal(); route(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && D && Date.now() - LASTF > 30000) refresh(true); });

async function refresh(silent) {
  const b = $('#rf'); b.classList.add('spin');
  await flush(); await pull(); b.classList.remove('spin'); paintStatus();
  if (!silent) toast(SS === 'ok' ? 'اتحدّثت البيانات ✓' : 'مقدرتش أوصل لجوجل شيت');
  if ($('#modal').hidden && !['setup'].includes(PAGE) || !silent) { const y = scrollY; if ($('#modal').hidden) route(); scrollTo(0, y); }
}

/* ---------- تشغيل الموقع ---------- */
async function start() {
  try {
    D = await loadData();
  } catch (e) {
    console.error('تعذر تحميل البيانات', e);
    $('#splash-t').textContent = 'تعذر تحميل البيانات';
    return false;
  }
  K = D.kids; KM = new Map(K.map(k => [k.id, k]));
  const c = LS.get('eid.sh', null); if (c) { ATT = c.ATT || {}; GIFT = c.GIFT || {}; CFGS = c.CFGS || {}; LASTF = c.at || 0; SS = 'off'; }
  Q.forEach(o => { if (o.t === 'gift') { if (o.v) GIFT[o.id] = { ts: o.ts, by: o.by }; else delete GIFT[o.id]; } });
  loadGeo();
  $('.top').hidden = false; $('#tabs').hidden = false;
  buildNav(); await SMap.load();
  if (!location.hash) location.hash = '#home';
  route(); paintStatus();
  $('#splash').classList.add('off');
  await flush(); await pull(); paintStatus(); route();
  return true;
}
(async function boot() {
  await start();
})();
