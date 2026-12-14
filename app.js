import { FRM_BLOCKS, PY_BLOCKS, SEED_BOOKS } from './data.js';
import * as store from './store.js';

/* ================= helpers ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const todayISO = () => iso(new Date());
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const WK = ['日', '一', '二', '三', '四', '五', '六'];
const md = (s) => { const d = parse(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
const cnDate = (s) => { const d = parse(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
const GRADES = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10'];
const gradeN = (g) => GRADES.indexOf(g);

const C = {
  frm: '#f2683c', py: '#2fb67c', ko: '#1cb0f6', go: '#8e6be8', read: '#e0453f',
  climb: '#5b6cf0', declutter: '#f2a81d', podcast: '#e5609a', movie: '#14a3a3', wish: '#e0a100',
};
const I = {
  frm: 'chart-candle', py: 'brand-python', ko: 'alphabet-korean', go: 'chess-knight', read: 'book',
  climb: 'mountain', declutter: 'package-export', podcast: 'headphones', movie: 'movie', wish: 'star',
};
const ic = (k) => `<i class="ti ti-${k}"></i>`;
const badge = (k, inner) => `<span class="ib" style="--c:${C[k]}">${inner || ic(I[k])}</span>`;

const DEFAULT_GYMS = [
  'North Station', 'Fenway', 'Cambridge', 'Harvard Square', 'Watertown',
  'Waltham', 'Randolph', 'Stoneham', 'Framingham', 'Worcester',
];

/* ================= state ================= */
let S;
const ui = { date: todayISO(), studyTab: 'frm', recTab: 'declutter', open: {} };

function freshState() {
  return {
    version: 1,
    blocks: {},           // id -> { d: 'YYYY-MM-DD', note }
    days: {},             // date -> { ko, go, read: bool, book }
    climbs: [],           // { id, date, gym, routes: [{ id, grade, media: {id,type}|null }], note }
    declutter: [],        // { id, date, media: {id,type}, text }
    podcasts: [],         // { id, date, name, summary, media }
    books: SEED_BOOKS.map((b) => ({ id: uid(), ...b, status: '想读', done: null })),
    movies: [],           // { id, title, done, note }
    wishes: [],           // { id, title, done }
    settings: { gyms: DEFAULT_GYMS, exam: '2027-05-08' },
  };
}

function commit(rerender = true) {
  store.saveState(S);
  if (rerender) render();
}

function day(date, create) {
  if (!S.days[date] && create) S.days[date] = {};
  return S.days[date] || {};
}

/* ================= activity per day ================= */
function itemsOn(date) {
  const out = [];
  for (const b of FRM_BLOCKS) if (S.blocks[b.id]?.d === date) out.push({ c: 'frm', k: 'FRM', t: b.t });
  for (const b of PY_BLOCKS) if (S.blocks[b.id]?.d === date) out.push({ c: 'py', k: 'Python', t: b.t });
  const dd = S.days[date] || {};
  if (dd.read) out.push({ c: 'read', k: '读书', t: dd.book || '读了 1h' });
  if (dd.ko) out.push({ c: 'ko', k: '韩语', t: '多邻国' });
  if (dd.go) out.push({ c: 'go', k: '象棋', t: '多邻国' });
  for (const s of S.climbs) if (s.date === date) out.push({ c: 'climb', k: '攀岩', t: `${s.gym}${s.routes.length ? ' · ' + s.routes.map((r) => r.grade).join(' ') : ''}` });
  for (const x of S.declutter) if (x.date === date) out.push({ c: 'declutter', k: '断舍离', t: x.text || '丢了一件', media: x.media });
  for (const p of S.podcasts) if (p.date === date) out.push({ c: 'podcast', k: '播客', t: p.name + (p.summary ? ` — ${p.summary}` : '') });
  for (const b of S.books) if (b.done === date) out.push({ c: 'read', k: '读完', t: b.title });
  for (const m of S.movies) if (m.done === date) out.push({ c: 'movie', k: '电影', t: m.title });
  for (const w of S.wishes) if (w.done === date) out.push({ c: 'wish', k: '愿望', t: w.title });
  return out;
}

function allActiveDates() {
  const set = new Set();
  Object.values(S.blocks).forEach((b) => b.d && set.add(b.d));
  Object.entries(S.days).forEach(([d, v]) => (v.read || v.ko || v.go) && set.add(d));
  [...S.climbs, ...S.declutter, ...S.podcasts].forEach((x) => set.add(x.date));
  [...S.books, ...S.movies, ...S.wishes].forEach((x) => x.done && set.add(x.done));
  return [...set].sort();
}

/* ================= media ================= */
async function compressImage(file, max = 1600, q = 0.82) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * scale);
  cv.height = Math.round(bmp.height * scale);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob((b) => r(b || file), 'image/jpeg', q));
}

function videoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => { resolve(v.duration); URL.revokeObjectURL(v.src); };
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });
}

const MAX_VIDEO_SEC = 30;
const MAX_VIDEO_MB = 50;

// returns {id, type} or null
async function ingest(file) {
  if (!file) return null;
  try { return await ingestInner(file); } catch (e) { toast('上传失败，检查一下网络'); return null; }
}

async function ingestInner(file) {
  if (file.type.startsWith('video/')) {
    const dur = await videoDuration(file);
    if (dur > MAX_VIDEO_SEC + 0.5) { toast(`视频超过 ${MAX_VIDEO_SEC} 秒，先剪短一点`); return null; }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) { toast(`视频超过 ${MAX_VIDEO_MB}MB`); return null; }
    toast('上传中…');
    return { id: await store.putMedia(file), type: 'video' };
  }
  const blob = await compressImage(file);
  return { id: await store.putMedia(blob), type: 'image' };
}

function pickFile(accept) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}

function mediaTag(m, cls = '', attrs = '') {
  if (!m) return `<div class="ph ${cls}"></div>`;
  if (m.type === 'video') return `<video class="${cls}" data-media="${m.id}" playsinline muted preload="metadata" ${attrs}></video>`;
  return `<img class="${cls}" data-media="${m.id}" alt="" ${attrs}>`;
}

async function hydrate(root = document) {
  for (const el of $$('[data-media]', root)) {
    if (el.src) continue;
    const url = await store.getMediaURL(el.dataset.media);
    if (!url) continue;
    el.src = el.tagName === 'VIDEO' ? url + '#t=0.1' : url;
  }
}

/* ================= toast & sheet ================= */
let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), 2200);
}

function ask(msg, ok = '删除') {
  return new Promise((resolve) => {
    const box = $('#ask');
    box.innerHTML = `<div class="ask-card"><p>${esc(msg)}</p><div class="btns"><button class="btn ghost" data-a="0">取消</button><button class="btn ${ok === '删除' ? 'danger-solid' : ''}" data-a="1">${ok}</button></div></div>`;
    box.hidden = false;
    box.onclick = (e) => {
      const b = e.target.closest('[data-a]');
      if (!b && e.target !== box) return;
      box.hidden = true;
      resolve(b?.dataset.a === '1');
    };
  });
}

function openSheet(html, bind) {
  const wrap = $('#sheet-wrap');
  // fresh element each time so listeners from a previous draw don't pile up
  const old = $('#sheet');
  const keepScroll = wrap.hidden ? 0 : old.scrollTop;
  const sheet = old.cloneNode(false);
  old.replaceWith(sheet);
  sheet.innerHTML = html;
  sheet.scrollTop = keepScroll;
  wrap.hidden = false;
  document.body.style.overflow = 'hidden';
  bind?.($('#sheet'));
  hydrate($('#sheet'));
}
function closeSheet() {
  $('#sheet-wrap').hidden = true;
  $('#sheet').innerHTML = '';
  document.body.style.overflow = '';
}
$('#sheet-bg').addEventListener('click', closeSheet);
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeSheet());

const sheetHead = (title) => `<div class="sheet-h"><h2>${title}</h2><button class="x-btn" data-close aria-label="关闭"><i class="ti ti-x"></i></button></div>`;
document.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });

/* ================= router ================= */
const routes = { today: viewToday, study: viewStudy, climb: viewClimb, records: viewRecords, year: viewYear };
function route() { return (location.hash.slice(1) || 'today').split('/')[0]; }
function render() {
  const r = routes[route()] ? route() : 'today';
  const y = window.scrollY;
  $('#view').innerHTML = routes[r]();
  $$('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.route === r));
  window.scrollTo(0, y);
  hydrate($('#view'));
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ================= shared bits ================= */
function examLeft() { return daysBetween(todayISO(), S.settings.exam); }
function doneCount(list) { return list.filter((b) => S.blocks[b.id]?.d).length; }

function blockRow(b, c) {
  const st = S.blocks[b.id];
  return `<div class="ck-row ${st?.d ? 'done' : ''}" style="--c:${C[c]}">
    <button class="cb ${st?.d ? 'on' : ''}" data-act="toggle-block" data-id="${b.id}" aria-label="完成">${st?.d ? ic('check') : ''}</button>
    <span class="txt">${esc(b.t)}${b.n ? `<span class="note">${esc(b.n)}</span>` : ''}${st?.note ? `<span class="note">${ic('pencil')} ${esc(st.note)}</span>` : ''}</span>
    ${st?.d ? `<button class="when" data-act="edit-block" data-id="${b.id}">${md(st.d)}</button>` : ''}
  </div>`;
}

const pill = (on, act, label, onLabel, extra = '') =>
  `<button class="pill ${on ? 'on' : ''}" data-act="${act}" ${extra}>${on ? `${ic('check')}${onLabel}` : label}</button>`;

/* ================= TODAY ================= */
function weekStrip() {
  const d = ui.date;
  const start = addDays(d, -parse(d).getDay());
  const t = todayISO();
  return `<div class="week">
    <button class="arr" data-act="date-shift" data-n="-7" aria-label="上一周">${ic('chevron-left')}</button>
    ${Array.from({ length: 7 }, (_, i) => {
      const ds = addDays(start, i);
      const n = itemsOn(ds).length;
      return `<button class="d ${ds === d ? 'on' : ''} ${ds === t ? 'today' : ''}" data-act="pick-date" data-d="${ds}">
        ${WK[i]}<b>${parse(ds).getDate()}</b><span class="dot ${n ? 'yes' : 'no'}"></span></button>`;
    }).join('')}
    <button class="arr" data-act="date-shift" data-n="7" aria-label="下一周">${ic('chevron-right')}</button>
  </div>`;
}

function studyItem(list, c, label) {
  const d = ui.date;
  const doneHere = list.filter((b) => S.blocks[b.id]?.d === d);
  const next = list.find((b) => !S.blocks[b.id]?.d);
  return `<div class="item">
      ${badge(c)}
      <a class="body" href="#study" data-act="go-study" data-tab="${c}">
        <div class="t">${label}</div>
        <div class="s">${doneCount(list)} / ${list.length}${doneHere.length ? ` · <em>今天 ${doneHere.length} 块</em>` : ''}</div>
      </a>
      <button class="pill" data-act="plus-block" data-list="${c}">${ic('plus')}1</button>
    </div>
    <div class="sub-list" style="--c:${C[c]}">
      ${doneHere.map((b) => `<div class="li">${ic('circle-check')}<button data-act="edit-block" data-id="${b.id}">${esc(b.t)}</button></div>`).join('')}
      ${next ? `<div class="li" style="color:var(--ink-3)">${ic('arrow-right')}<span>${esc(next.t)}</span></div>` : ''}
    </div>`;
}

function viewToday() {
  const d = ui.date;
  const isToday = d === todayISO();
  const dd = S.days[d] || {};
  const left = examLeft();
  const dec = S.declutter.filter((x) => x.date === d);
  const climbs = S.climbs.filter((x) => x.date === d);
  const pods = S.podcasts.filter((x) => x.date === d);
  const reading = S.books.filter((b) => b.status === '在读');

  return `
  <div class="eyebrow">${isToday ? 'Today' : `${parse(d).getFullYear()}`} · 周${WK[parse(d).getDay()]}</div>
  <div class="head">
    <h1 class="large">${cnDate(d)}</h1>
    ${isToday ? (left >= 0 ? `<span class="badge-exam">${ic('flag')}FRM ${left} 天</span>` : '')
              : `<button class="pill sm" data-act="date-today">回到今天</button>`}
  </div>
  ${weekStrip()}

  <div class="gh">学习</div>
  <div class="group">
    ${studyItem(FRM_BLOCKS, 'frm', 'FRM')}
    ${studyItem(PY_BLOCKS, 'py', 'Python')}
    <div class="item">
      ${badge('read')}
      <div class="body"><div class="t">读书</div><div class="s">${esc(dd.book || (reading[0] ? reading[0].title : '1 小时'))}</div></div>
      ${pill(dd.read, 'toggle-day', '打卡', '完成', 'data-k="read"')}
    </div>
    ${dd.read ? `<div class="sub-list"><div class="chips" style="--c:${C.read}">
      ${reading.map((b) => `<button class="chip sm ${dd.book === b.title ? 'on' : ''}" data-act="pick-book" data-t="${esc(b.title)}">${esc(b.title)}</button>`).join('')}
      <button class="chip sm" data-act="go-books">${ic('plus')}书单</button></div></div>` : ''}
  </div>

  <div class="gh">多邻国</div>
  <div class="group">
    <div class="item">${badge('ko')}<div class="body"><div class="t">韩语</div></div>${pill(dd.ko, 'toggle-day', '打卡', '完成', 'data-k="ko"')}</div>
    <div class="item">${badge('go')}<div class="body"><div class="t">象棋</div></div>${pill(dd.go, 'toggle-day', '打卡', '完成', 'data-k="go"')}</div>
  </div>

  <div class="gh">生活</div>
  <div class="group">
    <div class="item ${dec.length ? 'tap' : ''}" ${dec.length ? `data-act="open-declutter" data-id="${dec[0].id}"` : ''}>
      ${badge('declutter', dec[0] ? mediaTag(dec[0].media) : '')}
      <div class="body"><div class="t">断舍离</div><div class="s">${dec.length ? esc(dec.map((x) => x.text || '一件').join('、')) : `已丢 ${S.declutter.length} 件`}</div></div>
      <button class="pill" data-act="add-declutter">${ic('camera')}${dec.length ? '再拍' : '拍照'}</button>
    </div>
    <div class="item ${climbs.length ? 'tap' : ''}" ${climbs.length ? `data-act="open-climb" data-id="${climbs[0].id}"` : ''}>
      ${badge('climb')}
      <div class="body"><div class="t">攀岩</div><div class="s">${climbs.length ? climbs.map((s) => `${esc(s.gym)}${s.routes.length ? ' · ' + s.routes.map((r) => r.grade).join(' ') : ''}`).join('；') : `今年 ${S.climbs.length} 次`}</div></div>
      <button class="pill" data-act="add-climb">${ic('plus')}记录</button>
    </div>
    <div class="item ${pods.length ? 'tap' : ''}" ${pods.length ? `data-act="open-podcast" data-id="${pods[0].id}"` : ''}>
      ${badge('podcast', pods[0]?.media ? mediaTag(pods[0].media) : '')}
      <div class="body"><div class="t">播客</div><div class="s">${pods.length ? esc(pods.map((p) => p.name).join('、')) : `已听 ${S.podcasts.length} 集`}</div></div>
      <button class="pill" data-act="add-podcast">${ic('plus')}添加</button>
    </div>
  </div>`;
}

/* ================= STUDY ================= */
function viewStudy() {
  const tab = ui.studyTab;
  const list = tab === 'frm' ? FRM_BLOCKS : PY_BLOCKS;
  const c = tab;
  const done = doneCount(list);
  const left = examLeft();
  const weeks = Math.max(1, Math.ceil(left / 7));
  const frmRemain = FRM_BLOCKS.length - doneCount(FRM_BLOCKS);
  const last7 = list.filter((b) => { const d = S.blocks[b.id]?.d; return d && daysBetween(d, todayISO()) < 7 && daysBetween(d, todayISO()) >= 0; }).length;

  const secs = [];
  for (const b of list) {
    let s = secs.find((x) => x.name === b.sec);
    if (!s) secs.push((s = { name: b.sec, items: [] }));
    s.items.push(b);
  }
  const firstUndone = secs.find((x) => x.items.some((b) => !S.blocks[b.id]?.d));

  return `
  <div class="eyebrow">Study</div>
  <div class="head"><h1 class="large">学习</h1>${left >= 0 ? `<span class="badge-exam">${ic('flag')}考试 ${md(S.settings.exam)} · ${left} 天</span>` : ''}</div>
  <div class="pills">
    <button class="${tab === 'frm' ? 'on' : ''}" data-act="study-tab" data-tab="frm">${ic(I.frm)}FRM</button>
    <button class="${tab === 'py' ? 'on' : ''}" data-act="study-tab" data-tab="py">${ic(I.py)}Python</button>
  </div>
  <div class="group pad">
    <div class="stats" style="--c:${C[c]}">
      <div class="stat"><b>${done}<small>/${list.length}</small></b><span>已完成</span></div>
      <div class="stat"><b>${last7}</b><span>近 7 天</span></div>
      ${tab === 'frm'
        ? `<div class="stat"><b>${left >= 0 ? Math.ceil(frmRemain / weeks) : '—'}</b><span>每周还需</span></div>`
        : `<div class="stat"><b>${Math.round((done / list.length) * 100)}%</b><span>进度</span></div>`}
    </div>
    <div class="bar" style="--c:${C[c]};margin-top:14px"><i style="width:${(done / list.length) * 100}%"></i></div>
    ${weekChart(list, c)}
  </div>
  ${secs.map((s) => {
    const k = `${tab}:${s.name}`;
    const n = s.items.filter((b) => S.blocks[b.id]?.d).length;
    const open = ui.open[k] ?? s === firstUndone;
    return `<div class="group" style="--c:${C[c]}">
      <details class="sec" data-key="${esc(k)}" ${open ? 'open' : ''}>
        <summary><div class="sh"><span class="n">${esc(s.name)}</span><span class="k">${n}/${s.items.length}${ic('chevron-right')}</span></div>
          <div class="bar"><i style="width:${(n / s.items.length) * 100}%"></i></div></summary>
        ${s.items.map((b) => blockRow(b, c)).join('')}
      </details>
    </div>`;
  }).join('')}`;
}

function weekChart(list, c) {
  const t = todayISO();
  const start = addDays(t, -(parse(t).getDay() + 7 * 11));
  const weeks = Array.from({ length: 12 }, (_, i) => ({ s: addDays(start, i * 7), n: 0 }));
  for (const b of list) {
    const d = S.blocks[b.id]?.d;
    if (!d) continue;
    const w = Math.floor(daysBetween(start, d) / 7);
    if (w >= 0 && w < 12) weeks[w].n++;
  }
  const max = Math.max(4, ...weeks.map((w) => w.n));
  const W = 320, H = 100, bw = W / 12;
  return `<div class="chart" style="margin-top:20px">
    <div class="muted" style="margin-bottom:8px">每周完成块数</div>
    <svg viewBox="0 0 ${W} ${H + 18}">
      ${weeks.map((w, i) => {
        const h = (w.n / max) * H;
        return `<rect x="${i * bw + 5}" y="${H - Math.max(h, 3)}" width="${bw - 10}" height="${Math.max(h, 3)}" rx="5" fill="${w.n ? C[c] : '#e5e5ea'}"></rect>
          ${w.n ? `<text class="lbl" x="${i * bw + bw / 2}" y="${H - h - 5}" text-anchor="middle">${w.n}</text>` : ''}
          ${i % 2 === 0 ? `<text x="${i * bw + bw / 2}" y="${H + 14}" text-anchor="middle">${md(w.s)}</text>` : ''}`;
      }).join('')}
    </svg></div>`;
}

/* ================= CLIMB ================= */
function sessionHTML(s) {
  const media = s.routes.filter((r) => r.media);
  return `<div class="item tap" data-act="open-climb" data-id="${s.id}" style="align-items:flex-start">
    ${badge('climb')}
    <div class="body">
      <div class="t">${esc(s.gym)}</div>
      ${s.routes.length ? '' : `<div class="s">${esc(s.note || '')}</div>`}
      <div style="margin-top:4px">${s.routes.map((r) => `<span class="gtag" style="--c:${C.climb}">${r.grade}</span>`).join('')}</div>
      ${media.length ? `<div class="media-strip">${media.map((r) => `<div class="m">${mediaTag(r.media)}<span class="g">${r.grade}</span>${r.media.type === 'video' ? `<span class="play">${ic('player-play')}</span>` : ''}</div>`).join('')}</div>` : ''}
    </div>
    <span class="r">${md(s.date)}</span>
  </div>`;
}

function viewClimb() {
  const sessions = [...S.climbs].sort((a, b) => b.date.localeCompare(a.date));
  const routes = S.climbs.flatMap((s) => s.routes);
  const best = routes.reduce((m, r) => Math.max(m, gradeN(r.grade)), -1);
  const thisMonth = todayISO().slice(0, 7);
  const monthN = S.climbs.filter((s) => s.date.startsWith(thisMonth)).length;
  const gyms = {};
  S.climbs.forEach((s) => (gyms[s.gym] = (gyms[s.gym] || 0) + 1));

  return `
  <div class="eyebrow">Climbing</div>
  <div class="head"><h1 class="large">攀岩</h1></div>
  <div class="group pad">
    <div class="stats" style="--c:${C.climb}">
      <div class="stat"><b>${S.climbs.length}</b><span>次</span></div>
      <div class="stat"><b>${monthN}</b><span>本月</span></div>
      <div class="stat"><b>${best >= 0 ? GRADES[best] : '—'}</b><span>最高</span></div>
    </div>
  </div>
  <button class="big-btn" data-act="add-climb">${ic('plus')}记一次攀岩</button>

  <div class="gh">每月次数</div>
  <div class="group pad">${monthCountChart()}</div>

  <div class="gh">突破的线 · 每月最高等级</div>
  <div class="group pad">${gradeLine()}</div>

  ${Object.keys(gyms).length ? `<div class="gh">去过的馆</div>
  <div class="group pad"><div class="chips">${Object.entries(gyms).sort((a, b) => b[1] - a[1]).map(([g, n]) => `<span class="chip sm">${esc(g)} <b>${n}</b></span>`).join('')}</div></div>` : ''}

  <div class="gh">记录</div>
  <div class="group">${sessions.length ? sessions.map(sessionHTML).join('') : '<div class="empty">还没有记录</div>'}</div>`;
}

function monthCountChart() {
  const months = monthRange();
  const cnt = months.map((m) => S.climbs.filter((s) => s.date.startsWith(m)).length);
  const max = Math.max(4, ...cnt);
  const W = 330, H = 110, bw = W / months.length;
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H + 18}">
    ${cnt.map((n, i) => {
      const h = (n / max) * H;
      return `<rect x="${i * bw + 3}" y="${H - Math.max(h, 3)}" width="${bw - 6}" height="${Math.max(h, 3)}" rx="4" fill="${n ? C.climb : '#e5e5ea'}"></rect>
        ${n ? `<text class="lbl" x="${i * bw + bw / 2}" y="${H - h - 5}" text-anchor="middle">${n}</text>` : ''}
        <text x="${i * bw + bw / 2}" y="${H + 14}" text-anchor="middle">${Number(months[i].slice(5))}</text>`;
    }).join('')}
  </svg></div>`;
}

function gradeLine() {
  const byMonth = {};
  for (const s of S.climbs) {
    const m = s.date.slice(0, 7);
    for (const r of s.routes) byMonth[m] = Math.max(byMonth[m] ?? -1, gradeN(r.grade));
  }
  const months = monthRange();
  const W = 330, H = 150, L = 30, T = 14;
  const maxG = Math.max(4, ...Object.values(byMonth)) + 1;
  const x = (i) => L + (i + 0.5) * ((W - L) / months.length);
  const y = (g) => T + (H - T) - (g / maxG) * (H - T);
  const pts = months.map((m, i) => (byMonth[m] != null ? [x(i), y(byMonth[m]), byMonth[m]] : null)).filter(Boolean);
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H + 22}">
    ${Array.from({ length: maxG + 1 }, (_, g) => `<line x1="${L}" x2="${W}" y1="${y(g)}" y2="${y(g)}" stroke="var(--sep)" stroke-dasharray="${g ? '3 4' : ''}"></line>
      <text x="${L - 6}" y="${y(g) + 4}" text-anchor="end">V${g}</text>`).join('')}
    ${pts.length > 1 ? `<polyline points="${pts.map((p) => p.slice(0, 2).join(',')).join(' ')}" fill="none" stroke="${C.climb}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>` : ''}
    ${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="#fff" stroke="${C.climb}" stroke-width="2.5"></circle>`).join('')}
    ${months.map((m, i) => `<text x="${x(i)}" y="${H + 16}" text-anchor="middle">${Number(m.slice(5))}</text>`).join('')}
    <text x="${W}" y="${H + 30}" text-anchor="end">月</text>
  </svg></div>`;
}

function monthRange() {
  const first = allActiveDates()[0] || todayISO();
  const start = first < '2027-01-01' ? first.slice(0, 7) : '2027-01';
  const out = [];
  let [y, m] = start.split('-').map(Number);
  while (y < 2027 || (y === 2027 && m <= 12)) {
    out.push(`${y}-${pad(m)}`);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/* climb sheet */
function climbSheet(existing) {
  const draft = existing
    ? JSON.parse(JSON.stringify(existing))
    : { id: uid(), date: ui.date, gym: S.settings.gyms[0] || '', routes: [], note: '' };
  const added = []; // media ids created in this sheet (to clean up on cancel)

  const draw = () => {
    openSheet(`${sheetHead(existing ? '攀岩' : '记一次攀岩')}
      <div class="field"><label>日期</label><input class="input" type="date" name="date" value="${draft.date}"></div>
      <div class="field"><label>馆</label><div class="chips" style="--c:${C.climb}">
        ${S.settings.gyms.map((g) => `<button class="chip sm ${draft.gym === g ? 'on' : ''}" data-gym="${esc(g)}">${esc(g)}</button>`).join('')}
      </div></div>
      <div class="field"><label>突破的线（可不填）</label>
        ${draft.routes.map((r, i) => `<div class="route" data-i="${i}">
          <div class="rh"><span>#${i + 1}</span><button class="mini-x" data-del-route="${i}" aria-label="删除">${ic('x')}</button></div>
          <div class="grades">${GRADES.map((g) => `<button class="${r.grade === g ? 'on' : ''}" data-grade="${g}" data-i="${i}">${g}</button>`).join('')}</div>
          <div class="media-pick">
            ${r.media ? `${mediaTag(r.media, 'prev', 'controls')}<button class="chip sm" data-rm-media="${i}">移除</button>`
                      : `<button class="chip sm" data-add-media="${i}"><i class="ti ti-camera"></i>照片 / 视频</button>`}
          </div>
        </div>`).join('')}
        <button class="add-row sheet-card" data-add-route style="border-radius:14px"><i class="ti ti-plus"></i>添加一条线</button>
      </div>
      <div class="field"><label>备注</label><textarea class="input" name="note">${esc(draft.note)}</textarea></div>
      <div class="btns">
        ${existing ? '<button class="btn danger" data-del>删除</button>' : ''}
        <button class="btn" data-save>保存</button>
      </div>`, bind);
  };

  const sync = (el) => {
    draft.date = $('[name=date]', el).value || draft.date;
    draft.note = $('[name=note]', el).value;
  };

  const cancelCleanup = () => added.forEach((id) => store.deleteMedia(id));

  const bind = (el) => {
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-close')) { cancelCleanup(); return; }
      sync(el);
      if (t.dataset.gym != null) { draft.gym = t.dataset.gym; draw(); }
      else if (t.dataset.grade) { draft.routes[+t.dataset.i].grade = t.dataset.grade; draw(); }
      else if (t.hasAttribute('data-add-route')) {
        const last = draft.routes[draft.routes.length - 1];
        draft.routes.push({ id: uid(), grade: last?.grade || null, media: null }); draw();
      }
      else if (t.dataset.delRoute != null) { draft.routes.splice(+t.dataset.delRoute, 1); draw(); }
      else if (t.dataset.addMedia != null) {
        const f = await pickFile('image/*,video/*');
        const m = await ingest(f);
        if (m) { added.push(m.id); draft.routes[+t.dataset.addMedia].media = m; draw(); }
      }
      else if (t.dataset.rmMedia != null) { draft.routes[+t.dataset.rmMedia].media = null; draw(); }
      else if (t.hasAttribute('data-save')) {
        draft.routes = draft.routes.filter((r) => r.grade);
        if (!draft.gym) { toast('选一个馆'); return; }
        // drop media that was replaced/removed
        const keep = new Set(draft.routes.map((r) => r.media?.id).filter(Boolean));
        const before = existing ? existing.routes.map((r) => r.media?.id).filter(Boolean) : [];
        [...before, ...added].filter((id) => !keep.has(id)).forEach((id) => store.deleteMedia(id));
        const i = S.climbs.findIndex((s) => s.id === draft.id);
        if (i >= 0) S.climbs[i] = draft; else S.climbs.push(draft);
        closeSheet(); commit(); toast('记下了');
      }
      else if (t.hasAttribute('data-del')) {
        if (!await ask('删除这次攀岩记录？')) return;
        [...existing.routes.map((r) => r.media?.id), ...added].forEach((id) => id && store.deleteMedia(id));
        S.climbs = S.climbs.filter((s) => s.id !== draft.id);
        closeSheet(); commit();
      }
    });
  };
  draw();
}

/* ================= RECORDS ================= */
const TILES = {
  declutter: { l: '断舍离', bg: 'linear-gradient(rgba(110,231,183,.30),rgba(110,231,183,.30))', fg: '#0f4c5c', icon: I.declutter, n: () => `${S.declutter.length} 件` },
  podcast: { l: '播客', bg: 'linear-gradient(rgba(94,234,212,.30),rgba(94,234,212,.30))', fg: '#0f4c5c', icon: I.podcast, n: () => `${S.podcasts.length} 集` },
  books: { l: '书', bg: 'linear-gradient(rgba(103,232,249,.30),rgba(103,232,249,.30))', fg: '#0f4c5c', icon: I.read, n: () => `读完 ${S.books.filter((b) => b.done).length} / ${S.books.length}` },
  movies: { l: '电影', bg: 'linear-gradient(rgba(125,211,252,.30),rgba(125,211,252,.30))', fg: '#0f4c5c', icon: I.movie, n: () => `${S.movies.filter((m) => m.done).length} 部` },
  wishes: { l: '100 个小愿望', bg: 'linear-gradient(rgba(147,197,253,.30),rgba(147,197,253,.30))', fg: '#0f4c5c', icon: I.wish, n: () => `${S.wishes.filter((w) => w.done).length} / 100`, wide: true },
};

function podRow(p) {
  return `<div class="item tap" data-act="open-podcast" data-id="${p.id}">
    ${p.media ? mediaTag(p.media, 'thumb') : badge('podcast')}
    <div class="body"><div class="t">${esc(p.name)}</div>${p.summary ? `<div class="s">${esc(p.summary)}</div>` : ''}</div>
    <span class="r">${md(p.date)}</span>
  </div>`;
}

function viewRecords() {
  const tab = ui.recTab;
  let body = '';

  if (tab === 'declutter') {
    const xs = [...S.declutter].sort((a, b) => b.date.localeCompare(a.date));
    body = `<button class="big-btn" data-act="add-declutter">${ic('camera')}拍一件</button>
      ${xs.length ? `<div class="photo-grid">${xs.map((x) => `<button class="ph-cell" data-act="open-declutter" data-id="${x.id}">${mediaTag(x.media)}<span class="d">${md(x.date)}</span></button>`).join('')}</div>` : '<div class="empty">还没有</div>'}`;
  } else if (tab === 'podcast') {
    const xs = [...S.podcasts].sort((a, b) => b.date.localeCompare(a.date));
    body = `<button class="big-btn" data-act="add-podcast">${ic('plus')}播客</button>
      ${xs.length ? `<div class="group">${xs.map(podRow).join('')}</div>` : '<div class="empty">还没有</div>'}`;
  } else if (tab === 'books') {
    body = ['在读', '想读', '读完'].map((st) => {
      const xs = S.books.filter((b) => b.status === st);
      if (!xs.length && st !== '想读') return '';
      return `<div class="gh">${st} · ${xs.length}</div>
      <div class="group">
        ${xs.map((b) => `<div class="item">
          ${badge('read')}
          <div class="body tap" data-act="open-list" data-list="books" data-id="${b.id}" style="cursor:pointer">
            <div class="t">${esc(b.title)}</div><div class="s">${esc(b.author || '')}${b.done ? ` · ${md(b.done)} 读完` : ''}</div>
          </div>
          <button class="status" data-act="cycle-book" data-id="${b.id}">${st}</button>
        </div>`).join('')}
        ${st === '想读' ? `<form class="inline-add" data-act-form="add-book"><input class="input" style="background:var(--fill)" name="t" placeholder="书名" autocomplete="off"><button class="btn">添加</button></form>` : ''}
      </div>`;
    }).join('');
  } else {
    const key = tab;
    const xs = S[key];
    const isWish = key === 'wishes';
    const c = isWish ? 'wish' : 'movie';
    body = `<div class="group">
      ${xs.map((x, i) => `<div class="ck-row ${x.done ? 'done' : ''}" style="--c:${C[c]}">
        ${isWish ? `<span class="wish-n">${i + 1}</span>` : ''}
        <button class="cb ${x.done ? 'on' : ''}" data-act="toggle-list" data-list="${key}" data-id="${x.id}">${x.done ? ic('check') : ''}</button>
        <span class="txt" data-act="open-list" data-list="${key}" data-id="${x.id}" style="cursor:pointer">${esc(x.title)}${x.note ? `<span class="note">${esc(x.note)}</span>` : ''}</span>
        ${x.done ? `<span class="when">${md(x.done)}</span>` : ''}
      </div>`).join('')}
      <form class="inline-add" data-act-form="add-list" data-list="${key}"><input class="input" style="background:var(--fill)" name="t" placeholder="${isWish ? `第 ${xs.length + 1} 个愿望` : '片名'}" autocomplete="off"><button class="btn">添加</button></form>
    </div>`;
  }

  return `<div class="eyebrow">Collections</div>
    <div class="head"><h1 class="large">记录</h1></div>
    <div class="tiles">${Object.entries(TILES).map(([k, t]) => `<button class="tile ${t.wide ? 'wide' : ''} ${tab === k ? 'on' : ''}" style="--bgc:${t.bg};--fg:${t.fg}" data-act="rec-tab" data-tab="${k}">
      <div class="tt">${t.l}</div><div class="tn">${t.n()}</div>${ic(t.icon)}</button>`).join('')}</div>
    <div class="gh" style="font-size:20px;color:var(--ink);font-weight:700;margin-bottom:12px">${TILES[tab].l}</div>
    ${body}`;
}

/* declutter */
async function addDeclutter() {
  const f = await pickFile('image/*');
  const m = await ingest(f);
  if (!m) return;
  declutterSheet(null, m);
}

function declutterSheet(existing, newMedia) {
  const x = existing || { id: uid(), date: ui.date, media: newMedia, text: '' };
  openSheet(`${sheetHead('断舍离')}
    <div class="field">${mediaTag(x.media, 'big-media', 'controls')}</div>
    <div class="field"><label>丢了什么</label><input class="input" name="text" value="${esc(x.text)}" autocomplete="off"></div>
    <div class="field"><label>日期</label><input class="input" type="date" name="date" value="${x.date}"></div>
    <div class="btns">${existing ? '<button class="btn danger" data-del>删除</button>' : ''}<button class="btn" data-save>保存</button></div>`,
  (el) => {
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-close') && !existing) store.deleteMedia(x.media.id);
      if (t.hasAttribute('data-save')) {
        x.text = $('[name=text]', el).value.trim();
        x.date = $('[name=date]', el).value || x.date;
        if (!existing) S.declutter.push(x);
        closeSheet(); commit(); toast('丢掉啦');
      }
      if (t.hasAttribute('data-del')) {
        if (!await ask('删除这条？')) return;
        store.deleteMedia(x.media?.id);
        S.declutter = S.declutter.filter((y) => y.id !== x.id);
        closeSheet(); commit();
      }
    });
  });
  if (!existing) setTimeout(() => $('#sheet [name=text]')?.focus(), 250);
}

/* podcast */
function podcastSheet(existing) {
  const x = existing ? { ...existing } : { id: uid(), date: ui.date, name: '', summary: '', media: null };
  const added = [];
  const draw = () => openSheet(`${sheetHead('播客')}
    <div class="field">${x.media ? `${mediaTag(x.media, 'big-media')}<button class="chip sm" style="margin-top:8px" data-rm>移除截图</button>` : `<button class="add-row sheet-card" data-shot style="border-radius:14px"><i class="ti ti-photo"></i>添加截图</button>`}</div>
    <div class="field"><label>节目名</label><input class="input" name="name" value="${esc(x.name)}" autocomplete="off"></div>
    <div class="field"><label>一句话</label><textarea class="input" name="summary">${esc(x.summary)}</textarea></div>
    <div class="field"><label>日期</label><input class="input" type="date" name="date" value="${x.date}"></div>
    <div class="btns">${existing ? '<button class="btn danger" data-del>删除</button>' : ''}<button class="btn" data-save>保存</button></div>`,
  (el) => {
    const sync = () => { x.name = $('[name=name]', el).value; x.summary = $('[name=summary]', el).value; x.date = $('[name=date]', el).value || x.date; };
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-close')) { added.forEach((id) => store.deleteMedia(id)); return; }
      sync();
      if (t.hasAttribute('data-shot')) {
        const m = await ingest(await pickFile('image/*'));
        if (m) { added.push(m.id); x.media = m; draw(); }
      }
      if (t.hasAttribute('data-rm')) { x.media = null; draw(); }
      if (t.hasAttribute('data-save')) {
        x.name = x.name.trim();
        if (!x.name) { toast('写一下节目名'); return; }
        const oldId = existing?.media?.id;
        if (oldId && oldId !== x.media?.id) store.deleteMedia(oldId);
        added.filter((id) => id !== x.media?.id).forEach((id) => store.deleteMedia(id));
        const i = S.podcasts.findIndex((p) => p.id === x.id);
        if (i >= 0) S.podcasts[i] = x; else S.podcasts.push(x);
        closeSheet(); commit(); toast('记下了');
      }
      if (t.hasAttribute('data-del')) {
        if (!await ask('删除这条？')) return;
        [existing.media?.id, ...added].forEach((id) => id && store.deleteMedia(id));
        S.podcasts = S.podcasts.filter((p) => p.id !== x.id);
        closeSheet(); commit();
      }
    });
  });
  draw();
}

/* generic list item edit */
function listSheet(key, id) {
  const x = S[key].find((y) => y.id === id);
  if (!x) return;
  const isBook = key === 'books';
  openSheet(`${sheetHead(isBook ? '书' : key === 'movies' ? '电影' : '愿望')}
    <div class="field"><label>${isBook ? '书名' : key === 'movies' ? '片名' : '愿望'}</label><input class="input" name="title" value="${esc(x.title)}"></div>
    ${isBook ? `<div class="field"><label>作者</label><input class="input" name="author" value="${esc(x.author || '')}"></div>` : ''}
    ${key !== 'wishes' ? `<div class="field"><label>${isBook ? '为什么读 / 笔记' : '感想'}</label><textarea class="input" name="note">${esc(x.note || '')}</textarea></div>` : ''}
    <div class="field"><label>完成日期</label><input class="input" type="date" name="done" value="${x.done || ''}"></div>
    <div class="btns"><button class="btn danger" data-del>删除</button><button class="btn" data-save>保存</button></div>`,
  (el) => {
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-save')) {
        x.title = $('[name=title]', el).value.trim() || x.title;
        if (isBook) x.author = $('[name=author]', el).value.trim();
        if ($('[name=note]', el)) x.note = $('[name=note]', el).value.trim();
        x.done = $('[name=done]', el).value || null;
        if (isBook) x.status = x.done ? '读完' : x.status === '读完' ? '在读' : x.status;
        closeSheet(); commit();
      }
      if (t.hasAttribute('data-del')) {
        if (!await ask('删除这条？')) return;
        S[key] = S[key].filter((y) => y.id !== id);
        closeSheet(); commit();
      }
    });
  });
}

/* block date edit */
function blockSheet(id) {
  const b = [...FRM_BLOCKS, ...PY_BLOCKS].find((x) => x.id === id);
  const st = S.blocks[id];
  openSheet(`${sheetHead(id.startsWith('f') ? 'FRM' : 'Python')}
    <p style="margin:0 0 14px">${esc(b.t)}</p>
    <div class="field"><label>完成日期</label><input class="input" type="date" name="d" value="${st.d}"></div>
    <div class="field"><label>笔记</label><textarea class="input" name="note">${esc(st.note || '')}</textarea></div>
    <div class="btns"><button class="btn ghost" data-undo>取消完成</button><button class="btn" data-save>保存</button></div>`,
  (el) => {
    el.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-save')) {
        st.d = $('[name=d]', el).value || st.d;
        st.note = $('[name=note]', el).value.trim();
        closeSheet(); commit();
      }
      if (t.hasAttribute('data-undo')) { delete S.blocks[id]; closeSheet(); commit(); }
    });
  });
}

/* ================= YEAR ================= */
function viewYear() {
  const daysArr = Object.values(S.days);
  const active = allActiveDates().length;
  const metrics = [
    ['frm', doneCount(FRM_BLOCKS), 'FRM', FRM_BLOCKS.length],
    ['py', doneCount(PY_BLOCKS), 'Python', PY_BLOCKS.length],
    ['read', daysArr.filter((d) => d.read).length, '读书'],
    ['read', S.books.filter((b) => b.done).length, '读完的书'],
    ['ko', daysArr.filter((d) => d.ko).length, '韩语'],
    ['go', daysArr.filter((d) => d.go).length, '象棋'],
    ['climb', S.climbs.length, '攀岩'],
    ['declutter', S.declutter.length, '断舍离'],
    ['podcast', S.podcasts.length, '播客'],
    ['movie', S.movies.filter((m) => m.done).length, '电影'],
    ['wish', S.wishes.filter((w) => w.done).length, '愿望', 100],
    ['frm', active, '有记录'],
  ];

  return `<div class="eyebrow">Year</div>
  <div class="head"><h1 class="large">一年</h1></div>
  <div class="metrics">${metrics.map(([c, n, l, tot], i) => `<div class="metric">${i === metrics.length - 1 ? `<span class="ib" style="--c:var(--blue)">${ic('calendar-check')}</span>` : badge(c)}<b>${n}${tot ? `<small>/${tot}</small>` : ''}</b><span class="ml">${l}</span></div>`).join('')}</div>
  <div class="gh">每一天</div>
  <div class="group pad">
    <div class="months">${monthRange().map(monthHTML).join('')}</div>
    <div class="legend">少 <i style="background:#f2f2f7"></i><i style="background:#d7e3fb"></i><i style="background:#a9c3f6"></i><i style="background:#5f8ff0"></i><i style="background:#2f5fd0"></i> 多</div>
  </div>
  ${settingsHTML()}`;
}

function monthHTML(ym) {
  const [y, m] = ym.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const n = new Date(y, m, 0).getDate();
  const t = todayISO();
  const cells = [];
  for (let i = 0; i < first.getDay(); i++) cells.push('<button class="out" tabindex="-1"></button>');
  for (let d = 1; d <= n; d++) {
    const ds = `${ym}-${pad(d)}`;
    const k = itemsOn(ds).length;
    const l = k === 0 ? 0 : k <= 1 ? 1 : k <= 3 ? 2 : k <= 5 ? 3 : 4;
    cells.push(`<button class="l${l} ${ds === t ? 'today' : ''}" data-act="open-day" data-d="${ds}">${d}</button>`);
  }
  return `<div class="month"><h3>${y !== 2027 ? `${y} 年 ` : ''}${m} 月</h3>
    <div class="wk">${WK.map((w) => `<span>${w}</span>`).join('')}</div>
    <div class="days">${cells.join('')}</div></div>`;
}

function daySheet(ds) {
  const items = itemsOn(ds);
  openSheet(`${sheetHead(`${cnDate(ds)} 周${WK[parse(ds).getDay()]}`)}
    ${items.length ? `<div class="group" style="margin:0"><ul class="day-items">${items.map((it) => `<li>${badge(it.c)}<span><b style="font-weight:600">${it.k}</b> ${esc(it.t)}</span></li>`).join('')}</ul></div>` : '<div class="empty">这天没有记录</div>'}
    <div class="btns"><button class="btn ghost" data-goto>去这天补记</button></div>`,
  (el) => $('[data-goto]', el).addEventListener('click', () => { ui.date = ds; closeSheet(); location.hash = 'today'; render(); }));
}

function settingsHTML() {
  return `<div class="gh">设置</div>
  <div class="group">
    <div class="item"><div class="body"><div class="t">FRM 考试日期</div></div><input class="input" style="width:auto;background:var(--fill);padding:8px 10px" type="date" data-set="exam" value="${S.settings.exam}"></div>
    <div class="item" style="display:block">
      <div class="t" style="margin-bottom:10px">攀岩馆</div>
      <div class="chips">${S.settings.gyms.map((g, i) => `<span class="chip sm">${esc(g)}<button class="mini-x" data-act="del-gym" data-i="${i}" aria-label="删除">${ic('x')}</button></span>`).join('')}</div>
    </div>
    <form class="inline-add" data-act-form="add-gym"><input class="input" style="background:var(--fill)" name="t" placeholder="馆名" autocomplete="off"><button class="btn">添加</button></form>
  </div>
  <div class="group">
    <button class="add-row" data-act="export">${ic('download')}导出全部</button>
    <button class="add-row" data-act="import">${ic('upload')}导入备份</button>
    ${store.cloud ? `<button class="add-row" data-act="logout" style="color:#e0453f">${ic('logout')}退出登录 <span class="muted" style="margin-left:auto">${esc(userEmail)}</span></button>` : ''}
    <div class="item"><div class="body"><div class="s" id="usage"></div></div></div>
  </div>`;
}

async function showUsage() {
  const el = $('#usage');
  if (!el) return;
  const b = await store.mediaUsage();
  el.textContent = `照片和视频 ${(b / 1024 / 1024).toFixed(1)} MB`;
}

const blobToDataURL = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });

function mediaIds() {
  return [
    ...S.climbs.flatMap((c) => c.routes.map((r) => r.media?.id)),
    ...S.declutter.map((x) => x.media?.id),
    ...S.podcasts.map((x) => x.media?.id),
  ].filter(Boolean);
}

async function exportAll() {
  toast('打包中…');
  const media = {};
  for (const [id, blob] of await store.allMedia(mediaIds())) media[id] = await blobToDataURL(blob);
  const blob = new Blob([JSON.stringify({ app: 'year-log', exported: new Date().toISOString(), state: S, media })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `year-log-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importAll() {
  const f = await pickFile('application/json,.json');
  if (!f) return;
  let data;
  try { data = JSON.parse(await f.text()); } catch { toast('文件读不了'); return; }
  if (data.app !== 'year-log' || !data.state) { toast('不是 Year Log 的备份'); return; }
  if (!await ask('用这个备份替换现在的全部数据？', '替换')) return;
  for (const [id, url] of Object.entries(data.media || {})) {
    const blob = await (await fetch(url)).blob();
    await store.putMediaWithId(id, blob);
  }
  S = data.state;
  await store.saveStateNow(S);
  render();
  toast('导入好了');
}

/* ================= events ================= */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('#sheet')) return;
  const a = el.dataset.act;
  const id = el.dataset.id;

  switch (a) {
    case 'date-shift': ui.date = addDays(ui.date, +el.dataset.n); render(); break;
    case 'pick-date': ui.date = el.dataset.d; render(); break;
    case 'plus-block': {
      const list = el.dataset.list === 'frm' ? FRM_BLOCKS : PY_BLOCKS;
      const nx = list.find((b) => !S.blocks[b.id]?.d);
      if (!nx) { toast('全部完成了'); break; }
      S.blocks[nx.id] = { d: ui.date, note: '' };
      commit(); toast(`完成：${nx.t.slice(0, 22)}`); break;
    }
    case 'date-today': ui.date = todayISO(); render(); break;
    case 'toggle-day': {
      const d = day(ui.date, true);
      d[el.dataset.k] = !d[el.dataset.k];
      if (el.dataset.k === 'read' && d.read && !d.book) {
        const cur = S.books.filter((b) => b.status === '在读');
        if (cur.length === 1) d.book = cur[0].title;
      }
      commit(); break;
    }
    case 'pick-book': { const d = day(ui.date, true); d.book = d.book === el.dataset.t ? '' : el.dataset.t; commit(); break; }
    case 'go-books': ui.recTab = 'books'; location.hash = 'records'; break;
    case 'toggle-block': {
      if (S.blocks[id]?.d) {
        if (route() === 'today' && S.blocks[id].d !== ui.date && !await ask('取消这一块的完成？', '确定')) return;
        delete S.blocks[id];
      } else {
        S.blocks[id] = { d: route() === 'today' ? ui.date : todayISO(), note: '' };
      }
      commit(); break;
    }
    case 'edit-block': blockSheet(id); break;
    case 'go-study': e.preventDefault(); ui.studyTab = el.dataset.tab; location.hash = 'study'; break;
    case 'go-rec': e.preventDefault(); ui.recTab = el.dataset.tab; location.hash = 'records'; break;
    case 'study-tab': ui.studyTab = el.dataset.tab; render(); window.scrollTo(0, 0); break;
    case 'rec-tab': ui.recTab = el.dataset.tab; render(); window.scrollTo(0, 0); break;
    case 'add-declutter': addDeclutter(); break;
    case 'open-declutter': declutterSheet(S.declutter.find((x) => x.id === id)); break;
    case 'add-climb': climbSheet(null); break;
    case 'open-climb': climbSheet(S.climbs.find((x) => x.id === id)); break;
    case 'add-podcast': podcastSheet(null); break;
    case 'open-podcast': podcastSheet(S.podcasts.find((x) => x.id === id)); break;
    case 'cycle-book': {
      const b = S.books.find((x) => x.id === id);
      const nx = { 想读: '在读', 在读: '读完', 读完: '想读' }[b.status];
      b.status = nx;
      b.done = nx === '读完' ? todayISO() : null;
      commit(); break;
    }
    case 'toggle-list': {
      const x = S[el.dataset.list].find((y) => y.id === id);
      x.done = x.done ? null : todayISO();
      commit(); break;
    }
    case 'open-list': listSheet(el.dataset.list, id); break;
    case 'open-day': daySheet(el.dataset.d); break;
    case 'del-gym': S.settings.gyms.splice(+el.dataset.i, 1); commit(); break;
    case 'export': exportAll(); break;
    case 'import': importAll(); break;
    case 'logout': if (await ask('退出登录？', '退出')) { await store.signOut(); location.reload(); } break;
  }
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-act-form]');
  if (!f) return;
  e.preventDefault();
  const v = f.t.value.trim();
  if (!v) return;
  const k = f.dataset.actForm;
  if (k === 'add-book') S.books.push({ id: uid(), title: v, author: '', note: '', status: '想读', done: null });
  if (k === 'add-list') S[f.dataset.list].push({ id: uid(), title: v, done: null, note: '' });
  if (k === 'add-gym') S.settings.gyms.push(v);
  commit();
  setTimeout(() => $(`[data-act-form="${k}"] input`)?.focus(), 0);
});

document.addEventListener('change', (e) => {
  const s = e.target.closest('[data-set]');
  if (s && s.value) { S.settings[s.dataset.set] = s.value; commit(); }
});

document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.matches?.('details.sec')) ui.open[d.dataset.key] = d.open;
}, true);

/* ================= boot ================= */
let userEmail = '';

function loginView(mode = 'in', msg = '') {
  $('#nav').hidden = true;
  $('#view').innerHTML = `
    <div style="max-width:380px;margin:12vh auto 0">
      <span class="ib" style="--c:var(--blue);width:64px;height:64px;font-size:32px;margin-bottom:16px">${ic('calendar-stats')}</span>
      <h1 class="large" style="margin-bottom:20px">Year Log</h1>
      <form id="auth" class="group" style="padding:16px">
        <div class="field"><label>邮箱</label><input class="input" style="background:var(--fill)" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label>密码</label><input class="input" style="background:var(--fill)" name="pw" type="password" autocomplete="${mode === 'in' ? 'current-password' : 'new-password'}" minlength="6" required></div>
        ${msg ? `<p class="muted" style="margin:0 4px 12px;font-size:14px">${esc(msg)}</p>` : ''}
        <button class="btn" style="width:100%">${mode === 'in' ? '登录' : '注册'}</button>
      </form>
      <button class="add-row sheet-card" id="swap" style="justify-content:center;background:none">${mode === 'in' ? '第一次用？注册' : '已有账号？登录'}</button>
    </div>`;
  $('#swap').onclick = () => loginView(mode === 'in' ? 'up' : 'in');
  $('#auth').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = $('button', f);
    btn.disabled = true;
    try {
      if (mode === 'in') {
        await store.signIn(f.email.value.trim(), f.pw.value);
        start();
      } else {
        const r = await store.signUp(f.email.value.trim(), f.pw.value);
        if (r.needsConfirm) loginView('in', '去邮箱点确认链接，然后回来登录。');
        else start();
      }
    } catch (err) {
      const m = String(err.message || err);
      loginView(mode, /Invalid login/i.test(m) ? '邮箱或密码不对' : /confirm/i.test(m) ? '邮箱还没确认，去邮箱点确认链接' : /Signups not allowed/i.test(m) ? '注册已关闭' : m);
    }
  };
}

let offlineToastShown = false;
store.on('status', (st) => {
  if (st === 'offline' && !offlineToastShown) { offlineToastShown = true; toast('没连上网，先存在这台设备上'); }
  if (st === 'saved') offlineToastShown = false;
});
store.on('remote', (st) => { if ($('#sheet-wrap').hidden) { S = st; render(); } });

async function start() {
  if (store.cloud) {
    const u = await store.currentUser().catch(() => null);
    if (!u) { loginView(); return; }
    userEmail = u.email || '';
  }
  $('#nav').hidden = false;
  S = (await store.loadState()) || freshState();
  S.settings ||= { gyms: DEFAULT_GYMS, exam: '2027-05-08' };
  store.saveState(S);
  render();
}

start();
new MutationObserver(showUsage).observe($('#view'), { childList: true });
