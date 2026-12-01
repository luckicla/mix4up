'use strict';
// Pestañas dentro de Mix4Up, como en el navegador: clic con la rueda del ratón
// (o Ctrl + clic) en un vídeo, un canal o una lista, o ⋮ → «Abrir en una
// pestaña nueva», y se abre en otra pestaña sin dejar lo que estabas viendo.
// La barra de pestañas solo aparece cuando hay más de una. Cada pestaña
// recuerda dónde estaba (la página y hasta dónde habías bajado).

const Tabs = (() => {
  const { h, icon, $, toast, store, on, ANDROID } = M4;
  const newId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const here = () => location.hash || '#/';

  let tabs = store.get('tabs', null);
  if (!Array.isArray(tabs) || !tabs.length || !tabs.every(t => t && t.id && t.hash)) tabs = [{ id: newId(), hash: here(), title: '' }];
  let active = store.get('tabActive', '');
  if (!tabs.some(t => t.id === active)) active = tabs[0].id;
  cur().hash = here(); // al abrir la app, la pestaña elegida es donde estás
  let pendingScroll = null;

  function cur() { return tabs.find(t => t.id === active) || tabs[0]; }
  function save() { store.set('tabs', tabs.map(({ id, hash, title }) => ({ id, hash, title }))); store.set('tabActive', active); }

  const NAMES = { '/': 'Inicio', '/subs': 'Suscripciones', '/local': 'Mis vídeos', '/history': 'Historial', '/later': 'Ver más tarde', '/likes': 'Me gusta',
    '/lists': 'Listas', '/downloads': 'Descargas', '/settings': 'Ajustes', '/library': 'Tú', '/cola': 'Tu cola' };
  const ICONS = { '/': 'home', '/subs': 'subs', '/local': 'folder', '/history': 'history', '/later': 'later', '/likes': 'like', '/lists': 'list',
    '/downloads': 'download', '/settings': 'gear', '/library': 'user', '/cola': 'queue', '/search': 'search', '/watch': 'play', '/playlist': 'list' };
  const pathOf = hash => hash.replace(/^#/, '').split('?')[0] || '/';
  function guessTitle(hash) {
    const p = pathOf(hash), q = new URLSearchParams(hash.split('?')[1] || '');
    if (p === '/search') return 'Buscar: ' + (q.get('q') || '');
    if (p === '/watch') return 'Vídeo';
    if (p.startsWith('/channel/')) return 'Canal';
    if (p === '/playlist' || p.startsWith('/list/')) return 'Lista';
    return NAMES[p] || 'Mix4Up';
  }
  const iconFor = hash => { const p = pathOf(hash); return ICONS[p] || (p.startsWith('/channel/') ? 'user' : p.startsWith('/list/') ? 'list' : 'film'); };

  /* ---------- la barra ---------- */
  // Como un navegador: icono y nombre, la elegida «levantada» y unida a la página,
  // la ✕ al pasar por encima, se abren y cierran con una animación, se arrastran
  // para cambiarlas de sitio y, si no caben, se estrechan y luego se desplazan.
  const strip = h('div.atabs', { role: 'tablist', 'aria-label': 'Pestañas' });
  const addBtn = h('button.anew', { type: 'button', 'aria-label': 'Pestaña nueva', title: 'Pestaña nueva', onclick: () => open('#/', 'Inicio', { focus: true, quiet: true }) }, icon('addtab'));
  const bar = h('div', { id: 'apptabs', hidden: true }, strip, addBtn);
  $('#main').prepend(bar);
  const els = new Map(); // id → la pestaña pintada
  let firstPaint = true;
  const titleOf = t => t.title || guessTitle(t.hash);

  function tabEl(t) {
    const ic = h('span.aic'), txt = h('span.atx');
    const el = h('div.atab', { role: 'tab', tabindex: 0,
      onclick: () => { if (dragDone) return; activate(t.id); },
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(t.id); } else if (e.key === 'Delete') close(t.id); },
      onauxclick: e => { if (e.button === 1) { e.preventDefault(); close(t.id); } },
      onmousedown: e => { if (e.button === 1) e.preventDefault(); } },
      ic, txt, h('button.ax', { type: 'button', tabindex: -1, 'aria-label': 'Cerrar pestaña', title: 'Cerrar pestaña (rueda del ratón)', onclick: e => { e.stopPropagation(); close(t.id); } }, icon('close')));
    el._t = t; el._ic = ic; el._txt = txt;
    el.addEventListener('pointerdown', e => dragStart(e, el));
    el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') tipLater(el); });
    el.addEventListener('pointerleave', tipHide);
    return el;
  }
  function paint() {
    const many = tabs.length > 1;
    bar.hidden = !many;
    document.body.classList.toggle('has-tabs', many);
    if (!many) { els.forEach(el => el.remove()); els.clear(); tipHide(); firstPaint = true; return; }
    if (drag && drag.on) return; // (arrastrando: al soltar)
    const ids = new Set(tabs.map(t => t.id));
    // las que ya no están: se cierran encogiéndose
    for (const [id, el] of els) if (!ids.has(id)) { els.delete(id); bye(el); }
    let prev = null;
    for (const t of tabs) {
      let el = els.get(t.id);
      if (!el) { el = tabEl(t); els.set(t.id, el); if (!firstPaint) el.classList.add('born'); setTimeout(() => el.classList.remove('born'), 260); }
      el._t = t;
      const name = titleOf(t), ic = iconFor(t.hash), isOn = t.id === active;
      if (el._txt.textContent !== name) el._txt.textContent = name;
      if (el._ic.dataset.i !== ic) { el._ic.dataset.i = ic; el._ic.replaceChildren(icon(ic)); }
      el.classList.toggle('on', isOn);
      el.setAttribute('aria-selected', isOn ? 'true' : 'false');
      el.setAttribute('aria-label', name);
      // en su sitio (las que se están cerrando se quedan donde estaban hasta irse)
      const want = prev ? prev.nextElementSibling : strip.firstElementChild;
      let w = want; while (w && w.classList.contains('bye')) w = w.nextElementSibling;
      if (w !== el) strip.insertBefore(el, want);
      prev = el;
    }
    firstPaint = false;
    // la barra mide lo que medirían todas a su ancho (y si no cabe, se estrechan; luego se desplaza)
    strip.style.setProperty('--n', tabs.length);
    strip.classList.toggle('tight', tabs.length > 1 && strip.clientWidth / tabs.length < 120);
    const on1 = els.get(active);
    if (on1) requestAnimationFrame(() => {
      const a = on1.offsetLeft, b = a + on1.offsetWidth;
      if (a < strip.scrollLeft) strip.scrollTo({ left: a - 24, behavior: 'smooth' });
      else if (b > strip.scrollLeft + strip.clientWidth) strip.scrollTo({ left: b - strip.clientWidth + 24, behavior: 'smooth' });
    });
    edges(); setTimeout(edges, 300); // (y otra vez cuando acaben de abrirse o cerrarse)
  }
  function bye(el) {
    if (el.classList.contains('bye')) return;
    el.style.maxWidth = el.offsetWidth + 'px';
    void el.offsetWidth;
    el.classList.add('bye');
    setTimeout(() => el.remove(), 200);
  }
  // si no caben: se desplazan (también con la rueda normal) y se difuminan los bordes
  function edges() {
    const l = strip.scrollLeft > 2, r = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2;
    strip.classList.toggle('fl', l); strip.classList.toggle('fr', r);
  }
  strip.addEventListener('scroll', edges, { passive: true });
  addEventListener('resize', () => { if (!bar.hidden) { strip.classList.toggle('tight', strip.clientWidth / tabs.length < 120); edges(); } });
  strip.addEventListener('wheel', e => {
    if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY;
  }, { passive: false });

  /* ---------- arrastrar para cambiar de sitio (ratón y lápiz; con el dedo, desplaza) ---------- */
  let drag = null, dragDone = false;
  function dragStart(e, el) {
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('.ax')) return;
    drag = { el, id: el._t.id, x0: e.clientX, dx: 0, on: false, pid: e.pointerId };
    try { el.setPointerCapture(e.pointerId); } catch {} // (aunque el ratón se salga de la pestaña)
    el.addEventListener('pointermove', dragMove);
    el.addEventListener('pointerup', dragEnd);
    el.addEventListener('pointercancel', dragEnd);
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    const el = drag.el;
    drag.dx = e.clientX - drag.x0;
    if (!drag.on) {
      if (Math.abs(drag.dx) < 6) return;
      drag.on = true;
      tipHide();
      drag.list = [...strip.children].filter(x => !x.classList.contains('bye'));
      drag.from = drag.list.indexOf(el);
      drag.rects = drag.list.map(x => x.getBoundingClientRect());
      const gap = drag.rects.length > 1 ? drag.rects[1].left - drag.rects[0].right : 0;
      drag.w = drag.rects[drag.from].width + gap;
      drag.to = drag.from;
      strip.classList.add('dragging'); el.classList.add('drag');
    }
    // sin salirse de la barra
    const r0 = drag.rects[drag.from], first = drag.rects[0], lastR = drag.rects[drag.rects.length - 1];
    const dx = Math.max(first.left - r0.left, Math.min(lastR.right - r0.right, drag.dx));
    el.style.transform = `translateX(${dx}px)`;
    const mid = r0.left + r0.width / 2 + dx;
    let to = drag.from;
    drag.rects.forEach((r, i) => { if (i > drag.from && mid > r.left + r.width / 2) to = Math.max(to, i); });
    if (to === drag.from) drag.rects.forEach((r, i) => { if (i < drag.from && mid < r.left + r.width / 2) to = Math.min(to, i); });
    drag.to = to;
    drag.list.forEach((x, i) => {
      if (x === el) return;
      const s = drag.from < i && i <= to ? -drag.w : to <= i && i < drag.from ? drag.w : 0;
      x.style.transform = s ? `translateX(${s}px)` : '';
    });
  }
  function dragEnd(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    const d = drag;
    drag = null;
    d.el.removeEventListener('pointermove', dragMove);
    d.el.removeEventListener('pointerup', dragEnd);
    d.el.removeEventListener('pointercancel', dragEnd);
    try { d.el.releasePointerCapture(d.pid); } catch {}
    if (!d.on) return;
    dragDone = true; setTimeout(() => { dragDone = false; }, 0); // (el clic de después de soltar no cuenta)
    // la pestaña arrastrada se posa en su hueco (FLIP: se coloca en su sitio y se anima desde donde estaba)
    const before = d.el.getBoundingClientRect().left;
    if (d.to !== d.from) {
      const ids = d.list.map(x => x._t.id);
      ids.splice(d.from, 1); ids.splice(d.to, 0, d.id);
      tabs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      save();
    }
    strip.classList.add('settle');
    d.list.forEach(x => { x.style.transform = ''; });
    strip.classList.remove('dragging'); d.el.classList.remove('drag');
    paint();
    const after = d.el.getBoundingClientRect().left;
    if (Math.abs(before - after) > 1 && d.el.animate) d.el.animate([{ transform: `translateX(${before - after}px)` }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' });
    requestAnimationFrame(() => strip.classList.remove('settle'));
    M4.haptic('tick');
  }

  /* ---------- el nombre entero al pasar el ratón ---------- */
  const tip = h('div.atip', { role: 'tooltip', hidden: true });
  document.body.append(tip);
  let tipT = 0;
  function tipLater(el) {
    clearTimeout(tipT);
    tipT = setTimeout(() => {
      if (drag && drag.on || !el.isConnected || !el.matches(':hover')) return;
      const t = el._t, p = pathOf(t.hash);
      tip.replaceChildren(h('b', null, titleOf(t)), h('small', null, p === '/watch' ? 'Vídeo' : p === '/search' ? 'Búsqueda' : guessTitle(t.hash) === titleOf(t) ? 'Mix4Up' : guessTitle(t.hash)));
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      tip.style.left = Math.max(8, Math.min(r.left, innerWidth - tip.offsetWidth - 8)) + 'px';
      tip.style.top = Math.round(r.bottom + 6) + 'px';
    }, 550);
  }
  function tipHide() { clearTimeout(tipT); tip.hidden = true; }
  strip.addEventListener('scroll', tipHide, { passive: true });

  /* ---------- abrir, cambiar, cerrar ---------- */
  function open(hash, title, opts = {}) {
    if (!hash || !hash.startsWith('#/')) return;
    const t = { id: newId(), hash, title: title || '' };
    tabs.splice(tabs.indexOf(cur()) + 1, 0, t);
    M4.haptic('tick');
    if (opts.focus) activate(t.id);
    else {
      save(); paint();
      if (!opts.quiet) toast('Abierto en una pestaña nueva', { action: 'Ir', fn: () => activate(t.id) });
    }
    return t.id;
  }
  function activate(id) {
    const t = tabs.find(x => x.id === id);
    if (!t) return;
    if (id !== active) {
      cur().scroll = $('#main').scrollTop;
      active = id;
      pendingScroll = t.scroll || 0;
    }
    save(); paint();
    if (here() !== t.hash) location.hash = t.hash; else M4.render();
  }
  function close(id) {
    const i = tabs.findIndex(t => t.id === id);
    if (i < 0 || tabs.length < 2) return;
    tabs.splice(i, 1);
    if (id === active) {
      active = '';
      activate((tabs[i] || tabs[i - 1]).id);
    } else { save(); paint(); }
  }

  /* ---------- la pestaña elegida sigue lo que haces ---------- */
  on('route', () => {
    const t = cur();
    if (t.hash !== here()) { t.hash = here(); t.title = ''; t.scroll = 0; }
    if (!t.title) t.title = guessTitle(t.hash);
    save(); paint();
  });
  // ya pintada: el nombre de verdad (el del vídeo, el canal…) y volver a donde habías bajado
  on('rendered', () => {
    const t = cur();
    const name = () => {
      const v = $('#view');
      const tt = (v && (v.querySelector('.vtitle') || v.querySelector('h1'))) || null;
      const txt = tt && tt.textContent.trim();
      if (txt && txt !== 'Tú' && cur() === t && t.title !== txt) { t.title = txt; save(); paint(); }
    };
    name(); setTimeout(name, 1200);
    if (pendingScroll != null) {
      const want = pendingScroll; pendingScroll = null;
      let n = 0;
      const tryScroll = () => {
        const m = $('#main');
        m.scrollTop = want;
        if (Math.abs(m.scrollTop - want) > 4 && n++ < 15) setTimeout(tryScroll, 120); // (lo de abajo aún se está cargando)
      };
      if (want) requestAnimationFrame(tryScroll);
    }
  });
  on('player:info', inf => {
    const t = cur();
    if (pathOf(t.hash) === '/watch' && inf && inf.title) { t.title = inf.title; save(); paint(); }
  });

  /* ---------- clic con la rueda (o Ctrl + clic) en un enlace de dentro ---------- */
  function linkOf(e) {
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest('#apptabs, #tabs, #side, .pop')) return null;
    const a = el.closest('a[href^="#/"]');
    const card = el.closest('.card, .chan-card');
    if (!a && !card) return null;
    const href = (a && a.getAttribute('href')) || (card.querySelector('a.thumb[href^="#/"], a[href^="#/"]') || {}).getAttribute?.('href');
    if (!href) return null;
    const title = (card && card.querySelector('h3') && card.querySelector('h3').textContent.trim()) || (a && (a.title || a.textContent.trim())) || '';
    return { href, title: title.slice(0, 120) };
  }
  document.addEventListener('mousedown', e => { if (e.button === 1 && linkOf(e)) e.preventDefault(); }, true); // (sin la flecha de desplazar)
  document.addEventListener('auxclick', e => {
    if (e.button !== 1) return;
    const l = linkOf(e);
    if (!l) return;
    e.preventDefault(); e.stopPropagation();
    open(l.href, l.title);
  }, true);
  document.addEventListener('click', e => {
    if (!(e.ctrlKey || e.metaKey) || e.button !== 0) return;
    const l = linkOf(e);
    if (!l) return;
    e.preventDefault(); e.stopPropagation();
    open(l.href, l.title);
  }, true);
  // Ctrl+Tab / Ctrl+Mayús+Tab: a la pestaña siguiente / anterior
  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.key !== 'Tab' || tabs.length < 2) return;
    e.preventDefault();
    const i = tabs.indexOf(cur());
    activate(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id);
  });

  paint();
  return { open, activate, close, list: () => tabs.slice(), count: () => tabs.length };
})();
