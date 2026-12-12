// The guide and all answers are ordinary links and disclosures without JavaScript.
(() => {
  const library = document.querySelector('.library');
  const field = library.querySelector('#seek');
  const finder = library.querySelector('.finder');
  const popup = library.querySelector('#found');
  const matches = popup.querySelector('.matches');
  const count = popup.querySelector('.match-count');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function normalize(value) {
    return value.toLowerCase().replace(/[’']/g, '').replace(/[\W_]+/g, ' ').trim();
  }

  const entries = Array.from(library.querySelectorAll('[data-search]'), element => {
    const source = element.querySelector('.unit-copy') || element;
    const title = source.querySelector('summary span, h3, h2, figcaption b') || source;
    const label = title.textContent.trim();
    const heading = normalize(label);
    const terms = normalize(element.dataset.terms || '');
    const content = normalize(source.textContent);
    return { element, label, heading, terms, content };
  });

  const skip = new Set('how does i the is of my a do to in can we what are for on where'.split(' '));
  const suggestions = ['guide-maps', 'question-1', 'sr-27', 'question-7', 'tool-3'];

  function search(phrase) {
    if (!phrase) return suggestions.map(id => entries.find(item => item.element.id === id)).filter(Boolean);
    const words = phrase.split(' ').filter(word => !skip.has(word));
    if (!words.length) words.push(phrase);
    const results = [];
    for (const item of entries) {
      let score = 0;
      for (const word of words) {
        if (item.heading.includes(word)) score += 7;
        else if (item.terms.includes(word)) score += 4;
        else if (item.content.includes(word)) score++;
        else { score = 0; break; }
      }
      if (!score) continue;
      if (item.heading.includes(phrase)) score += 10;
      if (item.terms.includes(phrase)) score += 4;
      results.push({ item, score });
    }
    return results.sort((a, b) => b.score - a.score).map(({ item }) => item);
  }

  function hide() {
    popup.hidden = true;
  }

  function showResults() {
    const phrase = normalize(field.value);
    const results = search(phrase);
    count.textContent = !phrase ? 'Popular resources' :
      results.length ? results.length + (results.length === 1 ? ' match' : ' matches') : 'No matches';
    matches.replaceChildren();
    for (const { element, label } of results) {
      const link = document.createElement('a');
      const topic = document.createElement('span');
      const title = document.createElement('strong');
      link.href = '#' + element.id;
      topic.textContent = element.dataset.search;
      title.textContent = label;
      link.append(topic, title);
      matches.append(link);
    }
    if (!results.length) {
      const contact = document.createElement('a');
      contact.href = '#ask';
      contact.textContent = 'Ask a human →';
      matches.append(contact);
    }
    popup.hidden = false;
    matches.scrollTop = 0;
    return results.length;
  }

  field.addEventListener('input', () => field.value.trim() ? showResults() : hide());
  field.addEventListener('focus', () => { if (field.value) showResults(); });
  finder.querySelector('.find-btn').addEventListener('click', () => {
    field.focus();
    showResults();
  });
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, e => { if (!finder.contains(e.target)) hide(); });
  }
  finder.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      field.focus();
      hide();
    } else if (event.key === 'Enter' && event.target === field) {
      event.preventDefault();
      if (showResults()) matches.querySelector('a').click();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (popup.hidden) showResults();
      const list = [field, ...matches.querySelectorAll('a')];
      const step = event.key === 'ArrowDown' ? 1 : -1;
      list[(list.indexOf(event.target) + step + list.length) % list.length].focus();
    }
  });

  const toggle = library.querySelector('.read-all');
  const questions = Array.from(library.querySelectorAll('#broadwing-questions details'));
  function syncAnswers() {
    const open = questions.every(item => item.open);
    toggle.querySelector('span').textContent = open ? 'Collapse answers' : 'Expand answers';
    toggle.classList.toggle('expanded', open);
    toggle.setAttribute('aria-expanded', String(open));
  }
  questions.forEach(item => item.addEventListener('toggle', syncAnswers));
  toggle.addEventListener('click', () => {
    const expand = !questions.every(item => item.open);
    questions.forEach(item => { item.open = expand; });
    syncAnswers();
  });
  syncAnswers();

  const dialog = document.querySelector('#enlarged');
  const map = dialog.querySelector('img');
  library.querySelectorAll('[data-map]').forEach(button => {
    button.addEventListener('click', () => {
      const image = button.querySelector('img');
      map.src = image.src;
      map.alt = image.alt;
      dialog.querySelector('strong').textContent = button.closest('figure').querySelector('figcaption b').textContent;
      dialog.showModal();
    });
  });
  dialog.querySelector('.dismiss').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => map.classList.remove('zoomed'));
  map.addEventListener('click', () => map.classList.toggle('zoomed'));

  function reveal(target) {
    hide();
    if (target.matches('details')) target.open = true;
    const focus = target.querySelector('summary') && target.matches('details') ? target.querySelector('summary') : target;
    if (!focus.matches('a,summary')) focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: reduceMotion.matches ? 'instant' : 'smooth', block: 'start' });
    if (target.dataset.search) {
      target.classList.add('located');
      setTimeout(() => target.classList.remove('located'), 2500);
    }
  }

  // Take over the shared smooth-scroll handler only inside this guide.
  library.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    reveal(target);
  }, true);

  function openLinkedQuestion() {
    const target = document.getElementById(location.hash.slice(1));
    if (target?.matches('details.qa')) target.open = true;
  }
  openLinkedQuestion();
  window.addEventListener('hashchange', openLinkedQuestion);

  const topics = Array.from(library.querySelectorAll('.toc a'), link => ({
    link, section: document.getElementById(link.hash.slice(1))
  }));
  function markTopic() {
    let current = topics[0];
    for (const topic of topics) {
      if (topic.section.getBoundingClientRect().top < innerHeight * 0.38) current = topic;
    }
    for (const topic of topics) {
      topic.link.classList.toggle('picked', topic === current);
      if (topic === current) topic.link.setAttribute('aria-current', 'location');
      else topic.link.removeAttribute('aria-current');
    }
  }
  markTopic();
  window.addEventListener('scroll', markTopic, { passive: true });
})();
