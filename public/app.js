import { translate } from './i18n.js';

const $ = (sel, root = document) => root.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICON_PATHS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
};
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name]}</svg>`;

const DEMO_FAMILY = { parentName: 'Sunil Pawar', childName: 'Aarav Sunil Pawar', dob: '2020-08-14', entryClass: 'Class 1', category: 'weaker_section', income: 72000, address: 'Room 12, Shivaji Nagar, Hadapsar, Pune 411028', home: { lat: 18.4975, lng: 73.9350 } };
const EMPTY_FAMILY = { parentName: '', childName: '', dob: '', entryClass: 'Class 1', category: 'weaker_section', income: '', address: '', home: null };
const CATEGORIES = ['weaker_section', 'SC', 'ST', 'VJ-A', 'NT-B', 'NT-C', 'NT-D', 'OBC', 'SBC', 'disability', 'hiv', 'orphan', 'covid'];
const STEPS = [['chat', 'nav.talk'], ['eligibility', 'nav.eligibility'], ['documents', 'nav.documents'], ['map', 'nav.schools'], ['summary', 'nav.summary']];
const SCREENS = ['home', ...STEPS.map(s => s[0])];

const App = window.App = {
  lang: localStorage.getItem('lang') || 'mr',
  family: { ...EMPTY_FAMILY },
  docs: {},
  eligibility: null,
  schools: null,
  modules: {},
  screen: 'home',
  t: (key, vars) => translate(App.lang, key, vars),
  go(screen) {
    if (!SCREENS.includes(screen)) screen = 'home';
    if (location.hash !== '#' + screen) history.pushState(null, '', '#' + screen);
    show(screen);
  },
  toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon({ success: 'check', warn: 'alert', error: 'x' }[type] || 'info')}<span>${esc(message)}</span>`;
    $('#toasts').append(el);
    setTimeout(() => el.remove(), 4000);
  },
  async api(path, body) {
    try {
      const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || App.t('error.network'));
      return data;
    } catch (e) {
      App.toast(e instanceof TypeError ? App.t('error.network') : e.message, 'error');
      return null;
    }
  },
};

/* ---------- theme + language ---------- */
const root = document.documentElement;
function paintThemeButton() {
  const btn = $('#theme-toggle');
  btn.innerHTML = icon(root.dataset.theme === 'dark' ? 'sun' : 'moon');
  btn.setAttribute('aria-label', App.t('theme.toggle'));
}
$('#theme-toggle').onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', root.dataset.theme);
  paintThemeButton();
};

function setLang(lang) {
  App.lang = root.lang = lang;
  localStorage.setItem('lang', lang);
  document.querySelectorAll('#lang-switch button').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = App.t(el.dataset.t); });
  paintThemeButton();
  renderStepper();
  renderOwn(App.screen);
  window.dispatchEvent(new CustomEvent('app:lang', { detail: lang }));
}
$('#lang-switch').onclick = e => { if (e.target.dataset.lang) setLang(e.target.dataset.lang); };

/* ---------- router ---------- */
function renderStepper() {
  const cur = STEPS.findIndex(s => s[0] === App.screen);
  $('#stepper').innerHTML = STEPS.map(([id, key], i) =>
    `<li class="${i < cur ? 'done' : i === cur ? 'current' : ''}"><button data-go="${id}" ${i === cur ? 'aria-current="step"' : ''}>${esc(App.t(key))}</button></li>`).join('');
}
$('#stepper').onclick = e => { const id = e.target.dataset?.go; if (id) App.go(id); };

function show(screen) {
  App.screen = screen;
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + screen));
  renderStepper();
  renderOwn(screen);
  scrollTo(0, 0);
  window.dispatchEvent(new CustomEvent('app:screen', { detail: screen }));
}
window.addEventListener('popstate', () => show(location.hash.slice(1) || 'home'));
document.addEventListener('click', e => {
  const go = e.target.closest('[data-goto]');
  if (go) { e.preventDefault(); App.go(go.dataset.goto); }
});

function renderOwn(screen) {
  const render = { home: renderHome, eligibility: renderEligibility, summary: renderSummary }[screen];
  if (render) render($('#screen-' + screen));
}

/* ---------- home ---------- */
function renderHome(el) {
  const t = App.t;
  el.innerHTML = `
    <div class="hero">
      <span class="pill"><span class="pill-dot"></span>Built with Gemini · Cloud Run</span>
      <h1>${esc(t('home.title'))}</h1>
      <p>${esc(t('home.sub'))}</p>
      <div class="row">
        <button class="btn" data-goto="chat">${esc(t('home.start'))} ${icon('arrow')}</button>
        <button class="btn-secondary" id="demo-btn">${esc(t('demo.try'))}</button>
      </div>
    </div>
    <div class="stats">
      ${[['2,89,286', 'home.stat.applied'], ['1,05,811', 'home.stat.selected'], ['96,893', 'home.stat.admitted']].map(([n, k]) => `
        <div class="stat"><div class="num">${n}</div><div class="small muted">${esc(t(k))}</div></div>`).join('')}
    </div>
    <p class="small faint" style="margin-top:8px">${esc(t('home.stat.source'))}</p>
    <h2 class="section-title">${esc(t('home.how'))}</h2>
    <div class="grid features">
      ${[['chat', 'f1', 'chat'], ['file', 'f2', 'documents'], ['pin', 'f3', 'map']].map(([ic, k, go], i) => `
        <div class="card clickable" data-goto="${go}" role="button" tabindex="0">
          <div class="row" style="justify-content:space-between;margin-bottom:12px"><span class="icon-chip">${icon(ic)}</span><span class="step-num mono">0${i + 1}</span></div>
          <h3>${esc(t(`home.${k}.title`))}</h3><p>${esc(t(`home.${k}.text`))}</p>
        </div>`).join('')}
    </div>
    <div class="callout"><span class="icon-chip">${icon('check')}</span><div><b>${esc(t('home.principle'))}</b><div class="small muted">${esc(t('home.principleText'))}</div></div></div>`;
  $('#demo-btn', el).onclick = () => {
    App.family = structuredClone(DEMO_FAMILY);
    App.eligibility = null;
    App.toast(t('demo.loaded'), 'success');
    App.go('eligibility');
  };
  el.querySelectorAll('[role=button]').forEach(c => c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } });
}

/* ---------- eligibility ---------- */
function renderEligibility(el) {
  const t = App.t, f = App.family;
  const field = (key, input, full) => `<label class="field${full ? ' full' : ''}">${esc(t(key))}${input}</label>`;
  const opt = (v, label, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label)}</option>`;
  el.innerHTML = `
    <h1>${esc(t('elig.title'))}</h1>
    <p class="muted">${esc(t('elig.sub'))}</p>
    <form class="grid form card" id="elig-form" style="margin-top:24px">
      ${field('elig.parentName', `<input class="input" name="parentName" autocomplete="name" value="${esc(f.parentName)}">`)}
      ${field('elig.childName', `<input class="input" name="childName" value="${esc(f.childName)}">`)}
      ${field('elig.dob', `<input class="input mono" type="date" name="dob" required value="${esc(f.dob)}">`)}
      ${field('elig.entryClass', `<select name="entryClass">${opt('Nursery', t('elig.nursery'), f.entryClass)}${opt('Class 1', t('elig.class1'), f.entryClass)}</select>`)}
      ${field('elig.category', `<select name="category">${CATEGORIES.map(c => opt(c, t('cat.' + c), f.category)).join('')}</select>`)}
      ${field('elig.income', `<input class="input mono" type="number" min="0" step="1" inputmode="numeric" name="income" value="${esc(f.income)}">`)}
      ${field('elig.address', `<textarea name="address" rows="2">${esc(f.address)}</textarea>`, true)}
      <div class="full"><button class="btn" type="submit">${esc(t('elig.check'))}</button></div>
    </form>
    <div id="elig-result" style="margin-top:16px" aria-live="polite"></div>`;
  const form = $('#elig-form', el);
  form.oninput = () => Object.assign(App.family, readForm(form));
  form.onsubmit = async e => {
    e.preventDefault();
    Object.assign(App.family, readForm(form));
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = t('elig.checking');
    $('#elig-result', el).innerHTML = `<div class="card stack"><div class="skeleton" style="width:40%;height:24px"></div><div class="skeleton"></div><div class="skeleton" style="width:70%"></div></div>`;
    const { dob, entryClass, category, income } = App.family;
    const res = await App.api('/api/eligibility', { dob, entryClass, category, income: Number(income) });
    btn.disabled = false; btn.textContent = t('elig.check');
    if (res) App.eligibility = res;
    paintResult($('#elig-result', el));
  };
  if (App.eligibility) paintResult($('#elig-result', el));
}

function readForm(form) {
  const d = Object.fromEntries(new FormData(form));
  return { ...d, income: d.income === '' ? '' : Number(d.income) };
}

function paintResult(box) {
  const t = App.t, r = App.eligibility;
  if (!r) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="card stack">
      <div class="result-head ${r.eligible ? 'ok' : 'err'}">${icon(r.eligible ? 'check' : 'x')} ${esc(t(r.eligible ? 'elig.eligible' : 'elig.notEligible'))}</div>
      <div class="list">${r.checks.map(c => `
        <div><span class="${c.pass ? 'ok-text' : 'err-text'}">${icon(c.pass ? 'check' : 'x')}</span>
          <div class="grow"><b>${esc(t('elig.rule.' + c.rule))}</b><div class="small muted">${esc(c.vars && App.lang !== 'en' ? t('elig.detail.' + c.rule, c.vars) : c.detail)}</div></div></div>`).join('')}
      </div>
      ${r.eligible ? `
        <div><h2>${esc(t('elig.requiredDocs'))}</h2>
          <div class="row">${r.requiredDocs.map(d => `<span class="badge">${icon('file')} ${esc(t('doc.' + d))}</span>`).join('')}</div></div>
        <div><button class="btn" data-goto="documents">${esc(t('elig.goDocs'))} ${icon('arrow')}</button></div>` : ''}
    </div>`;
}

/* ---------- summary ---------- */
let rulesCache;
async function renderSummary(el) {
  const t = App.t, e = App.eligibility, s = App.schools;
  const verdictRow = (state, title, line) => {
    const cls = { ok: 'ok', warn: 'warn', err: 'err', none: '' }[state];
    const ic = { ok: 'check', warn: 'alert', err: 'x', none: 'info' }[state];
    return `<div><span class="${cls}-text">${icon(ic)}</span><div class="grow"><b>${esc(title)}</b><div class="small muted">${esc(line)}</div></div></div>`;
  };
  const rows = [verdictRow(e ? (e.eligible ? 'ok' : 'err') : 'none', t('summary.eligibility'), e ? t(e.eligible ? 'elig.eligible' : 'elig.notEligible') : t('summary.notDone'))];
  const BADGE = { ok: ['ok', 'badge.accepted'], fix: ['warn', 'badge.fix'], reject: ['err', 'badge.rejected'] };
  for (const d of e?.requiredDocs || []) {
    const r = App.docs[d];
    const [state, key] = r ? BADGE[r.verdict] || ['warn', 'badge.fix'] : ['none', 'badge.notChecked'];
    rows.push(verdictRow(state, t('doc.' + d), r?.next_step || t(key)));
  }
  const c = s?.counts || {};
  const near = s?.schools?.filter(x => x.zone !== 'far').length;
  rows.push(verdictRow(s ? (near ? 'ok' : 'warn') : 'none', t('summary.schools'), s ? t('summary.schoolsLine', { a: c['1km'] ?? 0, b: c['3km'] ?? 0 }) : t('summary.notDone')));
  const ready = rows.filter(r => r.includes('ok-text')).length;
  el.innerHTML = `
    <h1>${esc(t('summary.title'))}</h1>
    <p class="muted">${esc(t('summary.sub'))}</p>
    <div class="stack" style="margin-top:24px">
      <div class="row" style="justify-content:space-between"><span class="badge ${ready === rows.length ? 'ok' : 'info'} mono">${esc(t('summary.ready', { n: ready, total: rows.length }))}</span>
        <div class="row no-print"><button class="btn-secondary" id="print-btn">${icon('print')} ${esc(t('summary.print'))}</button><button class="btn-ghost" id="restart-btn">${esc(t('summary.restart'))}</button></div></div>
      <div class="list">${rows.join('')}</div>
      <div class="card"><h2>${esc(t('summary.tips'))}</h2><ol id="tips" class="small" style="margin:0;padding-left:20px"><li class="skeleton" style="list-style:none"></li></ol></div>
    </div>`;
  $('#print-btn', el).onclick = () => print();
  $('#restart-btn', el).onclick = () => {
    Object.assign(App, { family: { ...EMPTY_FAMILY }, docs: {}, eligibility: null, schools: null });
    window.dispatchEvent(new CustomEvent('app:reset'));
    App.go('home');
  };
  rulesCache ||= await App.api('/api/rules');
  const tips = $('#tips', el);
  if (tips) tips.innerHTML = (rulesCache?.application_tips || []).map(x => `<li>${esc(x)}</li>`).join('');
}

/* ---------- feature modules (teammates) ---------- */
async function loadModule(name, screen) {
  const el = $('#screen-' + screen);
  try {
    const mod = await import(`./${name}.js`);
    App.modules[name] = mod;
    await mod.init(el);
  } catch (e) {
    console.warn(`${name}.js not available:`, e.message);
    const paint = () => { el.innerHTML = `<div class="coming-soon"><h2>${esc(App.t('common.comingSoon'))}</h2><p>${esc(App.t('common.comingSoonText'))}</p></div>`; };
    paint();
    window.addEventListener('app:lang', paint);
  }
}

setLang(App.lang);
show(SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home');
[['chat', 'chat'], ['documents', 'documents'], ['map', 'map']].forEach(([n, s]) => loadModule(n, s));
