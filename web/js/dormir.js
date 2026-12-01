'use strict';
// El temporizador para dormir, siempre a la vista: una lunita con la cuenta
// atrás arriba a la derecha (en todas las páginas, también con el mini
// reproductor) y, en pantalla completa o viendo un vídeo en el móvil, encima
// del vídeo. Al tocarla: cuánto falta, +5 / +15 min, cambiarlo, quitarlo y qué
// hacer al acabar. La cuenta la lleva el reproductor (Player.sleepInfo).

const Dormir = (() => {
  const { h, icon, $, on, Settings, DESKTOP, dur } = M4;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const R = 15, C = 2 * Math.PI * R; // el anillo del progreso

  // una lunita con su anillo (la de arriba y la de encima del vídeo son iguales)
  function chip(where) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    svg.setAttribute('class', 'slring');
    const bg = document.createElementNS(SVGNS, 'circle'), fg = document.createElementNS(SVGNS, 'circle');
    for (const c of [bg, fg]) { c.setAttribute('cx', 18); c.setAttribute('cy', 18); c.setAttribute('r', R); }
    bg.setAttribute('class', 'bg'); fg.setAttribute('class', 'fg');
    fg.style.strokeDasharray = C;
    svg.append(bg, fg);
    const txt = h('span.sltxt');
    const b = h('button.sleepchip.' + where, { type: 'button', hidden: true, 'aria-label': 'Temporizador para dormir', title: 'Temporizador para dormir' },
      h('span.slico', null, svg, icon('moon')), txt);
    b.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); toggle(b); });
    // encima del vídeo: que no cuente como un toque al vídeo (pausar, gestos…)
    for (const ev of ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'dblclick']) b.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    b._fg = fg; b._txt = txt;
    return b;
  }
  const top = chip('intop');
  const inPlayer = chip('inplayer');
  $('#top .tright').before(top);
  Player.el.append(inPlayer);

  /* ---------- pintar ---------- */
  let last = null, tickT = 0;
  const label = s => s ? dur(s) : '0:00';
  function paint() {
    const st = Player.sleepInfo();
    last = st;
    for (const b of [top, inPlayer]) {
      b.hidden = !st;
      if (!st) continue;
      const left = st.left;
      const t = st.mode === 'video' && !Player.item ? '—' : label(Math.ceil(left));
      if (b._txt.textContent !== t) b._txt.textContent = t;
      b._fg.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, st.frac))));
      b.classList.toggle('vid', st.mode === 'video');
      b.classList.toggle('last', left > 0 && left <= 60);
      b.title = st.mode === 'video' ? 'Se para al acabar el vídeo (faltan ' + t + ')' : 'Se para a las ' + clock(st.end) + ' (faltan ' + t + ')';
    }
    document.body.classList.toggle('has-sleep', !!st);
    if (pop) paintPop(st);
    clearTimeout(tickT);
    if (st) tickT = setTimeout(paint, 500);
    else closePop();
  }
  const clock = ms => new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  on('player:sleep', paint);
  on('player:open', paint);

  /* ---------- la ventanita ---------- */
  let pop = null, popClose = null, popOutside = null;
  const act = () => Settings.get().sleepAction || 'pause';
  function toggle(anchor) { if (pop) closePop(); else openPop(anchor); }
  function openPop(anchor) {
    M4.closePop();
    const st = Player.sleepInfo();
    if (!st) return;
    M4.haptic('tap');
    const big = h('b.slbig'), sub = h('small'), barI = h('i');
    const more = m => h('button.slmore', { type: 'button', onclick: () => { Player.extendSleep(m); M4.haptic('tick'); paint(); } }, '+' + m + ' min');
    const set = m => h('button', { type: 'button', onclick: () => { Player.setSleep(m); paint(); } }, m === 'video' ? 'Al acabar el vídeo' : m < 60 ? m + ' min' : m / 60 + ' h');
    const acts = [['pause', 'Pausar'], ['close', 'Cerrar'], ...(DESKTOP ? [['shutdown', 'Apagar el PC']] : [])];
    const seg = h('div.slseg', null, ...acts.map(([k, n]) => h('button' + (act() === k ? '.on' : ''), { type: 'button', 'data-k': k,
      onclick: e => { Settings.set({ sleepAction: k }); [...seg.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); M4.haptic('tick'); } }, n)));
    // «Más opciones» (otro tiempo, bajar el volumen…): el menú del vídeo, solo si está en grande
    const big2 = document.body.classList.contains('watching') || Player.isFS();
    const p = h('div.slpop', { role: 'dialog', 'aria-label': 'Temporizador para dormir' },
      h('div.slhead', null, icon('moon', 'slmoon'), h('div', null, big, sub)),
      h('div.slbar', null, barI),
      h('div.slrow.slmores', null, more(5), more(15), h('button.sloff', { type: 'button', onclick: () => { Player.setSleep(null); paint(); } }, icon('close'), 'Quitar')),
      h('div.sllabel', null, 'Cambiar a…'),
      h('div.slrow.slpresets', null, set(15), set(30), set(45), set(60), set('video')),
      h('div.sllabel', null, 'Y al acabar…'), seg,
      big2 ? h('button.slall', { type: 'button', onclick: () => { closePop(); Player.openMenu('sleep'); } }, icon('gear'), 'Más opciones') : '');
    for (const ev of ['click', 'touchstart', 'touchend', 'pointerdown', 'mousedown', 'dblclick']) p.addEventListener(ev, e => e.stopPropagation(), { passive: true });
    pop = { el: p, big, sub, barI, anchor };
    // en pantalla completa solo se ve lo de dentro del vídeo
    (anchor.closest('.player') && Player.isFS() ? Player.el : document.body).append(p);
    place();
    paintPop(st);
    popClose = M4.pushClose(closePop);
    popOutside = e => { if (pop && !pop.el.contains(e.target) && !pop.anchor.contains(e.target)) closePop(); };
    setTimeout(() => addEventListener('pointerdown', popOutside, true), 0);
  }
  function place() {
    if (!pop) return;
    const r = pop.anchor.getBoundingClientRect(), p = pop.el, w = p.offsetWidth;
    // debajo de la barra de arriba (no encima: en el PC la barra es para arrastrar la ventana)
    const topBar = pop.anchor.classList.contains('intop') ? $('#top').getBoundingClientRect().bottom : r.bottom;
    const x = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
    p.style.left = x + 'px';
    p.style.top = Math.round(Math.max(r.bottom, topBar) + 6) + 'px';
    p.style.setProperty('--ax', Math.round(r.left + r.width / 2 - x) + 'px');
  }
  addEventListener('resize', () => place());
  function paintPop(st) {
    if (!pop || !st) return;
    const t = st.mode === 'video' && !Player.item ? '—' : label(Math.ceil(st.left));
    if (pop.big.textContent !== t) pop.big.textContent = t;
    pop.sub.textContent = st.mode === 'video' ? 'Se para al acabar este vídeo' : 'Se para a las ' + clock(st.end);
    pop.barI.style.width = Math.max(0, Math.min(100, st.frac * 100)) + '%';
    pop.el.classList.toggle('last', st.left > 0 && st.left <= 60);
    pop.el.querySelectorAll('.slpresets button').forEach(b => b.classList.toggle('on', st.mode === 'video' && b.textContent === 'Al acabar el vídeo'));
  }
  function closePop() {
    if (!pop) return;
    const p = pop.el;
    pop = null;
    removeEventListener('pointerdown', popOutside, true);
    if (popClose) { popClose(); popClose = null; }
    p.classList.add('out');
    setTimeout(() => p.remove(), 160);
  }
  on('route', closePop);
  document.addEventListener('fullscreenchange', closePop);

  paint();
  return { paint, open: () => openPop(Player.isFS() || document.body.classList.contains('watching') && innerWidth <= 760 ? inPlayer : top), close: closePop };
})();
