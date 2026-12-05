import { esc } from './app.js';

const App = window.App;
const SPEECH_LANG = { mr: 'mr-IN', hi: 'hi-IN', en: 'en-IN' };
const quick = () => ['chat.q1', 'chat.q2', 'chat.q3', 'chat.q4'].map(k => App.t(k));
const MIC = '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>';
const SEND = '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>';
const SPEAKER = '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>';
const svg = p => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;

let messages = [];      // [{role:'user'|'model', text, toolCalls?, greeting?}]
let speak = false;
let busy = false;

export function init(root) {
  root.innerHTML = `
    <style>
      .chat { display:flex; flex-direction:column; height: calc(100vh - 230px); min-height: 420px; }
      .chat-log { flex:1; overflow-y:auto; display:flex; flex-direction:column; gap:16px; padding: 8px 0 16px; }
      .msg-user { align-self:flex-end; max-width:85%; background:var(--bg-subtle); border:1px solid var(--border); border-radius:10px; padding:8px 12px; white-space:pre-wrap; }
      .msg-ai { max-width:92%; } .msg-ai .txt { white-space:pre-wrap; }
      .msg-ai .who { font-size:12px; color:var(--text-muted); font-weight:500; margin-bottom:2px; }
      .msg-ai .chips { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; }
      .msg-ai .chips .chip { background:var(--bg); border-color:var(--border-strong); color:var(--text); border-radius:6px; }
      .msg-ai .chips .chip .fn { color:var(--info); }
      .msg-ai .who { display:flex; align-items:center; gap:6px; }
      .msg-ai .who::before { content:"S"; width:18px; height:18px; display:inline-grid; place-items:center; border-radius:5px; background:var(--accent); color:var(--accent-fg); font:600 10px "Geist Mono", monospace; }
      .chat-log > :last-child { animation: enter .25s ease-out; }
      .chat-empty { margin:auto 0 0; display:grid; gap:12px; padding:16px; border:1px dashed var(--border-strong); border-radius:10px; background:var(--bg-subtle); }
      .chat-empty .sugs { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
      .chat-empty .sug { all:unset; cursor:pointer; padding:10px 12px; border:1px solid var(--border); border-radius:8px; background:var(--surface); font-size:14px; transition:border-color .15s ease-out; }
      .chat-empty .sug:hover { border-color:var(--border-strong); }
      .chat-empty .sug:focus-visible { outline:2px solid var(--focus); }
      @media (max-width: 767px) { .chat-empty .sugs { grid-template-columns:1fr; } }
      .msg-ai pre { font: 12px/1.5 "Geist Mono", monospace; background:var(--bg-subtle); border:1px solid var(--border); border-radius:6px; padding:8px; overflow:auto; max-height:220px; white-space:pre-wrap; margin:6px 0 0; }
      .chat-bar { display:flex; gap:8px; border-top:1px solid var(--border); padding-top:12px; }
      .chat-bar .input { flex:1; }
      .chat-bar .icon-btn { width:40px; height:40px; }
      .quick { display:flex; gap:6px; overflow-x:auto; padding-top:8px; }
      .quick .chip { font-family: inherit; white-space:nowrap; } .quick[hidden] { display:none; }
      .dots span { display:inline-block; width:6px; height:6px; border-radius:50%; background:var(--text-faint); margin-right:4px; animation: blink 1s infinite; }
      .dots span:nth-child(2) { animation-delay:.2s } .dots span:nth-child(3) { animation-delay:.4s }
      @keyframes blink { 50% { opacity:.2 } }
      .listening { color: var(--err) !important; border-color: var(--err) !important; animation: blink 1s infinite; }
      .icon-btn[aria-pressed="true"] { background: var(--bg-subtle); border-color: var(--border-strong); }
      @media (max-width: 767px) { .chat { height: calc(100vh - 200px); } .chat-bar .icon-btn { width:44px; height:44px; } }
    </style>
    <div class="chat">
      <div class="row" style="justify-content:space-between">
        <h2 id="chat-title" style="margin:0"></h2>
        <button class="icon-btn" id="chat-speaker" aria-pressed="false">${svg(SPEAKER)}</button>
      </div>
      <div class="chat-log" id="chat-log" aria-live="polite"></div>
      <form class="chat-bar" id="chat-form">
        <input class="input" id="chat-input" autocomplete="off">
        <button type="button" class="icon-btn" id="chat-mic">${svg(MIC)}</button>
        <button type="submit" class="btn" id="chat-send" aria-label="${esc(App.t('chat.send'))}">${svg(SEND)}</button>
      </form>
      <div class="quick" id="chat-quick"></div>
    </div>`;
  const $ = s => root.querySelector(s);
  const log = $('#chat-log'), input = $('#chat-input');

  function paintLabels() {
    $('#chat-title').textContent = App.t('chat.title');
    input.placeholder = App.t('chat.placeholder');
    $('#chat-mic').setAttribute('aria-label', App.t('chat.mic'));
    $('#chat-speaker').setAttribute('aria-label', App.t('chat.speaker'));
    $('#chat-speaker').title = App.t('chat.speaker');
    $('#chat-quick').innerHTML = quick().map(q => `<button type="button" class="chip">${esc(q)}</button>`).join('');
  }

  function paint() {
    log.innerHTML = messages.map((m, i) => m.role === 'user'
      ? `<div class="msg-user">${esc(m.text)}</div>`
      : `<div class="msg-ai"><div class="who">${esc(App.t('chat.saathi'))}</div>
          ${m.toolCalls?.length ? `<div class="chips">${m.toolCalls.map((c, j) => `<button class="chip" data-tc="${i}-${j}" aria-expanded="false"><span class="fn">fn</span> ${esc(c.name)} <span class="ok-text">✓</span></button>`).join('')}</div><div data-tc-box="${i}"></div>` : ''}
          <div class="txt">${esc(m.text)}</div></div>`).join('')
      + (busy ? `<div class="msg-ai"><div class="who">${esc(App.t('chat.saathi'))}</div><div class="dots" aria-label="${esc(App.t('chat.thinking'))}"><span></span><span></span><span></span></div></div>` : '')
      + (messages.length === 1 && !busy ? `<div class="chat-empty"><div class="small muted">${esc(App.t('chat.emptyHint'))}</div><div class="sugs">${quick().map(q => `<button type="button" class="sug" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>` : '');
    log.scrollTop = log.scrollHeight;
    root.querySelector("#chat-quick").hidden = messages.length === 1;
  }

  log.onclick = e => {
    const sug = e.target.closest('[data-q]');
    if (sug) return send(sug.dataset.q);
    const chip = e.target.closest('[data-tc]');
    if (!chip) return;
    const [i, j] = chip.dataset.tc.split('-').map(Number);
    const box = log.querySelector(`[data-tc-box="${i}"]`);
    const open = chip.getAttribute('aria-expanded') === 'true';
    log.querySelectorAll(`[data-tc^="${i}-"]`).forEach(c => c.setAttribute('aria-expanded', 'false'));
    const c = messages[i].toolCalls[j];
    box.innerHTML = open ? '' : `<pre>${esc(JSON.stringify({ args: c.args, result: c.result }, null, 2))}</pre>`;
    chip.setAttribute('aria-expanded', String(!open));
  };

  function greet() {
    messages = [{ role: 'model', text: App.t('chat.greeting'), greeting: true }];
    paint();
  }

  async function send(text) {
    text = text.trim();
    if (!text || busy) return;
    messages.push({ role: 'user', text });
    input.value = '';
    busy = true; paint();
    const data = await App.api('/api/chat', {
      messages: messages.filter(m => !m.greeting).map(({ role, text }) => ({ role, text })),
      family: App.family, lang: App.lang,
    });
    busy = false;
    if (!data) { messages.pop(); input.value = text; paint(); return; }   // keep text so the parent can resend
    messages.push({ role: 'model', text: data.reply, toolCalls: data.toolCalls });
    if (data.family) Object.assign(App.family, data.family);
    paint();
    say(data.reply);
    handleAction(data);
  }

  function handleAction({ action, toolCalls = [] }) {
    if (toolCalls.some(c => c.name === 'check_eligibility')) {
      const r = toolCalls.findLast(c => c.name === 'check_eligibility').result;
      if (r?.checks) App.eligibility = r;
    }
    if (!action) return;
    setTimeout(() => {
      if (action.type === 'open_document') {
        App.go('documents');
        App.modules.documents?.openDocument?.(action.docId);
      } else if (action.type === 'open_map') {
        App.go('map');
        if (action.home) App.modules.map?.showHome?.(action.home.lat, action.home.lng);
      }
    }, 1200);
  }

  // Read aloud: Marathi voice, else Hindi, else silent.
  function say(text) {
    if (!speak || !('speechSynthesis' in window)) return;
    const voices = speechSynthesis.getVoices();
    const want = SPEECH_LANG[App.lang];
    const voice = voices.find(v => v.lang === want) || (App.lang === 'mr' && voices.find(v => v.lang === 'hi-IN')) || (App.lang === 'en' && voices.find(v => v.lang.startsWith('en')));
    if (!voice) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang;
    speechSynthesis.speak(u);
  }
  $('#chat-speaker').onclick = e => {
    speak = !speak;
    e.currentTarget.setAttribute('aria-pressed', String(speak));
    if (!speak) window.speechSynthesis?.cancel();
  };
  if (!('speechSynthesis' in window)) $('#chat-speaker').hidden = true;

  // Voice input
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('#chat-mic');
  if (!Rec) mic.hidden = true;
  else {
    let rec;
    mic.onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new Rec();
      rec.lang = SPEECH_LANG[App.lang];
      rec.interimResults = false;
      rec.onresult = e => send(e.results[0][0].transcript);
      rec.onerror = () => App.toast(App.t('error.network'), 'warn');
      rec.onend = () => { rec = null; mic.classList.remove('listening'); };
      mic.classList.add('listening');
      rec.start();
    };
  }

  $('#chat-form').onsubmit = e => { e.preventDefault(); send(input.value); };
  $('#chat-quick').onclick = e => { if (e.target.matches('.chip')) send(e.target.textContent); };
  window.addEventListener('app:lang', () => { paintLabels(); if (messages.length === 1) greet(); else paint(); });
  window.addEventListener('app:reset', greet);
  window.addEventListener('app:screen', e => { if (e.detail === 'chat') setTimeout(() => input.focus(), 50); });
  paintLabels();
  greet();
}
