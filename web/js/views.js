'use strict';
// Las páginas de Mix4Up: inicio, búsqueda, vídeo, canal, listas, tus vídeos…

const Views = (() => {
  const { h, icon, $, api, toast, dur, ago, route, go, Settings, ANDROID, DESKTOP, errorBox } = M4;
  const view = () => $('#view');

  /* ---------- tus vídeos (los de este aparato) ---------- */
  let local = { videos: [], folders: [], downloads: '' }, localAt = 0;
  async function loadLocal(force) {
    if (!force && Date.now() - localAt < 15000) return local;
    try { local = await api('/api/videos' + (force ? '?rescan=1' : '')); localAt = Date.now(); } catch (e) { if (!local.videos.length) throw e; }
    return local;
  }
  const ytIdRe = /\[([A-Za-z0-9_-]{11})\]\.[a-z0-9]+$/;
  function localCopy(id) { return local.videos.find(v => { const m = v.file.match(ytIdRe); return m && m[1] === id; }); }
  function localItem(v) {
    const m = v.file.match(ytIdRe);
    return { type: 'video', src: 'local', lid: v.id, key: m ? 'yt:' + m[1] : v.key, title: v.title.replace(/\s*\[[A-Za-z0-9_-]{11}\]$/, ''), channel: v.folder,
      thumb: '/thumb/' + v.id + (v.thumb ? '' : '?n=' + v.mtime), dur: v.dur, durText: v.dur ? dur(v.dur) : '', native: v.native, published: ago(v.mtime), size: v.size, file: v.file, _v: v };
  }

  // miniaturas de tus vídeos: un fotograma, sacado aquí mismo y guardado en Mix4Up
  const thumbQ = [];
  let thumbBusy = false;
  function wantThumb(it, img) { if (thumbQ.some(x => x.it.lid === it.lid)) return; thumbQ.push({ it, img }); pumpThumbs(); }
  function pumpThumbs() {
    if (thumbBusy || !thumbQ.length) return;
    thumbBusy = true;
    const { it, img } = thumbQ.shift();
    const v = h('video', { muted: true, preload: 'metadata', src: '/video/' + it.lid });
    v.muted = true;
    let done = false;
    const finish = () => { if (done) return; done = true; v.removeAttribute('src'); v.load(); thumbBusy = false; setTimeout(pumpThumbs, 50); };
    const timer = setTimeout(finish, 15000);
    v.addEventListener('loadedmetadata', () => { v.currentTime = Math.min(30, (v.duration || 10) * 0.15); });
    v.addEventListener('seeked', () => {
      try {
        const c = h('canvas', { width: 480, height: Math.round(480 * (v.videoHeight || 9) / (v.videoWidth || 16)) });
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(b => {
          clearTimeout(timer);
          if (b) { fetch('/thumb/' + it.lid, { method: 'PUT', body: b }).then(() => { if (img && img.isConnected) { img.src = '/thumb/' + it.lid + '?t=' + Date.now(); img.hidden = false; img.nextSibling && img.nextSibling.classList && img.nextSibling.classList.contains('ph') && img.nextSibling.remove(); } it._v && (it._v.thumb = true); }).catch(() => {}); }
          finish();
        }, 'image/jpeg', 0.8);
      } catch { clearTimeout(timer); finish(); }
    }, { once: true });
    v.addEventListener('error', () => { clearTimeout(timer); finish(); });
  }

  /* ---------- tarjetas ---------- */
  function watchHref(it, list) {
    if (it.src === 'local' && !it.remote) return '#/watch?lid=' + encodeURIComponent(it.lid);
    if (it.remote) return '#/watch?pc=' + encodeURIComponent(it.lid);
    return '#/watch?v=' + it.id + (list ? '&list=' + encodeURIComponent(list) : '');
  }
  function card(it, opts = {}) {
    if (it.type === 'channel') {
      const cc = h('a.chan-card', { href: '#/channel/' + it.id }, h('img', { src: it.thumb, alt: '', loading: 'lazy' }),
        h('div', null, h('h3', null, it.title), h('div.muted', null, [it.handle, it.subs].filter(Boolean).join(' · ')), it.desc ? h('div.muted', { style: { fontSize: '12px', marginTop: '6px' } }, it.desc) : ''));
      cc._menu = a => channelMenu(it.id, it.title, a);
      return cc;
    }
    if (it.type === 'playlist') {
      const href = it.local ? '#/list/' + it.id : '#/playlist?list=' + encodeURIComponent(it.id);
      const pc = h('div.card.pl-stack', null,
        h('a.thumb', { href }, it.thumb ? h('img', { src: it.thumb, alt: '', loading: 'lazy', onerror: e => e.target.replaceWith(h('div.ph', null, icon('list'))) }) : h('div.ph', null, icon('list')), h('div.count', null, icon('list'), h('div', null, it.count || ''))),
        h('div.meta', null, h('div.t', null, h('a', { href }, h('h3', null, it.title || 'Lista')), h('div.sub', null, it.channel || (it.local ? 'Lista de Mix4Up' : 'Lista')))),
        it.local ? h('button.ib.more', { type: 'button', 'aria-label': 'Más opciones de la lista', onclick: e => { e.preventDefault(); e.stopPropagation(); const l = getList(it.id); if (l) listMenu(l, e.currentTarget); } }, icon('more')) : '');
      pc._menu = a => M4.popMenu(a, [{ icon: 'list', label: 'Abrir la lista', fn: () => { location.hash = href; } }, { icon: 'newtab', label: 'Abrir en una pestaña nueva', fn: () => Tabs.open(href, it.title) },
        !it.local ? { icon: 'link', label: 'Copiar enlace', fn: () => M4.copy('https://www.youtube.com/playlist?list=' + it.id) } : null]);
      if (it.local) pc._menu = a => { const l = getList(it.id); if (l) listMenu(l, a); };
      return pc;
    }
    const key = it.key || (it.src === 'local' ? it.key : 'yt:' + it.id);
    const w = Journal.watched(key);
    const href = watchHref(it, opts.list);
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: it.thumb || '', hidden: !it.thumb });
    img.onerror = () => {
      img.hidden = true;
      if (!img.nextSibling || !img.nextSibling.classList || !img.nextSibling.classList.contains('ph')) img.after(h('div.ph', null, icon('film')));
      // sin miniatura todavía: un fotograma, sacado aquí mismo
      if (it.src === 'local' && it.native !== false && !it.remote) wantThumb(it, img);
    };
    // encima de la portada: a tu cola (para ir viéndolos poco a poco, en orden)
    const qOn = () => Journal.isOn('cola', key);
    const qb = h('button.qbtn' + (qOn() ? '.on' : ''), { type: 'button', 'aria-label': 'Añadir a tu cola', title: qOn() ? 'Quitar de tu cola' : 'Añadir a tu cola',
      onclick: e => { e.preventDefault(); e.stopPropagation(); toggleCola(it); } }, icon(qOn() ? 'inqueue' : 'queue'));
    // (en «Seguir viendo»: una X para quitarlo de ahí)
    const rm = opts.onRemove ? h('button.rmbtn', { type: 'button', 'aria-label': opts.removeLabel || 'Quitar', title: opts.removeLabel || 'Quitar',
      onclick: e => { e.preventDefault(); e.stopPropagation(); opts.onRemove(it, card); } }, icon('close')) : '';
    const th = h('a.thumb', { href }, img, !it.thumb ? h('div.ph', null, icon('film')) : '', it.src === 'local' && it.remote ? '' : qb, rm,
      it.live ? h('span.dur.live', null, 'EN DIRECTO') : it.durText || it.dur ? h('span.dur', null, it.durText || dur(it.dur)) : '',
      w ? h('div.prog', { style: { width: Math.max(4, w * 100) + '%' } }) : '',
      it.src === 'local' && !it.native ? h('span.badge', null, (it._v && it._v.ext || '').toUpperCase()) : '');
    const chLink = it.chId ? h('a', { href: '#/channel/' + it.chId, onclick: e => e.stopPropagation() }, it.channel) : h('span', null, it.channel || '');
    const subline = [it.views, it.published].filter(Boolean).join(' · ');
    const more = h('button.ib.more', { 'aria-label': 'Más opciones', onclick: e => { e.preventDefault(); e.stopPropagation(); itemMenu(it, more, opts); } }, icon('more'));
    const card = h('div.card', { 'data-key': key },
      th,
      h('div.meta', null,
        it.ava && !opts.noAva ? h('a', { href: it.chId ? '#/channel/' + it.chId : href }, h('img.ava', { src: it.ava, alt: '', loading: 'lazy' })) : '',
        h('div.t', null, h('a', { href }, h('h3', { title: it.title }, it.title)), h('div.sub', null, chLink, subline ? h('span.sl', null, subline) : ''),
          it.desc && opts.desc ? h('div.desc', null, it.desc) : '')),
      more);
    card._menu = a => itemMenu(it, a && a.x != null ? { ...a, closest: sel => card.closest(sel) } : a || more, { ...opts, ctx: true });
    if (key && key === nowKey()) paintNow(card, true);
    if (it.src === 'yt' && it.id) {
      // el ratón encima (o el dedo): se prepara, y al entrar empieza al momento
      let t = 0;
      const prep = () => { clearTimeout(t); t = setTimeout(() => prepare(it.id), 220); };
      card.addEventListener('mouseenter', prep);
      card.addEventListener('mouseleave', () => clearTimeout(t));
      card.addEventListener('touchstart', () => prepare(it.id), { passive: true });
    }
    return card;
  }
  const prepared = new Set();
  function prepare(id) {
    if (!id || prepared.has(id)) return;
    prepared.add(id);
    fetch('/api/yt/video?prep=1&id=' + id).catch(() => {});
  }
  function grid(items, opts) { return h('div.grid', null, items.map(it => card(it, opts))); }
  function skeleton(n = 12) {
    return h('div.grid.skel', null, Array.from({ length: n }, () => h('div.card', null, h('div.thumb'), h('div.line', { style: { width: '90%' } }), h('div.line', { style: { width: '60%' } }))));
  }

  // un feed con scroll infinito (y aviso claro si falla)
  function infinite(box, f, opts = {}) {
    const g = opts.rows ? h('div.row-list') : h('div.grid');
    const sentinel = h('div.loadmore', null, h('div.spin'));
    // (mientras llega la primera tanda: tarjetas grises con la forma de los vídeos)
    const sk = opts.skel ? skeleton(opts.skel) : null;
    if (sk) box.append(sk);
    box.append(g, sentinel);
    let busy = false, count = 0, dead = false;
    async function more() {
      if (busy || dead || f.done) return;
      busy = true;
      try {
        const items = await f.more();
        if (!g.isConnected) return;
        for (const it of items) g.append(card(it, opts));
        if (!count && opts.onFirst) opts.onFirst();
        count += items.length;
        if (f.done || !items.length) {
          sentinel.replaceChildren(count ? h('span.muted', null, opts.endText || '') : opts.empty ? opts.empty() : h('div.notice', null, h('h2', null, 'Nada por aquí'), h('p', null, opts.emptyText || 'No hay vídeos que enseñar.')));
          io.disconnect();
        }
      } catch (e) {
        console.warn(e);
        sentinel.replaceChildren(errorBox(e, () => { sentinel.replaceChildren(h('div.spin')); more(); }, count ? 'No se pudieron cargar más' : 'No se pudo cargar'));
      } finally {
        busy = false;
        if (sk && sk.isConnected) sk.remove();
        // si aún se ve el final, otra tanda
        if (g.isConnected && !f.done && sentinel.querySelector('.spin')) {
          const r = sentinel.getBoundingClientRect();
          if (r.top < innerHeight + 600) setTimeout(more, 50);
        }
      }
    }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { root: $('#main'), rootMargin: '900px' });
    io.observe(sentinel);
    more();
    return { stop: () => { dead = true; io.disconnect(); } };
  }

  /* ---------- menú de un vídeo ---------- */
  function itemMenu(it, anchor, opts = {}) {
    const key = it.key || (it.src === 'local' ? it.key : 'yt:' + it.id);
    const m = Journal.meta(it);
    const items = [];
    if (opts.ctx) {
      // (con clic derecho o manteniendo pulsado: también abrirlo)
      items.push({ icon: 'play', label: 'Ver ahora', fn: () => { location.hash = watchHref(it, opts.list); } });
      if (Player.item && it.src === 'yt') items.push({ icon: 'next', label: 'Ver después del que suena', fn: () => { Player.queueNext && Player.queueNext(it); toast('Lo verás después de este'); } });
      items.push('-');
    }
    items.push({ icon: 'newtab', label: 'Abrir en una pestaña nueva', fn: () => Tabs.open(watchHref(it, opts.list), it.title) });
    items.push({ icon: Journal.isOn('cola', key) ? 'inqueue' : 'queue', label: Journal.isOn('cola', key) ? 'Quitar de tu cola' : 'Añadir a tu cola', fn: () => toggleCola(it) });
    if (it.src !== 'local' || it.key.startsWith('yt:')) {
      items.push({ icon: 'later', label: Journal.isOn('wl', key) ? 'Quitar de Ver más tarde' : 'Guardar en Ver más tarde', fn: () => toggleLater(it) });
    }
    items.push({ icon: 'addlist', label: 'Guardar en una lista', fn: () => saveToList(it) });
    if (it.src === 'yt') items.push({ icon: 'download', label: 'Descargar', fn: () => download(it) });
    if (it.src === 'yt') items.push({ icon: 'link', label: 'Copiar enlace', fn: () => M4.copy('https://youtu.be/' + it.id) });
    if (it.chId) items.push({ icon: 'user', label: 'Ir al canal', fn: () => go('/channel/' + it.chId) });
    if (Journal.pos(key)) items.push({ icon: 'history', label: 'Marcar como no visto', fn: () => { Journal.add('pos', key, null, { p: 0, d: 0 }); Journal.add('hist', key, 'del'); refreshCard(key); } });
    if (opts.list && opts.listLocal) items.push('-', { icon: 'trash', label: 'Quitar de esta lista', fn: () => removeFromList(opts.list, [key]) });
    if (opts.later) items.push('-', { icon: 'trash', label: 'Quitar de Ver más tarde', fn: () => { Journal.add('wl', key, 'del'); M4.render(); } });
    if (opts.history) items.push('-', { icon: 'trash', label: 'Quitar del historial', fn: () => { Journal.add('hist', key, 'del'); M4.render(); } });
    if (it.src === 'yt') items.push('-', { icon: 'hide', label: 'No me interesa', fn: () => hideItem(it, anchor) });
    if (it.src === 'local' && !it.remote) {
      items.push('-');
      if (DESKTOP) items.push({ icon: 'folder', label: 'Mostrar en la carpeta', fn: () => api('/api/reveal?id=' + it.lid, { method: 'POST' }) });
      items.push({ icon: 'trash', label: 'Borrar del disco…', fn: () => deleteLocal(it) });
    }
    M4.popMenu(anchor, items);
  }
  function channelMenu(id, title, anchor) {
    M4.popMenu(anchor, [{ icon: 'user', label: 'Ir al canal' + (title ? ' ' + title : ''), fn: () => go('/channel/' + id) }, { icon: 'newtab', label: 'Abrir en una pestaña nueva', fn: () => Tabs.open('#/channel/' + id, title) },
      { icon: 'link', label: 'Copiar enlace del canal', fn: () => M4.copy('https://www.youtube.com/' + (id.startsWith('@') ? id : 'channel/' + id)) }]);
  }
  function refreshCard(key) {
    for (const c of document.querySelectorAll(`.card[data-key="${CSS.escape(key)}"] .prog`)) c.remove();
  }
  function hideItem(it, anchor) {
    const key = 'yt:' + it.id;
    Journal.add('hide', key, 'add', Journal.meta(it));
    M4.haptic('confirm');
    const c = anchor.closest('.card');
    if (c) c.style.display = 'none';
    toast('Vídeo oculto', { action: 'Deshacer', fn: () => { Journal.add('hide', key, 'del'); if (c) c.style.display = ''; } });
  }
  /* ---------- tu cola: vídeos para ir viendo poco a poco, en el orden en que los pones ---------- */
  const colaItems = () => Journal.cola().map(v => fromMeta(v)).filter(Boolean);
  function toggleCola(it) {
    const key = it.key || (it.src === 'local' ? it.key : 'yt:' + it.id);
    const on = Journal.toggle('cola', key, Journal.meta(it));
    M4.haptic(on ? 'confirm' : 'tap');
    for (const b of document.querySelectorAll(`.card[data-key="${CSS.escape(key)}"] .qbtn`)) {
      b.classList.toggle('on', on); b.title = on ? 'Quitar de tu cola' : 'Añadir a tu cola';
      b.replaceChildren(icon(on ? 'inqueue' : 'queue'));
    }
    const n = Journal.all('cola').length;
    // (si estás viendo algo, también va a lo siguiente: lo hace syncQueue al cambiar tu cola)
    toast(on ? 'En tu cola' + (n > 1 ? ' (' + n + ' vídeos)' : '') : 'Quitado de tu cola', on ? { action: 'Ver la cola', fn: () => go('/cola') } : {});
  }
  async function toggleLater(it) {
    const key = it.key || 'yt:' + it.id;
    const on = Journal.toggle('wl', key, Journal.meta(it));
    M4.haptic('confirm');
    toast(on ? 'Guardado en Ver más tarde' : 'Quitado de Ver más tarde');
    if (YT.connected() && it.id) YT.watchLater(it.id, on).catch(e => console.warn('ver más tarde en YouTube:', e.message));
  }
  /* ---------- «Guardar en…»: buscar, crear al momento y marcar ---------- */
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  function saveToList(it) {
    const m = Journal.meta(it);
    // (el orden se queda quieto mientras está abierta: si no, las listas saltarían al marcarlas)
    const order = Journal.lists().map(l => l.id);
    M4.sheet((box, close) => {
      box.classList.add('saveto');
      const q = h('input.field.stq', { type: 'search', placeholder: 'Busca o crea una lista', 'aria-label': 'Buscar o crear una lista', enterkeyhint: 'done', autocomplete: 'off' });
      const rows = h('div.stlist', { role: 'group', 'aria-label': 'Tus listas' });
      const mine = () => Journal.lists().sort((a, b) => (order.indexOf(a.id) + 1 || -1) - (order.indexOf(b.id) + 1 || -1));
      const create = () => {
        const n = q.value.trim();
        if (!n) { q.focus(); return; }
        const id = Journal.newList(n, { items: [m] });
        order.unshift(id);
        M4.haptic('confirm');
        toast('Guardado en «' + n + '»', { action: 'Abrir', fn: () => go('/list/' + id) });
        q.value = '';
        paint();
      };
      const row = l => {
        const on = Journal.inList(l.id, m.key);
        const n = l.items.length;
        return h('button.strow' + (on ? '.on' : ''), { type: 'button', role: 'checkbox', 'aria-checked': on ? 'true' : 'false', onclick: () => {
          Journal.setInList(l.id, m, !on);
          M4.haptic(on ? 'tap' : 'confirm');
          paint();
        } },
          h('span.stcov', null, l.thumb ? h('img', { src: l.thumb, alt: '', loading: 'lazy' }) : icon('list')),
          h('span.stname', null, h('b', null, l.name), h('small', null, n ? n + (n === 1 ? ' vídeo' : ' vídeos') : 'Vacía')),
          h('span.stck', null, icon('check')));
      };
      const paint = () => {
        const all = mine(), t = norm(q.value);
        const shown = all.filter(l => !t || norm(l.name).includes(t));
        const exact = all.some(l => norm(l.name) === t);
        rows.replaceChildren(
          t && !exact ? h('button.strow.stnew', { type: 'button', onclick: create }, h('span.stcov', null, icon('plus')), h('span.stname', null, h('b', null, 'Crear «' + q.value.trim() + '»'), h('small', null, 'Una lista nueva, con este vídeo'))) : '',
          ...shown.map(row),
          !all.length && !t ? h('p.stempty', null, 'Aún no tienes listas. Escribe un nombre arriba y pulsa Intro para crear la primera.') : '');
      };
      q.addEventListener('input', paint);
      q.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const t = norm(q.value);
        const l = t && Journal.lists().find(x => norm(x.name) === t);
        if (l) { if (!Journal.inList(l.id, m.key)) Journal.setInList(l.id, m, true); q.value = ''; paint(); } else create();
      });
      box.append(h('div.sthead', null, h('h2', null, 'Guardar en…'), h('div.stvid', null, it.thumb ? h('img', { src: it.thumb, alt: '' }) : '', h('span', null, it.title || m.title || ''))),
        q, rows,
        h('div.btns', null, h('button.btn.ghost', { type: 'button', onclick: () => { close(); listEditor({ add: m }); } }, icon('edit'), 'Lista nueva con más opciones'), h('button.btn.acc', { type: 'button', onclick: () => close() }, 'Hecho')));
      paint();
    });
  }
  function download(it) {
    M4.modal((box, close) => {
      const opts = [['', 'La mejor calidad'], ['1080', '1080p (Full HD)'], ['720', '720p (HD)'], ['480', '480p'], ['360', '360p (ocupa poco)'], ['audio', 'Solo el sonido']];
      box.append(h('h2', null, 'Descargar'), h('p', null, it.title),
        ...opts.map(([q, label]) => h('button.opt', { onclick: async () => {
          close();
          try {
            await api('/api/download', { json: { id: it.id, q, title: it.title } });
            toast('Descargando «' + (it.title || 'vídeo') + '»', { action: 'Ver', fn: () => go('/downloads') });
          } catch (e) { toast('No se pudo descargar: ' + e.message); }
        } }, icon(q === 'audio' ? 'vol' : 'download'), h('span', null, label))),
        h('p', { style: { fontSize: '12px' } }, 'Se guarda en ' + (local.downloads || 'tu carpeta de vídeos') + ' y aparece en «Mis vídeos».'),
        h('div.btns', null, h('button.btn.ghost', { onclick: () => close() }, 'Cancelar')));
    });
  }
  async function deleteLocal(it) {
    if (!await M4.confirm('¿Borrar este vídeo del disco?', `«${it.file || it.title}» se borrará para siempre.`, 'Borrar', true)) return;
    try { await api('/api/delete?id=' + it.lid, { method: 'POST' }); toast('Borrado'); localAt = 0; M4.render(); }
    catch (e) { toast(e.message); }
  }

  /* ---------- iconos que faltaban (se añaden a los de la página) ---------- */
  (() => {
    const at = document.getElementById('i-list');
    if (!at) return;
    const S = (id, d) => `<symbol id="i-${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`;
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tmp.innerHTML = [
      S('grip', '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></g>'),
      S('shuffle', '<path d="M3 7h3.2c2 0 3.1.9 4.2 2.6l3.2 5c1.1 1.6 2.3 2.4 4.2 2.4H21M3 17h3.2c1.3 0 2.3-.4 3.1-1.2M14.4 8.2c.8-.8 1.8-1.2 3.1-1.2H21M18 4l3 3-3 3M18 14l3 3-3 3"/>'),
      S('edit', '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3zM14 8l2.5 2.5"/>'),
      S('copy', '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2"/><path d="M15.5 8.5V6.2a2.2 2.2 0 0 0-2.2-2.2H6.2A2.2 2.2 0 0 0 4 6.2v7.1a2.2 2.2 0 0 0 2.2 2.2h2.3"/>'),
      S('select', '<rect x="3.5" y="4.5" width="6" height="6" rx="1.6"/><path d="M5 7.6l1.1 1.1 2-2.3M13 7.5h7.5M3.5 13.5h6v6h-6zM13 16.5h7.5"/>'),
      S('plus', '<path d="M12 5v14M5 12h14"/>'),
    ].join('');
    at.parentNode.append(...tmp.childNodes);
  })();

  const human = s => { const m = Math.round((+s || 0) / 60); if (m < 1) return s > 0 ? 'menos de 1 min' : ''; if (m < 60) return m + ' min'; return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };
  const nVideos = n => n + (n === 1 ? ' vídeo' : ' vídeos');

  /* ---------- lo que suena: marcado en todas partes (miniaturas, tu cola, tus listas) ---------- */
  const nowKey = () => Player.item ? Player.keyOf(Player.item) : '';
  const eq = () => h('span.eq', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  function paintNow(el, on) {
    el.classList.toggle('now', on);
    if (!el.classList.contains('card')) return;
    const th = el.querySelector('.thumb'), b = el.querySelector('.nowtag');
    if (on && !b && th) th.append(h('span.nowtag', null, eq(), 'Reproduciendo'));
    if (!on && b) b.remove();
  }
  function markNow() {
    const k = nowKey();
    for (const el of document.querySelectorAll('.card[data-key], .vrow[data-key]:not(.pinned)')) {
      const on = !!k && el.dataset.key === k;
      if (on !== el.classList.contains('now')) paintNow(el, on);
    }
    // (en pausa, las barritas se paran)
    document.documentElement.classList.toggle('m4-paused', !Player.playing);
  }
  let markT = 0;
  const markSoon = () => { clearTimeout(markT); markT = setTimeout(markNow, 30); };
  M4.on('player:open', markSoon); M4.on('player:ended', markSoon); M4.on('rendered', markSoon);
  for (const md of [Player.video, Player.audio]) for (const ev of ['play', 'playing', 'pause', 'emptied']) md.addEventListener(ev, markSoon);

  /* ---------- filas de vídeos (tu cola, tus listas): mover, quitar, elegir ---------- */
  // o: { href (false: sin enlace), drag, num, select, onRemove, removeLabel, extra, menu (false: sin ⋮), sub }
  function vrow(it, o = {}) {
    const key = it.key || (it.src === 'local' ? it.key : 'yt:' + it.id);
    const link = o.href !== false;
    const href = link ? o.href || watchHref(it) : null;
    const A = link ? 'a' : 'span';
    const w = Journal.watched(key);
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', src: it.thumb || '', hidden: !it.thumb });
    const th = h(A + '.vthumb', { href, tabindex: link ? -1 : null }, img, !it.thumb ? h('div.ph', null, icon('film')) : '',
      it.durText || it.dur ? h('span.dur', null, it.durText || dur(it.dur)) : '',
      w ? h('div.prog', { style: { width: Math.max(4, w * 100) + '%' } }) : '');
    img.onerror = () => {
      img.hidden = true;
      if (!th.querySelector('.ph')) img.after(h('div.ph', null, icon('film')));
      if (it.src === 'local' && it.native !== false && !it.remote) wantThumb(it, img);
    };
    const more = o.menu === false ? null : h('button.ib.vmore', { type: 'button', 'aria-label': 'Más opciones', onclick: e => { e.preventDefault(); e.stopPropagation(); itemMenu(it, more, o.menu || {}); } }, icon('more'));
    const sub = [it.channel, o.sub].filter(Boolean).join(' · ');
    const row = h('div.vrow', { 'data-key': key },
      o.select ? h('span.vsel', null, h('input', { type: 'checkbox', tabindex: -1, 'aria-label': 'Elegir' })) : '',
      o.drag ? h('button.grip', { type: 'button', 'aria-label': 'Mover (arrastra, o usa las flechas)', title: 'Arrastra para cambiar el orden' }, icon('grip')) : '',
      o.num != null ? h('span.vnum', null, h('b', null, o.num), eq()) : '',
      th,
      h(A + '.vinfo', { href }, h('b.vt', { title: it.title || '' }, it.title || 'Vídeo'),
        h('span.vs', null, h('span.vnow', null, eq(), 'Reproduciendo'), sub ? h('span.vch', null, sub) : '')),
      o.extra || '',
      o.onRemove ? h('button.ib.vx', { type: 'button', title: o.removeLabel || 'Quitar', 'aria-label': o.removeLabel || 'Quitar', onclick: e => { e.preventDefault(); e.stopPropagation(); o.onRemove(it, row); } }, icon('close')) : '',
      more || '');
    if (more) row._menu = a => itemMenu(it, a && a.x != null ? { ...a, closest: sel => row.closest(sel) } : a || more, { ...(o.menu || {}), ctx: true });
    if (key && key === nowKey()) row.classList.add('now');
    return row;
  }
  const fadeOut = el => new Promise(r => { if (!el) return r(); el.classList.add('gone'); setTimeout(r, 190); });

  // arrastrar para cambiar el orden: por el asa (⠿), con el ratón o con el dedo (y con las flechas del teclado)
  function scrollParent(el) {
    for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) {
      const ov = getComputedStyle(x).overflowY;
      if ((ov === 'auto' || ov === 'scroll') && x.scrollHeight > x.clientHeight + 2) return x;
    }
    return $('#main') || document.scrollingElement;
  }
  function sortable(box, onDrop) {
    box.classList.add('sortbox');
    const isRow = x => x && x.dataset && x.dataset.key && !x.classList.contains('pinned');
    const rows = () => [...box.children].filter(isRow);
    const keys = () => rows().map(x => x.dataset.key);
    const sib = (row, dir) => { let x = row[dir]; while (x && !isRow(x)) x = x[dir]; return x; };
    // (que el dedo en el asa no mueva la página, ni la hoja, ni el «tirar para refrescar»)
    box.addEventListener('touchstart', e => { if (e.target.closest('.grip')) e.stopPropagation(); }, { passive: true });
    box.addEventListener('keydown', e => {
      const g = e.target.closest('.grip');
      if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const row = g.closest('[data-key]'), list = rows(), i = list.indexOf(row), j = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= list.length) return;
      if (j < i) list[j].before(row); else list[j].after(row);
      g.focus();
      onDrop(keys());
    });
    box.addEventListener('pointerdown', e => {
      const g = e.target.closest('.grip');
      if (!g || !box.contains(g) || e.button > 0) return;
      const row = g.closest('[data-key]');
      if (!isRow(row)) return;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch {}
      const sc = scrollParent(box), before = keys().join('\n');
      const top0 = row.offsetTop, y0 = e.clientY, s0 = sc.scrollTop;
      let y = y0, raf = 0;
      row.classList.add('dragging'); box.classList.add('sorting');
      // (sin esto, el navegador «corrige» el desplazamiento al mover filas y la fila da saltos)
      const anchor = sc.style.overflowAnchor;
      sc.style.overflowAnchor = 'none';
      M4.haptic('long');
      // los de al lado se apartan con una animación cortita
      const flip = (el, fn) => { const a = el.offsetTop; fn(); const b = el.offsetTop; el.style.transition = 'none'; el.style.transform = `translateY(${a - b}px)`; void el.offsetHeight; el.style.transition = ''; el.style.transform = ''; };
      const step = () => {
        const want = top0 + (y - y0) + (sc.scrollTop - s0), mid = want + row.offsetHeight / 2;
        for (let n = 0; n < 200; n++) {
          const p = sib(row, 'previousElementSibling'), nx = sib(row, 'nextElementSibling');
          // (se mueve el de al lado, no la fila que llevas: así no se pierde el dedo ni el ratón)
          if (p && mid < p.offsetTop + p.offsetHeight / 2) flip(p, () => row.after(p));
          else if (nx && mid > nx.offsetTop + nx.offsetHeight / 2) flip(nx, () => row.before(nx));
          else break;
          M4.haptic('tick');
        }
        row.style.transform = `translateY(${want - row.offsetTop}px)`;
      };
      // cerca del borde, la lista se desplaza sola
      const loop = () => {
        const r = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
        const top = Math.max(r.top, 0) + 60, bottom = Math.min(r.bottom, innerHeight) - 60;
        const v = y < top ? -Math.ceil((top - y) / 5) : y > bottom ? Math.ceil((y - bottom) / 5) : 0;
        if (v) { const s = sc.scrollTop; sc.scrollTop += v; if (sc.scrollTop !== s) step(); }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      const pid = e.pointerId;
      const move = ev => { if (ev.pointerId !== pid) return; y = ev.clientY; step(); };
      const up = ev => {
        if (ev.pointerId !== pid) return;
        cancelAnimationFrame(raf);
        removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true);
        row.classList.remove('dragging'); row.style.transform = '';
        box.classList.remove('sorting');
        sc.style.overflowAnchor = anchor;
        const now = keys();
        if (now.join('\n') !== before) { M4.haptic('confirm'); onDrop(now); }
      };
      addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
    });
  }

  /* ---------- tu cola: lo que suena arriba y lo que viene después, en orden ---------- */
  // (se mueve, se quita y se vacía al momento; el reproductor sigue el mismo orden)
  const live = new Set(); // lo que se repinta al cambiar tu cola o lo que suena
  let liveT = 0;
  function colaChanged() {
    clearTimeout(liveT);
    liveT = setTimeout(() => {
      for (const f of live) { if (!f.el.isConnected) { live.delete(f); continue; } if (!f.el.querySelector('.dragging')) f(); }
      syncQueue();
    }, 0);
  }
  const paintQ = key => {
    const on = Journal.isOn('cola', key);
    for (const b of document.querySelectorAll(`.card[data-key="${CSS.escape(key)}"] .qbtn`)) {
      b.classList.toggle('on', on); b.title = on ? 'Quitar de tu cola' : 'Añadir a tu cola';
      b.replaceChildren(icon(on ? 'inqueue' : 'queue'));
    }
  };
  M4.on('journal', ev => {
    if (ev && ev.y === 'cola') paintQ(ev.k);
    if (!ev || ev.y === 'cola' || (ev.y === 'ord' && ev.k === 'cola')) colaChanged();
  });
  M4.on('player:open', colaChanged); M4.on('player:info', colaChanged);
  setInterval(() => { for (const f of live) if (f.el.isConnected && f.tick) f.tick(); }, 10000);

  // lo siguiente del reproductor = lo de antes de tu cola (p. ej. «Ver después del que suena») + tu cola + lo demás
  const colaSeen = new Set();
  function syncQueue() {
    if (!Player.item) return;
    const k = nowKey(), all = colaItems();
    all.forEach(x => colaSeen.add(Player.keyOf(x)));
    const isC = x => colaSeen.has(Player.keyOf(x));
    const cur = Player.queue, i = cur.findIndex(isC);
    const head = i > 0 ? cur.slice(0, i) : [];
    const tail = cur.slice(Math.max(0, i)).filter(x => !isC(x));
    const next = [...head, ...all.filter(x => Player.keyOf(x) !== k), ...tail];
    if (next.map(Player.keyOf).join('\n') !== cur.map(Player.keyOf).join('\n')) Player.setQueue(next);
  }

  function colaRemove(keys, msg) {
    const metas = new Map(Journal.cola().map(v => [v.key, Journal.clean(v)]));
    const order = [...metas.keys()];
    for (const k of keys) Journal.add('cola', k, 'del');
    M4.haptic('tap');
    toast(msg || (keys.length === 1 ? 'Quitado de tu cola' : 'Tu cola está vacía'), { action: 'Deshacer', fn: () => {
      for (const k of keys) if (metas.has(k)) Journal.add('cola', k, 'add', metas.get(k));
      Journal.setOrder('cola', order);
    } });
  }
  // lo que suena, para enseñarlo (con su título y su portada aunque aún no hayan llegado)
  function playingItem(prefer) {
    const p = prefer || Player.item;
    if (!p) return null;
    const k = Player.keyOf(p), inCola = colaItems().find(x => Player.keyOf(x) === k);
    if (inCola) return inCola;
    const inf = Player.item && Player.keyOf(Player.item) === k ? Player.info : null;
    return { ...p, key: k, title: p.title || (inf && inf.title) || '', channel: p.channel || (inf && inf.channel) || '',
      thumb: p.thumb || (p.id ? `https://i.ytimg.com/vi/${p.id}/hqdefault.jpg` : ''), dur: p.dur || (inf && inf.duration) || Player.duration || 0 };
  }

  // compact: el cuadro de la página del vídeo (lo que suena fijo arriba); si no, la página de tu cola
  function colaView(o = {}) {
    const el = h('div.colaview' + (o.compact ? '.colabox' : ''));
    let sumEl = null;
    const summary = (rest, playing) => {
      const left = rest.reduce((a, x) => a + (+x.dur || 0), 0) + (playing && Player.item ? Math.max(0, Player.duration - Player.time) : 0);
      return [nVideos(rest.length) + (o.compact ? ' después' : ''), left > 0 ? 'quedan ' + human(left) : ''].filter(Boolean).join(' · ');
    };
    const paint = () => {
      const cur = o.compact ? playingItem(o.cur) : Player.item ? playingItem() : null;
      const k = cur ? Player.keyOf(cur) : '';
      const all = colaItems();
      const inCola = !!k && all.some(x => Player.keyOf(x) === k);
      // en la página de la cola, lo que suena se queda en su sitio (si está en la cola)
      const list = o.compact || !inCola ? all.filter(x => Player.keyOf(x) !== k) : all;
      const rest = all.filter(x => Player.keyOf(x) !== k);
      if (o.compact) el.hidden = !rest.length;
      sumEl = h('small.colasum', null, summary(rest, !!cur));
      const vaciar = h('button.btn.ghost.sm', { type: 'button', onclick: () => colaRemove(all.map(x => Player.keyOf(x)), 'Tu cola está vacía') }, icon('trash'), 'Vaciar');
      const box = h('div.vlist' + (o.compact ? '.mini' : ''));
      list.forEach((x, i) => box.append(vrow(x, { drag: list.length > 1, num: i + 1, onRemove: (y, r) => fadeOut(r).then(() => colaRemove([Player.keyOf(y)])), removeLabel: 'Quitar de tu cola', menu: { cola: true } })));
      sortable(box, keys => Journal.setOrder('cola', inCola && o.compact ? [k, ...keys] : keys));
      const pinned = cur && (o.compact || !inCola) ? vrow(cur, { menu: false, href: o.compact ? false : null }) : null;
      if (pinned) pinned.classList.add('pinned', 'now');
      if (o.compact) {
        el.replaceChildren(
          h('div.colahead', null, icon('queue'), h('div.colaht', null, h('b', null, 'Tu cola'), sumEl), vaciar, h('a.btn.ghost.sm', { href: '#/cola' }, 'Ver')),
          pinned || '', rest.length ? h('div.colanext', null, 'A continuación') : '', box);
        return;
      }
      if (!all.length && !pinned) {
        el.replaceChildren(h('div.notice', null, icon('queue', 'big'), h('h2', null, 'Tu cola está vacía'), h('p', null, 'Pon vídeos con el botón que sale encima de las portadas, o con ⋮ → «Añadir a tu cola». Se ven en orden, uno detrás de otro, y cada uno se quita solo al terminarlo.')));
        return;
      }
      el.replaceChildren(
        h('div.colatop', null, sumEl, h('span.muted', null, 'Arrastra ⠿ para cambiar el orden'), all.length ? vaciar : ''),
        pinned ? h('div.colanext', null, 'Ahora') : '', pinned || '',
        pinned && list.length ? h('div.colanext', null, 'A continuación') : '',
        list.length ? box : h('p.muted.colaempty', null, 'No hay nada más en tu cola.'));
    };
    paint.el = el;
    paint.tick = () => { if (sumEl && sumEl.isConnected) { const k = nowKey(); sumEl.textContent = summary(colaItems().filter(x => Player.keyOf(x) !== k), !!Player.item); } };
    live.add(paint);
    paint();
    return el;
  }

  /* ---------- «Seguir viendo» ---------- */
  // Lo que quitas de aquí (la X) sigue en tu historial: solo se esconde de esta fila (apunte 'cv',
  // que se sincroniza con tus otros aparatos) hasta que lo vuelvas a ver.
  const contHidden = (k, p) => { const e = Journal.get('cv', k); return !!e && e.op === 'add' && (!p || e.t >= p.t); };
  function continueItems(filter, max = 8) {
    const out = [];
    for (const e of Journal.all('hist')) {
      const p = Journal.pos(e.k);
      if (!p || !p.d || p.p < 10 || p.p > p.d - 20 || !e.v) continue;
      if (contHidden(e.k, p)) continue;
      const v = e.v;
      if (filter && !filter(v)) continue;
      let it = null;
      if (v.src === 'local') {
        const lv = local.videos.find(x => x.id === v.lid || x.key === v.key);
        if (!lv) continue;
        it = localItem(lv);
      } else if (v.id) it = { type: 'video', src: 'yt', id: v.id, key: e.k, title: v.title, channel: v.ch, chId: v.chId, thumb: v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, dur: v.dur, durText: v.dur ? dur(v.dur) : '' };
      if (!it) continue;
      it._ck = e.k;
      out.push(it);
      if (out.length >= max) break;
    }
    return out;
  }
  // la fila de «Seguir viendo», con su X en cada vídeo y «Quitar todo» (y deshacer)
  function contShelf(filter, o = {}) {
    const sec = h('section.shelf.contshelf');
    const hide = async (list, el) => {
      if (!list.length) return;
      const keys = list.map(x => x._ck || x.key);
      await fadeOut(el);
      for (const k of keys) Journal.add('cv', k, 'add');
      M4.haptic('confirm');
      paint();
      toast(keys.length === 1 ? 'Quitado de «Seguir viendo»' : 'Quitados ' + keys.length + ' vídeos de «Seguir viendo»', { action: 'Deshacer', fn: () => { for (const k of keys) Journal.add('cv', k, 'del'); paint(); } });
    };
    const paint = () => {
      const cont = continueItems(filter);
      sec.hidden = !cont.length;
      const old = sec.querySelector('.hscroll'), sl = old ? old.scrollLeft : 0;
      const mk = it => card(it, { onRemove: (x, el) => hide([x], el), removeLabel: 'Quitar de «Seguir viendo»' });
      const body = o.row ? h('div.hscroll', null, cont.map(mk)) : h('div.grid', null, cont.map(mk));
      sec.replaceChildren(h('div.shelfhead', null, h('h2', null, icon('history'), 'Seguir viendo'),
        h('div.shacts', null, h('button.more2.quiet', { type: 'button', title: 'Quitar todos de esta fila (siguen en tu historial)', onclick: () => hide(continueItems(filter, Infinity)) }, 'Quitar todo'),
          o.more ? h('a.more2', { href: '#/history' }, 'Ver todo') : '')), body);
      if (sl) body.scrollLeft = sl;
    };
    paint();
    sec._paint = paint;
    return sec;
  }
  const fromMeta = v => v.src === 'local'
    ? (local.videos.find(x => x.id === v.lid || x.key === v.key) ? localItem(local.videos.find(x => x.id === v.lid || x.key === v.key)) : null)
    : v.id ? { type: 'video', src: 'yt', id: v.id, key: v.key || 'yt:' + v.id, title: v.title, channel: v.ch, chId: v.chId, thumb: v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, dur: v.dur, durText: v.dur ? dur(v.dur) : '' } : null;

  /* ---------- tus listas: ordenar, quitar, mover, duplicar ---------- */
  const mixes = new Map(); // lista → su orden al azar (con «Aleatorio»)
  const SORTS = [['manual', 'A mano'], ['recent', 'Añadidos hace poco'], ['title', 'Por título'], ['dur', 'Más cortos primero']];
  const getList = id => Journal.lists().find(x => x.id === id);
  function listItems(l, sort = l.sort) {
    const out = [];
    for (const v of l.items) { const x = fromMeta(v); if (x) { x._t = v._t; x._raw = v; out.push(x); } }
    if (sort === 'recent') out.sort((a, b) => b._t - a._t);
    else if (sort === 'title') out.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'es', { sensitivity: 'base', numeric: true }));
    else if (sort === 'dur') out.sort((a, b) => (a.dur || 1e9) - (b.dur || 1e9));
    return out;
  }
  const rawOf = x => x._raw ? Journal.clean(x._raw) : Journal.meta(x);
  function playList(l, mix) {
    let items = listItems(l);
    if (!items.length) return;
    if (mix) {
      items = items.slice();
      for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
      mixes.set(l.id, items.map(x => x.key));
    }
    go(watchHref(items[0]).slice(1) + '&mlist=' + l.id + (mix ? '&mix=1' : ''));
  }
  // lo que toca ver de una lista (en su orden, o en el del «Aleatorio»)
  function listQueue(id, mix) {
    const l = getList(id);
    if (!l) return null;
    let items = listItems(l);
    const ord = mix && mixes.get(id);
    if (ord) { const pos = new Map(ord.map((k, i) => [k, i])); items = items.filter(x => pos.has(x.key)).sort((a, b) => pos.get(a.key) - pos.get(b.key)); }
    return { l, items };
  }
  function removeFromList(id, keys) {
    const l = getList(id);
    if (!l || !keys.length) return;
    const raw = new Map(l.items.map(v => [v.key, Journal.clean(v)])), order = l.items.map(v => v.key);
    for (const k of keys) if (raw.has(k)) Journal.setInList(id, raw.get(k), false);
    M4.haptic('tap');
    toast(keys.length === 1 ? 'Quitado de «' + l.name + '»' : 'Quitados ' + keys.length + ' vídeos de «' + l.name + '»', { action: 'Deshacer', fn: () => {
      for (const k of keys) if (raw.has(k)) Journal.setInList(id, raw.get(k), true);
      Journal.setOrder(id, order);
    } });
  }
  function moveToList(from, keys, to) {
    const a = getList(from), b = getList(to);
    if (!a || !b || !keys.length) return;
    const raw = new Map(a.items.map(v => [v.key, Journal.clean(v)])), order = a.items.map(v => v.key);
    const had = new Set(keys.filter(k => Journal.inList(to, k)));
    for (const k of keys) if (raw.has(k)) { if (!had.has(k)) Journal.setInList(to, raw.get(k), true); Journal.setInList(from, raw.get(k), false); }
    M4.haptic('confirm');
    toast((keys.length === 1 ? 'Movido' : 'Movidos ' + keys.length + ' vídeos') + ' a «' + b.name + '»', { action: 'Deshacer', fn: () => {
      for (const k of keys) if (raw.has(k)) { Journal.setInList(from, raw.get(k), true); if (!had.has(k)) Journal.setInList(to, raw.get(k), false); }
      Journal.setOrder(from, order);
    } });
  }
  function dupList(l) {
    const id = Journal.newList(l.name + ' (copia)', { desc: l.desc, cover: l.cover, items: l.items.map(Journal.clean) });
    if (l.sort !== 'manual') Journal.setField(id, 'sort', l.sort);
    M4.haptic('confirm');
    toast('Lista duplicada', { action: 'Abrir', fn: () => go('/list/' + id) });
    return id;
  }
  function delList(l, after) {
    Journal.deleteList(l.id);
    M4.haptic('confirm');
    if (after) after();
    toast('Lista «' + l.name + '» borrada', { action: 'Deshacer', fn: () => { Journal.add('pl', l.id, 'name', { n: l.name }); M4.render(); } });
  }
  function listMenu(l, anchor, onPage) {
    M4.popMenu(anchor, [
      !onPage ? { icon: 'list', label: 'Abrir la lista', fn: () => go('/list/' + l.id) } : null,
      l.items.length ? { icon: 'play', label: 'Ver todo', fn: () => playList(l, false) } : null,
      l.items.length > 1 ? { icon: 'shuffle', label: 'Aleatorio', fn: () => playList(l, true) } : null,
      !onPage ? { icon: 'newtab', label: 'Abrir en una pestaña nueva', fn: () => Tabs.open('#/list/' + l.id, l.name) } : null,
      '-',
      { icon: 'edit', label: 'Editar la lista', fn: () => listEditor({ id: l.id }) },
      { icon: 'copy', label: 'Duplicar', fn: () => { const id = dupList(l); if (!onPage) M4.render(); else go('/list/' + id); } },
      '-',
      { icon: 'trash', label: 'Borrar la lista', fn: () => delList(l, () => onPage ? go('/lists') : M4.render()) },
    ]);
  }
  const listCard = l => ({ type: 'playlist', local: true, id: l.id, title: l.name, count: nVideos(l.items.length), thumb: l.thumb,
    channel: l.desc || (l.items.length ? 'Lista de Mix4Up · ' + human(l.dur) : 'Lista vacía') });

  // todos los vídeos que tienes a mano (para añadirlos a una lista): de dónde viene cada uno
  const SRCS = [['all', 'Todo'], ['cola', 'Tu cola'], ['wl', 'Ver más tarde'], ['hist', 'Historial'], ['like', 'Me gusta'], ['local', 'Mis vídeos'], ['lists', 'Otras listas']];
  function videoPool(skipList) {
    const by = new Map();
    const put = (x, src) => { if (!x || !x.key) return; let p = by.get(x.key); if (!p) { p = x; p._srcs = new Set(); by.set(x.key, p); } p._srcs.add(src); };
    for (const v of Journal.cola()) put(fromMeta(v), 'cola');
    for (const y of ['wl', 'hist', 'like']) for (const e of Journal.all(y)) if (e.v) put(fromMeta({ ...e.v, key: e.k }), y);
    for (const v of local.videos) put(localItem(v), 'local');
    for (const l of Journal.lists()) if (l.id !== skipList) for (const v of l.items) put(fromMeta(v), 'lists');
    return [...by.values()];
  }
  const ytLinkId = s => { const m = String(s || '').trim().match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})/) || String(s || '').trim().match(/^([A-Za-z0-9_-]{11})$/); return m ? m[1] : ''; };

  // crear o cambiar una lista: nombre, descripción, portada y sus vídeos, todo en el mismo sitio
  // o: { id (cambiar esa lista), add (un vídeo que ya va dentro), focusAdd }
  function listEditor(o = {}) {
    const l = o.id ? getList(o.id) : null;
    if (o.id && !l) return;
    const sel = l ? listItems(l, 'manual') : [];
    if (o.add) { const x = fromMeta(o.add) || (o.add.key ? { ...o.add, type: 'video' } : null); if (x && !sel.some(y => y.key === x.key)) sel.push(x); }
    const sel0 = sel.map(x => x.key).join('\n');
    let cover = l ? l.cover : '', src = 'all', more = 0;
    const pool = videoPool(l && l.id);
    M4.sheet((box, close) => {
      box.classList.add('led');
      const name = h('input.field.ledname', { type: 'text', value: l ? l.name : '', placeholder: 'Nombre de la lista', 'aria-label': 'Nombre de la lista', maxlength: 120, enterkeyhint: 'done' });
      const desc = h('textarea.field.leddesc', { rows: 2, placeholder: 'Descripción (si quieres)', 'aria-label': 'Descripción', maxlength: 2000 });
      desc.value = l ? l.desc : '';
      const cov = h('div.ledcov');
      const strip = h('div.ledstrip');
      const selHead = h('div.ledh');
      const selBox = h('div.vlist.mini.ledsel');
      const q = h('input.field', { type: 'search', placeholder: 'Busca en tu historial, tu cola, tus vídeos… o pega un enlace', 'aria-label': 'Buscar vídeos para añadir', autocomplete: 'off' });
      const chips = h('div.chips.ledsrc');
      const cand = h('div.vlist.mini.ledcand');
      const ok = h('button.btn.acc', { type: 'button' }, l ? 'Guardar' : 'Crear lista');
      const has = k => sel.some(x => x.key === k);
      const toggle = x => {
        const i = sel.findIndex(y => y.key === x.key);
        if (i >= 0) sel.splice(i, 1); else sel.push(x);
        M4.haptic(i >= 0 ? 'tap' : 'tick');
        paintSel(); paintCand();
      };
      const coverItem = () => (cover && sel.find(x => x.key === cover)) || sel[0];
      const paintCover = () => {
        if (cover && !sel.some(x => x.key === cover)) cover = '';
        const c = coverItem();
        cov.replaceChildren(c && c.thumb ? h('img', { src: c.thumb, alt: '' }) : h('div.ph', null, icon('list')),
          h('span.ledcount', null, sel.length ? nVideos(sel.length) : 'Sin vídeos'));
        strip.hidden = !sel.length;
        const pick = (k, kids, label) => h('button.ledpick' + (cover === k ? '.on' : ''), { type: 'button', title: label, 'aria-label': label, 'aria-pressed': cover === k ? 'true' : 'false', onclick: () => { cover = k; paintCover(); } }, kids);
        strip.replaceChildren(h('small', null, 'Portada'), pick('', h('span', null, 'Auto'), 'Automática: la del primer vídeo'),
          ...sel.slice(0, 16).map(x => pick(x.key, x.thumb ? h('img', { src: x.thumb, alt: '' }) : icon('film'), 'Usar «' + (x.title || 'este vídeo') + '» de portada')));
      };
      const paintSel = () => {
        const total = sel.reduce((a, x) => a + (+x.dur || 0), 0);
        selHead.replaceChildren(h('b', null, 'Vídeos de la lista'), h('small', null, sel.length ? nVideos(sel.length) + (total ? ' · ' + human(total) : '') : ''));
        selBox.replaceChildren(...sel.map((x, i) => vrow(x, { href: false, menu: false, drag: sel.length > 1, num: i + 1, onRemove: y => toggle(y), removeLabel: 'Quitar de la lista' })));
        if (!sel.length) selBox.append(h('p.ledempty', null, 'Aún no hay vídeos. Añádelos aquí abajo (o luego, con ⋮ → «Guardar en una lista»).'));
        paintCover();
      };
      sortable(selBox, keys => { sel.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key)); paintSel(); });
      const paintChips = () => chips.replaceChildren(...SRCS.filter(([k]) => k === 'all' || pool.some(x => x._srcs.has(k)))
        .map(([k, label]) => h('button.chip' + (src === k ? '.on' : ''), { type: 'button', onclick: () => { src = k; more = 0; paintChips(); paintCand(); } }, label)));
      const paintCand = () => {
        const t = norm(q.value), words = t.split(/\s+/).filter(Boolean);
        const yid = ytLinkId(q.value);
        let list = pool.filter(x => (src === 'all' || x._srcs.has(src)) && words.every(w => norm(x.title + ' ' + (x.channel || '')).includes(w)));
        if (yid && !pool.some(x => x.id === yid)) {
          const x = sel.find(y => y.id === yid) || { type: 'video', src: 'yt', id: yid, key: 'yt:' + yid, title: 'Vídeo de YouTube', channel: 'youtu.be/' + yid, thumb: `https://i.ytimg.com/vi/${yid}/hqdefault.jpg` };
          if (!x._asked) {
            x._asked = true;
            YT.watch(yid).then(w => { if (w && w.title) { x.title = w.title; x.channel = w.channel || ''; x.chId = w.chId || ''; if (box.isConnected) { paintCand(); paintSel(); } } }).catch(() => {});
          }
          list = [x];
        }
        const lim = 30 + more;
        cand.replaceChildren(...list.slice(0, lim).map(x => {
          const on = has(x.key);
          const r = vrow(x, { href: false, menu: false, extra: h('span.ib.vadd' + (on ? '.on' : ''), { 'aria-hidden': 'true' }, icon(on ? 'check' : 'plus')) });
          r.classList.add('pick'); r.classList.toggle('picked', on);
          r.setAttribute('role', 'checkbox'); r.setAttribute('aria-checked', on ? 'true' : 'false'); r.tabIndex = 0;
          r.onclick = () => toggle(x);
          r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(x); } };
          return r;
        }));
        if (list.length > lim) cand.append(h('button.btn.ghost.sm.ledmore', { type: 'button', onclick: () => { more += 60; paintCand(); } }, 'Ver ' + Math.min(60, list.length - lim) + ' más'));
        if (!list.length) cand.append(h('p.ledempty', null, pool.length ? 'Nada coincide. Prueba con otra palabra o pega un enlace de YouTube.' : 'Aquí saldrán los vídeos que veas, tu cola, Ver más tarde y tus vídeos. También puedes pegar un enlace de YouTube.'));
      };
      q.addEventListener('input', () => { more = 0; paintCand(); });
      const save = () => {
        const n = name.value.trim();
        if (!n) { name.classList.add('bad'); name.focus(); toast('Ponle un nombre a la lista'); return; }
        const metas = sel.map(rawOf);
        const d = desc.value.trim();
        if (!l) {
          const id = Journal.newList(n, { desc: d, cover, items: metas });
          close();
          M4.haptic('confirm');
          toast('Lista «' + n + '» creada');
          go('/list/' + id);
          return;
        }
        if (n !== l.name) Journal.renameList(l.id, n);
        Journal.setField(l.id, 'desc', d);
        Journal.setField(l.id, 'cover', cover);
        const had = new Set(l.items.map(v => v.key)), now = new Set(metas.map(x => x.key));
        for (const v of l.items) if (!now.has(v.key)) Journal.setInList(l.id, Journal.clean(v), false);
        for (const x of metas) if (!had.has(x.key)) Journal.setInList(l.id, x, true);
        const want = metas.map(x => x.key);
        const moved = sel.map(x => x.key).filter(k => had.has(k)).join('\n') !== l.items.map(v => v.key).filter(k => now.has(k)).join('\n');
        if (moved && l.sort !== 'manual') Journal.setField(l.id, 'sort', 'manual');
        const after = getList(l.id);
        if (after && after.items.map(v => v.key).join('\n') !== want.join('\n')) Journal.setOrder(l.id, want);
        close();
        M4.haptic('confirm');
        toast(sel.map(x => x.key).join('\n') !== sel0 || n !== l.name ? 'Lista guardada' : 'Guardado');
        if (!location.hash.startsWith('#/list/')) M4.render();
      };
      ok.onclick = save;
      name.addEventListener('input', () => name.classList.remove('bad'));
      name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
      box.append(h('h2', null, l ? 'Editar la lista' : 'Lista nueva'),
        h('div.ledtop', null, cov, h('div.ledfields', null, name, desc)),
        strip,
        h('section.ledsec', null, selHead, selBox),
        h('section.ledsec', null, h('div.ledh', null, h('b', null, 'Añadir vídeos')), q, chips, cand),
        h('div.btns.ledbtns', null, h('button.btn.ghost', { type: 'button', onclick: () => close() }, 'Cancelar'), ok));
      paintSel(); paintChips(); paintCand();
      if (o.focusAdd) setTimeout(() => { q.scrollIntoView({ block: 'start' }); if (innerWidth > 760) q.focus(); }, 60);
      else if (!l && innerWidth > 760) setTimeout(() => name.focus(), 40);
    });
  }

  function setView(cls, ...kids) { const v = view(); v.className = cls || ''; v.replaceChildren(...kids); $('#main').scrollTop = 0; return v; }
  const head = (title, ...right) => h('div.pagehead', null, h('h1', null, title), ...right);

  /* ---------- inicio ---------- */
  route(/^\/$/, async ({ alive }) => {
    const acct = await YT.account();
    YT.warm();
    const localP = loadLocal().catch(() => {});
    const box = setView('home');
    const connected = YT.connected();
    const mob = innerWidth <= 760;

    // un saludo (con tu nombre si has conectado la cuenta)
    const hr = new Date().getHours();
    const greet = hr < 6 ? 'Buenas noches' : hr < 14 ? 'Buenos días' : hr < 21 ? 'Buenas tardes' : 'Buenas noches';
    const me = connected ? YT.meCached() : null;
    const first = n => String(n || '').trim().split(/\s+/)[0];
    const hiName = h('span', null, me && me.name ? ', ' + first(me.name) : '');
    if (connected && !me) YT.me().then(m => { if (m && m.name && hiName.isConnected) hiName.textContent = ', ' + first(m.name); }).catch(() => {});
    const today = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    box.append(h('div.hello', null, h('small', null, today), h('h1', null, greet, hiName)));

    if (!connected) {
      box.append(h('div.banner', null, icon('user'), h('p', null, h('b', null, 'Conecta tu cuenta de YouTube'), h('br'), h('span.muted', null, 'Y aquí verás lo mismo que te recomienda YouTube, sin un solo Short. Mientras tanto, te enseño cosas parecidas a lo que ves.')),
        h('button.btn.acc', { onclick: () => SettingsPage.connect() }, 'Conectar')));
    }

    // accesos rápidos (en el PC ya están en el menú de la izquierda)
    if (mob) {
      const quick = h('div.quick');
      const paintQuick = () => {
        const n = x => x ? h('small', null, x) : '';
        const tile = (href, ic, label, count) => h('a', { href }, h('i', null, icon(ic)), h('span', null, label), n(count));
        quick.replaceChildren(
          tile('#/cola', 'queue', 'Tu cola', Journal.all('cola').length),
          tile('#/later', 'later', 'Ver más tarde', Journal.all('wl').length),
          tile('#/history', 'history', 'Historial', Journal.all('hist').length),
          tile('#/local', 'folder', 'Mis vídeos', (local.videos || []).length),
          tile('#/lists', 'list', 'Listas', Journal.lists().length),
          tile('#/downloads', 'download', 'Descargas'),
          tile('#/likes', 'like', 'Me gusta', Journal.all('like').length));
      };
      paintQuick();
      localP.then(() => { if (quick.isConnected) paintQuick(); });
      box.append(quick);
    }

    // tus canales, en una fila de caritas (como YouTube)
    if (mob && connected) {
      const subs = h('div.subrow.homesubs', { hidden: true });
      box.append(subs);
      YT.guideSubs().then(list => {
        if (!list || !list.length || !subs.isConnected) return;
        subs.replaceChildren(...list.slice(0, 20).map(c => h('a', { href: '#/channel/' + c.id }, c.thumb ? h('img', { src: c.thumb, alt: '', loading: 'lazy' }) : h('span.ph0', null, icon('user')), h('span', null, c.title))),
          h('a.all', { href: '#/subs' }, h('span.ph0', null, icon('subs')), h('span', null, 'Todas')));
        subs.hidden = false;
      }).catch(() => {});
    }

    // seguir viendo: en el móvil, una fila que se desliza (no una miniatura que ocupa toda la pantalla)
    // (tus vídeos se leen de fondo: al llegar, la fila se completa)
    if (Settings.get().homeContinue !== false) {
      const cs = contShelf(null, { row: mob, more: true });
      box.append(cs);
      localP.then(() => { if (cs.isConnected) cs._paint(); });
    }

    // las recomendaciones, con sus temas encima (se quedan pegados arriba al bajar)
    const chipsRow = h('div.chips', { hidden: true });
    const forYou = h('div.shelfhead.foryou', null, h('h2', null, icon('home'), connected ? 'Para ti' : 'Te puede gustar'));
    const feedBox = h('div');
    box.append(forYou, chipsRow, feedBox);
    const empty = () => h('div.notice', null, icon('search', 'big'), h('h2', null, connected ? 'YouTube no ha dado recomendaciones' : 'Empieza buscando algo'),
      h('p', null, connected ? 'Prueba a refrescar. Si sigue igual, vuelve a conectar tu cuenta en Ajustes.' : 'Busca un vídeo arriba o conecta tu cuenta: según lo que veas, aquí aparecerán recomendaciones.'),
      h('div.btns', null, h('button.btn.acc', { onclick: () => M4.render() }, icon('refresh'), 'Reintentar'), !connected ? h('button.btn', { onclick: () => SettingsPage.connect() }, 'Conectar con YouTube') : ''));
    let cur = null;
    const start = f => {
      if (cur) cur.stop();
      feedBox.replaceChildren();
      cur = infinite(feedBox, unwatched(f), { empty, skel: mob ? 3 : 8, onFirst: () => paintChips(f) });
    };
    const home = takeHome() || YT.home();
    let chipsDone = false;
    function paintChips(f) {
      if (chipsDone || !alive() || Settings.get().homeChips === false) return;
      const list = (f.chips || []).filter(c => c.token);
      if (!list.length) return;
      chipsDone = true;
      chipsRow.hidden = false;
      const all = h('button.chip.on', null, 'Todo');
      const set = b => { chipsRow.querySelectorAll('.chip').forEach(x => x.classList.toggle('on', x === b)); b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); };
      // al cambiar de tema: a donde empiezan las recomendaciones (no arriba del todo)
      const toFeed = () => { const m = $('#main'), y = chipsRow.offsetTop - 2; if (m.scrollTop > y) m.scrollTop = y; };
      all.onclick = () => { set(all); toFeed(); start(YT.home()); };
      chipsRow.replaceChildren(all, ...list.filter(c => !/^todo|^all$/i.test(c.label)).map(c => {
        const b = h('button.chip', null, c.label);
        b.onclick = () => { M4.haptic('tick'); set(b); toFeed(); start(YT.chipFeed(c.token)); };
        return b;
      }));
    }
    start(home);
  });
  // «Ocultar lo que ya has visto» (Ajustes → Inicio): fuera los vídeos vistos casi enteros.
  // Si una tanda se queda vacía, se pide otra (si no, el scroll infinito creería que se acabó).
  function unwatched(f) {
    if (!Settings.get().hideWatched) return f;
    const seen = it => it.type === 'video' && it.id && Journal.watched('yt:' + it.id) >= 0.9;
    return new Proxy(f, { get: (t, k) => k !== 'more' ? t[k] : async () => {
      for (let i = 0; i < 4; i++) {
        const items = (await t.more()).filter(it => !seen(it));
        if (items.length || t.done) return items;
      }
      return [];
    } });
  }
  // el inicio se empieza a pedir nada más abrir Mix4Up (para que salga ya)
  let homePre = null, homePreAt = 0;
  function preloadHome() {
    homePre = YT.home(); homePreAt = Date.now();
    const m = homePre.more.bind(homePre);
    const first = m().catch(e => { throw e; });
    let used = false;
    homePre.more = () => { if (!used) { used = true; return first; } return m(); };
  }
  function takeHome() { const f = homePre && Date.now() - homePreAt < 120e3 ? homePre : null; homePre = null; return f; }

  /* ---------- búsqueda ---------- */
  route(/^\/search$/, async ({ q }) => {
    const query = q.get('q') || '';
    const filter = q.get('f') || '';
    $('#q').value = query;
    const box = setView('');
    const chip = (f, label) => h('a.chip' + (filter === f ? '.on' : ''), { href: '#/search?q=' + encodeURIComponent(query) + (f ? '&f=' + f : '') }, label);
    box.append(h('div.chips', null, chip('', 'Todo'), chip('video', 'Vídeos'), chip('channel', 'Canales'), chip('playlist', 'Listas'), chip('local', 'Mis vídeos')));
    await loadLocal().catch(() => {});
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = norm(query).split(/\s+/).filter(Boolean);
    const mine = local.videos.filter(v => words.every(w => norm(v.title + ' ' + v.folder).includes(w))).map(localItem);
    if (filter === 'local') { box.append(mine.length ? h('div.row-list', null, mine.map(it => card(it, { desc: true }))) : h('div.notice', null, h('h2', null, 'Ninguno de tus vídeos coincide'))); return; }
    if (mine.length && !filter) box.append(h('section.shelf', null, h('h2', null, icon('folder'), 'En tus vídeos'), h('div.row-list', null, mine.slice(0, 4).map(it => card(it)))));
    // en el móvil, como YouTube: resultados con la miniatura grande
    infinite(box, YT.search(query, filter), { rows: innerWidth > 760, desc: true, emptyText: 'No hay resultados para «' + query + '».' });
  });

  /* ---------- suscripciones ---------- */
  route(/^\/subs$/, async () => {
    await YT.getCfg();
    const box = setView('');
    box.append(head('Suscripciones'));
    const chans = await YT.guideSubs().catch(() => []);
    if (chans.length) box.append(h('div.subrow', null, chans.slice(0, 60).map(c => h('a', { href: '#/channel/' + c.id }, c.thumb ? h('img', { src: c.thumb, alt: '', loading: 'lazy' }) : h('span.ph0', null, icon('user')), h('span', null, c.title)))));
    if (!YT.connected() && !Journal.all('sub').length) {
      box.append(h('div.notice', null, icon('subs', 'big'), h('h2', null, 'Aún no sigues a nadie'), h('p', null, 'Conecta tu cuenta de YouTube para ver tus suscripciones, o suscríbete a canales desde Mix4Up.'),
        h('div.btns', null, h('button.btn.acc', { onclick: () => SettingsPage.connect() }, 'Conectar con YouTube'))));
      return;
    }
    infinite(box, YT.subscriptions());
  });

  /* ---------- canal ---------- */
  route(/^\/channel\/([^/?]+)$/, async ({ m, q, alive }) => {
    const box = setView('', h('div.spin'));
    const info = await YT.channel(decodeURIComponent(m[1]));
    if (!alive()) return;
    const tab = q.get('tab') || 'videos';
    const subBtn = h('button.btn.fg');
    const localSub = () => Journal.isOn('sub', info.id);
    let subbed = info.subscribed || localSub();
    const paintSub = () => { subBtn.textContent = subbed ? 'Suscrito' : 'Suscribirse'; subBtn.className = 'btn ' + (subbed ? '' : 'fg'); };
    paintSub();
    subBtn.onclick = async () => {
      subbed = !subbed; paintSub();
      Journal.add('sub', info.id, subbed ? 'add' : 'del', { n: info.title, a: info.ava });
      if (YT.connected()) try { await YT.subscribe(info.id, subbed); } catch (e) { toast('YouTube no aceptó el cambio: ' + e.message); }
      sideSubs();
    };
    box.replaceChildren(
      info.banner ? h('div.chanbanner', { style: { backgroundImage: `url("${info.banner}")` } }) : '',
      h('div.chanhead', null, info.ava ? h('img', { src: info.ava, alt: '' }) : '', h('div', { style: { flex: 1, minWidth: '200px' } }, h('h1', null, info.title), h('div.muted', null, [info.handle, info.subs].filter(Boolean).join(' · ')),
        info.desc ? h('div.muted', { style: { marginTop: '6px', maxWidth: '760px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, info.desc) : ''), subBtn),
      h('div.chips', null, ...[['videos', 'Vídeos'], ['streams', 'Directos'], ['playlists', 'Listas']].filter(([t]) => info.tabs.some(x => x.url.endsWith('/' + t))).map(([t, l]) => h('a.chip' + (tab === t ? '.on' : ''), { href: '#/channel/' + info.id + '?tab=' + t }, l))));
    const f = YT.channelTab(info, tab);
    if (f) infinite(box, f);
    else box.append(grid(info.first));
  });

  /* ---------- listas de YouTube ---------- */
  route(/^\/playlist$/, async ({ q, alive }) => {
    const id = q.get('list');
    const box = setView('', h('div.spin'));
    const pl = await YT.playlist(id);
    if (!alive()) return;
    const first = pl.items.find(x => x.type === 'video');
    box.replaceChildren(head(pl.title || 'Lista', first ? h('a.btn.acc', { href: watchHref(first, id) }, icon('play'), 'Ver todo') : ''));
    const g = h('div.row-list');
    box.append(g);
    pl.items.forEach(it => g.append(card(it, { list: id })));
    infinite(box, pl, { list: id, rows: true, endText: '' });
  });

  /* ---------- tus listas, historial, ver más tarde, me gusta ---------- */
  function metaList(title, entries, opts = {}, ...right) {
    const items = entries.map(e => fromMeta({ ...(e.v || {}), key: e.k })).filter(Boolean);
    const box = setView('');
    box.append(head(title, ...right));
    if (!items.length) { box.append(h('div.notice', null, h('h2', null, opts.emptyTitle || 'Nada por aquí'), h('p', null, opts.empty || ''))); return box; }
    box.append(h('div.row-list', null, items.map(it => card(it, { ...opts, desc: false }))));
    return box;
  }
  function tabs(cur, list) { return h('div.chips', null, list.map(([k, label, href]) => h('a.chip' + (cur === k ? '.on' : ''), { href }, label))); }

  route(/^\/history$/, async ({ q }) => {
    await loadLocal().catch(() => {});
    const which = q.get('de') || 'mix4up';
    if (which === 'youtube' && YT.connected()) {
      const box = setView('');
      box.append(head('Historial'), tabs(which, [['mix4up', 'En Mix4Up', '#/history'], ['youtube', 'En YouTube', '#/history?de=youtube']]));
      infinite(box, YT.history(), { rows: true });
      return;
    }
    const box = metaList('Historial', Journal.all('hist'), { history: true, empty: 'Lo que veas aparecerá aquí (también lo que veas en el móvil, si los conectas).' },
      h('button.btn', { onclick: async () => { if (await M4.confirm('¿Borrar todo el historial de Mix4Up?', 'Se borra en este aparato y en los conectados. No toca tu historial de YouTube.', 'Borrar', true)) { for (const e of Journal.all('hist')) Journal.add('hist', e.k, 'del'); M4.render(); } } }, icon('trash'), 'Borrar historial'));
    if (YT.connected()) box.insertBefore(tabs(which, [['mix4up', 'En Mix4Up', '#/history'], ['youtube', 'En YouTube', '#/history?de=youtube']]), box.children[1]);
  });
  route(/^\/later$/, async ({ q }) => {
    await loadLocal().catch(() => {});
    const which = q.get('de') || 'mix4up';
    if (which === 'youtube' && YT.connected()) {
      const box = setView('');
      box.append(head('Ver más tarde'), tabs(which, [['mix4up', 'En Mix4Up', '#/later'], ['youtube', 'En YouTube', '#/later?de=youtube']]));
      const pl = await YT.playlist('WL');
      const g = h('div.row-list'); box.append(g); pl.items.forEach(it => g.append(card(it, { list: 'WL' })));
      infinite(box, pl, { rows: true, list: 'WL' });
      return;
    }
    const box = metaList('Ver más tarde', Journal.all('wl'), { later: true, empty: 'Guarda vídeos con el menú ⋮ → «Guardar en Ver más tarde».' });
    if (YT.connected()) box.insertBefore(tabs(which, [['mix4up', 'En Mix4Up', '#/later'], ['youtube', 'En YouTube', '#/later?de=youtube']]), box.children[1]);
  });
  route(/^\/cola$/, async () => {
    await loadLocal().catch(() => {});
    const box = setView('colapage');
    // «Empezar»: el primero de la cola que no es el que ya suena
    const start = h('button.btn.acc', { type: 'button', onclick: () => { const k = nowKey(), n = colaItems().find(x => Player.keyOf(x) !== k); if (n) go(watchHref(n).slice(1)); } }, icon('play'), 'Empezar');
    const paintStart = () => { const k = nowKey(), n = colaItems().filter(x => Player.keyOf(x) !== k).length; start.hidden = !n; start.lastChild.textContent = Player.item && n ? 'Siguiente' : 'Empezar'; };
    paintStart.el = start;
    live.add(paintStart); paintStart();
    box.append(head('Tu cola', start), h('p.muted.colahint', null, 'Se ven en orden, uno detrás de otro, y cada uno se quita solo al terminarlo.'), colaView());
  });

  route(/^\/likes$/, async ({ q }) => {
    await loadLocal().catch(() => {});
    const which = q.get('de') || 'mix4up';
    if (which === 'youtube' && YT.connected()) {
      const box = setView('');
      box.append(head('Me gusta'), tabs(which, [['mix4up', 'En Mix4Up', '#/likes'], ['youtube', 'En YouTube', '#/likes?de=youtube']]));
      const pl = await YT.playlist('LL');
      const g = h('div.row-list'); box.append(g); pl.items.forEach(it => g.append(card(it, { list: 'LL' })));
      infinite(box, pl, { rows: true, list: 'LL' });
      return;
    }
    const box = metaList('Me gusta', Journal.all('like'), { empty: 'Los vídeos que te gusten (👍 debajo del vídeo) aparecerán aquí.' });
    if (YT.connected()) box.insertBefore(tabs(which, [['mix4up', 'En Mix4Up', '#/likes'], ['youtube', 'En YouTube', '#/likes?de=youtube']]), box.children[1]);
  });
  route(/^\/lists$/, async () => {
    await loadLocal().catch(() => {});
    const box = setView('');
    box.append(head('Listas', h('button.btn.acc', { onclick: () => listEditor() }, icon('addlist'), 'Lista nueva')));
    const mine = Journal.lists().map(listCard);
    box.append(h('section.shelf', null, h('h2', null, 'Mis listas de Mix4Up'), mine.length ? grid(mine)
      : h('div.lempty', null, h('div.lempty-ic', null, icon('list')), h('div', null, h('b', null, 'Aún no tienes listas'), h('p.muted', null, 'Junta vídeos de YouTube y tuyos, en el orden que quieras. Se sincronizan con el móvil y el PC.')),
        h('button.btn.acc', { onclick: () => listEditor() }, icon('plus'), 'Crear una lista'))));
    if (YT.connected()) {
      const s = h('section.shelf', null, h('h2', null, 'Mis listas de YouTube'));
      box.append(s);
      infinite(s, YT.myPlaylists(), { emptyText: 'No tienes listas en YouTube.' });
    }
  });
  route(/^\/list\/([\w-]+)$/, async ({ m }) => {
    await loadLocal().catch(() => {});
    const id = m[1];
    let l = getList(id);
    if (!l) { setView('', h('div.notice', null, icon('list', 'big'), h('h2', null, 'Esa lista ya no existe'), h('p', null, 'Puede que la borraras aquí o en otro aparato.'), h('div.btns', null, h('a.btn.acc', { href: '#/lists' }, 'Ver tus listas')))); return; }
    const box = setView('listpage');
    // arriba: la portada, el nombre y la descripción (se cambian ahí mismo) y los botones
    const cov = h('button.lcov', { type: 'button', 'aria-label': 'Ver todo', onclick: () => playList(getList(id) || l, false) });
    const title = h('input.ltitle', { type: 'text', value: l.name, 'aria-label': 'Nombre de la lista (toca para cambiarlo)', title: 'Toca para cambiar el nombre', maxlength: 120, spellcheck: false, enterkeyhint: 'done' });
    const desc = h('textarea.ldesc', { rows: 1, placeholder: 'Añade una descripción…', 'aria-label': 'Descripción de la lista', maxlength: 2000 });
    desc.value = l.desc;
    const grow = () => { desc.style.height = 'auto'; desc.style.height = Math.max(26, desc.scrollHeight) + 'px'; };
    desc.addEventListener('input', grow);
    title.addEventListener('keydown', e => { if (e.key === 'Enter') title.blur(); if (e.key === 'Escape') { title.value = l.name; title.blur(); } });
    title.addEventListener('blur', () => { const n = title.value.trim(); if (!n) { title.value = l.name; return; } if (n !== l.name) { Journal.renameList(id, n); toast('Nombre cambiado'); } });
    desc.addEventListener('keydown', e => { if (e.key === 'Escape') { desc.value = l.desc; desc.blur(); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) desc.blur(); });
    desc.addEventListener('blur', () => { const d = desc.value.trim(); if (d !== l.desc) { Journal.setField(id, 'desc', d); toast(d ? 'Descripción guardada' : 'Descripción quitada'); } });
    const stats = h('div.lstats');
    const sortSel = h('select.field.lsort', { 'aria-label': 'Orden de la lista', onchange: () => Journal.setField(id, 'sort', sortSel.value) }, SORTS.map(([v, t]) => h('option', { value: v }, t)));
    const playB = h('button.btn.acc', { type: 'button', onclick: () => playList(getList(id), false) }, icon('play'), 'Ver todo');
    const mixB = h('button.btn', { type: 'button', onclick: () => playList(getList(id), true) }, icon('shuffle'), 'Aleatorio');
    const addB = h('button.btn', { type: 'button', onclick: () => listEditor({ id, focusAdd: true }) }, icon('plus'), 'Añadir vídeos');
    const selB = h('button.btn', { type: 'button', onclick: () => setSel(!selecting) }, icon('select'), 'Elegir');
    const moreB = h('button.ib.lmore', { type: 'button', 'aria-label': 'Más opciones de la lista', title: 'Más opciones', onclick: () => listMenu(getList(id), moreB, true) }, icon('more'));
    const listEl = h('div.vlist.lrows');
    sortable(listEl, keys => Journal.setOrder(id, keys));
    // elegir varios: para quitarlos o moverlos a otra lista
    let selecting = false;
    const picked = new Set();
    const selN = h('b'), allB = h('button.btn.ghost.sm', { type: 'button' }, 'Todos');
    const mvB = h('button.btn.sm', { type: 'button' }, icon('list'), 'Mover a…');
    const rmB = h('button.btn.sm.danger', { type: 'button' }, icon('trash'), 'Quitar');
    const selbar = h('div.selbar', { hidden: true, role: 'toolbar', 'aria-label': 'Con los elegidos' }, selN, allB, h('span.grow'), mvB, rmB,
      h('button.ib', { type: 'button', 'aria-label': 'Dejar de elegir', title: 'Dejar de elegir', onclick: () => setSel(false) }, icon('close')));
    const paintSel = () => {
      const n = picked.size, total = listEl.querySelectorAll('.vrow').length;
      selN.textContent = n ? n + (n === 1 ? ' elegido' : ' elegidos') : 'Toca los vídeos';
      allB.textContent = n && n === total ? 'Ninguno' : 'Todos';
      mvB.disabled = rmB.disabled = !n;
    };
    function setSel(on) {
      selecting = on; picked.clear();
      selbar.hidden = !on; selB.classList.toggle('on', on);
      document.body.classList.toggle('m4-selecting', on);
      paint();
    }
    allB.onclick = () => { const rows = [...listEl.querySelectorAll('.vrow')]; const all = picked.size === rows.length; picked.clear(); if (!all) rows.forEach(r => picked.add(r.dataset.key)); paint(); };
    rmB.onclick = () => { const keys = [...picked]; setSel(false); removeFromList(id, keys); };
    mvB.onclick = () => {
      const others = Journal.lists().filter(x => x.id !== id);
      const keys = [...picked];
      M4.popMenu(mvB, [...others.map(x => ({ icon: 'list', label: x.name, fn: () => { setSel(false); moveToList(id, keys, x.id); } })), others.length ? '-' : null,
        { icon: 'addlist', label: 'A una lista nueva…', fn: async () => { const n = await M4.prompt('Nombre de la lista nueva', '', 'Crear y mover'); if (n) { const nid = Journal.newList(n); setSel(false); moveToList(id, keys, nid); } } }]);
    };
    listEl.addEventListener('click', e => {
      if (!selecting) return;
      const r = e.target.closest('.vrow');
      if (!r || e.target.closest('.vmore')) return;
      e.preventDefault(); e.stopPropagation();
      const k = r.dataset.key;
      if (picked.has(k)) picked.delete(k); else picked.add(k);
      r.classList.toggle('picked', picked.has(k));
      const cb = r.querySelector('.vsel input'); if (cb) cb.checked = picked.has(k);
      M4.haptic('tick');
      paintSel();
    }, true);

    const paint = () => {
      l = getList(id);
      if (!l) { box.replaceChildren(h('div.notice', null, icon('list', 'big'), h('h2', null, 'Lista borrada'), h('div.btns', null, h('a.btn.acc', { href: '#/lists' }, 'Ver tus listas')))); document.body.classList.remove('m4-selecting'); return; }
      document.title = l.name + ' · Mix4Up';
      if (document.activeElement !== title) title.value = l.name;
      if (document.activeElement !== desc) { desc.value = l.desc; requestAnimationFrame(grow); }
      const items = listItems(l), manual = l.sort === 'manual';
      const missing = l.items.length - items.length;
      sortSel.value = l.sort;
      cov.replaceChildren(l.thumb ? h('img', { src: l.thumb, alt: '' }) : h('div.ph', null, icon('list')), items.length ? h('span.lplay', null, icon('play'), 'Ver todo') : '');
      cov.disabled = !items.length;
      const total = items.reduce((a, x) => a + (+x.dur || 0), 0);
      stats.replaceChildren(h('span', null, nVideos(items.length)), total ? h('span', null, human(total)) : '',
        missing ? h('span', { title: 'Vídeos tuyos que están en otro aparato' }, missing + ' en otro aparato') : '', h('span', null, 'Cambiada ' + ago(l.t)));
      playB.disabled = !items.length; mixB.disabled = items.length < 2; selB.disabled = !items.length;
      listEl.classList.toggle('selecting', selecting);
      listEl.classList.toggle('manual', manual && !selecting);
      for (const k of [...picked]) if (!items.some(x => x.key === k)) picked.delete(k);
      listEl.replaceChildren(...items.map((x, i) => {
        const r = vrow(x, { href: watchHref(x) + '&mlist=' + id, drag: manual && !selecting && items.length > 1, num: i + 1, select: selecting,
          onRemove: selecting ? null : (y, row) => fadeOut(row).then(() => removeFromList(id, [y.key])), removeLabel: 'Quitar de la lista', menu: { list: id, listLocal: true } });
        if (picked.has(x.key)) { r.classList.add('picked'); r.querySelector('.vsel input').checked = true; }
        return r;
      }));
      if (!items.length) listEl.append(h('div.lempty', null, h('div.lempty-ic', null, icon('film')), h('div', null, h('b', null, 'Lista vacía'), h('p.muted', null, 'Añade vídeos desde aquí, o desde cualquier vídeo con ⋮ → «Guardar en una lista».')),
        h('button.btn.acc', { type: 'button', onclick: () => listEditor({ id, focusAdd: true }) }, icon('plus'), 'Añadir vídeos')));
      hint.hidden = !manual || selecting || items.length < 2;
      paintSel();
    };
    const hint = h('span.muted.lhint', null, 'Arrastra ⠿ para cambiar el orden');
    box.append(h('div.lhead', null, cov, h('div.linfo', null, h('small.lkind', null, icon('list'), 'Lista de Mix4Up'), title, desc, stats,
      h('div.lacts', null, playB, mixB, addB, selB, moreB))),
      h('div.ltools', null, hint, h('label.lsortw', null, h('span', null, 'Orden'), sortSel)),
      listEl, selbar);
    paint();
    // al cambiar algo de la lista (aquí, en el editor o en otro aparato), se repinta
    let pt = 0;
    const off = M4.on('journal', ev => {
      if (!box.isConnected) { off(); document.body.classList.remove('m4-selecting'); return; }
      if (ev && !(ev.k === id || String(ev.k).startsWith(id + '|'))) return;
      clearTimeout(pt); pt = setTimeout(() => { if (box.isConnected && !listEl.querySelector('.dragging')) paint(); }, 0);
    });
    const offR = M4.on('route', () => { offR(); document.body.classList.remove('m4-selecting'); });
  });
  route(/^\/library$/, async () => {
    await loadLocal().catch(() => {});
    await YT.account();
    const box = setView('');
    const conn = YT.connected();
    const me = conn ? YT.meCached() : null;
    const ava = h('div.ava' + (me ? '.face' : ''), null, me ? h('img', { src: me.photo, alt: '', referrerpolicy: 'no-referrer' }) : icon('user'));
    const nm = h('h1', null, me && me.name ? me.name : 'Tú'), hd = h('small', null, conn ? (me && me.handle ? me.handle + ' · ' : '') + 'Cuenta de YouTube conectada' : 'Sin cuenta de YouTube');
    if (conn && !me) YT.me().then(m => { if (!m || !ava.isConnected) return; ava.classList.add('face'); ava.replaceChildren(h('img', { src: m.photo, alt: '', referrerpolicy: 'no-referrer' })); nm.textContent = m.name || 'Tú'; hd.textContent = (m.handle ? m.handle + ' · ' : '') + 'Cuenta de YouTube conectada'; });
    box.append(h('div.you', null, ava, h('div', null, nm, hd,
      !conn ? h('div', { style: { marginTop: '6px' } }, h('button.btn.acc', { onclick: () => SettingsPage.connect() }, 'Conectar con YouTube')) : '')));
    const hist = Journal.all('hist').slice(0, 15).map(e => fromMeta({ ...(e.v || {}), key: e.k })).filter(Boolean);
    const shelf = (title, href, items) => h('section.shelf', null, h('div.pagehead', { style: { margin: '14px 12px 10px' } }, h('h2', { style: { flex: 1 } }, title), href ? h('a.btn.ghost', { href }, 'Ver todo') : ''),
      items.length ? h('div.hscroll', null, items.map(it => card(it))) : h('p.muted', { style: { margin: '0 12px' } }, 'Aún no hay nada.'));
    box.append(shelf('Historial', '#/history', hist));
    const lists = Journal.lists().map(listCard);
    box.append(shelf('Listas', '#/lists', lists));
    const row = (href, ic, label, n) => h('a.yrow', { href }, icon(ic), h('span', null, label), n != null ? h('small', null, n) : '');
    box.append(h('div', { style: { marginTop: '6px' } },
      row('#/local', 'folder', 'Mis vídeos', (local.videos || []).length),
      row('#/cola', 'queue', 'Tu cola', Journal.all('cola').length || null),
      row('#/later', 'later', 'Ver más tarde', Journal.all('wl').length || null),
      row('#/likes', 'like', 'Vídeos que me gustan', Journal.all('like').length || null),
      row('#/downloads', 'download', 'Descargas'),
      row('#/subs', 'subs', 'Suscripciones'),
      h('hr', { style: { border: 0, borderTop: '1px solid var(--line)', margin: '6px 0' } }),
      row('#/settings', 'devices', ANDROID ? 'Conectar con el PC' : 'Conectar el móvil'),
      row('#/settings', 'palette', 'Aspecto y colores'),
      row('#/settings', 'gear', 'Ajustes')));
  });

  /* ---------- tus vídeos ---------- */
  route(/^\/local$/, async ({ q }) => {
    const box = setView('', h('div.spin'));
    await loadLocal(q.get('r') === '1');
    const folder = q.get('c') || '';
    const sort = q.get('o') || 'new';
    const pc = q.get('pc') === '1';
    const folders = [...new Set(local.videos.map(v => v.folder))].sort((a, b) => a.localeCompare(b));
    const href = (c, o, p) => '#/local?' + new URLSearchParams({ ...(c ? { c } : {}), ...(o && o !== 'new' ? { o } : {}), ...(p ? { pc: '1' } : {}) });
    const actions = [h('button.btn', { onclick: () => go('/local?r=1' + (folder ? '&c=' + encodeURIComponent(folder) : '')) }, icon('refresh'), 'Volver a leer')];
    if (DESKTOP) actions.push(h('button.btn', { onclick: SettingsPage.addFolder }, icon('folder'), 'Añadir carpeta'));
    box.replaceChildren(head('Mis vídeos', ...actions));
    const sorter = h('select.field', { style: { width: 'auto', height: '32px' }, onchange: e => go(href(folder, e.target.value, pc).slice(1)) },
      ...[['new', 'Más recientes'], ['name', 'Por nombre'], ['long', 'Más largos'], ['short', 'Más cortos']].map(([v, l]) => h('option', { value: v, selected: v === sort }, l)));
    const chipsRow = h('div.chips', null, h('a.chip' + (!folder && !pc ? '.on' : ''), { href: href('', sort) }, 'Todos'),
      ANDROID && Sync.paired() ? h('a.chip' + (pc ? '.on' : ''), { href: href('', sort, true) }, icon('devices'), 'Del PC') : '',
      ...folders.slice(0, 30).map(f => h('a.chip' + (folder === f ? '.on' : ''), { href: href(f, sort) }, icon('folder'), f)), sorter);
    box.append(chipsRow);
    if (pc) {
      const s = h('div', null, h('div.spin'));
      box.append(s);
      try { const list = await Sync.pcVideos(); s.replaceChildren(list.length ? grid(list) : h('div.notice', null, h('h2', null, 'El PC no tiene vídeos'))); }
      catch (e) { s.replaceChildren(errorBox(e, () => M4.render(), 'No se pudo hablar con el PC')); }
      return;
    }
    let list = local.videos.filter(v => !folder || v.folder === folder).map(localItem);
    if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'long') list.sort((a, b) => (b.dur || 0) - (a.dur || 0));
    else if (sort === 'short') list.sort((a, b) => (a.dur || 1e9) - (b.dur || 1e9));
    if (!folder) box.append(contShelf(v => v.src === 'local'));
    if (!list.length) {
      box.append(h('div.notice', null, icon('folder', 'big'), h('h2', null, 'No hay vídeos'),
        h('p', null, ANDROID ? 'No encuentro vídeos en el móvil. Si acabas de dar permiso, pulsa «Volver a leer».' : 'Pon vídeos en tu carpeta Vídeos (' + (local.folders[0] || '') + ') o añade otra carpeta.'),
        h('div.btns', null, h('button.btn.acc', { onclick: () => go('/local?r=1') }, icon('refresh'), 'Volver a leer'), DESKTOP ? h('button.btn', { onclick: SettingsPage.addFolder }, 'Añadir carpeta') : '',
          ANDROID ? h('button.btn', { onclick: () => { try { Mix4UpAndroid.askVideoPermission(); } catch {} } }, 'Dar permiso') : '')));
      return;
    }
    box.append(h('h2', { style: { margin: '6px 0 14px' } }, list.length + (list.length === 1 ? ' vídeo' : ' vídeos')));
    // de 60 en 60 (miles de vídeos no se pintan de golpe)
    let n = 0;
    infinite(box, { done: false, async more() { const part = list.slice(n, n + 60); n += 60; if (n >= list.length) this.done = true; return part; } });
  });

  /* ---------- descargas ---------- */
  route(/^\/downloads$/, async ({ alive }) => {
    const box = setView('');
    box.append(head('Descargas', h('a.btn', { href: '#/local?c=' + encodeURIComponent('Mix4Up') }, icon('folder'), 'Ver descargados')));
    const listBox = h('div');
    box.append(listBox);
    const paint = async () => {
      if (!alive()) return;
      let jobs = [];
      try { jobs = await api('/api/download'); } catch (e) { listBox.replaceChildren(errorBox(e, paint)); return; }
      listBox.replaceChildren(...(jobs.length ? jobs.slice().reverse().map(j => h('div.dl', null,
        h('img', { src: `https://i.ytimg.com/vi/${j.id}/mqdefault.jpg`, alt: '', style: { width: '120px', aspectRatio: '16/9', objectFit: 'cover', borderRadius: '8px' } }),
        h('div.t', null, h('b', null, j.title || j.id), h('div.muted', null, j.state === 'done' ? 'Descargado · ' + (j.file || '') : j.state === 'error' ? 'Error: ' + (j.error || 'no se sabe cuál (mira el registro)') : j.state === 'queued' ? 'En cola' : 'Descargando… ' + Math.round(j.pct) + '%'),
          j.state === 'running' ? h('div.pbar', null, h('i', { style: { width: j.pct + '%' } })) : ''),
        j.state === 'done' ? h('a.btn', { href: '#/watch?v=' + j.id }, icon('play'), 'Ver') : '',
        h('button.ib', { title: j.state === 'running' ? 'Cancelar' : 'Quitar de la lista', onclick: async () => { await api('/api/download?key=' + j.key, { method: 'DELETE' }); paint(); } }, icon('close'))))
        : [h('div.notice', null, icon('download', 'big'), h('h2', null, 'Sin descargas'), h('p', null, 'En un vídeo de YouTube, pulsa «Descargar» y elige la calidad.'))]));
      if (jobs.some(j => j.state === 'running' || j.state === 'queued')) setTimeout(paint, 1500);
    };
    paint();
  });

  /* ---------- la página de un vídeo ---------- */
  let watchCtx = null, watchOff = null;
  route(/^\/watch$/, async ({ q, alive }) => {
    const id = q.get('v'), lid = q.get('lid'), pcid = q.get('pc'), list = q.get('list'), mlist = q.get('mlist');
    const t = +q.get('t') || 0;
    // (un vídeo de YouTube no espera a repasar tus carpetas si ya se repasaron antes: se ponen al día de fondo)
    // (un vídeo de YouTube no espera a repasar tus carpetas, que puede tardar segundos: se hace de fondo)
    if (id) loadLocal().catch(() => {});
    else await loadLocal().catch(() => {});
    let it;
    if (id) {
      if (!YT.ytId(id)) throw new Error('Ese enlace de vídeo no es válido');
      it = { type: 'video', src: 'yt', id, key: 'yt:' + id };
      const prev = Player.item;
      if (prev && (prev.id === id || prev._yt === id)) it = prev;
    } else if (lid) {
      const v = local.videos.find(x => x.id === lid);
      if (!v) throw new Error('Ese vídeo ya no está en tus carpetas');
      it = localItem(v);
    } else if (pcid) {
      it = await Sync.pcVideo(pcid);
    } else { go('/'); return; }

    const theater = Settings.get().theater;
    const host = h('div.playhost');
    const titleEl = h('h1.vtitle', null, it.title || '');
    const metaEl = h('div.vmeta');
    let descText = '', descTop = '';
    const openDesc = () => M4.sheet((sh, close) => {
      const parts = descTop.split(' · ');
      sh.append(h('h3', null, titleEl.textContent),
        h('div.stats', null, ...parts.filter(Boolean).slice(0, 3).map(p0 => { const m = p0.match(/^([\d.,]+\s*(?:mil|M)?)\s*(.*)$/); return h('div', null, h('b', null, m ? m[1] : p0), h('small', null, m ? m[2] : '')); })),
        h('div.desct', null, ...linkify(descText || 'Sin descripción.')));
      sh.addEventListener('click', e => { if (e.target.closest('a[href="#"]')) close(); });
    });
    titleEl.onclick = () => { if (innerWidth <= 760) openDesc(); };
    const paintMeta = () => metaEl.replaceChildren(h('span', null, descTop), descText || descTop ? h('b', { role: 'button', onclick: openDesc }, '…más') : '');
    const ownerEl = h('div.owner');
    const actsEl = h('div.vacts');
    const descEl = h('div.desc.short', { hidden: true });
    const chapEl = h('div.chapters', { hidden: true });
    const relEl = h('div.related', null, it.src === 'yt' ? Array.from({ length: 8 }, () => h('div.card.skel', null, h('div.thumb', { style: { width: '168px' } }), h('div', { style: { flex: 1 } }, h('div.line'), h('div.line', { style: { width: '60%' } })))) : '');
    const autoSw = h('span.switch' + (Settings.get().autoplay ? '.on' : ''), { role: 'switch', onclick: () => { Settings.set({ autoplay: !Settings.get().autoplay }); autoSw.classList.toggle('on', Settings.get().autoplay); } }, h('span', null, 'Reproducción automática'), h('i'));
    const plBox = h('div.plbox', { hidden: true });
    // tu cola: lo que suena (arriba, marcado) y lo que viene después, en orden (antes que la lista y los relacionados)
    const meKey = Player.keyOf(it);
    const colaQ = colaItems().filter(x => Player.keyOf(x) !== meKey);
    const colaBox = colaView({ compact: true, cur: it });
    // una lista de Mix4Up («Ver todo» o «Aleatorio»): lo que suena, marcado en su sitio
    const mix = q.get('mix') === '1';
    const lq = mlist ? listQueue(mlist, mix) : null;
    let listRest = [];
    if (lq) {
      const idx = lq.items.findIndex(x => x.key === meKey);
      listRest = lq.items.slice(idx + 1).map(x => ({ ...x, _mlist: mlist, _mix: mix }));
      plBox.hidden = false;
      plBox.replaceChildren(h('div.colahead', null, icon(mix ? 'shuffle' : 'list'), h('div.colaht', null, h('a', { href: '#/list/' + mlist }, h('b', null, lq.l.name)),
        h('small', null, (idx >= 0 ? idx + 1 + ' de ' : '') + nVideos(lq.items.length) + (mix ? ' · aleatorio' : '')))),
        h('div.vlist.mini', null, lq.items.map((x, i) => vrow(x, { num: i + 1, href: watchHref(x) + '&mlist=' + mlist + (mix ? '&mix=1' : ''), menu: { list: mlist, listLocal: true } }))));
      setTimeout(() => { const c = plBox.querySelector('.vrow.now'); if (c) plBox.scrollTop = c.offsetTop - plBox.offsetTop - 60; }, 60);
    }
    const commentsEl = h('section.comments', { hidden: it.src !== 'yt' });
    const v = setView('wide', h('div.watch' + (theater ? '.theater' : ''), null,
      h('div.primary', null, host, h('div.info', null, titleEl, metaEl, h('div.vbar', null, ownerEl, actsEl), chapEl, descEl, commentsEl)),
      h('div.secondary', null, colaBox, plBox, h('div.upnext', null, h('h3', null, it.src === 'local' ? 'Más de tus vídeos' : 'Siguientes'), autoSw), relEl)));
    document.body.classList.add('watching'); M4.barsFor();
    Player.mount(host);
    $('#mini').hidden = true;
    const same = Player.item && Player.keyOf(Player.item) === Player.keyOf(it) && Player.item.src === it.src;
    if (!same) Player.open(it, { start: t });
    watchCtx = { it, list, mlist };

    // los botones de debajo
    const key = Player.keyOf(it);
    const likeBtn = h('button.btn' + (Journal.isOn('like', key) ? '.on' : ''), { onclick: async () => {
      const on = Journal.toggle('like', key, Journal.meta(Player.item || it));
      M4.haptic(on ? 'confirm' : 'tap');
      likeBtn.classList.toggle('on', on);
      if (YT.connected() && it.src === 'yt') YT.like(it.id, on).catch(e => toast('YouTube no aceptó el me gusta: ' + e.message));
    } }, icon('like'), 'Me gusta');
    const laterBtn = h('button.btn', { onclick: () => toggleLater(Player.item || it) }, icon('later'), 'Más tarde');
    actsEl.append(likeBtn, laterBtn, h('button.btn', { onclick: () => saveToList(Player.item || it) }, icon('addlist'), 'Guardar'));
    if (it.src === 'yt') actsEl.append(h('button.btn', { onclick: () => download(Player.item || it) }, icon('download'), 'Descargar'),
      h('button.btn', { onclick: () => M4.copy('https://youtu.be/' + it.id) }, icon('link'), 'Compartir'));
    actsEl.append(h('button.btn', { title: 'Temporizador para dormir', onclick: () => { Player.openMenu('sleep'); } }, icon('moon'), 'Dormir'));

    const fillInfo = (inf) => {
      if (!alive()) return;
      titleEl.textContent = inf.title || it.title || '';
      document.title = (inf.title || 'Vídeo') + ' · Mix4Up';
      if (inf.description && !descEl.dataset.full) setDesc(inf.description, [inf.views ? M4.views(inf.views) : '', inf.upload ? inf.upload.replace(/(\d{4})(\d{2})(\d{2})/, '$3/$2/$1') : ''].filter(Boolean).join(' · '));
      if (inf.chapters && inf.chapters.length) {
        chapEl.hidden = false;
        chapEl.replaceChildren(...inf.chapters.map(c => h('button', { onclick: () => Player.seek(c.start) }, h('b', null, dur(c.start)), c.title)));
      }
      if (!ownerEl.childElementCount && inf.channel) ownerEl.append(h('a', { href: inf.channelId ? '#/channel/' + inf.channelId : null }, h('b', null, inf.channel)));
    };
    function setDesc(text, top) {
      descText = text || ''; descTop = top || descTop; paintMeta();
      descEl.hidden = false;
      descEl.replaceChildren(top ? h('b', null, top) : '', ...linkify(text));
      descEl.onclick = e => { if (e.target.closest('a')) return; descEl.classList.toggle('short'); };
    }
    if (watchOff) watchOff();
    watchOff = M4.on('player:info', fillInfo);
    if (Player.info && same) fillInfo(Player.info);

    if (it.src === 'local') {
      titleEl.textContent = it.title;
      ownerEl.append(h('div', null, h('b', null, it.channel), h('small', null, [it.durText, it.size ? (it.size / 1048576).toFixed(0) + ' MB' : '', it._v ? it._v.ext.toUpperCase() : ''].filter(Boolean).join(' · '))));
      descTop = [it.published, it.size ? (it.size / 1048576).toFixed(0) + ' MB' : ''].filter(Boolean).join(' · '); paintMeta();
      const others = local.videos.filter(x => x.folder === (it._v && it._v.folder) && x.id !== it.lid).map(localItem);
      const rel = (others.length ? others : local.videos.filter(x => x.id !== it.lid).map(localItem)).slice(0, 40);
      relEl.replaceChildren(...rel.map(r => card(r, { noAva: true })));
      Player.setRelated(rel);
      Player.setQueue([...colaQ, ...(lq ? listRest : rel.filter(r => !Journal.watched(r.key)).slice(0, 5))]);
      return;
    }
    // YouTube: datos de la página y relacionados (sin Shorts)
    let w = null;
    try { w = await YT.watch(id, list || undefined); }
    catch (e) {
      if (!alive()) return;
      relEl.replaceChildren(errorBox(e, () => M4.render(), 'No se pudieron cargar los relacionados'));
      return;
    }
    if (!alive()) return;
    titleEl.textContent = w.title || titleEl.textContent;
    if (w.title && Player.item && Player.item.id === id && !Player.item.title) Player.item.title = w.title;
    Object.assign(it, { title: it.title || w.title, channel: it.channel || w.channel, chId: it.chId || w.chId });
    const subbed = { v: w.subscribed || Journal.isOn('sub', w.chId) };
    const subBtn = h('button.btn' + (subbed.v ? '' : '.fg'), { onclick: async () => {
      subbed.v = !subbed.v;
      M4.haptic(subbed.v ? 'confirm' : 'tap');
      subBtn.textContent = subbed.v ? 'Suscrito' : 'Suscribirse'; subBtn.className = 'btn ' + (subbed.v ? '' : 'fg');
      Journal.add('sub', w.chId, subbed.v ? 'add' : 'del', { n: w.channel, a: w.ava });
      if (YT.connected()) YT.subscribe(w.chId, subbed.v).catch(e => toast('YouTube no aceptó el cambio: ' + e.message));
      sideSubs();
    } }, subbed.v ? 'Suscrito' : 'Suscribirse');
    ownerEl.replaceChildren(h('a', { href: '#/channel/' + w.chId }, w.ava ? h('img.ava', { src: w.ava, alt: '' }) : h('div.ava')),
      h('div', { style: { minWidth: 0 } }, h('a', { href: '#/channel/' + w.chId }, h('b', null, w.channel)), h('small', null, w.subs)), w.chId ? subBtn : '');
    if (w.liked && !likeBtn.classList.contains('on')) likeBtn.classList.add('on');
    if (w.desc) { descEl.dataset.full = '1'; setDesc(w.desc, [w.views, w.date].filter(Boolean).join(' · ')); }
    // la lista en la que estás
    let queue = [];
    if (w.playlist && w.playlist.items.length) {
      const idx = w.playlist.items.findIndex(x => x.id === id);
      plBox.hidden = false;
      plBox.replaceChildren(h('b', null, w.playlist.title), h('div.related', { style: { marginTop: '8px' } }, w.playlist.items.map(x => card(x, { list, noAva: true }))));
      queue = w.playlist.items.slice(idx + 1);
    } else if (lq) queue = listRest;
    relEl.replaceChildren(...w.related.map(r => card(r)));
    // los mismos, para verlos en pantalla completa deslizando hacia arriba
    Player.setRelated([...queue.map(x => ({ ...x, _list: x._mlist ? '' : list || '' })), ...w.related]);
    if (!w.related.length) relEl.append(h('p.muted', null, 'YouTube no dio relacionados para este vídeo.'));
    let cont = w.relCont;
    const relMore = h('div.loadmore');
    relEl.append(relMore);
    const io = new IntersectionObserver(async es => {
      if (!es.some(e => e.isIntersecting) || !cont) return;
      const c = cont; cont = null;
      try { const r = await YT.moreRelated(c); cont = r.cont; r.items.forEach(x => relEl.insertBefore(card(x), relMore)); } catch {}
    }, { root: $('#main'), rootMargin: '400px' });
    io.observe(relMore);
    if (!queue.length) queue = w.related.filter(x => x.type === 'video' && !Journal.watched('yt:' + x.id)).slice(0, 3);
    if (Player.item && Player.keyOf(Player.item) === key) Player.setQueue([...colaQ, ...queue.map(x => ({ ...x, _list: list || '', _mlist: x._mlist || '' }))]);
    if (colaQ[0]) queue = colaQ;
    // los comentarios
    if (w.commentsToken) setupComments(commentsEl, w.commentsToken, w.commentCount);
    else commentsEl.replaceChildren(h('p.muted', null, w.commentsOff ? 'Los comentarios están desactivados en este vídeo.' : ''));
    // el siguiente, preparado (empezará al momento)
    if (queue[0] && queue[0].id) setTimeout(() => prepare(queue[0].id), 4000);
  });

  // al terminar uno de tu cola (o pasar al siguiente), se quita de la cola
  const leaveCola = it => { const k = it && Player.keyOf(it); if (k && Journal.isOn('cola', k)) Journal.add('cola', k, 'del'); };
  M4.on('player:ended', leaveCola);

  /* ---------- comentarios ---------- */
  function setupComments(box, token, count) {
    const mob = innerWidth <= 760;
    const headTxt = 'Comentarios' + (count ? ' · ' + count : '');
    if (mob) {
      // en el móvil, como YouTube: una franja que abre los comentarios en una hoja
      box.replaceChildren(h('button.chead.tap', { onclick: () => M4.sheet(sh => { sh.classList.add('csheet'); sh.append(h('h3', null, headTxt)); const list = h('div.clist'); sh.append(list); loadComments(list, token); }) },
        icon('comment'), h('b', null, headTxt), h('span.chev2', null, '›')));
      return;
    }
    const list = h('div.clist');
    box.replaceChildren(h('div.chead', null, icon('comment'), h('b', null, headTxt)), list);
    // se cargan al llegar a ellos (no antes: así el vídeo empieza sin esperar)
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); loadComments(list, token); } }, { rootMargin: '600px' });
    io.observe(box);
  }
  function loadComments(list, token) {
    const sentinel = h('div.loadmore', null, h('div.spin'));
    list.append(sentinel);
    let cont = token, busy = false;
    const more = async () => {
      if (busy || !cont || !list.isConnected) return;
      busy = true;
      const t = cont; cont = null;
      try {
        const r = await YT.comments(t);
        for (const c of r.items) list.insertBefore(commentEl(c), sentinel);
        cont = r.cont;
        if (!cont) sentinel.replaceChildren(list.querySelector('.cmt') ? '' : h('p.muted', null, 'Aún no hay comentarios.'));
      } catch (e) {
        sentinel.replaceChildren(errorBox(e, () => { sentinel.replaceChildren(h('div.spin')); cont = t; more(); }, 'No se pudieron cargar los comentarios'));
      } finally {
        busy = false;
        if (cont && sentinel.isConnected) { const r = sentinel.getBoundingClientRect(); if (r.top < innerHeight + 400) setTimeout(more, 50); }
      }
    };
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) more(); }, { rootMargin: '500px' });
    io.observe(sentinel);
    more();
  }
  function commentEl(c, reply) {
    const body = h('div.ctext');
    body.append(...linkify(c.text || ''));
    const long = (c.text || '').length > 380 || (c.text || '').split('\n').length > 6;
    if (long) { body.classList.add('short'); body.onclick = e => { if (!e.target.closest('a')) body.classList.toggle('short'); }; }
    const author = h('a.cauth' + (c.byOwner ? '.owner' : ''), { href: c.chId ? '#/channel/' + c.chId : null }, c.author || '');
    const repliesBox = h('div.creplies');
    const el = h('div.cmt' + (reply ? '.reply' : ''), null,
      c.chId ? h('a', { href: '#/channel/' + c.chId }, c.ava ? h('img.ava', { src: c.ava, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : h('div.ava')) : (c.ava ? h('img.ava', { src: c.ava, alt: '', loading: 'lazy' }) : h('div.ava')),
      h('div.cbody', null,
        c.pinned ? h('div.cpin', null, c.pinned) : '',
        h('div.cline', null, author, h('small', null, c.time || '')),
        body,
        h('div.cacts', null, h('span', null, icon('like'), c.likes || ''), c.hearted ? h('span.cheart', { title: 'Al creador le gusta' }, '♥') : ''),
        c.repliesToken && !reply ? h('button.cmore', { onclick: async e => {
          const b = e.currentTarget;
          if (repliesBox.childElementCount) { repliesBox.hidden = !repliesBox.hidden; b.firstChild.textContent = repliesBox.hidden ? '▾ ' + c.replies : '▴ Ocultar respuestas'; return; }
          b.disabled = true;
          let tok = c.repliesToken;
          try {
            while (tok) {
              const r = await YT.comments(tok);
              for (const x of r.items) repliesBox.append(commentEl(x, true));
              tok = r.cont;
              if (repliesBox.childElementCount > 200) break;
            }
            b.firstChild.textContent = '▴ Ocultar respuestas';
          } catch (err) { toast('No se pudieron cargar las respuestas: ' + err.message); }
          b.disabled = false;
        } }, h('span', null, '▾ ' + (c.replies || 'Respuestas'))) : '',
        repliesBox));
    return el;
  }

  // lo siguiente: a su página
  M4.on('player:next', n => {
    if (!n._back) leaveCola(Player.item);
    const ml = n._mlist ? '&mlist=' + n._mlist + (n._mix ? '&mix=1' : '') : '';
    if (n.src === 'local') go('/watch?lid=' + encodeURIComponent(n.lid) + ml);
    else go('/watch?v=' + n.id + (n._list ? '&list=' + encodeURIComponent(n._list) : '') + ml);
  });

  function linkify(text) {
    const out = [];
    const re = /(https?:\/\/[^\s]+)|(\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b)/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[1]) {
        const u = m[1];
        const yid = (u.match(/(?:youtu\.be\/|v=)([A-Za-z0-9_-]{11})/) || [])[1];
        out.push(h('a', { href: yid ? '#/watch?v=' + yid : u, target: yid ? null : '_blank', rel: 'noopener' }, u.length > 60 ? u.slice(0, 57) + '…' : u));
      } else {
        const s = M4.parseDur(m[2]);
        out.push(h('a', { href: '#', onclick: e => { e.preventDefault(); e.stopPropagation(); Player.seek(s); $('#main').scrollTop = 0; } }, m[2]));
      }
      last = re.lastIndex;
    }
    out.push(text.slice(last));
    return out;
  }

  // los canales del menú lateral
  async function sideSubs() {
    const box = $('#sideSubs');
    if (!box) return;
    const list = await YT.guideSubs().catch(() => []);
    box.replaceChildren(...(list.length ? [h('h4', null, 'Suscripciones'), ...list.slice(0, 12).map(c => h('a.sub', { href: '#/channel/' + c.id }, c.thumb ? h('img', { src: c.thumb, alt: '', loading: 'lazy' }) : icon('user'), h('span', null, c.title))), h('hr')] : []));
  }

  return { preloadHome, card, toggleCola, colaItems, listEditor, grid, infinite, skeleton, loadLocal, localCopy, localItem, download, itemMenu, channelMenu, sideSubs, toggleLater, saveToList, watchCtx: () => watchCtx, local: () => local };
})();
