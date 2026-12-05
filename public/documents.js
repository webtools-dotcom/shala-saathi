import { esc, icon } from './app.js';

const App = window.App;
const CASTE_CATS = new Set(['SC', 'ST', 'VJ-A', 'NT-B', 'NT-C', 'NT-D', 'OBC', 'SBC']);
const SPEECH_LANG = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' };
const SPEAKER_SVG = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>';

let rootEl = null;
let rulesData = null;
const checking = new Set();
const previews = {};
const usedAsMap = {};
let crossState = null; // null | { loading: true } | { data }
let voices = [];

function loadVoices() {
  if (!('speechSynthesis' in window)) return;
  voices = window.speechSynthesis.getVoices() || [];
}
loadVoices();
if ('speechSynthesis' in window && 'onvoiceschanged' in window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function findVoice(lang) {
  const target = (SPEECH_LANG[lang] || 'en-IN').toLowerCase();
  const prefix = target.split('-')[0];
  return voices.find(v => v.lang.toLowerCase() === target)
    || voices.find(v => v.lang.toLowerCase().startsWith(prefix))
    || null;
}

function speakText(text) {
  if (!('speechSynthesis' in window) || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const v = findVoice(App.lang);
  if (!v) return;
  u.voice = v;
  u.lang = v.lang;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

function isDemoMode() {
  return new URLSearchParams(location.search).get('demo') === '1'
    || location.hash.includes('demo=1');
}

function getNeededDocs() {
  if (App.eligibility?.requiredDocs?.length) return App.eligibility.requiredDocs;
  const docs = ['birth_proof', 'aadhaar', 'residence_proof'];
  const cat = App.family?.category || 'weaker_section';
  if (cat === 'weaker_section') docs.push('income_certificate');
  else if (CASTE_CATS.has(cat)) docs.push('caste_certificate');
  else if (cat === 'disability') docs.push('disability_certificate');
  else if (cat === 'hiv') docs.push('hiv_certificate');
  else if (cat === 'orphan') docs.push('orphan_proof');
  else if (cat === 'covid') docs.push('covid_proof');
  return docs;
}

function acceptedSummary(rule) {
  if (!rule) return '';
  const items = [
    ...(rule.accepted_issuers || []),
    ...(rule.accepted || []),
    ...(rule.also_accepted || []),
  ];
  return items.join(', ');
}

function verdictMeta(docId) {
  const t = App.t;
  if (checking.has(docId)) return { cls: 'info', ic: 'info', label: t('badge.checking') };
  const v = App.docs[docId]?.verdict;
  if (v === 'ok') return { cls: 'ok', ic: 'check', label: t('badge.accepted') };
  if (v === 'fix') return { cls: 'warn', ic: 'alert', label: t('badge.fix') };
  if (v === 'reject') return { cls: 'err', ic: 'x', label: t('badge.rejected') };
  return { cls: '', ic: '', label: t('badge.notChecked') };
}

function checkRowIcon(result) {
  if (result === 'pass') return `<span class="ok-text">${icon('check')}</span>`;
  if (result === 'warn') return `<span class="warn-text">${icon('alert')}</span>`;
  if (result === 'fail') return `<span class="err-text">${icon('x')}</span>`;
  return '<span class="muted mono" aria-hidden="true">?</span>';
}

function compressFile(file) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        resolve({
          mimeType: 'application/pdf',
          base64: dataUrl.replace(/^data:[^;]+;base64,/, ''),
          previewUrl: '',
          isPdf: true,
        });
      };
      reader.onerror = () => reject(new Error('Failed to read PDF'));
      reader.readAsDataURL(file);
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      URL.revokeObjectURL(objUrl);
      resolve({
        mimeType: 'image/jpeg',
        base64: dataUrl.replace(/^data:image\/jpeg;base64,/, ''),
        previewUrl: dataUrl,
        isPdf: false,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Failed to load image'));
    };
    img.src = objUrl;
  });
}

async function handleUpload(docId, file) {
  if (!file) return;
  checking.add(docId);
  crossState = null;
  render();

  try {
    const { mimeType, base64, previewUrl, isPdf } = await compressFile(file);
    previews[docId] = { url: previewUrl, isPdf, name: file.name };
    render();

    const usedAs = usedAsMap[docId] || docId;
    const res = await App.api('/api/check-document', {
      docId,
      usedAs,
      imageBase64: base64,
      mimeType,
      family: App.family,
      lang: App.lang,
    });
    if (res) App.docs[docId] = res;
  } catch (err) {
    App.toast(err.message || App.t('error.network'), 'error');
  } finally {
    checking.delete(docId);
    render();
  }
}

async function runCrossCheck() {
  const extracted = Object.entries(App.docs)
    .filter(([, v]) => v?.extracted)
    .map(([docId, v]) => ({ docId, extracted: v.extracted }));
  if (extracted.length < 2) return;

  crossState = { loading: true };
  render();
  const res = await App.api('/api/cross-check', {
    extracted,
    family: App.family,
    lang: App.lang,
  });
  crossState = res ? { data: res } : null;
  render();
}

function renderExtracted(ext = {}) {
  const fields = [
    ['docs.f.name', ext.holder_name],
    ['docs.f.dob', ext.date_of_birth],
    ['docs.f.address', ext.address],
    ['docs.f.office', ext.issuing_office],
    ['docs.f.state', ext.issuing_state],
    ['docs.f.income', ext.annual_income_inr != null ? `₹${ext.annual_income_inr.toLocaleString('en-IN')}` : null],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');
  if (!fields.length) return '';
  return `
    <details class="doc-details">
      <summary class="small muted">${esc(App.t('docs.extracted'))}</summary>
      <div class="doc-ext-grid mono small">
        ${fields.map(([k, v]) => `<div class="muted">${esc(App.t(k))}</div><div>${esc(v)}</div>`).join('')}
      </div>
    </details>`;
}

function renderDocCard(docId) {
  const t = App.t;
  const rule = rulesData?.documents?.find(d => d.id === docId);
  const title = t('doc.' + docId) !== 'doc.' + docId ? t('doc.' + docId) : (rule?.name || docId);
  const accepted = acceptedSummary(rule);
  const notAccepted = rule?.not_accepted?.length ? rule.not_accepted.join(', ') : '';
  const meta = verdictMeta(docId);
  const res = App.docs[docId];
  const isChecking = checking.has(docId);
  const preview = previews[docId];
  const hasVoice = Boolean(findVoice(App.lang));
  const demo = isDemoMode();
  const usedAs = usedAsMap[docId] || docId;
  const explainStyle = App.lang === 'en' ? 'font-size:17px;line-height:1.5' : 'font-size:17px;line-height:1.7';

  return `
    <article class="card stack${res?.verdict ? ` verdict-${esc(res.verdict)}` : ''}" id="doc-card-${esc(docId)}">
      <div class="doc-head">
        <div class="grow">
          <h3 style="margin:0">${esc(title)}</h3>
          ${accepted ? `<p class="small muted" style="margin:4px 0 0">${esc(t('docs.accepted'))} ${esc(accepted)}</p>` : ''}
          ${notAccepted ? `<p class="small err-text" style="margin:4px 0 0">${esc(t('docs.notAccepted'))} ${esc(notAccepted)}</p>` : ''}
        </div>
        <span class="badge ${meta.cls}">${meta.ic ? icon(meta.ic) : ''} ${esc(meta.label)}</span>
      </div>

      ${demo && rulesData?.documents ? `
        <div class="row small muted">
          <span>Demo documents (used as):</span>
          <select class="input" style="width:auto;height:32px;font-size:13px" data-used-as="${esc(docId)}" aria-label="Demo document type">
            ${rulesData.documents.map(d => `<option value="${esc(d.id)}" ${d.id === usedAs ? 'selected' : ''}>${esc(d.id)}</option>`).join('')}
          </select>
        </div>` : ''}

      <div class="row" style="justify-content:space-between">
        <div class="row">
          <input type="file" accept="image/*,application/pdf" capture="environment" hidden data-file="${esc(docId)}">
          <button type="button" class="${res ? 'btn-secondary' : 'btn'}" data-pick="${esc(docId)}" ${isChecking ? 'disabled' : ''}>
            ${esc(res ? t('docs.retake') : t('docs.upload'))}
          </button>
          ${res && hasVoice ? `<button type="button" class="btn-ghost" data-listen="${esc(docId)}">${SPEAKER_SVG} ${esc(t('common.listen'))}</button>` : ''}
        </div>
        ${preview ? (preview.isPdf
          ? `<span class="chip">${icon('file')} ${esc(preview.name)}</span>`
          : `<img class="doc-thumb" src="${preview.url}" alt="${esc(title)}">`) : ''}
      </div>

      ${isChecking ? `
        <div class="stack" aria-live="polite">
          <p class="small muted" style="margin:0">${esc(t('docs.reading'))}</p>
          <div class="skeleton" style="width:65%"></div>
          <div class="skeleton"></div>
          <div class="skeleton" style="width:45%"></div>
        </div>` : ''}

      ${!isChecking && res ? `
        <details open class="doc-result">
          <summary class="row" style="cursor:pointer;list-style:none">
            <span class="badge ${meta.cls}">${icon(meta.ic)} ${esc(meta.label)}</span>
            <span class="small muted mono">${esc(res.document_type || '')}</span>
          </summary>
          <div class="stack" style="margin-top:12px">
            <p style="margin:0;${explainStyle}">${esc(res.explanation_for_parent)}</p>
            <div class="note">
              <div class="small" style="font-weight:600;margin-bottom:4px">${esc(t('docs.nextStep'))}</div>
              <div>${esc(res.next_step)}</div>
            </div>
            ${res.checks?.length ? `
              <div>
                <div class="small muted" style="margin-bottom:6px">${esc(t('docs.checked'))}</div>
                <div class="list">
                  ${res.checks.map(c => `
                    <div>
                      ${checkRowIcon(c.result)}
                      <div class="grow">
                        <div style="font-weight:500">${esc(c.check)}</div>
                        <div class="small muted">${esc(c.detail)}</div>
                      </div>
                    </div>`).join('')}
                </div>
              </div>` : ''}
            ${renderExtracted(res.extracted)}
          </div>
        </details>` : ''}
    </article>`;
}

function renderCrossCheck() {
  const checkedCount = Object.values(App.docs).filter(d => d?.extracted).length;
  if (checkedCount < 2) return '';
  const t = App.t;
  const data = crossState?.data;
  const loading = crossState?.loading;

  let body = '';
  if (loading) {
    body = `
      <div class="stack" style="margin-top:12px">
        <div class="skeleton" style="width:55%"></div>
        <div class="skeleton"></div>
      </div>`;
  } else if (data) {
    if (!data.mismatches?.length) {
      body = `
        <div class="note" style="background:var(--ok-bg);margin-top:12px">
          <div class="row ok-text" style="font-weight:600">${icon('check')} ${esc(t('docs.allMatch'))}</div>
          ${data.summary ? `<p class="small" style="margin:6px 0 0">${esc(data.summary)}</p>` : ''}
        </div>`;
    } else {
      body = `
        <div class="stack" style="margin-top:12px">
          ${data.summary ? `<p style="margin:0">${esc(data.summary)}</p>` : ''}
          <div class="doc-table-wrap">
            <table class="doc-table small">
              <thead><tr><th>${esc(t('docs.t.field'))}</th><th>${esc(t('docs.t.values'))}</th><th>${esc(t('docs.t.advice'))}</th></tr></thead>
              <tbody>
                ${data.mismatches.map(m => {
                  const vals = m.values || [];
                  const first = vals[0]?.value;
                  return `<tr>
                    <td class="mono">${esc(m.field)}</td>
                    <td>${vals.map(v => {
                      const diff = v.value !== first;
                      return `<div><span class="muted">${esc(v.docId)}:</span> <span class="${diff ? 'err-text' : ''}">${esc(v.value)}</span></div>`;
                    }).join('')}</td>
                    <td>${esc(m.advice)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }
  }

  return `
    <article class="card stack">
      <div class="row" style="justify-content:space-between">
        <h3 style="margin:0">${esc(t('docs.crossCheck'))}</h3>
        <button type="button" class="btn" id="cross-check-btn" ${loading ? 'disabled' : ''}>${esc(t('docs.crossCheck'))}</button>
      </div>
      ${body}
    </article>`;
}

function render() {
  if (!rootEl) return;
  const t = App.t;
  const docIds = getNeededDocs();
  const ready = docIds.filter(id => App.docs[id]?.verdict === 'ok').length;
  const pct = docIds.length ? Math.round((ready / docIds.length) * 100) : 0;

  rootEl.innerHTML = `
    <style>
      .doc-head { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
      .doc-progress { height:4px; background:var(--border); border-radius:999px; overflow:hidden; margin-top:8px; }
      .doc-progress > div { height:100%; background:var(--ok); transition:width .2s ease-out; }
      .doc-thumb { width:48px; height:48px; object-fit:cover; border-radius:6px; border:1px solid var(--border); }
      .doc-details summary { cursor:pointer; }
      .doc-ext-grid { display:grid; grid-template-columns:90px 1fr; gap:6px 12px; margin-top:8px; }
      .doc-table-wrap { overflow-x:auto; border:1px solid var(--border); border-radius:6px; }
      .doc-table { width:100%; border-collapse:collapse; text-align:left; }
      .doc-table th, .doc-table td { padding:8px 10px; border-bottom:1px solid var(--border); vertical-align:top; }
      .doc-table tr:last-child td { border-bottom:0; }
    </style>
    <div class="stack">
      <div>
        <h1>${esc(t('docs.title'))}</h1>
        <p class="muted">${esc(t('docs.sub'))}</p>
      </div>
      <div>
        <div class="row" style="justify-content:space-between">
          <span class="small mono muted">${esc(t('docs.progress', { n: ready, total: docIds.length }))}</span>
        </div>
        <div class="doc-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div style="width:${pct}%"></div>
        </div>
      </div>
      ${docIds.map(renderDocCard).join('')}
      ${renderCrossCheck()}
    </div>`;

  rootEl.querySelectorAll('[data-pick]').forEach(btn => {
    btn.onclick = () => rootEl.querySelector(`[data-file="${btn.dataset.pick}"]`)?.click();
  });
  rootEl.querySelectorAll('[data-file]').forEach(inp => {
    inp.onchange = () => {
      const file = inp.files?.[0];
      inp.value = '';
      if (file) handleUpload(inp.dataset.file, file);
    };
  });
  rootEl.querySelectorAll('[data-used-as]').forEach(sel => {
    sel.onchange = () => { usedAsMap[sel.dataset.usedAs] = sel.value; };
  });
  rootEl.querySelectorAll('[data-listen]').forEach(btn => {
    btn.onclick = () => speakText(App.docs[btn.dataset.listen]?.explanation_for_parent);
  });
  const crossBtn = rootEl.querySelector('#cross-check-btn');
  if (crossBtn) crossBtn.onclick = runCrossCheck;
}

export function openDocument(docId) {
  const card = rootEl?.querySelector(`#doc-card-${CSS.escape(docId)}`);
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export async function init(root) {
  rootEl = root;
  render();
  rulesData ||= await App.api('/api/rules');
  render();
  window.addEventListener('app:lang', render);
  window.addEventListener('app:screen', e => { if (e.detail === 'documents') render(); });
  window.addEventListener('app:reset', () => {
    checking.clear();
    for (const k of Object.keys(previews)) delete previews[k];
    for (const k of Object.keys(usedAsMap)) delete usedAsMap[k];
    crossState = null;
    render();
  });
}
