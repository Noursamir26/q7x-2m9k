/* إدارة صيدلية د. وسام — admin app */
const CFG = {
  url: 'https://hdgowbyfrepfkgalyhpt.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhkZ293YnlmcmVwZmtnYWx5aHB0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NzEwNTMsImV4cCI6MjExMzU0NzA1M30.6KRXqzi9bttmcTxVDg4bvmq9LXW97nXgl5R4jfBDewk',
  branch: '71a4366e-a011-4bc8-927d-b715c634c342'
};
const S = { session: null, screen: 'splash', cache: {}, ui: {}, profile: null, focus: null, homeTok: 0, stack: [], scroll: {} };
/* كاش محلي: آخر نتيجة ناجحة لكل شاشة — الشاشة بتعرضه فورًا وتحدّث في الخلفية */
const CACHE = {
  get(k) { try { const v = JSON.parse(localStorage.getItem('idc:' + k) || 'null'); return (v && v.v) ? v : null; } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem('idc:' + k, JSON.stringify({ at: Date.now(), v: v })); } catch (e) {} }
};
const root = () => document.getElementById('root');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n) => (n === null || n === undefined || n === '' || isNaN(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
const money2 = (n) => (n === null || n === undefined || isNaN(n)) ? '—' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v) => { const n = num(v); if (n === null) return '—'; return n < 0 ? '\u200E' + fmt(n) : fmt(n); };
const num = (v) => (v === null || v === undefined || v === '' || isNaN(v)) ? null : Number(v);
/* pick the first present field out of several candidate column names */
const pick = (row, names) => { if (!row) return null; for (const n of names) if (row[n] !== undefined && row[n] !== null) return row[n]; return null; };

/* ---------------- auth ---------------- */
function saveSession(s) { S.session = s; localStorage.setItem('idarat_session', JSON.stringify(s)); }
function loadSession() { try { const s = JSON.parse(localStorage.getItem('idarat_session') || 'null'); if (s && s.access_token) S.session = s; } catch (e) {} }
async function login(email, password) {
  const r = await fetch(CFG.url + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': CFG.key },
    body: JSON.stringify({ email, password })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error_description || j.msg || j.error || 'بيانات الدخول غلط');
  saveSession({ access_token: j.access_token, refresh_token: j.refresh_token, email: (j.user && j.user.email) || email, uid: (j.user && j.user.id) || null, exp: Date.now() + (j.expires_in || 3600) * 1000 });
  await loadProfile();
}
async function refresh() {
  if (!S.session || !S.session.refresh_token) return false;
  try {
    const r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': CFG.key },
      body: JSON.stringify({ refresh_token: S.session.refresh_token })
    });
    if (!r.ok) return false;
    const j = await r.json();
    saveSession({ access_token: j.access_token, refresh_token: j.refresh_token, email: S.session.email, uid: S.session.uid, exp: Date.now() + (j.expires_in || 3600) * 1000 });
    return true;
  } catch (e) { return false; }
}
async function loadProfile() {
  try {
    const p = await one('profiles', { id: 'eq.' + S.session.uid, select: 'id,full_name,role,branch_id,is_active,avatar_url' });
    S.profile = p || null;
  } catch (e) { S.profile = null; }
  if (S.profile && S.profile.branch_id) CFG.branch = S.profile.branch_id;
  try { refreshAvatar(); } catch (e) {}
  return S.profile;
}
/* تسجيل الخروج بيفضّي كاش الأرقام كله — مفيش مستخدم تاني يشوف أرقام اللي قبله */
function clearAppCache() {
  try { Object.keys(localStorage).forEach(k => { if (k.indexOf('idc:') === 0) localStorage.removeItem(k); }); } catch (e) {}
  S.cache = {};
}
function logout() { S.session = null; S.profile = null; clearAppCache(); try { localStorage.removeItem('idc:route'); } catch (e) {} localStorage.removeItem('idarat_session'); S.stack = []; go('login'); }

/* ---------------- api ---------------- */
async function api(path, params) {
  if (!S.session) throw new Error('مفيش جلسة');
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const q = new URLSearchParams(params || {});
  const r = await fetch(CFG.url + '/rest/v1/' + path + (q.toString() ? '?' + q.toString() : ''), {
    headers: { 'apikey': CFG.key, 'Authorization': 'Bearer ' + S.session.access_token, 'Accept': 'application/json' }
  });
  if (r.status === 401) { if (await refresh()) return api(path, params); }
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && (body.message || body.hint)) || ('خطأ ' + r.status));
  return body;
}
const one = async (view, params) => { const rows = await api(view, Object.assign({ select: '*', limit: 1 }, params || {})); return Array.isArray(rows) ? (rows[0] || null) : rows; };
const many = async (view, params) => { const rows = await api(view, Object.assign({ select: '*', limit: 25 }, params || {})); return Array.isArray(rows) ? rows : []; };

/* ---------------- icons ---------------- */
const I = {
  home: '<path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4.4v-5.4H9.4V21H5a1 1 0 0 1-1-1z"/>',
  chart: '<path d="M4 19V12M10 19V7M16 19v-4M22 19V4"/>',
  cart: '<path d="M3.2 5.4h2.1l2.3 10.7h9.5l2.2-8H6.2"/><circle cx="9.1" cy="19" r="1.6"/><circle cx="16.7" cy="19" r="1.6"/>',
  users: '<circle cx="9.2" cy="8.6" r="3.1"/><path d="M3.6 19c0-3 2.5-4.9 5.6-4.9s5.6 1.9 5.6 4.9"/><path d="M16.2 6.4a2.9 2.9 0 0 1 0 5.6"/><path d="M17.6 14.6c1.8.6 2.8 2 2.8 4.4"/>',
  more: '<rect x="3.6" y="3.6" width="7" height="7" rx="2"/><rect x="13.4" y="3.6" width="7" height="7" rx="2"/><rect x="3.6" y="13.4" width="7" height="7" rx="2"/><rect x="13.4" y="13.4" width="7" height="7" rx="2"/>',
  bell: '<path d="M12 3.4c-3.2 0-5.5 2.4-5.5 5.5 0 4.3-1.7 5.5-1.7 5.5h14.4s-1.7-1.2-1.7-5.5c0-3.1-2.3-5.5-5.5-5.5Z"/><path d="M10.5 17.4a1.7 1.7 0 0 0 3 0"/>',
  card: '<rect x="3.2" y="5.6" width="17.6" height="13.6" rx="3"/><circle cx="11.4" cy="12.4" r="3"/><path d="M17.6 10.4v4"/>',
  clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  box: '<path d="M12 3.6 20 8v8l-8 4.4L4 16V8z"/><path d="M4 8l8 4.4L20 8"/>',
  star: '<path d="M12 4.2l2.3 4.8 5.3.7-3.9 3.7 1 5.3L12 16.2 7.3 18.7l1-5.3-3.9-3.7 5.3-.7z"/>',
  warn: '<path d="M12 4.4 21 19H3z"/><path d="M12 10v4M12 16.6v.1"/>',
  file: '<path d="M6.5 3.6h7L18 8v12.4H6.5z"/><path d="M13 3.6V8h5"/>',
  tag: '<path d="M4 10.5V5.4h5.1l9 9-5.1 5.1z"/><circle cx="8" cy="8" r="1.1"/>',
  shield: '<path d="M12 3.6 19 6v6c0 4.3-3 7-7 8.4C8 19 5 16.3 5 12V6z"/>',
  gear: '<circle cx="12" cy="12" r="3.1"/><path d="M12 3.6v2.2M12 18.2v2.2M4.6 12h2.2M17.2 12h2.2M6.7 6.7l1.6 1.6M15.7 15.7l1.6 1.6M17.3 6.7l-1.6 1.6M8.3 15.7l-1.6 1.6"/>',
  power: '<path d="M12 4v8"/><path d="M7.4 6.6a7.2 7.2 0 1 0 9.2 0"/>',
  user: '<circle cx="12" cy="8.4" r="3.5"/><path d="M4.8 20c0-3.6 3.2-5.8 7.2-5.8s7.2 2.2 7.2 5.8"/>',
  pill: '<rect x="3.6" y="9" width="16.8" height="6" rx="3" transform="rotate(-45 12 12)"/>',
  camera: '<path d="M4 8.6h3.1l1.5-2.4h6.8l1.5 2.4H20v10H4z"/><circle cx="12" cy="13.4" r="3.4"/>',
  image: '<rect x="3.6" y="5" width="16.8" height="14" rx="3"/><circle cx="8.6" cy="10.2" r="1.6"/><path d="M4.6 17.2l4.7-4.5 3.3 3 2.4-2.2 4.4 4.2"/>',
  check: '<path d="M5 12.7l4.6 4.3L19 7.4"/>',
  key: '<circle cx="8.6" cy="8.6" r="3.4"/><path d="M11.1 11.1 19.4 19.4M17.2 17.2l-1.7 1.7M14.4 14.4l-1.6 1.6"/>'
};
const APPVER = '0.53';
const sv = (k) => '<svg viewBox="0 0 24 24">' + (I[k] || '') + '</svg>';
const chev = '<svg class="ch" viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>';

/* ---------------- chrome ---------------- */
const NAVSVG = [
  '<svg viewBox="0 0 24 24"><path d="M4 11.2 12 4l8 7.2V20a1 1 0 0 1-1 1h-4.4v-5.4H9.4V21H5a1 1 0 0 1-1-1z"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M4 19V12M10 19V7M16 19v-4M22 19V4"/></svg>',
  '<svg viewBox="0 0 24 24"><path d="M3.2 5.4h2.1l2.3 10.7h9.5l2.2-8H6.2"/><circle cx="9.1" cy="19" r="1.6"/><circle cx="16.7" cy="19" r="1.6"/></svg>',
  '<svg viewBox="0 0 24 24"><circle cx="9.2" cy="8.6" r="3.1"/><path d="M3.6 19c0-3 2.5-4.9 5.6-4.9s5.6 1.9 5.6 4.9"/><path d="M16.2 6.4a2.9 2.9 0 0 1 0 5.6"/><path d="M17.6 14.6c1.8.6 2.8 2 2.8 4.4"/></svg>',
  '<svg viewBox="0 0 24 24"><rect x="3.6" y="3.6" width="7" height="7" rx="2"/><rect x="13.4" y="3.6" width="7" height="7" rx="2"/><rect x="3.6" y="13.4" width="7" height="7" rx="2"/><rect x="13.4" y="13.4" width="7" height="7" rx="2"/></svg>'
];
/* الشريط السفلي: الرئيسية في النص، والموجة والتاب النشط بيطلعوا فوق الخط */
const NAVORDER = [['المبيعات', 'accounts'], ['الطلبات', 'orders'], ['الرئيسية', 'home'], ['العملاء', 'customers'], ['المزيد', 'more']];
const NAVICON = [NAVSVG[1], NAVSVG[2], NAVSVG[0], NAVSVG[3], NAVSVG[4]];
const NAVFROMOLD = [2, 0, 1, 3, 4];
/* ================= شريط التنقل: الفتحة والدائرة بيسافروا مع التاب المختار =================
   نفس سلوك شريط تطبيق الموظف: التاب المختار بيطلع جوه الدايرة الخضرا وليبلّه يختفي،
   واللي كان مختار بينزل مكانه ويرجع رمادي. الفتحة بتقطع سطح الشريط وبتمشي مع الدايرة،
   ولما توصل لطرف الشريط الطرف بيدوب فيها. ٣٦٠ مللي بنفس المنحنى، مفيش باونس. */
const NAVG = { BW: 344, BT: 44, BB: 116, RC: 24, CY: 38, BTN: 52, RN: 38, FL: 8 };
const NAV_DUR = 360;
const navCb = (x1, y1, x2, y2) => (x) => {
  let t = x;
  for (let i = 0; i < 10; i++) {
    const cx = 3 * x1 * (1 - t) * (1 - t) * t + 3 * x2 * (1 - t) * t * t + t * t * t;
    const d = cx - x; if (Math.abs(d) < 1e-5) break;
    const dx = 3 * x1 * (1 - t) * (1 - t) + 6 * (x2 - x1) * (1 - t) * t + 3 * (1 - x2) * t * t;
    if (Math.abs(dx) < 1e-6) break; t -= d / dx;
  }
  return 3 * y1 * (1 - t) * (1 - t) * t + 3 * y2 * (1 - t) * t * t + t * t * t;
};
const navEase = navCb(0.22, 0.86, 0.18, 1);
const NAV_C_OFF = [141, 154, 148], NAV_C_ON = [15, 61, 51];
const navMix = (a, b, w) => { w = Math.min(1, Math.max(0, w || 0)); const c = a.map((v, i) => Math.round(v + (b[i] - v) * w)); return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; };
/* تقاطع دايرة الفتحة مع قوس طرف الشريط — بيخلي الطرف يندمج في الفتحة */
function navMergeCorner(cx, side, G) {
  const c1x = side < 0 ? G.RC : G.BW - G.RC, c1y = G.BT + G.RC;
  const r1 = G.RC + G.FL, r2 = G.RN + G.FL;
  const dx = cx - c1x, dy = G.CY - c1y, d = Math.hypot(dx, dy) || 1;
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const ux = dx / d, uy = dy / d;
  const p1 = [c1x + a * ux + h * (-uy), c1y + a * uy + h * ux];
  const p2 = [c1x + a * ux - h * (-uy), c1y + a * uy - h * ux];
  const c3 = p1[1] < p2[1] ? p1 : p2;
  return {
    t1: [c1x + G.RC * (c3[0] - c1x) / r1, c1y + G.RC * (c3[1] - c1y) / r1],
    t2: [cx + G.RN * (c3[0] - cx) / r2, G.CY + G.RN * (c3[1] - G.CY) / r2]
  };
}
function navWavePath(cx0, G) {
  G = G || NAVG;
  const f = (v) => v.toFixed(2);
  if (cx0 === null || cx0 === undefined) return { f: 'M0,' + f(G.BT) + ' H' + f(G.BW) + ' V' + f(G.BB) + ' H0 Z', cx: null };
  const dy = G.BT - G.CY, K = G.RN + G.FL, J = dy + G.FL;
  const xf = Math.sqrt(K * K - J * J);
  const XMIN = G.RC + Math.sqrt((G.RN + G.FL) * (G.RN + G.FL) - (G.BT - G.CY + G.FL) * (G.BT - G.CY + G.FL));
  const XMAX = G.BW - XMIN;
  const cx = Math.min(Math.max(cx0, XMIN), XMAX);
  const mL = cx - xf, mR = cx + xf;
  const tx = cx - xf * G.RN / K, ty = G.CY + J * G.RN / K;
  const nearL = mL < G.RC + 2, nearR = mR > G.BW - G.RC - 2;
  let L, R;
  if (nearL) {
    const m = navMergeCorner(cx, -1, G);
    L = { sx: m.t1[0], sy: m.t1[1], seg: 'A ' + f(G.FL) + ' ' + f(G.FL) + ' 0 0 1 ' + f(m.t2[0]) + ',' + f(m.t2[1]) };
  } else {
    L = { sx: G.RC, sy: G.BT, seg: 'H ' + f(mL) + ' A ' + f(G.FL) + ' ' + f(G.FL) + ' 0 0 1 ' + f(tx) + ',' + f(ty) };
  }
  if (nearR) {
    const m = navMergeCorner(cx, 1, G);
    R = { ex: m.t1[0], ey: m.t1[1], seg: 'A ' + f(G.FL) + ' ' + f(G.FL) + ' 0 0 1 ' + f(m.t1[0]) + ',' + f(m.t1[1]), from: m.t2 };
  } else {
    R = { ex: G.BW - G.RC, ey: G.BT, seg: 'H ' + f(G.BW - G.RC), from: [2 * cx - tx, ty] };
  }
  return {
    f: 'M ' + f(L.sx) + ',' + f(L.sy) + ' ' + L.seg
      + ' A ' + f(G.RN) + ' ' + f(G.RN) + ' 0 0 0 ' + f(R.from[0]) + ',' + f(R.from[1]) + ' ' + R.seg
      + ' A ' + f(G.RC) + ' ' + f(G.RC) + ' 0 0 1 ' + f(G.BW) + ',' + f(G.BT + G.RC)
      + ' V ' + f(G.BB - G.RC) + ' A ' + f(G.RC) + ' ' + f(G.RC) + ' 0 0 1 ' + f(G.BW - G.RC) + ',' + f(G.BB)
      + ' H ' + f(G.RC) + ' A ' + f(G.RC) + ' ' + f(G.RC) + ' 0 0 1 0,' + f(G.BB - G.RC)
      + ' V ' + f(G.BT + G.RC) + ' A ' + f(G.RC) + ' ' + f(G.RC) + ' 0 0 1 ' + f(L.sx) + ',' + f(L.sy) + ' Z',
    cx: cx
  };
}
/* مكان كل تاب في البار الحقيقي (بالبكسل) */
function navSlots(el) {
  const r0 = el.getBoundingClientRect(), xs = [];
  el.querySelectorAll('.nv2').forEach(t => { const r = t.getBoundingClientRect(); xs.push(r.left - r0.left + r.width / 2); });
  return xs;
}
function navGeom(el) { return Object.assign({}, NAVG, { BW: Math.round(el.getBoundingClientRect().width) || NAVG.BW }); }
/* نفس حدود الموجة — الدايرة والفتحة لازم يتقفلوا بنفس الرقم */
function navClampX(cx, G) {
  if (cx === null || cx === undefined) return null;
  const dy = G.BT - G.CY, J = dy + G.FL, K = G.RN + G.FL;
  const XMIN = G.RC + Math.sqrt(K * K - J * J);
  return Math.min(Math.max(cx, XMIN), G.BW - XMIN);
}
/* حالة الشريط في لحظة واحدة: أوزان التابات + مكان الفتحة */
function navApply(el, G, w, cx) {
  const p = navWavePath(cx, G);
  const svg = el.querySelector('.nwave');
  if (svg) {
    svg.setAttribute('viewBox', '0 0 ' + G.BW + ' 116');
    const pa = svg.querySelector('path'); if (pa) pa.setAttribute('d', p.f);
    /* الفتحة بتتغطى بلون الخلفية عشان اللي ورا الشريط ما يبانش من جواها */
    const hc = svg.querySelector('.nhole');
    if (hc) { hc.setAttribute('cx', p.cx === null ? -99 : p.cx); hc.setAttribute('cy', G.CY); hc.setAttribute('r', G.RN); }
  }
  const th = el.querySelector('[data-navthumb]');
  const cxc = navClampX(cx, G);
  if (th && cxc !== null) th.style.left = (cxc - G.BTN / 2).toFixed(2) + 'px';
  el.querySelectorAll('.nv2').forEach((t, i) => {
    const k = w[i] || 0, ic = t.querySelector('.ic'), lb = t.querySelector('s');
    const c = navMix(NAV_C_OFF, NAV_C_ON, k);
    t.style.color = c;
    if (ic) {
      ic.style.opacity = String(1 - k);
      ic.style.transform = 'translateY(' + (-24 * k).toFixed(1) + 'px)';
      const sv = ic.querySelector('svg'); if (sv) sv.style.stroke = c;
    }
    if (lb) lb.style.opacity = String(1 - k);
  });
  if (th) th.querySelectorAll('.ti').forEach((ti, i) => {
    const k = w[i] || 0;
    ti.style.opacity = String(k);
    ti.style.transform = 'translateY(' + (24 * (1 - k)).toFixed(1) + 'px)';
  });
}
/* رسم ثابت: التاب المختار مرفوع، مفيش حركة */
function navPlace() {
  const el = document.querySelector('[data-nav]');
  if (!el) return;
  const G = navGeom(el), xs = navSlots(el), a = S.ui.navActive;
  const w = NAVORDER.map((_, i) => i === a ? 1 : 0);
  navApply(el, G, w, (a === null || a === undefined || xs[a] === undefined) ? null : xs[a]);
}
/* الحركة: الدايرة بتسافر من تاب لتاب، والتاب القديم بينزل والجديد بيطلع */
function navAnimate(from, to) {
  const el = document.querySelector('[data-nav]');
  if (!el) { return; }
  const G = navGeom(el), xs = navSlots(el);
  if (xs[from] === undefined || xs[to] === undefined) { navPlace(); return; }
  const t0 = (window.performance && performance.now) ? performance.now() : Date.now();
  const step = () => {
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    const p = Math.min(1, (now - t0) / NAV_DUR);
    const m = navEase(Math.min(1, Math.max(0, (p - 0.30) / 0.42)));
    const w = NAVORDER.map((_, i) => i === from ? (1 - m) : (i === to ? m : 0));
    navApply(el, G, w, xs[from] + (xs[to] - xs[from]) * navEase(p));
    if (p < 1) requestAnimationFrame(step); else navPlace();
  };
  requestAnimationFrame(step);
}
function nav(active) {
  const a = (active === null || active === undefined) ? null : (NAVFROMOLD[active] !== undefined ? NAVFROMOLD[active] : active);
  S.ui.navActive = a;
  const G = NAVG;
  const guess = (a === null) ? null : (34 + (G.BW - 68) * (a + 0.5) / NAVORDER.length);
  const w = navWavePath(guess, G);
  return `<div class="nav nav2" data-nav><svg class="nwave" viewBox="0 0 ${G.BW} 116" preserveAspectRatio="none"><path class="wf" d="${w.f}"/><circle class="nhole" r="${G.RN}" cx="${guess === null ? -99 : guess}" cy="${G.CY}"/></svg><div class="nvt">` +
    NAVORDER.map(([lb, key], i) => `<div class="nv2" data-go="${key}" data-i="${i}"><span class="ic">${NAVICON[i]}</span><s>${lb}</s></div>`).join('') +
    `</div><div class="nthumb" data-navthumb>` +
    NAVORDER.map(([lb, key], i) => `<span class="ti" data-ti="${i}">${NAVICON[i]}</span>`).join('') + '</div></div>';
}
function shd(title, sub, tag) {
  return `<div class="hd" style="height:auto;padding-bottom:6px">
    <div style="display:flex;align-items:center;gap:10px">
      <div class="bk" data-back="1">${chev}</div>
      <div><div style="font-size:17px;font-weight:900;letter-spacing:-.4px">${esc(title)}</div>
      <div style="font-size:10px;font-weight:600;color:#6C7A74;margin-top:1px">${esc(sub || '')}</div></div>
    </div>
    ${tag ? `<div class="tag">${esc(tag)}</div>` : ''}
  </div>`;
}
function emptyBox(msg) { return `<div class="c" style="margin-top:12px;padding:26px 16px;text-align:center"><div style="font-size:11.5px;font-weight:700;color:#6C7A74">${esc(msg)}</div></div>`; }
function errBox(msg) { return `<div class="err" style="margin-top:12px">${esc(msg)}</div>`; }

/* list screen: rows -> card */
function listCard(rows, map, iconKey, bg) {
  if (!rows.length) return emptyBox('مفيش بيانات');
  return `<div class="c" style="margin-top:12px;padding:14px"><div class="rows">` + rows.map(r => {
    const m = map(r);
    const rv = (typeof m.right === 'number') ? fmt(m.right) : (m.right || '');
    return `<div class="row"><div class="ic" style="background:${bg || '#E7F0EB'}">${sv(m.icon || iconKey)}</div>
      <div class="rt"><b>${esc(m.title)}</b>${m.sub ? `<span>${esc(m.sub)}</span>` : ''}</div>
      ${rv ? `<div class="rv val">${esc(rv)}</div>` : ''}</div>`;
  }).join('') + `</div></div>`;
}

/* ---------------- screens ---------------- */
function splash() {
  root().innerHTML = `<div class="sp">
    <img class="sp-img" src="img/splash.jpg" alt="">
    <div class="sp-load">
      <div class="sp-cap"><i></i></div>
      <div class="sp-txt">جاري تجهيز البيانات...</div>
    </div>
  </div>`;
}
/* شاشة التحميل بترجع كمان لو رجع للتطبيق بعد أكتر من ٥ دقايق في الخلفية */
const RESUME_SPLASH_MS = 5 * 60 * 1000;
async function resumeSplash() {
  const prev = S.screen;
  splash();
  const t0 = Date.now();
  const st = await verifySession();
  const wait = 700 - (Date.now() - t0);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  if (st === 'ok') {
    try { await loadProfile(); } catch (e) {}
    try { await loadMe(); } catch (e) { S.me = { role: 'staff', branches: [], perms: {} }; }
    go((prev && prev !== 'splash' && prev !== 'login') ? prev : 'home');
    try { paintAvatarSrcs(); } catch (e) {}
  } else if (st === 'offline') {
    offlineScreen();
  } else {
    clearAppCache();
    S.session = null; S.profile = null;
    try { localStorage.removeItem('idarat_session'); } catch (e) {}
    go('login');
  }
}

/* ================= شاشة الدخول (v0.48) =================
   تصميم مطابق للصورة المرجعية، وكل العناصر native: الحقول والزرار والعين و«نسيت الباسورد؟».
   مفيش صورة خلفية للصفحة — بس رسمة الصيدلي كأصل (img/pharm.png) فوق الكارت. */
const LGEYE_ON = '<svg viewBox="0 0 24 24"><path d="M2.6 12S6 6.4 12 6.4 21.4 12 21.4 12 18 17.6 12 17.6 2.6 12 2.6 12Z"/><circle cx="12" cy="12" r="3.1"/></svg>';
const LGEYE_OFF = '<svg viewBox="0 0 24 24"><path d="M4 4l16 16"/><path d="M9.6 5.2A9.7 9.7 0 0 1 12 5c6 0 9.4 5.6 9.4 5.6a17 17 0 0 1-3.3 3.9"/><path d="M6.4 7.3A17.2 17.2 0 0 0 2.6 12S6 17.6 12 17.6c1.5 0 2.8-.4 4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
function loginScreen() {
  root().innerHTML = `<div class="lg"><div class="lg-wrap">
    <img class="lg-logo" src="logo.png" alt="">
    <div class="lg-name">صيدلية د. وسام أمين</div>
    <div class="lg-sub">الورديان • الإسكندرية</div>
    <div class="lg-hi"><svg viewBox="0 0 24 24" style="width:12px;height:12px;vertical-align:-1px;fill:#C9A227;stroke:none"><path d="M12 2.4l1.9 5.5 5.5 1.9-5.5 1.9L12 17.2l-1.9-5.5L4.6 9.8l5.5-1.9z"/></svg> أهلاً بك مجدداً <svg viewBox="0 0 24 24" style="width:9px;height:9px;vertical-align:0;fill:#D9BE63;stroke:none"><path d="M12 2.4l1.9 5.5 5.5 1.9-5.5 1.9L12 17.2l-1.9-5.5L4.6 9.8l5.5-1.9z"/></svg></div>
    <div class="lg-title">تسجيل الدخول</div>
    <div class="lg-desc">دخول الأدمن بإيميل وباسورد. بعد الدخول يتمسك التوكن على الجهاز.</div>
    <img class="lg-ill" src="img/pharm.png" alt="">
    <div class="lg-card">
      <div class="lg-fld">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="8.4" r="3.5"/><path d="M4.8 20c0-3.6 3.2-5.8 7.2-5.8s7.2 2.2 7.2 5.8"/></svg>
        <input id="em" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="الإيميل أو اسم المستخدم">
      </div>
      <div class="lg-fld">
        <svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>
        <input id="pw" type="password" autocomplete="current-password" placeholder="الباسورد">
        <div class="lg-eye" id="eye">${LGEYE_ON}</div>
      </div>
      <div class="lg-forgot" id="forgot">نسيت الباسورد؟</div>
      <div id="lgok" class="lg-ok hidden"></div>
      <div id="err" class="err hidden"></div>
      <div class="lg-btn" id="go">دخول</div>
      <div class="lg-safe">
        <svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>
        <s>البيانات بتتقرأ بصلاحية حسابك بعد الدخول بس — مفيش أي بيانات مفتوحة من غير تسجيل دخول.</s>
      </div>
    </div>
  </div></div>`;
  const em = document.getElementById('em'), pw = document.getElementById('pw');
  const err = document.getElementById('err'), ok = document.getElementById('lgok'), btn = document.getElementById('go');
  const eye = document.getElementById('eye');
  let shown = false;
  eye.onclick = () => {
    shown = !shown;
    pw.type = shown ? 'text' : 'password';
    eye.innerHTML = shown ? LGEYE_OFF : LGEYE_ON;
  };
  const showErr = (m) => { ok.classList.add('hidden'); err.textContent = m; err.classList.remove('hidden'); };
  const showOk = (m) => { err.classList.add('hidden'); ok.textContent = m; ok.classList.remove('hidden'); };
  const lgErrAr = (e) => {
    const c = String((e && (e.code || e.message)) || '');
    if (/invalid_grant|invalid_credentials|invalid login/i.test(c)) return 'الإيميل أو الباسورد غلط';
    if (/email_not_confirmed/i.test(c)) return 'الإيميل لسه مش متأكد';
    if (/network|Failed to fetch|http_0/i.test(c)) return 'مفيش نت — اتأكد من الاتصال وحاول تاني';
    if (/over_email_send_rate_limit|rate/i.test(c)) return 'محاولات كتير في وقت قصير — استنى شوية وحاول تاني';
    return 'تعذر الدخول: ' + c;
  };
  const submit = async () => {
    err.classList.add('hidden'); ok.classList.add('hidden');
    const e1 = em.value.trim(), p1 = pw.value;
    if (!e1) return showErr('اكتب الإيميل الأول');
    if (!p1) return showErr('اكتب الباسورد');
    btn.classList.add('busy'); btn.textContent = 'بيدخل…';
    try { await login(e1, p1); go('home'); }
    catch (e) { showErr(lgErrAr(e)); btn.classList.remove('busy'); btn.textContent = 'دخول'; }
  };
  btn.onclick = submit;
  [em, pw].forEach(i => { i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }; });
  document.getElementById('forgot').onclick = () => openForgotSheet(em.value.trim());
}

/* «نسيت الباسورد؟» — مسار حقيقي: Supabase بيرسل لينك إعادة تعيين على الإيميل */
function openForgotSheet(prefill) {
  if (document.getElementById('fgtWrap')) return;
  const w = document.createElement('div');
  w.id = 'fgtWrap';
  w.innerHTML = `<div class="scrim" data-fgt-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto"><div class="grab"></div>
      <div class="st"><div><b>استعادة الباسورد</b><s>لينك إعادة التعيين على الإيميل</s></div><div class="x" data-fgt-x="1">${xI}</div></div>
      <div class="fld" style="margin-top:14px;height:52px;border-radius:14px;background:#FDFBF6;border:1px solid rgba(15,61,51,.13);display:flex;align-items:center;padding:0 13px">
        <input id="fgtEm" type="email" inputmode="email" autocomplete="email" value="${esc(prefill || '')}" placeholder="الإيميل" style="text-align:right">
      </div>
      <div class="terr" id="fgtErr"></div>
      <div class="okbtn" id="fgtGo">${checkI}ابعت لينك إعادة التعيين</div>
      <div class="btn cream" data-fgt-x="1">إلغاء</div>
      <div class="note">هيوصلك إيميل فيه لينك تفتحه وتكتب باسورد جديد. لو مفيش إيميل، بص في الـSpam أو اتأكد من الإيميل.</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('fgtWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-fgt-x]').forEach(el => { el.onclick = close; });
  const goB = document.getElementById('fgtGo');
  goB.onclick = async () => {
    sheetErr('fgtErr', '');
    const v = String((document.getElementById('fgtEm') || {}).value || '').trim();
    if (!v) return sheetErr('fgtErr', 'اكتب الإيميل');
    goB.classList.add('busy'); goB.textContent = 'بيبعت…';
    try {
      const r = await fetch(CFG.url + '/auth/v1/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': CFG.key },
        body: JSON.stringify({ email: v })
      });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        const m = (j && (j.msg || j.error_description || j.error)) || ('خطأ ' + r.status);
        throw new Error(m);
      }
      close();
      const okB = document.getElementById('lgok');
      if (okB) { okB.textContent = 'بعتنالك لينك إعادة التعيين على ' + v + ' — افتحه واكتب باسورد جديد.'; okB.classList.remove('hidden'); }
    } catch (e) {
      goB.classList.remove('busy'); goB.innerHTML = checkI + 'ابعت لينك إعادة التعيين';
      const m = String(e.message || '');
      sheetErr('fgtErr', /rate/i.test(m) ? 'محاولات كتير — استنى شوية' : ('تعذر الإرسال: ' + m));
    }
  };
}

/* ---------- نداء RPC عام ---------- */
async function rpcCall(name, params) {
  if (!S.session) throw new Error('مفيش جلسة');
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(params || {})
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.message || j.error || j.hint)) || ('خطأ ' + r.status));
  return Array.isArray(j) ? (j[0] || null) : j;
}

/* ---------- home ---------- */
/* ---------- helpers (real schema) ---------- */
const TZ = 'Africa/Cairo';
const todayStr = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const dayStr = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const dt = (v) => {
  if (!v) return '';
  const d = new Date(v); if (isNaN(d.getTime())) return String(v);
  const t = d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const day = dayStr(d);
  return day === todayStr() ? t : day.slice(8) + '/' + day.slice(5, 7) + ' · ' + t;
};
const dtW = (v) => {
  if (!v) return '';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return dt(v);
  const day = m[1] + '-' + m[2] + '-' + m[3], t = m[4] + ':' + m[5];
  return day === todayStr() ? t : day.slice(8) + '/' + day.slice(5, 7) + ' · ' + t;
};
/* تواريخ السيرفر بتيجي UTC (+00:00) — دي بتحوّلها لتوقيت القاهرة */
const dtCairo = (v) => {
  if (!v) return '';
  const s = String(v).replace(/(\.\d{3})\d+/, '$1');
  const d = new Date(s);
  if (isNaN(d.getTime())) return dtW(v);
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
    const g = (k) => (p.find(x => x.type === k) || {}).value || '';
    const day = g('year') + '-' + g('month') + '-' + g('day'), t = g('hour') + ':' + g('minute');
    return day === todayStr() ? t : day.slice(8) + '/' + day.slice(5, 7) + ' · ' + t;
  } catch (e) { return dtW(v); }
};
const hhmm = (v) => {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
  if (!m) return '';
  let h = Number(m[4]); const mi = m[5]; const ap = h < 12 ? 'ص' : 'م';
  h = h % 12; if (h === 0) h = 12;
  return h + ':' + mi + ' ' + ap;
};
const hhmmNow = (ts) => {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts || Date.now()));
    let h = 0, mi = '00';
    parts.forEach(x => { if (x.type === 'hour') h = Number(x.value) % 24; if (x.type === 'minute') mi = x.value; });
    const ap = h < 12 ? 'ص' : 'م'; let hh = h % 12; if (hh === 0) hh = 12;
    return hh + ':' + mi + ' ' + ap;
  } catch (e) { return ''; }
};
const yestStr = () => new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
const afterBase = (bal) => !!(bal && bal.lastAt && bal.baselineAt && Date.parse(bal.lastAt) >= Date.parse(bal.baselineAt));
const dayGap = (d) => {
  if (!d) return '';
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const n = Math.round((new Date(String(d).slice(0, 10)) - t) / 864e5);
  const a = Math.abs(n);
  const unit = a === 1 ? 'يوم' : (a === 2 ? 'يومين' : (a <= 10 ? a + ' أيام' : a + ' يوم'));
  if (n === 0) return 'النهاردة';
  return n > 0 ? 'بعد ' + unit : 'متأخر ' + unit;
};
async function samePeriodYest(openedAt) {
  const ck = String(openedAt || '');
  if (S.cache.ySame && S.cache.ySame.key === ck && Date.now() - S.cache.ySame.at < 180000) return S.cache.ySame.val;
  const m = String(openedAt || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const start = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + m[6] + 'Z');
  const elapsed = Date.now() - start.getTime();
  if (!(elapsed > 0)) return null;
  const y0 = new Date(start.getTime() - 864e5), y1 = new Date(y0.getTime() + elapsed);
  const iso = (d) => d.toISOString().replace('Z', '');
  try {
    const rows = await many('sales', { limit: 1000, branch_id: 'eq.' + CFG.branch, sold_at: 'gte.' + iso(y0), select: 'total,sold_at' });
    const inWin = rows.filter(x => String(x.sold_at) <= iso(y1) + 'Z');
    if (!inWin.length) return null;
    const val = inWin.reduce((a, x) => a + (Number(x.total) || 0), 0);
    S.cache.ySame = { at: Date.now(), key: ck, val: val };
    return val;
  } catch (e) { return null; }
}
async function rpcFreshness() {
  const c = S.cache.fresh;
  if (c && Date.now() - c.at < 30000) return c.val;
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_data_freshness', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_branch: CFG.branch })
  });
  if (!r.ok) throw new Error('تعذر قراءة حالة التحديث');
  const j = await r.json();
  const o = Array.isArray(j) ? j[0] : j;
  S.cache.fresh = { at: Date.now(), val: o };
  return o;
}
/* «قبل 3 دقايق» / «متأخرة 3 ساعات» */
const durAr = (m) => {
  const n = Math.max(0, Math.round(Number(m) || 0));
  if (n < 60) return n === 0 ? 'دلوقتي' : (n === 1 ? 'دقيقة' : (n === 2 ? 'دقيقتين' : (n <= 10 ? n + ' دقايق' : n + ' دقيقة')));
  const h = Math.floor(n / 60), mm = n % 60;
  const hs = h === 1 ? 'ساعة' : (h === 2 ? 'ساعتين' : (h <= 10 ? h + ' ساعات' : h + ' ساعة'));
  return mm ? hs + ' و' + mm + ' دقيقة' : hs;
};
/* مؤشر الحداثة: الأساس نبضة المزامنة مش آخر فاتورة */
function freshBits(fr){
  if(!fr) return {stale:false, bar:'', line:''};
  const stale = fr.stale === true;
  const hasSync = fr.sync_lag_minutes !== null && fr.sync_lag_minutes !== undefined && fr.sync_lag_minutes !== '';
  const syncLag = hasSync ? Number(fr.sync_lag_minutes) : null;
  const saleAt = fr.last_sale_at ? hhmm(fr.last_sale_at) : '';
  if(stale){
    const lag = syncLag !== null ? syncLag : Number(fr.minutes_lag);
    return {stale:true,
      bar:`<div class="stalebar"><div class="sbt">البيانات متأخرة ${esc(durAr(lag))}${saleAt?' · آخر فاتورة '+esc(saleAt):''}</div><div class="sbs">المزامنة بتحتاج تشتغل على كمبيوتر الصيدلية</div></div>`,
      line:''};
  }
  let t = syncLag !== null ? (syncLag === 0 ? 'آخر مزامنة: دلوقتي' : 'آخر مزامنة: قبل ' + durAr(syncLag)) : 'آخر فاتورة: قبل ' + durAr(fr.minutes_lag);
  if(syncLag !== null && saleAt) t += ' · آخر فاتورة ' + saleAt;
  return {stale:false, bar:'', line:t};
}
async function rpcBalance() {
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  try {
    const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_cash_balance', {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_branch: CFG.branch })
    });
    if (!r.ok) return null;
    const j = await r.json();
    const row = Array.isArray(j) ? j[0] : j;
    if (!row || row.error) return null;
    return {
      balance: num(pick(row, ['balance'])),
      opening: num(pick(row, ['opening'])),
      net: num(pick(row, ['net'])),
      baselineAt: pick(row, ['baseline_at']),
      lastKind: pick(row, ['last_kind']),
      lastAmount: num(pick(row, ['last_amount'])),
      lastReason: pick(row, ['last_reason']),
      lastAt: pick(row, ['last_at'])
    };
  } catch (e) { return null; }
}
async function lastMove() {
  try {
    const open = await one('shifts', Object.assign({ select: 'opened_at', status: 'eq.open' }, B()));
    const from = (open && open.opened_at) || new Date(Date.now() - 6 * 3600e3).toISOString();
    const rows = await many('cash_movements', { limit: 1, order: 'created_at.desc', created_at: 'gte.' + from, select: 'kind,amount,reason,account_name,created_at' });
    return rows && rows[0] ? rows[0] : null;
  } catch (e) { return null; }
}
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLbl = (v) => { if (!v) return '—'; const m = String(v).match(/(\d{4})-(\d{2})/); return m ? MONTHS[Number(m[2]) - 1] + ' ' + m[1] : String(v); };
const REFLBL = { 'op:1': 'فاتورة بيع', 'op:11': 'تحصيل نقدي', 'op:12': 'خصم فاتورة', 'op:14': 'خصم فاتورة', 'op:7': 'فرق تقفيل وردية', 'op:150': 'حركة خزنة', 'op:13': 'تسوية', 'op:15': 'تسوية' };
const PAY = { cash: 'كاش', card: 'فيزا', credit: 'آجل', wallet: 'محفظة', vodafone_cash: 'فودافون كاش', instapay: 'إنستاباي', mixed: 'مختلط' };
const last7 = (byDay) => {
  const out = [];
  for (let i = 6; i >= 0; i--) out.push(new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: TZ }));
  return out;
};
const payLbl = (v) => (v ? (PAY[v] || String(v)) : '');
const money = (n) => (n === null || n === undefined || isNaN(n)) ? '<span class="nod">—</span>' : money2(n);
const cleanName = function () {
  for (let i = 0; i < arguments.length; i++) {
    const t = String(arguments[i] == null ? '' : arguments[i]).trim();
    if (t.length > 1 && /[A-Za-z\u0600-\u06FF0-9]/.test(t)) return t;
  }
  return null;
};
const initials = (s) => { const t = String(s || '—').replace(/^د\.\s*/, '').trim(); return t.charAt(0) || '—'; };
const B = () => ({ branch_id: 'eq.' + CFG.branch });

/* ================= فلتر الأصناف (مكان واحد) =================
   جدول items فيه صف واحد مش صنف: «مبيعات غير مكوده» بكود 1 — بكت المبيعات اللي من غير كود.
   القاعدة على الكود بس (فاضي/null/0/1) لأن أسماء مثل «هدايا» أو «خصم» أصناف حقيقية بتتباع.
   كل قايمة أصناف في التطبيق بتمر من isItemRow — مفيش فلتر تاني في أي شاشة. */
const ITEM_BUCKET_CODES = ['', '0', '1'];
const isItemRow = (x) => {
  if (!x) return false;
  const rawCode = (x.item_code !== undefined && x.item_code !== null) ? x.item_code : ((x.code !== undefined && x.code !== null) ? x.code : '');
  const code = String(rawCode).trim();
  const nm = String(x.name_ar || x.name || x.name_en || '').trim();
  if (ITEM_BUCKET_CODES.indexOf(code) >= 0) return false;
  if (!code && !nm) return false;
  return true;
};
const itemRows = async (path, params) => (((await many(path, params)) || []).filter(isItemRow));

async function countOf(path, params) {
  if (!S.session) return null;
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const q = new URLSearchParams(Object.assign({ select: 'id' }, params || {}));
  try {
    const r = await fetch(CFG.url + '/rest/v1/' + path + '?' + q.toString(), {
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, Prefer: 'count=exact', Range: '0-0', 'Range-Unit': 'items' }
    });
    const cr = r.headers.get('content-range') || '';
    const n = cr.split('/')[1];
    return (n && n !== '*') ? Number(n) : null;
  } catch (e) { return null; }
}
async function rpcKpis() {
  if (S.cache.kpis && Date.now() - S.cache.kpis.at < 30000) return S.cache.kpis;
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_branch_kpis', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_branch: CFG.branch })
  });
  if (!r.ok) throw new Error('خطأ ' + r.status);
  const j = await r.json();
  if (j && j.error) { S.cache.kpis = { at: Date.now(), forbidden: true }; return S.cache.kpis; }
  S.cache.kpis = Object.assign({ at: Date.now() }, j || {});
  return S.cache.kpis;
}
async function rpcCash() {
  /* always live: the treasury balance must move with every new movement */
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  try {
    const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_cash_accounts', {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_branch: CFG.branch })
    });
    if (!r.ok) return null;
    const j = await r.json();
    const row = Array.isArray(j) ? j[0] : j;
    if (!row || row.error) return null;
    const out = {
      at: Date.now(),
      vaultMain: num(pick(row, ['drawer_total'])),
      shiftNow: num(pick(row, ['shift_expected'])),
      shiftOpenedAt: pick(row, ['shift_opened_at']),
      shiftOpening: num(pick(row, ['shift_opening'])),
      shiftSales: num(pick(row, ['shift_sales'])),
      shiftInvoices: num(pick(row, ['shift_invoices']))
    };
    S.cache.cash = out;
    return out;
  } catch (e) { return null; }
}
const monthStartStr = () => todayStr().slice(0, 8) + '01';
async function apiRange(path, query, from, to) {
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/' + path + '?' + query, {
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, Range: from + '-' + to }
  });
  if (!r.ok) throw new Error('خطأ ' + r.status);
  return r.json();
}
async function countRows(path, query) {
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/' + path + '?' + query, {
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, Prefer: 'count=exact', Range: '0-0' }
  });
  const cr = r.headers.get('content-range') || '';
  const n = cr.split('/')[1];
  return (n && n !== '*') ? Number(n) : null;
}
const cairoDay = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
/* one aggregated bundle for the current month — cached 10 min */
async function rpcMonthly(year, month, view, saleType) {
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_monthly_sales', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_branch: CFG.branch, p_year: Number(year), p_month: Number(month), p_view: view, p_sale_type: saleType })
  });
  if (!r.ok) throw new Error('تعذر قراءة نتيجة الشهر');
  const j = await r.json();
  const o = Array.isArray(j) ? j[0] : j;
  if (o && o.error) throw new Error(o.error);
  return o;
}
/* مبيعات كل يوم شيفت — المصدر الوحيد لأي رقم يومي في التطبيق */
async function shiftDayMap() {
  const c = S.cache.sdm;
  if (c && Date.now() - c.at < 60000) return c.map;
  const now = new Date();
  const jobs = [0, 1].map(k => {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    return rpcMonthly(d.getFullYear(), d.getMonth() + 1, 'amount', 'all').catch(() => null);
  });
  const res = await Promise.all(jobs);
  const map = {}, counts = {};
  let got = false;
  res.forEach(r => { if (r && Array.isArray(r.by_day)) { got = true; r.by_day.forEach(x => { const k = String(x.day).slice(0, 10); map[k] = Number(x.amount) || 0; counts[k] = Number(x.count) || 0; }); } });
  if (!got) throw new Error('تعذر قراءة أيام الشيفت');
  S.cache.sdm = { at: Date.now(), map: map, counts: counts };
  return map;
}
async function monthBundle() {
  const key = monthStartStr();
  const c = S.cache.month;
  if (c && c.key === key && Date.now() - c.at < 30000) return c;
  /* مفيش سحب لفواتير الشهر هنا: الإجمالي والعدد من rpc_monthly_sales (by_day: يوم · count · amount) */
  let byDay = {}, counts = {};
  try { byDay = await shiftDayMap(); counts = (S.cache.sdm && S.cache.sdm.counts) || {}; } catch (e) { byDay = {}; counts = {}; }
  const mk = key.slice(0, 7);
  const monthSum = Object.keys(byDay).filter(d => d.slice(0, 7) === mk).reduce((a, d) => a + (Number(byDay[d]) || 0), 0);
  const invoices = Object.keys(counts).filter(d => d.slice(0, 7) === mk).reduce((a, d) => a + (Number(counts[d]) || 0), 0);
  let rpcTotal = null;
  try {
    const mo = await rpcMonthly(new Date().getFullYear(), new Date().getMonth() + 1, 'amount', 'all');
    if (mo && num(mo.total) !== null) rpcTotal = num(mo.total);
  } catch (e) {}
  const sum = rpcTotal !== null ? rpcTotal : monthSum;
  const out = { key: key, at: Date.now(), total: sum, invoices: invoices, byDay: byDay, byEmp: null };
  S.cache.month = out;
  return out;
}
/* byEmp لوحده — سحب تقيل بيتطلب بس لما تتفتح شاشة الترتيب */
async function monthByEmp() {
  const key = monthStartStr();
  const c = S.cache.monthEmp;
  if (c && c.key === key && Date.now() - c.at < 300000) return c.map;
  const q = 'select=total,employee_id,sold_at&branch_id=eq.' + CFG.branch + '&sold_at=gte.' + key;
  const total = await countRows('sales', q);
  if (total === null) throw new Error('تعذر عدّ فواتير الشهر');
  if (total > 20000) throw new Error('الشهر أكبر من الحد المسموح');
  const pages = Math.max(1, Math.ceil(total / 1000));
  const jobs = [];
  for (let i = 0; i < pages; i++) jobs.push(apiRange('sales', q, i * 1000, i * 1000 + 999));
  const rows = (await Promise.all(jobs)).reduce((a, b) => a.concat(b), []);
  const byEmp = {};
  rows.forEach(r => { const e = r.employee_id || '-'; byEmp[e] = (byEmp[e] || 0) + (Number(r.total) || 0); });
  S.cache.monthEmp = { at: Date.now(), key: key, map: byEmp };
  return byEmp;
}
async function weekSeries(cash) {
  const c = S.cache.week;
  if (c && Date.now() - c.at < 600000) return c.byDay;
  const days = last7();
  let map = {};
  try { map = await shiftDayMap(); } catch (e) { map = {}; }
  const byDay = {};
  days.forEach(d => { byDay[d] = map[d] !== undefined ? map[d] : 0; });
  S.cache.week = { at: Date.now(), byDay: byDay };
  return byDay;
}
async function dayTotals(day) {
  const from = new Date(new Date(day + 'T12:00:00Z').getTime() - 2 * 864e5).toISOString().slice(0, 10);
  const rows = await many('sales', { limit: 1000, order: 'sold_at.desc', branch_id: 'eq.' + CFG.branch, sold_at: 'gte.' + from });
  const t = rows.filter(r => cairoDay(r.sold_at) === day);
  return { sum: t.reduce((a, r) => a + (Number(r.total) || 0), 0), count: t.length };
}
function sparkSvg(byDay, days) {
  const v = days.map(d => byDay[d] || 0);
  if (v.length < 2) return '';
  const mx = Math.max.apply(null, v.concat([1]));
  const pts = v.map((x, i) => (i * (320 / (v.length - 1))).toFixed(1) + ' ' + (28 - (x / mx) * 24).toFixed(1));
  return `<svg viewBox="0 0 320 30" preserveAspectRatio="none"><path d="M${pts.join(' L')}" fill="none" stroke="rgba(247,241,230,.55)" stroke-width="2" stroke-linejoin="round"/><path d="M${pts.join(' L')} L320 30 L0 30 Z" fill="rgba(247,241,230,.10)"/></svg>`;
}
async function staffMap() {
  if (S.cache.staff) return S.cache.staff;
  try { const rows = await many('employees', { select: 'id,name_ar', limit: 200 }); const m = {}; rows.forEach(r => { if (r && r.id) m[r.id] = r.name_ar; }); S.cache.staff = m; }
  catch (e) { S.cache.staff = {}; }
  return S.cache.staff;
}

/* ---------- H8 chrome ---------- */
function shd(title, sub, tag) {
  return `<div class="shd"><div class="bk" data-back="1">${chev}</div><div class="shd-t"><h2>${esc(title)}</h2><span>${esc(sub || '')}</span></div>${tag ? `<div class="tag">${esc(tag)}</div>` : ''}</div>`;
}
function chips(key, opts, cur) {
  return `<div class="chips">` + opts.map(o => `<div class="chip${o[0] === cur ? ' on' : ''}" data-chip="${key}" data-val="${o[0]}">${esc(o[1])}</div>`).join('') + `</div>`;
}
function row(icon, bg, title, sub, right) {
  return `<div class="row"><div class="ic" style="background:${bg}">${sv(icon)}</div><div class="rt"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>${right || ''}</div>`;
}
function card(inner, style) { return `<div class="c" style="margin-top:12px${style ? ';' + style : ''}">${inner}</div>`; }
function moneyCard(lbl, val, unit, lbl2, val2, unit2) {
  return `<div class="money"><div><i>${esc(lbl)}</i><b>${val}${unit ? ` <s>${esc(unit)}</s>` : ''}</b></div><div style="text-align:left"><i>${esc(lbl2)}</i><b>${val2}${unit2 ? ` <s>${esc(unit2)}</s>` : ''}</b></div></div>`;
}
function stats(arr) {
  return `<div class="stats">` + arr.map(s => `<div class="stat"><i>${esc(s[0])}</i><b>${s[1]}</b>${s[2] ? `<s>${esc(s[2])}</s>` : ''}</div>`).join('') + `</div>`;
}
function srch(ph, val) { return `<div class="sr"><span>${esc(ph)}</span></div>`; }
function srchInput(ph, key, val) {
  return `<div class="sr" style="display:flex;align-items:center;gap:8px"><input data-search="${key}" value="${esc(val || '')}" placeholder="${esc(ph)}" style="border:0;outline:0;background:transparent;font-family:inherit;font-size:12px;font-weight:700;color:#0F3D33;width:100%;text-align:right"></div>`;
}

/* ---------- home ---------- */
const h8spark = (byDay) => {
  if (!byDay) return '';
  const days = last7();
  const v = days.map(d => byDay[d] || 0);
  if (v.length < 2) return '';
  const mx = Math.max.apply(null, v.concat([1]));
  const pts = v.map((x, i) => [(i * 320 / (v.length - 1)).toFixed(1), (40 - (x / mx) * 33).toFixed(1)]);
  const line = 'M' + pts.map(q => q.join(' ')).join(' L');
  const last = [Math.min(313, Number(pts[pts.length - 1][0])).toFixed(1), pts[pts.length - 1][1]];
  return `<svg viewBox="0 0 320 44" preserveAspectRatio="none"><defs><linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#B8E3CE" stop-opacity=".34"/><stop offset="100%" stop-color="#B8E3CE" stop-opacity="0"/></linearGradient></defs><path d="${line} L320 44 L0 44 Z" fill="url(#ag)"/><path d="${line}" fill="none" stroke="#9FD3BE" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="3" fill="#0F3D33" stroke="#C6E8D6" stroke-width="1.8"/></svg>`;
};
const chevL = '<svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>';
const chevD = '<svg viewBox="0 0 24 24"><path d="M6 9.5l6 6 6-6"/></svg>';
const bellI = '<svg viewBox="0 0 24 24"><path d="M12 3.4c-3.2 0-5.5 2.4-5.5 5.5 0 4.3-1.7 5.5-1.7 5.5h14.4s-1.7-1.2-1.7-5.5c0-3.1-2.3-5.5-5.5-5.5Z"/><path d="M10.5 17.4a1.7 1.7 0 0 0 3 0"/></svg>';
const vaultI = '<svg viewBox="0 0 24 24"><rect x="3.2" y="5.6" width="17.6" height="13.6" rx="3"/><circle cx="11.4" cy="12.4" r="3"/><path d="M17.6 10.4v4"/></svg>';
const clockI = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2"/><path d="M12 7.6V12l3 1.8"/></svg>';

async function homeScreen() {
  const ch = CACHE.get('home');
  if (ch && ch.v) { paintHome(ch.v, true); }
  else { root().innerHTML = `<div class="sc"><div class="loading">بيحمّل…</div></div>${nav(0)}`; bindUI(); }
  const r = await Promise.all([
    rpcKpis().catch(() => null),
    rpcCash().catch(() => null),
    many('v_top_customers', { order: 'month.desc,rank.asc', limit: 3 }).catch(() => []),
    Promise.resolve(null),
    rpcBalance().catch(() => null),
    rpcMonthly(new Date().getFullYear(), new Date().getMonth() + 1, 'amount', 'all').catch(() => null),
    rpcFreshness().catch(() => null)
  ]);
  if (S.screen !== 'home') return;
  CACHE.set('home', r);
  paintHome(r, false);
}
async function paintHome(r, quiet) {
  const tok = ++S.homeTok;
  const kpis = r[0], cash = r[1], top = Array.isArray(r[2]) ? r[2] : [], tgt = r[3], bal = r[4], mo = r[5], fr = r[6];
  const FB = freshBits(fr);
  const stale = FB.stale;
  const staleBar = FB.bar;
  const freshLine = FB.line ? `<div class="fline">${esc(FB.line)}</div>` : '';
  const byDay = await weekSeries(cash).catch(() => null);
  if (S.screen !== 'home' || tok !== S.homeTok) return;

  const mSales = (mo && num(mo.total) !== null) ? num(mo.total) : num(kpis && kpis.month_sales);
  const sh = cash || {};
  const open = !!sh.shiftOpenedAt;
  const shiftSales = (sh.shiftSales === undefined) ? null : sh.shiftSales;
  const yv = await samePeriodYest(sh.shiftOpenedAt).catch(() => null);
  if (S.screen !== 'home' || tok !== S.homeTok) return;
  const cmp = (yv && yv > 0 && shiftSales !== null) ? Math.round((shiftSales - yv) / yv * 100) : null;
  /* التارجت: قراءة واحدة من rpc_branch_kpis (month_target / target_pct) */
  const tAmount = num(kpis && kpis.month_target);
  const hasTgt = tAmount !== null && tAmount > 0;
  const sPct = num(kpis && kpis.target_pct);
  const pct = !hasTgt ? null : (sPct !== null ? Math.max(0, Math.min(100, Math.round(sPct))) : (mSales !== null ? Math.min(100, Math.round(mSales / tAmount * 100)) : null));
  S.tgtAmount = hasTgt ? tAmount : null;
  S.tgtActual = mSales;
  const who = (S.profile && S.profile.full_name) ? String(S.profile.full_name).replace(/^د\.\s*/, '') : 'د. وسام أمين';
  const lastOk = !!(bal && bal.lastAt && (!bal.baselineAt || afterBase(bal)));
  const moveTxt = lastOk ? (((bal.lastReason && String(bal.lastReason).trim()) || (bal.lastKind === 'in' ? 'تحصيل' : 'منصرف')) + ' ' + money2(Math.abs(bal.lastAmount || 0)) + ' · ' + hhmm(bal.lastAt)) : (bal && bal.baselineAt ? 'مفيش حركة بعد التقفيل' : 'مفيش حركة مسجلة');
  const balTxt = (bal && num(bal.balance) !== null) ? num(bal.balance) : null;
  const vaultCap = (bal && bal.baselineAt) ? ('آخر مطابقة: ' + hhmm(bal.baselineAt) + ' · ' + String(bal.baselineAt).slice(8, 10) + '/' + String(bal.baselineAt).slice(5, 7)) : ('كاش الوردية المفتوحة' + (sh && sh.shiftOpenedAt ? ' من ' + hhmm(sh.shiftOpenedAt) : ''));
  const baseTxt = (bal && bal.baselineAt) ? hhmm(bal.baselineAt) + ' · ' + String(bal.baselineAt).slice(8, 10) + '/' + String(bal.baselineAt).slice(5, 7) : '—';

  root().innerHTML = `<div class="sc">${quiet ? '<div class="upd">بيحدّث…</div>' : ''}
    <div class="hd">
      <div class="br"><div class="on">الورديان</div><div class="cw">${chevD}</div></div>
      <div class="hl">
        <div class="ib" data-go="notifications">${bellI}<span class="dot"></span></div>
        <div class="av" data-go="profile"><img data-av src="${esc(avatarUrl())}" onerror="this.onerror=null;this.src=phSvg('؟')" alt=""></div>
      </div>
    </div>

    ${staleBar}
    <div class="hero">
      <div class="sheen"></div><div class="sheen2"></div><div class="edge"></div>
      <div class="hin">
        <div class="hrow">
          <div class="hlbl">مبيعات النهاردة</div>
          <div class="hmore" data-go="orders">التفاصيل${chevL}</div>
        </div>
        ${open ? `<div class="hval"><b>${money2(shiftSales)}</b><s>ج.م</s>${cmp === null ? '' : `<span class="up${cmp < 0 ? ' dn' : ''}">${cmp < 0 ? '▼' : '▲'} ${Math.abs(cmp)}% عن أمس</span>`}</div>` : `<div class="hval" style="align-items:center"><b style="font-size:19px">مفيش وردية مفتوحة</b></div>`}
        <div class="spark">${h8spark(byDay)}</div>
        <div class="net">
          <div class="k"><i>صافي الربح</i><b>${money(null)}</b><s>ج.م</s></div>
          <div class="mg" style="background:none;border:0;height:auto;padding:0;margin-right:auto;font-size:8.5px;font-weight:600;color:rgba(247,241,230,.5)">التكلفة غير مسجلة</div>
        </div>
      </div>
    </div>

    <div class="sec">
      <div class="ch"><b>الخزنة</b><s data-go="accounts">الحسابات ${chevL}</s></div>
      <div class="c vault">
        <div class="vic" data-go="accounts">${vaultI}</div>
        <div class="vtx">
          <i>الكاش المتاح في الخزنة</i>
          <b>${money2(balTxt)}<s>ج.م</s></b>
          ${stale ? '<div class="stalechip">⏱ مش لحظي</div>' : ''}
          <div class="vlast">${clockI}<s>آخر حركة: ${esc(moveTxt)}</s></div>
          <div style="font-size:8px;font-weight:600;color:#B3BDB8;margin-top:3px">${esc(vaultCap)}</div>
          ${freshLine}
        </div>
      </div>
    </div>

    <div class="sec">
      <div class="c shift">
        <div class="sh"><b>الشفت المفتوح</b>${open ? '<span class="tag"><em></em>مفتوح</span>' : ''}<span class="t">${open ? 'من ' + hhmm(sh.shiftOpenedAt) + ' · ' + esc(who) : 'مفيش وردية مفتوحة'}</span></div>
        ${open ? `<div class="cols">
          <div><i>كاش افتتاحي</i><b>${num(sh.shiftOpening) ? money(sh.shiftOpening) : '—'}</b></div>
          <div><i>مبيعات الشفت</i><b>${money2(shiftSales)}</b></div>
          <div><i>متوقع من الوردية</i><b class="g">${money2(sh.shiftNow)}</b></div>
        </div>` : ''}
      </div>
    </div>

    <div class="sec">
      <div class="c goal" id="goalCard">${goalHtml(tAmount, mSales)}</div>
    </div>

    <div class="sec">
      <div class="c cl">
        <div class="cl-h"><b>أكبر العملاء</b><a data-go="customers">عرض الكل${chevL}</a></div>
        ${top.length ? top.map(x => `<div class="cr"><div class="ci">${esc(initials(cleanName(x.name_ar)) || '—')}</div><div class="cn">${esc(cleanName(x.name_ar) || '—')}</div><div class="cv val">${money(num(x.total_sales))}</div></div>`).join('') : '<div class="cr"><div class="cn">مفيش بيانات</div></div>'}
      </div>
    </div>
  </div>${nav(0)}`;
  bindUI();
}
/* ---------- التارجت: عرض + تعديل ---------- */
const penI = '<svg viewBox="0 0 24 24"><path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0 0-3L17.8 5a2.1 2.1 0 0 0-3 0L4 15.8V20Z"/></svg>';
const xI = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
function goalHtml(amount, actual) {
  const hasT = amount !== null && amount !== undefined && amount > 0;
  const mon = monthLbl(todayStr()).split(' ')[0];
  if (!hasT) {
    return `<div class="gtx">
      <i>مبيعات ${esc(mon)} ضد التارجت</i>
      <b style="font-size:15px">مفيش تارجت متسجل</b>
      <div class="tgtbtn" data-tgt-open="1">حدّد التارجت</div>
    </div>`;
  }
  const p = Math.max(0, Math.min(100, Math.round(((actual || 0) / amount) * 100)));
  return `<div class="ring"><svg viewBox="0 0 62 62"><circle class="tr" cx="31" cy="31" r="26"/><circle class="pr" cx="31" cy="31" r="26" stroke-dasharray="${(163.4 * p / 100).toFixed(1)} 163.4"/></svg><b>${p}%</b></div>
    <div class="gtx">
      <i>مبيعات ${esc(mon)} ضد التارجت</i>
      <b>${money(actual)}<em class="tgtpen" data-tgt-open="1">${penI}</em><s>من ${money2(amount)}</s></b>
      <div class="gbar"><i style="width:${p}%"></i></div>
      <div class="gfoot"><s>المتبقي ${money2(Math.max(0, amount - (actual || 0)))}</s><s>${daysLeftLbl()}</s></div>
    </div>`;
}
async function setTarget(amount) {
  if (!S.session || !S.session.access_token) return { ok: false, msg: 'الجلسة انتهت. سجّل دخول تاني' };
  if (S.session.exp && Date.now() > S.session.exp - 60000) { try { await refresh(); } catch (e) {} }
  const d = new Date();
  let r, j = null;
  try {
    r = await fetch(CFG.url + '/rest/v1/rpc/rpc_set_target', {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_branch: CFG.branch, p_year: d.getFullYear(), p_month: d.getMonth() + 1, p_amount: amount })
    });
    try { j = await r.json(); } catch (e) { j = null; }
  } catch (e) { return { ok: false, msg: 'مفيش اتصال. جرّب تاني' }; }
  if (j && j.error === 'forbidden_write') return { ok: false, msg: 'التارجت للمدير بس' };
  if (j && j.error === 'invalid_amount') return { ok: false, msg: 'المبلغ غير صحيح' };
  if (!r.ok || !j || j.error) return { ok: false, msg: 'مقدرناش نحفظ التارجت. جرّب تاني' };
  S.cache.kpis = null;
  return { ok: true, amount: num(j.target_amount) };
}
function closeTargetSheet() { const w = document.getElementById('tgtWrap'); if (w) w.remove(); }
function openTargetSheet(cur) {
  if (document.getElementById('tgtWrap')) return;
  const w = document.createElement('div');
  w.id = 'tgtWrap';
  w.innerHTML = `<div class="scrim" data-tgt-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>تارجت الشهر</b><s>مبيعات ${esc(monthLbl(todayStr()))} المستهدفة</s></div><div class="x" data-tgt-x="1">${xI}</div></div>
      <div class="tfld"><span>ج.م</span><input id="tgtIn" type="number" inputmode="numeric" step="1" min="0" placeholder="0" value="${cur ? String(cur) : ''}"></div>
      <div class="terr" id="tgtErr"></div>
      <div class="okbtn" id="tgtSave">حفظ</div>
      <div class="btn ghost" data-tgt-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  bindTarget();
  const inp = document.getElementById('tgtIn');
  if (inp) { inp.focus(); try { inp.setSelectionRange(0, String(inp.value).length); } catch (e) {} }
}
async function saveTargetFromSheet() {
  const inp = document.getElementById('tgtIn'), err = document.getElementById('tgtErr'), btn = document.getElementById('tgtSave');
  const bad = (msg) => { if (err) { err.textContent = msg; err.style.display = 'block'; } if (btn) { btn.classList.remove('busy'); btn.textContent = 'حفظ'; } };
  const raw = String((inp && inp.value) || '').replace(/[,\s]/g, '');
  const amt = Number(raw);
  if (!raw || isNaN(amt) || amt <= 0) return bad('اكتب مبلغ صحيح أكبر من صفر');
  if (btn) { btn.classList.add('busy'); btn.textContent = 'بيحفظ…'; }
  const res = await setTarget(amt);
  if (!res.ok) return bad(res.msg);
  closeTargetSheet();
  S.tgtAmount = res.amount || amt;
  const card = document.getElementById('goalCard');
  if (card) { card.innerHTML = goalHtml(S.tgtAmount, S.tgtActual); bindTarget(); }
}
function bindTarget() {
  document.querySelectorAll('[data-tgt-open]').forEach(el => { el.onclick = (e) => { if (e && e.stopPropagation) e.stopPropagation(); openTargetSheet(S.tgtAmount); }; });
  document.querySelectorAll('[data-tgt-x]').forEach(el => { el.onclick = closeTargetSheet; });
  const sv = document.getElementById('tgtSave');
  if (sv) sv.onclick = saveTargetFromSheet;
}
const tTargetSafe = (v) => (v && v > 0 ? v : 1);
const daysLeftLbl = () => {
  const d = new Date(); const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const left = last - d.getDate();
  return left + ' أيام فاضلة';
};

/* ---------- الطلبات ---------- */
const invNo = (x) => { const v = x && x.external_id; if (!v) return null; const t = String(v).replace(/^pf:/, '').trim(); return t || null; };
async function ordersScreen() {
  const discOnly = !!(S.ui && S.ui.ordersDisc);
  root().innerHTML = `<div class="sc">${shd('الطلبات', discOnly ? 'فواتير عليها خصم' : 'فواتير البيع')}<div class="loading">بيحمّل…</div></div>${nav(2)}`;
  bindUI();
  const p = Object.assign({ limit: 25, order: 'sold_at.desc', select: 'external_id,total,paid,discount,sold_at,employee_id,customer_id' }, B());
  if (discOnly) p.discount = 'gt.0';
  let rows = [], err = '', shf = null;
  try {
    const r = await Promise.all([many('sales', p), rpcCash().catch(() => null)]);
    rows = r[0]; shf = r[1];
  } catch (e) { err = e.message || 'تعذر تحميل الفواتير'; }
  const m = await staffMap();
  const sum = rows.reduce((a, x) => a + (num(x.total) || 0), 0);
  const avg = rows.length ? sum / rows.length : null;
  const cnt = null;
  root().innerHTML = `<div class="sc">${shd('الطلبات', discOnly ? 'فواتير عليها خصم' : 'فواتير البيع', cnt === null ? '' : fmt(cnt) + ' فاتورة')}
    ${discOnly ? `<div class="disc" data-disc-clear="1"><b>بتعرض اللي عليها خصم بس</b><s>شوف كل الفواتير</s></div>` : ''}
    ${discOnly ? '' : card(`<div class="rows">${row('file', '#F6EFD9', 'فواتير عليها خصم', 'الفواتير اللي اتعمل عليها خصم في الوردية', `<div class="rv">${chev}</div>`).replace('<div class="row"','<div class="row" data-disc="1"')}</div>`)}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map(x => row('file', '#F6EFD9', invNo(x) ? 'فاتورة ' + invNo(x) : (dtW(x.sold_at) || '—'), [dtW(x.sold_at) || '', m[x.employee_id] || '', x.discount ? 'خصم ' + money2(x.discount) : ''].filter(Boolean).join(' · '), `<div class="rv val">${money(num(x.total))}</div>`)).join('') + `</div>`) : card(`<div class="lbl2">مفيش فواتير</div>`)}
    ${card(moneyCard('مبيعات الوردية', money2(shf && shf.shiftSales !== null ? shf.shiftSales : null), 'ج.م', 'فواتير الوردية', shf && shf.shiftInvoices !== null ? fmt(shf.shiftInvoices) : '—', ''))}
    ${card(moneyCard('إجمالي المعروض', money(sum), 'ج.م', 'متوسط الفاتورة', money(avg), 'ج.م'))}
    <div class="btn ghost" data-refresh="1">${sv('cart')} تحديث</div>
    <div class="note">أرقام الفواتير من النظام نفسه. طرق الدفع لسه مش مسجلة في البيانات.</div>
  </div>${nav(2)}`;
  bindUI();
}

/* ---------- التقارير ---------- */
/* الربح التقديري: من rpc_profit_summary بنفس حدود الفترة المعروضة */
async function rpcProfit(from, to) {
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_profit_summary', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_from: from, p_to: to })
  });
  if (!r.ok) throw new Error('profit ' + r.status);
  const j = await r.json();
  const o = Array.isArray(j) ? j[0] : j;
  if (!o || o.error || num(o.profit) === null) throw new Error('profit');
  return o;
}
async function profitFor(from, to) {
  const k = 'prof:' + from + ':' + to;
  const c = CACHE.get(k);
  if (c) return c.v;
  const d = await rpcProfit(from, to);
  CACHE.set(k, d);
  return d;
}
function reportDays(mo, f) {
  const tStr = todayStr();
  const all = (mo.by_day || []).map(d => d && d.day).filter(Boolean).sort();
  const span = f === 'day' ? 1 : (f === 'week' ? 7 : 30);
  const monthKeys = all.filter(d => d.slice(0, 7) === tStr.slice(0, 7));
  return (f === 'month' ? monthKeys : all).slice(-span);
}
function profitCard(prof) {
  if (!prof) return card(`<div class="rows">${row('chart', '#E7F0EB', 'الربح التقديري', 'مش قادر أجيب الربح دلوقتي', '<div class="rv">—</div>')}</div>`);
  const p = num(prof.profit), cov = num(prof.cost_coverage_pct), miss = num(prof.items_without_cost);
  const sub = 'تقديري · التكلفة ' + (cov !== null ? money2(cov) + '%' : '—') + ' من الأصناف' + ((cov !== null && cov < 100 && miss) ? ' · ' + fmt(miss) + ' أصناف بدون تكلفة' : '');
  return card(`<div class="pf">
    <div class="pf-h"><b>الربح التقديري</b></div>
    <div class="pf-v">${money2(p)} <s>ج.م</s></div>
    <div class="pf-s">${esc(sub)}</div>
  </div>`);
}

async function reportsScreen() {
  const f = (S.ui && S.ui.reports) || 'week';
  const d0 = new Date();
  const ym = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0');
  const ch = CACHE.get('rep:' + ym);
  if (ch && ch.v) {
    const cd = reportDays(ch.v, f);
    const cp = cd.length ? CACHE.get('prof:' + cd[0] + ':' + cd[cd.length - 1]) : null;
    paintReports(ch.v, f, true, cp ? cp.v : null);
  } else { root().innerHTML = `<div class="sc">${shd('التقارير', monthLbl(todayStr()))}<div class="loading">بيحمّل…</div></div>${nav(1)}`; bindUI(); }
  let mo = null;
  try { mo = await reportMonth(ym); } catch (e) { mo = null; }
  if (S.screen !== 'reports' || !mo) return;
  mo.at = Date.now();
  CACHE.set('rep:' + ym, mo);
  const dd = reportDays(mo, f);
  let prof = null;
  if (dd.length) { try { prof = await profitFor(dd[0], dd[dd.length - 1]); } catch (e) { prof = null; } }
  if (S.screen !== 'reports') return;
  paintReports(mo, f, false, prof);
}
/* نداء واحد بس: rpc_monthly_sales بيرجّع الإجمالي و by_day (يوم · عدد فواتير · مبلغ) */
async function reportMonth(ym) {
  const parts = String(ym).split('-');
  const mo = await rpcMonthly(Number(parts[0]), Number(parts[1]), 'amount', 'all');
  if (!mo || num(mo.total) === null) throw new Error('تعذر تحميل التقارير');
  return mo;
}
function paintReports(mo, f, quiet, prof) {
  const tStr = todayStr();
  const map = {};
  (mo.by_day || []).forEach(d => { if (d && d.day) map[d.day] = { amount: num(d.amount) || 0, count: num(d.count) }; });
  const days = reportDays(mo, f);
  const span = f === 'day' ? 1 : (f === 'week' ? 7 : 30);
  const series = days.map(d => map[d].amount);
  const labels = days.map(d => d.slice(8) + '/' + d.slice(5, 7));
  const mx = Math.max.apply(null, series.concat([1]));
  const n = Math.max(series.length - 1, 1);
  const pts = series.map((v, i) => [(i * (313 / n)).toFixed(1), (50 - (v / mx) * 42).toFixed(1)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');
  const area = pts.length ? line + ' L313 56 L0 56 Z' : '';
  const monthTotal = num(mo.total);
  const head = f === 'month' ? monthTotal : (span === 1 ? (days.length ? series[series.length - 1] : null) : (days.length ? series.reduce((a, b) => a + b, 0) : null));
  const headLbl = f === 'month' ? 'إجمالي الشهر' : (span === 1 ? 'إجمالي اليوم' : 'آخر ' + days.length + ' يوم');
  const withSales = days.filter(d => map[d].amount > 0).length;
  root().innerHTML = `<div class="sc">${shd('التقارير', monthLbl(todayStr()))}${quiet ? '<div class="upd">بيحدّث…</div>' : ''}
    ${mo.at ? `<div class="fline" style="text-align:center;margin-top:6px">آخر تحديث ${hhmmNow(mo.at)}</div>` : ''}
    ${chips('reports', [['day', 'يوم'], ['week', 'أسبوع'], ['month', 'شهر']], f)}
    ${card(`<div class="money"><div><i>${esc(headLbl)}</i><b>${money2(head)} <s>ج.م</s></b></div><div style="text-align:left"><i>أيام فيها مبيعات</i><b>${f === 'month' ? fmt(num(mo.days_with_sales)) : withSales}</b></div></div>
      ${pts.length > 1 ? `<div class="chart"><svg viewBox="0 0 320 56" preserveAspectRatio="none"><defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0F3D33" stop-opacity=".16"/><stop offset="100%" stop-color="#0F3D33" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#g2)"/><path d="${line}" fill="none" stroke="#0F3D33" stroke-width="1.8" stroke-linejoin="round"/><circle cx="${pts[pts.length - 1][0]}" cy="${pts[pts.length - 1][1]}" r="3.2" fill="#0F3D33"/></svg></div><div class="ax">${labels.map((l, i) => { const step = Math.max(1, Math.ceil(labels.length / 6)); const show = (i % step === 0) || i === labels.length - 1; return `<s>${show ? esc(l) : ''}</s>`; }).join('')}</div>` : ''}`)}
    ${profitCard(prof)}
    ${card(`<div class="lbl2">يوم بيوم · من النظام</div><div class="rows">` + days.slice().reverse().map(d => row('chart', '#E7F0EB', d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4), (map[d].count !== null ? fmt(map[d].count) + ' فاتورة' : '—'), `<div class="rv val">${money2(map[d].amount)}</div>`)).join('') + `</div>`)}
    ${card(moneyCard('إجمالي الشهر', money2(monthTotal), 'ج.م', 'متوسط اليوم', money2(num(mo.avg_per_day)), 'ج.م'))}
    <div class="note">النداء الواحد بيرجّع كل ده من النظام. اليوم بيبدأ ${esc(String(num(mo.business_day_start_hour) !== null ? num(mo.business_day_start_hour) : 4))}:٠٠ ص.</div>
  </div>${nav(1)}`;
  bindUI();
}

/* ---------- اليوم ---------- */
async function todayScreen() {
  root().innerHTML = `<div class="sc">${shd('اليوم', 'ملخص الوردية')}<div class="loading">بيحمّل…</div></div>${nav(0)}`;
  bindUI();
  const safe = (p, d) => p.then(v => v).catch(() => d);
  const [cash, bal, shRows, renewN2, renewNear, bun] = await Promise.all([
    safe(rpcCash(), null),
    safe(rpcBalance(), null),
    safe(many('shifts', Object.assign({ limit: 1, order: 'opened_at.desc', select: 'opened_at,closed_at,status,expected_cash,closing_cash' }, B())), []),
    safe(countOf('monthly_treatments', { is_active: 'eq.true', renewal_on: 'lte.' + dayStr(Date.now() + 5 * 864e5) }), null),
    safe(many('monthly_treatments', { is_active: 'eq.true', renewal_on: 'lte.' + dayStr(Date.now() + 5 * 864e5), order: 'renewal_on.asc', limit: 1, select: 'renewal_on' }), []),
    safe(monthBundle(), null)
  ]);
  const sh = (shRows && shRows[0]) || null;
  const renewN = renewN2;
  let newCust = null;
  if (sh && sh.opened_at) {
    try { newCust = await countOf('customers', { created_at: 'gte.' + String(sh.opened_at).slice(0, 19) }); } catch (e) {}
  }
  const err = '';
  const shSales = cash && cash.shiftSales !== null && cash.shiftSales !== undefined ? num(cash.shiftSales) : null;
  const shInv = cash && cash.shiftInvoices !== null && cash.shiftInvoices !== undefined ? cash.shiftInvoices : null;
  const vault = bal && num(bal.balance) !== null ? num(bal.balance) : null;
  const y = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const ySales = bun && bun.byDay && bun.byDay[y] !== undefined ? num(bun.byDay[y]) : null;
  const ySame = await samePeriodYest(sh && sh.opened_at).catch(() => null);
  const diff = (shSales !== null && ySame) ? Math.round((shSales - ySame) / ySame * 100) : null;
  const nearTxt = (renewNear && renewNear[0] && renewNear[0].renewal_on) ? dayGap(renewNear[0].renewal_on) : '';
  const hasLast = !!(bal && bal.lastAt && (!bal.baselineAt || afterBase(bal)));
  const lastTxt = hasLast ? dtW(bal.lastAt) : (bal && bal.baselineAt ? 'مفيش حركة بعد التقفيل' : 'مفيش حركة مسجلة');
  const lastAmt = hasLast ? money(num(bal.lastAmount)) : '—';
  root().innerHTML = `<div class="sc">${shd('اليوم', 'ملخص الوردية ' + (sh && sh.opened_at ? dtW(sh.opened_at) : ''))}
    <div class="hero" style="margin-top:12px;height:auto;min-height:176px;padding:18px">
      <div class="hi">مبيعات الوردية</div>
      <div class="hval"><b>${shSales !== null ? money2(shSales) : '—'}</b> <s>ج.م</s></div>
      ${diff !== null ? `<div style="display:inline-flex;align-items:center;margin-top:10px;height:26px;padding:0 11px;border-radius:999px;background:rgba(159,211,190,.16);border:1px solid rgba(159,211,190,.22);font-size:10.5px;font-weight:700;color:#B8E3CE">${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)}% عن أمس</div>` : ''}
      <div class="hstats" style="display:flex;gap:10px;margin-top:14px">
        <div style="flex:1;text-align:center"><i style="font-style:normal;font-size:9.5px;opacity:.75;display:block">فواتير</i><b style="font-size:15px">${shInv !== null ? fmt(shInv) : '—'}</b></div>
        <div style="flex:1;text-align:center;border-right:1px solid rgba(255,255,255,.16);border-left:1px solid rgba(255,255,255,.16)"><i style="font-style:normal;font-size:9.5px;opacity:.75;display:block">الخزنة</i><b style="font-size:15px">${vault !== null ? money2(vault) : '—'}</b></div>
        <div style="flex:1;text-align:center"><i style="font-style:normal;font-size:9.5px;opacity:.75;display:block">أمس · نفس الفترة</i><b style="font-size:15px">${ySame !== null ? money(ySame) : '—'}</b></div>
      </div>
    </div>
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${card(`<div class="rows">
      ${row('clock', '#E8EFF3', 'الوردية', sh && sh.closed_at ? 'اتقفلت ' + dtW(sh.closed_at) : (sh ? 'مفتوحة من ' + dtW(sh.opened_at) : 'مفيش وردية'), `<div class="rv">${esc(sh && sh.closed_at ? 'مقفولة' : (sh ? 'مفتوحة' : '—'))}</div>`)}
      ${row('card', '#F6EFD9', 'آخر حركة', hasLast ? (bal.lastKind === 'in' ? 'تحصيل · ' : 'منصرف · ') + lastTxt : lastTxt, `<div class="rv">${lastAmt}</div>`)}
      <div class="row" data-go="shortages" style="cursor:pointer"><div class="ic" style="background:#E7F0EB">${sv('warn')}</div><div class="rt"><b>نواقص محتاجة طلب</b><span id="tdShortL">بيتحسب…</span></div><div class="rv" id="tdShortV">—</div></div>
      ${row('pill', '#F3EDE0', 'علاج شهري مستني', renewN === null ? 'مش متاح' : (renewN === 0 ? 'مفيش تجديد خلال ٥ أيام' : fmt(renewN) + ' تجديد · أقربها ' + nearTxt), `<div class="rv">${renewN !== null ? fmt(renewN) : '—'}</div>`)}
      ${row('user', '#E8EFF3', 'عملاء جدد', newCust !== null ? 'اتضافوا من بداية الوردية' : 'مش مسجل في السينك', `<div class="rv">${newCust !== null ? fmt(newCust) : '—'}</div>`)}
      ${row('file', '#E7F0EB', 'مبيعات أمس', 'اليوم كامل · ' + y.slice(8) + '/' + y.slice(5, 7), `<div class="rv val">${ySales !== null ? money(ySales) : '—'}</div>`)}
      ${row('cart', '#F6EFD9', 'مصاريف الوردية', 'مش مسجل في السينك', `<div class="rv">—</div>`)}
    </div>`)}
    <div class="btn ghost" style="opacity:.6">${sv('clock')} اقفل الوردية — التقفيل من فارما فلاي</div>
    <div class="note">«مبيعات الوردية» من ٥:١٥ م لحد دلوقتي. «الخزنة» بتظهر «—» لحد ما رصيد الافتتاح يتسجل. قفل الوردية من التطبيق لسه مش متاح (محتاج صلاحية كتابة).</div>
  </div>${nav(0)}`;
  bindUI();
  fillShortCount();
}

/* عدد النواقص بيتحسب في الخلفية لأن عدّ الـview بطيء */
async function shortStats() {
  if (S.cache.shortN && Date.now() - S.cache.shortN.at < 300000) return S.cache.shortN;
  /* v0.69: نفس مصدر تبويب النواقص */
  const r = await rpcJ('rpc_shortage', { p_branch_id: CFG.branch, p_filter: 'moved' });
  const items = (r && r.items) || [];
  const out = { at: Date.now(), zero: items.filter(x => (num(x.stock) || 0) <= 0).length, need: num(r && r.count) || 0 };
  S.cache.shortN = out;
  return out;
}
function fillShortCount() {
  const paint = (st) => {
    const l = document.getElementById('tdShortL'), v = document.getElementById('tdShortV');
    if (!l || !v) return;
    if (!st) { l.textContent = 'مش متاح دلوقتي'; v.textContent = '—'; return; }
    l.textContent = st.need ? 'من أصل ' + fmt(st.zero) + ' صنف رصيده صفر' : 'مفيش نواقص';
    v.textContent = fmt(st.need);
  };
  if (S.cache.shortN && Date.now() - S.cache.shortN.at < 300000) { paint(S.cache.shortN); return; }
  let tries = 0;
  const go = () => {
    tries++;
    shortStats().then(paint).catch(() => { if (tries < 3) setTimeout(go, 900); else paint(null); });
  };
  go();
}

/* ---------- نتيجة المبيعات الشهرية ---------- */
async function msalesScreen() {
  const u = (S.ui && S.ui.msales) || {};
  const now = new Date();
  const year = u.year || String(now.getFullYear());
  const month = u.month || String(now.getMonth() + 1);
  const saleType = 'all'; /* v0.46: kinds بترجّع التلاتة في نداء واحد */
  const view = u.view || 'amount';
  const MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  root().innerHTML = `<div class="sc">${shd('نتيجة المبيعات الشهرية', 'مبيعات الشهر ومتوسط اليوم')}<div class="loading">بيحمّل…</div></div>${nav(1)}`;
  bindUI();
  let res = null, err = '';
  try {
    const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_monthly_sales', {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_branch: CFG.branch, p_year: Number(year), p_month: Number(month), p_view: view, p_sale_type: saleType })
    });
    if (r.ok) { const j = await r.json(); res = Array.isArray(j) ? j[0] : j; if (res && res.error) { err = res.error; res = null; } }
    else { err = 'تعذر قراءة نتيجة الشهر'; }
  } catch (e) { err = e.message || 'تعذر التحميل'; }
  /* v0.49: تفصيل أيام نوع البيع — نفس الـRPC بنفس التصنيف، p_sale_type = النوع */
  const openKind = (u.kind && KINDS.some(function (k) { return k[0] === u.kind; })) ? u.kind : '';
  let kres = null, kerr = '';
  if (openKind && res) {
    const ck = 'msalesK:' + year + ':' + month + ':' + view + ':' + openKind;
    if (S.cache[ck]) kres = S.cache[ck];
    else {
      try {
        const r2 = await fetch(CFG.url + '/rest/v1/rpc/rpc_monthly_sales', {
          method: 'POST',
          headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_branch: CFG.branch, p_year: Number(year), p_month: Number(month), p_view: view, p_sale_type: openKind })
        });
        if (r2.ok) {
          const j2 = await r2.json(); const o2 = Array.isArray(j2) ? j2[0] : j2;
          if (o2 && !o2.error) { kres = o2; S.cache[ck] = o2; } else kerr = (o2 && o2.error) || 'تعذر قراءة أيام النوع';
        } else kerr = 'تعذر قراءة أيام النوع';
      } catch (e) { kerr = e.message || 'تعذر التحميل'; }
    }
  }
  const at = res ? Date.now() : null;
  const isAmt = view === 'amount';
  const total = res ? (isAmt ? money2(num(res.total)) : fmt(res.total)) : '—';
  const avg = isAmt ? (res && num(res.avg_per_day) !== null ? money2(num(res.avg_per_day)) : '—') : (res && num(res.days_with_sales) !== null ? fmt(num(res.days_with_sales)) : '—');
  const daysN = res && res.days_with_sales !== null && res.days_with_sales !== undefined ? fmt(res.days_with_sales) : '—';
  /* v0.39: كل أيام الشهر — اللي مبيعاته صفر كمان، ومن غير أي حد أقصى */
  const daysMap = {};
  if (res && Array.isArray(res.by_day)) res.by_day.forEach(d => { if (d && d.day) daysMap[String(d.day).slice(0, 10)] = d; });
  const dim = new Date(Number(year), Number(month), 0).getDate();
  const pad2 = n => (n < 10 ? '0' : '') + n;
  const allDays = [];
  for (let d = 1; d <= dim; d++) {
    const key = year + '-' + pad2(month) + '-' + pad2(d);
    const got = daysMap[key];
    allDays.push({ day: key, amount: got ? (num(got.amount) || 0) : 0, count: got ? (num(got.count) || 0) : 0, has: !!got });
    delete daysMap[key];
  }
  Object.keys(daysMap).sort().forEach(k => { const g = daysMap[k]; allDays.push({ day: k, amount: num(g.amount) || 0, count: num(g.count) || 0, has: true }); });
  allDays.reverse();
  const kindLbl = (KINDS.filter(function (k) { return k[0] === openKind; })[0] || [])[1] || '';
  const kCard = (res && res.kinds) ? res.kinds[openKind] : null;
  const kCardAmt = kCard ? num(kCard.amount) : null;
  const kCardCnt = kCard ? num(kCard.count) : null;
  let kRows = null, kSum = 0, kSumCnt = 0, kDiff = null;
  if (openKind && kres) {
    const km = {};
    (kres.by_day || []).forEach(function (d) { if (d && d.day) km[String(d.day).slice(0, 10)] = d; });
    kRows = [];
    for (let d = 1; d <= dim; d++) {
      const key = year + '-' + pad2(month) + '-' + pad2(d);
      const g = km[key];
      kRows.push({ day: key, amount: g ? (num(g.amount) || 0) : 0, count: g ? (num(g.count) || 0) : 0 });
    }
    kRows.reverse();
    kSum = kRows.reduce(function (a, x) { return a + x.amount; }, 0);
    kSumCnt = kRows.reduce(function (a, x) { return a + x.count; }, 0);
    kDiff = isAmt ? (kCardAmt === null ? null : kSum - kCardAmt) : (kCardCnt === null ? null : kSumCnt - kCardCnt);
  }
  /* v0.49: بلوك أيام نوع البيع (تحت الكارت مباشرة) */
  let kindDaysHtml = '';
  if (openKind) {
    if (kerr) kindDaysHtml = `<div class="err" style="margin-top:10px">${esc(kerr)}</div>`;
    else if (!kRows) kindDaysHtml = `<div class="loading" style="margin-top:12px">بيحمّل أيام ${esc(kindLbl)}…</div>`;
    else {
      const rowsHtml = kRows.map(function (d) {
        const zero = !(d.amount > 0) && !(d.count > 0);
        const val = isAmt ? money2(num(d.amount)) : fmt(d.count);
        return `<div class="row drow${zero ? ' zrow' : ''}"><div class="ic" style="background:${zero ? '#F1ECDF' : '#E7F0EB'}">${sv('chart')}</div><div class="rt"><b>${String(d.day).slice(8) + '/' + String(d.day).slice(5, 7) + '/' + String(d.day).slice(0, 4)}</b><span>${zero ? 'مفيش حركة' : fmt(d.count) + ' فاتورة'}</span></div><div class="rv val">${zero ? '<span class="zval">0</span>' : val}</div></div>`;
      }).join('');
      const cardVal = isAmt ? (kCardAmt !== null ? money2(kCardAmt) : '—') : (kCardCnt !== null ? fmt(kCardCnt) : '—');
      const sumVal = isAmt ? money2(kSum) : fmt(kSumCnt);
      const diffTxt = (kDiff !== null && Math.abs(kDiff) > 0.005)
        ? ' · <b style="color:#8B2B2B">فرق ' + (isAmt ? money2(Math.abs(kDiff)) : fmt(Math.abs(kDiff))) + '</b>'
        : ' · ✓ مطابق';
      kindDaysHtml = card(`<div class="lbl2">أيام ${esc(kindLbl)} · ${esc(MON[Number(month) - 1])} ${esc(year)}</div>
        <div class="rows" style="margin-top:6px">` + rowsHtml + `</div>
        <div class="fline" style="margin-top:9px;text-align:center">مجموع أيام ${esc(kindLbl)} ${sumVal} · رقم الكارت ${cardVal}${diffTxt}</div>`);
    }
  }
  const monthChips = MON.map((m, i) => [String(i + 1), m]);
  const years = [String(now.getFullYear()), String(now.getFullYear() - 1)];
  root().innerHTML = `<div class="sc">${shd('نتيجة المبيعات الشهرية', 'مبيعات الشهر ومتوسط اليوم')}
    <div style="display:flex;flex-direction:column;gap:7px;margin-top:14px">
      <div class="lbl2" style="margin:0">الشهر</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px">${monthChips.map(m => `<div class="chip${m[0] === month ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10px;height:30px" data-chip="msales:month" data-val="${m[0]}">${esc(m[1])}</div>`).join('')}</div>
      <div class="lbl2" style="margin:5px 0 0">السنة</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:7px">${years.map(y => `<div class="chip${y === year ? ' on' : ''}" style="justify-content:center" data-chip="msales:year" data-val="${y}">${esc(y)}</div>`).join('')}</div>
      <div class="lbl2" style="margin:5px 0 0">نوع العرض</div>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:7px">${[['amount', 'مبلغ المبيعات'], ['count', 'عدد الفواتير']].map(o => `<div class="chip${o[0] === view ? ' on' : ''}" style="justify-content:center" data-chip="msales:view" data-val="${o[0]}">${esc(o[1])}</div>`).join('')}</div>
    </div>
    ${err ? `<div class="note">${esc(err)}</div>` : ''}
    ${at ? `<div class="fline" style="text-align:center;margin-top:6px">آخر تحديث ${hhmmNow(at)}</div>` : ''}
    ${card(`<div class="money"><div><i>${isAmt ? 'إجمالي مبيعات' : 'عدد فواتير'} ${esc(MON[Number(month) - 1])} ${esc(year)}</i><b>${total}${isAmt ? ' <s>ج.م</s>' : ''}</b></div><div style="text-align:left"><i>${isAmt ? 'متوسط اليوم' : 'أيام فيها مبيعات'}</i><b>${avg}${isAmt ? ' <s>ج.م</s>' : ''}</b></div></div>`)}
    ${kindCard(res, openKind)}
    ${kindDaysHtml}
    <div class="note">التصنيف من النظام: نقدية = فاتورة بدون عميل · توصيل = أي فاتورة عميل تانية · آجل = عميل آجل لسه مسددش. كل الأرقام من الرد، مفيش حساب في التطبيق.</div>
    ${card(`<div class="rows">
      ${row2('chart', '#E7F0EB', 'أيام فيها مبيعات', 'أيام الشهر اللي اتسجل فيها بيع', daysN)}
    </div>`)}
    ${allDays.length ? card(`<div class="lbl2">يوم بيوم · ${allDays.length} يوم</div><div class="rows">` + allDays.map(d => {
      const zero = !(d.amount > 0) && !(d.count > 0);
      const val = isAmt ? money2(num(d.amount)) : fmt(d.count);
      return `<div class="row drow${zero ? ' zrow' : ''}"><div class="ic" style="background:${zero ? '#F1ECDF' : '#E7F0EB'}">${sv('chart')}</div><div class="rt"><b>${String(d.day).slice(8) + '/' + String(d.day).slice(5, 7) + '/' + String(d.day).slice(0, 4)}</b><span>${zero ? 'مفيش مبيعات' : fmt(d.count) + ' فاتورة'}</span></div><div class="rv val">${zero ? '<span class="zval">0</span>' : val}</div></div>`;
    }).join('') + `</div>`) : ''}
  </div>${nav(1)}`;
  bindUI();
}
/* v0.46: الأنواع التلاتة من kinds في نفس الرد — مفيش أي حساب محلي */
const KINDS = [['cash', 'نقدية'], ['delivery', 'توصيل'], ['credit', 'آجل']];
function kindCard(res, openKind) {
  const k = res && res.kinds;
  if (!k || typeof k !== 'object') {
    return card(`<div class="lbl2">حسب نوع البيع · من النظام</div><div class="rows">${row('warn', '#F6EFD9', 'بيانات غير متاحة', 'الرد مش فيه تفصيل الأنواع', '<div class="rv">—</div>')}</div>`);
  }
  const tiles = KINDS.map(function (o) {
    const v = k[o[0]];
    if (!v || typeof v !== 'object') return '';
    const amt = num(v.amount), avg = num(v.avg_per_day), cnt = num(v.count);
    const on = openKind === o[0];
    return `<div data-kind="${o[0]}" style="flex:1;min-width:0;border-radius:14px;padding:9px 6px;background:${on ? '#F0F6F2' : '#FBF8F0'};border:1px solid ${on ? '#0F3D33' : 'rgba(15,61,51,.08)'};box-shadow:${on ? '0 0 0 2px rgba(15,61,51,.10)' : 'none'};text-align:center;cursor:pointer">
      <div style="font-size:9.5px;font-weight:700;color:#6B7F76;line-height:1.3">${esc(o[1])}</div>
      <div class="num" style="font-size:11.5px;font-weight:800;letter-spacing:-.3px;color:#0F3D33;line-height:1.35;margin-top:3px">${amt !== null ? money2(amt) : '—'}</div>
      <div style="font-size:8px;font-weight:700;color:#9AA8A1;line-height:1.4">${cnt !== null ? fmt(cnt) + ' فاتورة' : '—'}</div>
      <div style="font-size:7.5px;font-weight:700;color:#9AA8A1;line-height:1.3;margin-top:4px">متوسط اليوم</div><div class="num" style="font-size:9.5px;font-weight:800;color:#33544A;line-height:1.3">${avg !== null ? money2(avg) : '—'}</div>
      <div style="font-size:8px;font-weight:800;color:${on ? '#0F3D33' : '#9AA8A1'};line-height:1.3;margin-top:5px">${on ? '▲ إخفاء الأيام' : '▼ الأيام'}</div>
    </div>`;
  }).join('');
  if (!tiles) return card(`<div class="lbl2">حسب نوع البيع · من النظام</div><div class="rows">${row('warn', '#F6EFD9', 'بيانات غير متاحة', 'الرد مش فيه تفصيل الأنواع', '<div class="rv">—</div>')}</div>`);
  return card(`<div class="lbl2">حسب نوع البيع · من النظام</div><div class="stats" style="gap:7px;margin-top:8px">${tiles}</div>`);
}
function row2(ic, bg, title, sub, val) {
  return row(ic, bg, title, sub, `<div class="rv val">${val}</div>`);
}

/* ---------- النواقص ---------- */
async function shortagesScreen() {
  root().innerHTML = `<div class="sc">${shd('النواقص', 'أصناف محتاجة طلب')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '', total = null, meta = null;
  try {
    const shDays = num(S.ui.shDays) || 2;
    if (S.cache.shortages && S.cache.shortages.days === shDays && (Date.now() - S.cache.shortages.at) < 60000) { rows = S.cache.shortages.v; meta = S.cache.shortages.m; }
    else {
      /* v0.74: p_days = فلتر الفترة (يوم/يومين/أسبوع/شهر) — بيحدد الأصناف اللي اتحركت في المدة دي */
      const r = await withTimeout(rpcJ('rpc_shortage', { p_branch_id: CFG.branch, p_filter: (S.ui.shFilter || 'moved'), p_days: shDays }), 25000);
      if (r && r.error) throw new Error(r.error);
      meta = { count: num(r.count) || 0, days: num(r.days), filter: r.filter || '', byList: r.by_list };
      rows = (r.items || []).map(x => ({
        item_code: x.code, name_ar: x.name, stock_qty: num(x.stock), avg_daily_qty: num(x.avg),
        suggested_order: num(x.required), last_price: num(x.price), supplier_name: x.supplier || null, item_id: x.item_id
      }));
      S.cache.shortages = { at: Date.now(), days: shDays, v: rows, m: meta };
    }
    total = meta ? meta.count : rows.length;
  } catch (e) { err = (e && e.code === 'timeout') ? 'السيرفر اتأخر في الرد — جرّب تاني' : (e.message || 'تعذر تحميل النواقص'); }
  const cost = rows.reduce((a, x) => a + ((num(x.suggested_order) || 0) * (num(x.last_price) || 0)), 0);
  const sup = rows[0] && rows[0].supplier_name;
  /* v0.69: نفس مصدر الليستة (rpc_shortage) — مفيش رقمين بيتناقضوا */
  const needN = meta ? (num(meta.count) || 0) : rows.length;
  const zeroN = rows.filter(x => (num(x.stock_qty) || 0) <= 0).length;
  root().innerHTML = `<div class="sc">${shd('النواقص', 'أصناف محتاجة طلب', total === null ? '' : fmt(total) + ' صنف معروض')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px"><div class="chip on" style="justify-content:center;padding:0 4px;font-size:10px">المقترحات</div><div class="chip" data-shgo="sheetch" style="justify-content:center;padding:0 4px;font-size:10px">المشتريات</div><div class="chip" data-shgo="shcart" style="justify-content:center;padding:0 4px;font-size:10px">السلة</div><div class="chip" data-shgo="shorders" style="justify-content:center;padding:0 4px;font-size:10px">الطلبات</div></div>
    ${chips('shDays', [['1', 'يوم'], ['2', 'يومين'], ['7', 'أسبوع'], ['30', 'شهر']], String(num(S.ui.shDays) || 2))}
    ${card(`<div class="money"><div><i>محتاجة طلب فعلاً</i><b id="shNeed">${fmt(needN)}</b></div><div style="text-align:left"><i>رصيدها صفر</i><b id="shZero">${fmt(zeroN)}</b></div></div>`)}
    ${rows.length ? card(`<div class="rows">` + rows.map((x, ix) => row('warn', '#F6EFD9', cleanName(x.name_ar) || ('كود ' + (x.item_code || '—')), [x.stock_qty !== null ? 'رصيد ' + qty(x.stock_qty) : '', x.avg_daily_qty !== null ? 'متوسط ' + qty(x.avg_daily_qty) : '', x.category || ''].filter(Boolean).join(' · '), `<div style="display:flex;align-items:center;gap:7px;justify-content:flex-end"><div style="text-align:center"><span style="display:block;font-size:8.5px;font-weight:700;color:#9AA8A1;line-height:1.2">مقترح</span><span class="val" style="font-size:12px;font-weight:800">${x.suggested_order !== null ? fmt(x.suggested_order) : '—'}</span></div><div class="fld" style="width:58px;height:32px;flex:none"><input id="shq${ix}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${esc(String(num(x.suggested_order) || 1))}" onfocus="this.style.borderColor='#1E5E4A'" onblur="this.style.borderColor=''" style="text-align:center;font-size:13px;font-weight:800;border:1.5px solid transparent;border-radius:10px"></div><div data-shadd="${esc(String(x.item_code || ''))}" data-nm="${esc(cleanName(x.name_ar) || '')}" data-qin="shq${ix}" data-q="${esc(String(num(x.suggested_order) || 1))}" style="width:30px;height:30px;border-radius:10px;background:#1E5E4A;color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;line-height:1;cursor:pointer">+</div></div>`)).join('') + `</div>`) : card(`<div class="lbl2">مفيش نواقص مسجّلة</div>`)}
    ${sup ? card(`<div class="lbl2">الموردين</div><div class="rows">${row('users', '#E7F0EB', sup, 'مورد الأصناف الأعلى احتياجًا', `<div class="rv">${esc(rows.filter(r => r.supplier_name === sup).length + ' صنف')}</div>`)}</div>`) : ''}
    ${rows.length ? card(`<div class="money"><div><i>تكلفة الطلب المتوقعة</i><b>${money(cost)} <s>ج.م</s></b></div><div style="text-align:left"><i>أصناف معروضة</i><b>${rows.length}</b></div></div>`) : ''}
    <div class="note">«محتاجة طلب» = الأصناف اللي رصيدها أقل من متوسط حركتها (stock &lt; GREATEST(avg,1))، والمقترح = أكبر من (المتوسط − الرصيد) أو ١. المتوسط = مبيعات ٣٠ يوم. معروض ${fmt(rows.length)} من ${fmt(needN)} صنف، و«رصيدها صفر» منهم ${fmt(zeroN)}. التكلفة تقديرية = المقترح × آخر سعر شراء.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-shgo]').forEach(el => { el.onclick = () => go(el.getAttribute('data-shgo')); });
  document.querySelectorAll('[data-shadd]').forEach(el => {
    el.onclick = async (ev) => {
      const b = ev.currentTarget;
      if (b.getAttribute('data-busy') === '1') return;
      const code = b.getAttribute('data-shadd');
      if (!code) return toast('الصنف ده مش متسجل بكود');
      b.setAttribute('data-busy', '1');
      const nm = b.getAttribute('data-nm') || '';
      const qEl = document.getElementById(b.getAttribute('data-qin') || '');
      const typed = qEl ? num(qEl.value) : null;
      const q = Math.max(1, typed || num(b.getAttribute('data-q')) || 1);
      try {
        await shCartSet(code, nm, q);
        b.style.background = '#C6DED2'; b.style.color = '#1E5E4A'; b.textContent = '✓';
        clearAppCache(); toast('اتضاف للسلة');
      } catch (e) {
        b.removeAttribute('data-busy');
        toast(/not_an_item/i.test(String(e.message || '')) ? 'الصنف ده مش صنف يتباع' : (/permission|denied|no_session/i.test(String(e.message || '')) ? 'مش مسموح تعدّل السلة' : srvMsg(e)));
      }
    };
  });
}

/* بطاقة إحصاء النواقص بتتحسب في الخلفية (عدّ الـview بطيء) */
function fillShortCard() {
  const paint = (st) => {
    const a = document.getElementById('shNeed'), b = document.getElementById('shZero');
    if (!a || !b) return;
    a.textContent = st ? fmt(st.need) : '—';
    b.textContent = st ? fmt(st.zero) : '—';
  };
  if (S.cache.shortN && Date.now() - S.cache.shortN.at < 300000) { paint(S.cache.shortN); return; }
  let t = 0;
  const go = () => { t++; shortStats().then(paint).catch(() => { if (t < 3) setTimeout(go, 900); else paint(null); }); };
  go();
}

/* ---------- الحسابات ---------- */
/* v0.49: القايمة على مستوى الفاتورة: كل المبيعات · المرتجعات · الأوردر (من sales وsale_items).
   المرتجع = صف بيع بمبلغ سالب، وأصنافه في sale_items بكميات سالبة. بنقرا total مش subtotal. */
async function saleItemsMap(ids) {
  const out = {};
  if (!ids || !ids.length) return out;
  const list = ids.map(String).join(',');
  const tries = [
    { select: 'sale_id,name_ar,qty,unit_price,total', limit: 500, sale_id: 'in.(' + list + ')' },
    { select: 'sale_id,name_ar,qty,unit_price,total', limit: 500, sale: 'in.(' + list + ')' },
    { select: 'sale_id,item_name,qty,unit_price,total', limit: 500, sale_id: 'in.(' + list + ')' },
    { select: 'sale_id,qty,unit_price,total', limit: 500, sale_id: 'in.(' + list + ')' },
    { select: 'invoice_id,name_ar,qty,unit_price,total', limit: 500, invoice_id: 'in.(' + list + ')' }
  ];
  for (let i = 0; i < tries.length; i++) {
    try {
      const rows = await many('sale_items', tries[i]);
      (rows || []).forEach(r => {
        const k = String(r.sale_id || r.sale || r.invoice_id || '');
        if (!k) return;
        (out[k] = out[k] || []).push({
          name: r.name_ar || r.item_name || '',
          qty: num(r.qty), price: num(r.unit_price), total: num(r.total)
        });
      });
      return out;
    } catch (e) {}
  }
  return out;
}
function qtyTxt(v) {
  const a = Math.abs(num(v) || 0);
  return a % 1 === 0 ? fmt(a) : a.toFixed(2).replace(/\.00$/, '');
}
function shortName(n) {
  const t = String(n || '').trim();
  return t.length > 16 ? t.slice(0, 16) + '…' : t;
}
function openRetSheet(x, its, emp) {
  if (document.getElementById('retWrap')) return;
  const inv = invNo(x);
  const w = document.createElement('div');
  w.id = 'retWrap';
  const rows = (its || []).map(i => `<div class="row"><div class="rt"><b>${esc(i.name || 'صنف')}</b><span>${qtyTxt(i.qty)} × ${money2(num(i.price) || 0)}</span></div><div class="rv"><span class="num">−${money(Math.abs(num(i.total) || 0))}</span></div></div>`).join('');
  w.innerHTML = `<div class="scrim" data-ret-x="1"></div>
    <div class="sheet" style="max-height:88vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>مرتجع${inv ? ' ' + esc(inv) : ''}</b><s>${esc(dtW(x.sold_at))}${emp ? ' · ' + esc(emp) : ''}</s></div><div class="x" data-ret-x="1">${xI}</div></div>
      <div class="kv"><span>قيمة المرتجع</span><b dir="ltr">−${money2(Math.abs(num(x.total) || 0))}</b></div>
      <div class="lbl2" style="margin-top:12px">الأصناف · ${fmt((its || []).length)}</div>
      <div class="rows">${rows || '<div class="note2">تفاصيل الأصناف مش راجعة من السيرفر للفاتورة دي</div>'}</div>
      <div class="btn cream" data-ret-x="1" style="margin-top:12px">تمام</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const e = document.getElementById('retWrap'); if (e) e.remove(); };
  document.querySelectorAll('[data-ret-x]').forEach(el => { el.onclick = close; });
}
async function accountsScreen() {
  let f = (S.ui && S.ui.accounts) || 'sales';
  if (f !== 'order' && f !== 'returns') f = 'sales';
  root().innerHTML = `<div class="sc">${shd('الحسابات', 'الخزنة والحركة')}<div class="loading">بيحمّل…</div></div>${nav(1)}`;
  bindUI();
  const sel = f === 'returns'
    ? 'id,external_id,total,sold_at,employee_id,customer_id'
    : 'external_id,total,paid,discount,sold_at,employee_id,customer_id';
  const p = Object.assign({ limit: 25, order: 'sold_at.desc', select: sel }, B());
  if (f === 'order') p.customer_id = 'not.is.null';
  if (f === 'returns') p.total = 'lt.0';
  let rows = [], err = '', cash = null, bal = null, shf = null, fr = null, staff = {}, cust = {}, items = {};
  try {
    try { rows = await many('sales', p); }
    catch (e) {
      if (f === 'returns') { const p2 = Object.assign({}, p); p2.select = 'external_id,total,sold_at,employee_id'; rows = await many('sales', p2); }
      else throw e;
    }
    const r = await Promise.all([rpcCash().catch(() => null), rpcKpis().catch(() => null), rpcBalance().catch(() => null), rpcFreshness().catch(() => null)]);
    shf = r[0]; cash = r[1]; bal = r[2]; fr = r[3];
    try { staff = await staffMap(); } catch (e) { staff = {}; }
    const ids = rows.map(x => x && x.customer_id).filter(Boolean);
    if (ids.length) {
      try {
        const cs = await many('customers', { limit: 200, select: 'id,name_ar', id: 'in.(' + ids.join(',') + ')' });
        (cs || []).forEach(c => { if (c && c.id) cust[c.id] = c.name_ar; });
      } catch (e) {}
    }
    if (f === 'returns') {
      const sids = rows.map(x => x && x.id).filter(Boolean);
      if (sids.length) items = await saleItemsMap(sids);
    }
  } catch (e) { err = e.message || 'تعذر تحميل الحركة'; }
  const sum = rows.reduce((a, x) => a + Math.abs(num(x.total) || 0), 0);
  const FB = freshBits(fr);
  const stale = FB.stale;
  const staleBar = FB.bar;
  const freshLine = FB.line ? `<div class="fline on-dark">${esc(FB.line)}</div>` : '';
  const listRows = rows.map(x => {
    const inv = invNo(x);
    const emp = staff[x.employee_id] || '';
    const cnm = x.customer_id ? (cust[x.customer_id] || 'عميل') : '';
    const when = dtW(x.sold_at);
    if (f === 'returns') {
      const its = items[String(x.id)] || [];
      const n = its.length;
      const names = its.slice(0, 2).map(i => shortName(i.name)).filter(Boolean);
      const l2 = [when];
      if (emp) l2.push(emp);
      const l3 = n ? (fmt(n) + ' صنف' + (names.length ? ' · ' + names.join('، ') + (n > 2 ? ' +' + fmt(n - 2) : '') : '')) : 'الأصناف مش متاحة';
      return `<div class="row" data-ret="${esc(String(x.id || ''))}"><div class="ic" style="background:#FBEAEA">${sv('file')}</div>
        <div class="rt"><b>مرتجع${inv ? ' ' + esc(inv) : ''}</b>
          <span>${esc(l2.join(' · '))}</span>
          <span style="display:block;color:${n ? '#8B2B2B' : '#9AA8A1'};font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l3)}</span>
        </div>
        <div class="rv"><span class="num">−${money(Math.abs(num(x.total) || 0))}</span></div></div>`;
    }
    const title = f === 'order' ? (cnm || 'عميل') : (inv ? 'فاتورة ' + inv : 'فاتورة');
    const bits = [];
    if (inv && f === 'order') bits.push('فاتورة ' + inv);
    bits.push(when);
    if (emp) bits.push(emp);
    if (cnm && f !== 'order') bits.push(cnm);
    if (num(x.discount) > 0) bits.push('خصم ' + money(num(x.discount)));
    return row(f === 'order' ? 'users' : 'file', f === 'order' ? '#E8EFF3' : '#E7F0EB', title, bits.join(' · '), `<div class="rv"><span class="num">${money2(num(x.total) || 0)}</span></div>`);
  }).join('');
  const head = f === 'returns'
    ? (fmt(rows.length) + ' مرتجع · مرتجع بقيمة ' + money2(sum))
    : (fmt(rows.length) + ' فاتورة');
  const emptyTxt = f === 'order' ? 'مفيش أوردرات باسم عميل في الفترة دي' : (f === 'returns' ? 'مفيش مرتجعات في الفترة دي' : 'مفيش فواتير في الفترة دي');
  root().innerHTML = `<div class="sc">${shd('الحسابات', 'الخزنة والحركة')}
    ${staleBar}
    <div class="hero" style="margin-top:12px;height:auto;min-height:150px;padding-bottom:12px"><div class="sheen"></div><div class="edge"></div>
      <div class="hin" style="padding-bottom:14px">
        <div class="hrow"><div class="hlbl">الخزنة</div><div class="hmore" data-go="reports">تقرير${chev}</div></div>
        <div class="hval"><b class="val">${money2(bal && num(bal.balance) !== null ? bal.balance : null)}</b><s>ج.م</s>${stale ? '<span class="stalechip dark">⏱ مش لحظي</span>' : ''}</div>
        <div style="font-size:9.5px;font-weight:600;color:rgba(247,241,230,.62);margin-top:-2px">${bal && bal.baselineAt ? 'الكاش المتاح = رصيد آخر مطابقة (' + hhmm(bal.baselineAt) + ') + الحركة بعدها' : 'كاش الوردية المفتوحة' + (shf && shf.shiftOpenedAt ? ' من ' + hhmm(shf.shiftOpenedAt) : '')}</div>
        ${freshLine}
        <div class="eq" style="margin-top:auto"><div><i>فواتير الوردية</i><b>${shf && shf.shiftInvoices !== null ? fmt(shf.shiftInvoices) : '—'}</b></div><div><i>مبيعات الوردية</i><b>${shf && shf.shiftSales !== null ? money2(shf.shiftSales) : '—'}</b></div><div><i>آخر حركة</i><b>${(bal && bal.lastAt && (!bal.baselineAt || afterBase(bal))) ? dtW(bal.lastAt).split(' · ').pop() : '—'}</b></div></div>
      </div></div>
    ${chips('accounts', [['sales', 'كل المبيعات'], ['returns', 'المرتجعات'], ['order', 'الأوردر']], f)}
    ${cash && cash.forbidden ? `<div class="c" style="margin-top:12px;padding:14px;text-align:center"><div style="font-size:12px;font-weight:800">مش مسموح لك تشوف أرقام الفرع ده</div></div>` : ''}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${rows.length ? card(`<div class="lbl2">${f === 'returns' ? 'مرتجعات' : (f === 'order' ? 'أوردرات باسم عميل' : 'كل المبيعات')} · ${head}</div><div class="rows">${listRows}</div>`) : card(`<div class="lbl2">${emptyTxt}</div>`)}
    ${card(`<div class="lbl2">تفصيل المعروض</div><div class="split"><div><i>${f === 'returns' ? 'مرتجعات' : 'فواتير'}</i><b>${fmt(rows.length)}</b></div><div><i>${f === 'returns' ? 'القيمة' : 'المجموع'}</i><b>${f === 'returns' ? '−' + money2(sum) : money2(sum)}</b></div><div><i>المتوسط</i><b>${rows.length ? money2(sum / rows.length) : '—'}</b></div></div>`)}
  </div>${nav(1)}`;
  bindUI();
  if (f === 'returns') {
    document.querySelectorAll('[data-ret]').forEach(el => {
      el.onclick = () => {
        const id = el.getAttribute('data-ret');
        const x = rows.filter(r => String(r.id) === String(id))[0];
        if (x) openRetSheet(x, items[String(id)] || [], staff[x.employee_id] || '');
      };
    });
  }
}

/* ---------- الأعلى مبيعًا ---------- */
/* v0.49: مبيعات الموظفين من v_team_sales_monthly (صف لكل موظف/شهر) —
   طلب واحد للفترة، وجمع الشهور في الكلاينت (١٢ صف لكل موظف بالكتير). مفيش سحب فواتير. */
async function empSalesByPeriod(per) {
  const R = custPerRange(per);
  const ck = 'empPerV:' + R.from + ':' + R.to;
  const c = S.cache[ck];
  if (c && Date.now() - c.at < 300000) return { map: c.map, label: R.label };
  const sel = 'month,employee_id,employee_name,total_sales,invoices';
  const build = (page) => {
    const p = { limit: 1000, offset: page * 1000, order: 'month.desc', select: sel, branch_id: 'eq.' + CFG.branch };
    if (R.from === R.to) { p.month = 'eq.' + R.from + '-01'; }
    else { p.month = 'gte.' + R.from + '-01'; p['month.lte'] = R.to + '-01'; }
    return many('v_team_sales_monthly', p);
  };
  const byEmp = {};
  for (let page = 0; page < 3; page++) {
    const rows = await build(page);
    (rows || []).forEach(r => {
      const k = String((r && r.employee_id) || '');
      if (!k) return;
      const o = byEmp[k] || (byEmp[k] = { total: 0, invoices: 0, name: '' });
      o.total += num(r.total_sales) || 0;
      o.invoices += num(r.invoices) || 0;
      if (!o.name && r.employee_name) o.name = r.employee_name;
    });
    if (!rows || rows.length < 1000) break;
  }
  S.cache[ck] = { at: Date.now(), map: byEmp };
  return { map: byEmp, label: R.label };
}
function perChipsHtml(per, key) {
  const isPick = per !== 'year' && per !== 'cur' && per !== 'prev';
  const chips = [['year', 'السنة كلها'], ['cur', 'الشهر ده'], ['prev', 'الشهر اللي فات'], ['pick', 'اختار شهر']];
  const months = [];
  const now = new Date();
  let y = now.getFullYear(), m = now.getMonth() + 1;
  for (let i = 0; i < 24; i++) {
    months.push([y + '-' + String(m).padStart(2, '0'), MONTHS[m - 1] + ' ' + y]);
    m--; if (m === 0) { m = 12; y--; }
    if (y < 2025) break;
  }
  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:7px">${chips.map(o => `<div class="chip${(per === o[0] || (o[0] === 'pick' && isPick)) ? ' on' : ''}" style="justify-content:center" data-chip="${key}" data-val="${o[0]}">${esc(o[1])}</div>`).join('')}</div>` +
    ((per === 'pick' || isPick) ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:8px">${months.map(mc => `<div class="chip${per === mc[0] ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10px" data-chip="${key}" data-val="${mc[0]}">${esc(mc[1])}</div>`).join('')}</div>` : '');
}
async function topScreen() {
  let per = (S.ui && S.ui.topPer) || 'year';
  if (per === 'pick') { const n0 = new Date(); per = n0.getFullYear() + '-' + String(n0.getMonth() + 1).padStart(2, '0'); }
  root().innerHTML = `<div class="sc">${shd('الأعلى مبيعًا', 'ترتيب الفريق')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '', label = custPerRange(per).label;
  try {
    const r = await empSalesByPeriod(per);
    label = r.label;
    const byEmp = r.map;
    const emps = await many('employees', Object.assign({ limit: 100, select: 'id,name_ar,code,job_title,in_leaderboard' }, B()));
    const known = {};
    emps.forEach(e => { known[String(e.id)] = e; });
    const list = Object.keys(byEmp).map(id => {
      const e = known[String(id)];
      const v = byEmp[id];
      return { name: (e && e.name_ar) || v.name || 'موظف', flag: e ? e.in_leaderboard : null, total: v.total };
    }).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
    rows = list.map((x, i) => ({ rank: i + 1, name: x.name, total: x.total }));
  } catch (e) {
    const m = String((e && (e.message || e.code)) || '');
    err = /does not exist|Could not find|PGRST20|schema cache|relation/i.test(m)
      ? 'ترتيب الفريق لسه مش متاح — البيانات بتتجهز على السيرفر.'
      : (e.message || 'تعذر تحميل الترتيب');
  }
  const p1 = rows[0], p2 = rows[1], p3 = rows[2], rest = rows.slice(3);
  const perWord = (per === 'cur' || (per !== 'year' && per !== 'prev')) ? 'الشهر' : (per === 'prev' ? 'الشهر' : 'السنة');
  const pod = (r, cls) => r ? `<div class="stg ${cls}"><div class="pav" style="background:${cls === 'p1' ? '#D6E4DC' : '#E7F0EB'}"><span class="rk">${r.rank}</span>${esc(initials(r.name))}</div><div class="nm">${esc(cleanName(r.name) || '—')}</div><div class="base"><b class="val">${money(r.total)}</b></div></div>` : `<div class="stg ${cls}"></div>`;
  root().innerHTML = `<div class="sc">${shd('الأعلى مبيعًا', 'ترتيب الفريق · ' + label, rows.length ? rows.length + ' موظف' : '')}
    <div class="lbl2" style="margin-top:12px">الفترة</div>
    ${perChipsHtml(per, 'topPer')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${!rows.length && !err ? card(`<div class="lbl2">مفيش مبيعات مسجلة على موظفين في الفترة دي</div>`) : ''}
    ${rows.length ? card(`<div class="stage">${pod(p2, 'p2')}${pod(p1, 'p1')}${pod(p3, 'p3')}</div>`) : ''}
    ${rest.length ? card(`<div class="rows">` + rest.map(x => `<div class="row"><div class="rk2">${x.rank}</div><div class="rt"><b>${esc(x.name || '—')}</b><span>مبيعات ${perWord}</span></div><div class="rv val">${money(x.total)}</div></div>`).join('') + `</div>`) : ''}
  </div>${nav(4)}`;
  bindUI();
}

/* ---------- العملاء ---------- */
/* v0.49: العملاء بفترة مختارة — كل الأرقام (مبيعات + عدد فواتير) لنفس الفترة.
   المصدر v_top_customers (صف لكل عميل/شهر)، وبنجمّع الشهور في الكلاينت للسنة الكاملة. */
function custPerRange(per) {
  const now = new Date();
  const ym = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const lbl = (m) => MONTHS[Number(String(m).slice(5, 7)) - 1] + ' ' + String(m).slice(0, 4);
  if (per === 'year') return { from: now.getFullYear() + '-01', to: ym(now), label: 'السنة ' + now.getFullYear() };
  if (per === 'prev') { const d = new Date(now.getFullYear(), now.getMonth() - 1, 1); return { from: ym(d), to: ym(d), label: lbl(ym(d)) }; }
  if (per === 'cur') return { from: ym(now), to: ym(now), label: lbl(ym(now)) };
  return { from: per, to: per, label: lbl(per) };
}
async function custAgg(per, q) {
  const M = custPerRange(per);
  const out = {};
  /* التجميع على customer_id بس — الاسم ممكن يتكرر (٤٢٠ صف في الـview اسمهم متطابق مع عميل تاني) */
  const sel = 'month,customer_id,name_ar,total_sales,invoices';
  const build = (page) => {
    const p = { limit: 1000, offset: page * 1000, order: 'month.desc', select: sel };
    p.month = (M.from === M.to) ? 'eq.' + M.from + '-01' : 'gte.' + M.from + '-01';
    if (q) p.name_ar = 'ilike.*' + q + '*';
    return many('v_top_customers', p);
  };
  for (let page = 0; page < 6; page++) {
    const rows = await build(page);
    (rows || []).forEach(r => {
      const k = String((r && r.customer_id) || '');
      if (!k) return;
      const o = out[k] || (out[k] = { id: k, name: r.name_ar || '', phone: '', total: 0, invoices: 0 });
      o.total += num(r.total_sales) || 0;
      o.invoices += num(r.invoices) || 0;
      if (!o.name && r.name_ar) o.name = r.name_ar;
    });
    if (!rows || rows.length < 1000) break;
  }
  const list = Object.keys(out).map(k => out[k]).sort((a, b) => b.total - a.total);
  /* التليفون في الـview فاضي في كل الصفوف — بنجيبه من customers بالـid */
  const ids = list.slice(0, 40).map(x => x.id);
  if (ids.length) {
    try {
      const cs = await many('customers', { limit: 200, select: 'id,name_ar,phone', id: 'in.(' + ids.join(',') + ')' });
      const m = {};
      (cs || []).forEach(c => { if (c && c.id) m[String(c.id)] = c; });
      list.forEach(x => {
        const c = m[String(x.id)];
        if (!c) return;
        if (c.phone) x.phone = c.phone;
        if (c.name_ar) x.name = c.name_ar;
      });
    } catch (e) {}
  }
  return { list: list, label: M.label };
}
async function customersScreen() {
  const q = (S.ui && S.ui.custQ) || '';
  let per = (S.ui && S.ui.custPer) || 'year';
  if (per === 'pick') { const n0 = new Date(); per = n0.getFullYear() + '-' + String(n0.getMonth() + 1).padStart(2, '0'); }
  root().innerHTML = `<div class="sc">${shd('العملاء', 'كل عملاء الفرع')}<div class="loading">بيحمّل…</div></div>${nav(3)}`;
  bindUI();
  let agg = [], err = '', total = null, label = custPerRange(per).label, none = false;
  try {
    const r = await custAgg(per, q);
    agg = r.list; label = r.label;
    if (!q) total = await countOf('customers', {});
    if (q && !agg.length) {
      const cs = await many('customers', { limit: 30, order: 'name_ar.asc', select: 'id,name_ar,phone,balance,is_credit', name_ar: 'ilike.*' + q + '*' });
      agg = (cs || []).filter(c => String((c && c.name_ar) || '').indexOf(q) > -1)
        .map(c => ({ id: c.id, name: c.name_ar, phone: c.phone, total: 0, invoices: 0, none: true }));
      none = agg.length > 0;
    }
  } catch (e) { err = e.message || 'تعذر تحميل العملاء'; }
  const shown = agg.slice(0, 30);
  const sum = agg.reduce((a, x) => a + x.total, 0);
  const monthChips = [];
  {
    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth() + 1;
    for (let i = 0; i < 24; i++) {
      const key = y + '-' + String(m).padStart(2, '0');
      monthChips.push([key, MONTHS[m - 1] + ' ' + y]);
      m--; if (m === 0) { m = 12; y--; }
      if (y < 2025) break;
    }
  }
  const isPick = per !== 'year' && per !== 'cur' && per !== 'prev';
  root().innerHTML = `<div class="sc">${shd('العملاء', 'كل عملاء الفرع', total === null ? '' : fmt(total) + ' عميل')}
    ${srchInput('دوّر باسم العميل…', 'custQ', q)}
    <div class="lbl2" style="margin-top:12px">الفترة · ${esc(label)}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:7px">${[['year', 'السنة كلها'], ['cur', 'الشهر ده'], ['prev', 'الشهر اللي فات'], ['pick', 'اختار شهر']].map(o => `<div class="chip${(per === o[0] || (o[0] === 'pick' && isPick)) ? ' on' : ''}" style="justify-content:center" data-chip="custPer" data-val="${o[0]}">${esc(o[1])}</div>`).join('')}</div>
    ${(per === 'pick' || isPick) ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:8px">${monthChips.map(mc => `<div class="chip${per === mc[0] ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10px" data-chip="custPer" data-val="${mc[0]}">${esc(mc[1])}</div>`).join('')}</div>` : ''}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${shown.length ? card(`<div class="lbl2">${q ? 'نتيجة البحث' : 'الأعلى مبيعًا'}${shown.length > 1 ? ' · ' + fmt(shown.length) + ' عميل' : ''} · ${esc(label)}</div><div class="rows">` + shown.map(x => {
      const nm = cleanName(x.name) || x.phone || '—';
      const sub = [];
      if (x.phone) sub.push(x.phone);
      sub.push(x.none ? 'مفيش مبيعات في الفترة دي' : fmt(x.invoices) + ' فاتورة');
      return row('user', '#E7F0EB', nm, sub.join(' · '), `<div class="rv val">${x.none ? '—' : money2(x.total)}</div>`);
    }).join('') + `</div>`) : card(`<div class="lbl2">${q ? 'مفيش عميل بالاسم ده' : 'مفيش مبيعات في الفترة دي'}</div>`)}
    ${shown.length && !q ? card(`<div class="lbl2">إجمالي الفترة</div><div class="split"><div><i>عملاء</i><b>${fmt(agg.length)}</b></div><div><i>فواتير</i><b>${fmt(agg.reduce((a, x) => a + x.invoices, 0))}</b></div><div><i>المبيعات</i><b>${money2(sum)}</b></div></div>`) : ''}
  </div>${nav(3)}`;
  bindUI();
}

/* ---------- الأصناف ---------- */
/* v0.75: صفحة الأصناف بقت بترقيم (٣٠ في الصفحة) وبورّي الرصيد من item_stock */
async function itemsScreen() {
  const q = (S.ui && S.ui.itemQ) || '';
  if ((S.ui.itemOffQ || '') !== q) { S.ui.itemOff = 0; S.ui.itemOffQ = q; }
  const off = Math.max(0, Math.floor(num(S.ui && S.ui.itemOff) || 0));
  root().innerHTML = `<div class="sc">${shd('الأصناف', 'الأرصدة والأسعار')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '', total = null, mx = null;
  try {
    const r = await Promise.all([
      rpcJ('rpc_items_page', { p_query: q, p_limit: 30, p_offset: off }),
      many('items', { limit: 1, order: 'public_price.desc', select: 'public_price' })
    ]);
    const j = r[0] || {};
    rows = (j.items || []).filter(Boolean);
    total = num(j.count);
    mx = r[1][0] ? num(r[1][0].public_price) : null;
  } catch (e) { err = e.message || 'تعذر تحميل الأصناف'; }
  const rangeTxt = (total !== null && total > 30) ? ` · من ${fmt(off + 1)} لـ ${fmt(Math.min(off + 30, total))}` : '';
  const zeroN = rows.filter(x => (num(x.qty) || 0) <= 0).length;
  root().innerHTML = `<div class="sc">${shd('الأصناف', 'الأرصدة والأسعار', total === null ? '' : fmt(total) + ' صنف')}
    ${srchInput('دوّر على صنف…', 'itemQ', q)}
    ${stats([['الأصناف', total === null ? '—' : fmt(total), 'في الكتالوج'], ['أعلى سعر', mx === null ? '—' : money2(mx), 'ج.م'], ['رصيدها صفر', rows.length ? fmt(zeroN) : '—', 'في الصفحة دي']])}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    <div class="note">ترتيب بأحدث تعديل · الرصيد من مخزون الفرع${rangeTxt}. أصناف كتير اسمها ناقص في الداتا (فاصلة/نقطة) — بتظهر بكود الصنف.</div>
    ${rows.length ? card(`<div class="rows">` + rows.map(x => {
      const qy = num(x.qty);
      const rgt = `<div style="text-align:left"><div class="rv val">${x.price !== null && x.price !== undefined ? money2(x.price) : '—'}</div><div style="font-size:9.5px;font-weight:800;color:${(qy || 0) > 0 ? '#1E5E4A' : '#8B2B2B'}">رصيد ${qy === null ? '—' : qty(qy)}</div></div>`;
      return row('box', (qy || 0) > 0 ? '#E7F0EB' : '#FBEAEA', cleanName(x.name, x.name_en) || ('كود ' + (x.code || '—')), [x.category || '', x.code || ''].filter(Boolean).join(' · '), rgt);
    }).join('') + `</div>`) : card(`<div class="lbl2">مفيش نتايج</div>`)}
    ${(total !== null && total > 30) ? `<div style="display:flex;align-items:center;gap:8px;margin-top:12px">
      <div class="btn ghost" id="itemPrev" style="flex:1;justify-content:center;${off <= 0 ? 'opacity:.45;pointer-events:none' : ''}">السابق</div>
      <div class="lbl2" style="text-align:center;min-width:90px">صفحة ${fmt(Math.floor(off / 30) + 1)} من ${fmt(Math.ceil(total / 30))}</div>
      <div class="btn ghost" id="itemNext" style="flex:1;justify-content:center;${off + 30 >= total ? 'opacity:.45;pointer-events:none' : ''}">التالي</div>
    </div>` : ''}
  </div>${nav(4)}`;
  bindUI();
  const pv = document.getElementById('itemPrev'), nx = document.getElementById('itemNext');
  if (pv) pv.onclick = () => { if (off > 0) { S.ui.itemOff = Math.max(0, off - 30); itemsScreen(); } };
  if (nx) nx.onclick = () => { if (total === null || off + 30 < total) { S.ui.itemOff = off + 30; itemsScreen(); } };
}

/* ---------- الموظفين ---------- */
async function staffScreen() {
  root().innerHTML = `<div class="sc">${shd('الموظفين', 'الفريق والورديات')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '', open = null;
  try {
    const r = await Promise.all([many('employees', Object.assign({ limit: 60, order: 'name_ar.asc', select: 'name_ar,job_title,phone,is_active' }, B())), countOf('shifts', Object.assign({ status: 'eq.open' }, B()))]);
    rows = r[0]; open = r[1];
  } catch (e) { err = e.message || 'تعذر تحميل الفريق'; }
  const tones = ['#E7F0EB', '#F6EFD9', '#E8EFF3', '#F3EDE0'];
  root().innerHTML = `<div class="sc">${shd('الموظفين', 'الفريق والورديات', rows.length ? fmt(rows.length) + ' موظف' : '')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${rows.length ? card(`<div class="grid">` + rows.map((x, i) => `<div class="tl"><div class="tav" style="background:${tones[i % 4]}">${esc(initials(x.name_ar))}</div><div class="tn">${esc(cleanName(x.name_ar) || '—')}</div></div>`).join('') + `</div>`) : ''}
    ${card(`<div class="rows">
      ${row('shield', '#F6EFD9', 'صلاحيات المستخدم', 'مين يشوف إيه', `<svg class="ch" viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>`).replace('<div class="row">', '<div class="row" data-go="permissions">')}
      ${row('clock', '#E7F0EB', 'الوردية الحالية', open === null ? 'مفيش بيانات' : fmt(open) + ' وردية مفتوحة', `<div class="rv">${open === null ? '—' : (open > 0 ? 'مفتوحة' : 'مقفولة')}</div>`).replace('<div class="row">', '<div class="row" data-go="shifts">')}
    </div>`)}
    ${card(`<div class="rows">` + rows.map(x => row('user', '#E8EFF3', cleanName(x.name_ar) || '—', [x.job_title || '', x.is_active === false ? 'موقوف' : ''].filter(Boolean).join(' · '), `<div class="rv">${esc(x.phone || '—')}</div>`)).join('') + `</div>`)}
  </div>${nav(4)}`;
  bindUI();
}

/* ---------- العلاج الشهري ---------- */
/* تليفون العميل: 201221294046 → 0122 129 4046 */
function mtPhone(v) {
  let d = String(v || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.length === 12 && d.indexOf('20') === 0) d = '0' + d.slice(2);
  else if (d.length === 10 && d.charAt(0) === '1') d = '0' + d;
  const t = d.length === 11 ? d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7) : d;
  /* عزل اتجاهي: الأرقام تظهر صح جوه نص عربي */
  return '\u2066' + t + '\u2069';
}
const mtTimes = (t) => {
  if (Array.isArray(t)) return t.filter(Boolean);
  if (!t) return [];
  return String(t).replace(/^\{|\}$/g, '').split(',').map(x => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
};
const mtD = (v) => { const n = num(v); return n === null ? null : Math.round(n); };
const mtLeft = (v) => { const n = mtD(v); if (n === null) return '—'; if (n <= 0) return n === 0 ? 'متأخر' : 'متأخر ' + fmt(Math.abs(n)) + ' يوم'; return 'باقي ' + fmt(n) + ' يوم'; };
const mtLeftStyle = (v) => { const n = mtD(v); if (n === null) return ''; if (n <= 0) return 'color:#8B2B2B;font-weight:800'; if (n <= 7) return 'color:#8A6A1F;font-weight:800'; return ''; };
/* ===== v0.52: التعديل بيبان فورًا =====
   أي تعديل أو مسح بيتسجل هنا (أوفرلاي محلي) وبيظهر في الشاشة على طول،
   وبيفضل لحد ما صف الشيت يطابق اللي اتكتب أو ١٥ دقيقة — بعدها الشيت هو الحكم. */
const MTF = ['item_name', 'remaining', 'qty_received', 'renewal_days', 'dose_per_time', 'treatment_type', 'is_active'];
const MTO = {
  key: 'idc:mtOver',
  all() { try { return JSON.parse(localStorage.getItem(this.key) || '{}'); } catch (e) { return {}; } },
  save(o) { try { localStorage.setItem(this.key, JSON.stringify(o)); } catch (e) {} },
  get(k) { return this.all()[String(k)] || null; },
  set(k, patch) { const o = this.all(); o[String(k)] = Object.assign({ at: Date.now() }, o[String(k)] || {}, patch); this.save(o); },
  drop(k) { const o = this.all(); delete o[String(k)]; this.save(o); },
  clear() { try { localStorage.removeItem(this.key); } catch (e) {} }
};
const mtSameVal = (f, a, b) => f === 'is_active'
  ? ((a !== false) === (b !== false))
  : (typeof b === 'number' ? num(a) === b : String(a == null ? '' : a) === String(b));
/* الخطط: بندوّس الأوفرلاي فوق صف السيرفر، والصف المتمسوح بيتخبى لحد ما الشيت يأكّد */
function mtOverPlans(rows) {
  const o = MTO.all(); const now = Date.now(); let dirty = false; const out = [];
  (rows || []).forEach(r => {
    const k = String(r.legacy_id || r.id || ''); const p = o[k];
    if (!p) { out.push(r); return; }
    const stale = (now - (p.at || 0)) > 15 * 60000;
    const settled = p.del ? (r.is_active === false) : MTF.every(f => p[f] === undefined || mtSameVal(f, r[f], p[f]));
    if (settled || stale) { delete o[k]; dirty = true; out.push(r); return; }
    if (p.del) return;
    out.push(Object.assign({}, r, p));
  });
  if (dirty) MTO.save(o);
  return out;
}
/* بيانات العميل (الاسم) */
function mtOverPats(pats) {
  const o = MTO.all(); const now = Date.now(); let dirty = false;
  const out = (pats || []).map(p => {
    const k = 'p:' + p.phone; const v = o[k];
    if (!v || !v.name) return p;
    if (String(v.name) === String(p.name) || (now - (v.at || 0)) > 15 * 60000) { delete o[k]; dirty = true; return p; }
    return Object.assign({}, p, { name: v.name });
  });
  if (dirty) MTO.save(o);
  return out;
}
/* أيام التجديد من الباقي — نفس معادلة الشيت: الباقي ÷ (الجرعة × عدد الجرعات في اليوم) */
function mtDays(rem, dose, times) {
  const r = num(rem); if (r === null) return null;
  const d = Math.max(num(dose) === null ? 1 : num(dose), 1) * Math.max(mtTimes(times).length, 1);
  return Math.floor(r / d);
}

function mtKey() { return 'mt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8); }
/* كل الكتابة من هنا — rpc_mt_enqueue بس، ومفيش لمس للجداول */
async function mtSend(action, payload, key) {
  if (!canEdit('monthly')) { const e = new Error('forbidden'); e.code = 'forbidden'; throw e; }
  const k = key || mtKey();
  /* v0.52: أسماء باراميترات الدالة الحقيقية هي (p_action, p_payload, p_key) —
     الأشكال القديمة كانت بتترفض من السيرفر قبل ما توصل للدالة، فمكنش أي حفظ بيتم. */
  const r = await rpcTry('rpc_mt_enqueue', [
    { p_action: action, p_payload: payload, p_key: k },
    { p_action: action, p_payload: payload, p_key: k, p_row_ref: null },
    { p_action: action, p_payload: payload, p_idempotency_key: k }
  ]);
  if (!r || !r.ok) {
    const d = (r && r.data) || {};
    const c = (d && (d.error || d.message)) || ('http_' + ((r && r.status) || 0));
    const e = new Error(c); e.code = c; e.data = d; throw e;
  }
  return r.data;
}
/* بعد أي كتابة: العميل يتحسب «بيتحفظ» لحد ما الـoutbox يفضى */
function mtMark(phone, snap) {
  S.ui.mtPend = S.ui.mtPend || {};
  S.ui.mtPend[String(phone || '')] = { at: Date.now(), rows: snap || {} };
  mtPoll(true);
}
function mtPoll(start) {
  if (S.ui.mtTimer) { clearTimeout(S.ui.mtTimer); S.ui.mtTimer = null; }
  const tick = () => {
    const pend = S.ui.mtPend || {};
    const keys = Object.keys(pend);
    if (!keys.length) return;
    const oldest = Math.min.apply(null, keys.map(k => (pend[k] && pend[k].at) || 0));
    if (Date.now() - oldest > 60000) { S.ui.mtPend = {}; if (S.screen === 'monthly') go('monthly'); return; }
    if (S.screen === 'monthly') go('monthly');
    S.ui.mtTimer = setTimeout(tick, 8000);
  };
  if (start) S.ui.mtTimer = setTimeout(tick, 5000);
}
function mtSheetWrap(id, head, sub, body) {
  const w = document.createElement('div');
  w.id = id;
  w.innerHTML = `<div class="scrim" data-mtx="1"></div><div class="sheet" style="max-height:92vh;overflow-y:auto">
    <div class="grab"></div>
    <div class="st"><div><b>${esc(head)}</b><s>${esc(sub)}</s></div><div class="x" data-mtx="1">${xI}</div></div>
    ${body}</div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById(id); if (x) x.remove(); };
  document.querySelectorAll('[data-mtx]').forEach(el => { el.onclick = close; });
  return close;
}
/* زرار النواقص: «بيتحفظ» لحد ما صف الـoutbox يخلص، وبعد 60 ثانية بيقول للحق */
function mtShortagePoll(btn) {
  let tries = 0;
  const tick = async () => {
    tries++;
    let n = 1;
    try { n = (await many('v_mt_outbox_open', { limit: 1000, select: '*' }) || []).length; } catch (e) { n = 1; }
    if (!n) { btn.textContent = 'اتضاف للنواقص'; btn.style.opacity = '.75'; return; }
    /* v0.65: الشيت بياخد الطلب في ~٨٥ ثانية (مقاس من mt_outbox)، فالانتظار بقى أطول والرسالة أوضح */
    if (tries >= 20) { btn.textContent = 'اتسجل في الطابور'; btn.style.opacity = '.75'; sheetErr('mtShErr', 'اتسجل في الطابور — الشيت بياخده خلال دقيقتين. تقدر تقفل الشاشة، مش محتاج تستنى.'); return; }
    setTimeout(tick, 8000);
  };
  setTimeout(tick, 5000);
}
/* استلام خطة — upsertPlan بباتش كامل (id = legacy_id) عشان مفيش حقل يتمسح */
/* v0.52: شيت الصنف — تعديل كامل + استلام + نواقص + مسح، وكله بيطلع للشيت */
function mtPlanSheet(plan, pat) {
  if (document.getElementById('mtWrap')) return;
  const pid = String(plan.legacy_id || plan.id || '');
  const ph = String((pat && pat.phone) || plan.phone || '');
  const nm = cleanName(pat && pat.name) || '';
  const can = canEdit('monthly');
  const cur = {
    item: plan.item_name || '',
    type: plan.treatment_type || '',
    times: mtTimes(plan.times).join(', '),
    dose: num(plan.dose_per_time),
    ren: num(plan.renewal_days),
    qty: num(plan.qty_received),
    rem: num(plan.remaining)
  };
  const left = mtD(plan.days_left);
  const editBtns = can ? `<div class="okbtn" id="mtSave">${checkI}حفظ التعديل</div>
    <div class="btn cream" id="mtPick" style="margin-top:9px">تسجيل استلام</div>
    <div class="btn cream" id="mtShort" style="margin-top:9px">أضف للنواقص</div>` : '';
  const delBtn = can ? `<div class="btn danger" id="mtDel" style="margin-top:9px">مسح الصنف</div>` : '';
  /* v0.66: إضافة صنف جديد لنفس العميل من جوه شاشته */
  const addMoreBtn = can ? `<div class="btn cream" id="mtAddMore" style="margin-top:9px">${sv('plus')}صنف جديد لنفس العميل</div>` : '';
  const close = mtSheetWrap('mtWrap', cur.item || '—', nm + ' · ' + mtPhone(ph), `
    <div style="margin-top:12px">${stats([['الباقي', cur.rem !== null ? fmt(cur.rem) : '—', 'علبة'], ['آخر استلام', cur.qty !== null ? fmt(cur.qty) : '—', ''], ['التجديد', left === null ? '—' : (left <= 0 ? 'متأخر' : fmt(left)), left !== null && left > 0 ? 'يوم' : '']])}</div>
    <div style="margin-top:10px;display:flex;align-items:center;gap:8px;background:#F6EFD9;border-radius:12px;padding:9px 11px">
      <span style="font-size:10.5px;font-weight:800;color:#6C7A74">رصيد فارما فلاي</span>
      <b id="mtStockV" style="font-size:12.5px;font-weight:900;color:#0F3D33">…</b>
      <span id="mtStockC" style="font-size:9.5px;font-weight:700;color:#8D9A94"></span>
      <span style="flex:1"></span>
      <span id="mtStockQ" style="width:22px;height:22px;border-radius:8px;background:#E7F0EB;color:#0F3D33;font-weight:900;font-size:11px;display:flex;align-items:center;justify-content:center;cursor:pointer">؟</span>
    </div>
    <div class="lbl2" style="margin-top:14px">تعديل الصنف</div>
    <div class="fld"><span>الصنف</span><input id="mtpItem" type="text" value="${esc(cur.item)}" maxlength="80"></div>
    <div class="fld" style="margin-top:10px"><span>النوع</span><input id="mtpType" type="text" value="${esc(cur.type)}" placeholder="اختياري" maxlength="20"></div>
    <div class="fld" style="margin-top:10px"><span>الجرعات</span><input id="mtpTimes" type="text" dir="ltr" value="${esc(cur.times)}" placeholder="09:00, 21:00" style="text-align:left" maxlength="40"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px">
      <div class="fld" style="min-width:0"><span>جرعة</span><input id="mtpDose" type="number" inputmode="decimal" dir="ltr" value="${cur.dose !== null ? cur.dose : 1}" style="text-align:left;min-width:0" min="0" step="0.5"></div>
      <div class="fld" style="min-width:0"><span>أيام التجديد</span><input id="mtpRen" type="number" inputmode="numeric" dir="ltr" value="${cur.ren !== null ? cur.ren : 30}" style="text-align:left;min-width:0" min="1" step="1"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px">
      <div class="fld" style="min-width:0"><span>المستلمة</span><input id="mtpQty" type="number" inputmode="numeric" dir="ltr" value="${cur.qty !== null ? cur.qty : 0}" style="text-align:left;min-width:0" min="0" step="1"></div>
      <div class="fld" style="min-width:0"><span>الباقي</span><input id="mtpRem" type="number" inputmode="numeric" dir="ltr" value="${cur.rem !== null ? cur.rem : 0}" style="text-align:left;min-width:0" min="0" step="1"></div>
    </div>
    <div class="hint" style="margin-top:7px">المستلمة = اللي وصل آخر مرة، والباقي = اللي فاضل مع العميل. المتبقي بيتحسب من الباقي ÷ (الجرعة × عدد الجرعات في اليوم).</div>
    <div class="terr" id="mtErr"></div>
    ${editBtns}
    <div id="mtShortBox" style="display:none;margin-top:12px;border-top:1px solid rgba(15,61,51,.10);padding-top:12px">
      <div class="fld"><span>الصنف</span><input id="mtShItem" type="text" value="${esc(cur.item)}" readonly style="color:#6C7A74"></div>
      <div class="fld" style="margin-top:10px"><span>الكمية</span><input id="mtShQty" type="number" inputmode="numeric" dir="ltr" value="1" style="text-align:left" min="1" step="1"></div>
      <div class="fld" style="margin-top:10px"><span>ملاحظات (اختياري)</span><input id="mtShNotes" type="text" placeholder="مثال: العميل مستعجل" maxlength="60"></div>
      <div class="hint" style="margin-top:7px">بيتسجل باسم ${esc(nm || '—')} · ${esc(mtPhone(ph))}</div>
      <div class="terr" id="mtShErr"></div>
      <div class="okbtn" id="mtShGo">${checkI}أضف</div>
    </div>
    ${addMoreBtn}
    ${delBtn}
    <div class="btn cream" data-mtx="1">إلغاء</div>`);
  const addMore = document.getElementById('mtAddMore');
  if (addMore) addMore.onclick = () => { close(); mtAddPlanSheet([{ phone: ph, name: nm }]); };
  /* v0.67: رصيد فارما فلاي — مطابقة بالاسم المطبَّع، ومفيش تخمين: مش متأكد = «—» + ربط بالكود */
  const stV = document.getElementById('mtStockV'), stC = document.getElementById('mtStockC'), stQ = document.getElementById('mtStockQ');
  const loadStock = async () => {
    if (!stV) return;
    stV.textContent = '…'; if (stC) stC.textContent = '';
    try {
      const r = await withTimeout(rpcJ('rpc_item_stock', { p_branch_id: CFG.branch, p_names: [cur.item] }), 15000);
      const row = (r && r.name !== undefined) ? r : null;
      if (row && row.qty !== null && row.qty !== undefined) {
        stV.textContent = qty(row.qty);
        if (stC) stC.textContent = 'كود ' + (row.code || '—') + (row.linked ? ' · مربوط' : '');
        if (stQ) stQ.style.display = 'none';
      } else {
        stV.textContent = '—';
        if (stC) stC.textContent = row ? (row.hits > 1 ? 'الاسم متكرر — اربطه بكود' : 'مش متطابق — اربطه بكود') : 'مش متاح';
        if (stQ) stQ.style.display = 'flex';
      }
    } catch (e) { stV.textContent = '—'; if (stC) stC.textContent = 'مقدرناش نجيب الرصيد'; if (stQ) stQ.style.display = 'flex'; }
  };
  loadStock();
  if (stQ) stQ.onclick = () => mtLinkSheet(cur.item, () => loadStock());
  const fv = (id) => String((document.getElementById(id) || {}).value || '').trim();
  const read = () => {
    const item = fv('mtpItem'), type = fv('mtpType'), times = mtTimes(fv('mtpTimes'));
    const dose = num(fv('mtpDose')), ren = num(fv('mtpRen')), q = num(fv('mtpQty')), rem = num(fv('mtpRem'));
    if (!item) return { err: 'اكتب اسم الصنف' };
    if (!times.length) return { err: 'اكتب ميعاد جرعة واحد على الأقل' };
    if (dose === null || dose <= 0) return { err: 'الجرعة لازم أكبر من صفر' };
    if (ren === null || ren <= 0) return { err: 'أيام التجديد لازم أكبر من صفر' };
    if (q === null || q < 0) return { err: 'الكمية المستلمة لازم رقم من صفر وطالع' };
    if (rem === null || rem < 0) return { err: 'الباقي لازم رقم من صفر وطالع' };
    return { item: item, type: type, times: times, dose: dose, ren: ren, qty: q, rem: rem };
  };
  const payloadOf = (v) => ({ id: pid, phone: ph, item: v.item, treatmentType: v.type, renewalDays: v.ren, dosePerTime: v.dose, times: v.times, qtyReceived: v.qty, remaining: v.rem });
  const overlayOf = (v) => ({ item_name: v.item, treatment_type: v.type, renewal_days: v.ren, dose_per_time: v.dose, qty_received: v.qty, remaining: v.rem, is_active: true, times: v.times, days_left: mtDays(v.rem, v.dose, v.times) });
  const push = async (v, msg) => {
    await mtSend('upsertPlan', payloadOf(v));
    MTO.set(pid, overlayOf(v));
    mtMark(ph, {});
    close();
    toast(msg);
    if (S.screen === 'monthly') go('monthly');
  };
  if (can) {
    document.getElementById('mtSave').onclick = async () => {
      sheetErr('mtErr', '');
      const v = read(); if (v.err) return sheetErr('mtErr', v.err);
      const same = v.item === cur.item && v.type === cur.type && v.times.join(', ') === cur.times
        && v.dose === (cur.dose === null ? 1 : cur.dose) && v.ren === (cur.ren === null ? 30 : cur.ren)
        && v.qty === (cur.qty === null ? 0 : cur.qty) && v.rem === (cur.rem === null ? 0 : cur.rem);
      if (same) { close(); return toast('مفيش تغيير'); }
      const b = document.getElementById('mtSave');
      b.classList.add('busy'); b.textContent = 'بيتحفظ…';
      try { await push(v, 'اتحفظ — بيطلع للشيت'); }
      catch (e) { b.classList.remove('busy'); b.innerHTML = checkI + 'حفظ التعديل'; sheetErr('mtErr', srvMsg(e)); }
    };
    document.getElementById('mtPick').onclick = () => {
      sheetErr('mtErr', '');
      const v = read(); if (v.err) return sheetErr('mtErr', v.err);
      const q = num(fv('mtpQty'));
      if (q === null || q < 0) return sheetErr('mtErr', 'اكتب الكمية المستلمة');
      const vv = Object.assign({}, v, { rem: q });
      confirmAsk('تسجيل استلام', v.item + ' — ' + (nm || '') + ' · ' + fmt(q) + ' علبة', 'أيوه، اتسلّم', false, async () => {
        await push(vv, 'اتسجل الاستلام');
      });
    };
    document.getElementById('mtShort').onclick = () => {
      const b = document.getElementById('mtShortBox');
      if (b) b.style.display = (b.style.display === 'none' || !b.style.display) ? 'block' : 'none';
    };
    const shGo = document.getElementById('mtShGo');
    shGo.onclick = async () => {
      sheetErr('mtShErr', '');
      const q = num((document.getElementById('mtShQty') || {}).value);
      const notes = String((document.getElementById('mtShNotes') || {}).value || '').trim();
      if (q === null || q <= 0) return sheetErr('mtShErr', 'اكتب كمية أكبر من صفر');
      shGo.classList.add('busy'); shGo.textContent = 'بيتحفظ…';
      try {
        const shNm = (pat && pat.name) || plan.name || '';
        /* v0.65: الملاحظات بتتعبى لوحدها — «علاج شهري · اسم العميل» + اللي يكتبه المستخدم */
        const autoNote = 'علاج شهري · ' + shNm + (notes ? ' · ' + notes : '');
        await mtSend('addShortage', { item: fv('mtpItem') || cur.item, qty: q, phone: ph, name: shNm, notes: autoNote });
        shGo.classList.remove('busy'); shGo.textContent = 'اتسجل — بيتحفظ في الشيت'; shGo.style.opacity = '.75';
        sheetErr('mtShErr', 'اتسجل في الطابور. الشيت بياخده خلال دقيقة ونص تقريبًا — تقدر تقفل الشاشة.');
        mtShortagePoll(shGo);
      } catch (e) {
        shGo.classList.remove('busy'); shGo.textContent = 'أضف'; shGo.style.opacity = '';
        sheetErr('mtShErr', srvMsg(e));
      }
    };
    document.getElementById('mtDel').onclick = () => {
      confirmAsk('مسح الصنف', (cur.item || '') + ' — ' + (nm || '') + ' · هيتشال من التطبيق ومن شيت العلاج الشهري', 'أيوه، امسح', true, async () => {
        await mtSend('removePlan', { id: pid, phone: ph });
        MTO.set(pid, { del: true });
        mtMark(ph, {});
        close();
        toast('اتمسح — بيتشال من الشيت');
        if (S.screen === 'monthly') go('monthly');
      });
    };
  }
}
/* عميل جديد — السيرفر مش بيدعم تعديل الاسم، فمفيش تعديل */
function mtPatientSheet() {
  if (document.getElementById('mtpWrap')) return;
  const close = mtSheetWrap('mtpWrap', 'عميل جديد', 'علاج شهري', `
    <div class="fld" style="margin-top:14px"><span>الاسم</span><input id="mtpName" type="text" value="" maxlength="60"></div>
    <div class="fld" style="margin-top:10px"><span>التليفون</span><input id="mtpPhone" type="tel" dir="ltr" inputmode="tel" value="" style="text-align:left" maxlength="20"></div>
    <div class="terr" id="mtpErr"></div>
    <div class="okbtn" id="mtpGo">${checkI}إضافة العميل</div>
    <div class="btn cream" data-mtx="1">إلغاء</div>`);
  const goB = document.getElementById('mtpGo');
  goB.onclick = async () => {
    sheetErr('mtpErr', '');
    const nm = String((document.getElementById('mtpName') || {}).value || '').trim();
    const ph = String((document.getElementById('mtpPhone') || {}).value || '').trim();
    if (!nm) return sheetErr('mtpErr', 'اكتب اسم العميل');
    if (ph.replace(/[^0-9]/g, '').length < 8) return sheetErr('mtpErr', 'اكتب رقم تليفون صحيح');
    goB.classList.add('busy'); goB.textContent = 'بيحفظ…';
    try {
      await mtSend('upsertPatient', { phone: ph, name: nm, monthly: true });
      mtMark(ph, {}); close(); toast('العميل اتضاف');
      if (S.screen === 'monthly') go('monthly');
    } catch (e) { goB.classList.remove('busy'); goB.innerHTML = checkI + 'إضافة العميل'; sheetErr('mtpErr', srvMsg(e)); }
  };
}
/* v0.52: بيانات العميل من الكارت — الاسم والتليفون وأصنافه.
   الاسم مقفول لحد ما سكربت الشيت يدعم تعديله (updatePatient) — عشان مفيش حقل بيوهم إنه بيحفظ وهو مش بيحفظ. */
const MT_NAME_EDIT = true;
function mtPatientEdit(pat) {
  if (document.getElementById('mpeWrap')) return;
  const ph = String((pat && pat.phone) || '');
  const nm = cleanName(pat && pat.name) || '';
  const plans = ((S.ui && S.ui.mtPlans) || []).filter(r => String(r.phone) === ph && r.is_active !== false);
  const list = plans.length
    ? `<div class="rows">` + plans.map(r => `<div class="row"><div class="ic" style="background:#F3EDE0">${sv('pill')}</div><div class="rt"><b>${esc(r.item_name || '—')}</b><span class="w2">${esc([mtTimes(r.times).join(' / '), num(r.dose_per_time) !== null ? 'جرعة ' + fmt(num(r.dose_per_time)) : '', num(r.remaining) !== null ? 'باقي ' + fmt(num(r.remaining)) : ''].filter(Boolean).join(' · '))}</span></div><div class="rv" style="${mtLeftStyle(r.days_left)}">${esc(mtLeft(r.days_left))}</div></div>`).join('') + `</div>`
    : `<div class="rows"><div class="row"><div class="ic" style="background:#F3EDE0">${sv('pill')}</div><div class="rt"><b>مفيش صنف نشط</b><span>العميل مسجل من غير خطة علاج</span></div><div class="rv mut">—</div></div></div>`;
  const close = mtSheetWrap('mpeWrap', 'بيانات العميل', mtPhone(ph), `
    <div class="fld" style="margin-top:14px;border-color:rgba(15,61,51,.30)"><span>الاسم</span><input id="mpeName" type="text" value="${esc(nm)}" maxlength="60"${MT_NAME_EDIT ? '' : ' disabled style="color:#6C7A74"'}><svg viewBox="0 0 24 24"><path d="M4.5 19.5h4L19 9l-4-4L4.5 15.5z"/><path d="M14.4 5.6l4 4"/></svg></div>
    <div class="hint" style="margin-top:7px">${MT_NAME_EDIT ? 'عدّل الاسم واضغط حفظ.' : 'تعديل الاسم مقفول.'}</div>
    <div class="fld" style="margin-top:10px"><span>التليفون</span><div class="v" dir="ltr" style="text-align:left">${esc(mtPhone(ph))}</div></div>
    <div class="hint" style="margin-top:7px">التليفون هو مفتاح العميل في الشيت وفي الأصناف وفي تطبيق العملاء — مش بيتغيّر من هنا.</div>

    <div class="lbl2" style="margin-top:14px">أصنافه (${fmt(plans.length)})</div>
    ${list}
    <div class="terr" id="mpeErr"></div>
    ${MT_NAME_EDIT ? '<div class="okbtn" id="mpeGo">' + checkI + 'حفظ الاسم</div>' : ''}
    <div class="btn cream" data-mtx="1">إغلاق</div>`);
  if (!MT_NAME_EDIT) return;
  const goB = document.getElementById('mpeGo');
  goB.onclick = async () => {
    sheetErr('mpeErr', '');
    const v = String((document.getElementById('mpeName') || {}).value || '').trim();
    if (!v) return sheetErr('mpeErr', 'اكتب اسم العميل');
    if (v === nm) { close(); return toast('مفيش تغيير'); }
    goB.classList.add('busy'); goB.textContent = 'بيتحفظ…';
    try {
      await mtSend('updatePatient', { phone: ph, name: v });
      MTO.set('p:' + ph, { name: v });
      mtMark(ph, {});
      close(); toast('الاسم اتحفظ — بيطلع للشيت');
      if (S.screen === 'monthly') go('monthly');
    } catch (e) { goB.classList.remove('busy'); goB.innerHTML = checkI + 'حفظ الاسم'; sheetErr('mpeErr', srvMsg(e)); }
  };
}

/* إضافة خطة */
function mtAddPlanSheet(pats) {
  if (document.getElementById('mtaWrap')) return;
  const list = (pats || []).slice();
  let sel = list.length === 1 ? String(list[0].phone) : '';
  const chips = list.map(p => `<div class="chip${String(p.phone) === sel ? ' on' : ''}" style="justify-content:center" data-mtap="${esc(p.phone)}">${esc(cleanName(p.name) || mtPhone(p.phone))}</div>`).join('');
  const close = mtSheetWrap('mtaWrap', 'خطة علاج جديدة', 'العميل والصنف والجرعات', `
    <div class="lbl2" style="margin-top:13px">العميل</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">${chips || '<div class="hint">مفيش عملاء — ضيف عميل الأول</div>'}</div>
    <div class="fld" style="margin-top:12px"><span>اسم الصنف</span><input id="mtaItem" type="text" placeholder="مثال: ATACAND PLUS 16/12.5 14T" maxlength="80"></div>
    <div class="fld" style="margin-top:10px"><span>النوع (اختياري)</span><input id="mtaType" type="text" placeholder="مضاد / مسكن" maxlength="20"></div>
    <div class="fld" style="margin-top:10px"><span>الجرعات</span><input id="mtaTimes" type="text" dir="ltr" placeholder="09:00, 14:00, 21:00" style="text-align:left" maxlength="40"></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:10px">
      <div class="fld" style="min-width:0"><span>جرعة</span><input id="mtaDose" type="number" inputmode="decimal" dir="ltr" value="1" style="text-align:left;min-width:0" min="0" step="0.5"></div>
      <div class="fld" style="min-width:0"><span>أيام التجديد</span><input id="mtaDays" type="number" inputmode="numeric" dir="ltr" placeholder="30" style="text-align:left;min-width:0" min="1" step="1"></div>
    </div>
    <div class="fld" style="margin-top:10px"><span>الكمية المستلمة</span><input id="mtaQty" type="number" inputmode="numeric" dir="ltr" placeholder="30" style="text-align:left" min="0" step="1"></div>
    <div class="terr" id="mtaErr"></div>
    <div class="okbtn" id="mtaGo">${checkI}إضافة الخطة</div>
    <div class="btn cream" data-mtx="1">إلغاء</div>`);
  document.querySelectorAll('[data-mtap]').forEach(el => {
    el.onclick = () => { document.querySelectorAll('[data-mtap]').forEach(o => o.classList.remove('on')); el.classList.add('on'); sel = el.getAttribute('data-mtap') || ''; };
  });
  const goB = document.getElementById('mtaGo');
  goB.onclick = async () => {
    sheetErr('mtaErr', '');
    const pat = list.filter(x => String(x.phone) === sel)[0];
    const item = String((document.getElementById('mtaItem') || {}).value || '').trim();
    const times = mtTimes((document.getElementById('mtaTimes') || {}).value);
    const dose = num((document.getElementById('mtaDose') || {}).value);
    const days = num((document.getElementById('mtaDays') || {}).value);
    const qty = num((document.getElementById('mtaQty') || {}).value);
    if (!pat) return sheetErr('mtaErr', 'اختار العميل');
    if (!item) return sheetErr('mtaErr', 'اكتب اسم الصنف');
    if (!times.length) return sheetErr('mtaErr', 'اكتب ميعاد جرعة واحد على الأقل');
    if (days === null || days <= 0) return sheetErr('mtaErr', 'أيام التجديد لازم أكبر من صفر');
    goB.classList.add('busy'); goB.textContent = 'بيحفظ…';
    try {
      const qv = qty === null ? 0 : qty;
      await mtSend('upsertPlan', { phone: String(pat.phone), item: item, treatmentType: String((document.getElementById('mtaType') || {}).value || '').trim(), dosePerTime: dose, times: times, renewalDays: days, qtyReceived: qv, remaining: qv });
      mtMark(pat.phone, {}); close(); toast('الخطة اتضافت');
      if (S.screen === 'monthly') go('monthly');
    } catch (e) { goB.classList.remove('busy'); goB.innerHTML = checkI + 'إضافة الخطة'; sheetErr('mtaErr', srvMsg(e)); }
  };
}
/* ربط صنف العلاج بكود صنف حقيقي — بعد الربط الرصيد بيبقى دقيق */
function mtLinkSheet(name, onDone) {
  if (document.getElementById('mtlWrap')) return;
  const close = mtSheetWrap('mtlWrap', 'ربط الصنف بكود', 'دور بالكود أو بالاسم واختار الصنف الصح', `
    <div class="fld" style="margin-top:12px"><span>بحث</span><input id="mtlQ" type="text" placeholder="كود أو اسم الصنف" maxlength="60"></div>
    <div class="okbtn" id="mtlGo" style="margin-top:10px">${checkI}دور</div>
    <div id="mtlList" style="margin-top:12px;display:grid;grid-template-columns:1fr;gap:6px"></div>
    <div class="terr" id="mtlErr"></div>
    <div class="btn cream" data-mtx="1">إلغاء</div>`);
  const q = document.getElementById('mtlQ');
  const run = async () => {
    const v = String((q || {}).value || '').trim();
    if (!v) return sheetErr('mtlErr', 'اكتب كود أو اسم');
    const list = document.getElementById('mtlList');
    list.innerHTML = '<div class="note2">بيدور…</div>';
    sheetErr('mtlErr', '');
    try {
      const rows = await many('items', Object.assign({ limit: 12, order: 'name_ar.asc', select: 'item_code,name_ar' }, B(), { or: '(item_code.ilike.*' + v + '*,name_ar.ilike.*' + v + '*)' })) || [];
      if (!rows.length) { list.innerHTML = '<div class="note2">مفيش نتايج</div>'; return; }
      list.innerHTML = rows.map(x => `<div class="chip" style="justify-content:space-between;font-size:10.5px;padding:0 12px" data-mtl="${esc(x.item_code || '')}"><span>${esc(cleanName(x.name_ar) || '—')}</span><b style="font-size:10px;opacity:.75">كود ${esc(x.item_code || '—')}</b></div>`).join('');
      list.querySelectorAll('[data-mtl]').forEach(el => { el.onclick = async () => {
        const code = el.getAttribute('data-mtl'); if (!code) return;
        try {
          const r = await withTimeout(rpcJ('rpc_item_link', { p_name: name, p_code: code }), 15000);
          if (r && r.error) throw new Error(r.error);
          close(); toast('اتربط بكود ' + code); if (onDone) onDone();
        } catch (e) { sheetErr('mtlErr', srvMsg(e)); }
      }; });
    } catch (e) { list.innerHTML = ''; sheetErr('mtlErr', srvMsg(e)); }
  };
  const goB = document.getElementById('mtlGo'); if (goB) goB.onclick = run;
  if (q) q.onkeydown = (e) => { if (e.key === 'Enter') run(); };
}

function bindMonthly() {
  const plans = (S.ui && S.ui.mtPlans) || [], pats = (S.ui && S.ui.mtPats) || [];
  const pBy = {}; pats.forEach(p => { pBy[String(p.phone)] = p; });
  document.querySelectorAll('[data-mtpl]').forEach(el => {
    el.onclick = () => {
      const id = el.getAttribute('data-mtpl');
      const pl = plans.filter(r => String(r.legacy_id || r.id) === id)[0];
      if (pl) mtPlanSheet(pl, pBy[String(pl.phone)] || { phone: pl.phone, name: pl.name });
    };
  });
  /* v0.52: الضغط على اسم العميل بيفتح بياناته */
  document.querySelectorAll('[data-mtpat]').forEach(el => {
    el.onclick = () => {
      const ph = el.getAttribute('data-mtpat') || '';
      mtPatientEdit(pBy[ph] || { phone: ph, name: '' });
    };
  });
  const ap = document.getElementById('mtAddPlan'); if (ap) ap.onclick = () => mtAddPlanSheet(pats);
  const ac = document.getElementById('mtAddPat'); if (ac) ac.onclick = () => mtPatientSheet();
}
async function monthlyScreen() {
  root().innerHTML = `<div class="sc">${shd('العلاج الشهري', 'متابعة الجرعات والتجديد')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let plans = [], pats = [], outbox = [], err = '';
  try {
    const r = await Promise.all([
      many('monthly_treatments', { limit: 1000, order: 'days_left.asc', select: 'legacy_id,phone,item_name,treatment_type,times,dose_per_time,qty_received,remaining,renewal_days,days_left,is_active', legacy_id: 'not.is.null' }),
      many('mt_patients', { limit: 500, order: 'name.asc', select: 'phone,name,monthly' }),
      many('v_mt_outbox_open', { limit: 1000, select: '*' })
    ]);
    plans = r[0] || []; pats = r[1] || []; outbox = r[2] || [];
  } catch (e) { err = e.message || 'تعذر تحميل العلاج الشهري'; }
  /* v0.52: اللي لسه في الطابور يبان فورًا من الأوفرلاي */
  plans = mtOverPlans(plans); pats = mtOverPats(pats);
  S.ui.mtPlans = plans; S.ui.mtPats = pats;
  const pend = S.ui.mtPend || {};
  /* الشارة تفضل لحد ما صف الخطة نفسه يتغير (أو 60 ثانية كحد أقصى) */
  Object.keys(pend).forEach(ph => {
    const rec = pend[ph] || {};
    const keys = Object.keys(rec.rows || {});
    const cur = plans.filter(r => String(r.phone) === ph);
    const changed = keys.some(k => {
      const c = cur.filter(r => String(r.legacy_id || r.id) === k)[0];
      return c && (String(c.remaining) !== String(rec.rows[k].remaining) || String(c.days_left) !== String(rec.rows[k].days_left));
    });
    const stale = (Date.now() - (rec.at || 0)) > 60000;
    if (changed || stale || (!keys.length && !outbox.length)) delete pend[ph];
  });
  const byPhone = {}, order = [];
  const take = (ph, nm, extra) => {
    const k = String(ph || '');
    if (!byPhone[k]) { byPhone[k] = Object.assign({ phone: k, name: nm || '', plans: [] }, extra || {}); order.push(k); }
    else { if (nm && !byPhone[k].name) byPhone[k].name = nm; if (extra) Object.assign(byPhone[k], extra); }
    return byPhone[k];
  };
  pats.forEach(p => take(p.phone, p.name, { monthly: p.monthly }));
  plans.forEach(r => take(r.phone, r.name).plans.push(r));
  const patList = order.map(k => byPhone[k]);
  const actPlans = (p) => p.plans.filter(r => r.is_active !== false);
  /* v0.52: شارة «بيتحفظ» بتفضل طول ما التعديل مستني تأكيد الشيت */
  const badOut = outbox.filter(r => r.status === 'failed' || r.status === 'conflict');
  const mtErrMsg = (t) => {
    const x = String(t || '');
    if (!x) return 'افتح الشيت وراجعه';
    if (x.indexOf('مش موجود') >= 0) return 'الشيت مش لاقي العميل أو الصنف ده — التعديل ما اتحفظش';
    if (x.indexOf('الاسم مطلوب') >= 0) return 'الشيت رفض: الاسم مطلوب';
    if (x.indexOf('بين الأدمن غلط') >= 0) return 'الشيت رفض الطلب (كود الأدمن) — كلّم اللي ماسك الباك إند';
    return x;
  };
  const overPhones = {};
  plans.forEach(r => { const k = String(r.legacy_id || r.id || ''); if (MTO.get(k)) overPhones[String(r.phone)] = 1; });
  Object.keys(MTO.all()).forEach(k => { if (k.indexOf('p:') === 0) overPhones[k.slice(2)] = 1; });
  const soonCount = plans.filter(r => r.is_active !== false && mtD(r.days_left) !== null && mtD(r.days_left) <= 7).length;
  const activePats = patList.filter(p => actPlans(p).length > 0).length;
  const urg = (p) => { const a = actPlans(p).map(r => mtD(r.days_left)).filter(v => v !== null); return a.length ? Math.min.apply(null, a) : 1e9; };
  patList.sort((a, b) => (urg(a) - urg(b)) || String(a.name).localeCompare(String(b.name)));
  const planRow = (r) => {
    const rem = num(r.remaining), rec = num(r.qty_received);
    const remTxt = rem === null ? '' : ('باقي ' + fmt(rem) + (rec !== null && rec !== rem ? ' من ' + fmt(rec) : ''));
    const sub = [mtTimes(r.times).join(' / '), num(r.dose_per_time) !== null ? 'جرعة ' + fmt(num(r.dose_per_time)) : '', remTxt, r.treatment_type || ''].filter(Boolean).join(' · ');
    return `<div class="row" data-mtpl="${esc(String(r.legacy_id || r.id || ''))}" style="cursor:pointer"><div class="ic" style="background:#F3EDE0">${sv('pill')}</div><div class="rt"><b>${esc(r.item_name || '—')}</b>${sub ? `<span class="w2">${esc(sub)}</span>` : ''}</div><div class="rv" style="${mtLeftStyle(r.days_left)}">${esc(r.is_active === false ? 'موقوف' : mtLeft(r.days_left))}</div></div>`;
  };
  const patCard = (p) => card(
    `<div data-mtpat="${esc(String(p.phone))}" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 2px 6px;cursor:pointer">
       <div style="font-size:14px;font-weight:800">${esc(cleanName(p.name) || '—')}${(pend[String(p.phone)] || overPhones[String(p.phone)]) ? '<span class="mtpend">بيتحفظ</span>' : ''}</div>
       <div style="display:flex;align-items:center;gap:3px"><div class="val" style="font-size:10.5px;font-weight:700;color:var(--muted)">${esc(mtPhone(p.phone))}</div>${chev}</div>
     </div>` +
    (actPlans(p).length
      ? `<div class="rows">` + actPlans(p).slice().sort((a, b) => (mtD(a.days_left) === null ? 1e9 : mtD(a.days_left)) - (mtD(b.days_left) === null ? 1e9 : mtD(b.days_left))).map(planRow).join('') + `</div>`
      : `<div class="rows"><div class="row"><div class="ic" style="background:#F3EDE0">${sv('pill')}</div><div class="rt"><b>مفيش خطة مسجلة</b><span>العميل مسجل عندنا من غير خطة علاج</span></div><div class="rv mut">—</div></div></div>`)
  );
  root().innerHTML = `<div class="sc">${shd('العلاج الشهري', 'متابعة الجرعات والتجديد', patList.length ? fmt(patList.length) + ' عميل' : '')}
    ${stats([['عملاء نشطين', fmt(activePats), 'مسجلين على علاج شهري'], ['تجديدات قريبة', fmt(soonCount), 'خلال 7 أيام']])}
    <div style="display:flex;gap:7px;margin-top:10px"><div class="chip on" id="mtAddPlan" style="flex:1;justify-content:center">+ خطة جديدة</div><div class="chip" id="mtAddPat" style="flex:1;justify-content:center">+ عميل جديد</div></div>
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${badOut.length ? `<div class="err">${fmt(badOut.length)} تعديل ما وصلش للشيت — ${esc(mtErrMsg(badOut[0].last_error))}</div>` : (outbox.length ? `<div class="note">${fmt(outbox.length)} تعديل لسه مستني يطلع للشيت.</div>` : '')}
    ${patList.length ? patList.map(patCard).join('') : (err ? '' : card(`<div class="lbl2">مفيش عملاء على علاج شهري</div>`))}
  </div>${nav(4)}`;
  bindUI();
  bindMonthly();
}

/* ---------- تقفيل الشفت ---------- */
async function shiftsScreen() {
  root().innerHTML = `<div class="sc">${shd('تقفيل الشفت', 'الورديات')}<div class="loading">بيحمّل…</div></div>${nav(1)}`;
  bindUI();
  let rows = [], err = '', cash = null;
  try { rows = await many('shifts', Object.assign({ limit: 20, order: 'opened_at.desc', select: 'opened_at,closed_at,status,opening_cash,expected_cash,closing_cash,employee_id' }, B())); }
  catch (e) { err = e.message || 'تعذر تحميل الورديات'; }
  try { cash = await rpcCash(); } catch (e) { cash = null; }
  const m = await staffMap();
  const s = rows[0];
  const closed = s && s.closed_at;
  const shSales = cash && cash.shiftSales !== null && cash.shiftSales !== undefined ? money2(num(cash.shiftSales)) : '—';
  const shInv = cash && cash.shiftInvoices !== null && cash.shiftInvoices !== undefined ? fmt(cash.shiftInvoices) : '—';
  const shExp = cash && cash.shiftNow !== null && cash.shiftNow !== undefined ? money2(num(cash.shiftNow)) : (s ? money2(num(s.expected_cash)) : '—');
  const wd = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
  const shiftDay = s && s.opened_at ? (() => { const m = String(s.opened_at).match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return ''; const d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T12:00:00Z'); return 'وردية ' + wd[d.getUTCDay()] + ' ' + Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1]; })() : 'الورديات';
  root().innerHTML = `<div class="sc">${shd('تقفيل الشفت', shiftDay, s ? (closed ? 'اتقفل' : 'مفتوح') : '')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${s ? card(`<div style="display:flex;align-items:center;gap:12px"><div class="ic" style="background:${closed ? '#E7F0EB' : '#F6EFD9'};width:46px;height:46px;border-radius:15px">${sv(closed ? 'shield' : 'clock')}</div><div style="flex:1"><div style="font-size:14px;font-weight:800">${closed ? 'اتقفل الشفت ' + dtW(s.closed_at) : 'الشفت مفتوح'}</div><div style="font-size:10.5px;font-weight:600;color:var(--muted)">${esc(m[s.employee_id] || 'وردية الفرع')} · من ${esc(dtW(s.opened_at))}</div></div></div>
      <div style="margin-top:14px">${stats([['مبيعات الشفت', shSales, 'ج.م'], ['المتوقع في الدرج', shExp, 'ج.م'], ['فواتير الشفت', shInv, '']])}</div>`) : card(`<div class="lbl2">مفيش ورديات مسجلة</div>`)}
    ${s ? card(`<div class="lbl2">تفصيل الوردية</div><div class="rows">
      ${row('card', '#E7F0EB', 'كاش بداية الوردية', (num(s.opening_cash) ? 'المبلغ اللي اتفتحت بيه' : 'مش مسجل في السينك'), `<div class="rv val">${num(s.opening_cash) ? money(num(s.opening_cash)) : '—'}</div>`)}
      ${row('chart', '#E8EFF3', 'مبيعات الشفت', 'حسب النظام', `<div class="rv val">${shSales}</div>`)}
      ${row('file', '#F6EFD9', closed ? 'المقفول' : 'المتوقع في الدرج', closed ? 'المبلغ اللي اتقفل عليه' : 'الوردية لسه مفتوحة', `<div class="rv val">${closed ? money(num(s.closing_cash)) : shExp}</div>`)}
    </div>`) : ''}
    ${rows.length > 1 ? card(`<div class="lbl2">ورديات سابقة</div><div class="rows">` + rows.slice(1).map(x => row('clock', '#E8EFF3', m[x.employee_id] || 'وردية الفرع', dtW(x.opened_at) + (x.closed_at ? ' → ' + dtW(x.closed_at) : ' · مفتوح'), `<div class="rv val">${money(num(x.closing_cash !== null && x.closing_cash !== undefined ? x.closing_cash : x.expected_cash))}</div>`)).join('') + `</div>`) : ''}
  </div>${nav(1)}`;
  bindUI();
}

/* ================= الصلاحيات والأدوار (v0.50) ================= */
/* سجل الأقسام — أي شاشة جديدة تتسجل هنا مرة واحدة وتظهر في شاشة الصلاحيات لوحدها */
const SEC = [
  ['home','الرئيسية',1],['accounts','الحسابات',1],['orders','الطلبات',1],['customers','العملاء',1],
  ['top','الأعلى مبيعًا',1],['team','حضور وانصراف',1],['staff','الموظفين',1],['payroll','الرواتب',1],
  ['emp','ملف الموظف',1],['payslip','قسيمة المرتب',1],['msales','نتيجة المبيعات',1],['today','مبيعات اليوم',1],
  ['shifts','الورديات',1],['closing','التقفيل اليومي',1],['monthly','العلاج الشهري',1],['shortages','النواقص',1],['items','الأصناف',1],
  ['alts','البدائل',1],['sections','الأقسام',1],['reports','التقارير',1],['branchloc','موقع الفرع',1],
  ['branches','الفروع',0],['permissions','المستخدمين والصلاحيات',0],['settings','الإعدادات',0],['profile','حسابي',0]
];
const SECMAP = {};
SEC.forEach(([id, nm, sc]) => { SECMAP[id] = { id: id, name: nm, scoped: !!sc }; });
function registerSection(id, name, scoped) {
  if (!SECMAP[id]) { SECMAP[id] = { id: id, name: name || id, scoped: !!scoped }; SEC.push([id, name || id, scoped ? 1 : 0]); }
  return SECMAP[id];
}
const ACC_ROLE = { owner: 'مالك', manager: 'مدير', supervisor: 'مشرف', staff: 'موظف', pharmacist: 'صيدلي', cashier: 'كاشير', accountant: 'محاسب' };
/* ربط أقسام التطبيق بأقسام قاعدة البيانات (perm_sections) — null = بوابة في التطبيق بس */
const SEC_DB = {
  home:'sales', accounts:'cash', orders:'orders', customers:'customers', top:'customers',
  team:'employees', staff:'employees', payroll:'employees', emp:'employees', payslip:'employees',
  msales:'sales', today:'sales', shifts:'shifts', closing:'cash', monthly:'monthly_treatments', shortages:'shortages',
  items:'items', alts:'items', sections:'items', reports:'sales', sheetch:'shortages',
  branchloc:null, branches:null, permissions:'permissions', settings:null, profile:null
};
const dbSec = (sec) => (sec in SEC_DB ? SEC_DB[sec] : (sec === 'permissions' ? 'permissions' : null));
/* القالب من السيرفر (perm_role_templates) ولو مش موجود نرجع للقالب المدمج */
function defLevel(role, sec) {
  const t = S.tpl && S.tpl[role];
  const d = dbSec(sec);
  if (t && d && (t[d] === 'none' || t[d] === 'view' || t[d] === 'edit')) return t[d];
  return roleDefault(role, sec);
}
function dbLabel(dbId) {
  const n = (S.secNames || {})[dbId];
  if (n) return n;
  const hit = SEC.filter(([id]) => dbSec(id) === dbId)[0];
  return hit ? hit[1] : dbId;
}
function secLabel(sec, fallback) {
  const n = (S.secNames || {})[dbSec(sec) || sec];
  return n || fallback;
}
/* القالب بيرجع المستوى الافتراضي لكل قسم: edit / view / none */
function roleDefault(role, sec) {
  if (role === 'owner') return 'edit';
  if (role === 'manager') return (sec === 'permissions' || sec === 'branches') ? 'view' : 'edit';
  if (role === 'supervisor') {
    if (sec === 'permissions' || sec === 'settings') return 'none';
    if (['accounts','orders','customers','monthly','shortages','team','top','today','msales','shifts','items','closing'].indexOf(sec) >= 0) return 'edit';
    return 'view';
  }
  if (['home','accounts','orders','customers','monthly','shortages','items','alts','today'].indexOf(sec) >= 0) return 'view';
  return 'none';
}
/* profiles.role فيها قيم قديمة (manager/employee) — بنوحّدها على القوالب */
function normRole(r) {
  const v = String(r || '').toLowerCase();
  if (v === 'owner') return 'owner';
  if (v === 'manager' || v === 'admin') return 'manager';
  if (v === 'supervisor') return 'supervisor';
  return 'staff';
}
function permLevel(sec) {
  const me = S.me || {};
  if (!me.role) return 'edit';
  if (me.role === 'owner') return 'edit';
  const p = (me.perms || {})[sec];
  if (p === 'none' || p === 'view' || p === 'edit') return p;
  return defLevel(me.role, sec);
}
const canView = (sec) => !!sec && permLevel(sec) !== 'none';
const canEdit = (sec) => !!sec && permLevel(sec) === 'edit';
function sectionOf(screen) {
  if (screen === 'sheetch') return 'shortages';
  if (SECMAP[screen]) return screen;
  const t = { notifications: 'الإشعارات' };
  registerSection(screen, t[screen] || screen, 0);
  return screen;
}
async function loadMe() {
  const p = S.profile || {};
  const role = normRole(p.role);
  let brs = [];
  try { const ub = await many('user_branches', { limit: 100, select: 'branch_id', user_id: 'eq.' + S.session.uid }); brs = (ub || []).map(x => String(x && x.branch_id)).filter(Boolean); } catch (e) {}
  if (!brs.length && p.branch_id) brs = [String(p.branch_id)];
  if (role === 'owner') { try { const all = await many('branches', { limit: 100, select: 'id' }); if (all && all.length) brs = all.map(b => String(b.id)); } catch (e) {} }
  let perms = {};
  try { const up = await many('user_permissions', { limit: 300, select: 'section_id,level', user_id: 'eq.' + S.session.uid }); (up || []).forEach(r => { if (r && r.section_id) perms[String(r.section_id)] = String(r.level || 'none'); }); } catch (e) {}
  try {
    const ps = await many('perm_sections', { limit: 200 });
    S.secNames = {};
    (ps || []).forEach(r => { const id = String(r.id || r.section_id || ''); if (id) S.secNames[id] = r.label || r.name_ar || r.name || id; });
  } catch (e) { S.secNames = S.secNames || {}; }
  try {
    const tr = await many('perm_role_templates', { limit: 200, select: 'role,section_id,level' });
    S.tpl = {};
    (tr || []).forEach(r => { const rl = normRole(r.role); if (!S.tpl[rl]) S.tpl[rl] = {}; if (r.section_id) S.tpl[rl][String(r.section_id)] = String(r.level || 'none'); });
  } catch (e) { S.tpl = S.tpl || null; }
  S.me = { role: role, branches: brs, perms: perms };
  try { const bl = await many('branches', { limit: 100, select: 'id,name_ar,code' }); S.brNames = {}; (bl || []).forEach(b => { S.brNames[String(b.id)] = b.name_ar || b.code || 'فرع'; }); } catch (e) { S.brNames = S.brNames || {}; }
  if (brs.length && brs.indexOf(String(CFG.branch)) < 0) CFG.branch = brs[0];
  return S.me;
}
function branchSwitchHtml() {
  const brs = (S.me && S.me.branches) || [];
  if (brs.length < 2) return '';
  const nm = S.brNames || {};
  return card(`<div class="lbl2">الفرع اللي بتشتغل عليه</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">` +
    brs.map(id => `<div class="chip${String(id) === String(CFG.branch) ? ' on' : ''}" style="justify-content:center" data-brsel="${esc(String(id))}">${esc(nm[String(id)] || 'فرع')}</div>`).join('') + `</div>`);
}
function bindBranchSwitch() {
  document.querySelectorAll('[data-brsel]').forEach(el => {
    el.onclick = () => {
      const id = el.getAttribute('data-brsel');
      if (!id || id === String(CFG.branch)) return;
      CFG.branch = id; S.branchName = null; clearAppCache();
      toast('اتحوّلت لفرع ' + ((S.brNames || {})[id] || ''));
      go(S.screen || 'home');
    };
  });
}
function noPermScreen(sec) {
  const nm = (SECMAP[sec] && SECMAP[sec].name) || 'القسم';
  root().innerHTML = `<div class="sc">${shd(nm, 'مش مسموح')}
    ${card(`<div style="display:flex;align-items:center;gap:12px"><div class="ic" style="background:#FDECEC;width:46px;height:46px;border-radius:15px">${sv('key')}</div><div style="flex:1"><div style="font-size:14px;font-weight:800">مش مسموح لك تشوف «${esc(nm)}»</div><div style="font-size:10.5px;font-weight:600;color:var(--muted)">اطلب من المالك يفعّل الصلاحية</div></div></div>`)}
  </div>${nav(4)}`;
  bindUI();
}
/* ================= سلة النواقص وطلبات الموردين ================= */
/* القسم كله بيعتمد على السيرفر:
   جداول: shortage_cart · shortage_orders · shortage_order_items
   دوال: rpc_shortage_create / rpc_shortage_get / rpc_shortage_answer /
          rpc_shortage_order / rpc_shortage_close / rpc_shortage_apply
   السلة نفسها بتتكتب على الجدول مباشرة (insert/upsert/delete) — مفيش RPC للسلة
   التقسيم (اللي رجع موجود يخرج من السلة، واللي مش موجود يفضل) بيتعمل في rpc_shortage_apply
   وبس — اللينك والإكسل بيستخدموا نفس الدالة. */
function shLink(token) { return (CFG.shLink || 'https://pharm-shortages.deed.page/') + '?t=' + encodeURIComponent(token || ''); }
const SH_ST = { open: 'لينك مفتوح', answered: 'اترد عليه', closed: 'مقفول', expired: 'منتهي' };

async function shCartRows() {
  const rows = (await many('shortage_cart', Object.assign({ limit: 500, order: 'created_at.asc', select: 'id,item_id,name,qty,created_at' }, B()))) || [];
  return rows.filter(x => isItemRow({ item_code: x.item_id, name: x.name }));
}

async function shOrdersScreen() {
  root().innerHTML = `<div class="sc">${shd('طلبات النواقص', 'كل طلب وشركته')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '';
  try { rows = await many('shortage_orders', Object.assign({ limit: 100, order: 'created_at.desc' }, B())) || []; }
  catch (e) { err = 'جدول الطلبات لسه مش موجود على السيرفر'; }
  root().innerHTML = `<div class="sc">${shd('طلبات النواقص', 'كل طلب وشركته', rows.length ? fmt(rows.length) : '')}
    ${err ? errBox(err) : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map(o => {
      const st = SH_ST[o.status] || o.status || '—';
      return `<div class="row" data-sho="${esc(String(o.id))}" style="cursor:pointer"><div class="ic" style="background:#E7F0EB">${sv('box')}</div>
        <div class="rt"><b>${esc(o.company || 'من غير شركة')}</b><span>${esc((o.ref || '') + ' · ' + st)}</span></div>
        <div style="display:flex;color:#9AA8A1">${chevL}</div></div>`;
    }).join('') + `</div>`) : (err ? '' : emptyBox('مفيش طلبات لسه'))}
    <div class="btn" data-shcart="1" style="margin-top:12px">${sv('box')}افتح السلة</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-sho]').forEach(el => {
    el.onclick = () => { S.ui.shOrder = el.getAttribute('data-sho'); go('shorder'); };
  });
  const c = document.querySelector('[data-shcart]'); if (c) c.onclick = () => go('shcart');
}

/* ================= نواقص الأكسل (شيت المشتريات) ================= */
/* الجدول shortage_daily بيتكتب من ناحية الشيت — التطبيق بيقراه بس، وبيعدّل عمود ordered وحده.
   الصنف مش معاه كود في الشيت، فسطر السلة بياخد معرّف shd:<sheet_row> — مطابقة بالسطر مش بالاسم. */
const SHD_PREFIX = 'shd:';    /* المفتاح الثابت row_key */
const SHDR_PREFIX = 'shdr:';  /* احتياطي: رقم الصف — بيتغيّر لما الشيت يزحزح، فمش الأساس */
const SHD_COLS = 'row_key,sheet_row,date,item_name,sheet_qty,status,customer_name,deposit,notes,ordered,supplier_ok';
/* هل عمود row_key موجود فعلاً في القراءة الحالية؟ لو أيوه، الصف من غير مفتاح بيتخطى — مفيش اختراع مفتاح */
let SHD_HAS_KEY = false;
/* مفتاح سطر السلة: row_key لو العمود موجود، وإلا رقم الصف ببادئة مختلفة (العمود نفسه مش موجود) */
const sheetId = (row) => {
  if (!row) return null;
  if (SHD_HAS_KEY) {
    const k = (row.row_key !== null && row.row_key !== undefined) ? String(row.row_key).trim() : '';
    return k ? (SHD_PREFIX + k) : null;
  }
  const rn = Number(row.sheet_row);
  return (rn > 0) ? (SHDR_PREFIX + rn) : null;
};
const isSheetCartId = (id) => { const t = String(id || ''); return t.indexOf(SHD_PREFIX) === 0 || t.indexOf(SHDR_PREFIX) === 0; };
const isRowKeyId = (id) => String(id || '').indexOf(SHD_PREFIX) === 0;
const isRowNumId = (id) => String(id || '').indexOf(SHDR_PREFIX) === 0;
const rowKeyOf = (id) => isRowKeyId(id) ? String(id).slice(SHD_PREFIX.length) : '';
const rowNumOf = (id) => { const n = Number(String(id || '').slice(SHDR_PREFIX.length)); return (n > 0) ? n : null; };
const shdNum = (v) => { const t = String(v === null || v === undefined ? '' : v).trim(); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const shdDay = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? (m[3] + '/' + m[2]) : ''; };
async function sheetShortRows() {
  /* sheet_row في الشيت القديم بقى بايظ بعد إعادة الترتيب، فمش بنرتّب بيه */
  const base = { limit: 300, order: 'date.desc,item_name.asc' };
  try {
    const rows = (await many('shortage_daily', Object.assign({ select: SHD_COLS }, base))) || [];
    SHD_HAS_KEY = true;
    return rows;
  } catch (e) {
    /* عمود row_key لسه مش موجود؟ بنكمل برقم الصف بدل ما الشاشة تقع */
    if (/row_key|42703|column/i.test(String(e.message || ''))) {
      const rows = (await many('shortage_daily', Object.assign({ select: 'sheet_row,date,item_name,sheet_qty,status,customer_name,deposit,notes,ordered' }, base))) || [];
      SHD_HAS_KEY = false;
      return rows;
    }
    throw e;
  }
}
/* تعليم «تم الطلب» في الشيت: السطور اللي خرجت من سلة الشيت وردّها المورد «موجود» */
/* الشاشة بتترسم أكتر من مرة، والتعليم بيحصل مرة واحدة — بنحتفظ بالنتيجة دقيقة
   عشان السطر الأخضر ما يختفيش في الرسمة التانية */
let SH_MARK_CACHE = { at: 0, n: 0 };
/* v0.72: «تم الطلب» بيتعلّم لحظة الإرسال للشركة (shMarkSent)،
   ورد المورد بيحدّد «المورد قال موجود» أو بيشيل علامة «تم الطلب». */
async function shMarkSheetOrdered() {
  if (!S.session || !S.session.access_token) return 0;
  if (SH_MARK_CACHE.n && (Date.now() - SH_MARK_CACHE.at) < 90000) return SH_MARK_CACHE.n;
  let changed = 0;
  try {
    const ords = (await many('shortage_orders', { limit: 8, order: 'created_at.desc', select: 'id,status' })) || [];
    const hdr = { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json', Prefer: 'return=representation' };
    for (const o of ords) {
      if (o.status !== 'answered') continue;
      const r = await rpcTry('rpc_shortage_order', [{ p_order_id: o.id }, { order_id: o.id }]);
      const items = (r && r.data && r.data.items) || [];
      /* السيرفر بيرجّع item_id، وبعض النسخ بترجّع id — بنقبل الاتنين */
      const iidOf = (x) => (x && x.item_id !== undefined && x.item_id !== null) ? x.item_id : (x && x.id);
      for (const it of items) {
        const id = iidOf(it);
        if (!isSheetCartId(id)) continue;
        const key = rowKeyOf(id), num = rowNumOf(id);
        const q = key ? ('row_key=eq.' + encodeURIComponent(key)) : (num ? ('sheet_row=eq.' + num) : '');
        if (!q) continue;
        let patch = null;
        if (it.answer === 'ok') patch = { supplier_ok: true };
        else if (it.answer === 'no') patch = { ordered: false, supplier_ok: false, ticked_at: null };
        if (!patch) continue;
        try {
          const res = await fetch(CFG.url + '/rest/v1/shortage_daily?' + q, { method: 'PATCH', headers: hdr, body: JSON.stringify(patch) });
          const body = await res.json().catch(() => null);
          if (res.ok && Array.isArray(body)) changed += body.length;
        } catch (e) {}
      }
    }
  } catch (e) {}
  if (changed) SH_MARK_CACHE = { at: Date.now(), n: changed };
  return changed;
}

/* v0.72: لحظة الإرسال للشركة — كل صنف في السلة جاي من الشيت يتعلّم «تم الطلب» فورًا */
async function shMarkSent() {
  if (!S.session || !S.session.access_token) return 0;
  const rows = ((S.cache && S.cache.shCart) || []).filter(x => isSheetCartId(x.item_id));
  if (!rows.length) return 0;
  const hdr = { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json', Prefer: 'return=representation' };
  let n = 0;
  for (const x of rows) {
    const id = String(x.item_id || '');
    const key = rowKeyOf(id), num = rowNumOf(id);
    const q = key ? ('row_key=eq.' + encodeURIComponent(key)) : (num ? ('sheet_row=eq.' + num) : '');
    if (!q) continue;
    try {
      const res = await fetch(CFG.url + '/rest/v1/shortage_daily?' + q, { method: 'PATCH', headers: hdr, body: JSON.stringify({ ordered: true, supplier_ok: false }) });
      const body = await res.json().catch(() => null);
      if (res.ok && Array.isArray(body)) n += body.length;
    } catch (e) {}
  }
  SH_MARK_CACHE = { at: 0, n: 0 };
  return n;
}

async function sheetShortScreen() {
  root().innerHTML = `<div class="sc">${shd('المشتريات', 'شيت المشتريات')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '', marked = 0;
  try { marked = await shMarkSheetOrdered(); } catch (e) {}
  try { rows = await sheetShortRows(); }
  catch (e) { err = /PGRST205|does not exist|schema cache/i.test(String(e.message || '')) ? 'جدول نواقص الأكسل لسه مش موجود على السيرفر' : srvMsg(e); }
  const done = rows.filter(x => x.ordered === true).length;
  const keyless = rows.filter(x => !sheetId(x)).length;
  const open = rows.length - done;
  root().innerHTML = `<div class="sc">${shd('المشتريات', 'شيت المشتريات', rows.length ? fmt(rows.length) + ' صنف' : '')}
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px"><div class="chip" data-shgo="shortages" style="justify-content:center;padding:0 4px;font-size:10px">المقترحات</div><div class="chip on" style="justify-content:center;padding:0 4px;font-size:10px">المشتريات</div><div class="chip" data-shgo="shcart" style="justify-content:center;padding:0 4px;font-size:10px">السلة</div><div class="chip" data-shgo="shorders" style="justify-content:center;padding:0 4px;font-size:10px">الطلبات</div></div>
    <div class="btn" data-shxls="1" style="margin-top:12px;background:#E7F0EB;color:#1E5E4A;border:1px solid #C6DED2;box-shadow:none">${sv('download')}تصدير إكسل للقائمة (${esc(fmt(rows.length))} صنف)</div>
    ${err ? errBox(err) : ''}
    ${marked ? `<div class="note" style="background:#E7F0EB;border-color:#C6DED2;color:#1E5E4A;font-weight:800">اتحدّثت حالة ${fmt(marked)} صنف من رد المورد: اللي رجع موجود اتعلّم «المورد قال موجود»، واللي مش موجود اتشال عنه «تم الطلب».</div>` : ''}
    ${keyless ? `<div class="note" style="background:#FDECEC;border-color:#F3C9C9;color:#8B2B2B">${fmt(keyless)} صف في الشيت من غير مفتاح — بيتعرض بس ومش هينفع يتحط في السلة. لازم الشيت يدّيهم مفتاح.</div>` : ''}
    ${rows.length ? card(`<div class="money"><div><i>لسه محتاج طلب</i><b>${fmt(open)}</b></div><div style="text-align:left"><i>تم الطلب</i><b>${fmt(done)}</b></div></div>`) : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map((x, ix) => {
        const qRaw = String(x.sheet_qty === null || x.sheet_qty === undefined ? '' : x.sheet_qty).trim();
        const qNum = shdNum(qRaw);
        const qTxt = (qRaw && qNum === null) ? qRaw : '';
        const st = String(x.status || '').trim();
        const sub = [
          shdDay(x.date),
          st,
          qTxt ? ('في الشيت: ' + qTxt) : '',
          x.customer_name ? ('عميل: ' + String(x.customer_name)) : '',
          x.notes ? ('ملاحظات: ' + String(x.notes)) : ''
        ].filter(Boolean).join(' · ');
        const right = x.ordered === true
          ? `<span style="display:inline-flex;align-items:center;gap:4px;background:#E7F0EB;color:#1E5E4A;font-size:9.5px;font-weight:800;border-radius:8px;padding:4px 8px;white-space:nowrap">${checkI}تم الطلب</span>`
          : (sheetId(x)
              ? `<div style="display:flex;align-items:center;gap:6px">
                   <div class="fld" style="width:62px;height:30px;flex:none"><input id="shdq${ix}" type="number" inputmode="numeric" min="1" placeholder="كمية" value="${qNum !== null ? esc(String(qNum)) : ''}" style="text-align:center;font-size:12px"></div>
                   <div data-shdadd="${ix}" style="width:30px;height:30px;border-radius:10px;background:#1E5E4A;color:#fff;display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800;line-height:1;cursor:pointer">+</div>
                 </div>`
              : `<span style="font-size:9.5px;font-weight:800;color:#8B2B2B;white-space:nowrap">مفيش مفتاح</span>`);
        const okBadge = x.supplier_ok === true
          ? `<span style="display:inline-block;background:#E7F0EB;color:#1E5E4A;font-size:9.5px;font-weight:800;border-radius:8px;padding:2px 7px;margin-right:6px">المورد قال موجود</span>`
          : '';
        return `<div class="row" style="${x.ordered === true ? 'opacity:.62;' : ''}">
          <div class="ic" style="background:#F6EFD9">${sv('box')}</div>
          <div class="rt"><b>${esc(cleanName(x.item_name) || '—')}</b>${(okBadge || sub) ? `<span>${okBadge}${esc(sub)}</span>` : ''}</div>
          ${right}
        </div>`;
      }).join('') + `</div>`) : (err ? '' : emptyBox('مفيش صفوف في شيت المشتريات'))}
    <div class="note">كمية الشيت زي ما هي في الشيت — للعرض بس (رقم أو «كله توفير» أو «اتسال عليه»). الكمية اللي بتطلبها انت اللي تكتبها في الخانة. اللي «تم الطلب» بيتعلّم لوحده في الشيت بعد رد المورد.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-shgo]').forEach(el => { el.onclick = () => go(el.getAttribute('data-shgo')); });
  const xlsBtn = document.querySelector('[data-shxls]');
  if (xlsBtn) xlsBtn.onclick = () => shExportXlsx(null, 'purchases');
  document.querySelectorAll('[data-shdadd]').forEach(el => {
    el.onclick = async (ev) => {
      const b = ev.currentTarget;
      const ix = Number(b.getAttribute('data-shdadd'));
      const row = rows[ix];
      if (!row) return;
      const inp = document.getElementById('shdq' + ix);
      const q = Math.max(1, num(inp && inp.value) || 0);
      if (!q) return toast('اكتب الكمية اللي عايز تطلبها');
      b.classList.add('busy'); b.textContent = 'بيضيف…';
      const cid = sheetId(row);
      if (!cid) return toast('الصف ده مش متسجل بمفتاح');
      try {
        await shCartSet(cid, cleanName(row.item_name) || 'صنف من الشيت', q);
        clearAppCache();
        b.style.background = '#C6DED2'; b.style.color = '#1E5E4A'; b.textContent = 'اتضاف ✓';
        toast('اتضاف للسلة');
      } catch (e) {
        b.classList.remove('busy'); b.textContent = 'أضف للسلة';
        toast(/not_an_item/i.test(String(e.message || '')) ? 'الصنف ده مش صنف يتباع' : srvMsg(e));
      }
    };
  });
}

async function shCartScreen() {
  root().innerHTML = `<div class="sc">${shd('سلة النواقص', 'اللي لسه محتاج طلب')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], last = null, err = '';
  try { rows = await shCartRows(); } catch (e) { err = 'جدول السلة لسه مش موجود على السيرفر'; }
  try { const o = await many('shortage_orders', Object.assign({ limit: 1, order: 'created_at.desc' }, B())); last = (o || [])[0] || null; } catch (e) {}
  S.cache.shCart = rows;
  const total = rows.reduce((a, x) => a + (num(x.qty) || 0), 0);
  root().innerHTML = `<div class="sc">${shd('سلة النواقص', 'اللي لسه محتاج طلب', rows.length ? fmt(rows.length) + ' صنف' : '')}
    ${card(`<div class="row" data-shgo="sheetch" style="cursor:pointer"><div class="ic" style="background:#F6EFD9">${sv('file')}</div><div class="rt"><b>المشتريات</b><span>شيت المشتريات — ضيف منه للسلة</span></div><div style="display:flex;color:#9AA8A1">${chevL}</div></div>`)}
    ${err ? errBox(err) : ''}
    ${last && last.status === 'answered' ? `<div class="note" style="background:#E7F0EB;border-color:#C6DED2">آخر رد من «${esc(last.company || '—')}»: رجع موجود ${fmt(num(last.ok_count) || 0)} صنف وخرجوا من السلة، وفضل ${fmt(num(last.no_count) || 0)} صنف هنا.</div>` : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map((x, i) => `<div class="row" data-shci="${i}" style="cursor:pointer">
        <div class="ic" style="background:#F6EFD9">${sv('box')}</div>
        <div class="rt"><b>${esc(cleanName(x.name) || '—')}</b><span>${isSheetCartId(x.item_id) ? 'من شيت المشتريات' : 'كود ' + esc(String(x.item_id || '—'))}</span></div>
        <div class="rv" style="text-align:center"><span style="display:block;font-size:8.5px;font-weight:700;color:#9AA8A1;line-height:1.2">الكمية</span><span class="val" style="font-size:12px;font-weight:800">${esc(fmt(num(x.qty) || 0))}</span></div></div>`).join('') + `</div>`) : (err ? '' : emptyBox('السلة فاضية'))}
    ${rows.length ? card(`<div class="lbl2">الشركة اللي هيتبعتلها الطلب</div>
      <div class="fld" style="margin-top:8px"><input id="shCompany" placeholder="اسم الشركة أو المورد" maxlength="60"></div>
      <div class="cbtns" style="margin-top:10px">
        <div class="btn wide" id="shSend">${checkI}إرسال طلب (${esc(fmt(rows.length))})</div>
      </div>
      <div class="cbtns" style="margin-top:8px">
        <div class="btn ghost" id="shXls">${sv('download')}تنزيل Excel</div>
        <div class="btn ghost" id="shImp">${sv('upload')}استيراد رد المورد</div>
      </div>`) : ''}
    <div class="note">اللي بيرجع «موجود» بيتسجل على الشركة وبيخرج من السلة. اللي «غير موجود» بيفضل هنا عشان تعمل بيه طلب لشركة تانية.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-shci]').forEach(el => {
    el.onclick = () => { const i = parseInt(el.getAttribute('data-shci'), 10); const x = (S.cache.shCart || [])[i]; if (x) shCartItemSheet(x); };
  });
  const shPurch = document.querySelector('[data-shgo="sheetch"]');
  if (shPurch) shPurch.onclick = () => go('sheetch');
  const send = document.getElementById('shSend');
  if (send) send.onclick = () => shCreateOrder(send);
  const xl = document.getElementById('shXls'); if (xl) xl.onclick = () => shExportXlsx();
  const im = document.getElementById('shImp'); if (im) im.onclick = () => shImportSheet();
}

function shCartItemSheet(x) {
  if (document.getElementById('shciWrap')) return;
  const code = String(x.item_id || '');
  const w = document.createElement('div');
  w.id = 'shciWrap';
  w.innerHTML = `<div class="scrim" data-sci-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>${esc(cleanName(x.name) || '—')}</b><s>كود ${esc(code || '—')}</s></div><div class="x" data-sci-x="1">${xI}</div></div>
      <div class="lbl2" style="margin-top:12px">الكمية المطلوبة</div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:8px">
        <div class="btn cream" id="sciMinus" style="width:54px;padding:0;font-size:20px">−</div>
        <div class="fld" style="flex:1"><input id="sciQty" type="number" inputmode="numeric" min="1" value="${esc(String(num(x.qty) || 1))}" style="text-align:center"></div>
        <div class="btn cream" id="sciPlus" style="width:54px;padding:0;font-size:20px">+</div>
      </div>
      <div class="btn" id="sciSave" style="margin-top:12px">${checkI}حفظ الكمية</div>
      <div class="btn cream" id="sciDel" style="margin-top:8px;color:#8B2B2B">حذف من السلة</div>
      <div class="btn cream" data-sci-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const e = document.getElementById('shciWrap'); if (e) e.remove(); };
  document.querySelectorAll('[data-sci-x]').forEach(el => { el.onclick = close; });
  const qEl = document.getElementById('sciQty');
  document.getElementById('sciMinus').onclick = () => { qEl.value = String(Math.max(1, (num(qEl.value) || 1) - 1)); };
  document.getElementById('sciPlus').onclick = () => { qEl.value = String((num(qEl.value) || 0) + 1); };
  document.getElementById('sciSave').onclick = async (ev) => {
    const b = ev.currentTarget; b.classList.add('busy'); b.textContent = 'بيحفظ…';
    try {
      const q = Math.max(1, num(qEl.value) || 1);
      await shCartSet(code, cleanName(x.name) || '', q);
      clearAppCache(); close(); toast('اتحفظت'); go('shcart');
    } catch (e) { b.classList.remove('busy'); b.innerHTML = checkI + 'حفظ الكمية'; toast(srvMsg(e)); }
  };
  document.getElementById('sciDel').onclick = async (ev) => {
    const b = ev.currentTarget; b.classList.add('busy'); b.textContent = 'بيحذف…';
    try { await shCartDel(code); clearAppCache(); close(); toast('اتشال من السلة'); go('shcart'); }
    catch (e) { b.classList.remove('busy'); b.textContent = 'حذف من السلة'; toast('مقدرناش نحذف الصنف'); }
  };
}

async function shCartSet(code, name, qty) {
  if (!isItemRow({ item_code: code, name: name })) throw new Error('not_an_item');
  if (!S.session || !S.session.access_token) throw new Error('no_session');
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const r = await fetch(CFG.url + '/rest/v1/shortage_cart?on_conflict=branch_id,item_id', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ branch_id: CFG.branch, item_id: String(code), name: String(name || ''), qty: num(qty) || 1 })
  });
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error((b && (b.message || b.hint)) || ('http_' + r.status));
  return b;
}

async function shCartDel(code) {
  if (!S.session || !S.session.access_token) throw new Error('no_session');
  if (S.session.exp && Date.now() > S.session.exp - 60000) await refresh();
  const q = 'branch_id=eq.' + encodeURIComponent(CFG.branch) + '&item_id=eq.' + encodeURIComponent(code);
  const r = await fetch(CFG.url + '/rest/v1/shortage_cart?' + q, { method: 'DELETE', headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, Prefer: 'return=representation' } });
  const body = await r.json().catch(() => null);
  if (!r.ok) throw new Error((body && (body.message || body.hint)) || ('http_' + r.status));
  if (!Array.isArray(body) || !body.length) throw new Error('nothing_deleted');
  return body;
}

async function shCreateOrder(btn) {
  const comp = String((document.getElementById('shCompany') || {}).value || '').trim();
  if (!comp) return toast('اكتب اسم الشركة الأول');
  btn.classList.add('busy'); btn.textContent = 'بيتبعت…';
  try {
    const r = await rpcTry('rpc_shortage_create', [
      { p_company: comp, p_expires_at: null },
      { company: comp, expires_at: null }
    ]);
    if (!r || !r.ok) throw new Error(((r && r.data && (r.data.error || r.data.message)) || 'http_' + ((r && r.status) || 0)));
    const d = r.data || {};
    try { await shMarkSent(); } catch (e) {}
    clearAppCache();
    shLinkSheet(d);
  } catch (e) {
    btn.classList.remove('busy'); btn.innerHTML = checkI + 'إرسال طلب';
    toast(/does not exist|PGRST20|schema cache/i.test(String(e.message || '')) ? 'دوال النواقص لسه مش موجودة على السيرفر' : srvMsg(e));
  }
}

function shLinkSheet(d) {
  const link = shLink(d.token);
  const txt = 'طلب نواقص من صيدلية د. وسام (' + (d.ref || '') + ').\nافتح اللينك وعلّم كل صنف: موجود أو غير موجود.\n' + link;
  const w = document.createElement('div');
  w.id = 'shLinkWrap';
  w.innerHTML = `<div class="scrim" data-shl-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>الطلب اتبعت</b><s>${esc(d.ref || '')}</s></div><div class="x" data-shl-x="1">${xI}</div></div>
      <div class="note" style="margin-top:12px">ابعت اللينك للمورد على واتساب. أول ما يرد، الأصناف اللي رجعت موجودة بتخرج من السلة لوحدها.</div>
      <div class="note" style="margin-top:8px;direction:ltr;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(link)}">${esc(link)}</div>
      <div class="btn" id="shlCopy" style="margin-top:8px">انسخ اللينك</div>
      <div class="btn cream" id="shlMsg" style="margin-top:8px">انسخ نص الرسالة</div>
      <div class="btn cream" data-shl-x="1">قفل</div>
    </div>`;
  document.body.appendChild(w);
  document.querySelectorAll('[data-shl-x]').forEach(el => { el.onclick = () => { const x = document.getElementById('shLinkWrap'); if (x) x.remove(); }; });
  document.getElementById('shlCopy').onclick = () => copyText(link);
  document.getElementById('shlMsg').onclick = () => copyText(txt);
}

async function shOrderScreen() {
  const id = S.ui.shOrder;
  root().innerHTML = `<div class="sc">${shd('تفاصيل الطلب', '')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let o = null, items = [], err = '';
  try {
    const r = await rpcTry('rpc_shortage_order', [{ p_order_id: id }, { order_id: id }]);
    if (r && r.ok && r.data) { o = r.data.order || r.data; items = r.data.items || []; }
    else throw new Error((r && r.data && (r.data.error || r.data.message)) || 'failed');
  } catch (e) { err = /does not exist|PGRST20/i.test(String(e.message || '')) ? 'دالة تفاصيل الطلب لسه مش موجودة على السيرفر' : srvMsg(e); }
  if (!o) { root().innerHTML = `<div class="sc">${shd('تفاصيل الطلب', '')}${errBox(err || 'الطلب مش موجود')}</div>${nav(4)}`; bindUI(); return; }
  const ok = items.filter(x => x.answer === 'ok'), no = items.filter(x => x.answer === 'no'), pend = items.filter(x => x.answer !== 'ok' && x.answer !== 'no');
  const st = SH_ST[o.status] || o.status || '—';
  root().innerHTML = `<div class="sc">${shd('طلب ' + (o.ref || ''), o.company || 'من غير شركة')}
    ${card(`<div class="money"><div><i>الشركة</i><b style="font-size:14px">${esc(o.company || '—')}</b></div>
      <div style="text-align:left"><i>الحالة</i><b style="font-size:13px">${esc(st)}</b></div></div>
      <div class="lbl2" style="margin-top:10px">${esc((o.ref || '') + (o.created_at ? ' · ' + dtCairo(o.created_at) : ''))}</div>`)}
    <div class="tsec"><b>رجعت موجودة</b><s>${fmt(ok.length)} صنف · خرجت من السلة</s></div>
    ${ok.length ? card(`<div class="rows">` + ok.map(x => row('card', '#E7F0EB', cleanName(x.name) || '—', 'الكمية ' + fmt(num(x.qty) || 0), `<div class="rv" style="color:#1E5E4A;font-size:11px">موجود</div>`)).join('') + `</div>`) : card(`<div class="lbl2">لسه مفيش رد</div>`)}
    <div class="tsec"><b>مش موجودة</b><s>${fmt(no.length)} صنف · فضلت في السلة</s></div>
    ${no.length ? card(`<div class="rows">` + no.map(x => row('card', '#FDECEC', cleanName(x.name) || '—', 'الكمية ' + fmt(num(x.qty) || 0), `<div class="rv" style="color:#8B2B2B;font-size:11px">غير موجود</div>`)).join('') + `</div>`) : card(`<div class="lbl2">لسه مفيش رد</div>`)}
    ${pend.length ? `<div class="note">${fmt(pend.length)} صنف لسه من غير رد.</div>` : ''}
    <div class="cbtns" style="margin-top:12px">
      <div class="btn wide" id="shoLink">${sv('link')}افتح اللينك</div>
    </div>
    <div class="cbtns" style="margin-top:8px">
      <div class="btn ghost" id="shoClose">${sv('lock')}إغلاق اللينك</div>
      <div class="btn ghost" id="shoXls">${sv('download')}Excel</div>
    </div>
  </div>${nav(4)}`;
  bindUI();
  document.getElementById('shoLink').onclick = () => { if (o.token) { copyText(shLink(o.token)); } else toast('مفيش توكن محفوظ للطلب ده'); };
  document.getElementById('shoClose').onclick = async (ev) => {
    const b = ev.currentTarget; b.classList.add('busy'); b.textContent = 'بيقفل…';
    try {
      const r = await rpcTry('rpc_shortage_close', [{ p_order_id: o.id }, { order_id: o.id }]);
      if (!r || !r.ok) throw new Error(((r && r.data && (r.data.error || r.data.message)) || 'failed'));
      toast('اللينك اتقفل — مش هينفع يتبعت منه رد');
      go('shorder');
    } catch (e) { b.classList.remove('busy'); b.innerHTML = sv('lock') + 'إغلاق اللينك'; toast(srvMsg(e)); }
  };
  document.getElementById('shoXls').onclick = () => shExportXlsx(o.id);
}

/* تنزيل الإكسل — بيتولد على السيرفر (دالة shortage-export) عشان الملف يطلع واحد لكل الأجهزة */
async function shExportXlsx(orderId, scope) {
  try {
    const tok = S.session && S.session.access_token;
    const qs = orderId ? ('?order_id=' + encodeURIComponent(orderId)) : (scope ? ('?scope=' + encodeURIComponent(scope)) : '');
    const url = CFG.url + '/functions/v1/shortage-export' + qs;
    const r = await fetch(url, { headers: { apikey: CFG.key, Authorization: 'Bearer ' + tok } });
    if (!r.ok) throw new Error('http_' + r.status);
    const j = await r.json().catch(() => null);
    if (!j || !j.url) throw new Error((j && j.error) || 'no_url');
    window.open(j.url, '_blank');
  } catch (e) {
    toast(/not found|404/i.test(String(e.message || '')) ? 'دالة تصدير الإكسل لسه مش موجودة على السيرفر' : 'مقدرناش ننزّل الملف');
  }
}

/* استيراد رد المورد — الملف بيرفع على السيرفر، والسيرفر بيطبق نفس دالة التقسيم */
function shImportSheet() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    toast('بيستورد…');
    try {
      const fd = new FormData();
      fd.append('file', f);
      const r = await fetch(CFG.url + '/functions/v1/shortage-import', {
        method: 'POST',
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + (S.session && S.session.access_token) },
        body: fd
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j || j.ok === false) throw new Error((j && (j.error || j.message)) || ('http_' + r.status));
      clearAppCache();
      toast('اتطبق: موجود ' + fmt(num(j.ok_count) || 0) + ' · غير موجود ' + fmt(num(j.no_count) || 0));
      go('shcart');
    } catch (e) {
      toast(/not found|404/i.test(String(e.message || '')) ? 'دالة استيراد الإكسل لسه مش موجودة على السيرفر' : 'مقدرناش نقرا الملف');
    }
  };
  inp.click();
}

/* ================= المستخدمين والصلاحيات ================= */
function secRowsHtml(cur, disabled) {
  const LV = [['none', 'مش شايف'], ['view', 'يشوف'], ['edit', 'يعدّل']];
  return SEC.map(([id, nm]) => {
    const lv = cur[id] || 'none';
    return `<div class="pmrow"><div class="pmn">${esc(secLabel(id, nm))}</div><div class="pms">` +
      LV.map(([k, lb]) => `<div class="pmc${lv === k ? ' on' : ''}${disabled ? ' dis' : ''}" data-pms="${esc(id)}" data-pml="${k}">${esc(lb)}</div>`).join('') +
      `</div></div>`;
  }).join('');
}
async function userPermSheet(user) {
  if (document.getElementById('permWrap')) return;
  const uid = String(user.id || '');
  let role = String(user.role || 'staff');
  let brs = (user.branches || []).slice();
  let cur = {};
  /* الافتراضي = القالب، وفوقه التعديلات المحفوظة لكل واحد */
  SEC.forEach(([id]) => { const p = user.perms && user.perms[id]; cur[id] = (p === 'none' || p === 'view' || p === 'edit') ? p : defLevel(role, id); });
  let allBrs = [];
  try { allBrs = await many('branches', { limit: 100, select: 'id,name_ar,code' }); } catch (e) { allBrs = []; }
  const w = document.createElement('div');
  w.id = 'permWrap';
  w.innerHTML = `<div class="scrim" data-pmx="1"></div>
    <div class="sheet" style="max-height:94vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>صلاحيات ${esc(cleanName(user.full_name, user.email) || '—')}</b><s>${esc(user.email || '')}</s></div><div class="x" data-pmx="1">${xI}</div></div>
      <div class="lbl2" style="margin-top:14px">القالب</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${['owner','manager','supervisor','staff'].map(r => `<div class="chip${role === r ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10px" data-pmr="${r}">${esc(ACC_ROLE[r])}</div>`).join('')}</div>
      <div class="lbl2" style="margin-top:13px">الفروع اللي يشوفها</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">${(allBrs || []).map(b => `<div class="chip${brs.indexOf(String(b.id)) >= 0 ? ' on' : ''}" style="justify-content:center" data-pmb="${esc(String(b.id))}">${esc(b.name_ar || b.code || 'فرع')}</div>`).join('') || '<div class="hint">مفيش فروع</div>'}</div>
      <div class="lbl2" style="margin-top:13px">الأقسام</div>
      <div id="pmList">${secRowsHtml(cur)}</div>
      <div class="terr" id="pmErr"></div>
      <div class="okbtn" id="pmGo">${checkI}حفظ الصلاحيات</div>
      <div class="btn cream" data-pmx="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('permWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-pmx]').forEach(el => { el.onclick = close; });
  document.querySelectorAll('[data-pmr]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-pmr]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); role = el.getAttribute('data-pmr');
      SEC.forEach(([id]) => { cur[id] = defLevel(role, id); });
      const l = document.getElementById('pmList'); if (l) l.innerHTML = secRowsHtml(cur);
      bindSecChips();
    };
  });
  document.querySelectorAll('[data-pmb]').forEach(el => {
    el.onclick = () => {
      const id = el.getAttribute('data-pmb');
      const i = brs.indexOf(id);
      if (i >= 0) brs.splice(i, 1); else brs.push(id);
      el.classList.toggle('on', brs.indexOf(id) >= 0);
    };
  });
  function bindSecChips() {
    document.querySelectorAll('[data-pms]').forEach(el => {
      el.onclick = () => {
        const sec = el.getAttribute('data-pms'), lv = el.getAttribute('data-pml');
        cur[sec] = lv;
        document.querySelectorAll('[data-pms="' + sec + '"]').forEach(o => o.classList.toggle('on', o.getAttribute('data-pml') === lv));
      };
    });
  }
  bindSecChips();
  const goB = document.getElementById('pmGo');
  goB.onclick = async () => {
    sheetErr('pmErr', '');
    if (!brs.length) return sheetErr('pmErr', 'اختار فرع واحد على الأقل');
    goB.classList.add('busy'); goB.textContent = 'بيحفظ…';
    try {
      const r = await rpcTry('rpc_perm_set_user', [
        { p_user_id: uid, p_role: role, p_branch_ids: brs, p_perms: cur },
        { user_id: uid, role: role, branch_ids: brs, perms: cur }
      ]);
      if (!r || !r.ok) throw new Error(((r && r.data && (r.data.error || r.data.message)) || 'http_' + ((r && r.status) || 0)));
      close(); toast('الصلاحيات اتحفظت');
      if (S.screen === 'permissions') go('permissions');
    } catch (e) {
      goB.classList.remove('busy'); goB.innerHTML = checkI + 'حفظ الصلاحيات';
      const em = String(e.message || '');
      sheetErr('pmErr', /forbidden/i.test(em) ? 'مش مسموح لك تغيّر صلاحيات' : (/does not exist|Could not find|PGRST20|schema cache/i.test(em) ? 'دالة الحفظ لسه مش موجودة على السيرفر — محتاجة تتعمل' : srvMsg(e)));
    }
  };
}
/* الدعوة بقت على edge function: بيعمل مستخدم auth بالـadmin API وبيرجّع لينك جاهز */
async function permInviteFn(body) {
  const r = await fetch(CFG.url + '/functions/v1/perm-invite', {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const m = (j && (j.error || j.message || j.msg)) || ('http_' + r.status);
    const e = new Error(m); e.status = r.status; throw e;
  }
  if (j && j.ok === false) { const e = new Error(j.error || 'failed'); e.status = 200; throw e; }
  return j || {};
}
/* إيميل «حدد الباسورد» — بيتبعت من Supabase Auth نفسه (مش من SQL) */
async function sendResetEmail(email) {
  try {
    const r = await fetch(CFG.url + '/auth/v1/recover', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': CFG.key },
      body: JSON.stringify({ email: email })
    });
    if (r.ok) return { ok: true };
    const j = await r.json().catch(() => null);
    return { ok: false, msg: (j && (j.msg || j.error_description || j.error)) || ('خطأ ' + r.status) };
  } catch (e) { return { ok: false, msg: String(e.message || e) }; }
}
function inviteDoneSheet(email, name, sent, data) {
  const link = (data && (data.action_link || data.link || data.invite_link)) || '';
  const msg = 'أهلاً ' + (name || '') + '،\nتم عملك مستخدم على تطبيق إدارة صيدلية د. وسام بإيميل: ' + email +
    '\nافتح التطبيق واضغط «نسيت الباسورد» واكتب الإيميل ده، وهتوصلك رسالة تحدد منها الباسورد.';
  const w = document.createElement('div');
  w.id = 'invDoneWrap';
  w.innerHTML = `<div class="scrim" data-inv-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>الدعوة اتعملت</b><s>${esc(email)}</s></div><div class="x" data-inv-x="1">${xI}</div></div>
      <div class="note" style="margin-top:12px">${sent && sent.ok
        ? 'بعتناه إيميل فيه لينك يحدد منه الباسورد. لو مفيش إيميل، بص في الـSpam.'
        : 'الإيميل مالوش يتبعت أوتوماتيك دلوقتي' + (sent && sent.msg ? ' (' + esc(sent.msg) + ')' : '') + '. ابعتله النص اللي تحت.'}</div>
      ${link ? `<div class="note" style="margin-top:8px;direction:ltr;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(link)}">${esc(link)}</div><div class="btn" id="invCopyLink" style="margin-top:8px">انسخ اللينك</div>` : ''}
      <div class="btn cream" id="invCopyMsg" style="margin-top:10px">انسخ نص الدعوة</div>
      <div class="btn cream" data-inv-x="1">قفل</div>
    </div>`;
  document.body.appendChild(w);
  document.querySelectorAll('[data-inv-x]').forEach(el => { el.onclick = () => { const x = document.getElementById('invDoneWrap'); if (x) x.remove(); }; });
  const cl = document.getElementById('invCopyLink'); if (cl) cl.onclick = () => copyText(link);
  const cm = document.getElementById('invCopyMsg'); if (cm) cm.onclick = () => copyText(msg);
}
async function inviteSheet() {
  if (document.getElementById('invWrap')) return;
  let role = 'supervisor';
  let brs = [];
  let allBrs = [];
  try { allBrs = await many('branches', { limit: 100, select: 'id,name_ar,code' }); } catch (e) { allBrs = []; }
  const w = document.createElement('div');
  w.id = 'invWrap';
  w.innerHTML = `<div class="scrim" data-invx="1"></div>
    <div class="sheet" style="max-height:94vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>دعوة مستخدم</b><s>يبعتله لينك يعمل باسورد</s></div><div class="x" data-invx="1">${xI}</div></div>
      <div class="fld" style="margin-top:14px"><span>الإيميل</span><input id="invEmail" type="email" dir="ltr" inputmode="email" placeholder="name@mail.com" style="text-align:left" maxlength="80"></div>
      <div class="fld" style="margin-top:10px"><span>الاسم</span><input id="invName" type="text" maxlength="60"></div>
      <div class="lbl2" style="margin-top:13px">القالب</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">${['manager','supervisor','staff'].map(r => `<div class="chip${role === r ? ' on' : ''}" style="justify-content:center" data-invr="${r}">${esc(ACC_ROLE[r])}</div>`).join('')}</div>
      <div class="lbl2" style="margin-top:13px">الفروع</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">${(allBrs || []).map(b => `<div class="chip" style="justify-content:center" data-invb="${esc(String(b.id))}">${esc(b.name_ar || b.code || 'فرع')}</div>`).join('') || '<div class="hint">مفيش فروع</div>'}</div>
      <div class="terr" id="invErr"></div>
      <div class="okbtn" id="invGo">${checkI}ابعت الدعوة</div>
      <div class="btn cream" data-invx="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('invWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-invx]').forEach(el => { el.onclick = close; });
  document.querySelectorAll('[data-invr]').forEach(el => { el.onclick = () => { document.querySelectorAll('[data-invr]').forEach(o => o.classList.remove('on')); el.classList.add('on'); role = el.getAttribute('data-invr'); }; });
  document.querySelectorAll('[data-invb]').forEach(el => { el.onclick = () => { const id = el.getAttribute('data-invb'); const i = brs.indexOf(id); if (i >= 0) brs.splice(i, 1); else brs.push(id); el.classList.toggle('on', brs.indexOf(id) >= 0); }; });
  const goB = document.getElementById('invGo');
  goB.onclick = async () => {
    sheetErr('invErr', '');
    const em = String((document.getElementById('invEmail') || {}).value || '').trim();
    const nm = String((document.getElementById('invName') || {}).value || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return sheetErr('invErr', 'اكتب إيميل صحيح');
    if (!nm) return sheetErr('invErr', 'اكتب اسم المستخدم');
    if (!brs.length) return sheetErr('invErr', 'اختار فرع واحد على الأقل');
    goB.classList.add('busy'); goB.textContent = 'بيبعت…';
    try {
      const perms = {};
      SEC.forEach(([id]) => { perms[id] = defLevel(role, id); });
      const data = await permInviteFn({ email: em, name: nm, role: role, branch_ids: brs, perms: perms });
      close();
      const sent = await sendResetEmail(em);
      inviteDoneSheet(em, nm, sent, data || {});
      if (S.screen === 'permissions') setTimeout(() => go('permissions'), 60);
    } catch (e) {
      goB.classList.remove('busy'); goB.innerHTML = checkI + 'ابعت الدعوة';
      const em2 = String(e.message || '');
      sheetErr('invErr', /forbidden|403/i.test(em2) ? 'مش مسموح لك تدعو مستخدمين'
        : /exists/i.test(em2) ? 'المستخدم ده متضاف قبل كده — افتح صلاحياته من القايمة'
        : (/not found|404|does not exist/i.test(em2) ? 'دالة الدعوة مش موجودة على السيرفر' : srvMsg(e)));
    }
  };
}
async function permAuditScreen() {
  root().innerHTML = `<div class="sc">${shd('سجل الصلاحيات', 'مين غيّر إيه وامتى')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '';
  try { rows = await many('perm_audit', { limit: 100, order: 'at.desc', select: 'at,actor_name,target_name,section_id,old_level,new_level' }); }
  catch (e) { err = 'سجل التغييرات لسه مش موجود على السيرفر'; }
  const LV = { none: 'مش شايف', view: 'يشوف', edit: 'يعدّل' };
  root().innerHTML = `<div class="sc">${shd('سجل الصلاحيات', 'مين غيّر إيه وامتى', rows.length ? fmt(rows.length) : '')}
    ${err ? errBox(err) : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map(r => `<div class="row"><div class="ic" style="background:#E7F0EB">${sv('key')}</div><div class="rt"><b>${esc(r.target_name || '—')}</b><span>${esc(dbLabel(String(r.section_id || '')) + ' · ' + (LV[r.old_level] || r.old_level || '—') + ' → ' + (LV[r.new_level] || r.new_level || '—'))}</span></div><div class="rv" style="font-size:10px">${esc(dtW(r.at))}</div></div>`).join('') + `</div>`) : (err ? '' : emptyBox('مفيش تغييرات مسجلة'))}
  </div>${nav(4)}`;
  bindUI();
}
async function permissionsScreen() {
  if (!canView('permissions')) return noPermScreen('permissions');
  root().innerHTML = `<div class="sc">${shd('المستخدمين والصلاحيات', 'مين يشوف إيه')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let users = [], brs = [], ub = [], err = '', permsBy = {};
  try { users = await many('profiles', { limit: 100, order: 'full_name.asc', select: 'id,full_name,email,role,is_active,branch_id' }); } catch (e) { err = srvMsg(e); }
  try { brs = await many('branches', { limit: 100, select: 'id,name_ar,code' }); } catch (e) { brs = []; }
  try { ub = await many('user_branches', { limit: 500, select: 'user_id,branch_id' }); } catch (e) { ub = null; }
  try { const pr = await many('user_permissions', { limit: 1000, select: 'user_id,section_id,level' }); (pr || []).forEach(r => { const k = String(r.user_id); (permsBy[k] = permsBy[k] || {})[String(r.section_id)] = String(r.level || 'none'); }); } catch (e) {}
  const bname = {}; (brs || []).forEach(b => { bname[String(b.id)] = b.name_ar || b.code || 'فرع'; });
  const brOf = (u) => {
    if (ub) { const mine = ub.filter(x => String(x.user_id) === String(u.id)).map(x => String(x.branch_id)); if (mine.length) return mine; }
    return u.branch_id ? [String(u.branch_id)] : [];
  };
  const list = (users || []).map(u => ({ id: u.id, full_name: u.full_name, email: u.email, role: u.role || 'staff', active: u.is_active !== false, branches: brOf(u), perms: permsBy[String(u.id)] || {} }));
  const canManage = canEdit('permissions');
  root().innerHTML = `<div class="sc">${shd('المستخدمين والصلاحيات', 'مين يشوف إيه', list.length ? fmt(list.length) + ' مستخدم' : '')}
    ${err ? errBox(err) : ''}
    ${ub === null ? `<div class="note">جدول فروع المستخدمين لسه مش موجود — الفروع بتتقرا من حساب كل واحد.</div>` : ''}
    ${canManage ? `<div style="display:flex;gap:7px;margin-top:12px"><div class="chip on" id="pmInvite" style="flex:1;justify-content:center">+ دعوة مستخدم</div><div class="chip" id="pmAudit" style="flex:1;justify-content:center">سجل التغييرات</div></div>` : ''}
    ${list.length ? card(`<div class="rows">` + list.map(u => `<div class="row" data-pmu="${esc(String(u.id))}" style="cursor:pointer"><div class="ic" style="background:#E7F0EB">${sv('user')}</div><div class="rt"><b>${esc(cleanName(u.full_name, u.email) || '—')}${u.active ? '' : '<span class="mtpend" style="background:#FDECEC;color:#8B2B2B">موقوف</span>'}</b><span>${esc((ACC_ROLE[u.role] || u.role) + ' · ' + (u.branches.map(b => bname[b] || '—').join(' + ') || 'من غير فرع'))}</span></div><div style="display:flex;color:#9AA8A1">${chevL}</div></div>`).join('') + `</div>`) : emptyBox('مفيش مستخدمين')}
    <div class="note">القالب بيدي صلاحيات جاهزة، وبعد كده تقدر تعدّل كل قسم لوحده لكل واحد.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-pmu]').forEach(el => {
    el.onclick = () => { const u = list.filter(x => String(x.id) === el.getAttribute('data-pmu'))[0]; if (u) userPermSheet(u); };
  });
  const inv = document.getElementById('pmInvite'); if (inv) inv.onclick = () => inviteSheet();
  const aud = document.getElementById('pmAudit'); if (aud) aud.onclick = () => go('permaudit');
}

/* ---------- الأقسام ---------- */
async function sectionsScreen() {
  root().innerHTML = `<div class="sc">${shd('الأقسام', 'أقسام الأصناف')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let rows = [], err = '';
  try { rows = await many('v_categories', { limit: 60, order: 'items_count.desc' }); }
  catch (e) { err = e.message || 'تعذر تحميل الأقسام'; }
  const total = rows.reduce((a, x) => a + (num(x.items_count) || 0), 0);
  root().innerHTML = `<div class="sc">${shd('الأقسام', 'أقسام الأصناف', rows.length ? fmt(rows.length) + ' قسم' : '')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    ${rows.length ? card(`<div class="rows">` + rows.map(x => row('tag', '#E8EFF3', x.category || 'من غير قسم', 'صنف مسجل', `<div class="rv val">${fmt(num(x.items_count))}</div>`)).join('') + `</div>`) : card(`<div class="lbl2">مفيش أقسام</div>`)}
    ${rows.length ? card(moneyCard('إجمالي الأصناف', fmt(total), 'صنف', 'الأقسام', fmt(rows.length), '')) : ''}
  </div>${nav(4)}`;
  bindUI();
}

/* ---------- الإعدادات ---------- */
/* الموقع بيتحسب متحدد بس لو فيه إحداثيين حقيقيين — 0,0 مش موقع، ده معناه "لسه ماتحددش" */
const locIsSet = (r) => !!(r && r.lat !== null && r.lat !== undefined && r.lng !== null && r.lng !== undefined
  && !(Number(r.lat) === 0 && Number(r.lng) === 0));

async function settingsScreen() {
  const mail = (S.session && S.session.email) || '';
  let p = S.profile || {};
  /* صف الفرع: بناخد منه الاسم وحالة الموقع في قراءة واحدة، وبنسقط للقراءة الأصغر لو الأعمدة مش موجودة */
  let locSt = null;
  if (CFG.branch) {
    try {
      const br = await many('branches', { select: 'name_ar,code,lat,lng', id: 'eq.' + CFG.branch });
      if (br && br[0]) { locSt = locIsSet(br[0]); if (!S.branchName) S.branchName = br[0].name_ar || br[0].code || ''; }
    } catch (e) {
      try { const br = await many('branches', { select: 'name_ar,code', id: 'eq.' + CFG.branch }); if (br && br[0] && !S.branchName) S.branchName = br[0].name_ar || br[0].code || ''; } catch (e2) {}
    }
  }
  if (!p.role && mail) {
    try { const pr = await many('profiles', { select: 'full_name,role,is_active,avatar_url', email: 'eq.' + mail }); if (pr && pr[0]) { p = Object.assign({}, p, pr[0]); S.profile = p; } } catch (e) {}
  }
  const nm = p.full_name || mail || '—';
  const roleLbl = { owner: 'مالك', admin: 'أدمن', manager: 'مدير', staff: 'موظف', employee: 'موظف' }[p.role] || '';
  root().innerHTML = `<div class="sc">${shd('الإعدادات', 'الحساب والتطبيق')}
    ${card(`<div class="row" data-go="profile" style="display:flex;align-items:center;gap:12px;padding:2px 0"><div style="width:46px;height:46px;border-radius:16px;overflow:hidden;background:#F6EFD9;display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:800;color:#0F3D33;flex:0 0 auto"><img data-av src="${esc(avatarUrl())}" onerror="this.onerror=null;this.src=phSvg('؟')" alt="" style="width:100%;height:100%;object-fit:cover"></div><div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nm)}</div><div style="font-size:10.5px;font-weight:600;color:var(--muted);direction:ltr;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(mail)}</div></div>${p.role ? `<div class="tag">${esc(roleLbl)}</div>` : ''}<div style="display:flex;color:#9AA8A1;flex:0 0 auto">${chevL}</div></div>`)}
    ${card(`<div class="rows">
      ${row('shield', '#E7F0EB', 'الصلاحية', p.role ? 'الحساب مربوط بالفرع' : 'مفيش صلاحية مسجلة للحساب', `<div class="rv">${esc(p.is_active === false ? 'موقوف' : 'نشط')}</div>`)}
      ${row('tag', '#F6EFD9', 'الفرع', 'الفرع المسجل عليه الحساب', `<div class="rv">${esc(S.branchName || '—')}</div>`)}
      ${row('gear', '#E8EFF3', 'نسخة التطبيق', 'بتتحدث مع كل بناء جديد', `<div class="rv">v${APPVER}</div>`)}
    </div>`)}
    ${card(`<div class="rows"><div class="row" data-go="logout"><div class="ic" style="background:#F3EDE0">${sv('power')}</div><div class="rt"><b>تسجيل خروج</b><span>هترجع لشاشة الدخول</span></div></div></div>`)}
    <div class="note">البيانات بتتقرأ من قاعدة بيانات الفرع مباشرة، والتطبيق بيستخدم صلاحية قراءة بس.</div>
  </div>${nav(4)}`;
  bindUI();
}



/* خريطة معاينة من بلاطات OpenStreetMap مباشرة — مفيش أي مفتاح ولا خدمة خارجية */
function lon2tile(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
function lat2tile(lat, z) { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
const MAP = { lat: 0, lng: 0, z: 16, radius: 150, W: 322, H: 190, ready: false };
function tile2lon(tx, z) { return tx / Math.pow(2, z) * 360 - 180; }
function tile2lat(ty, z) { const n = Math.PI - 2 * Math.PI * ty / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
function mapShift(lat, lng, z, dxPx, dyPx) {
  /* تحريك الخريطة بمقدار (dxPx, dyPx) بكسل → مركز جديد */
  const tx = lon2tile(lng, z) - dxPx / 256;
  const ty = lat2tile(lat, z) - dyPx / 256;
  return { lat: tile2lat(ty, z), lng: tile2lon(tx, z) };
}
function mapTilesHtml(lat, lng, z, W, H, radius, dx, dy) {
  dx = dx || 0; dy = dy || 0;
  const tx = lon2tile(lng, z), ty = lat2tile(lat, z);
  const bx = Math.floor(tx), by = Math.floor(ty);
  const px = (tx - bx) * 256, py = (ty - by) * 256;
  const mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, z);
  const rpx = Math.max(8, radius / mpp);
  const offX = W / 2 - (256 + px) + dx, offY = H / 2 - (256 + py) + dy;
  let imgs = '';
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const X = bx + i, Y = by + j;
    imgs += `<img src="https://tile.openstreetmap.org/${z}/${X}/${Y}.png" alt="" draggable="false" style="position:absolute;left:${Math.round(offX + (i + 1) * 256)}px;top:${Math.round(offY + (j + 1) * 256)}px;width:256px;height:256px;max-width:none;border-radius:0;pointer-events:none" onerror="this.style.display='none'">`;
  }
  const dia = Math.round(2 * rpx);
  const ring = `<div style="position:absolute;left:${Math.round(W / 2 - dia / 2)}px;top:${Math.round(H / 2 - dia / 2)}px;width:${dia}px;height:${dia}px;border:2px solid rgba(15,61,51,.6);background:rgba(29,91,72,.15);border-radius:50%;pointer-events:none"></div>
    <div style="position:absolute;left:${W / 2 - 6}px;top:${H / 2 - 6}px;width:12px;height:12px;border-radius:50%;background:#0F3D33;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.45);pointer-events:none"></div>`;
  return imgs + ring;
}
function mapDist(aLat, aLng, bLat, bLng) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
function mapPaint() {
  const el = document.getElementById('locMap');
  if (!el) return;
  el.innerHTML = mapTilesHtml(MAP.lat, MAP.lng, MAP.z, MAP.W, MAP.H, MAP.radius);
  const c = document.getElementById('locCoord');
  if (c) c.textContent = MAP.lat.toFixed(6) + ', ' + MAP.lng.toFixed(6);
  const zz = document.getElementById('locZoom');
  if (zz) zz.textContent = 'z' + MAP.z;
  const dEl = document.getElementById('locDist');
  if (dEl && MAP.saved) {
    const d = mapDist(MAP.saved.lat, MAP.saved.lng, MAP.lat, MAP.lng);
    dEl.textContent = d < 3 ? 'الدبوس على الموقع المحفوظ' : ('المسافة من الموقع المحفوظ: ' + fmt(d) + ' متر');
    const rb = document.getElementById('locReset');
    if (rb) rb.style.display = d < 3 ? 'none' : '';
  }
}
function mapBind() {
  const el = document.getElementById('locMap');
  if (!el) return;
  MAP.W = el.clientWidth || 322; MAP.H = el.clientHeight || 190;
  mapPaint();
  let drag = null, pinch = null;
  const pts = new Map();
  const dist = () => { const a = [...pts.values()]; return a.length === 2 ? Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) : 0; };
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-zoom]')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
    if (pts.size === 2) { pinch = { d: dist() }; drag = null; }
  });
  el.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const d = dist();
      if (pinch.d && Math.abs(d - pinch.d) > 45) {
        MAP.z = Math.max(14, Math.min(18, MAP.z + (d > pinch.d ? 1 : -1)));
        pinch.d = d; mapPaint();
      }
      return;
    }
    if (!drag) return;
    drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y;
    const el2 = document.getElementById('locMap');
    const layer = el2 && el2.firstChild ? el2 : null;
    if (layer) { /* حركة ناعمة بدون إعادة تحميل بلاطات */ const kids = el2.children; for (let i = 0; i < kids.length; i++) kids[i].style.transform = 'translate(' + drag.dx + 'px,' + drag.dy + 'px)'; }
    const n = mapShift(MAP.lat, MAP.lng, MAP.z, drag.dx, drag.dy);
    const c = document.getElementById('locCoord');
    if (c) c.textContent = n.lat.toFixed(6) + ', ' + n.lng.toFixed(6);
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (drag && (Math.abs(drag.dx) > 2 || Math.abs(drag.dy) > 2)) {
      const n = mapShift(MAP.lat, MAP.lng, MAP.z, drag.dx, drag.dy);
      MAP.lat = n.lat; MAP.lng = n.lng;
    }
    drag = null;
    mapPaint();
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    MAP.z = Math.max(14, Math.min(18, MAP.z + (e.deltaY < 0 ? 1 : -1)));
    mapPaint();
  }, { passive: false });
}

/* ---------- موقع الفرع (v0.49) ----------
   القراءة بتشتغل حتى لو lat/lng = null — دي حالة طبيعية قبل التحديد، مش عطل.
   الخطأ الأحمر للحالات الحقيقية بس (شبكة · صلاحية · سيرفر) وبسببها الفعلي. */
function locReadErr(e) {
  const st = e && e.status ? Number(e.status) : 0;
  const c = String((e && (e.code || e.message)) || '');
  if (st === 0 || /network|Failed to fetch|Load failed/i.test(c)) return 'مفيش نت — اتأكد من الاتصال وجرّب تاني.';
  if (st === 401 || st === 403 || /jwt|permission|not_authenticated|forbidden/i.test(c)) return 'الجلسة أو الصلاحية رفضت قراءة الفرع — سجّل خروج ودخول تاني.';
  return 'السيرفر رجّع خطأ (' + st + ') وهو بيقرا الفرع. جرّب تحديث الشاشة.';
}
/* ---------- v0.55: الموقع لكل فرع لوحده، ومكانه الوحيد «حضور وانصراف» ----------
   LOC_BR بيتحدد من كارت الموقع في شاشة الحضور، وبعدها شاشة الموقع بتقرا وتحفظ على الفرع ده. */
let LOC_BR = '';
const locBranch = () => String(LOC_BR || CFG.branch || '');
async function branchesLoc() {
  const c = S.cache.brlocs;
  if (c && Date.now() - c.at < 60000) return c.v;
  /* نفس أسلوب branchRow: أعرض اختيار وننزل لحد ما السيرفر يقبل — عمود ناقص ميقفلش الشاشة */
  const opts = [
    { select: 'id,name_ar,code,lat,lng,radius_m', limit: 50 },
    { select: 'id,name_ar,lat,lng,radius_m', limit: 50 },
    { select: 'id,name_ar,code,lat,lng', limit: 50 },
    { select: 'id,name_ar,lat,lng', limit: 50 },
    { select: 'id,name_ar', limit: 50 }
  ];
  let rows = [];
  for (let i = 0; i < opts.length; i++) {
    try { rows = await many('branches', opts[i]); break; } catch (e) {}
  }
  const v = (rows || []).filter(x => x && x.id).map(x => ({
    id: String(x.id),
    name: x.name_ar || x.code || 'فرع',
    lat: (x.lat === undefined ? null : x.lat),
    lng: (x.lng === undefined ? null : x.lng),
    radius: Math.round(Number(x.radius_m !== undefined && x.radius_m !== null ? x.radius_m : x.radius) || 150),
    set: locIsSet(x)
  }));
  S.cache.brlocs = { at: Date.now(), v: v };
  return v;
}
/* كارت الموقع: ملخص لما يكون متحفظ + زرار تعديل بس · وحالة واضحة وزرار رفع لما ميكونش فيه موقع */
function locCardHtml(rows, curB) {
  const can = canEdit('team');
  const list = curB ? (rows || []).filter(b => b.id === String(curB)) : (rows || []);
  if (!list.length) return card(`<div class="lbl2">موقع الحضور</div><div class="note2">مش قادر أقرا فروع دلوقتي — ارجع للشاشة تاني.</div>`);
  const one = list.length === 1;
  const it = (b) => {
    const st = !!b.set;
    const head = `<div style="display:flex;align-items:center;gap:10px">
        <div class="ic" style="background:${st ? '#E7F0EB' : '#F6EFD9'};width:40px;height:40px;border-radius:13px">${sv('shield')}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:12.5px;font-weight:800">${one ? 'موقع الفرع' : esc(b.name)}</div>
          <div style="font-size:10.5px;font-weight:800;color:${st ? '#1E5E4A' : '#8B5A16'};margin-top:2px">${one ? esc(b.name) + ' · ' : ''}${st ? '✓ الموقع متحدد' : 'الفرع ده ملوش موقع لسه'}</div>
        </div>
      </div>`;
    const det = st
      ? `<div class="kv" style="margin-top:8px"><span>الموقع المحفوظ</span><b dir="ltr">${Number(b.lat).toFixed(6)}, ${Number(b.lng).toFixed(6)}</b></div>
         <div class="kv"><span>النطاق</span><b>${fmt(b.radius)} متر</b></div>`
      : `<div class="note2" style="margin-top:6px">ارفع الموقع وانت واقف في الصيدلية، والموظف بيسجّل حضوره جوه النطاق بس.</div>`;
    const btn = can ? `<div class="btn ghost" style="margin-top:10px" data-locbr="${esc(b.id)}">${st ? 'تعديل الموقع' : 'ارفع الموقع'}</div>` : '';
    return `<div style="padding:${one ? '0' : '11px 0'};${one ? '' : 'border-top:1px solid rgba(15,61,51,.08)'}">${head}${det}${btn}</div>`;
  };
  return card(`<div class="lbl2">موقع الحضور</div>` + list.map(it).join(''));
}
async function branchRow() {
  /* بنجرّب أعرض اختيار وننزل لحد ما السيرفر يقبله — عمود ناقص ميقفلش الشاشة */
  /* العمود الحقيقي اسمه radius_m — «radius» مش موجود، وكان بيخلي النطاق يرجع دايمًا 150 */
  const opts = [
    { select: 'name_ar,code,lat,lng,radius_m', id: 'eq.' + locBranch() },
    { select: 'name_ar,lat,lng,radius_m', id: 'eq.' + locBranch() },
    { select: 'name_ar,code,lat,lng,radius', id: 'eq.' + locBranch() },
    { select: 'name_ar,lat,lng,radius', id: 'eq.' + locBranch() },
    { select: 'name_ar,lat,lng', id: 'eq.' + locBranch() },
    { select: 'name_ar', id: 'eq.' + locBranch() }
  ];
  let last = null;
  for (let i = 0; i < opts.length; i++) {
    try { const r = await many('branches', opts[i]); return { row: (r && r[0]) || null, err: null }; }
    catch (e) { last = e; }
  }
  return { row: null, err: last };
}
async function locDiagFill() {
  const el = document.getElementById('locDiag');
  if (!el) return;
  const rows = [];
  let host = 'مش معروف';
  /* الغلاف بيدعم موقع الويب فيو من غير أي جسر JS، فالمعيار هو وجود الخدمة نفسها مش وجود IdaratHost */
  try { host = navigator.geolocation ? 'الواجهة شايفة خدمة الموقع' : 'الواجهة مش شايفة خدمة موقع'; } catch (e) { host = 'مش قادر أقراه'; }
  rows.push('دعم الموقع في الغلاف: ' + host);
  rows.push('خدمة الموقع في الويب فيو: ' + (navigator.geolocation ? 'موجودة' : 'مش موجودة'));
  let perm = 'مش معروف';
  try {
    if (navigator.permissions && navigator.permissions.query) {
      const p = await navigator.permissions.query({ name: 'geolocation' });
      perm = p.state === 'granted' ? 'ممنوح' : (p.state === 'denied' ? 'مرفوض' : 'لسه ماتسألش');
    }
  } catch (e) { perm = 'المتصفح مش بيقول'; }
  rows.push('إذن الموقع: ' + perm);
  rows.push('آخر محاولة: ' + (S.ui.geoLast || 'لسه مفيش محاولة من الشاشة دي'));
  el.innerHTML = rows.map(function (r) { return '<div>' + esc(r) + '</div>'; }).join('');
}
async function branchlocScreen() {
  root().innerHTML = `<div class="sc">${shd('موقع الفرع', 'نطاق الحضور')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  const got = await branchRow();
  const br = got.row;
  const err = got.err ? locReadErr(got.err) : '';
  const has = locIsSet(br);
  const rad = Math.round(Number(br && (br.radius_m !== undefined && br.radius_m !== null ? br.radius_m : br.radius)) || 150);
  const lat = has ? Number(br.lat) : null, lng = has ? Number(br.lng) : null;
  const when = br && br.updated_at ? String(br.updated_at).slice(0, 16).replace('T', ' ') : '';
  const brCached = ((S.cache.brlocs && S.cache.brlocs.v) || []).filter(b => b.id === locBranch())[0];
  const brName = (br && (br.name_ar || br.code)) || (brCached && brCached.name) || (S.profile && S.profile.branch_name) || '';
  root().innerHTML = `<div class="sc" style="padding-bottom:100px">${shd('موقع الفرع', brName || 'نطاق الحضور بالموقع')}
    ${err ? `<div class="err">${esc(err)}</div>` : ''}
    <div class="c" style="margin-top:12px;padding:14px">
      <div class="lbl2" style="margin:0 0 8px">${brName ? esc(brName) + ' · ' : ''}حالة الموقع</div>
      <div id="locStateTxt" style="border-radius:12px;padding:9px 11px;font-size:11.5px;font-weight:800;background:${has ? '#E7F0EB' : '#F6EFD9'};color:${has ? '#0F3D33' : '#7A5A16'};border:1px solid ${has ? 'rgba(15,61,51,.12)' : 'rgba(122,90,22,.16)'}">${has ? '✓ الموقع متحدد' : 'الفرع ده ملوش موقع لسه'}</div>
      <div class="note2" id="locStateNote" style="margin-top:8px">${has ? 'الحضور بالموقع شغال على الفرع ده.' : 'الفرع ده ملوش موقع لسه — اضغط «استخدم موقفي الحالي» وانت واقف في الصيدلية، وبعدها احفظ.'}</div>
      <div id="locMapBox" style="margin-top:10px;${has ? '' : 'display:none'}">
        <div style="position:relative">
          <div id="locMap" style="position:relative;height:168px;overflow:hidden;border-radius:14px;background:#E7EDE6;touch-action:none;cursor:grab"></div>
          <div style="position:absolute;top:8px;left:8px;display:flex;flex-direction:column;gap:6px">
            <div data-zoom="1" style="width:30px;height:30px;border-radius:10px;background:#fff;border:1px solid rgba(15,61,51,.12);display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:900;color:#0F3D33;cursor:pointer;box-shadow:0 2px 8px rgba(15,61,51,.12)">+</div>
            <div data-zoom="-1" style="width:30px;height:30px;border-radius:10px;background:#fff;border:1px solid rgba(15,61,51,.12);display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:900;color:#0F3D33;cursor:pointer;box-shadow:0 2px 8px rgba(15,61,51,.12)">−</div>
          </div>
          <div id="locZoom" style="position:absolute;bottom:8px;left:8px;background:rgba(15,61,51,.75);color:#F7F1E6;font-size:9px;font-weight:800;padding:3px 7px;border-radius:8px">z16</div>
        </div>
        <div class="note2" style="margin-top:6px">اسحب الخريطة وظبّط الدبوس على باب الصيدلية.</div>
        <div class="note2" id="locDist" style="margin-top:4px;color:#0F3D33;font-weight:800"></div>
        <div class="btn ghost" id="locReset" style="margin-top:8px;display:none">رجّع للفرع المحفوظ</div>
      </div>
      <div class="kv" id="locCoordRow" style="margin-top:10px;${has ? '' : 'display:none'}"><span>الإحداثيات</span><b id="locCoord" dir="ltr">${has ? lat.toFixed(6) + ', ' + lng.toFixed(6) : '—'}</b></div>
      <div class="kv" id="locWhenRow" style="${when ? '' : 'display:none'}"><span>آخر تحديث</span><b id="locWhen" dir="ltr">${esc(when)}</b></div>
    </div>
    <div class="c" style="margin-top:12px;padding:14px">
      <div class="lbl2" style="margin:0 0 8px">نطاق الحضور: <b id="radVal">${fmt(rad)}</b> متر</div>
      <input id="radRange" type="range" min="20" max="2000" step="10" value="${rad}" style="width:100%">
      <div class="note2" style="margin-top:4px">الموظف يقدر يسجّل حضور جوه الدايرة دي بس.</div>
    </div>
    <div class="btn ghost" id="locGps" style="margin-top:12px">${has ? 'استخدم موقفي الحالي (GPS)' : 'استخدم موقفي الحالي (GPS) · ابدأ من هنا'}</div>
    <div class="btn" id="locGo" style="margin-top:8px${has ? '' : ';opacity:.55'}">حفظ موقع الفرع</div>
    <div class="note2" id="locMsg" style="margin-top:8px"></div>
    <div class="c" style="margin-top:10px;padding:12px">
      <div class="lbl2" style="margin:0 0 6px">تشخيص الموقع</div>
      <div id="locDiag" style="font-size:9.5px;line-height:1.8;font-weight:700;color:#3F5148">بيتفحص…</div>
    </div>
  </div>${nav(4)}`;
  bindUI();
  const msgEl = () => document.getElementById('locMsg');
  const say = (t, col) => { const m = msgEl(); if (m) { m.textContent = t; m.style.color = col || ''; m.style.fontWeight = col ? '800' : ''; } };
  const showMap = () => {
    const box = document.getElementById('locMapBox'); if (box) box.style.display = '';
    const cr = document.getElementById('locCoordRow'); if (cr) cr.style.display = '';
    const w = document.getElementById('locWhenRow'); if (w) w.style.display = '';
    mapBind();
  };
  locDiagFill();
  if (has) { MAP.lat = lat; MAP.lng = lng; MAP.z = 16; MAP.radius = rad; MAP.saved = { lat: lat, lng: lng }; mapBind(); }
  else { MAP.saved = null; MAP.radius = rad; }
  const setState = (ok) => {
    const st = document.getElementById('locStateTxt'), nt = document.getElementById('locStateNote');
    if (st) { st.textContent = ok ? '✓ الموقع متحدد' : 'الفرع ده ملوش موقع لسه'; st.style.background = ok ? '#E7F0EB' : '#F6EFD9'; st.style.color = ok ? '#0F3D33' : '#7A5A16'; st.style.borderColor = ok ? 'rgba(15,61,51,.12)' : 'rgba(122,90,22,.16)'; }
    if (nt && ok) nt.textContent = 'الحضور بالموقع شغال على الفرع ده.';
  };
  document.querySelectorAll('[data-zoom]').forEach(b => {
    b.onclick = (ev) => {
      ev.stopPropagation();
      MAP.z = Math.max(14, Math.min(18, MAP.z + Number(b.dataset.zoom)));
      mapPaint();
    };
  });
  const rb0 = document.getElementById('locReset');
  if (rb0) rb0.onclick = () => {
    if (!MAP.saved) return;
    MAP.lat = MAP.saved.lat; MAP.lng = MAP.saved.lng; mapPaint();
    say('رجعت للموقع المحفوظ.');
  };
  const rr = document.getElementById('radRange');
  if (rr) rr.oninput = () => { const v = document.getElementById('radVal'); if (v) v.textContent = fmt(Number(rr.value)); MAP.radius = Number(rr.value) || 150; mapPaint(); };
  const gpsBtn = document.getElementById('locGps');
  const saveBtn = document.getElementById('locGo');
  const setSaveOn = (on) => { if (!saveBtn) return; saveBtn.style.opacity = on ? '' : '.55'; saveBtn.dataset.on = on ? '1' : '0'; };
  setSaveOn(has);
  let watchId = null, best = null, t0 = 0, guard = null;
  const gpsStop = () => { if (watchId !== null) { try { navigator.geolocation.clearWatch(watchId); } catch (e) {} watchId = null; } if (guard) { clearTimeout(guard); guard = null; } };
  const gpsBtnIdle = () => { if (gpsBtn) { gpsBtn.classList.remove('busy'); gpsBtn.textContent = 'استخدم موقفي الحالي (GPS)'; } };
  const applyBest = () => {
    MAP.lat = Number(best.coords.latitude.toFixed(6));
    MAP.lng = Number(best.coords.longitude.toFixed(6));
    MAP.z = 17;
    try { showMap(); mapPaint(); } catch (e) { if (window.__geoErr === undefined) window.__geoErr = String(e && e.message || e); }
    setSaveOn(true);
    const acc = Math.round(best.coords.accuracy || 0);
    const c = document.getElementById('locCoord'); if (c) c.textContent = MAP.lat.toFixed(6) + ', ' + MAP.lng.toFixed(6);
    S.ui.geoLast = hhmmNow(Date.now()) + ' · نجحت · دقة ±' + acc + ' متر';
    locDiagFill();
    if (acc && acc <= 50) say('موقعك اتحدد بدقة ±' + acc + ' متر. ظبّط الدبوس لو محتاج واضغط «حفظ موقع الفرع».', '#0F6B4F');
    else say('دقة ضعيفة (±' + acc + ' متر). استنى شوية أو اقرب من الشباك وجرّب تاني — أو احفظ زي ما هو لو مضطر.', '#7A5A16');
  };
  const finish = () => {
    gpsStop();
    gpsBtnIdle();
    if (best) applyBest();
  };
  if (gpsBtn) gpsBtn.onclick = () => {
    if (watchId !== null) return;
    if (!navigator.geolocation) { say('الجهاز مش بيوفر خدمة الموقع للتطبيق ده.', '#8B2B2B'); return; }
    gpsBtn.classList.add('busy'); gpsBtn.textContent = 'بنجيب موقعك…';
    best = null; t0 = Date.now();
    say('لو ظهرلك طلب إذن الموقع، اقبل. بنستنى أدق قراءة…');
    const fail = (e) => {
      gpsStop(); gpsBtnIdle();
      const code = e && e.code;
      S.ui.geoLast = hhmmNow(Date.now()) + ' · فشلت (كود ' + (code === undefined ? '؟' : code) + ')';
      locDiagFill();
      if (code === 1) say('إذن الموقع مرفوض. فعّله من: إعدادات التليفون ← التطبيقات ← إدارة الصيدلية ← الصلاحيات ← الموقع ← السماح.', '#8B2B2B');
      else if (code === 2) say('الجهاز مش قادر يحدد موقعك دلوقتي — تأكد إن GPS شغال وانت بره أو جنب شباك.', '#8B2B2B');
      else if (code === 3) say('خد وقت أطول من اللازم. جرّب تاني.', '#8B2B2B');
      else say('مقدرناش نقرا موقعك — جرّب تاني.', '#8B2B2B');
    };
    try {
      watchId = navigator.geolocation.watchPosition((pos) => {
        if (!pos || !pos.coords) return;
        if (!best || (pos.coords.accuracy || 9999) < (best.coords.accuracy || 9999)) best = pos;
        const acc = Math.round((best.coords.accuracy || 0));
        say('بنستنى أدق قراءة… دلوقتي ±' + acc + ' متر');
        if ((pos.coords.accuracy || 9999) <= 25 || Date.now() - t0 > 9000) finish();
      }, fail, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
      guard = setTimeout(() => { if (watchId !== null) finish(); }, 13000);
    } catch (e) { fail({ code: 0 }); }
  };
  if (saveBtn) saveBtn.onclick = () => {
    if (!MAP.lat || !MAP.lng) { say('مفيش إحداثيات لسه — دوس «استخدم موقفي الحالي» الأول (أو حرّك الخريطة لو ظاهرة).', '#7A5A16'); return; }
    const la = Number(MAP.lat.toFixed(6)), ln = Number(MAP.lng.toFixed(6));
    const radius = Number((document.getElementById('radRange') || {}).value) || MAP.radius || 150;
    saveBtn.classList.add('busy'); saveBtn.textContent = 'بيحفظ…';
    rpcTry('rpc_set_branch_location', [{ p_branch_id: locBranch(), p_lat: la, p_lng: ln, p_radius_m: radius }]).then((res) => {
      saveBtn.classList.remove('busy'); saveBtn.textContent = 'حفظ موقع الفرع';
      if (!res.ok) {
        const code = String((res.data && (res.data.error || res.data.message)) || '');
        if (code === 'branch_location_missing') { say('الموقع لسه مش متحدد على السيرفر — دوس «استخدم موقفي الحالي» وانت في الصيدلية، وبعدها احفظ.', '#7A5A16'); return; }
        say(res.status === 0 ? 'مفيش نت — الموقع ماتحفظش. جرّب تاني.' : ('الموقع ماتحفظش · ' + apiMsg(res.data, res.status)), '#8B2B2B');
        return;
      }
      MAP.saved = { lat: la, lng: ln }; MAP.radius = radius;
      setState(true); setSaveOn(true);
      const c = document.getElementById('locCoord'); if (c) c.textContent = la.toFixed(6) + ', ' + ln.toFixed(6);
      const wr = document.getElementById('locWhenRow'); if (wr) wr.style.display = '';
      const wv = document.getElementById('locWhen'); if (wv) wv.textContent = dtCairo(new Date().toISOString());
      const d = document.getElementById('locDist'); if (d) d.textContent = 'الدبوس على الموقع المحفوظ';
      say('✓ اتحفظ · ' + la.toFixed(6) + ', ' + ln.toFixed(6) + ' · نطاق ' + radius + ' متر. الحضور بالموقع بقى شغال.', '#0F6B4F');
      locDiagFill();
      S.cache.brlocs = null; S.cache.brloc = null;
      toast('موقع الفرع اتحفظ');
      /* v0.55: بعد الحفظ بنرجع لشاشة الحضور اللي فيها الملخص وزرار «تعديل الموقع» بس */
      go('team');
      return;
    });
  };
}

/* ---------- صورتي وشخصيتي ---------- */
/* الصورة بتتعرض من الرابط اللي رجع من rpc_set_avatar — البكت عام والاسم فريد كل رفعة */
function avatarUrl() {
  const u = (S.profile && S.profile.avatar_url) || '';
  if (u) return u;
  const nm = (S.profile && (S.profile.full_name || S.profile.email)) || '';
  return phSvg(nm || '؟');
}
/* بديل محلي للشخصية لو الصورة مش وصلت — مفيش أيقونة صورة مكسورة في التطبيق */
function phSvg(name) {
  const ch = ((name || '؟').trim()[0] || '؟');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1D5B48"/><stop offset="1" stop-color="#0F3D33"/></linearGradient></defs>
    <rect width="120" height="120" rx="18" fill="url(#g)"/>
    <text x="60" y="74" font-family="Cairo,sans-serif" font-size="46" font-weight="800" fill="#F7F1E6" text-anchor="middle">${ch}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function paintAvatarSrcs() {
  const src = avatarUrl();
  document.querySelectorAll('img[data-av]').forEach(i => { if (i.getAttribute('src') !== src) i.src = src; });
}
async function refreshAvatar() { paintAvatarSrcs(); }
function toast(msg) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 3000);
}
async function applyAvatar(url) {
  S.profile = Object.assign({}, S.profile || {}, { avatar_url: url });
  await refreshAvatar();
  const st = document.getElementById('pavState');
  if (st) st.textContent = 'صورتك الحالية';
}
/* الشخصيات: ٤٠ نشطة من الجدول، المصغّرة في الجريد والأصل في شاشة التأكيد */
/* الشخصيات الجاهزة: الأسماء في الكود، والصور من الـbucket العام — المصغّرة للجريد والكاملة للقص */
const CHAR_BASE = CFG.url + '/storage/v1/object/public/characters/';
const CHAR_FILES = ['bear-v2.png', 'bear.png', 'cat-old.png', 'dog-old.png', 'eagle.png', 'falcon-v2.png', 'falcon.png', 'fox-old.png', 'gorilla.png', 'horse.png', 'leopard.png', 'lion-v2.png', 'lion.png', 'man-22-clean.png', 'man-28-angular.png', 'man-30-slim.png', 'man-33-glasses.png', 'man-35-beard.png', 'man-40-beard.png', 'man-45-salt-pepper.png', 'man-55-white.png', 'man-65-grey.png', 'man-grey-beard.png', 'man-selected.png', 'man-smiling.png', 'man-young-clean.png', 'rabbit-old.png', 'rhino.png', 'tiger-v2.png', 'tiger.png', 'wolf.png', 'woman-23-long-straight.png', 'woman-25-rose-hijab.png', 'woman-28-braided.png', 'woman-30-black-hijab.png', 'woman-33-teal-hijab.png', 'woman-38-sand-hijab.png', 'woman-43-bob.png', 'woman-47-brown-hair.png', 'woman-50-grey-curly.png', 'woman-curly-hair.png', 'woman-hijab-beige.png', 'woman-hijab-dark.png', 'woman-wavy-hair.png'];
const CHAR_ANIMALS = {'bear':'دب','cat':'قطة','dog':'كلب','eagle':'نسر','falcon':'صقر','fox':'ثعلب','gorilla':'غوريلا','horse':'حصان','leopard':'فهد','lion':'أسد','rabbit':'أرنب','rhino':'وحيد القرن','tiger':'نمر','wolf':'ذئب'};
function charLabel(f) {
  const base = f.replace(/\.png$/, '');
  const m = base.match(/^(man|woman)-(\d+)/);
  if (m) return (m[1] === 'man' ? 'رجل ' : 'ست ') + m[2];
  const w = base.split('-')[0];
  if (CHAR_ANIMALS[w]) return CHAR_ANIMALS[w];
  return w === 'man' ? 'رجل' : w === 'woman' ? 'ست' : base;
}
function charList() {
  return CHAR_FILES.map(f => ({
    slug: f.replace(/\.png$/, ''),
    name: charLabel(f),
    thumb: CHAR_BASE + 'thumbs/' + f,
    full: CHAR_BASE + f
  }));
}
async function loadCharacters() {
  /* مفيش أي نداء للسيرفر: القائمة في الكود، والصور بتيجي من الـbucket العام مع كاش المتصفح */
  return charList();
}
async function uploadAvatar(blob) {
  if (!S.session || !S.session.access_token) return { ok: false, msg: 'الجلسة انتهت. سجّل دخول تاني' };
  const uid = (S.session && S.session.uid) || (S.profile && S.profile.id);
  if (!uid) return { ok: false, msg: 'مفيش حساب مسجل' };
  const path = uid + '/' + Date.now() + '.png';
  let r;
  try {
    r = await fetch(CFG.url + '/storage/v1/object/avatars/' + path, {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'image/png', 'x-upsert': 'true' },
      body: blob
    });
  } catch (e) { return { ok: false, msg: 'مفيش اتصال. جرّب تاني' }; }
  if (!r.ok) {
    const code = r.status;
    if (code === 400 || code === 403) return { ok: false, msg: 'مش مسموح ترفع الصورة للحساب ده. كلّم المدير', code: code };
    if (code === 413) return { ok: false, msg: 'الصورة كبيرة. جرّب صورة أصغر', code: code };
    return { ok: false, msg: 'الرفع فشل (' + code + '). جرّب تاني', code: code };
  }
  return { ok: true, url: CFG.url + '/storage/v1/object/public/avatars/' + path, path: path };
}
async function setAvatarUrl(url) {
  if (!S.session || !S.session.access_token) return { ok: false, msg: 'الجلسة انتهت. سجّل دخول تاني' };
  try {
    const r = await fetch(CFG.url + '/rest/v1/rpc/rpc_set_avatar', {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_url: url })
    });
    let j = null;
    try { j = await r.json(); } catch (e) {}
    if (r.ok && j && !j.error) return { ok: true, url: (j.avatar_url || url) };
    if (j && j.error === 'forbidden_write') return { ok: false, msg: 'تغيير الصورة للمدير بس' };
    if (j && j.error === 'invalid_url') return { ok: false, msg: 'الصورة مش متسجلة صح. جرّب ترفعها تاني' };
  } catch (e) {}
  try {
    const uid = (S.session && S.session.uid) || (S.profile && S.profile.id);
    if (uid) {
      const r2 = await fetch(CFG.url + '/rest/v1/profiles?id=eq.' + uid, {
        method: 'PATCH',
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ avatar_url: url })
      });
      if (r2.ok) return { ok: true, url: url };
    }
  } catch (e) {}
  return { ok: false, msg: 'مقدرناش نحفظ الصورة. جرّب تاني' };
}
/* شاشة تأكيد الشخصية: الأصل هنا بس */
function openCharPreview(c) {
  return openCrop(c.full, 'ظبّط ' + (c.name || 'الشخصية') + ' جوه الإطار');
}
/* ---------- قص الصورة الشخصية: إطار مدوّر + زووم بإصبعين + سحب + معاينة ---------- */
const CROP = { img: null, s: 1, ox: 0, oy: 0, W: 0, R: 0, out: 512 };

function cropGeom() {
  const c = document.getElementById('cropC');
  if (!c || !CROP.img) return null;
  const W = CROP.W, R = CROP.R;
  const iw = CROP.img.width, ih = CROP.img.height;
  const minS = Math.max((2 * R) / iw, (2 * R) / ih);
  if (CROP.s < minS) CROP.s = minS;
  const cx = W / 2 + CROP.ox, cy = W / 2 + CROP.oy;
  const halfW = (iw * CROP.s) / 2, halfH = (ih * CROP.s) / 2;
  /* الإطار الدائري لازم يفضل جوه الصورة */
  const maxOx = Math.max(0, halfW - R), maxOy = Math.max(0, halfH - R);
  CROP.ox = Math.min(maxOx, Math.max(-maxOx, CROP.ox));
  CROP.oy = Math.min(maxOy, Math.max(-maxOy, CROP.oy));
  return { W, R, iw, ih, s: CROP.s, cx: W / 2 + CROP.ox, cy: W / 2 + CROP.oy };
}

function cropDraw() {
  const c = document.getElementById('cropC');
  const g = cropGeom();
  if (!c || !g) return;
  const ctx = c.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.round(g.W * dpr);
  if (c.width !== px) { c.width = px; c.height = px; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, g.W, g.W);
  const w = g.iw * g.s, h = g.ih * g.s;
  ctx.drawImage(CROP.img, g.cx - w / 2, g.cy - h / 2, w, h);
  /* تعتيم كل حاجة برّه الدايرة */
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, g.W, g.W);
  ctx.arc(g.W / 2, g.W / 2, g.R, 0, Math.PI * 2, true);
  ctx.fillStyle = 'rgba(9,26,22,.62)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(g.W / 2, g.W / 2, g.R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.lineWidth = 2;
  ctx.stroke();
  cropPreview(g);
}

/* نفس المنطقة بالظبط اللي جوه الدايرة — العرض والحفظ بيستخدموا الدالة دي */
function cropRect(g) {
  const side = (2 * g.R) / g.s;
  const cxImg = g.iw / 2 - (g.cx - g.W / 2) / g.s;
  const cyImg = g.ih / 2 - (g.cy - g.W / 2) / g.s;
  return { sx: cxImg - side / 2, sy: cyImg - side / 2, side: side };
}
function cropPreview(g) {
  const p = document.getElementById('cropP');
  if (!p) return;
  const ctx = p.getContext('2d');
  const S2 = p.width;
  ctx.clearRect(0, 0, S2, S2);
  ctx.save();
  ctx.beginPath();
  ctx.arc(S2 / 2, S2 / 2, S2 / 2, 0, Math.PI * 2);
  ctx.clip();
  const rr = cropRect(g);
  ctx.drawImage(CROP.img, rr.sx, rr.sy, rr.side, rr.side, 0, 0, S2, S2);
  ctx.restore();
}

function cropClose() { const w = document.getElementById('cropWrap'); if (w) w.remove(); }

/* v0.35: شاشة قص واحدة للاتنين — صورة من التليفون أو شخصية جاهزة من الجريد */
async function cropSrc(src) {
  if (src && typeof src !== 'string') return { url: URL.createObjectURL(src), obj: true };
  try {
    const r = await fetch(src, { mode: 'cors', cache: 'force-cache' });
    if (r.ok) { const b = await r.blob(); return { url: URL.createObjectURL(b), obj: true }; }
  } catch (e) {}
  return { url: src, obj: false };
}
function openCrop(src, label) {
  cropClose();
  const img = new Image();
  if (typeof src === 'string') img.crossOrigin = 'anonymous';
  cropSrc(src).then(got => {
    if (!got.obj) img.removeAttribute('crossOrigin');
    CROP.obj = got.obj;
    img.src = got.url;
  });
  img.onload = () => {
    CROP.img = img; CROP.ox = 0; CROP.oy = 0;
    const W = Math.min(340, Math.max(240, (window.innerWidth || 390) - 56));
    CROP.W = W; CROP.R = W / 2 - 6;
    CROP.s = Math.max((2 * CROP.R) / img.width, (2 * CROP.R) / img.height);
    /* الصور الطويلة: نبدأ من ناحية الوش (فوق النص) بدل نص الجسم */
    if (img.height > img.width) {
      const lim = Math.max(0, (img.height * CROP.s) / 2 - CROP.R);
      CROP.oy = Math.min(lim, img.height * CROP.s * 0.12);
    }
    const w = document.createElement('div');
    w.id = 'cropWrap';
    w.innerHTML = `<div class="cropTop"><div class="cx" data-crop-x="1">${xI}</div><b>${label ? esc(label) : 'حرّك الصورة وقرّبها بإصبعين'}</b></div>
      <div class="cropStage"><canvas id="cropC" style="width:${W}px;height:${W}px"></canvas></div>
      <div class="cropFoot">
        <div class="pv"><canvas id="cropP" width="72" height="72"></canvas><s>المعاينة</s></div>
        <div class="btn" id="cropSave">${checkI}حفظ</div>
        <div class="btn ghost" data-crop-x="1">إلغاء</div>
      </div>`;
    document.body.appendChild(w);
    document.querySelectorAll('[data-crop-x]').forEach(el => { el.onclick = cropClose; });
    cropDraw();

    const c = document.getElementById('cropC');
    const pts = new Map();
    let pinch = null;
    const local = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const dist = () => {
      const a = [...pts.values()];
      return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
    };
    const mid = () => {
      const a = [...pts.values()];
      return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 };
    };
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      if (pts.size === 2) pinch = { d: dist(), m: mid(), s: CROP.s, ox: CROP.ox, oy: CROP.oy };
    });
    c.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      const cur = local(e);
      pts.set(e.pointerId, cur);
      if (pts.size === 1 && !pinch) {
        CROP.ox += cur.x - prev.x;
        CROP.oy += cur.y - prev.y;
        cropDraw();
        return;
      }
      if (pts.size === 2 && pinch) {
        const k = dist() / (pinch.d || 1);
        const m = mid();
        const s2 = Math.min(pinch.s * 6, Math.max(1, pinch.s * k));
        const g = (CROP.s = s2, cropGeom());
        /* خلّي نقطة الوسط تحت الإصبعين ثابتة */
        CROP.ox = pinch.ox + (m.x - pinch.m.x) - (m.x - CROP.W / 2) * (s2 / pinch.s - 1);
        CROP.oy = pinch.oy + (m.y - pinch.m.y) - (m.y - CROP.W / 2) * (s2 / pinch.s - 1);
        cropDraw();
      }
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    /* عجلة الماوس للاختبار على الديسكتوب */
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      CROP.s = Math.min(CROP.s * 6, Math.max(1, CROP.s * (e.deltaY < 0 ? 1.12 : 0.89)));
      cropDraw();
    }, { passive: false });

    const save = document.getElementById('cropSave');
    save.onclick = () => {
      const g = cropGeom();
      if (!g) return;
      save.classList.add('busy'); save.textContent = 'بيحفظ…';
      const out = document.createElement('canvas');
      out.width = CROP.out; out.height = CROP.out;
      const rr = cropRect(g);
      out.getContext('2d').drawImage(CROP.img, rr.sx, rr.sy, rr.side, rr.side, 0, 0, CROP.out, CROP.out);
      let bl = null;
      try { bl = out.toDataURL('image/png'); } catch (e) { bl = null; }
      if (!bl) { save.classList.remove('busy'); save.innerHTML = checkI + 'حفظ'; return toast('مقدرناش نجهز الصورة'); }
      const finish = async (b) => {
        if (!b) { save.classList.remove('busy'); save.innerHTML = checkI + 'حفظ'; return toast('مقدرناش نجهز الصورة'); }
        const up2 = await uploadAvatar(b);
        if (!up2.ok) { save.classList.remove('busy'); save.innerHTML = checkI + 'حفظ'; return toast(up2.msg); }
        const res = await setAvatarUrl(up2.url);
        if (!res.ok) { save.classList.remove('busy'); save.innerHTML = checkI + 'حفظ'; return toast(res.msg); }
        await applyAvatar(res.url);
        cropClose();
        toast('اتحفظت');
        if (S.screen === 'profile') go('profile');
      };
      out.toBlob(b => { if (b) finish(b); else { save.classList.remove('busy'); save.innerHTML = checkI + 'حفظ'; toast('مقدرناش نجهز الصورة'); } }, 'image/png');
    };
  };
  img.onerror = async () => {
    cropClose();
    /* شخصية جاهزة ومقدرناش نقراها للقص (مفيش CORS) — بنحفظها زي ما هي بدل ما نقف */
    if (typeof src === 'string') {
      const r = await setAvatarUrl(src);
      if (r.ok) { await applyAvatar(r.url); return toast('اتحفظت'); }
      return toast(r.msg);
    }
    toast('مقدرناش نقرا الصورة');
  };
}

function bindProfileInputs() {
  ['upfile', 'camfile'].forEach(id => {
    const inp = document.getElementById(id);
    if (inp) inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) openCrop(f); };
  });
}
function bindProfile(chars) {
  document.querySelectorAll('[data-ptab]').forEach(el => { el.onclick = () => { S.ui.ptab = el.dataset.ptab; go('profile'); }; });
  document.querySelectorAll('[data-char]').forEach(el => {
    el.onclick = () => { const c = chars[Number(el.dataset.char)]; if (c) openCharPreview(c); };
  });
  const rt = document.getElementById('chRetry');
  if (rt) rt.onclick = async () => {
    rt.classList.add('busy'); rt.textContent = 'بيحمّل…';
    try { const rows = await loadCharacters(); CACHE.set('chars', rows); if (S.screen === 'profile') paintProfile(S.ui.ptab === 'upload' ? 'upload' : 'chars', rows, false, false); }
    catch (e) { rt.classList.remove('busy'); rt.textContent = 'حاول تاني'; toast('مش قادر أجيب الشخصيات'); }
  };
  const cam = document.querySelector('.pav');
  if (cam) cam.onclick = () => { S.ui.ptab = 'upload'; go('profile'); };
  bindProfileInputs();
}
function paintProfile(tab, chars, chErr, quiet) {
  const nm = (S.profile && S.profile.full_name) || (S.session && S.session.email) || '—';
  const cur = (S.profile && S.profile.avatar_url) ? 'صورتك الحالية' : 'مفيش صورة مخصصة';
  const navIdx = (S.ui && S.ui.pFrom === 'home') ? 0 : 4;
  root().innerHTML = `<div class="sc">${shd('صورتي وشخصيتي', 'صورة الأدمن في التطبيق')}${quiet ? '<div class="upd">بيحدّث…</div>' : ''}
    <div class="c phero">
      <div class="pav"><img id="pavImg" data-av src="${esc(avatarUrl())}" onerror="this.onerror=null;this.src=phSvg('؟')" alt=""><div class="pcam">${sv('camera')}</div></div>
      <b>${esc(nm)}</b>
      <s id="pavState">${esc(cur)}</s>
    </div>
    <div class="chips" style="margin-top:14px">
      <div class="chip ${tab === 'chars' ? 'on' : ''}" data-ptab="chars">اختر شخصية</div>
      <div class="chip ${tab === 'upload' ? 'on' : ''}" data-ptab="upload">ارفع صورتك</div>
    </div>
    ${tab === 'chars' ? (chErr
      ? `<div class="c errbox"><b>مش قادر أجيب الشخصيات</b><s>اتأكد من الاتصال وجرّب تاني</s><div class="btn" id="chRetry">حاول تاني</div></div>`
      : (!chars ? '<div class="loading">بيحمّل الشخصيات…</div>'
        : `<div class="cg">${chars.map((c, i) => `<div class="cgc" data-char="${i}"><div class="cgi"><b>${esc(((c.name || '؟').trim()[0] || '؟'))}</b><img src="${esc(c.thumb)}" loading="lazy" decoding="async" alt="" onerror="this.style.display='none'"></div><s>${esc(c.name)}</s></div>`).join('')}</div>
           <div class="note">${chars.length} شخصية · دوس على أي واحدة تظبّطها جوه الإطار المدوّر وتحفظها.</div>`))
      : `<div class="upz"><div class="ub">${sv('image')}<b>اختار صورة واضحة للوش</b><s>هتتقص دايري وتترفع ٥١٢×٥١٢ PNG</s></div>
        <div class="upb"><label class="btn" for="upfile">${sv('image')} من المعرض</label><label class="btn ghost" for="camfile">${sv('camera')} بالكاميرا</label></div>
        <input type="file" id="upfile" accept="image/*" style="display:none">
        <input type="file" id="camfile" accept="image/*" capture="environment" style="display:none">
        <div id="cropBox" style="width:100%"></div>
      </div>
      <div class="note">الصورة بتترفع على حسابك وبتظهر في الهيدر على طول.</div>`}
  </div>${nav(navIdx)}`;
  bindUI();
  bindProfile(chars || []);
}
async function profileScreen() {
  S.screen = 'profile';
  if (!S.profile || S.profile.avatar_url === undefined) { try { await loadProfile(); } catch (e) {} }
  const tab = (S.ui && S.ui.ptab) === 'upload' ? 'upload' : 'chars';
  const ch = CACHE.get('chars');
  paintProfile(tab, ch ? ch.v : null, false, !!ch);
  refreshAvatar();
  if (ch) {
    /* الجريد من الكاش: بنحدّث في الخلفية ونشيل «بيحدّث…» في الحالتين */
    loadCharacters()
      .then(rows => { CACHE.set('chars', rows); if (S.screen === 'profile') paintProfile(tab, rows, false, false); })
      .catch(() => { if (S.screen === 'profile') paintProfile(tab, ch.v, false, false); });
    return;
  }
  try {
    const rows = await loadCharacters();
    CACHE.set('chars', rows);
    if (S.screen === 'profile') paintProfile(tab, rows, false, false);
  } catch (e) {
    if (S.screen === 'profile') paintProfile(tab, null, true, false);
  }
}

/* ---------- المزيد ---------- */
function moreScreen() {
  const tiles = [['box', 'النواقص', 'shortages'], ['card', 'الحسابات', 'accounts'], ['pill', 'العلاج الشهري', 'monthly'], ['box', 'الأصناف', 'items'], ['alt', 'البدائل', 'alts'], ['users', 'الموظفين', 'staff'],
                 ['file', 'التقارير', 'reports'], ['clock', 'حضور وانصراف', 'team'], ['card', 'الرواتب', 'payroll'], ['card', 'التقفيل اليومي', 'closing'], ['tag', 'الأقسام', 'sections'], ['shield', 'الصلاحيات', 'permissions'], ['clock', 'الورديات', 'shifts'],
                 ['home', 'اليوم', 'today'], ['user', 'العملاء', 'customers'], ['chart', 'نتيجة المبيعات', 'msales'], ['star', 'الأعلى مبيعًا', 'top'], ['gear', 'الإعدادات', 'settings']];
  root().innerHTML = `<div class="sc">${shd('المزيد', 'كل حاجة في التطبيق')}${branchSwitchHtml()}
    <div class="grid" style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px">
      ${tiles.filter(([ic, lb, k]) => canView(k)).map(([ic, lb, k]) => k === 'settings'
        ? `<div class="mt" data-go="${k}" style="grid-column:1/-1;background:linear-gradient(180deg,#fff,#FCFAF4);border:1px solid rgba(15,61,51,.10);border-radius:16px;padding:12px 14px;display:flex;flex-direction:row;align-items:center;gap:10px"><div style="width:36px;height:36px;border-radius:12px;background:#E7F0EB;display:flex;align-items:center;justify-content:center;flex:none">${sv(ic)}</div><div style="font-size:11.5px;font-weight:800;flex:1;text-align:right">${esc(lb)}</div><div style="display:flex;color:#9AA8A1">${chevL}</div></div>`
        : `<div class="mt" data-go="${k}" style="background:linear-gradient(180deg,#fff,#FCFAF4);border:1px solid rgba(15,61,51,.10);border-radius:16px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:8px"><div style="width:36px;height:36px;border-radius:12px;background:#E7F0EB;display:flex;align-items:center;justify-content:center">${sv(ic)}</div><div style="font-size:10px;font-weight:700;text-align:center">${esc(lb)}</div></div>`).join('')}
    </div>
    ${card(`<div class="rows">
      <div class="row" data-go="settings"><div class="ic" style="background:#E7F0EB">${sv('shield')}</div><div class="rt"><b>${esc((S.profile && (S.profile.full_name || S.profile.email)) || (S.session && S.session.email) || '—')}</b><span>${esc(S.profile ? (ACC_ROLE[S.profile.role] || S.profile.role || 'من غير دور') : 'مفيش صف صلاحيات')}</span></div></div>
      <div class="row" data-go="logout"><div class="ic" style="background:#F3EDE0">${sv('power')}</div><div class="rt"><b>تسجيل خروج</b><span>${esc((S.session && S.session.email) || '')}</span></div></div>
    </div>`)}
  </div>${nav(4)}`;
  bindUI();
  bindBranchSwitch();
}

/* ================= الموظفين والمراتب (v0.31) =================
   ⚠️ نقطة الوصل الوحيدة مع الباك إند. التوقيعات (أسماء البرامترs) لسه مش مؤكدة،
   فكلها في الأربع كائنات اللي تحت — لما تيجي، بتتظبط هنا وبس.
   والشكل المتوقّع للرد في normTeam / normPayroll. */
const RPC_TEAM = { name: 'rpc_team_attendance', params: {} };
const RPC_HIST = { name: 'rpc_payroll_history', params: {} };
const RPC_RUN = { name: 'rpc_run_payroll', params: {} };
const RPC_ATT = { name: 'rpc_admin_attendance', params: {} };

const hhmmTz = (v) => {
  if (!v) return '';
  try {
    const d = new Date(String(v).length <= 10 ? String(v) + 'T00:00:00Z' : v);
    if (isNaN(d.getTime())) return '';
    return hhmmNow(d.getTime());
  } catch (e) { return ''; }
};
/* الوقت زي ما هو من السيرفر: لو جاي بتوقيت معروف (Z أو +hh:mm) نحوّله للقاهرة،
   ولو جاي نص ساعة محلي من غير توقيت (زي "2026-12-20 09:00") بناخده زي ما هو. */
const hhmmSmart = (v) => {
  if (!v) return '';
  const str = String(v);
  if (/[Zz]$|[+-]\d{2}:?\d{2}$/.test(str)) return hhmmTz(str);
  const m = str.match(/(\d{1,2}):(\d{2})/);
  if (!m) return '';
  let h = Number(m[1]) % 24;
  const mi = m[2];
  const ap = h < 12 ? '\u0635' : '\u0645';
  let hh = h % 12; if (hh === 0) hh = 12;
  return hh + ':' + mi + ' ' + ap;
};
/* الـformula نص من السيرفر: بنقسّمه شرايح (أرقام/حساب LTR، كلمة عربية RTL) وبنعرضه في صف RTL
   عشان الترتيب يبان صح والمسافات متضيعش */
const frmHtml = (v) => {
  const toks = String(v || '').trim().split(/\s+/).filter(Boolean);
  const segs = [];
  toks.forEach(t => {
    const ar = /[\u0600-\u06FF]/.test(t);
    const last = segs[segs.length - 1];
    if (last && last.ar === ar) last.t += ' ' + t;
    else segs.push({ ar: ar, t: t });
  });
  return segs.map(g => g.ar
    ? '<i class="fr">' + esc(g.t) + '</i>'
    : '<bdi dir="ltr">' + esc(g.t) + '</bdi>').join('');
};
const dayOf = (v) => String(v || '').slice(0, 10);
const monDay = (v) => {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return Number(m[3]) + ' ' + MONTHS[Number(m[2]) - 1];
};
const durHM = (v) => {
  const n = num(v);
  if (n === null) return '—';
  const t = Math.round(n * 60);
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
};
/* ---------- الشكل الحقيقي من rpc_team_attendance ---------- */
function normTeam(raw) {
  if (!raw || raw.ok === false) return null;
  const list = Array.isArray(raw.employees) ? raw.employees : [];
  const emps = list.map(e => {
    const entries = Array.isArray(e.entries) ? e.entries : [];
    const manEntry = entries.filter(x => String(x.source || '').toLowerCase() === 'manual').pop();
    const manN = num(e.manual_entries) || 0;
    return {
      id: e.employee_id,
      name: e.name,
      code: e.code,
      active: e.active !== false,
      mode: e.salary_mode || '',
      hours: num(e.hours),
      days: num(e.days),
      rate: num(e.hourly_rate),
      monthlyRate: num(e.monthly_rate),
      fixed: num(e.fixed_salary),
      extra: num(e.extra_amount),
      due: num(e.amount),
      formula: e.formula || '',
      openShift: !!e.open_shift,
      openShifts: num(e.open_shifts) || 0,
      lastIn: e.last_in,
      lastOut: e.last_out,
      hasAccount: e.has_account === true ? true : (e.has_account === false ? false : null),
      accountEmail: e.account_email || null,
      accountActive: e.account_active === true ? true : (e.account_active === false ? false : null),
      branchId: e.branch_id || null,
      branchName: e.branch_name || null,
      jobTitle: e.job_title || null,
      phone: e.phone || null,
      avatar: e.avatar_url || null,
      manual: manN > 0 || !!manEntry,
      manualHours: num(e.manual_hours),
      manualBy: (manEntry && manEntry.created_by_name) || null,
      entries: entries
    };
  });
  const start = (list[0] && list[0].period_start) || null;
  const total = Math.round(emps.reduce((a, e) => a + (e.due || 0), 0) * 100) / 100;
  return {
    at: Date.now(),
    periodStart: start,
    periodEnd: null,
    totalDue: total,
    deductions: null,
    employees: emps
  };
}
/* ملخّص النهاردة — الباك إند مش بيرجّعه، فبيتكوّن من entries[] بتاعة كل موظف */
function teamTodayBits(m) {
  const t = todayStr();
  let present = 0, hours = 0;
  const absent = [];
  (m.employees || []).forEach(e => {
    const todays = (e.entries || []).filter(x => dayOf(x.in_at) === t);
    const inToday = todays.length > 0 || dayOf(e.lastIn) === t;
    if (inToday) { present++; todays.forEach(x => { hours += num(x.hours) || 0; }); }
    else absent.push(e.name);
  });
  return { present: present, total: (m.employees || []).length, hours: hours, absent: absent };
}
/* ---------- الشكل الحقيقي من rpc_payroll_history ---------- */
function normPayroll(raw) {
  if (!raw || raw.ok === false) return null;
  const list = Array.isArray(raw.periods) ? raw.periods : [];
  return {
    at: Date.now(),
    periods: list.map(p => ({
      id: p.id,
      empId: p.employee_id,
      name: p.name,
      from: p.start_date,
      to: p.end_date,
      hours: num(p.hours),
      rate: num(p.hourly_rate),
      total: num(p.amount),
      paidAt: p.paid_at
    }))
  };
}
/* ---------- دالة النداء الواحدة لكل شاشة ---------- */
async function teamFetch() {
  const raw = await rpcCall(RPC_TEAM.name, RPC_TEAM.params);
  return normTeam(raw);
}
async function payrollFetch() {
  const r = await Promise.all([
    rpcCall(RPC_TEAM.name, RPC_TEAM.params).catch(() => null),
    rpcCall(RPC_HIST.name, RPC_HIST.params).catch(() => null)
  ]);
  const team = normTeam(r[0]);
  const hist = normPayroll(r[1]);
  if (!team && !hist) throw new Error('تعذر تحميل الرواتب');
  return { team: team, periods: (hist && hist.periods) || [], at: Date.now() };
}
async function runPayroll(empId) {
  const params = Object.assign({}, RPC_RUN.params);
  if (empId) params.p_employee_id = empId;   /* للكل = body فاضي */
  const j = await rpcCall(RPC_RUN.name, params);
  if (j && j.error) throw new Error(j.error === 'forbidden' ? 'مش مسموح لك تصرف' : j.error);
  S.cache.team = null; S.cache.payroll = null;
  return j;
}

/* ---------- صفوف ---------- */
const amtTxt = (v) => (v === null || v === undefined || isNaN(v)) ? '—' : (Number(v) % 1 === 0 ? fmt(v) : money2(v));
function empRow(e, mode, showBr) {
  const t = todayStr();
  const inToday = dayOf(e.lastIn) === t || (e.entries || []).some(x => dayOf(x.in_at) === t);
  const st = e.openShift
    ? `<span class="epill">في الشيفت</span>`
    : (inToday ? `<span class="epill">حضر ${esc(hhmmSmart(e.lastIn))}</span>` : `<span class="epill bad">لسه مجاش</span>`);
  const sub = mode === 'pay'
    ? `<span class="eh">${esc(durHM(e.hours))} ساعة</span>`
    : st + `<span class="eh">${esc(durHM(e.hours))} ساعة${e.days ? ' · ' + fmt(e.days) + ' يوم' : ''}</span>`;
  /* formula جاي جاهز من السيرفر — بيتعرض زي ما هو */
  const frm = e.formula ? `<div class="efrm">${frmHtml(e.formula)}</div>` : '';
  const brLbl = (showBr && e.branchName) ? `<div style="font-size:9px;font-weight:700;color:#9AA8A1;margin-top:2px">${esc(e.branchName)}</div>` : '';
  const man = e.manual
    ? `<div class="eman">يدوي${e.manualBy ? ' · سجّلها ' + esc(e.manualBy) : ''}${e.manualHours ? ' · ' + durHM(e.manualHours) + ' ساعة' : ''}</div>` : '';
  const accBadge = mode === 'pay' ? '' : badgeHtml(e);
  const accBtn = mode === 'pay' ? '' : `<div class="eacct" data-acct="${esc(e.id || '')}" title="حساب الدخول">${sv('key')}</div>`;
  /* v0.49: إيقاف/تفعيل واضح على كل موظف — مش حذف، والموظف يرجع بأي وقت */
  const canPay = canEdit('team') || canEdit('payroll');
  const offBtn = mode === 'pay' || !canPay ? '' : `<div class="eacct ${e.active === false ? 'eon' : 'eoff'}" data-empact="${esc(e.id || '')}" title="${e.active === false ? 'تفعيل الموظف' : 'إيقاف الموظف'}">${powerI}</div>`;
  return `<div class="erw" data-emp="${esc(e.id || '')}">
    ${avatarHtml(e, 42)}
    <div class="ert"><b>${esc(cleanName(e.name) || '—')}${e.active === false ? ' <span class="epill bad">موقوف</span>' : ''}${accBadge}</b>
      ${e.jobTitle ? `<div style="font-size:9.5px;font-weight:700;color:#6C7A74;margin-top:1px">${esc(e.jobTitle)}</div>` : ''}
      <div class="esub">${sub}</div>
      ${frm}${brLbl}${man}
    </div>
    <div class="eamt"><b class="val">${money2(e.due)}</b><i>المستحق</i></div>
    ${canPay ? `<div class="eact"><div class="epay" data-pay="${esc(e.id || '')}">صرف</div>${accBtn}${offBtn}</div>` : ''}
  </div>`;
}
const calI = '<svg viewBox="0 0 24 24"><rect x="3.6" y="5.2" width="16.8" height="15.2" rx="3"/><path d="M3.6 9.6h16.8M8.2 3.6v3.2M15.8 3.6v3.2"/></svg>';
const checkI = '<svg viewBox="0 0 24 24"><path d="M5 12.6l4.6 4.3L19 7.4"/></svg>';
const powerI = '<svg viewBox="0 0 24 24"><path d="M12 4.4v7.2"/><path d="M7.6 7.6a6.4 6.4 0 1 0 8.8 0"/></svg>';
const warnI = '<svg viewBox="0 0 24 24"><path d="M12 5.6 20.4 19H3.6z"/><path d="M12 10.4v3.6M12 16.6v.1"/></svg>';

function teamHero(m, mode) {
  const from = m.periodStart ? monDay(m.periodStart) : '';
  const to = m.periodEnd ? monDay(m.periodEnd) : 'النهاردة';
  const n = m.employees.length;
  const ded = (m.deductions !== null && m.deductions > 0) ? (mode === 'pay' ? 'بعد خصم ' : 'خصومات ') + money2(m.deductions) : '';
  const foot = mode === 'pay'
    ? (from ? 'من بداية الفترة: ' + from : 'من بداية الفترة') + (ded ? ' · ' + ded : '')
    : (from ? 'من ' + from + ' لحد ' + to : 'من بداية الفترة') + (ded ? ' · ' + ded : '');
  return `<div class="tmh"><div class="shn"></div>
    <div class="row1"><div class="lbl">${mode === 'pay' ? 'إجمالي المستحق للكل' : 'إجمالي المستحق للفترة'}</div>
      <div class="cnt"><em></em>${fmt(n)} ${n === 1 ? 'موظف' : 'موظفين'}</div></div>
    <div class="val"><b class="val">${money2(m.totalDue)}</b><s>ج.م</s></div>
    ${n ? `<div style="font-size:9.5px;font-weight:700;color:rgba(247,241,230,.72);margin-top:1px">متوسط الموظف ${money2(Math.round((num(m.totalDue) || 0) / n * 100) / 100)} ج.م</div>` : ''}
    <div class="hr"></div>
    <div class="ft">${calI}<span>${esc(foot)}</span></div>
  </div>`;
}
function teamToday(m) {
  const t = teamTodayBits(m);
  const sub = [];
  if (t.hours) sub.push('إجمالي ساعات النهاردة ' + durHM(t.hours));
  if (t.absent.length) sub.push(t.absent.map(x => cleanName(x) || x).join('، ') + ' لسه مجاش');
  return `<div class="tday"><div class="tdayt"><b>النهاردة: حضر ${fmt(t.present)} من ${fmt(t.total)}</b>
    <span>${esc(sub.join(' · ') || 'مفيش حضور مسجل النهاردة')}</span></div>
    <div class="ic" style="background:#E8EFF3">${sv('clock')}</div></div>`;
}

/* ================= v0.53: حضور وانصراف — المفعّلين + إضافة من قايمة فارما فلاي ================= */
/* العمود employees.attendance_enabled + rpc_pharmafly_roster + rpc_set_attendance_enabled
   + rpc_create_employee(p_employee_id). كل حاجة بتشتغل لو العمود لسه مش موجود: بنعرض الكل مع تنبيه. */
async function attEnabledSet() {
  try {
    const rows = await many('employees', { limit: 300, select: 'id,attendance_enabled' });
    const on = {};
    (rows || []).forEach(r => { if (r && r.attendance_enabled === true) on[String(r.id)] = 1; });
    return { on: on, col: true };
  } catch (e) { return { on: null, col: false }; }
}
async function attReadOne(id) {
  try {
    const r = await one('employees', { id: 'eq.' + id, select: 'id,attendance_enabled' });
    return r ? r.attendance_enabled : undefined;
  } catch (e) { return undefined; }
}
/* تفعيل/إيقاف موظف في الحضور — القراءة بعد النداء هي اللي تحكم */
async function attSet(id, on) {
  try { await rpcJ('rpc_set_attendance_enabled', { p_employee_id: id, p_enabled: !!on }); }
  catch (e) { return { ok: false, msg: srvMsg(e) }; }
  const now = await attReadOne(id);
  if (now === undefined) return { ok: false, msg: 'مقدرتش أتأكد من السيرفر إن التغيير اتخزن — افتح القايمة تاني وشوف.' };
  if (!!now !== !!on) return { ok: false, msg: 'السيرفر ما غيّرش القيمة (المقروء: ' + (now ? 'مفعّل' : 'مش مفعّل') + ').' };
  return { ok: true };
}
/* اختيار من قايمة فارما فلاي = rpc_create_employee بـp_employee_id (بيفعّل الموجود، مش بيعمل جديد).
   p_name_ar إجباري في توقيع الدالة (مفيش default)، فبنبعته من صف القايمة. */
async function attPick(id, nm) {
  try {
    const r = await rpcJ('rpc_create_employee', { p_employee_id: id, p_name_ar: nm || '—', p_attendance_enabled: true });
    if (r && r.error) return { ok: false, msg: srvMsg({ code: String(r.error), data: r }) };
  } catch (e) {
    const m = String((e && e.code) || '') + ' ' + String((e && e.data && (e.data.message || e.data.hint)) || '');
    /* لو الدالة نفسها مش موجودة بالشكل ده، بنفعّل بالدالة المخصّصة بدل ما نقف */
    if (/PGRST202|does not exist|Could not find|schema cache/i.test(m)) return attSet(id, true);
    return { ok: false, msg: srvMsg(e) };
  }
  const now = await attReadOne(id);
  if (now !== true) return { ok: false, msg: 'الموظف ما اتفعّلش في السيرفر — جرّب تاني.' };
  return { ok: true };
}
function attAccPill(has) {
  if (has === true) return '<span class="epill acc">عنده حساب ✓</span>';
  if (has === false) return '<span class="epill noacc">مفيش حساب</span>';
  return '';
}
function attRosterRow(it, on) {
  const id = String(it.employee_id || it.id || '');
  const nm = cleanName(it.name_ar || it.name || '') || '—';
  const code = String(it.code || '');
  const br = String(it.branch_name || (S.brNames || {})[it.branch_id] || '');
  const has = !!(on && on[id]);
  return `<div class="row" data-attp="${esc(id)}" style="cursor:pointer">
    <div class="ic" style="background:#E7F0EB">${sv('user')}</div>
    <div class="rt"><b>${esc(nm)}</b><span>${esc([code ? 'كود ' + code : '', br].filter(Boolean).join(' · ') || 'من غير كود')}</span></div>
    <div class="rv" style="font-size:10px;display:flex;flex-direction:column;align-items:flex-end;gap:3px">${attAccPill(it.has_account)}<span style="color:${has ? '#6C7A74' : '#0F3D33'};font-weight:800">${has ? 'مفعّل ✓' : 'أضف'}</span></div></div>`;
}
async function openAttAddSheet() {
  if (document.getElementById('attAdd')) return;
  const att = await attEnabledSet();
  const w = document.createElement('div');
  w.id = 'attAdd';
  w.innerHTML = `<div class="scrim" data-att-x="1"></div><div class="sheet" style="max-height:92vh;overflow-y:auto">
    <div class="grab"></div>
    <div class="st"><div><b>إضافة موظف للحضور</b><s>من موظفين فارما فلاي أو إضافة يدوية</s></div><div class="x" data-att-x="1">${xI}</div></div>
    <div class="terr" id="attErr"></div>
    <div class="lbl2" style="margin-top:13px">موظفين فارما فلاي</div>
    <div id="attList"><div class="loading" style="height:22vh">بيحمّل…</div></div>
    <div class="btn cream" id="attManual" style="margin-top:12px">${sv('plus')}مش في فارما فلاي؟ إضافة يدوية</div>
    <div class="btn cream" data-att-x="1">إغلاق</div></div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('attAdd'); if (x) x.remove(); };
  document.querySelectorAll('[data-att-x]').forEach(el => { el.onclick = close; });
  document.getElementById('attManual').onclick = () => { close(); openAddEmpSheet(); };
  const box = document.getElementById('attList');
  let roster = null;
  try {
    const r = await rpcJ('rpc_pharmafly_roster', {});
    roster = (r && (r.employees || r.roster || r.rows || r.list)) || [];
  } catch (e) {
    sheetErr('attErr', 'قايمة موظفين فارما فلاي مش متاحة دلوقتي (' + srvMsg(e) + ') — تقدر تضيف يدوي.');
  }
  if (!document.getElementById('attList')) return;
  if (roster === null) { box.innerHTML = ''; return; }
  if (!roster.length) { box.innerHTML = '<div class="hint">مفيش موظفين في القايمة.</div>'; return; }
  box.innerHTML = `<div class="rows">` + roster.map(it => attRosterRow(it, att.on)).join('') + `</div>`;
  document.querySelectorAll('[data-attp]').forEach(el => {
    el.onclick = async () => {
      const id = el.getAttribute('data-attp') || '';
      if (!id) return;
      sheetErr('attErr', '');
      const was = !!(att.on && att.on[id]);
      const rv = el.querySelector('.rv span:last-child');
      if (was) {
        confirmAsk('إيقاف من الحضور', 'الموظف مش هيقدر يسجّل حضور من التطبيق.', 'أيوه، وقّفه', true, async () => {
          const r = await attSet(id, false);
          if (!r.ok) return sheetErr('attErr', 'الإيقاف ما تمّش — ' + r.msg);
          if (att.on) delete att.on[id];
          if (rv) { rv.textContent = 'أضف'; rv.style.color = '#0F3D33'; }
          toast('الموظف اتوقف عن الحضور');
          S.cache.team = null;
        });
        return;
      }
      if (rv) { rv.textContent = 'بيتفعّل…'; rv.style.color = '#6C7A74'; }
      const r = await attPick(id, cleanName(((el.querySelector('.rt b') || {}).textContent || '')));
      if (!r.ok) {
        if (rv) { rv.textContent = 'أضف'; rv.style.color = '#0F3D33'; }
        return sheetErr('attErr', 'التفعيل ما تمّش — ' + r.msg);
      }
      if (att.on) att.on[id] = 1;
      if (rv) { rv.textContent = 'مفعّل ✓'; rv.style.color = '#6C7A74'; }
      toast('الموظف اتفعّل في الحضور');
      S.cache.team = null;
    };
  });
}
/* ---------- شاشة حضور وانصراف ---------- */
async function teamScreen() {
  const c = S.cache.team;
  root().innerHTML = `<div class="sc">${shd('حضور وانصراف', 'الحضور والمستحق')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let m = null, err = '';
  try {
    if (c && Date.now() - c.at < 30000) m = c.v;
    else { m = await teamFetch(); if (m) S.cache.team = { at: Date.now(), v: m }; }
  } catch (e) { err = e.message || 'تعذر تحميل المتابعة'; }
  let att = { on: null, col: false };
  try { att = await attEnabledSet(); } catch (e) { att = { on: null, col: false }; }
  if (S.screen !== 'team') return;
  if (!m) {
    root().innerHTML = `<div class="sc">${shd('حضور وانصراف', 'الحضور والمستحق')}
      ${err ? `<div class="err">${esc(err)}</div>` : ''}
      <div class="btn ghost" data-refresh="1" style="margin-top:14px">حاول تاني</div></div>${nav(4)}`;
    bindUI(); return;
  }
  const curB = String(S.ui.teamBranch || '');
  /* v0.55: حالة موقع كل فرع — بتتقري مرة واحدة وبتتكاش لمدة دقيقة */
  let locRows = [];
  try { locRows = await branchesLoc(); } catch (e) { locRows = []; }
  if (S.screen !== 'team') return;
  const allEmps = m.employees || [];
  const onBrAll = curB ? allEmps.filter(e => String(e.branchId || '') === curB) : allEmps;
  /* v0.53: القايمة بتعرض بس المفعّلين في الحضور. لو العمود لسه مش موجود في السيرفر بنعرض الكل مع تنبيه. */
  const onBr = att.col ? onBrAll.filter(e => att.on[String(e.id)]) : onBrAll;
  /* v0.49: الافتراضي = الشغالين بس. القدامى ورا «القدامى» — مش مع الشغالين */
  const showOld = !!S.ui.teamOld;
  const actEmps = onBr.filter(e => e.active !== false);
  const oldEmps = onBr.filter(e => e.active === false);
  const emps = showOld ? oldEmps : actEmps;
  /* الفروع من رد السيرفر نفسه (branch_id/branch_name لكل موظف) — مفيش lookup ولا قايمة ثابتة */
  const seenB = {};
  const brs = [];
  allEmps.forEach(e => {
    const id = String(e.branchId || '');
    if (!id || seenB[id]) return;
    seenB[id] = 1;
    brs.push({ id: id, name: e.branchName || 'فرع' });
  });
  const brName = (brs.filter(b => b.id === curB)[0] || {}).name || '';
  /* الأرقام اللي فوق بتتبع الفلتر: مجموع المستحق اللي السيرفر رجّعه لكل موظف */
  /* v0.53: الأرقام فوق و«صرف للكل» بيفضلوا على كل موظفين الفرع — فلتر الحضور بيأثر على القايمة بس */
  const mf = { at: m.at, periodStart: m.periodStart, periodEnd: m.periodEnd, deductions: m.deductions, employees: onBrAll,
    totalDue: Math.round(onBrAll.reduce((a, e) => a + (num(e.due) || 0), 0) * 100) / 100 };
  /* v0.56: مساحة تحت القايمة بقيمة شريط التنقل + الزرار العائم — آخر صف يبقى ظاهر وقابل للمس */
  root().innerHTML = `<div class="sc" style="padding-bottom:158px">${shd('حضور وانصراف', m.periodStart ? 'من بداية الفترة · ' + monDay(m.periodStart) : 'الحضور والمستحق')}
    <div class="fline" style="text-align:center;margin-top:2px">آخر تحديث ${hhmmNow(m.at)}</div>
    ${teamHero(mf, 'team')}
    <div class="cbtns">
      ${canEdit('team') ? `<div class="btn wide" data-payall="1">${checkI}صرف للكل</div>` : `<div class="btn wide ghost" data-go="today">${calI}ملخص اليوم</div>`}
      ${canView('payroll') ? `<div class="btn ghost" data-go="payroll">${calI}الرواتب</div>` : ''}
    </div>
    <div class="cbtns">
      ${canEdit('team') ? `<div class="btn wide" data-addemp="1">${sv('plus')}إضافة موظف</div>` : ''}
    </div>
    ${brs.length ? `<div class="lbl2" style="margin-top:14px">الفرع${curB ? ' · ' + esc(brName) : ' · الكل'}</div>` + branchChips(brs, curB, 'team-branch', true) : ''}
    ${locCardHtml(locRows, curB)}
    <div class="lbl2" style="margin-top:14px">الموظفين</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:7px">
      <div class="chip${showOld ? '' : ' on'}" style="justify-content:center" data-team-old="0">الشغالين · ${fmt(actEmps.length)}</div>
      <div class="chip${showOld ? ' on' : ''}" style="justify-content:center" data-team-old="1">القدامى · ${fmt(oldEmps.length)}</div>
    </div>
    ${att.col ? '<div class="note">الأرقام فوق على كل موظفين الفرع · القايمة تحت للمفعّلين في الحضور بس.</div>' : '<div class="note">فلتر الحضور لسه مش متاح من السيرفر — بيعرض كل الموظفين.</div>'}
    ${emps.length ? card(`<div class="lbl2">${showOld ? 'موظفين موقوفين · ' + fmt(emps.length) : (att.col ? fmt(emps.length) + ' موظف في الحضور' : (curB ? fmt(emps.length) + ' شغال من ' + fmt(allEmps.length) : fmt(emps.length) + ' موظف شغال'))}</div><div class="rows">` + emps.map(e => empRow(e, 'team', !curB && brs.length > 1)).join('') + `</div>`) : card(`<div class="lbl2">${showOld ? 'مفيش موظفين قدامى' : (curB ? 'مفيش موظفين شغالين على الفرع ده' : 'مفيش موظفين شغالين')}</div>`)}
    ${teamToday({ at: m.at, periodStart: m.periodStart, employees: onBr })}
    <div class="note">دوس على أي موظف تفتح تفاصيله: المرتب والحركات وتسجيل الحضور بالنيابة عنه · أيقونة المفتاح بتفتح حساب الدخول بتاعه.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-team-branch]').forEach(el => {
    el.onclick = () => { S.ui.teamBranch = el.getAttribute('data-team-branch') || ''; go('team'); };
  });
  document.querySelectorAll('[data-team-old]').forEach(el => {
    el.onclick = () => { S.ui.teamOld = el.getAttribute('data-team-old') === '1'; go('team'); };
  });
  /* v0.55: زرار الموقع بيفتح شاشة الموقع على الفرع بتاعه هو */
  document.querySelectorAll('[data-locbr]').forEach(el => {
    el.onclick = () => { LOC_BR = el.getAttribute('data-locbr') || ''; go('branchloc'); };
  });
  bindTeam(emps, mf);
}

/* ---------- شاشة الرواتب ---------- */
async function payrollScreen() {
  const c = S.cache.payroll;
  root().innerHTML = `<div class="sc">${shd('الرواتب', 'طرف من بداية الفترة')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let d = null, err = '';
  try {
    if (c && Date.now() - c.at < 30000) d = c.v;
    else { d = await payrollFetch(); if (d) S.cache.payroll = { at: Date.now(), v: d }; }
  } catch (e) { err = e.message || 'تعذر تحميل الرواتب'; }
  if (S.screen !== 'payroll') return;
  const m = d && d.team, per = (d && d.periods) || [];
  if (!m) {
    root().innerHTML = `<div class="sc">${shd('الرواتب', 'طرف من بداية الفترة')}
      ${err ? `<div class="err">${esc(err)}</div>` : ''}
      <div class="btn ghost" data-refresh="1" style="margin-top:14px">حاول تاني</div></div>${nav(4)}`;
    bindUI(); return;
  }
  const emps = m.employees || [];
  const brSeen = {}; emps.forEach(e => { if (e.branchId) brSeen[e.branchId] = 1; });
  const multiBr = Object.keys(brSeen).length > 1;
  root().innerHTML = `<div class="sc">${shd('الرواتب', 'طرف من بداية الفترة')}
    <div class="fline" style="text-align:center;margin-top:2px">آخر تحديث ${hhmmNow(d.at)}</div>
    ${teamHero(m, 'pay')}
    ${canEdit('payroll') ? `<div class="btn" data-payall="1" style="margin-top:12px">${checkI}صرف للكل</div>` : ''}
    ${emps.length ? card(`<div class="rows">` + emps.map(e => empRow(e, 'pay', multiBr)).join('') + `</div>`) : card(`<div class="lbl2">مفيش موظفين مسجلين على الفرع</div>`)}
    <div class="tsec"><b>الفترات اللي اتدفعت</b><s>${per.length ? 'فترة ' + fmt(per.length) : ''}</s></div>
    ${per.length ? card(`<div class="rows">` + per.map(p => row('card', '#E7F0EB',
      monDay(p.from) + ' – ' + monDay(p.to),
      [cleanName(p.name) || '', p.paidAt ? 'اتصرفت ' + esc(hhmmSmart(p.paidAt)) + ' · ' + monDay(p.paidAt) : ''].filter(Boolean).join(' · '),
      `<div class="rv val">${money2(p.total)}</div><svg class="ch" viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg>`)).join('') + `</div>`) : card(`<div class="lbl2">مفيش فترات مدفوعة لسه</div>`)}
  </div>${nav(4)}`;
  bindUI();
  bindTeam(emps, m);
}

/* ---------- سحب الرواتب: تأكيد ---------- */
function closeSheet() { ['payWrap', 'attWrap', 'accWrap', 'credsWrap'].forEach(id => { const w = document.getElementById(id); if (w) w.remove(); }); }
function openPaySheet(scope) {
  if (document.getElementById('payWrap')) return;
  const all = scope && scope.all;
  const total = all ? scope.total : (scope && scope.emp ? scope.emp.due : null);
  const who = all ? (scope.count ? fmt(scope.count) + ' موظفين' : 'الفريق') : cleanName(scope.emp && scope.emp.name);
  const period = all && scope.period ? scope.period : '';
  const w = document.createElement('div');
  w.id = 'payWrap';
  w.innerHTML = `<div class="scrim" data-pay-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>${all ? 'تأكيد صرف الرواتب' : 'تأكيد صرف الراتب'}</b></div><div class="x" data-pay-x="1">${xI}</div></div>
      <div class="paynote">هتتصرف لـ${esc(who)}${period ? ' عن فترة ' + esc(period) : ''}. بعد الصرف الفترة دي بتتقفل ومش هتتحسب تاني.</div>
      <div class="paybox"><span>المبلغ الإجمالي</span><b>${money2(total)} <s>ج.م</s></b></div>
      <div class="terr" id="payErr"></div>
      <div class="okbtn" id="payGo">${checkI}${all ? 'صرف للكل' : 'صرف'}</div>
      <div class="btn cream" data-pay-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  document.querySelectorAll('[data-pay-x]').forEach(el => { el.onclick = closeSheet; });
  const btn = document.getElementById('payGo');
  btn.onclick = async () => {
    const err = document.getElementById('payErr');
    btn.classList.add('busy'); btn.textContent = 'بيصرف…';
    try {
      await runPayroll(all ? null : scope.emp.id);
      closeSheet();
      go(S.screen);
    } catch (e) {
      if (err) { err.textContent = e.message || 'مقدرناش نصرف. جرّب تاني'; err.style.display = 'block'; }
      btn.classList.remove('busy'); btn.innerHTML = checkI + (all ? 'صرف للكل' : 'صرف');
    }
  };
}

/* ---------- حضور يدوي بالنيابة ---------- */
function t12(v) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v || ''));
  if (!m) return '—';
  let h = parseInt(m[1], 10); const mm = m[2];
  const ap = h < 12 ? 'ص' : 'م';
  h = h % 12; if (h === 0) h = 12;
  return h + ':' + mm + ' ' + ap;
}

function openAttSheet(emp) {
  if (document.getElementById('attWrap')) return;
  const now = new Date();
  const t = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const w = document.createElement('div');
  w.id = 'attWrap';
  w.innerHTML = `<div class="scrim" data-att-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>تسجيل يدوي</b><s>${esc(cleanName(emp.name) || '—')}</s></div><div class="x" data-att-x="1">${xI}</div></div>
      <div class="chips" style="margin-top:14px">
        <div class="chip on" data-att-kind="in">حضور</div>
        <div class="chip" data-att-kind="out">انصراف</div>
      </div>
      <div class="fld tfield" style="margin-top:12px"><span>الوقت</span><b class="tv" id="attTimeV">${t12(t)}</b><input id="attTime" class="traw" type="time" value="${t}" aria-label="الوقت"></div>
      <div class="fld" style="margin-top:10px"><span>السبب</span><input id="attWhy" type="text" placeholder="مثال: موبايله فاصل" maxlength="120"></div>
      <div class="terr" id="attErr"></div>
      <div class="okbtn" id="attGo">تسجيل</div>
      <div class="btn cream" data-att-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  let kind = 'in';
  document.querySelectorAll('[data-att-x]').forEach(el => { el.onclick = closeSheet; });
  const timeIn = document.getElementById('attTime');
  if (timeIn) timeIn.oninput = () => { const l = document.getElementById('attTimeV'); if (l) l.textContent = t12(timeIn.value); };
  document.querySelectorAll('[data-att-kind]').forEach(el => {
    el.onclick = () => { kind = el.dataset.attKind; document.querySelectorAll('[data-att-kind]').forEach(x => x.classList.toggle('on', x === el)); };
  });
  const btn = document.getElementById('attGo');
  btn.onclick = async () => {
    const err = document.getElementById('attErr');
    const bad = (m) => { if (err) { err.textContent = m; err.style.display = 'block'; } btn.classList.remove('busy'); btn.textContent = 'تسجيل'; };
    const tm = (document.getElementById('attTime') || {}).value || '';
    const why = String((document.getElementById('attWhy') || {}).value || '').trim();
    if (!tm) return bad('حدّد الوقت');
    if (why.length < 3) return bad('السبب إلزامي — اكتب سبب التسجيل');
    btn.classList.add('busy'); btn.textContent = 'بيسجّل…';
    try {
      const params = Object.assign({}, RPC_ATT.params, {
        p_employee_id: emp.id,
        p_kind: kind,
        p_at: new Date(todayStr() + 'T' + tm + ':00').toISOString(),
        p_reason: why
      });
      await rpcCall(RPC_ATT.name, params);
      closeSheet();
      S.cache.team = null; S.cache.payroll = null;
      go(S.screen);
    } catch (e) {
      bad(e.message || 'مقدرناش نسجّل. جرّب تاني');
    }
  };
}

/* ---------- حساب دخول الموظف — الدخول بالكود مش بالإيميل ---------- */
const STAFF_DOMAIN = 'staff.pharmafly.app';   /* نفس القيمة لازم تكون في تطبيق الموظف بالحرف */
const slugCode = (c) => String(c == null ? '' : c).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
const staffEmail = (code) => { const sl = slugCode(code); return sl ? sl + '@' + STAFF_DOMAIN : ''; };
function badgeHtml(e) {
  const id = esc(e.id || '');
  if (e.hasAccount === true) {
    return e.accountActive === false
      ? `<span class="epill accoff nmacc" data-accbadge="${id}">الحساب موقوف</span>`
      : `<span class="epill acc nmacc" data-accbadge="${id}">عنده حساب ✓</span>`;
  }
  if (e.hasAccount === false) return `<span class="epill noacc nmacc" data-accbadge="${id}">مفيش حساب</span>`;
  return `<span class="epill acc nmacc" data-accbadge="${id}" style="display:none"></span>`;
}
function setRowBadge(id, has, active) {
  const el = document.querySelector('[data-accbadge="' + String(id) + '"]');
  if (!el) return;
  if (has === null || has === undefined) { el.style.display = 'none'; return; }
  el.style.display = '';
  if (has === false) { el.className = 'epill noacc nmacc'; el.textContent = 'مفيش حساب'; }
  else if (active === false) { el.className = 'epill accoff nmacc'; el.textContent = 'الحساب موقوف'; }
  else { el.className = 'epill acc nmacc'; el.textContent = 'عنده حساب ✓'; }
}
function genPass() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ', a = 'abcdefghijkmnpqrstuvwxyz', d = '23456789';
  const take = (src, n) => Array.from({ length: n }, () => src[Math.floor(Math.random() * src.length)]).join('');
  return take(A, 2) + take(a, 4) + take(d, 4);
}
function copyText(t) {
  const done = () => toast('اتنسخ');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, () => fallbackCopy(t, done)); return; }
  } catch (e) {}
  fallbackCopy(t, done);
}
function fallbackCopy(t, done) {
  const ta = document.createElement('textarea');
  ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch (e) { toast('مقدرناش ننسخ — اضغط مطوّل على النص'); }
  ta.remove();
}
/* النداء لأي Edge Function: بيرجّع الخطأ بالـstatus والـbody الحقيقي عشان يبان في الشيت */
function acctErr(status, code, raw, fallback) {
  const e = new Error(acctMsg(status, code, raw, fallback));
  e.status = status; e.code = code; e.raw = raw || '';
  e.detail = (status ? 'HTTP ' + status : 'الشبكة') + (code ? ' · ' + code : '') + (raw ? ' · ' + String(raw).slice(0, 240) : '');
  return e;
}
function acctMsg(status, code, raw, fallback) {
  const c = String(code || '').toLowerCase();
  let serverMsg = '';
  try { const j = JSON.parse(raw); serverMsg = String((j && (j.message || j.msg || j.detail)) || ''); } catch (e) {}
  const all = (c + ' ' + serverMsg).toLowerCase();
  if (!status) return 'مفيش نت — اتأكد من الاتصال وجرّب تاني';
  if (status === 401 || c === 'not_authenticated') return 'الجلسة انتهت. سجّل دخول تاني';
  if (status === 403 || c === 'forbidden') return 'مش من صلاحياتك';
  if (c === 'email_and_password_required') return 'لازم إيميل وباسورد';
  if (c === 'employee_id_required') return 'الموظف مش محدد — اقفل الشيت وافتحه تاني';
  if (c === 'password_too_short' || c === 'weak_password') return 'الباسورد ضعيف — ٨ حروف على الأقل';
  if (c === 'email_exists') return 'الموظف ده عنده حساب بالفعل — تقدر تقفله من نفس الشاشة وتعمله من جديد';
  if (c === 'employee_has_account') return 'الموظف ده عنده حساب بالفعل — تقدر تقفله من نفس الشاشة وتعمله من جديد';
  if (c === 'employee_not_found') return 'الموظف مش موجود على السيرفر — اعمل تحديث للشاشة';
  if (c === 'link_failed') return 'اتعمل الحساب بس الربط بالموظف فشل — جرّب تاني، ولو اتكرر قوللي';
  if (c === 'unexpected' || status >= 500) return 'السيرفر فيه مشكلة دلوقتي — جرّب تاني بعد شوية';
  if (/already registered|already exists|duplicate/.test(all)) return 'الموظف ده عنده حساب بالفعل — تقدر تقفله من نفس الشاشة وتعمله من جديد';
  if (c === 'create_failed') return 'مقدرناش نعمل الحساب — جرّب تاني، ولو اتكرر قوللي';
  if (c === 'delete_failed') return 'مقدرناش نقفل الحساب';
  if (serverMsg) return serverMsg;   /* حالة مش معروفة: نص السيرفر زي ما هو */
  return fallback || 'مقدرناش نعمل الحساب';
}
async function edgeCall(fn, body, fallback) {
  if (!S.session || !S.session.access_token) throw acctErr(401, 'not_authenticated', '', fallback);
  const url = CFG.url + '/functions/v1/' + fn;
  const mk = () => fetch(url, {
    method: 'POST',
    headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  let r;
  try { r = await mk(); } catch (e) { throw acctErr(0, 'network', (e && e.message) || '', fallback); }
  if (r.status === 401) {
    let ok = false;
    try { ok = await refresh(); } catch (e) { ok = false; }
    if (ok) { try { r = await mk(); } catch (e) { throw acctErr(0, 'network', (e && e.message) || '', fallback); } }
  }
  const raw = await r.text().catch(() => '');
  let j = null;
  try { j = JSON.parse(raw); } catch (e) {}
  if (!r.ok || !j || j.ok === false) {
    const code = (j && (j.error || j.code || j.message)) || '';
    throw acctErr(r.status, code, raw, fallback);
  }
  return j;
}
async function createEmpAccount(emp, email, pass) {
  return edgeCall('admin-create-employee', { email: email, password: pass, employee_id: emp.id }, 'مقدرناش نعمل الحساب');
}
async function deleteEmpAccount(emp) {
  return edgeCall('admin-delete-employee', { employee_id: emp.id }, 'مقدرناش نقفل الحساب');
}
function acctSheetOpen() { const w = document.getElementById('accWrap'); if (w) w.remove(); }

/* ================= أجهزة الموظف (v0.41) =================
   rpc_employee_sessions / rpc_revoke_employee_session / rpc_revoke_all_employee_sessions / rpc_set_single_device
   أسماء البارامترات مش مؤكدة → بنجرب p_* الأول وبعدها الاسم المجرد. */
function devKind(ua) {
  const t = String(ua || '').toLowerCase();
  if (/iphone|ipad|ipod|ios/.test(t)) return 'آيفون';
  if (/android/.test(t)) return 'أندرويد';
  if (/windows|macintosh|linux|x11|cros/.test(t)) return 'كمبيوتر';
  return t ? 'جهاز' : 'جهاز مش معروف';
}
function devWhen(ts) {
  if (!ts) return '—';
  const d = new Date(String(ts).replace(' ', 'T'));
  if (isNaN(d.getTime())) return String(ts).slice(0, 16);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 2) return 'دلوقتي';
  if (mins < 60) return 'من ' + mins + (mins <= 2 ? ' دقيقة' : ' دقايق');
  if (mins < 1440) { const h = Math.round(mins / 60); return 'من ' + h + (h <= 2 ? ' ساعة' : ' ساعات'); }
  return String(ts).slice(0, 10);
}
async function rpcTry(fn, bodies) {
  let last = null;
  for (const b of bodies) {
    try {
      const r = await fetch(CFG.url + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify(b)
      });
      let j = null; try { j = await r.json(); } catch (e) {}
      if (r.ok && !(j && j.error)) return { ok: true, data: j };
      last = { ok: false, status: r.status, data: j };
      const msg = String((j && (j.message || j.error)) || '');
      if (!/parameter|does not exist|not found|ambiguous/i.test(msg)) return last;
    } catch (e) { last = { ok: false, status: 0, data: { error: String(e) } }; }
  }
  return last || { ok: false, status: 0, data: null };
}
/* v0.44: الشكل الحقيقي — {ok, has_account, count, sessions:[{id,user_agent,ip,created_at,updated_at,refreshed_at}]} */
function apiMsg(d, st) {
  const c = String((d && (d.error || d.message)) || '');
  const map = {
    forbidden: 'مش مسموح لك بالإجراء ده',
    not_authenticated: 'الجلسة انتهت — سجّل دخول تاني',
    employee_not_found: 'الموظف مش موجود',
    employee_has_no_account: 'الموظف لسه معملش حساب',
    pharmafly_employee_readonly: 'الموظف ده جاي من فارما فلاي — تعديل بياناته مقفول من السيرفر',
    session_not_found: 'الجهاز ده مش موجود — حدّث القائمة',
    coords_required: 'الإحداثيات ناقصة',
    bad_lat: 'خط العرض غلط (لازم بين -90 و90)',
    bad_lng: 'خط الطول غلط (لازم بين -180 و180)',
    bad_radius: 'النطاق لازم يكون بين ' + ((d && d.min) || 20) + ' و' + ((d && d.max) || 2000) + ' متر',
    branch_not_found: 'الفرع مش موجود',
    branch_location_missing: 'موقع الفرع لسه متحددش'
  };
  if (map[c]) return map[c];
  return c || ('حصل خطأ (' + st + ')');
}
async function empSessions(id) {
  const r = await rpcTry('rpc_employee_sessions', [{ p_employee_id: id }]);
  if (!r.ok) return { ok: false, msg: apiMsg(r.data, r.status) };
  const d = r.data || {};
  const list = Array.isArray(d.sessions) ? d.sessions : [];
  return { ok: true, list: list, hasAccount: d.has_account !== false, count: Number(d.count || list.length) };
}
function devRow(d) {
  const id = d.id || d.session_id || '';
  const ua = d.user_agent || '';
  const when = d.updated_at || d.created_at || d.refreshed_at || '';
  const ip = d.ip ? ' · ' + esc(String(d.ip)) : '';
  return `<div class="dvr"><div class="dvi">${sv('shield')}</div>
    <div class="dvt"><b>${esc(devKind(ua))}</b><s>آخر ظهور ${esc(devWhen(when))}${ip}</s></div>
    <div class="dvd" data-rev="${esc(id)}">إلغاء</div></div>`;
}
function devSection(emp) {
  if (!emp.hasAccount) {
    return `<div class="lbl2" style="margin-top:12px">الأجهزة</div><div class="note2">مفيش حساب — مفيش أجهزة مسجلة.</div>`;
  }
  return `<div class="lbl2" style="margin-top:12px">الأجهزة <span id="devCount" class="dim"></span></div>
    <div id="devList"><div class="note2">بيحمّل…</div></div>
    <div class="swr" id="devSingle"><div class="swl"><b>جهاز واحد بس</b><s>لو اتفعّل، أي جهاز جديد يقفل اللي قبله</s></div><div class="sw ${emp.singleDevice ? 'on' : ''}" id="devSw"><i></i></div></div>`;
}
async function paintDevices(emp) {
  const box = document.getElementById('devList');
  if (!box) return;
  const r = await empSessions(emp.id);
  if (!r.ok) { box.innerHTML = `<div class="note2">${esc(r.msg)}</div>`; return; }
  if (r.hasAccount === false) {
    const c0 = document.getElementById('devCount');
    if (c0) c0.textContent = '';
    box.innerHTML = `<div class="note2">الموظف لسه معملش حساب — مفيش أجهزة.</div>`;
    return;
  }
  const n = r.list.length;
  const cnt = document.getElementById('devCount');
  if (cnt) cnt.textContent = '· ' + n + ' جهاز';
  box.innerHTML = n
    ? r.list.map(devRow).join('') + (n > 1 ? `<div class="btn ghost" id="devAll" style="margin-top:8px">إلغاء كل الأجهزة (${n})</div>` : '')
    : `<div class="note2">مفيش أجهزة مسجّلة — أول دخول من تطبيق الموظف هيسجّل جهاز.</div>`;
  const sw = document.getElementById('devSw');
  if (sw && typeof r.single === 'boolean') sw.classList.toggle('on', r.single);
  box.querySelectorAll('[data-rev]').forEach(el => {
    el.onclick = async () => {
      if (el.dataset.arm !== '1') { el.dataset.arm = '1'; el.textContent = 'تأكيد؟'; setTimeout(() => { if (el.dataset.arm === '1') { el.dataset.arm = ''; el.textContent = 'إلغاء'; } }, 3500); return; }
      el.textContent = '…';
      const res = await rpcTry('rpc_revoke_employee_session', [{ p_session_id: el.dataset.rev }]);
      if (!res.ok) { toast(apiMsg(res.data, res.status)); el.textContent = 'إلغاء'; el.dataset.arm = ''; return; }
      const del = Number((res.data && res.data.deleted) || 0);
      toast(del > 0 ? 'الجهاز اتقفل' : 'الجهاز كان مقفول خلاص'); paintDevices(emp);
    };
  });
  const all = document.getElementById('devAll');
  if (all) all.onclick = async () => {
    all.classList.add('busy'); all.textContent = 'بيغلق…';
    const res = await rpcTry('rpc_revoke_all_employee_sessions', [{ p_employee_id: emp.id }]);
    if (!res.ok) { all.classList.remove('busy'); all.textContent = 'إلغاء كل الأجهزة'; return toast(apiMsg(res.data, res.status)); }
    const del2 = Number((res.data && res.data.deleted) || 0);
    toast(del2 > 0 ? ('اتقفل ' + del2 + ' جهاز') : 'مفيش أجهزة مسجّلة'); paintDevices(emp);
  };
  const swEl = document.getElementById('devSw');
  if (swEl) swEl.onclick = async () => {
    const want = !swEl.classList.contains('on');
    swEl.classList.toggle('on', want);
    const res = await rpcTry('rpc_set_single_device', [{ p_employee_id: emp.id, p_enabled: want }]);
    if (!res.ok) { swEl.classList.toggle('on', !want); toast(apiMsg(res.data, res.status)); }
    else toast(want ? 'جهاز واحد بس — اتفعّل' : 'جهاز واحد بس — اتقفل');
  };
}

function openAcctSheet(emp, has) {
  acctSheetOpen();
  const nm = cleanName(emp.name) || '—';
  const w = document.createElement('div');
  w.id = 'accWrap';
  if (has === true) {
    const off = emp.accountActive === false;
    const mail = emp.accountEmail
      ? `<div class="kv"><span>الإيميل</span><b dir="ltr">${esc(emp.accountEmail)}</b></div>` : '';
    const state = off
      ? `<div class="accoff">${warnI}الحساب موقوف</div>`
      : `<div class="accok">${checkI}عنده حساب</div>`;
    w.innerHTML = `<div class="scrim" data-acc-x="1"></div>
      <div class="sheet">
        <div class="grab"></div>
        <div class="st"><div><b>حساب الدخول</b><s>${esc(nm)}</s></div><div class="x" data-acc-x="1">${xI}</div></div>
        ${state}${mail}
        <div class="note2">${off ? 'الحساب مقفول — الموظف مش قادر يسجّل حضور ولا يفتح تطبيق الموظف.' : 'إيقاف الحساب بيقفل دخوله فورًا — مش هيقدر يسجّل حضور ولا يفتح تطبيق الموظف.'}</div>
        ${devSection(emp)}
        <div id="accDelBox">
          ${off ? '' : '<div class="btn danger" id="accDel">إيقاف الحساب</div>'}
          <div class="btn cream" data-acc-x="1">${off ? 'تمام' : 'إلغاء'}</div>
        </div>
      </div>`;
  } else {
    const code = String(emp.code == null ? '' : emp.code);
    w.innerHTML = `<div class="scrim" data-acc-x="1"></div>
      <div class="sheet">
        <div class="grab"></div>
        <div class="st"><div><b>حساب دخول جديد</b><s>${esc(nm)}</s></div><div class="x" data-acc-x="1">${xI}</div></div>
        <div class="kv"><span>كود الدخول</span><b dir="ltr">${esc(code || '—')}</b></div>
        <div class="fld" style="margin-top:10px"><span>الباسورد</span><input id="accPass" type="text" dir="ltr" autocomplete="off" spellcheck="false" value="${genPass()}"><div class="rl" id="accRoll">↻</div></div>
        <div class="hint">الموظف بيدخل بكود الموظف + الباسورد ده · ٨ حروف على الأقل.</div>
        <div class="adv" id="accAdv">عايز إيميل مخصص للموظف؟</div>
        <div id="accMailBox" style="display:none"><div class="fld" style="margin-top:8px"><span>الإيميل</span><input id="accMail" type="email" inputmode="email" dir="ltr" placeholder="employee@mail.com" autocomplete="off" spellcheck="false"></div></div>
        <div class="terr" id="accErr"></div>
        <div class="okbtn" id="accGo">إنشاء الحساب</div>
        <div class="btn cream" data-acc-x="1">إلغاء</div>
        ${devSection(emp)}
      </div>`;
  }
  document.body.appendChild(w);
  document.querySelectorAll('[data-acc-x]').forEach(el => { el.onclick = acctSheetOpen; });
  if (emp.hasAccount) paintDevices(emp);
  const err = document.getElementById('accErr');
  const bad = (m, det) => {
    if (!err) return;
    err.innerHTML = esc(m) + (det ? `<s class="errdet">${esc(det)}</s>` : '');
    err.style.display = 'block';
  };
  const roll = document.getElementById('accRoll');
  if (roll) roll.onclick = () => { const p = document.getElementById('accPass'); if (p) p.value = genPass(); if (err) err.style.display = 'none'; };
  const adv = document.getElementById('accAdv');
  if (adv) adv.onclick = () => {
    const box = document.getElementById('accMailBox');
    if (!box) return;
    const open = box.style.display === 'none';
    box.style.display = open ? '' : 'none';
    adv.textContent = open ? 'إلغاء الإيميل المخصص' : 'عايز إيميل مخصص للموظف؟';
  };
  const go = document.getElementById('accGo');
  if (go) go.onclick = async () => {
    if (err) err.style.display = 'none';
    const pass = String((document.getElementById('accPass') || {}).value || '');
    const custom = String((document.getElementById('accMail') || {}).value || '').trim();
    const auto = staffEmail(emp.code);
    let mail = auto;
    if (custom) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(custom)) return bad('الإيميل المخصص مش صحيح');
      const mine = String((S.session && S.session.email) || '').toLowerCase();
      if (mine && custom.toLowerCase() === mine) return bad('ده إيميلك انت — اكتب إيميل الموظف اللي هيدخل بيه');
      mail = custom;
    } else if (!auto) {
      return bad('كود الموظف لازم يكون حروف إنجليزي أو أرقام — عدّل الكود الأول', 'code: ' + String(emp.code == null ? '(فاضي)' : emp.code));
    }
    if (pass.length < 8) return bad('الباسورد ٨ حروف على الأقل');
    go.classList.add('busy'); go.textContent = 'بيعمل الحساب…';
    try {
      await createEmpAccount(emp, mail, pass);
      emp.hasAccount = true; emp.accountEmail = mail; emp.accountActive = true;
      S.cache.team = null;
      acctSheetOpen();
      openCredsSheet(emp, mail, pass, !!custom);
      setRowBadge(emp.id, true, true);
    } catch (e) {
      go.classList.remove('busy'); go.textContent = 'إنشاء الحساب';
      bad(e.message || 'مقدرناش نعمل الحساب', e.detail || '');
    }
  };
  const del = document.getElementById('accDel');
  if (del) del.onclick = () => {
    const box = document.getElementById('accDelBox');
    if (!box) return;
    box.innerHTML = `<div class="warnbox">متأكد؟ هيتقفل دخول <b>${esc(nm)}</b> خلاص، وهيتشال من التطبيق.</div>
      <div class="btn danger" id="accDelYes">أيوه، اقفل الحساب</div>
      <div class="btn cream" id="accDelNo">رجوع</div>`;
    document.getElementById('accDelNo').onclick = () => openAcctSheet(emp, true);
    document.getElementById('accDelYes').onclick = async (ev) => {
      const b = ev.currentTarget;
      b.classList.add('busy'); b.textContent = 'بيقفل…';
      try {
        await deleteEmpAccount(emp);
        emp.hasAccount = true; emp.accountActive = false;
        S.cache.team = null;
        acctSheetOpen();
        toast('اتقفل دخول ' + nm);
        setRowBadge(emp.id, true, false);
      } catch (e) {
        b.classList.remove('busy'); b.textContent = 'أيوه، اقفل الحساب';
        const box2 = document.getElementById('accDelBox');
        if (box2) box2.insertAdjacentHTML('afterbegin', `<div class="terr" style="display:block">${esc(e.message || 'مقدرناش نقفل الحساب')}${e.detail ? `<s class="errdet">${esc(e.detail)}</s>` : ''}</div>`);
      }
    };
  };
}
function openCredsSheet(emp, mail, pass, custom) {
  const w = document.createElement('div');
  w.id = 'credsWrap';
  const nm = cleanName(emp.name) || '—';
  const code = String(emp.code == null ? '' : emp.code);
  const mailRow = custom ? `<div class="kv"><span>الإيميل</span><b dir="ltr">${esc(mail)}</b></div>` : '';
  const copyTxt = (custom ? 'الإيميل: ' + mail : 'كود الدخول: ' + code) + '\nالباسورد: ' + pass;
  w.innerHTML = `<div class="scrim" data-cred-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>بيانات الدخول</b><s>${esc(nm)}</s></div><div class="x" data-cred-x="1">${xI}</div></div>
      <div class="kv"><span>كود الدخول</span><b dir="ltr">${esc(code || '—')}</b></div>
      ${mailRow}
      <div class="kv"><span>الباسورد</span><b dir="ltr">${esc(pass)}</b></div>
      <div class="okbtn" id="credCopy">${checkI}نسخ البيانات</div>
      <div class="note2">ابعتهم للموظف — بيدخل بكود الموظف والباسورد، ويقدر يغيّر الباسورد بعد أول دخول.</div>
      <div class="btn cream" data-cred-x="1">تمام</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('credsWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-cred-x]').forEach(el => { el.onclick = close; });
  const cp = document.getElementById('credCopy');
  if (cp) cp.onclick = () => copyText(copyTxt);
}

/* v0.49: تأكيد قبل أي إيقاف/تفعيل — والموظف بياناته بتفضل */
function confirmAsk(title, msg, okTxt, danger, onOk) {
  if (document.getElementById('cfmWrap')) return;
  const w = document.createElement('div');
  w.id = 'cfmWrap';
  w.innerHTML = `<div class="scrim" data-cfm-x="1"></div>
    <div class="sheet">
      <div class="grab"></div>
      <div class="st"><div><b>${esc(title)}</b><s>${esc(msg)}</s></div><div class="x" data-cfm-x="1">${xI}</div></div>
      <div class="btn ${danger ? 'danger' : 'wide'}" id="cfmGo" style="margin-top:14px">${esc(okTxt)}</div>
      <div class="btn cream" data-cfm-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('cfmWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-cfm-x]').forEach(el => { el.onclick = close; });
  const goB = document.getElementById('cfmGo');
  goB.onclick = async () => {
    goB.classList.add('busy');
    try { await onOk(); close(); }
    catch (e) { goB.classList.remove('busy'); toast(srvMsg(e)); }
  };
}
function salVal(e) {
  return e.mode === 'fixed' ? e.fixed : ((e.mode === 'monthly_rate' || e.mode === 'monthly') ? e.monthlyRate : e.rate);
}
/* v0.54: توحيد اسم وضع الأجر — السيرفر بيرجّع monthly_rate وبعض الردود بترجّع monthly */
function normSalMode(m) {
  const v = String(m || '').toLowerCase();
  return v === 'monthly' ? 'monthly_rate' : v;
}
function salLine(e) {
  const m = SAL_MODE_LBL[e.mode] || '';
  if (!m) return 'نوع الأجر مش متحدد — افتح «المرتب والإعداد»';
  const v = num(salVal(e));
  const per = e.mode === 'hourly' ? ' / ساعة' : ' / شهر';
  return 'الأجر: ' + m + (v !== null ? ' · ' + money2(v) + per : ' · القيمة مش متسجلة');
}
function modeHint(m) {
  if (m === 'hourly') return 'سعر الساعة × الساعات اللي اشتغلها.';
  if (m === 'monthly_rate') return 'الراتب الشهري بيتقسم على أيام العمل ويطلع سعر الساعة. مثال: شهري ٦٠٠ جنيه على ٢٦ يوم عمل يطلع ٢٣.٠٨ جنيه في الساعة، وبعدها × الساعات اللي اشتغلها.';
  return 'مبلغ ثابت كل شهر، مش مربوط بعدد الساعات.';
}
async function askEmpActive(emp) {
  const off = emp.active !== false;
  const nm = cleanName(emp.name) || 'الموظف';
  confirmAsk(
    off ? 'إيقاف ' + nm : 'تفعيل ' + nm,
    off ? 'هيخرج من قايمة الشغالين ومش هيتحسب له مستحق جديد. بياناته وحركاته تفضل زي ما هي، وتقدر ترجّعه في أي وقت.' : 'هيرجع لقايمة الشغالين ويتحسب له مستحق من جديد.',
    off ? 'إيقاف' : 'تفعيل',
    off,
    async () => {
      const body = { p_employee_id: emp.id, p_name_ar: nm, p_is_active: !off };
      if (emp.jobTitle) body.p_job_title = emp.jobTitle;
      if (emp.phone) body.p_phone = emp.phone;
      /* v0.53: مبنبعتش المرتب هنا — ده مش تعديل مرتب، وبيخلي السيرفر يرفض الطلب كله لموظفي فارما فلاي.
         ولو السيرفر رجّع خطأ في الرد، مبنقولش «اتوقف» وهو مااتغيّرش. */
      const r = await rpcJ('rpc_update_employee', body);
      if (r && r.error) { const er = new Error(String(r.error)); er.code = String(r.error); er.data = r; throw er; }
      S.cache.team = null;
      toast(off ? 'الموظف اتوقف' : 'الموظف اتفعّل');
      if (S.screen === 'team' || S.screen === 'emp') go(S.screen);
    }
  );
}
function bindTeam(emps, model) {
  const m = (emps || []);
  document.querySelectorAll('[data-payall]').forEach(el => {
    if (!canEdit('team') && !canEdit('payroll')) return;
    el.onclick = () => {
      const cur = model || (S.cache.team && S.cache.team.v) || null;
      openPaySheet({ all: true, total: cur ? cur.totalDue : null, count: cur ? cur.employees.length : null, period: cur && cur.periodStart ? monDay(cur.periodStart) + ' لحد ' + monDay(cur.periodEnd || todayStr()) : '' });
    };
  });
  document.querySelectorAll('[data-pay]').forEach(el => {
    el.onclick = (ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      const id = el.dataset.pay;
      const emp = m.filter(x => String(x.id) === String(id))[0];
      if (emp) openPaySheet({ all: false, emp: emp });
    };
  });
  document.querySelectorAll('[data-emp]').forEach(el => {
    el.onclick = () => {
      const id = el.dataset.emp;
      if (!id) return;
      S.ui.empId = id; S.ui.empYm = nowYm();
      go('emp');
    };
  });
  document.querySelectorAll('[data-addemp]').forEach(el => { el.onclick = () => openAttAddSheet(); });
  document.querySelectorAll('[data-acct]').forEach(el => {
    el.onclick = (ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      const id = el.dataset.acct;
      const emp = m.filter(x => String(x.id) === String(id))[0];
      if (!emp) return;
      openAcctSheet(emp, emp.hasAccount === true);
    };
  });
  document.querySelectorAll('[data-empact]').forEach(el => {
    el.onclick = (ev) => {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      const id = el.dataset.empact;
      const emp = m.filter(x => String(x.id) === String(id))[0];
      if (emp) askEmpActive(emp);
    };
  });
}

/* ================= v0.47: حضور وانصراف — إضافة · مرتب · حركات =================
   كل رقم على الشاشة جاي من رد السيرفر زي ما هو. مفيش أي حساب محلي. */
const KIND_LABELS = { advance: 'سلفة', deduction: 'خصم', penalty: 'جزاء', lateness: 'تأخير', warning: 'تنبيه' };
const KIND_ICONS = { advance: 'card', deduction: 'file', penalty: 'warn', lateness: 'clock', warning: 'bell' };
const KIND_BG = { advance: '#F6EFD9', deduction: '#FBEAEA', penalty: '#FBEAEA', lateness: '#F6EFD9', warning: '#E8EFF3' };
const SAL_MODES = [['hourly', 'بالساعة'], ['monthly_rate', 'شهري'], ['fixed', 'ثابت']];
const SAL_MODE_LBL = { hourly: 'بالساعة', monthly_rate: 'شهري', monthly: 'شهري', fixed: 'ثابت' };
const EMP_ROLES = ['صيدلي', 'مساعد', 'توصيل', 'إداري'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ymLbl = (ym) => MONTHS_AR[Number(String(ym).slice(5, 7)) - 1] + ' ' + String(ym).slice(0, 4);
const hoursTxt = (v) => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
const nowYm = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };

/* نداء RPC بيرجّع الرد كامل — والخطأ بيتحوّل لكود + نص السيرفر */
async function rpcJ(name, params) {
  if (!S.session || !S.session.access_token) { const e = new Error('not_authenticated'); e.code = 'not_authenticated'; throw e; }
  if (S.session.exp && Date.now() > S.session.exp - 60000) { try { await refresh(); } catch (e) {} }
  let r;
  try {
    r = await fetch(CFG.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {})
    });
  } catch (e) { const er = new Error('network'); er.code = 'network'; er.status = 0; throw er; }
  let j = null;
  try { j = await r.json(); } catch (e) {}
  const o = Array.isArray(j) ? (j[0] || null) : j;
  const code = (o && (o.error || o.code)) || '';
  if (!r.ok || (o && o.ok === false)) {
    const er = new Error(code || ('http_' + r.status));
    er.code = code || ('http_' + r.status);
    er.status = r.status;
    er.data = o;
    throw er;
  }
  return o || {};
}
/* أي كود مش معروف بيظهر زي ما هو — مش بنخترع رسالة */
function srvMsg(e) {
  const c = String((e && e.code) || '');
  const d = (e && e.data) || {};
  const list = (x) => Array.isArray(x) ? x.join(' · ') : (x ? String(x) : '');
  const M = {
    forbidden: 'مش مسموح لك بالإجراء ده',
    not_authenticated: 'الجلسة انتهت — سجّل دخول تاني',
    network: 'مفيش نت — اتأكد من الاتصال وجرّب تاني',
    employee_not_found: 'الموظف مش موجود — اعمل تحديث للشاشة',
    branch_not_found: 'الفرع مش موجود — اعمل تحديث للشاشة واختار فرع تاني',
    name_required: 'اسم الموظف مطلوب',
    bad_salary_mode: 'نوع الأجر مش صح' + (d.allowed ? ' — المسموح: ' + list(d.allowed) : ''),
    bad_salary_value: 'قيمة الأجر مش صح — لازم رقم أكبر من صفر',
    branch_required: 'الفرع مطلوب',
    bad_kind: 'نوع الحركة مش صح' + (d.allowed ? ' — المسموح: ' + list(d.allowed) : ''),
    bad_amount: 'المبلغ مش صح',
    note_required: 'التنبيه محتاج ملاحظة مكتوبة',
    employee_has_no_account: 'الموظف لسه معملش حساب'
  };
  if (M[c]) return M[c];
  if (c && /^http_/.test(c)) return 'السيرفر رجّع ' + c.replace('http_', '') + ' — جرّب تاني';
  return (c || 'حصل خطأ') + (e && e.status ? ' (HTTP ' + e.status + ')' : '');
}
function sheetErr(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}

/* ---------- ١) إضافة موظف ---------- */
/* v0.47d: الفروع من السيرفر بجلسة الأدمن — مفيش قايمة ثابتة في الكود */
async function branchList() {
  const c = S.cache.brs;
  if (c && Date.now() - c.at < 300000) return c.v;
  let v = [];
  try { v = await many('branches', { select: 'id,name_ar,code', limit: 50 }); } catch (e) { v = []; }
  v = (v || []).filter(x => x && x.id).map(x => ({ id: String(x.id), name: x.name_ar || x.code || 'فرع' }));
  S.cache.brs = { at: Date.now(), v: v };
  return v;
}
function branchChips(brs, cur, attr, all) {
  const opts = (all && brs.length ? [['', 'الكل']] : []).concat(brs.map(b => [b.id, b.name]));
  return `<div style="display:grid;grid-template-columns:repeat(${Math.min(3, Math.max(1, opts.length))},1fr);gap:7px;margin-top:7px">` +
    opts.map(o => `<div class="chip${String(cur || '') === String(o[0]) ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10.5px" data-${attr}="${esc(o[0])}">${esc(o[1])}</div>`).join('') + `</div>`;
}
async function openAddEmpSheet() {
  if (document.getElementById('addWrap')) return;
  let role = EMP_ROLES[0], mode = 'hourly';
  const BRS = await branchList();
  let brSel = BRS.length === 1 ? BRS[0].id : (BRS.filter(b => b.id === CFG.branch)[0] ? CFG.branch : '');
  const w = document.createElement('div');
  w.id = 'addWrap';
  const valLbl = () => mode === 'hourly' ? 'قيمة الساعة' : (mode === 'monthly_rate' ? 'الراتب الشهري' : 'المبلغ الثابت');
  w.innerHTML = `<div class="scrim" data-add-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>إضافة موظف</b><s>الاسم · الدور · الأجر</s></div><div class="x" data-add-x="1">${xI}</div></div>
      <div class="fld" style="margin-top:14px"><span>الاسم</span><input id="aeName" type="text" placeholder="اسم الموظف" maxlength="60" autocomplete="off"></div>
      <div class="fld" style="margin-top:10px"><span>المسمى الوظيفي</span><input id="aeJob" type="text" placeholder="مثال: مساعد صيدلي" maxlength="60" autocomplete="off"></div>
      <div class="lbl2" style="margin-top:13px">الدور</div>
      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin-top:7px">${EMP_ROLES.map((r, i) => `<div class="chip${i === 0 ? ' on' : ''}" style="justify-content:center;padding:0 4px;font-size:10.5px" data-ae-role="${esc(r)}">${esc(r)}</div>`).join('')}</div>
      <div class="lbl2" style="margin-top:13px">نوع الأجر</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:7px">${SAL_MODES.map((m, i) => `<div class="chip${i === 0 ? ' on' : ''}" style="justify-content:center" data-ae-mode="${esc(m[0])}">${esc(m[1])}</div>`).join('')}</div>
      <div class="hint" id="aeModeHint" style="margin-top:7px">${esc(modeHint('hourly'))}</div>
      <div class="fld" style="margin-top:12px"><span id="aeValLbl">${esc(valLbl())}</span><input id="aeVal" type="number" inputmode="decimal" dir="ltr" placeholder="30" style="text-align:left" min="0" step="0.01"></div>
      <div class="fld" style="margin-top:10px"><span>التليفون</span><input id="aePhone" type="tel" inputmode="tel" dir="ltr" placeholder="اختياري" maxlength="20" style="text-align:left" autocomplete="off"></div>
      <div class="lbl2" style="margin-top:13px">الفرع</div>
      <div id="aeBrBox">${branchChips(BRS, brSel, 'ae-br')}</div>
      <div class="terr" id="aeErr"></div>
      <div class="okbtn" id="aeGo">${checkI}إضافة الموظف</div>
      <div class="btn cream" data-add-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('addWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-add-x]').forEach(el => { el.onclick = close; });
  document.querySelectorAll('[data-ae-br]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-ae-br]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); brSel = el.getAttribute('data-ae-br') || '';
    };
  });
  document.querySelectorAll('[data-ae-role]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-ae-role]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); role = el.getAttribute('data-ae-role');
    };
  });
  document.querySelectorAll('[data-ae-mode]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-ae-mode]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); mode = el.getAttribute('data-ae-mode');
      const l = document.getElementById('aeValLbl'); if (l) l.textContent = valLbl();
      const h = document.getElementById('aeModeHint'); if (h) h.textContent = modeHint(mode);
    };
  });
  const goBtn = document.getElementById('aeGo');
  goBtn.onclick = async () => {
    sheetErr('aeErr', '');
    const nm = String((document.getElementById('aeName') || {}).value || '').trim();
    if (!nm) return sheetErr('aeErr', 'اكتب اسم الموظف');
    const val = num((document.getElementById('aeVal') || {}).value);
    if (val === null || val <= 0) return sheetErr('aeErr', 'اكتب قيمة أجر أكبر من صفر');
    const ph = String((document.getElementById('aePhone') || {}).value || '').trim();
    if (!brSel) return sheetErr('aeErr', BRS.length ? 'اختار الفرع' : 'مفيش فروع متاحة — لازم يتعمل فرع الأول');
    goBtn.classList.add('busy'); goBtn.textContent = 'بيضيف…';
    try {
      const job = String((document.getElementById('aeJob') || {}).value || '').trim();
      const res = await rpcJ('rpc_create_employee', {
        p_name_ar: nm, p_role: role, p_salary_mode: mode,
        p_salary_value: val, p_branch_id: brSel, p_phone: ph || null, p_job_title: job || null
      });
      close();
      S.cache.team = null;
      showNewEmp(res, nm, role);
      if (S.screen === 'team' || S.screen === 'emp') go(S.screen);
    } catch (e) {
      goBtn.classList.remove('busy'); goBtn.innerHTML = checkI + 'إضافة الموظف';
      sheetErr('aeErr', srvMsg(e));
    }
  };
}
/* الكود بيظهر لوحده في شيت واضح */
function showNewEmp(res, nm, role) {
  const w = document.createElement('div');
  w.id = 'newWrap';
  const code = String((res && res.code) || '—');
  w.innerHTML = `<div class="scrim" data-new-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>الموظف اتضاف</b><s>${esc(nm)} · ${esc(role)}</s></div><div class="x" data-new-x="1">${xI}</div></div>
      <div style="margin-top:14px;background:#0F3D33;border-radius:18px;padding:16px;text-align:center">
        <div style="font-size:10px;font-weight:700;color:#B8E3CE">كود الموظف</div>
        <div dir="ltr" style="font-size:28px;font-weight:900;letter-spacing:1px;color:#F7F1E6;margin-top:4px;line-height:1.2">${esc(code)}</div>
      </div>
      <div class="note2">الكود ده بيدخل بيه الموظف على تطبيق الموظف — ابعتهوله مع الباسورد بعد ما تعمله حساب من «حساب الدخول».</div>
      <div class="okbtn" id="newCopy">${checkI}نسخ الكود</div>
      <div class="btn cream" data-new-x="1">تمام</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('newWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-new-x]').forEach(el => { el.onclick = close; });
  const cp = document.getElementById('newCopy');
  if (cp) cp.onclick = () => copyText(code);
}

/* ---------- ٢) شاشة تفاصيل الموظف — المرتب ---------- */
async function empScreen() {
  const id = String(S.ui.empId || '');
  root().innerHTML = `<div class="sc">${shd('تفاصيل الموظف', 'المرتب والحركات')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  if (!id) { go('team'); return; }
  let team = null;
  try { team = await teamFetch(); S.cache.team = { at: Date.now(), v: team }; } catch (e) {}
  if (S.screen !== 'emp') return;
  const emp = team ? (team.employees || []).filter(x => String(x.id) === id)[0] : null;
  if (!emp) {
    root().innerHTML = `<div class="sc">${shd('تفاصيل الموظف', '')}${errBox('الموظف مش موجود في القائمة — حدّث الشاشة')}
      <div class="btn ghost" data-go="team" style="margin-top:14px">رجوع للمتابعة</div></div>${nav(4)}`;
    bindUI(); return;
  }
  const ym = S.ui.empYm || nowYm();
  const yy = Number(ym.slice(0, 4)), mm = Number(ym.slice(5, 7));
  let pay = null, perr = '', adj = null, aerr = '';
  try { pay = await rpcJ('rpc_employee_payroll', { p_employee_id: id, p_year: yy, p_month: mm }); }
  catch (e) { perr = srvMsg(e); }
  try { adj = await rpcJ('rpc_list_adjustments', { p_employee_id: id, p_year: yy, p_month: mm }); }
  catch (e) { aerr = srvMsg(e); }
  if (S.screen !== 'emp') return;
  const nm = cleanName(emp.name) || '—';
  root().innerHTML = `<div class="sc">${shd(nm, (emp.code ? 'كود ' + emp.code + ' · ' : '') + 'المرتب والحركات')}
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px">
      <div class="chip" data-ym="-1" style="justify-content:center;width:38px;padding:0">‹</div>
      <div style="flex:1;text-align:center;font-size:12.5px;font-weight:800">${esc(ymLbl(ym))}</div>
      <div class="chip" data-ym="1" style="justify-content:center;width:38px;padding:0">›</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px;margin-top:12px">
      ${avatarHtml(emp, 46)}
      <div style="flex:1;min-width:0">
        <div style="font-size:11.5px;font-weight:800">${esc(emp.jobTitle || 'موظف')}</div>
        <div style="font-size:9.5px;font-weight:700;color:#6C7A74;margin-top:1px">${esc(emp.code ? 'كود ' + emp.code : '')}${emp.phone ? (emp.code ? ' · ' : '') + esc(emp.phone) : ''}</div>
        <div style="font-size:9.5px;font-weight:800;color:${emp.active === false ? '#8B2B2B' : '#0F3D33'};margin-top:2px">${esc(salLine(emp))}${emp.active === false ? ' · موقوف' : ''}</div>
      </div>
    </div>
    ${perr ? errBox(perr) : ''}
    ${payrollCard(pay, ym)}
    <div class="cbtns">
      <div class="btn wide" data-adjadd="1">${sv('plus')}إضافة حركة</div>
      <div class="btn ghost" data-att1="1">${sv('clock')}تسجيل حضور</div>
    </div>
    <div class="cbtns">
      <div class="btn ghost" data-acct1="1">${sv('key')}حساب الدخول</div>
    </div>
    <div class="cbtns">
      <div class="btn wide" data-slip="1">${sv('file')}كشف حساب</div>
      <div class="btn ghost" data-edit1="1">${sv('gear')}إعداد المرتب</div>
    </div>
    <div class="cbtns">
      <div class="btn ${emp.active === false ? 'wide' : 'danger'}" data-empact2="1">${emp.active === false ? 'تفعيل الموظف' : 'إيقاف الموظف'}</div>
    </div>
    ${aerr ? errBox(aerr) : ''}
    ${adjCard(adj)}
    <div class="note">المرتب والحركات من النظام — مفيش أي حساب في التطبيق. أي حركة بتتسجّل على الشهر اللي فوق.</div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-ym]').forEach(el => {
    el.onclick = () => {
      const d = new Date(yy, mm - 1 + Number(el.getAttribute('data-ym')), 1);
      S.ui.empYm = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      go('emp');
    };
  });
  const addB = document.querySelector('[data-adjadd]');
  if (addB) addB.onclick = () => openAdjSheet(emp, ym);
  const attB = document.querySelector('[data-att1]');
  if (attB) attB.onclick = () => openAttSheet(emp);
  const acctB = document.querySelector('[data-acct1]');
  if (acctB) acctB.onclick = () => openAcctSheet(emp, emp.hasAccount === true);
  const slipB = document.querySelector('[data-slip]');
  if (slipB) slipB.onclick = () => { S.ui.empId = emp.id; go('payslip'); };
  const editB = document.querySelector('[data-edit1]');
  if (editB) editB.onclick = () => openEditEmpSheet(emp);
  const actB = document.querySelector('[data-empact2]');
  if (actB) actB.onclick = () => askEmpActive(emp);
}

function payrollCard(p, ym) {
  if (!p) return card(`<div class="lbl2">المرتب · ${esc(ymLbl(ym))}</div><div class="note2">مش قادر أجيب المرتب دلوقتي — جرّب تحديث الشاشة.</div>`);
  const mode = SAL_MODE_LBL[p.salary_mode] || (p.salary_mode || '—');
  const net = num(p.net), gross = num(p.gross);
  const line = (ic, bg, t, sub, v) => `<div class="row"><div class="ic" style="background:${bg}">${sv(ic)}</div>
    <div class="rt"><b>${esc(t)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div><div class="rv val">${v}</div></div>`;
  return card(`<div class="lbl2">المرتب · ${esc(ymLbl(ym))}</div>
    <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-top:8px">
      <div>
        <div style="font-size:9.5px;font-weight:700;color:#9AA8A1">الصافي</div>
        <div class="val" style="font-size:26px;font-weight:900;letter-spacing:-1px;color:#0F3D33;line-height:1.2">${net !== null ? money2(net) : '—'} <s style="text-decoration:none;font-size:11px;font-weight:700;color:#5F7F73">ج.م</s></div>
      </div>
      <div style="text-align:left">
        <div style="font-size:9.5px;font-weight:700;color:#9AA8A1">إجمالي المستحق</div>
        <div class="val" style="font-size:13.5px;font-weight:800;color:#0F3D33;line-height:1.4">${gross !== null ? money2(gross) : '—'}</div>
      </div>
    </div>
    <div class="rows" style="margin-top:10px">
      ${line('card', '#F6EFD9', (p.salary_mode === 'fixed' ? 'المبلغ الثابت' : ((p.salary_mode === 'monthly_rate' || p.salary_mode === 'monthly') ? 'الراتب الشهري' : 'سعر الساعة')), mode, `<span class="val">${num(p.salary_value) !== null ? money2(num(p.salary_value)) : '—'}</span>`)}
      ${line('clock', '#E8EFF3', 'الساعات', '', `<span class="val">${hoursTxt(num(p.hours))}</span>`)}
      ${line('chart', '#E7F0EB', 'أيام العمل', '', `<span class="val">${fmt(num(p.days_worked))}</span>`)}
      ${line('card', '#F6EFD9', 'سلفة', '', `<span class="val">${money2(num(p.advance))}</span>`)}
      ${line('file', '#FBEAEA', 'خصومات', '', `<span class="val">${money2(num(p.deduction))}</span>`)}
      ${line('warn', '#FBEAEA', 'جزاءات', '', `<span class="val">${money2(num(p.penalty))}</span>`)}
      ${line('clock', '#F6EFD9', 'تأخير', '', `<span class="val">${money2(num(p.lateness))}</span>`)}
      ${line('tag', '#E8EFF3', 'حركات مسجلة', '', `<span class="val">${fmt(num(p.adjustments_count))}</span>`)}
    </div>`);
}

function adjCard(adj) {
  if (!adj) return card(`<div class="lbl2">الحركات</div><div class="note2">مش قادر أجيب الحركات دلوقتي.</div>`);
  const items = Array.isArray(adj.items) ? adj.items : [];
  const t = adj.totals || {};
  const tt = ['advance', 'deduction', 'penalty', 'lateness'].filter(k => num(t[k]) !== null && num(t[k]) !== 0)
    .map(k => KIND_LABELS[k] + ' ' + money2(num(t[k]))).join(' · ');
  const rows = items.map(it => {
    const k = String(it.kind || '');
    const amt = num(it.amount);
    return `<div class="row"><div class="ic" style="background:${KIND_BG[k] || '#E8EFF3'}">${sv(KIND_ICONS[k] || 'tag')}</div>
      <div class="rt"><b>${esc(KIND_LABELS[k] || k)}${it.note ? ' · ' + esc(it.note) : ''}</b>
      <span>${esc(String(it.created_at || ''))}${it.seen_at ? ' · اتشاف' : ''}</span></div>
      <div class="rv val">${(amt !== null && amt !== 0) ? money2(amt) : '—'}</div></div>`;
  }).join('');
  return card(`<div class="tsec" style="margin:0 0 6px"><b>الحركات</b><s>${fmt(num(adj.count) !== null ? num(adj.count) : items.length)} حركة</s></div>
    ${tt ? `<div class="note2" style="margin-top:0;margin-bottom:8px">الإجمالي: ${esc(tt)}</div>` : ''}
    ${items.length ? `<div class="rows">${rows}</div>` : `<div class="note2" style="margin-top:0">مفيش حركات على الشهر ده.</div>`}`);
}

/* ---------- ٣) إضافة حركة (سلفة · خصم · جزاء · تأخير · تنبيه) ---------- */
function openAdjSheet(emp, ym) {
  if (document.getElementById('adjWrap')) return;
  const period = String(ym || nowYm()) + '-01';
  let kind = 'advance';
  const w = document.createElement('div');
  w.id = 'adjWrap';
  const kinds = ['advance', 'deduction', 'penalty', 'lateness', 'warning'];
  w.innerHTML = `<div class="scrim" data-adj-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>إضافة حركة</b><s>${esc(cleanName(emp.name) || '—')} · ${esc(ymLbl(ym || nowYm()))}</s></div><div class="x" data-adj-x="1">${xI}</div></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:14px">${kinds.map((k, i) => `<div class="chip${i === 0 ? ' on' : ''}" style="justify-content:center;padding:0 4px" data-adj-kind="${k}">${esc(KIND_LABELS[k])}</div>`).join('')}</div>
      <div id="adjAmtBox"><div class="fld" style="margin-top:12px"><span>المبلغ</span><input id="adjAmt" type="number" inputmode="decimal" dir="ltr" placeholder="0.00" style="text-align:left" min="0" step="0.01"></div></div>
      <div class="fld" style="margin-top:10px"><span>ملاحظة</span><input id="adjNote" type="text" placeholder="السبب" maxlength="120" autocomplete="off"></div>
      <div class="kv"><span>الفترة</span><b dir="ltr">${esc(period)}</b></div>
      <div class="terr" id="adjErr"></div>
      <div class="okbtn" id="adjGo">${checkI}تسجيل الحركة</div>
      <div class="btn cream" data-adj-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('adjWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-adj-x]').forEach(el => { el.onclick = close; });
  document.querySelectorAll('[data-adj-kind]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-adj-kind]').forEach(o => o.classList.remove('on'));
      el.classList.add('on');
      kind = el.getAttribute('data-adj-kind');
      const box = document.getElementById('adjAmtBox');
      if (box) box.style.display = kind === 'warning' ? 'none' : '';
      const nt = document.getElementById('adjNote');
      if (nt) nt.placeholder = kind === 'warning' ? 'الملاحظة إلزامية للتنبيه' : 'السبب';
    };
  });
  const goBtn = document.getElementById('adjGo');
  goBtn.onclick = async () => {
    sheetErr('adjErr', '');
    const note = String((document.getElementById('adjNote') || {}).value || '').trim();
    const amt = kind === 'warning' ? 0 : num((document.getElementById('adjAmt') || {}).value);
    if (kind !== 'warning' && (amt === null || amt <= 0)) return sheetErr('adjErr', 'اكتب مبلغ أكبر من صفر');
    if (kind === 'warning' && !note) return sheetErr('adjErr', 'التنبيه محتاج ملاحظة مكتوبة');
    goBtn.classList.add('busy'); goBtn.textContent = 'بيسجّل…';
    try {
      await rpcJ('rpc_add_adjustment', {
        p_employee_id: emp.id, p_kind: kind, p_amount: amt,
        p_note: note || null, p_period: period
      });
      close();
      S.cache.team = null;
      toast('الحركة اتسجلت');
      go('emp');
    } catch (e) {
      goBtn.classList.remove('busy'); goBtn.innerHTML = checkI + 'تسجيل الحركة';
      sheetErr('adjErr', srvMsg(e));
    }
  };
}


/* ================= v0.47b: كشف حساب + صورة واتساب ================= */
const PS_W = 1080, PS_H = 1920;
const PS_INK = '#0F3D33', PS_CREAM = '#F7F1E6', PS_MINT = '#B8E3CE', PS_MUTED = '#6C7A74', PS_LINE = 'rgba(15,61,51,.10)';

function psFont(ctx, px, w) { ctx.font = (w || 800) + ' ' + px + 'px Cairo, "Noto Naskh Arabic", sans-serif'; }
function psAr(ctx, s, x, y, px, w, col) {
  psFont(ctx, px, w); ctx.fillStyle = col || PS_INK; ctx.textAlign = 'right'; ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic'; ctx.fillText(String(s == null ? '' : s), x, y);
}
function psNum(ctx, s, x, y, px, w, col) {
  psFont(ctx, px, w); ctx.fillStyle = col || PS_INK; ctx.textAlign = 'left'; ctx.direction = 'ltr';
  ctx.textBaseline = 'alphabetic'; ctx.fillText(String(s == null ? '' : s), x, y);
}
function psRound(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr); ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr); ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}
function psImg(src) {
  return new Promise(function (res) {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
}
const money2s = (v) => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const psKind = (k) => KIND_LABELS[String(k || '')] || String(k || '—');

async function drawPayslip(d) {
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
  const logo = await psImg('logo.png');
  const c = document.createElement('canvas');
  c.width = PS_W; c.height = PS_H;
  const x = c.getContext('2d');
  x.fillStyle = '#FBF8F0'; x.fillRect(0, 0, PS_W, PS_H);

  /* الهيدر */
  const g = x.createLinearGradient(0, 0, 380, 460);
  g.addColorStop(0, '#1B5544'); g.addColorStop(.55, '#12463A'); g.addColorStop(1, '#0A2721');
  x.fillStyle = g;
  psRound(x, 0, 0, PS_W, 470, 0); x.fill();
  x.fillStyle = 'rgba(184,227,206,.08)';
  x.beginPath(); x.arc(120, 40, 240, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(184,227,206,.06)';
  x.beginPath(); x.arc(980, 20, 200, 0, Math.PI * 2); x.fill();

  /* اللوجو */
  x.fillStyle = '#FBF8F0'; psRound(x, 888, 60, 132, 132, 34); x.fill();
  if (logo) { try { x.drawImage(logo, 904, 76, 100, 100); } catch (e) {} }
  else { psAr(x, 'ص', 954, 150, 64, 900, PS_INK); }

  psAr(x, String(d.company_name || 'صيدلية'), 856, 116, 38, 900, PS_CREAM);
  psAr(x, String(d.branch_name || ''), 856, 164, 24, 700, '#9FD3BE');
  psAr(x, 'كشف حساب موظف', 1020, 260, 26, 700, '#8FB3A5');
  psAr(x, String(d.month_label || ''), 1020, 330, 52, 900, PS_CREAM);

  /* كارت الموظف */
  x.save();
  x.shadowColor = 'rgba(15,61,51,.16)'; x.shadowBlur = 34; x.shadowOffsetY = 14;
  x.fillStyle = '#FFFFFF'; psRound(x, 60, 392, 960, 186, 34); x.fill();
  x.restore();
  const avCx = 178, avCy = 485, avR = 62;
  x.save();
  x.beginPath(); x.arc(avCx, avCy, avR, 0, Math.PI * 2); x.closePath();
  x.fillStyle = '#E7F0EB'; x.fill(); x.clip();
  let drew = false;
  if (d.avatar_img) { try { x.drawImage(d.avatar_img, avCx - avR, avCy - avR, avR * 2, avR * 2); drew = true; } catch (e) { drew = false; } }
  if (!drew) { psFont(x, 52, 900); x.fillStyle = PS_INK; x.textAlign = 'center'; x.direction = 'rtl'; x.textBaseline = 'middle'; x.fillText(String(d.initial || '—'), avCx, avCy + 2); }
  x.restore();
  x.beginPath(); x.arc(avCx, avCy, avR, 0, Math.PI * 2); x.strokeStyle = 'rgba(15,61,51,.14)'; x.lineWidth = 3; x.stroke();
  psAr(x, String(d.name_ar || '—'), 992, 452, 44, 900, PS_INK);
  const sub = [d.code ? 'كود ' + d.code : '', d.job_title || d.role_label || '', d.phone ? String(d.phone) : ''].filter(Boolean).join('  ·  ');
  psAr(x, sub, 992, 506, 24, 600, PS_MUTED);
  if (d.salary_mode_label) psAr(x, d.salary_mode_label + ' · ' + money2s(num(d.salary_value)) + ' ج.م', 992, 550, 22, 700, '#5F7F73');

  /* شريط الملخص */
  const stat = (bx, lbl, val) => {
    x.fillStyle = '#FFFFFF'; x.strokeStyle = PS_LINE; x.lineWidth = 2;
    psRound(x, bx, 616, 300, 132, 26); x.fill(); x.stroke();
    psAr(x, lbl, bx + 270, 662, 20, 700, PS_MUTED);
    psAr(x, val, bx + 270, 716, 34, 900, PS_INK);
  };
  stat(720, 'سعر الساعة', money2s(d.salary_value));
  stat(390, 'الساعات', hoursTxt(d.hours));
  stat(60, 'أيام العمل', fmt(num(d.days_worked)));

  /* جدول الأيام */
  let y = 796;
  const days = Array.isArray(d.days) ? d.days.slice() : [];
  const items = Array.isArray(d.items) ? d.items.slice() : [];
  const title = (t, n, yy) => {
    psAr(x, t, 1020, yy, 30, 900, PS_INK);
    if (n) psAr(x, n, 1020 - x.measureText(t).width - 20, yy, 20, 700, PS_MUTED);
    x.fillStyle = PS_INK; x.globalAlpha = .1; x.fillRect(60, yy + 18, 960, 2); x.globalAlpha = 1;
  };
  title('الأيام', fmt(days.length) + ' يوم', y + 26);
  y += 52;
  const cols = 2, cellW = 460, gapC = 40, cellH = 48;
  const maxDayRows = 13;
  let dayRows = Math.ceil(days.length / cols);
  let cutDays = 0;
  if (dayRows > maxDayRows) { dayRows = maxDayRows; cutDays = days.length - dayRows * cols; }
  const shownDays = cutDays ? days.slice(0, dayRows * cols) : days;
  shownDays.forEach((it, i) => {
    const r = Math.floor(i / cols), col = i % cols;
    const cellRight = 1020 - col * (cellW + gapC);
    const cellLeft = cellRight - cellW;
    const cy = y + r * cellH;
    if (r % 2 === 0) { x.fillStyle = 'rgba(15,61,51,.03)'; psRound(x, cellLeft, cy, cellW, cellH - 6, 12); x.fill(); }
    psAr(x, String(it.weekday || ''), cellRight - 104, cy + 31, 20, 600, PS_MUTED);
    psAr(x, String(it.date || '').slice(5), cellRight - 14, cy + 31, 21, 700, PS_INK);
    psNum(x, hoursTxt(num(it.hours)) + ' س', cellLeft + 16, cy + 31, 20, 800, PS_INK);
  });
  y += dayRows * cellH + 8;
  if (cutDays) { psAr(x, 'و' + fmt(cutDays) + ' يوم كمان في الشهر', 1020, y + 22, 20, 600, PS_MUTED); y += 34; }

  /* جدول الحركات */
  y += 26;
  title('الحركات', fmt(items.length) + ' حركة', y + 26);
  y += 52;
  const maxItems = 6;
  const cutItems = Math.max(0, items.length - maxItems);
  items.slice(0, maxItems).forEach((it, i) => {
    const yy = y + i * 54;
    x.fillStyle = 'rgba(15,61,51,.03)'; psRound(x, 60, yy, 960, 48, 14); x.fill();
    psAr(x, psKind(it.kind), 992, yy + 32, 22, 800, PS_INK);
    psNum(x, (num(it.amount) ? money2s(num(it.amount)) : '—'), 72, yy + 32, 22, 800, PS_INK);
    if (it.note) psAr(x, String(it.note).slice(0, 46), 880, yy + 32, 19, 600, PS_MUTED);
  });
  y += Math.min(items.length, maxItems) * 54 + (cutItems ? 30 : 0);
  if (cutItems) psAr(x, 'و' + fmt(cutItems) + ' حركة كمان', 1020, y, 20, 600, PS_MUTED);
  if (!items.length) { psAr(x, 'مفيش حركات على الشهر ده', 1020, y + 30, 22, 600, PS_MUTED); }

  /* الصافي */
  const netY = 1600; /* ملزوق تحت على أي مقاس — ٦٠ بكسل قبله وقبل الفوتر */
  const ng = x.createLinearGradient(60, netY, 1020, netY + 220);
  ng.addColorStop(0, '#1B5544'); ng.addColorStop(1, '#0A2721');
  x.fillStyle = ng; psRound(x, 60, netY, 960, 220, 36); x.fill();
  psAr(x, 'الصافي المستحق', 992, netY + 68, 26, 700, '#9FD3BE');
  psAr(x, money2s(num(d.net)) + ' ج.م', 992, netY + 156, 68, 900, PS_CREAM);
  const gl = [['إجمالي', money2s(num(d.gross))], ['سلفة', money2s(num(d.advance))], ['خصومات', money2s(num(d.deduction))], ['جزاءات', money2s(num(d.penalty))], ['تأخير', money2s(num(d.lateness))]];
  gl.forEach((it, i) => {
    const yy = netY + 50 + i * 34;
    psAr(x, it[0], 380, yy + 12, 19, 600, '#8FB3A5');
    psNum(x, it[1], 64, yy + 12, 19, 800, PS_CREAM);
  });
  psAr(x, 'اتعمل من تطبيق إدارة ' + String(d.company_name || ''), 1020, 1880, 18, 600, PS_MUTED);
  psNum(x, String(d.stamp || ''), 60, 1880, 18, 600, PS_MUTED);
  return c;
}

function b64ToBlob(b64, mime) {
  const bin = atob(b64), len = bin.length, u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime || 'image/png' });
}
/* الإرسال: الجسر الأصلي ← مشاركة المتصفح ← تحميل الملف. الشاشة متكسرش لو مفيش جسر. */
async function sharePayslip(b64, filename) {
  const br = window.AndroidShare;
  if (br && typeof br.shareImage === 'function') {
    try { br.shareImage(b64, filename); toast('اتفتح واتساب'); return 'bridge'; } catch (e) {}
  }
  try {
    const file = new File([b64ToBlob(b64)], filename, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
      await navigator.share({ files: [file], title: 'كشف حساب' });
      return 'share';
    }
  } catch (e) {}
  try {
    const a = document.createElement('a');
    a.href = 'data:image/png;base64,' + b64; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    toast('الصورة اتحفظت في التحميلات');
    return 'download';
  } catch (e) { toast('مقدرناش نصدّر الصورة'); return 'none'; }
}

const ROLE_LBL = { pharmacist: 'صيدلي', assistant: 'مساعد', delivery: 'توصيل', admin: 'إداري', cashier: 'كاشير', manager: 'مدير' };
let PS_LAST = null;
async function payslipScreen() {
  const id = String(S.ui.empId || '');
  if (!id) { go('team'); return; }
  const ym = S.ui.empYm || nowYm();
  const yy = Number(ym.slice(0, 4)), mm = Number(ym.slice(5, 7));
  root().innerHTML = `<div class="sc">${shd('كشف حساب', ymLbl(ym))}<div class="loading">بيجهّز الكشف…</div></div>${nav(4)}`;
  bindUI();
  let d = null, err = '';
  try { d = await rpcJ('rpc_employee_payslip', { p_employee_id: id, p_year: yy, p_month: mm }); }
  catch (e) { err = srvMsg(e); }
  if (S.screen !== 'payslip') return;
  if (!d) {
    root().innerHTML = `<div class="sc">${shd('كشف حساب', ymLbl(ym))}${errBox(err || 'مقدرناش نجيب الكشف')}
      <div class="btn ghost" data-go="emp" style="margin-top:14px">رجوع للموظف</div></div>${nav(4)}`;
    bindUI(); return;
  }
  d.month_label = ymLbl(ym);
  d.role_label = ROLE_LBL[String(d.role || '').toLowerCase()] || String(d.role || '');
  d.salary_mode_label = SAL_MODE_LBL[d.salary_mode] || '';
  d.initial = String(cleanName(d.name_ar) || '—').trim().charAt(0);
  const tm = S.cache.team && S.cache.team.v ? S.cache.team.v : null;
  const empR = tm ? (tm.employees || []).filter(x => String(x.id) === id)[0] : null;
  if (empR && empR.jobTitle) d.job_title = empR.jobTitle;
  if (empR && empR.avatar) d.avatar_img = await psImgCors(empR.avatar);
  d.stamp = todayStr();
  let b64 = '', perr = '';
  try {
    let c = await drawPayslip(d);
    try { b64 = c.toDataURL('image/png').split(',')[1]; }
    catch (eTaint) { d.avatar_img = null; c = await drawPayslip(d); b64 = c.toDataURL('image/png').split(',')[1]; }
  } catch (e) { perr = 'مقدرناش نرسم الصورة: ' + (e && e.message ? e.message : e); }
  if (S.screen !== 'payslip') return;
  const code = String(d.code || '');
  const fname = 'payslip-' + (code || 'emp') + '-' + ym + '.png';
  PS_LAST = { b64: b64, name: fname };
  root().innerHTML = `<div class="sc">${shd('كشف حساب', (d.name_ar ? String(d.name_ar) : '') + ' · ' + ymLbl(ym))}
    <div class="fline" style="text-align:center;margin-top:2px">${esc(String(d.company_name || ''))}${d.branch_name ? ' · ' + esc(String(d.branch_name)) : ''}</div>
    ${b64 ? `<div style="margin-top:12px;border-radius:18px;overflow:hidden;box-shadow:0 14px 34px rgba(15,61,51,.18);border:1px solid rgba(15,61,51,.08)">
      <img src="data:image/png;base64,${b64}" style="display:block;width:100%;height:auto">
    </div>` : errBox(perr || 'مفيش صورة')}
    <div class="cbtns" style="margin-top:14px">
      <div class="btn wide" id="psSend">إرسال على واتساب</div>
    </div>
    <div class="cbtns">
      <div class="btn ghost" id="psSave">حفظ الصورة</div>
      <div class="btn ghost" data-go="emp">رجوع</div>
    </div>
    <div class="note">الصورة ١٠٨٠×١٩٢٠ · كل الأرقام من النظام. الملف: ${esc(fname)}</div>
  </div>${nav(4)}`;
  bindUI();
  const send = document.getElementById('psSend');
  if (send) send.onclick = async () => {
    if (!b64) return toast('مفيش صورة تتبعت');
    send.classList.add('busy'); send.textContent = 'بيبعت…';
    await sharePayslip(b64, fname);
    send.classList.remove('busy'); send.textContent = 'إرسال على واتساب';
  };
  const save = document.getElementById('psSave');
  if (save) save.onclick = () => { if (b64) sharePayslip(b64, fname); };
}


function psImgCors(src) {
  return new Promise(function (res) {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    try { im.src = src; } catch (e) { res(null); }
  });
}

/* ================= v0.47c: الملف الشخصي للموظف (من ناحية الأدمن) ================= */
function avatarHtml(emp, size, ring) {
  const s = size || 40;
  const nm = cleanName(emp && emp.name) || '';
  const ini = initials(nm) || '—';
  const av = emp && emp.avatar ? String(emp.avatar) : '';
  const st = `width:${s}px;height:${s}px;border-radius:50%;overflow:hidden;flex:0 0 auto;display:flex;align-items:center;justify-content:center;background:#E7F0EB;border:${ring ? '2px solid #fff' : '1px solid rgba(15,61,51,.10)'};box-shadow:0 2px 8px rgba(15,61,51,.10)`;
  if (!av) return `<div style="${st};font-size:${Math.round(s * 0.34)}px;font-weight:900;color:#0F3D33">${esc(ini)}</div>`;
  return `<div style="${st}"><img src="${esc(av)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block" onerror="this.style.display='none';this.parentNode.textContent='${esc(ini)}'"></div>`;
}
/* نداء بتراجع: لو السيرفر مش عارف باراميتر جديد، بنعيد من غيره بدل ما الشغل يقف */
async function rpcWithFallback(fn, body, optional) {
  try { return await rpcJ(fn, body); }
  catch (e) {
    const m = String((e && (e.code + ' ' + ((e.data && (e.data.message || e.data.hint)) || ''))) || '');
    if (optional && /does not exist|Could not find the function|PGRST202|schema cache/i.test(m)) {
      const b2 = Object.assign({}, body);
      optional.forEach(k => { delete b2[k]; });
      const r = await rpcJ(fn, b2);
      r.__dropped = optional;
      return r;
    }
    throw e;
  }
}

async function openEditEmpSheet(emp) {
  if (document.getElementById('editWrap')) return;
  let mode = emp.mode || 'hourly';
  let active = emp.active !== false;
  const BRS = await branchList();
  let brSel = emp.branchId ? String(emp.branchId) : (BRS.length === 1 ? BRS[0].id : '');
  const valOf = (m) => m === 'hourly' ? emp.rate : ((m === 'monthly_rate' || m === 'monthly') ? emp.monthlyRate : emp.fixed);
  const w = document.createElement('div');
  w.id = 'editWrap';
  w.innerHTML = `<div class="scrim" data-edit-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto">
      <div class="grab"></div>
      <div class="st"><div><b>تعديل بيانات الموظف</b><s>${esc(cleanName(emp.name) || '—')}${emp.code ? ' · ' + esc(String(emp.code)) : ''}</s></div><div class="x" data-edit-x="1">${xI}</div></div>
      <div class="fld" style="margin-top:14px"><span>الاسم</span><input id="eeName" type="text" value="${esc(cleanName(emp.name) || '')}" maxlength="60"></div>
      <div class="fld" style="margin-top:10px"><span>المسمى الوظيفي</span><input id="eeJob" type="text" value="${esc(emp.jobTitle || '')}" placeholder="مثال: مساعد صيدلي" maxlength="60"></div>
      <div class="fld" style="margin-top:10px"><span>التليفون</span><input id="eePhone" type="tel" dir="ltr" value="${esc(emp.phone || '')}" placeholder="اختياري" maxlength="20" style="text-align:left"></div>
      <div class="lbl2" style="margin-top:13px">الفرع</div>
      <div>${branchChips(BRS, brSel, 'ee-br')}</div>
      <div class="lbl2" style="margin-top:13px">نوع الأجر</div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:7px">${SAL_MODES.map(m => `<div class="chip${m[0] === mode ? ' on' : ''}" style="justify-content:center" data-ee-mode="${esc(m[0])}">${esc(m[1])}</div>`).join('')}</div>
      <div class="hint" id="eeModeHint" style="margin-top:7px">${esc(modeHint(mode))}</div>
      <div class="fld" style="margin-top:12px"><span id="eeValLbl">${esc(mode === 'hourly' ? 'قيمة الساعة' : (mode === 'monthly_rate' ? 'الراتب الشهري' : 'المبلغ الثابت'))}</span><input id="eeVal" type="number" inputmode="decimal" dir="ltr" value="${valOf(mode) !== null && valOf(mode) !== undefined ? valOf(mode) : ''}" style="text-align:left" min="0" step="0.01"></div>
      <div class="swr" id="eeAct"><div class="swl"><b>الموظف نشط</b><s>لو مقفول مش هيحسب في المتابعة</s></div><div class="sw ${active ? 'on' : ''}" id="eeSw"><i></i></div></div>
      <div class="terr" id="eeErr"></div>
      <div class="okbtn" id="eeGo">${checkI}حفظ التعديلات</div>
      <div class="btn cream" data-edit-x="1">إلغاء</div>
    </div>`;
  document.body.appendChild(w);
  const close = () => { const x = document.getElementById('editWrap'); if (x) x.remove(); };
  document.querySelectorAll('[data-edit-x]').forEach(el => { el.onclick = close; });
  document.querySelectorAll('[data-ee-br]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-ee-br]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); brSel = el.getAttribute('data-ee-br') || '';
    };
  });
  document.querySelectorAll('[data-ee-mode]').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('[data-ee-mode]').forEach(o => o.classList.remove('on'));
      el.classList.add('on'); mode = el.getAttribute('data-ee-mode');
      const l = document.getElementById('eeValLbl');
      if (l) l.textContent = mode === 'hourly' ? 'قيمة الساعة' : (mode === 'monthly_rate' ? 'الراتب الشهري' : 'المبلغ الثابت');
      const h = document.getElementById('eeModeHint'); if (h) h.textContent = modeHint(mode);
      const v = document.getElementById('eeVal'); const cv = valOf(mode);
      if (v) v.value = (cv === null || cv === undefined) ? '' : cv;
    };
  });
  const sw = document.getElementById('eeSw');
  if (sw) sw.onclick = () => { active = !active; sw.classList.toggle('on', active); };
  const goBtn = document.getElementById('eeGo');
  goBtn.onclick = async () => {
    sheetErr('eeErr', '');
    const nm = String((document.getElementById('eeName') || {}).value || '').trim();
    if (!nm) return sheetErr('eeErr', 'اكتب اسم الموظف');
    const val = num((document.getElementById('eeVal') || {}).value);
    if (val === null || val <= 0) return sheetErr('eeErr', 'اكتب قيمة أجر أكبر من صفر');
    const job = String((document.getElementById('eeJob') || {}).value || '').trim();
    const ph = String((document.getElementById('eePhone') || {}).value || '').trim();
    /* v0.54: المرتب بيتحفظ كوحدة واحدة (الوضع + القيمة) عبر rpc_set_employee_salary —
       الدالة القديمة rpc_set_employee_hourly_rate بتكتب سعر الساعة بس، فالشهري والثابت كانوا بيقولوا «مش هيتم الحفظ».
       لو الدالة الجديدة لسه مش على السيرفر بنرجع للطريق القديم، والتحقق بالقراءة بعد الكتابة زي ما هو. */
    const oldMode = normSalMode(emp.mode || 'hourly');
    const oldVal = num(salVal(emp));
    const newMode = normSalMode(mode);
    const payChanged = (newMode !== oldMode) || (oldVal === null) || (Number(val) !== Number(oldVal));
    const branchMoved = !!(brSel && String(brSel) !== String(emp.branchId || ''));
    const otherChanged = (nm !== (cleanName(emp.name) || '')) || (job !== (emp.jobTitle || '')) ||
      (ph !== (emp.phone || '')) || (active !== (emp.active !== false)) || branchMoved;
    if (!payChanged && !otherChanged) { close(); return toast('مفيش تغيير'); }
    goBtn.classList.add('busy'); goBtn.textContent = 'بيحفظ…';
    const restore = () => { goBtn.classList.remove('busy'); goBtn.innerHTML = checkI + 'حفظ التعديلات'; };
    const done = (msg) => { close(); S.cache.team = null; S.cache.payroll = null; toast(msg || 'اتحفظ'); go('emp'); };
    const salLbl = (m) => (normSalMode(m) === 'hourly' ? 'سعر الساعة' : (normSalMode(m) === 'monthly_rate' ? 'الراتب الشهري' : 'المبلغ الثابت'));
    const salOf = (r, m) => (m === 'fixed' ? num(r.fixed_salary) : (m === 'monthly_rate' ? num(r.monthly_rate) : num(r.hourly_rate)));
    const errTxt = (e) => String((e && e.code) || '') + ' ' + String((e && e.data && (e.data.message || e.data.hint)) || '') + ' ' + String((e && e.message) || '');
    /* المرتب المقروء من السيرفر بعد الكتابة — من نفس المصدر اللي بتقرا منه شاشة الفريق، وبعده جدول المرتب */
    const readSal = async () => {
      try {
        const t = await rpcJ('rpc_team_attendance', {});
        const row = ((t && t.employees) || []).filter(x => String(x.employee_id) === String(emp.id))[0];
        if (row) {
          const m = normSalMode(row.salary_mode || '');
          if (m) return { mode: m, value: salOf(row, m) };
        }
      } catch (e) {}
      try {
        const rows = await api('employee_pay', { select: '*', employee_id: 'eq.' + emp.id, limit: 1 });
        if (Array.isArray(rows) && rows.length) {
          const m = normSalMode(rows[0].salary_mode || '');
          if (m) return { mode: m, value: salOf(rows[0], m) };
        }
      } catch (e) {}
      return undefined;
    };
    try {
      /* ١) المرتب لوحده: الوضع + القيمة في نداء واحد */
      let salWrote = false, salDenied = false;
      if (payChanged) {
        try {
          /* p_standard_month_days مش بنبعتها خالص — السيرفر بيفترض 26، وبعت null ممكن يتكتب null بدل الافتراضي */
          const r = await rpcJ('rpc_set_employee_salary', { p_employee_id: emp.id, p_mode: newMode, p_value: val });
          if (r && r.error) { const er = new Error(String(r.error)); er.code = String(r.error); er.data = r; throw er; }
          if (r && r.ok === false) { const er = new Error(String(r.message || 'not ok')); er.code = String(r.code || 'not_ok'); er.data = r; throw er; }
          salWrote = true;
        } catch (e) {
          const m = errTxt(e);
          const missing = /PGRST202|does not exist|Could not find the function|schema cache|\b404\b/i.test(m);
          const denied = /42501|permission denied/i.test(m);
          if (!missing && !denied) throw e;
          if (denied) salDenied = true;
          /* الدالة الجديدة لسه مش على السيرفر (أو مش متاحة للحساب) — بنرجع للطريق القديم */
          if (newMode === 'hourly') {
            try { await rpcJ('rpc_set_employee_hourly_rate', { p_employee_id: emp.id, p_rate: val }); salWrote = true; }
            catch (e2) {
              if (!/42501|permission denied|PGRST202|does not exist|Could not find|schema cache/i.test(errTxt(e2))) throw e2;
            }
          }
        }
      }
      /* ٢) باقي الحقول — ومنها المرتب لو النداء المخصص فشل */
      let updErr = null, ignored = [];
      const needUpdate = otherChanged || (payChanged && !salWrote);
      if (needUpdate) {
        const body = { p_employee_id: emp.id, p_name_ar: nm, p_phone: ph || null, p_job_title: job || null, p_is_active: active };
        /* v0.47d: بنبعت p_branch_id بس لما الفرع يتغيّر فعلاً — عشان نقل الفرع مايوقعش تعديل عادي */
        if (branchMoved) body.p_branch_id = brSel;
        if (payChanged && !salWrote) { body.p_salary_mode = newMode; body.p_salary_value = val; }
        try {
          const r = await rpcJ('rpc_update_employee', body);
          if (r && r.error) { const er = new Error(String(r.error)); er.code = String(r.error); er.data = r; updErr = er; }
          else if (r && Array.isArray(r.ignored_fields) && r.ignored_fields.length) ignored = r.ignored_fields;
        } catch (e) { updErr = e; }
      }
      /* ٣) التحقق: بنقرا المرتب من السيرفر ونقارن الوضع والقيمة */
      let readBack, salOk = false;
      if (payChanged) {
        readBack = await readSal();
        if (!readBack || readBack.value === null || readBack.value === undefined) {
          restore();
          return sheetErr('eeErr', 'مقدرتش أتأكد إن المرتب اتخزن — افتح ملف الموظف وشوف القيمة قبل ما تعتمد عليها.');
        }
        salOk = (normSalMode(readBack.mode) === newMode) && (Number(readBack.value) === Number(val));
        if (!salOk) {
          restore();
          const why = updErr ? srvMsg(updErr) : '';
          let msg = salLbl(newMode) + ' ما اتغيرش في السيرفر (المقروء: ' + salLbl(readBack.mode) + ' ' + money2(readBack.value) + ' — اللي بعتّه: ' + money2(val) + ').';
          if (why) msg += ' ' + why;
          else if (salDenied) msg += ' دالة حفظ المرتب مش متاحة للحساب ده.';
          return sheetErr('eeErr', msg);
        }
      }
      if (updErr || ignored.length) {
        const code = String((updErr && updErr.code) || '');
        const LBL = { name_ar: 'الاسم', name: 'الاسم', job_title: 'المسمى', phone: 'التليفون', pay: 'المرتب', branch_id: 'الفرع', is_active: 'التشغيل', code: 'الكود' };
        const rawIg = (updErr && updErr.data && Array.isArray(updErr.data.ignored_fields)) ? updErr.data.ignored_fields : ignored;
        const ig = rawIg.map(k => LBL[k] || k);
        if (!updErr || code === 'pharmafly_employee_readonly') {
          restore();
          const branchOk = branchMoved && ig.indexOf('الفرع') < 0;
          let msg = '';
          if (salOk) msg += salLbl(newMode) + ' اتحفظ ✓ وبقى ' + money2(readBack.value) + '. ';
          if (branchOk) msg += 'الفرع اتحدّث. ';
          if (ig.length) msg += 'الحقول دي متزامنة من فارما فلاي ومش بتتعدّل من هنا: ' + ig.join(' · ') + '.';
          return sheetErr('eeErr', msg || 'التعديل ما اتحفظش.');
        }
        throw updErr;
      }
      done(salOk ? 'اتحفظ — ' + salLbl(newMode) + ' بقى ' + money2(readBack.value) : 'اتحفظ');
    } catch (e) {
      restore();
      sheetErr('eeErr', srvMsg(e));
    }
  };}


/* ---------- v0.57: التقفيل اليومي = دفتر الحساب (مستقل عن أي مبيعات أو أرصدة تانية) ----------
   الرصيد الحالي = رصيد أول المدة + مجموع الإضافات − مجموع المصاريف.
   v0.61: الشفت بالاسم + وقت الإقفال + مبلغ الإقفال (closing_cash)، وصيغة ٢٤ ساعة من غير ص/م. */
const clMoney = (n) => money2(num(n) === null ? 0 : num(n));
const clPad = (v) => String(v).padStart(2, '0');
/* ٢٤ ساعة بأرقام لاتينية — مفيش ص/م عشان مفيش حاجة تتقلب في العربي */
const clTime = (iso) => { if (!iso) return ''; const d = new Date(iso); return clPad(d.getHours()) + ':' + clPad(d.getMinutes()); };
const clDay = (iso) => { if (!iso) return ''; const d = new Date(iso); return clPad(d.getDate()) + '/' + clPad(d.getMonth() + 1); };
/* اسم الشفت من ساعة الفتح: 4–13 صباحي · 14–21 مسائي · 22–3 ليلي */
const clKind = (iso) => { const h = new Date(iso).getHours(); return (h >= 4 && h < 14) ? 'صباحي' : (h >= 14 && h < 22) ? 'مسائي' : 'ليلي'; };
const clShiftName = (sh) => !sh ? 'من غير شفت' : ('شفت ' + clKind(sh.opened_at) + ' · ' + clDay(sh.opened_at));
const clShiftFull = (sh) => !sh ? 'من غير شفت' : (clShiftName(sh) + ' · من ' + clTime(sh.opened_at) + ' إلى ' + (sh.closed_at ? clTime(sh.closed_at) : 'لسه مفتوح'));
const clShiftAmt = (sh) => (sh && sh.closing_cash !== null && sh.closing_cash !== undefined) ? clMoney(sh.closing_cash) : '—';
/* الشفتات التالفة من فارما فلاي (أقل من ساعة أو أطول من يوم) مش بتظهر */
const clGoodShifts = (list) => (list || []).filter(s => {
  if (!s || !s.opened_at || !s.closed_at) return false;
  const h = (new Date(s.closed_at) - new Date(s.opened_at)) / 36e5;
  return h >= 1 && h <= 24;
});
/* أي طلب شبكة بيتقفل بسقف زمني — عشان الشاشة متعلّقش لو السيرفر ما ردّش */
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => { setTimeout(() => { const e = new Error('timeout'); e.code = 'timeout'; rej(e); }, ms); })]);
const clErrMsg = (e) => (e && e.code === 'timeout') ? 'السيرفر اتأخر في الرد — جرّب تاني' : srvMsg(e);

const clDayStr = (d) => { const x = d || new Date(); return x.getFullYear() + '-' + clPad(x.getMonth() + 1) + '-' + clPad(x.getDate()); };
const clDayShift = (str, delta) => { const p = String(str).split('-'); const d = new Date(+p[0], (+p[1]) - 1, +p[2]); d.setDate(d.getDate() + delta); return clDayStr(d); };
const clDayLabel = (str) => { const p = String(str).split('-'); return clPad(+p[2]) + '/' + clPad(+p[1]); };
const clTodayStr = () => clDayStr(new Date());

async function closingScreen() {
  if (!S.ui.cashDay) S.ui.cashDay = clTodayStr();
  const day = S.ui.cashDay;
  const cached = S.cache.cash;
  root().innerHTML = `<div class="sc">${shd('التقفيل اليومي', 'دفتر الحساب')}<div class="loading">بيحمّل…</div></div>${nav(4)}`;
  bindUI();
  let d = null, err = '';
  try {
    if (cached && cached.day === day && Date.now() - cached.at < 15000) d = cached.v;
    else { d = await withTimeout(rpcJ('rpc_cash_board2', { p_branch_id: CFG.branch, p_day: day }), 20000); if (d && !d.error) S.cache.cash = { at: Date.now(), day: day, v: d }; }
  } catch (e) { err = clErrMsg(e); }
  if (S.screen !== 'closing') return;
  if (!d || d.error) {
    const m = err || (d && d.error === 'forbidden' ? 'مش مسموح لك تشوف التقفيل اليومي' : 'مقدرناش نحمّل الدفتر');
    root().innerHTML = `<div class="sc">${shd('التقفيل اليومي', 'دفتر الحساب')}${errBox(m)}
      <div class="btn ghost" data-refresh="1" style="margin-top:14px">حاول تاني</div></div>${nav(4)}`;
    bindUI(); return;
  }
  const entries = d.entries || [], groups = d.groups || [], shifts = d.shifts || [];
  const cap = num(d.capital) || 0, cur = num(d.current_balance) || 0, open = num(d.opening_balance) || 0;
  const isClosed = !!d.closed_at;
  const brName = (d.branch && d.branch.name) || '';
  const canW = canEdit('closing') && !isClosed;
  const addT = entries.filter(e => e.kind === 'addition').reduce((a, e) => a + (num(e.amount) || 0), 0);
  const expT = entries.filter(e => e.kind === 'expense').reduce((a, e) => a + (num(e.amount) || 0), 0);
  const dayBar = `<div class="c" style="margin-top:10px;padding:9px 10px;display:flex;align-items:center;gap:8px">
      <div class="btn ghost" data-cash-day="-1" style="width:38px;height:34px;padding:0;flex:0 0 auto">‹</div>
      <div style="flex:1;text-align:center"><b style="font-size:14px;font-weight:900">${clDayLabel(day)}</b>
        <div style="font-size:9.5px;font-weight:800;color:${isClosed ? '#0F6B4F' : '#8B6A2B'};margin-top:2px">${isClosed ? 'مقفول ومحفوظ' : 'مفتوح'}</div></div>
      <div class="btn ghost" data-cash-day="1" style="width:38px;height:34px;padding:0;flex:0 0 auto">›</div>
    </div>`;
  const hero = `<div class="c" style="margin-top:10px;padding:15px;background:linear-gradient(180deg,#12483B,#0F3D33);color:#F7F1E6">
      <div style="font-size:11px;font-weight:800;opacity:.85">الرصيد الحالي${brName ? ' · ' + esc(brName) : ''}</div>
      <div style="display:flex;align-items:flex-end;gap:7px;margin-top:8px"><b style="font-size:32px;font-weight:800;line-height:1;letter-spacing:-1px">${clMoney(cur)}</b><span style="font-size:13px;font-weight:800;padding-bottom:3px">ج.م</span></div>
      <div style="display:flex;gap:14px;margin-top:10px;font-size:10.5px;font-weight:800;opacity:.9">
        <span>أول المدة ${clMoney(open)}</span><span>+ إضافات ${clMoney(addT)}</span><span>− مصاريف ${clMoney(expT)}</span>
      </div>
      <div style="margin-top:7px;font-size:9.5px;font-weight:700;opacity:.75">أول المدة جاي تلقائي من تقفيل اليوم اللي قبله (موجب أو سالب)</div>
    </div>`;
  const capCard = canW ? card(`<div class="lbl2">رصيد أول المدة / رأس المال الأساسي</div>
      <div style="display:flex;gap:8px;margin-top:2px;align-items:stretch">
        <div class="fld" style="flex:1"><span>رأس المال</span><input id="clCap" type="number" inputmode="decimal" dir="ltr" min="0" step="0.01" style="text-align:left" value="${cap}"></div>
        <div class="btn" id="clCapGo" style="width:86px;flex:0 0 auto">حفظ</div>
      </div>
      <div class="note2" style="margin-top:6px">ده أساس الحساب بتاع أول يوم بس — بعده الرصيد بيمشي لوحده.</div>`) : '';
  const addBtns = canW ? `<div class="cbtns" style="margin-top:12px">
      <div class="btn wide" data-cash-add="addition">${sv('plus')}إضافة</div>
      <div class="btn ghost" data-cash-add="expense">${sv('card')}مصاريف</div>
    </div>` : (isClosed ? `<div class="note2" style="margin-top:10px;text-align:center">اليوم ده مقفول — افتح يوم تاني من فوق عشان تسجل حركة.</div>` : '');
  const list = entries.length ? card(`<div class="lbl2">الحركات · ${fmt(entries.length)}</div><div class="rows">` + entries.slice().reverse().map(e => {
    const isExp = e.kind === 'expense';
    const sh = shifts.filter(s => String(s.id) === String(e.shift_id))[0] || null;
    const emp = e.employee_id ? ((d.employees || []).filter(x => String(x.id) === String(e.employee_id))[0] || null) : null;
    const rowTitle = e.employee_id ? ('سلفة · ' + ((emp && emp.name) || 'موظف')) : e.name;
    return `<div class="row"${canW ? ` data-cash-edit="${esc(e.id)}"` : ''} style="${canW ? 'cursor:pointer' : ''}"><div class="ic" style="background:${isExp ? '#FDECEC' : '#E7F0EB'};color:${isExp ? '#8B2B2B' : '#0F6B4F'};font-size:17px;font-weight:800;line-height:1">${isExp ? '−' : '+'}</div>
      <div class="rt"><b>${esc(rowTitle)}</b><span>${esc(sh ? clShiftName(sh) : 'من غير شفت')}${e.note ? ' · ' + esc(e.note) : ''}</span></div>
      <div class="rv val" style="color:${isExp ? '#8B2B2B' : '#0F6B4F'}">${isExp ? '−' : '+'}${clMoney(e.amount)}</div></div>`;
  }).join('') + `</div>`) : card(`<div class="lbl2">الحركات</div><div class="note2">مفيش حركات في اليوم ده — ابدأ بـ«إضافة» أو «مصاريف».</div>`);
  const chain = groups.length ? card(`<div class="lbl2">تقفيل على تقفيل</div><div class="rows">` + groups.slice().reverse().map(g => `<div class="row"><div class="ic" style="background:#E7F0EB;color:#0F3D33;font-size:15px;font-weight:800;line-height:1">ح</div>
      <div class="rt"><b>${esc(g.shift_id ? clShiftName(g.shift) : 'من غير شفت')}</b><span>${fmt(g.count)} حركة · إضافات ${clMoney(g.additions)} · مصاريف ${clMoney(g.expenses)}</span></div>
      <div class="rv val" style="text-align:left">${clMoney(g.balance_after)}<div style="font-size:9px;font-weight:800;color:#6C7A74">الرصيد بعده</div></div></div>`).join('') + `</div>`) : '';
  const closeBtn = canW ? `<div class="okbtn" id="clClose" style="margin-top:14px">${checkI}حفظ التقفيل · ${clDayLabel(day)}</div>
      <div class="note2" style="margin-top:7px;text-align:center">بيقفل حركات اليوم ويثبّت الرصيد ${clMoney(cur)} — والرصيد ده يبقى أول المدة لليوم اللي بعده.</div>` : '';
  root().innerHTML = `<div class="sc" style="padding-bottom:196px">${shd('التقفيل اليومي', 'دفتر الحساب')}
    ${dayBar}${hero}${capCard}${addBtns}${list}${chain}${closeBtn}
    <div style="height:104px"></div>
  </div>${nav(4)}`;
  bindUI();
  document.querySelectorAll('[data-cash-day]').forEach(el => { el.onclick = () => { S.ui.cashDay = clDayShift(S.ui.cashDay, +el.getAttribute('data-cash-day')); S.cache.cash = null; go('closing'); }; });
  const capGo = document.getElementById('clCapGo');
  if (capGo) capGo.onclick = async () => {
    const v = num((document.getElementById('clCap') || {}).value);
    if (v === null || v < 0) return toast('اكتب رصيد صحيح');
    capGo.classList.add('busy'); capGo.textContent = 'بيحفظ…';
    try {
      const r = await withTimeout(rpcJ('rpc_set_branch_capital', { p_branch_id: CFG.branch, p_capital: v }), 20000);
      if (r && r.error) throw new Error(r.error);
      S.cache.cash = null; toast('اتحفظ · رأس المال ' + clMoney(v)); go('closing');
    } catch (e) { capGo.classList.remove('busy'); capGo.textContent = 'حفظ'; toast(clErrMsg(e)); }
  };
  const closeEl = document.getElementById('clClose');
  if (closeEl) closeEl.onclick = () => {
    confirmAsk('حفظ التقفيل', 'هيتقفل يوم ' + clDayLabel(day) + ' برصيد ' + clMoney(cur) + ' ج.م، والرصيد ده ينزل أول المدة لليوم اللي بعده.', 'احفظ', false, async () => {
      closeEl.classList.add('busy'); closeEl.textContent = 'بيحفظ…';
      try {
        const r = await withTimeout(rpcJ('rpc_cash_day_close', { p_branch_id: CFG.branch, p_day: day }), 25000);
        if (r && r.error) throw new Error(r.error);
        S.cache.cash = null; toast('اتقفل · الرصيد ' + clMoney(r.closing_balance)); go('closing');
      } catch (e) { closeEl.classList.remove('busy'); closeEl.innerHTML = checkI + 'حفظ التقفيل · ' + clDayLabel(day); toast(clErrMsg(e)); }
    });
  };
  document.querySelectorAll('[data-cash-add]').forEach(el => { el.onclick = () => cashEntrySheet(el.getAttribute('data-cash-add'), shifts, null, d.employees || []); });
  document.querySelectorAll('[data-cash-edit]').forEach(el => {
    el.onclick = () => { const e = entries.filter(x => String(x.id) === el.getAttribute('data-cash-edit'))[0]; if (e) cashEntrySheet(e.kind, shifts, e, d.employees || []); };
  });
}

/* شاشة الحركة: مسار (أ) اختار شفت → المبلغ بيتعبى من مبلغ الإقفال والاسم اختياري
   مسار (ب) «من غير شفت» → اسم ومبلغ من مزاجه، الاتنين إلزاميين */
function cashEntrySheet(kind, shifts, entry, emps) {
  if (document.getElementById('ceWrap')) return;
  let k = entry ? entry.kind : (kind === 'addition' ? 'addition' : 'expense');
  const EMP = emps || [];
  let empId = entry && entry.employee_id ? String(entry.employee_id) : '';
  const empById = (id) => EMP.filter(x => String(x.id) === String(id))[0] || null;
  const all = shifts || [];
  const good = clGoodShifts(all);
  const byId = (id) => all.filter(s => String(s.id) === String(id))[0] || null;
  const autoAmt = (id) => { const s = byId(id); return (s && s.closing_cash !== null && s.closing_cash !== undefined) ? String(num(s.closing_cash)) : ''; };
  let shiftId = entry ? (entry.shift_id ? String(entry.shift_id) : '') : ((good[0] && good[0].id) || '');
  let touched = !!entry;
  const w = document.createElement('div');
  w.id = 'ceWrap';
  const draw = () => {
    const isExp = k === 'expense';
    const amtVal = entry ? String(num(entry.amount) || '') : (shiftId ? autoAmt(shiftId) : '');
    w.innerHTML = `<div class="scrim" data-ce-x="1"></div>
      <div class="sheet" style="max-height:92vh;overflow-y:auto">
        <div class="grab"></div>
        <div class="st"><div><b>${entry ? 'تعديل حركة' : 'حركة جديدة'}</b><s>النوع · الاسم · المبلغ · الشفت</s></div><div class="x" data-ce-x="1">${xI}</div></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:14px">
          <div class="chip${isExp ? ' on' : ''}" style="justify-content:center" data-ce-kind="expense">مصاريف</div>
          <div class="chip${!isExp ? ' on' : ''}" style="justify-content:center" data-ce-kind="addition">إضافة</div>
        </div>
        ${isExp ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:7px">
          <div class="chip${!empId ? ' on' : ''}" style="justify-content:center;font-size:10.5px" data-ce-adv="0">مصروف عادي</div>
          <div class="chip${empId ? ' on' : ''}" style="justify-content:center;font-size:10.5px" data-ce-adv="1">سلفة موظف</div>
        </div>` : ''}
        ${isExp && empId ? `<div id="ceEmpBox" style="margin-top:10px">
          <div class="lbl2">الموظف (من البصمة)</div>
          <div style="max-height:158px;overflow-y:auto;display:grid;grid-template-columns:1fr;gap:6px;margin-top:6px;-webkit-overflow-scrolling:touch">
            ${EMP.map(x => `<div class="chip${String(empId) === String(x.id) ? ' on' : ''}" style="justify-content:space-between;font-size:10.5px;padding:0 12px" data-ce-emp="${esc(x.id)}"><span>${esc(x.name || 'موظف')}</span><b style="font-size:10px;opacity:.75">كود ${esc(x.code || '—')}</b></div>`).join('')}
          </div>
        </div>` : ''}
        <div class="lbl2" style="margin-top:14px">الشفت</div>
        <div id="ceShiftPicked" style="margin-top:2px;background:#E7F0EB;border-radius:12px;padding:9px 11px;font-size:11px;font-weight:800;color:#0F3D33">${esc(shiftId ? clShiftFull(byId(shiftId)) : 'من غير شفت — اكتب الاسم والمبلغ')}</div>
        <div id="ceShiftList" style="max-height:214px;overflow-y:auto;display:grid;grid-template-columns:1fr;gap:6px;margin-top:7px;-webkit-overflow-scrolling:touch">
          <div class="chip${!shiftId ? ' on' : ''}" style="justify-content:center" data-ce-shift="">من غير شفت</div>
          ${good.map(s => `<div class="chip${shiftId && String(shiftId) === String(s.id) ? ' on' : ''}" style="justify-content:space-between;font-size:10px;padding:0 12px" data-ce-shift="${esc(s.id)}"><span>${esc(clShiftName(s))} · اتقفل ${esc(clTime(s.closed_at))}</span><b style="font-size:10.5px">${esc(clShiftAmt(s))}</b></div>`).join('')}
        </div>
        <div class="note2" style="margin-top:7px">المبلغ اللي جنب الشفت هو اللي الشفت اتقفل بيه في فارما فلاي. الشفت المفتوح والشفتات التالفة مش بتظهر.</div>
        <div class="fld" style="margin-top:12px"><span>الاسم</span><input id="ceName" type="text" maxlength="60" value="${entry ? esc(entry.name || '') : ''}" placeholder="${empId ? 'اختياري — هيتسجل سلفة · ' + esc((empById(empId) || {}).name || 'موظف') : (shiftId ? 'اختياري — هيتسجل باسم الشفت' : 'مثال: توريد')}"></div>
        <div class="fld" style="margin-top:10px"><span>المبلغ</span><input id="ceAmt" type="number" inputmode="decimal" dir="ltr" min="0" step="0.01" style="text-align:left" value="${esc(amtVal)}" placeholder="0"></div>
        <div class="fld" style="margin-top:12px"><span>ملاحظة (اختياري)</span><input id="ceNote" type="text" maxlength="80" value="${entry && entry.note ? esc(entry.note) : ''}"></div>
        <div class="terr" id="ceErr"></div>
        <div class="note2" id="ceHint" style="margin-bottom:6px"></div>
        <div class="okbtn" id="ceGo">${checkI}${entry ? 'حفظ التعديل' : 'تسجيل الحركة'}</div>
        ${entry ? `<div class="btn danger" id="ceDel" style="margin-top:8px">مسح الحركة</div>` : ''}
        <div class="btn cream" data-ce-x="1">إلغاء</div>
      </div>`;
    document.querySelectorAll('[data-ce-x]').forEach(el => { el.onclick = () => w.remove(); });
    document.querySelectorAll('[data-ce-kind]').forEach(el => { el.onclick = () => { const nm = (document.getElementById('ceName') || {}).value || ''; const am = (document.getElementById('ceAmt') || {}).value || ''; k = el.getAttribute('data-ce-kind'); draw(); const n2 = document.getElementById('ceName'), a2 = document.getElementById('ceAmt'); if (n2) n2.value = nm; if (a2) a2.value = am; sync(); }; });
    document.querySelectorAll('[data-ce-adv]').forEach(el => { el.onclick = () => {
      const nm = (document.getElementById('ceName') || {}).value || ''; const am = (document.getElementById('ceAmt') || {}).value || '';
      empId = el.getAttribute('data-ce-adv') === '1' ? (EMP[0] ? String(EMP[0].id) : 'emp') : '';
      draw(); const n2 = document.getElementById('ceName'), a2 = document.getElementById('ceAmt');
      if (n2) n2.value = nm; if (a2) a2.value = am; sync();
    }; });
    document.querySelectorAll('[data-ce-emp]').forEach(el => { el.onclick = () => {
      document.querySelectorAll('[data-ce-emp]').forEach(o => o.classList.remove('on')); el.classList.add('on');
      empId = el.getAttribute('data-ce-emp');
      const nm2 = document.getElementById('ceName');
      if (nm2) nm2.placeholder = 'اختياري — هيتسجل سلفة · ' + ((empById(empId) || {}).name || 'موظف');
      sync();
    }; });
    document.querySelectorAll('[data-ce-shift]').forEach(el => { el.onclick = () => {
      document.querySelectorAll('[data-ce-shift]').forEach(o => o.classList.remove('on')); el.classList.add('on');
      shiftId = el.getAttribute('data-ce-shift') || '';
      const amt = document.getElementById('ceAmt');
      if (amt) { amt.value = shiftId ? autoAmt(shiftId) : ''; }   /* «من غير شفت» بيمسح المبلغ اللي اتعبى لوحده */
      touched = false;
      const pv = document.getElementById('ceShiftPicked');
      if (pv) pv.textContent = shiftId ? clShiftFull(byId(shiftId)) : 'من غير شفت — اكتب الاسم والمبلغ';
      const nm = document.getElementById('ceName');
      if (nm) nm.placeholder = shiftId ? 'اختياري — هيتسجل باسم الشفت' : 'مثال: توريد';
      sync();
    }; });
    const btnGo = document.getElementById('ceGo');
    btnGo.onclick = async () => {
      sheetErr('ceErr', '');
      const nm = String((document.getElementById('ceName') || {}).value || '').trim();
      const amt = num((document.getElementById('ceAmt') || {}).value);
      const note = String((document.getElementById('ceNote') || {}).value || '').trim();
      if (k === 'expense' && empId && !empById(empId)) return sheetErr('ceErr', 'اختار الموظف اللي السلفة له');
      if (!shiftId && !nm && !empId) return sheetErr('ceErr', 'اكتب اسم الحركة — أو اختار شفت');
      if (amt === null || amt <= 0) return sheetErr('ceErr', 'اكتب مبلغ أكبر من صفر');
      btnGo.classList.add('busy'); btnGo.textContent = 'بيحفظ…';
      try {
        const r = await withTimeout(rpcJ('rpc_cash_entry_save', { p_id: entry ? entry.id : null, p_branch_id: CFG.branch, p_kind: k, p_name: nm, p_amount: amt, p_shift_id: shiftId || null, p_note: note || null, p_employee_id: (k === 'expense' && empId) ? empId : null }), 25000);
        if (r && r.error) throw new Error(r.error === 'shift_not_closed' ? 'الشفت ده مش مقفول — اختار شفت مقفول' : r.error);
        w.remove(); S.cache.cash = null; toast(entry ? 'اتعدّلت' : 'اتسجلت'); go('closing');
      } catch (e) { btnGo.classList.remove('busy'); btnGo.innerHTML = checkI + (entry ? 'حفظ التعديل' : 'تسجيل الحركة'); sheetErr('ceErr', clErrMsg(e)); }
    };
    const sync = () => {
      const nm = String((document.getElementById('ceName') || {}).value || '').trim();
      const amt = num((document.getElementById('ceAmt') || {}).value);
      const okName = shiftId || empId ? true : !!nm;
      const okAmt = amt !== null && amt > 0;
      const ok = okName && okAmt;
      const g = document.getElementById('ceGo'), h = document.getElementById('ceHint');
      if (g) { g.style.opacity = ok ? '1' : '.45'; g.style.pointerEvents = ok ? 'auto' : 'none'; }
      if (h) h.textContent = ok ? '' : (!okName ? 'اكتب الاسم أو اختار شفت أو موظف عشان تقدر تسجل' : 'اكتب المبلغ عشان تقدر تسجل');
    };
    const nmEl = document.getElementById('ceName'), amEl = document.getElementById('ceAmt');
    if (nmEl) nmEl.oninput = sync;
    if (amEl) amEl.oninput = () => { touched = true; sync(); };
    sync();
    const del = document.getElementById('ceDel');
    if (del) del.onclick = () => { confirmAsk('مسح الحركة', 'هتتشال من الدفتر خالص.', 'امسح', true, async () => { try { await withTimeout(rpcJ('rpc_cash_entry_delete', { p_id: entry.id }), 20000); w.remove(); S.cache.cash = null; toast('اتمسحت'); go('closing'); } catch (e) { sheetErr('ceErr', clErrMsg(e)); } }); };
  };
  document.body.appendChild(w);
  draw();
}

function soonScreen(title, tab) {
  root().innerHTML = `<div class="sc">${shd(title, '')}<div class="loading" style="flex-direction:column;gap:6px"><span>الشاشة دي لسه مش مبنية</span><span class="dim" style="font-size:10px">محتاجة بيانات من السيرفر</span></div></div>${nav(tab === undefined ? 4 : tab)}`;
  bindUI();
}

function bindUI() {
  bindGo();
  bindTarget();
  /* سهم الرجوع جوه الشاشة بيمشي على نفس سجل الرجوع — مش نطة للرئيسية */
  document.querySelectorAll('[data-back]').forEach(el => {
    el.onclick = (e) => { if (e) e.preventDefault(); appBack(); };
  });
  document.querySelectorAll('[data-chip]').forEach(el => {
    el.onclick = () => {
      const k = el.dataset.chip;
      if (k.indexOf(':') > -1) { const [a, b] = k.split(':'); S.ui[a] = Object.assign({}, S.ui[a] || {}, { [b]: el.dataset.val }); }
      else S.ui[k] = el.dataset.val;
      go(S.screen);
    };
  });
  /* v0.49: كروت نوع البيع بتفتح أيام النوع ده */
  document.querySelectorAll('[data-kind]').forEach(el => {
    el.onclick = () => {
      const v = el.dataset.kind || '';
      S.ui.msales = Object.assign({}, S.ui.msales || {}, { kind: (S.ui.msales && S.ui.msales.kind === v) ? '' : v });
      go(S.screen);
    };
  });
  /* v0.49: عنوان الهيدر لو مش داخل في سطر واحد، صغّر الخط بدل ما يتقطع */
  fitTitles(); setTimeout(fitTitles, 200); setTimeout(fitTitles, 700);
  document.querySelectorAll('[data-refresh]').forEach(el => { el.onclick = () => go(S.screen); });
  document.querySelectorAll('[data-disc]').forEach(el => { el.onclick = () => { S.ui.ordersDisc = true; go('orders'); }; });
  document.querySelectorAll('[data-disc-clear]').forEach(el => { el.onclick = () => { S.ui.ordersDisc = false; go('orders'); }; });
  document.querySelectorAll('[data-search]').forEach(el => {
    el.onkeydown = (e) => { if (e.key === 'Enter') { S.ui[el.dataset.search] = el.value.trim(); S.focus = el.dataset.search; go(S.screen); } };
    if (S.focus === el.dataset.search) { el.focus(); const v = el.value; el.value = ''; el.value = v; S.focus = null; }
  });
  bindPull();
  /* الشريط: لو التاب اتغير من الشاشة اللي فاتت نحرّكه، وإلا نثبته على التاب الصح */
  if (S.ui.navFrom !== null && S.ui.navFrom !== undefined && S.ui.navActive !== null && S.ui.navActive !== undefined && S.ui.navFrom !== S.ui.navActive) {
    const nf = S.ui.navFrom; S.ui.navFrom = null; navAnimate(nf, S.ui.navActive);
  } else { S.ui.navFrom = null; navPlace(); }
}

function fitTitles() {
  document.querySelectorAll('.shd-t h2').forEach(h => {
    const w = h.clientWidth;
    if (!w) return;
    const cs = getComputedStyle(h);
    const sp = document.createElement('span');
    sp.textContent = h.textContent;
    sp.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-family:' + cs.fontFamily + ';font-weight:' + cs.fontWeight + ';letter-spacing:' + cs.letterSpacing;
    document.body.appendChild(sp);
    let fs = parseFloat(cs.fontSize) || 19, guard = 0;
    sp.style.fontSize = fs + 'px';
    while (sp.offsetWidth > w && fs > 12 && guard++ < 24) { fs -= 1; sp.style.fontSize = fs + 'px'; }
    if (fs < (parseFloat(cs.fontSize) || 19)) h.style.setProperty('font-size', fs + 'px', 'important');
    sp.remove();
  });
}

const PTR = { on: false, y: 0, d: 0 };
function bindPull() {
  const sc = document.querySelector('.sc');
  if (!sc || sc.dataset.ptr) return;
  sc.dataset.ptr = '1';
  /* v0.39: السحب للتحديث ميفضلش شغّال طول الوقت — كان بيحرّك الصفحة كلها مع كل لمسة
     (ده اللي كان بيعمل اللاج والتقطيع في السكرول). بقى بيشتغل بس لما تكون فوق خالص. */
  sc.addEventListener('touchstart', e => {
    PTR.on = (window.scrollY || 0) <= 0 && (document.scrollingElement ? document.scrollingElement.scrollTop <= 0 : true);
    if (PTR.on) { PTR.y = e.touches[0].clientY; PTR.d = 0; }
  }, { passive: true });
  sc.addEventListener('touchmove', e => {
    if (!PTR.on) return;
    const dy = e.touches[0].clientY - PTR.y;
    if (dy <= 6 || (window.scrollY || 0) > 0) {
      /* المستخدم بيسكرول — بنلغي السحب فورًا وبنشيل أي تحويل */
      PTR.on = false; PTR.d = 0;
      sc.style.transition = 'none'; sc.style.transform = '';
      return;
    }
    PTR.d = dy;
    sc.style.transition = 'none';
    sc.style.transform = 'translateY(' + Math.min(dy * 0.4, 64) + 'px)';
  }, { passive: true });
  sc.addEventListener('touchend', () => {
    if (!PTR.on) return;
    PTR.on = false;
    sc.style.transition = 'transform .22s ease';
    sc.style.transform = '';
    const pull = PTR.d; PTR.d = 0;
    if (pull > 70) setTimeout(() => { clearAppCache(); go(S.screen); }, 60);
  });
}

function bindGo() {
  document.querySelectorAll('[data-go]').forEach(el => {
    el.onclick = () => {
      if (el.dataset.go === 'profile' && S.screen !== 'profile') S.ui.pFrom = S.screen;
      /* تاب في الشريط: بنسجّل التاب الحالي عشان الشريط يمشي من مكانه للتاب الجديد */
      if (el.dataset.i !== undefined && el.closest('[data-nav]')) S.ui.navFrom = (S.ui.navActive === undefined) ? null : S.ui.navActive;
      go(el.dataset.go);
    };
  });
}

/* رجوع للتطبيق: الشاشة تفضل زي ما هي بالظبط — مفيش إعادة بناء ولا سكرول بيضيع.
   التحديث بيحصل بالسحب لتحت أو أول ما كاش الـ30 ثانية يخلص. */
const ROUTE_KEY = 'idc:route';
function readRoute() { try { return JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null') || {}; } catch (e) { return {}; } }
function saveRoute(name, live) {
  try {
    /* live: نقرا مكان السكرول لحظة الحفظ نفسها — مش كل الأجهزة بتبعت حدث scroll
       قبل ما التطبيق يروح للخلفية. من غير live منلمسش الرقم المحفوظ. */
    if (live && (name || S.screen) === S.screen) S.scroll[S.screen] = window.scrollY || 0;
    localStorage.setItem(ROUTE_KEY, JSON.stringify({ s: name || S.screen, scroll: S.scroll, at: Date.now() }));
  } catch (e) {}
}
function restoreScroll(name) {
  const y = (S.scroll && S.scroll[name]) || 0;
  if (!y) return;
  let n = 16, stopped = false;
  const stop = () => { stopped = true; };
  /* أول ما المستخدم يلمس الشاشة بنسيب مكانه — مش بنخطفه منه */
  document.addEventListener('pointerdown', stop, true);
  const done = () => { try { document.removeEventListener('pointerdown', stop, true); } catch (e) {} };
  const tick = () => {
    if (stopped || S.screen !== name) return done();
    if (Math.abs((window.scrollY || 0) - y) > 2) window.scrollTo(0, y);
    if (n-- > 0) setTimeout(tick, 130); else done();
  };
  setTimeout(tick, 60);
}
let _svT = null;
window.addEventListener('scroll', function () {
  if (!S.screen) return;
  S.scroll[S.screen] = window.scrollY || 0;
  clearTimeout(_svT);
  _svT = setTimeout(function () { saveRoute(S.screen, true); }, 220);
}, { passive: true });
window.addEventListener('pagehide', function () { saveRoute(S.screen, true); });
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden') {
    saveRoute(S.screen, true);
    try { localStorage.setItem('idc:hiddenAt', String(Date.now())); } catch (e) {}
  } else {
    let t = 0;
    try { t = Number(localStorage.getItem('idc:hiddenAt') || 0); localStorage.removeItem('idc:hiddenAt'); } catch (e) {}
    if (t && Date.now() - t > RESUME_SPLASH_MS && S.screen && S.screen !== 'splash') resumeSplash();
  }
});
let navFromHistory = false;
/* الرجوع بيتحكم فيه الـstack بتاعنا. مفيش pushState خالص، فالـWebView مالوش history
   خاصة بيه، وسكريبت الرجوع بتاع الأندرويد بينده history.back() اللي بنستبدله تحت. */
function go(name) {
  const prev = S.screen;
  if (!navFromHistory && prev && prev !== name && prev !== 'splash' && prev !== 'login') {
    S.stack.push(prev);
    if (S.stack.length > 40) S.stack.shift();
  }
  if (prev && prev !== name) {
    S.scroll[prev] = window.scrollY || 0;
    if (prev !== 'splash' && prev !== 'login') saveRoute(prev);
  }
  S.screen = name;
  if (name !== 'splash' && name !== 'login') saveRoute(name);
  try { document.body.classList.toggle('h8', name === 'home'); } catch (e) {}
  try { document.body.classList.toggle('lgmode', name === 'login'); } catch (e) {}
  try { if ((location.hash || '').replace('#', '') !== name) history.replaceState({ s: name }, '', '#' + name); } catch (e) {}
  let out = null;
  try { out = renderScreen(name); } catch (e) { out = null; }
  if (out && out.then) out.then(() => restoreScroll(name), () => restoreScroll(name));
  else restoreScroll(name);
  return out;
}
function appBack() {
  if (S.screen === 'login' || S.screen === 'splash') return false;
  const prev = S.stack.pop();
  const target = prev || (S.screen !== 'home' ? 'home' : null);
  if (!target) return false;
  navFromHistory = true;
  try { go(target); } finally { navFromHistory = false; }
  return true;
}
try {
  history.back = function () {
    if (appBack()) return;
    try { History.prototype.back.call(history); } catch (e) {}
  };
} catch (e) {}
/* ================= البدائل (v0.47e) =================
   شاشة البدائل جوه «المزيد»: rpc_search_items للبحث و rpc_item_detail للتفاصيل —
   نفس الدالتين بتوع تطبيق الموظف، مفيش نسخة تانية ولا قراية مباشرة من items.
   الحقول بالعقد الحقيقي:
   search → {ok,count,items:[{id,code,name,active_ingredient,in_stock,qty,price,alternatives_count,match}]}
   detail → {ok,item:{...},ingredient_missing,match,alternatives:[...],drug:{matched,indications,name_ar,...}}
   بلوك «بيشتغل على إيه» بيظهر بس لو drug.matched === true و drug.indications مش فاضي. */
I.alt = '<path d="M7.4 4.6 4 8l3.4 3.4"/><path d="M4 8h11.2a3.6 3.6 0 0 1 3.6 3.6"/><path d="M16.6 19.4 20 16l-3.4-3.4"/><path d="M20 16H8.8a3.6 3.6 0 0 1-3.6-3.6"/>';

const ALT_MATCH_AR = { name: 'مطابقة بالاسم', code: 'مطابقة بالكود', ingredient: 'نفس المادة الفعالة' };
const altMatchChip = (m) => m
  ? `<span class="chip" style="font-size:10px;padding:0 9px;height:22px;opacity:.85">${esc(ALT_MATCH_AR[m] || m)}</span>` : '';
const altNorm = (it) => (it && it.id) ? {
  id: it.id, code: it.code || '', name: it.name || '—',
  ing: it.active_ingredient ? String(it.active_ingredient).trim() : '',
  avail: it.in_stock === true, qty: num(it.qty), price: num(it.price), match: it.match || ''
} : null;
const altAvailChip = (a) => a.avail
  ? `<span class="chip on" style="font-size:10px;padding:0 9px;height:22px">متوفر${(a.qty !== null && a.qty > 0) ? ' · ' + fmt(a.qty) : ''}</span>`
  : `<span class="chip" style="font-size:10px;padding:0 9px;height:22px;opacity:.7">مش متوفر</span>`;
const ALT_FORM_AR = { tablet: 'أقراص', tablets: 'أقراص', capsule: 'كبسولات', capsules: 'كبسولات', injection: 'حقن', injections: 'حقن',
  syrup: 'شراب', suspension: 'معلق', drops: 'قطرة', suppository: 'لبوس', suppositories: 'لبوس', cream: 'كريم', ointment: 'مرهم',
  gel: 'جل', sachet: 'أكياس', spray: 'سبراي', solution: 'محلول', inhaler: 'بخاخة' };
const altFormAr = (f) => {
  const t = String(f || '').trim();
  if (!t) return '';
  return ALT_FORM_AR[t.toLowerCase()] || t;
};
const altQtyLbl = (v) => {
  const n = num(v);
  if (n === null) return '';
  return Number.isInteger(n) ? fmt(n) : n.toLocaleString('en-US', { maximumFractionDigits: 2 });
};
/* بدائل المرجع: in_stock true = عندنا · false = مش متوفر · null = مش عندنا (قايمة طلب) */
const altDrugChip = (d) => {
  if (d.in_stock === true) return `<span class="chip on" style="font-size:10px;padding:0 9px;height:22px">متوفر${altQtyLbl(d.stock_qty) ? ' · ' + altQtyLbl(d.stock_qty) : ''}</span>`;
  if (d.in_stock === false) return `<span class="chip" style="font-size:10px;padding:0 9px;height:22px;opacity:.7">مش متوفر</span>`;
  return `<span class="chip" style="font-size:10px;padding:0 9px;height:22px;background:#F3EDE0">مش عندنا</span>`;
};
const altDrugRowHtml = (d) => `<div class="row" style="align-items:flex-start">
    <div class="ic" style="background:${d.in_stock === true ? '#E7F0EB' : (d.in_stock === false ? '#FBEAEA' : '#F3EDE0')}">${sv('box')}</div>
    <div class="rt"><b>${esc(d.name_ar || d.name_en || '—')}</b>${altFormAr(d.form) ? `<span>${esc(altFormAr(d.form))}</span>` : ''}
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">${altDrugChip(d)}</div>
    </div>
    ${d.stock_item_id ? `<div style="display:flex;color:#9AA8A1">${chevL}</div>` : ''}
  </div>`;
const altErrAr = (code) => {
  if (code === 'item_not_found') return 'الصنف مش موجود';
  if (code === 'not_authenticated' || code === 'http_401') return 'الجلسة خلصت — اعمل دخول تاني';
  if (code === 'network') return 'مفيش نت — حاول تاني';
  return code ? 'تعذر تحميل البدائل (' + esc(code) + ')' : 'تعذر تحميل البدائل';
};

let altAbort = null, altTimer = null, altTok = 0;
async function altRpc(name, params) {
  if (!S.session || !S.session.access_token) { const e = new Error('not_authenticated'); e.code = 'not_authenticated'; throw e; }
  if (S.session.exp && Date.now() > S.session.exp - 60000) { try { await refresh(); } catch (e) {} }
  if (altAbort) { try { altAbort.abort(); } catch (e) {} }
  const ac = new AbortController();
  altAbort = ac;
  let r;
  try {
    r = await fetch(CFG.url + '/rest/v1/rpc/' + name, {
      method: 'POST', signal: ac.signal,
      headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {})
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw e;
    const er = new Error('network'); er.code = 'network'; throw er;
  }
  let j = null;
  try { j = await r.json(); } catch (e) {}
  const o = Array.isArray(j) ? (j[0] || null) : j;
  const code = (o && (o.error || o.code)) || '';
  if (!r.ok || (o && o.ok === false)) { const er = new Error(code || ('http_' + r.status)); er.code = code || ('http_' + r.status); throw er; }
  return o || {};
}
const altRowHtml = (a) => `<div class="row" style="align-items:flex-start">
    <div class="ic" style="background:${a.avail ? '#E7F0EB' : '#FBEAEA'}">${sv('box')}</div>
    <div class="rt"><b>${esc(a.name)}</b><span>${esc(a.ing || 'المادة الفعالة مش مسجلة')}</span>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">${altAvailChip(a)}${altMatchChip(a.match)}</div>
    </div>
    <div style="display:flex;color:#9AA8A1">${chevL}</div>
  </div>`;
async function altRun(q, off0) {
  const out = document.getElementById('altOut');
  if (!out) return;
  const tok = ++altTok;
  const term = String(q || '').trim();
  const off = Math.max(0, Math.floor(num(off0) || 0));
  if (term.length < 2) {
    S.ui.altOff = 0;
    out.innerHTML = card(`<div class="lbl2">دوّر بالاسم أو بكود الصنف</div><div class="note" style="margin-top:6px">اكتب حرفين على الأقل. النتايج من نفس داتابيز الصيدلية، وكل نتيجة بتوريك المتوفر والمادة الفعالة.</div>`);
    return;
  }
  out.innerHTML = `<div class="loading" style="margin-top:12px">بيدوّر…</div>`;
  let j = null, err = '';
  try { j = await altRpc('rpc_search_items_v2', { p_query: term, p_limit: 40, p_offset: off }); }
  catch (e) { if (e && e.name === 'AbortError') return; err = e.code || e.message; }
  if (tok !== altTok) return;
  const box = document.getElementById('altOut');
  if (!box) return;
  if (err) { box.innerHTML = `<div class="err">${altErrAr(err)}</div>`; return; }
  const raw = (j && Array.isArray(j.items)) ? j.items : [];
  const list = raw.map(altNorm).filter(Boolean).filter(isItemRow);
  const cnt = (list.length !== raw.length) ? list.length : num(j && j.count);
  S.ui.altOff = off;
  box.innerHTML = (cnt !== null ? `<div class="lbl2" style="margin-top:12px">${fmt(cnt)} نتيجة${cnt > 40 ? ` · من ${fmt(off + 1)} لـ ${fmt(Math.min(off + 40, cnt))}` : ''}</div>` : '');
  box.innerHTML += list.length
    ? card(`<div class="rows">` + list.map(a => altRowHtml(a).replace('<div class="row"', `<div class="row" data-alt="${esc(String(a.id))}"`)).join('') + `</div>`)
    : card(`<div class="lbl2">مفيش نتايج للبحث ده</div><div class="note" style="margin-top:6px">جرّب اسم تاني أو كود الصنف.</div>`);
  if (cnt !== null && cnt > 40) {
    const pages = Math.ceil(cnt / 40), page = Math.floor(off / 40) + 1;
    box.innerHTML += `<div style="display:flex;align-items:center;gap:8px;margin-top:12px">
      <div class="btn ghost" id="altPrev" style="flex:1;justify-content:center;${off <= 0 ? 'opacity:.45;pointer-events:none' : ''}">السابق</div>
      <div class="lbl2" style="text-align:center;min-width:90px">صفحة ${fmt(page)} من ${fmt(pages)}</div>
      <div class="btn ghost" id="altNext" style="flex:1;justify-content:center;${off + 40 >= cnt ? 'opacity:.45;pointer-events:none' : ''}">التالي</div>
    </div>`;
  }
  box.querySelectorAll('[data-alt]').forEach(el => {
    el.onclick = () => { const id = el.getAttribute('data-alt'); if (id) openAltSheet(id); };
  });
  const pv = document.getElementById('altPrev'), nx = document.getElementById('altNext');
  if (pv) pv.onclick = () => { if (off > 0) altRun(term, Math.max(0, off - 40)); };
  if (nx) nx.onclick = () => { if (cnt === null || off + 40 < cnt) altRun(term, off + 40); };
}
function altsScreen() {
  const q = (S.ui && S.ui.altQ) || '';
  root().innerHTML = `<div class="sc">${shd('البدائل', 'المادة الفعالة والبدائل المتاحة')}
    <div class="sr" style="display:flex;align-items:center;gap:8px;margin-top:10px"><input id="altQ" value="${esc(q)}" placeholder="دوّر باسم الصنف أو كوده…" autocomplete="off" style="border:0;outline:0;background:transparent;font-family:inherit;font-size:12px;font-weight:700;color:#0F3D33;width:100%;text-align:right"></div>
    <div id="altOut"></div>
  </div>${nav(4)}`;
  bindUI();
  const inp = document.getElementById('altQ');
  if (inp) {
    inp.oninput = () => {
      const v = inp.value.trim();
      S.ui.altQ = v;
      S.ui.altOff = 0;
      clearTimeout(altTimer);
      altTimer = setTimeout(() => altRun(v), 250);
    };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { clearTimeout(altTimer); altRun(inp.value.trim()); } };
    if (q && S.focus === 'altQ') { inp.focus(); S.focus = null; }
  }
  altRun(q, (S.ui && S.ui.altOff) || 0);
}
/* ---- dose panel (ELNASR drug layer) ---- */
function dzStrength(nm){
  const t = String(nm||'').toUpperCase();
  let m = t.match(/(\d+(?:\.\d+)?)\s*(MG|GM|G)\s*\/\s*(\d+(?:\.\d+)?)\s*ML/);
  if (m) { const mg = m[2]==='MG' ? +m[1] : +m[1]*1000; return {mg: mg, per: +m[3], unit:'ml'}; }
  m = t.match(/(\d+(?:\.\d+)?)\s*(MG|GM|G)\b/);
  if (m) { const mg = m[2]==='MG' ? +m[1] : +m[1]*1000; return {mg: mg, per: 1, unit:'unit'}; }
  m = t.match(/(\d+(?:\.\d+)?)\s*IU\b/);
  if (m) return {mg:+m[1], per:1, unit:'iu'};
  return null;
}
function dzForm(nm){
  const t = String(nm||'').toUpperCase();
  if (/E\s*[.\/]\s*E\b|EYE|OPHTH|OCC|E\.D/.test(t)) return 'ophthalmic';
  if (/\d+\s*SUPPS?\b|\bSUPPS?\b|SUPPOSIT|OVULE|PESSAR|ENEMA|RECTAL|VAGINAL/.test(t)) return 'rectal';
  if (/\d+\s*VL\b|\bVL\b|\d+\s*AMPS?\b|\bAMPS?\b|\d+\s*VIAL|\bVIAL|\bINJ\b|I\.V|I\.M/.test(t)) return 'injectable';
  if (/INHAL|NEBUL|SPRAY|AEROSOL/.test(t)) return 'inhaled';
  if (/CREAM|OINT|GEL|LOTION|SHAMPOO|SOAP|TOPICAL|EMUL|PASTE/.test(t)) return 'topical';
  return 'oral';
}
function dzUnit(nm){
  const t = String(nm||'').toUpperCase();
  if (/\bTAB\b|TABLET|\d+\s*TAB\b/.test(t)) return 'قرص';
  if (/\bCAP\b|CAPSULE|\d+\s*CAP\b/.test(t)) return 'كبسولة';
  if (/SUPP\b|SUPPOSIT|OVULE|PESSAR|RECTAL/.test(t)) return 'لبوسة';
  if (/\bVL\b|VIAL|\d+\s*AMP|\bAMP\b|INJ\b|I\.V|I\.M|I\.M\.|SANDOZ\s*I/.test(t)) return 'فيال';
  return null;
}
function dzFamily(route){
  const r = String(route||'').toLowerCase();
  if (!r) return 'mixed';
  if (/oral|po\b/.test(r)) return 'oral';
  if (/eye|ophth/.test(r)) return 'ophthalmic';
  if (/rect|vag/.test(r)) return 'rectal';
  if (/inj|iv\b|im\b|intra|parenter/.test(r)) return 'injectable';
  if (/inhal|neb/.test(r)) return 'inhaled';
  if (/top|derm|skin|cutaneous/.test(r)) return 'topical';
  return 'mixed';
}
function dzNorm(rule){
  if (!rule) return null;
  if (!rule.basis && rule.kind === 'mg_per_kg') {
    const bands = (rule.age_bands||[]).map(function(b){ return {min_age:(b.min_months!=null?b.min_months:b.min_age), max_age:(b.max_months!=null?b.max_months:b.max_age), mg:(b.mg_max!=null?b.mg_max:b.mg_min), per_day:(b.per_day||rule.per_day||rule.max_doses_per_day||4)}; });
    return {basis: 'per_dose', bands: bands, min: rule.mg_per_kg_min, max: rule.mg_per_kg_max,
      per_day: rule.max_doses_per_day || rule.per_day, max_dose: rule.max_mg_per_dose, min_age: rule.min_age_months,
      max_age: rule.max_age_months, note: rule.note, route: rule.route, unit: rule.unit, forms_allowed: rule.forms_allowed,
      source: rule.source, dose_form: rule.dose_form};
  }
  if (!rule.basis && rule.kind === 'age_band') {
    const bands = (rule.age_bands||[]).map(function(b){ return {min_age:(b.min_months!=null?b.min_months:b.min_age), max_age:(b.max_months!=null?b.max_months:b.max_age), mg:(b.mg_max!=null?b.mg_max:b.mg_min), per_day:(b.per_day||1)}; });
    return {basis:'bands', bands:bands, min_age: rule.min_age_months, max_age: rule.max_age_months, note: rule.note,
      route: rule.route, unit: rule.unit, forms_allowed: rule.forms_allowed, source: rule.source, frequency_text: rule.frequency_text};
  }
  if (rule.age_bands && rule.basis !== 'bands') {
    const bands = (rule.age_bands||[]).map(function(b){ return {min_age:(b.min_months!=null?b.min_months:b.min_age), max_age:(b.max_months!=null?b.max_months:b.max_age), mg:(b.mg_max!=null?b.mg_max:b.mg_min), per_day:(b.per_day||rule.per_day||4)}; });
    if (bands.length) { const o = Object.assign({}, rule); o.basis = 'bands'; o.bands = bands; return o; }
  }
  return rule;
}
function dzCompute(rule0, w, a, strength, nm, routeHint){
  const rule = dzNorm(rule0);
  if (!rule) return {err:'مفيش قاعدة جرعة مسجلة للمادة دي'};
  const form = dzForm(nm);
  const effRoute = rule.route || routeHint || '';
  const fam = dzFamily(effRoute);
  if (rule.forms_allowed && rule.forms_allowed.length && rule.forms_allowed.indexOf(form) < 0)
    return {err:'الصنف ده شكله ' + form + ' والقاعدة للطريق ' + (effRoute||'oral') + ' — مش هينفع يتحسب هنا'};
  if (!rule.forms_allowed) {
    if (fam !== 'mixed' && fam !== form)
      return {err:'الصنف ده شكله ' + form + ' والقاعدة للطريق ' + (effRoute||'oral') + ' — مش هينفع يتحسب هنا'};
    if (fam === 'mixed' && form !== 'oral' && form !== 'injectable')
      return {err:'الطريق في القاعدة مش محدد والصنف شكله ' + form + ' — راجع النشرة قبل الحساب'};
  }
  if (rule.min_age != null && a == null) return {err:'القاعدة محتاجة السن — اكتب السن بالشهور'};
  if (rule.min_age != null && a != null && a < rule.min_age) return {err:'الجرعة دي من ' + rule.min_age + ' شهر فأكثر'};
  if (rule.max_age != null && a != null && a > rule.max_age) return {err:'الجرعة دي لحد ' + rule.max_age + ' شهر والسن أكبر'};
  let mg = null, perDay = false, times = null, unitText = 'مجم';
  const useBand = (rule.basis === 'bands' && rule.bands && rule.bands.length && (!w || !rule.max))
    || (rule.bands && rule.bands.length && !w && a != null && rule.max == null);
  const bandPath = (rule.basis === 'bands' && rule.bands && rule.bands.length) || (rule.bands && rule.bands.length && !w);
  if (bandPath) {
    if (a == null) return {err:'القاعدة دي بالفئة العمرية أو محتاجة الوزن — اكتب السن أو الوزن'};
    let b = rule.bands.find(function(x){ return a >= (+x.min_age) && (x.max_age == null || a < (+x.max_age)); });
    if (!b) {
      const sorted = rule.bands.slice().sort(function(p,q){ return (+p.min_age) - (+q.min_age); });
      const top = sorted[sorted.length-1];
      if (top && a >= (+top.min_age)) b = top; else return {err:'السن ده أصغر من أقل فئة مسجلة — راجع الطبيب'};
    }
    mg = +b.mg; times = +b.per_day || 1;
    unitText = rule.unit === 'ml' ? 'مل' : rule.unit === 'iu' ? 'وحدة دولية' : rule.unit === 'units' ? 'وحدة' : 'مجم';
  } else if (rule.basis === 'dose_form' && rule.dose_form) {
    return {txt:'<b>' + (+rule.dose_form.count||1) + ' ' + (rule.dose_form.form||'قرص') + '</b> — ' + (+rule.dose_form.per_day||1) + ' مرة يوميًا', note: rule.note};
  } else if (rule.basis === 'fixed') {
    mg = +rule.fixed || null;
    times = +rule.per_day || 1;
  } else if (rule.basis === 'per_day') {
    if (!w) return {err:'القاعدة محتاجة الوزن — اكتب الوزن'};
    mg = w * (+rule.max || +rule.min); perDay = true;
    if (rule.max_dose && mg > rule.max_dose) mg = +rule.max_dose;
    times = +rule.per_day || 1;
  } else if (rule.basis === 'per_dose' || rule.max != null || rule.min != null) {
    if (!w) return {err:'القاعدة محتاجة الوزن — اكتب الوزن'};
    mg = w * (+rule.max || +rule.min);
    if (rule.max_dose && mg > rule.max_dose) mg = +rule.max_dose;
    times = +rule.per_day || 1;
  }
  if (!mg) return {err:'القاعدة ناقصة بيانات — راجع النشرة'};
  let perDose = (perDay && rule.per_day) ? mg / (+rule.per_day) : mg;
  let amount = null, unitLabel = '';
  const u = dzUnit(nm);
  const liquid = /SYP|SYR|SUSP|DROPS|SOLN|ELIX|SACHET/.test(String(nm||'').toUpperCase());
  if (strength && unitText === 'مجم') {
    if (strength.unit === 'ml' && (liquid || u === null)) { amount = perDose / strength.mg * strength.per; unitLabel = 'مل'; }
    else if (u && strength.unit !== 'ml') { amount = perDose / strength.mg; unitLabel = u; }
  }
  let wholeNote = '';
  if (amount != null && unitLabel === 'لبوسة') {
    const rw = Math.round(amount);
    if (rw < 1) return {err:'الجرعة أقل من لبوسة كاملة — اللبوسة متتقسمش، راجع الطبيب'};
    if (Math.abs(amount - rw) > 0.001) wholeNote = 'اللبوسة متتقسمش — الجرعة اتقربت لأقرب لبوسة كاملة';
    amount = rw; if (strength && strength.unit !== 'ml') perDose = rw * strength.mg;
  }
  if (amount != null) {
    if (unitLabel === 'مل' && amount > 30) return {err:'الناتج ' + Math.round(amount) + ' مل وده مستحيل — راجع التركيز على العلبة'};
    if (unitLabel !== 'مل' && amount > 4) return {err:'الناتج ' + Math.round(amount) + ' ' + unitLabel + ' وده مستحيل — التركيز مكتوب في الاسم غلط (ممكن 1 مجم يعني 1 جم)'};
  }
  let t = '<b>' + (Math.round(perDose*100)/100) + ' ' + unitText + '</b>';
  if (amount != null) t += ' ≈ <b>' + (Math.round(amount*100)/100) + ' ' + unitLabel + '</b>';
  t += ' — ' + (times||1) + ' مرة يوميًا';
  if (perDay) t += ' (إجمالي اليوم ' + (Math.round(mg*100)/100) + ' مجم)';
  return {txt:t, note: (wholeNote ? wholeNote + ' · ' : '') + (rule.note || ''), source: rule.source};
}
async function openAltSheet(id) {
  if (document.getElementById('altWrap')) return;
  const w = document.createElement('div');
  w.id = 'altWrap';
  const shell = (body, sub) => `<div class="scrim" data-alt-x="1"></div>
    <div class="sheet" style="max-height:92vh;overflow-y:auto"><div class="grab"></div>
      <div class="st"><div><b>تفاصيل الصنف</b><s>${esc(sub || '')}</s></div><div class="x" data-alt-x="1">${xI}</div></div>
      ${body}</div>`;
  w.innerHTML = shell(`<div class="loading" style="margin-top:16px">بيحمّل…</div>`, '');
  document.body.appendChild(w);
  const bindX = () => document.querySelectorAll('[data-alt-x]').forEach(el => { el.onclick = () => { const x = document.getElementById('altWrap'); if (x) x.remove(); }; });
  bindX();
  let j = null, err = '';
  try { j = await altRpc('rpc_item_detail', { p_item_id: id }); }
  catch (e) { if (e && e.name === 'AbortError') return; err = e.code || e.message; }
  const box = document.getElementById('altWrap');
  if (!box) return;
  const it = j ? altNorm(j.item) : null;
  if (err || !it) {
    box.innerHTML = shell(`<div class="err" style="margin-top:14px">${altErrAr(err || 'item_not_found')}</div><div class="btn cream" data-alt-x="1">إغلاق</div>`, '');
    bindX(); return;
  }
  /* البدائل من المرجع الأول (drug_alternatives) — بترتيب السيرفر: متوفر → مش متوفر → مش عندنا.
     وalternatives[] القديمة fallback بس لو المرجع مارجّعش حاجة. */
  const drugAlts = ((j && Array.isArray(j.drug_alternatives)) ? j.drug_alternatives : []).filter(x => x && (x.name_ar || x.name_en));
  const itemAlts = drugAlts.length ? [] : ((j && Array.isArray(j.alternatives)) ? j.alternatives : []).map(altNorm).filter(Boolean).filter(a => String(a.id) !== String(it.id));
  const drug = (j && j.drug && j.drug.matched === true) ? j.drug : null;
  /* المرجع مش مؤكد (matched=false) → «بيشتغل على إيه» بنص note بس، من غير مرجع ومن غير بدائل.
     matched=true → indications + المرجع + البدائل. مفيش note → البلوك بيختفي. */
  const noteTxt = (!drug && j && j.note && String(j.note).trim()) ? String(j.note).trim() : '';
  const ind = (drug && drug.indications && String(drug.indications).trim()) ? String(drug.indications).trim() : noteTxt;
  const refName = drug ? (drug.name_ar || drug.name_en || '') : '';
  const clin = (j && j.clinical) ? j.clinical : null;
  const contra = (clin && clin.contraindications_ar && String(clin.contraindications_ar).trim()) ? String(clin.contraindications_ar).trim() : '';
  const inter = (clin && clin.interactions_ar && String(clin.interactions_ar).trim()) ? String(clin.interactions_ar).trim() : '';
  const showAlts = !!drug || !noteTxt;
  const altsHtml = drugAlts.length
    ? `<div class="rows">` + drugAlts.map(d => altDrugRowHtml(d).replace('<div class="row"', `<div class="row"${d.stock_item_id ? ` data-alt-go="${esc(String(d.stock_item_id))}"` : ''}`)).join('') + `</div>`
    : (itemAlts.length
      ? `<div class="rows">` + itemAlts.map(x => altRowHtml(x).replace('<div class="row"', `<div class="row" data-alt-go="${esc(String(x.id))}"`)).join('') + `</div>`
      : `<div class="lbl2">${(j && j.ingredient_missing) ? 'مفيش بدائل — المادة الفعالة مش مسجلة للصنف ده' : 'مفيش بدائل متوفرة للصنف ده'}</div>`);
  let dzRule = (j && j.dosing && j.dosing.pediatric_rule) ? j.dosing.pediatric_rule : null;
  try {
    const dzIng = (j && j.item && j.item.ing_norm) || (j && j.dosing && j.dosing.ingredient_norm) || null;
    if (dzIng) {
      const rr = await altRpc('dose_rules_by_ing', { p_ing: dzIng });
      const list = Array.isArray(rr) ? rr : [];
      if (list.length) {
        const wantForm = dzForm(it.name);
        const pick = list.find(function(x){ return x && x.pediatric_rule && dzFamily(x.route) === wantForm; });
        if (pick) dzRule = pick.pediatric_rule;
      }
    }
  } catch (e) {}
  const dzHtml = dzRule ? `<div class="lbl2" style="margin-top:14px">حساب الجرعة</div>
      <div style="background:#F2F7F4;border-radius:14px;padding:11px 12px">
        <div style="display:flex;gap:8px">
          <div class="fld" style="flex:1"><span>الوزن (كجم)</span><input id="dz_w" inputmode="decimal"></div>
          <div class="fld" style="flex:1"><span>السن (شهور)</span><input id="dz_a" inputmode="numeric"></div>
        </div>
        <div class="btn" id="dz_go" style="margin-top:9px">احسب</div>
        <div id="dz_out" style="margin-top:8px;font-size:12px;font-weight:700;line-height:1.7;color:#0F3D33"></div>
      </div>` : '';
  box.innerHTML = shell(`
      <div style="margin-top:14px;display:flex;align-items:flex-start;gap:10px">
        <div class="ic" style="background:${it.avail ? '#E7F0EB' : '#FBEAEA'};width:40px;height:40px">${sv('box')}</div>
        <div style="flex:1"><div style="font-size:14px;font-weight:800;color:var(--ink)">${esc(it.name)}</div>
          <div class="lbl2" style="margin-top:3px">${it.avail ? 'متوفر في الفرع' : 'مش متوفر في الفرع'}</div></div>
      </div>
      ${ind ? `<div style="margin-top:12px;background:#F6EFD9;border-radius:14px;padding:11px 12px">
        <div class="lbl2" style="color:#7A6420">بيشتغل على إيه</div>
        <div style="margin-top:5px;font-size:12px;font-weight:700;line-height:1.65;color:#0F3D33">${esc(ind)}</div>
        ${refName ? `<div style="margin-top:7px;font-size:10px;font-weight:700;color:#8A7A4A">المرجع: ${esc(refName)}</div>` : ''}
      </div>` : ''}
      ${contra ? `<div style="margin-top:10px;background:#FBEAEA;border-radius:14px;padding:11px 12px">
        <div class="lbl2" style="color:#8A2B2B">مين مينفعش يخده</div>
        <div style="margin-top:5px;font-size:12px;font-weight:700;line-height:1.65;color:#5A1E1E">${esc(contra)}</div>
      </div>` : ''}
      ${inter ? `<div style="margin-top:10px;background:#EEF3FB;border-radius:14px;padding:11px 12px">
        <div class="lbl2" style="color:#2A4A7A">التدخلات</div>
        <div style="margin-top:5px;font-size:12px;font-weight:700;line-height:1.65;color:#16305A">${esc(inter)}</div>
      </div>` : ''}
      ${card(`<div class="rows">
        <div class="row"><div class="rt"><b>المادة الفعالة</b></div><div class="rv" style="max-width:62%;text-align:left;line-height:1.6">${esc(it.ing || 'مش مسجلة')}</div></div>
        <div class="row"><div class="rt"><b>التوفر</b></div><div class="rv">${it.avail ? 'متوفر' + ((it.qty !== null && it.qty > 0) ? ' · ' + fmt(it.qty) : '') : 'مش متوفر'}</div></div>
        <div class="row"><div class="rt"><b>السعر</b></div><div class="rv">${it.price === null ? '—' : money2(it.price) + ' ج.م'}</div></div>
      </div>`)}
      ${showAlts ? `<div class="lbl2" style="margin-top:14px">البدائل</div>
      ${altsHtml}` : ''}
      ${dzHtml}
      <div class="btn cream" data-alt-x="1">إغلاق</div>`, it.code ? 'كود ' + it.code : '');
  bindX();
  const dzGo = box.querySelector('#dz_go');
  if (dzGo) dzGo.onclick = () => {
    const w = +((box.querySelector('#dz_w')||{}).value) || null;
    const av = (box.querySelector('#dz_a')||{}).value;
    const a = (av === '' || av == null) ? null : +av;
    const out = box.querySelector('#dz_out');
    const r = dzCompute(dzRule, w, a, dzStrength(it.name), it.name, (j && j.dosing && j.dosing.dose_route) || null);
    if (r.err) { out.innerHTML = '<span style="color:#A62B2B">' + esc(r.err) + '</span>'; return; }
    const srcTxt = r.source || (j && j.dosing && j.dosing.source) || '';
    out.innerHTML = r.txt + (r.note ? '<div style="margin-top:5px;font-size:11px;color:#4A5B54">' + esc(r.note) + '</div>' : '')
      + '<div style="margin-top:6px;font-size:10.5px;line-height:1.6;color:#6C7A74">'
      + (srcTxt ? 'المصدر: ' + esc(srcTxt) + ' — ' : '')
      + 'الحساب من مراجع منشورة (openFDA / BNF / SmPC / EMA)، ونشرة الصنف هي المرجع لو اختلفت.</div>';
  };
  box.querySelectorAll('[data-alt-go]').forEach(el => {
    el.onclick = () => {
      const nid = el.getAttribute('data-alt-go');
      const x = document.getElementById('altWrap'); if (x) x.remove();
      if (nid) openAltSheet(nid);
    };
  });
}

function renderScreen(name) {
  if (name !== 'splash' && name !== 'login' && name !== 'logout') {
    const sec = sectionOf(name);
    if (S.me && !canView(sec)) return noPermScreen(sec);
  }
  const map = { splash: splash, login: loginScreen, home: homeScreen, more: moreScreen, orders: ordersScreen, reports: reportsScreen,
    shortages: shortagesScreen, sheetch: sheetShortScreen, shcart: shCartScreen, shorder: shOrderScreen, shorders: shOrdersScreen, accounts: accountsScreen, top: topScreen, customers: customersScreen, items: itemsScreen,
    staff: staffScreen, monthly: monthlyScreen, shifts: shiftsScreen, closing: closingScreen, permissions: permissionsScreen, sections: sectionsScreen, team: teamScreen, payroll: payrollScreen, profile: profileScreen,
    permaudit: permAuditScreen, settings: settingsScreen, msales: msalesScreen, today: todayScreen, branchloc: branchlocScreen, emp: empScreen, payslip: payslipScreen, alts: altsScreen };
  if (name === 'logout') { logout(); return; }
  if (map[name]) return map[name]();
  const titles = { notifications: 'الإشعارات' };
  return soonScreen(titles[name] || name);
}

window.addEventListener('popstate', function (e) {
  if (appBack()) return;
  const name = (e.state && e.state.s) || (location.hash || '#home').replace('#', '') || 'home';
  navFromHistory = true; go(name); navFromHistory = false;
});
loadSession();
/* الجلسة بتتأكد الأول — مفيش أي رقم من الكاش بيظهر قبل كده */
async function verifySession() {
  if (!S.session || !S.session.access_token) return 'none';
  try {
    const r = await fetch(CFG.url + '/auth/v1/user', { headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token } });
    if (r.ok) return 'ok';
    if (r.status === 401 || r.status === 403) {
      const ok = await refresh();
      return ok ? 'ok' : 'expired';
    }
    return 'offline';
  } catch (e) { return 'offline'; }
}
function offlineScreen() {
  root().innerHTML = `<div class="splash-wrap">
    <div class="mk"><img src="logo.png" alt=""></div>
    <div class="nm">مفيش اتصال</div>
    <div class="sb">شغّل النت وجرّب تاني</div>
    <div class="btn" id="retryNet" style="margin-top:20px;padding:0 24px">حاول تاني</div>
  </div>`;
  const b = document.getElementById('retryNet');
  if (b) b.onclick = async () => { b.classList.add('busy'); b.textContent = 'بيحاول…'; await boot(); };
}
async function boot() {
  splash();
  const t0 = Date.now();
  const st = await verifySession();
  const wait = 650 - (Date.now() - t0);
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  if (st === 'ok') {
    try { await loadProfile(); } catch (e) {}
    const h = (location.hash || '').replace('#', '');
    const r = readRoute();
    S.scroll = (r && r.scroll) || {};
    const back = (r && r.s && r.s !== 'login' && r.s !== 'splash' && r.s !== 'profile') ? r.s : '';
    go((h && h !== 'login' && h !== 'splash') ? h : (back || 'home'));
    try { paintAvatarSrcs(); } catch (e) {}
  } else if (st === 'offline') {
    offlineScreen();
  } else {
    clearAppCache();
    if (st !== 'none') { S.session = null; S.profile = null; try { localStorage.removeItem('idarat_session'); } catch (e) {} }
    go('login');
  }
}
boot();
