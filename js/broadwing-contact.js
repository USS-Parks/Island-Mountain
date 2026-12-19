(function () {
  'use strict';
  var intake = document.getElementById('bw-intake');
  var form = document.getElementById('contact-form');
  var title = document.getElementById('request-title');
  var intro = document.getElementById('request-intro');
  var submit = form.querySelector('[type=submit]');
  var error = document.getElementById('request-error');
  var success = document.getElementById('request-ok');
  var buttons = intake.querySelectorAll('[data-intent]');
  var api = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? 'http://localhost:8787' : 'https://island-mountain-funnel.basho-parks.workers.dev';
  var intent, busy = false;
  var demoTitle = title.textContent, demoIntro = intro.textContent;

  function show(mode) {
    if (busy) return;
    intent = mode;
    var demo = mode === 'demo';
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.intent === mode)); });
    form.querySelectorAll('[data-fields]').forEach(function (group) {
      group.hidden = group.dataset.fields !== mode;
      group.querySelectorAll('input, textarea').forEach(function (field) { field.disabled = group.hidden; });
    });
    title.textContent = demo ? demoTitle : 'Request a call from Basho';
    intro.textContent = demo ? demoIntro : 'Leave your name and number. Basho will call you personally.';
    submit.textContent = demo ? 'Request a demo' : 'Ask Basho to call me';
    error.hidden = success.hidden = true;
    form.hidden = intro.hidden = false;
    intake.hidden = false;
  }
  function fromLink() {
    var hash = location.hash;
    var selected = hash === '#callback' ? 'callback' : 'demo';
    show(selected);
    if (/^#(callback|demo|claim-slot|request)$/.test(hash)) {
      document.getElementById('request').scrollIntoView({ block: 'start' });
    }
  }
  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      if (busy || (button.dataset.intent === intent && success.hidden)) return;
      show(button.dataset.intent);
      history.replaceState(null, '', '#' + intent);
    });
  });
  var phone = form.elements.phone;
  phone.addEventListener('input', function () { phone.setCustomValidity(''); });
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (busy) return;
    if (intent === 'callback' && (!/^\+?[\d ().-]+$/.test(phone.value.trim()) || !/^\d{7,15}$/.test(phone.value.replace(/\D/g, '')))) {
      phone.setCustomValidity('Enter a phone number with area code.');
      phone.reportValidity();
      return;
    }
    var data = Object.fromEntries(new FormData(form));
    data.intent = intent;
    var attr;
    try { attr = JSON.parse(localStorage.getItem('im_attr')); } catch (err) {}
    if (!attr || !attr.ts || Date.now() - attr.ts > 7776000000) attr = {};
    ['utm_source','utm_medium','utm_campaign','utm_content'].forEach(function (key) { data[key] = attr[key] || ''; });
    data.landing_page = attr.landing_page || location.pathname;
    data.referrer = attr.referrer || document.referrer || '';
    var original = submit.textContent;
    busy = submit.disabled = true;
    buttons.forEach(function (b) { b.disabled = true; });
    submit.textContent = 'Sending…';
    error.hidden = true;
    try {
      var response = await fetch(api + '/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
      });
      if (!response.ok || (await response.json()).success !== true) throw new Error('Save failed');
      form.hidden = intro.hidden = true;
      success.textContent = intent === 'demo'
        ? 'Basho received your demo request. He’ll email you to arrange a time.'
        : 'Basho received your callback request. He’ll call you at the number you provided.';
      success.hidden = false;
      success.focus();
      form.reset();
      if (window.gtag) window.gtag('event', 'broadwing_' + intent + '_request');
    } catch (err) {
      error.hidden = false;
    } finally {
      busy = submit.disabled = false;
      buttons.forEach(function (b) { b.disabled = false; });
      submit.textContent = original;
    }
  });
  fromLink();
  window.addEventListener('hashchange', fromLink);
  // Only carry a contact detail when the visitor explicitly chose that option in chat.
  try {
    var details = JSON.parse(sessionStorage.getItem('bw_contact_once'));
    sessionStorage.removeItem('bw_contact_once');
    if (details && details.intent === intent && Date.now() - details.ts < 60000) {
      var field = form.querySelector(intent === 'demo' ? '[name=email]:enabled' : '[name=phone]');
      field.value = details.value;
    }
  } catch (err) {}
})();
