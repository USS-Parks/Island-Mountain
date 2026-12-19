/* ============================================================
   Island Mountain: AI chat widget (vanilla, drop-in)
   No framework. Self-injects scoped styles. Lazy-builds the panel
   on first open so it never sits in the critical render path.

   Config (optional), set before this script loads:
     window.IM_CHAT_CONFIG = { apiBase: "https://your-worker.example.workers.dev" };
   On localhost the widget auto-targets http://localhost:8787.
   ============================================================ */
(function () {
  'use strict';
  if (window.__imChatLoaded) return;
  window.__imChatLoaded = true;

  // --- Config ---------------------------------------------------------------
  var CFG = window.IM_CHAT_CONFIG || {};
  var responsive = document.currentScript && document.currentScript.hasAttribute('data-responsive');
  var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API_BASE =
    CFG.apiBase ||
    (isLocal ? 'http://localhost:8787' : 'https://island-mountain-funnel.basho-parks.workers.dev');
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --- Tracking -------------------------------------------------------------
  // Standard funnel events: chat_open, chat_first_message (client) +
  // qualify_started, generate_lead, voice_session (server-side MP).
  function track(event, params) {
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', event, Object.assign({}, attrParams(), params || {}));
      }
    } catch (e) {}
  }
  function attrParams() {
    return {
      utm_source: META.utm_source || '',
      utm_medium: META.utm_medium || '',
      utm_campaign: META.utm_campaign || '',
      landing_page: META.landing_page || '',
    };
  }

  // --- Attribution captured once at load ------------------------------------
  function captureMeta() {
    var q = new URLSearchParams(location.search);
    return {
      utm_source: q.get('utm_source') || undefined,
      utm_medium: q.get('utm_medium') || undefined,
      utm_campaign: q.get('utm_campaign') || undefined,
      landing_page: location.pathname,
      referrer: document.referrer || undefined,
    };
  }
  var META = captureMeta();

  // --- Session id (per tab) -------------------------------------------------
  function getSessionId() { try { return sessionStorage.getItem('bw_chat_sid') || ''; } catch (e) { return ''; } }
  function setSessionId(id) { try { sessionStorage.setItem('bw_chat_sid', id); } catch (e) {} }

  // --- Visible conversation log (persists across same-tab page navigations) --
  var MAX_LOG = 60;
  function loadLog() {
    try { return JSON.parse(sessionStorage.getItem('bw_chat_log') || '[]') || []; } catch (e) { return []; }
  }
  function saveLog() {
    try {
      if (chatLog.length > MAX_LOG) chatLog = chatLog.slice(-MAX_LOG);
      sessionStorage.setItem('bw_chat_log', JSON.stringify(chatLog));
    } catch (e) {}
  }
  function logMsg(who, text) { chatLog.push({ who: who, text: text }); saveLog(); }
  var chatLog = loadLog();

  var GREETING = 'Sorry there’s an AI in the middle. I’m here to screen out bots and NPCs so you can reach Basho. How can I help?';

  // Remember whether the panel is open, so it stays open across page changes.
  function setOpenFlag(v) { try { sessionStorage.setItem('bw_chat_open', v ? '1' : '0'); } catch (e) {} }
  function isOpenFlag() { try { return sessionStorage.getItem('bw_chat_open') === '1'; } catch (e) { return false; } }

  // --- Styles ---------------------------------------------------------------
  var CSS = [
    '.imchat-root,.imchat-slot{--c:var(--copper,#f59e0b);--cd:var(--copper-deep,#d97706);--bg:var(--primary-dark,#0f172a);--bg2:var(--secondary-dark,#1e293b);--bd:rgba(148,163,184,.18);--tx:var(--text-light,#f1f5f9);--mut:var(--text-muted,#94a3b8);font-family:inherit;}',
    '.imchat-launch{position:fixed;right:20px;bottom:20px;z-index:2147483000;display:flex;align-items:center;gap:10px;padding:12px 18px;border:none;border-radius:999px;cursor:pointer;color:#0f172a;font-weight:700;font-size:15px;background:linear-gradient(135deg,var(--c),var(--cd));box-shadow:0 6px 20px rgba(245,158,11,.35);transition:transform .2s ease,box-shadow .2s ease;}',
    '.imchat-launch:hover{transform:translateY(-2px);box-shadow:0 10px 28px rgba(245,158,11,.45);}',
    '.imchat-launch:focus-visible{outline:3px solid #fff;outline-offset:2px;}',
    '.imchat-launch svg{width:20px;height:20px;}',
    '.imchat-panel{position:fixed;right:20px;bottom:20px;z-index:2147483001;width:380px;max-width:calc(100vw - 32px);height:560px;max-height:calc(100vh - 40px);display:none;flex-direction:column;background:var(--bg);color:var(--tx);border:1px solid var(--bd);border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.5);}',
    '.imchat-panel.imchat-open{display:flex;animation:imchat-pop .18s ease;}',
    '@keyframes imchat-pop{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:none;}}',
    '.imchat-reduced .imchat-panel.imchat-open{animation:none;}',
    '.imchat-head{display:flex;align-items:center;gap:10px;padding:14px 16px;background:linear-gradient(135deg,rgba(245,158,11,.16),rgba(217,119,6,.06));border-bottom:1px solid var(--bd);}',
    '.imchat-head .imchat-dot{width:9px;height:9px;border-radius:50%;background:#22c55e;box-shadow:0 0 8px #22c55e;}',
    '.imchat-head h3{margin:0;font-size:15px;font-weight:700;color:var(--tx);}',
    '.imchat-head p{margin:1px 0 0;font-size:12px;color:var(--mut);}',
    '.imchat-x{margin-left:auto;background:none;border:none;color:var(--mut);font-size:22px;line-height:1;cursor:pointer;padding:4px 8px;border-radius:8px;}',
    '.imchat-x:hover{color:var(--tx);background:rgba(255,255,255,.06);}',
    '.imchat-x:focus-visible{outline:2px solid var(--c);}',
    '.imchat-msgs{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;scroll-behavior:smooth;}',
    '.imchat-msg{max-width:85%;padding:10px 13px;border-radius:14px;font-size:14px;line-height:1.5;white-space:pre-wrap;word-wrap:break-word;}',
    '.imchat-bot{align-self:flex-start;background:var(--bg2);border:1px solid var(--bd);border-bottom-left-radius:4px;}',
    '.imchat-user{align-self:flex-end;background:linear-gradient(135deg,var(--c),var(--cd));color:#0f172a;border-bottom-right-radius:4px;font-weight:500;}',
    '.imchat-typing{align-self:flex-start;display:flex;gap:4px;padding:12px 14px;}',
    '.imchat-typing span{width:7px;height:7px;border-radius:50%;background:var(--mut);animation:imchat-bounce 1.2s infinite;}',
    '.imchat-typing span:nth-child(2){animation-delay:.2s;}.imchat-typing span:nth-child(3){animation-delay:.4s;}',
    '@keyframes imchat-bounce{0%,60%,100%{transform:translateY(0);opacity:.5;}30%{transform:translateY(-5px);opacity:1;}}',
    '.imchat-foot{padding:12px;border-top:1px solid var(--bd);}',
    '.imchat-inrow{display:flex;gap:8px;align-items:flex-end;}',
    '.imchat-in{flex:1;resize:none;max-height:96px;min-height:42px;padding:10px 12px;border-radius:12px;border:1px solid var(--bd);background:var(--bg2);color:var(--tx);font-family:inherit;font-size:14px;line-height:1.4;}',
    '.imchat-in:focus{outline:none;border-color:var(--c);}',
    '.imchat-in::placeholder{color:var(--mut);}',
    '.imchat-send{flex:none;width:42px;height:42px;border:none;border-radius:12px;cursor:pointer;color:#0f172a;background:linear-gradient(135deg,var(--c),var(--cd));display:flex;align-items:center;justify-content:center;}',
    '.imchat-send:disabled{opacity:.5;cursor:not-allowed;}',
    '.imchat-send:focus-visible{outline:3px solid #fff;outline-offset:1px;}',
    '.imchat-send svg{width:18px;height:18px;}',
    '.imchat-note{margin:8px 2px 0;font-size:11px;color:var(--mut);text-align:center;}.imchat-note a{color:inherit;white-space:nowrap;}',
    '.imchat-voice{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin-bottom:8px;padding:9px 12px;border-radius:12px;cursor:pointer;font-weight:600;font-size:13px;color:var(--c);background:transparent;border:1px solid var(--bd);}',
    '.imchat-voice:hover{border-color:var(--c);}',
    '.imchat-voice:focus-visible{outline:2px solid var(--c);}',
    '.imchat-voice[data-state="incall"]{color:#22c55e;border-color:#22c55e;}',
    '.imchat-actions{display:flex;flex-wrap:wrap;gap:8px;flex-shrink:0;}',
    '.imchat-actions button,.imchat-actions a{font:600 14px/1.3 Inter,system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;min-height:44px;padding:9px 12px;text-decoration:none;text-align:left;border-radius:12px;color:#ffc05c;background:var(--bg2);border:1px solid #d68a22;}',
    '.imchat-actions :is(button,a):hover{background:#fbb034;color:#0f172a;}.imchat-actions :focus-visible{outline:2px solid #fff;outline-offset:2px;}',
    '.imchat-msgs>*{flex-shrink:0;}.imchat-note a{text-decoration:underline;text-underline-offset:2px;}',
    '.imchat-hidden{display:none!important;}',
  ].join('');

  if (responsive) CSS += [
    '.imchat-slot{display:flex;flex:1;align-items:center;justify-content:center;container:imchat / inline-size;}',
    '.imchat-slot .imchat-launch{position:static;z-index:auto;min-width:44px;min-height:44px;white-space:nowrap;padding:12px;box-shadow:none;transform:none;}',
    '.imchat-slot .imchat-launch span{display:none;}',
    '@container imchat (min-width:204px){.imchat-slot .imchat-launch{padding:12px 18px;}.imchat-slot .imchat-launch span{display:inline;}}',
    '@media(max-width:1320px){.imchat-slot{justify-content:flex-end;padding-right:8px;}body:has(.mobile-sidebar.open) .imchat-slot{visibility:hidden;}}',
    '@media(max-width:520px){.navbar .site-identity{max-width:calc(100% - 104px);white-space:normal;}}',
    '@media(max-width:360px){.navbar .site-identity .site-emblem{width:48px;height:48px;}}',
    '.imchat-panel{bottom:calc(12px + var(--chat-inset,0px));right:max(16px,env(safe-area-inset-right));max-height:calc(var(--chat-height,100dvh) - 24px);}',
    '.imchat-in{min-width:0;font-size:16px;}',
    '@media(max-height:420px){.imchat-head,.imchat-foot{padding:8px 12px;}.imchat-msgs{padding:6px 12px;}}'
  ].join('');

  // Keep the open panel above the on-screen keyboard.
  var viewport = responsive && window.visualViewport;
  function fitPanel() {
    root.style.setProperty('--chat-height', viewport.height + 'px');
    root.style.setProperty('--chat-inset', Math.max(0, innerHeight - viewport.height - viewport.offsetTop) + 'px');
  }

  function injectStyles() {
    if (document.getElementById('imchat-styles')) return;
    var s = document.createElement('style');
    s.id = 'imchat-styles';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // --- DOM refs ---
  var root, launcher, panel, msgsEl, inputEl, sendBtn, builtPanel = false, isOpen = false, busy = false;

  var CHAT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  var SEND_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';

  function init() {
    if (root) return;
    injectStyles();
    root = document.createElement('div');
    root.className = 'imchat-root' + (REDUCED ? ' imchat-reduced' : '');
    launcher = document.createElement('button');
    launcher.className = 'imchat-launch';
    launcher.type = 'button';
    launcher.setAttribute('aria-label', 'Open Island Mountain automated chat');
    launcher.innerHTML = CHAT_ICON + '<span>Automated chat</span>';
    launcher.addEventListener('click', function () { openPanel(); });
    // The button stays in the navbar. Keep the fixed panel outside its blur filter.
    var brand = responsive && document.querySelector('.navbar .site-identity');
    if (brand) {
      var slot = document.createElement('div');
      slot.className = 'imchat-slot';
      slot.appendChild(launcher);
      brand.after(slot);
    } else {
      root.appendChild(launcher);
    }
    document.body.appendChild(root);
    // Stay open across page changes: if it was open on the previous page, reopen.
    if (isOpenFlag()) openPanel(true);
  }

  function buildPanel() {
    if (builtPanel) return;
    builtPanel = true;
    panel = document.createElement('div');
    panel.className = 'imchat-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Island Mountain automated chat');
    panel.innerHTML =
      '<div class="imchat-head">' +
        '<span class="imchat-dot" aria-hidden="true"></span>' +
        '<div><h3>Island Mountain</h3><p>Broadwing EOC · AI assistant</p></div>' +
        '<button class="imchat-x" type="button" aria-label="Close chat">&times;</button>' +
      '</div>' +
      '<div class="imchat-msgs" role="log" aria-live="polite" aria-atomic="false"></div>' +
      '<div class="imchat-foot">' +
        voiceButtonHtml() +
        '<div class="imchat-inrow">' +
          '<textarea class="imchat-in" rows="1" placeholder="Ask about Broadwing…" aria-label="Type your message"></textarea>' +
          '<button class="imchat-send" type="button" aria-label="Send message">' + SEND_ICON + '</button>' +
        '</div>' +
        '<p class="imchat-note"><a href="tel:+18016091130">Call Basho</a> · <a href="sms:+18016091130">Text Basho</a> · 801-609-1130</p>' +
      '</div>';
    root.appendChild(panel);
    msgsEl = panel.querySelector('.imchat-msgs');
    inputEl = panel.querySelector('.imchat-in');
    sendBtn = panel.querySelector('.imchat-send');
    wireVoiceButton(panel);

    panel.querySelector('.imchat-x').addEventListener('click', closePanel);
    sendBtn.addEventListener('click', send);
    inputEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
    });
    inputEl.addEventListener('input', autoGrow);
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePanel(); });

    // Re-draw the prior conversation (carries across same-tab page navigations),
    // or show the greeting on a fresh session.
    if (chatLog.length) {
      chatLog.forEach(function (m) { addMsg(m.text, m.who); });
    } else {
      addMsg(GREETING, 'bot');
      logMsg('bot', GREETING);
    }
    showActions(restoredAction());
    // Reconcile with the server's stored conversation; this recovers a reply
    // that finished server-side after the visitor changed pages mid-response.
    syncHistory();
  }

  // Pull the authoritative conversation from the Worker and re-render it.
  function renderConversation(serverMsgs) {
    msgsEl.innerHTML = '';
    addMsg(GREETING, 'bot');
    chatLog = [{ who: 'bot', text: GREETING }];
    serverMsgs.forEach(function (m) {
      var who = m.role === 'user' ? 'user' : 'bot';
      if (!m.content) return;
      addMsg(m.content, who);
      chatLog.push({ who: who, text: m.content });
    });
    saveLog();
    showActions(restoredAction());
    scrollDown();
  }
  function syncHistory() {
    var sid = getSessionId();
    if (!sid) return;
    fetch(API_BASE + '/api/history?sessionId=' + encodeURIComponent(sid))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var msgs = (j && j.data && j.data.messages) || [];
        if (msgs.length && !busy) renderConversation(msgs);
      })
      .catch(function () {});
  }

  // --- Voice (Vapi): in-page web call (no third-party tab) -----------------
  // No identifiers ship in this file: voice config comes from
  // window.IM_CHAT_CONFIG.voice or is fetched at runtime from the funnel Worker.
  var VOICE = CFG.voice || {};
  var voiceFetched = false;
  function fetchVoiceConfig() {
    if (voiceFetched || VOICE.phone || (VOICE.vapiPublicKey && VOICE.vapiAssistantId)) return;
    voiceFetched = true;
    fetch(API_BASE + '/api/voice-config')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var v = (j && j.data) || {};
        if (v.vapiPublicKey && v.vapiAssistantId) { VOICE = v; injectVoiceButton(); }
      })
      .catch(function () {});
  }
  function injectVoiceButton() {
    if (!builtPanel) return;
    if (panel.querySelector('.imchat-voice')) return;
    var foot = panel.querySelector('.imchat-foot');
    var html = voiceButtonHtml();
    if (!foot || !html) return;
    foot.insertAdjacentHTML('afterbegin', html);
    wireVoiceButton(panel);
  }
  function voiceButtonHtml() {
    if (!VOICE || (!VOICE.phone && !(VOICE.vapiPublicKey && VOICE.vapiAssistantId))) return '';
    return '<button class="imchat-voice" type="button" aria-label="Use the Broadwing AI voice assistant">Use AI voice</button>';
  }
  var vapi = null;
  function wireVoiceButton(p) {
    var btn = p.querySelector('.imchat-voice');
    if (!btn) return;
    btn.addEventListener('click', function () {
      if (VOICE.vapiPublicKey && VOICE.vapiAssistantId) startWebCall(btn);
      else if (VOICE.phone) { track('voice_call_click', { mode: 'tel' }); location.href = 'tel:' + VOICE.phone; }
    });
  }
  function startWebCall(btn) {
    if (vapi) { try { vapi.stop(); } catch (e) {} vapi = null; btn.textContent = 'Use AI voice'; btn.removeAttribute('data-state'); return; }
    btn.textContent = 'Connecting…';
    addBot('Connecting to the Broadwing EOC AI assistant. To reach Basho directly, use Call Basho or Text Basho below.');
    track('voice_session', { mode: 'web' });
    import('https://esm.sh/@vapi-ai/web@2').then(function (mod) {
      var Vapi = mod.default || mod;
      vapi = new Vapi(VOICE.vapiPublicKey);
      vapi.on('call-start', function () { btn.textContent = '● In call, tap to end'; btn.setAttribute('data-state', 'incall'); });
      vapi.on('call-end', function () { btn.textContent = 'Use AI voice'; btn.removeAttribute('data-state'); vapi = null; });
      vapi.on('error', function () { btn.textContent = 'Use AI voice'; btn.removeAttribute('data-state'); addBot(fallbackText()); vapi = null; });
      return vapi.start(VOICE.vapiAssistantId);
    }).catch(function () {
      vapi = null;
      btn.textContent = 'Use AI voice';
      addBot('I couldn’t start the voice call. Please call 801-609-1130 instead.');
    });
  }

  function autoGrow() {
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight, 96) + 'px';
  }

  function openPanel(auto) {
    buildPanel();
    // Voice is only available in the panel, including when a saved session reopens.
    fetchVoiceConfig();
    launcher.classList.add('imchat-hidden');
    isOpen = true;
    if (viewport) {
      fitPanel();
      viewport.addEventListener('resize', fitPanel);
      viewport.addEventListener('scroll', fitPanel);
    }
    setOpenFlag(true);
    panel.classList.add('imchat-open');
    // Let phone visitors see the handoff choices before the keyboard comes up.
    if (!window.matchMedia('(pointer: coarse)').matches) {
      setTimeout(function () { if (isOpen) inputEl.focus({ preventScroll: true }); }, REDUCED ? 0 : 220);
    }
    if (auto !== true) track('chat_open', { page: location.pathname });
  }

  function closePanel() {
    isOpen = false;
    if (viewport) {
      viewport.removeEventListener('resize', fitPanel);
      viewport.removeEventListener('scroll', fitPanel);
    }
    setOpenFlag(false);
    panel.classList.remove('imchat-open');
    var done = function () {
      if (isOpen) return;
      launcher.classList.remove('imchat-hidden');
      try { launcher.focus(); } catch (e) {}
    };
    if (REDUCED) done(); else setTimeout(done, 220);
  }

  // --- Messages ---
  function addMsg(text, who) {
    var el = document.createElement('div');
    el.className = 'imchat-msg ' + (who === 'user' ? 'imchat-user' : 'imchat-bot');
    el.textContent = text;
    msgsEl.appendChild(el);
    scrollDown();
    return el;
  }
  function addBot(t) { return addMsg(t, 'bot'); }
  function scrollDown() { msgsEl.scrollTop = msgsEl.scrollHeight; }

  function restoredAction() {
    var last = chatLog[chatLog.length - 1];
    if (last && last.who === 'bot') {
      if (/^You can call or text Basho/.test(last.text)) return 'direct';
      if (/^Basho can walk you through/.test(last.text)) return 'demo';
      if (/^We don’t accept automated pitches/.test(last.text)) return 'none';
    }
    return 'both';
  }
  // Only render local, known actions. The assistant never supplies a destination.
  function showActions(mode) {
    var old = msgsEl.querySelector('.imchat-actions');
    if (old) old.remove();
    if (mode === 'none') return;
    var group = document.createElement('div');
    group.className = 'imchat-actions';
    function choose(label, path) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', function () {
        if (busy) return;
        inputEl.value = path;
        send();
      });
      group.appendChild(button);
    }
    function link(label, href, prefill) {
      var a = document.createElement('a');
      a.href = href;
      a.textContent = label;
      a.addEventListener('click', function (event) {
        if (href.indexOf('/contact.html') === 0) {
          if (prefill) {
            try {
              sessionStorage.setItem('bw_contact_once', JSON.stringify({ value: prefill, intent: mode === 'demo' ? 'demo' : 'callback', ts: Date.now() }));
            } catch (e) {}
            // Reload even when the visitor is already on the matching form.
            if (location.pathname === '/contact.html') {
              event.preventDefault();
              history.replaceState(null, '', url);
              location.reload();
            }
          }
          closePanel();
        }
      });
      group.appendChild(a);
    }
    function formLink(isDemo) {
      var url = isDemo ? '/contact.html#demo' : '/contact.html#callback';
      link(isDemo ? 'Request a demo' : 'Request a callback', url);
      var pattern = isDemo ? /[^\s<>@,]+@[^\s<>@,]+\.[a-z]{2,}/i : /\+?\d[\d ().-]{6,}\d/;
      var earlier = chatLog.slice().reverse().find(function (m) { return m.who === 'user' && pattern.test(m.text); });
      if (earlier) link(isDemo ? 'Use my email on the form' : 'Use my number on the form', url, earlier.text.match(pattern)[0]);
    }
    if (mode === 'direct') {
      link('Call Basho', 'tel:+18016091130');
      link('Text Basho', 'sms:+18016091130');
      formLink(false);
    } else if (mode === 'demo') {
      formLink(true);
      choose('Talk to Basho', 'Talk to Basho');
    } else {
      choose('Talk to Basho', 'Talk to Basho');
      choose('Request a Broadwing EOC demo', 'Request a Broadwing EOC demo');
    }
    msgsEl.appendChild(group);
    scrollDown();
  }

  function showTyping() {
    var t = document.createElement('div');
    t.className = 'imchat-typing';
    t.innerHTML = '<span></span><span></span><span></span>';
    msgsEl.appendChild(t);
    scrollDown();
    return t;
  }

  var firstMessageSent = false;
  function send() {
    if (busy) return;
    var text = (inputEl.value || '').trim();
    if (!text) return;
    inputEl.value = '';
    autoGrow();
    showActions('none');
    addMsg(text, 'user');
    logMsg('user', text);
    if (!firstMessageSent) { firstMessageSent = true; track('chat_first_message', { page: location.pathname }); }
    streamReply(text);
  }

  function payload(text) {
    var body = { message: text };
    var sid = getSessionId();
    if (sid) body.sessionId = sid;
    else body.meta = META; // only on first message of a session
    return body;
  }

  function streamReply(text) {
    busy = true; sendBtn.disabled = true;
    var typing = showTyping();
    var bubble = null;
    function ensureBubble() { if (!bubble) { if (typing && typing.parentNode) typing.remove(); bubble = addBot(''); } return bubble; }

    var headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    // Optional Cloudflare Turnstile: if the page sets a token, pass it through.
    if (window.IM_TURNSTILE_TOKEN) headers['X-Turnstile-Token'] = window.IM_TURNSTILE_TOKEN;
    fetch(API_BASE + '/api/chat', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload(text)),
    })
      .then(function (res) {
        var ctype = res.headers.get('Content-Type') || '';
        if (ctype.indexOf('text/event-stream') === -1) {
          return res.json().then(function (j) {
            var d = (j && j.data) || {};
            if (d.sessionId) setSessionId(d.sessionId);
            ensureBubble().textContent = d.reply || fallbackText();
            scrollDown();
            ensureBubble().dataset.action = d.action || 'both';
          });
        }
        return readSSE(res, ensureBubble);
      })
      .catch(function () {
        ensureBubble().textContent = fallbackText();
        scrollDown();
      })
      .finally(function () {
        if (typing && typing.parentNode) typing.remove();
        if (bubble && bubble.textContent) logMsg('bot', bubble.textContent);
        busy = false; sendBtn.disabled = false;
        showActions(bubble && bubble.dataset.action);
        if (isOpen && !window.matchMedia('(pointer: coarse)').matches) inputEl.focus({ preventScroll: true });
      });
  }

  function readSSE(res, ensureBubble) {
    var reader = res.body.getReader();
    var dec = new TextDecoder();
    var buf = '';
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) return;
        buf += dec.decode(r.value, { stream: true });
        var parts = buf.split('\n\n');
        buf = parts.pop();
        parts.forEach(function (chunk) {
          var line = chunk.split('\n').find(function (l) { return l.indexOf('data:') === 0; });
          if (!line) return;
          var evt;
          try { evt = JSON.parse(line.slice(5).trim()); } catch (e) { return; }
          if (evt.type === 'meta' && evt.sessionId) setSessionId(evt.sessionId);
          else if (evt.type === 'text') { ensureBubble().textContent += evt.text; scrollDown(); }
          else if (evt.type === 'done') ensureBubble().dataset.action = evt.action || 'both';
        });
        return pump();
      });
    }
    return pump();
  }

  function fallbackText() {
    return "I'm having a little trouble connecting right now. You can reach Basho directly at 801-609-1130 or basho@islandmountain.io.";
  }

  // Public API: let on-page CTAs open the chat.
  window.imChatOpen = function () { if (!root) init(); openPanel(); };

  // --- Deferred init: never block first paint --------------------------------
  // Hold the launcher until the opening intro animation has finished. The intro
  // controller (hero-cinematic.js) adds `intro-done` to <html> when the video
  // ends, is skipped, was already seen this session, or reduced-motion is on.
  // Pages without the intro (everything but the homepage) start immediately.
  function startWidget() {
    if (document.body) init();
    else document.addEventListener('DOMContentLoaded', init, { once: true });
  }
  function boot() {
    var de = document.documentElement;
    var hasIntro = !!document.getElementById('aurora-intro');
    if (!hasIntro || de.classList.contains('intro-done')) { startWidget(); return; }
    var started = false;
    function go() { if (started) return; started = true; startWidget(); }
    try {
      var mo = new MutationObserver(function () {
        if (de.classList.contains('intro-done')) { mo.disconnect(); go(); }
      });
      mo.observe(de, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
    // Failsafe: never leave the launcher hidden if intro-done never arrives.
    setTimeout(go, 12000);
  }
  if ('requestIdleCallback' in window) requestIdleCallback(boot, { timeout: 3000 });
  else setTimeout(boot, 1200);
})();

// First-touch campaign attribution: persist utm_* from the entry URL for 90 days
// so the worksheet and contact forms can attribute a later conversion to the
// post that brought the reader in (utm_content=pNN). First touch wins.
(function () {
  try {
    var KEY = 'im_attr';
    var TTL = 7776000000; // 90 days
    var q = new URLSearchParams(location.search);
    if (!(q.get('utm_source') || q.get('utm_medium') || q.get('utm_campaign') || q.get('utm_content'))) return;
    var prev = null;
    try { prev = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    if (prev && prev.ts && (Date.now() - prev.ts) < TTL) return;
    localStorage.setItem(KEY, JSON.stringify({
      utm_source: q.get('utm_source') || '',
      utm_medium: q.get('utm_medium') || '',
      utm_campaign: q.get('utm_campaign') || '',
      utm_content: q.get('utm_content') || '',
      landing_page: location.pathname + location.search,
      referrer: document.referrer || '',
      ts: Date.now()
    }));
  } catch (e) {}
})();
