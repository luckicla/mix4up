'use strict';
// El registro: cada cosa que importa entre el móvil y el PC, apuntada con
// cuándo y en qué aparato. Se guarda en un archivo (journal.json, en la
// carpeta de datos) y al sincronizar se juntan los dos registros: para cada
// cosa manda el cambio más reciente, venga de donde venga. Así lo borrado no
// vuelve, lo nuevo se copia (y se avisa), y el punto donde te quedaste es el
// último que viste, en el aparato que sea.
//
// Cada apunte: { i: "<aparato>:<n>", t: ms, d: aparato, y: tipo, k: clave, op?, v? }
//   y: 'pos'  (k: vídeo; v: {p: segundos, d: duración})   dónde te quedaste
//      'hist' (k: vídeo; op add/del; v: datos del vídeo)  lo que has visto
//      'wl'   ver más tarde · 'like' me gusta · 'hide' no me interesa (ocultos)
//      'pl'   (k: lista; op new/name/del; v: {n: nombre}) · 'plv' (k: "lista|vídeo"; op add/del; v: vídeo)
//      'sub'  (k: canal; op add/del; v: {n, a})  suscripciones sin cuenta
//      'cola' (k: vídeo; op add/del; v: vídeo)    tu cola
//      'plx'  (k: "lista|campo"; v: {s}) lo demás de una lista: campo desc (descripción),
//             cover (clave del vídeo de portada; vacía = el primero) y sort (manual/recent/title/dur)
//      'ord'  (k: "cola" o lista; v: {o: [claves]})  el orden a mano. Lo añadido después de
//             ese apunte (o vuelto a añadir) va al final, por orden de llegada
//      'cv'   (k: vídeo; op add/del)  quitado de «Seguir viendo» (sigue en el historial).
//             Vale hasta que lo vuelvas a ver (un 'pos' más nuevo lo devuelve)
// (los aparatos con una versión vieja no conocen 'plx', 'ord' ni 'cv': los guardan y los pasan, sin más)
// La clave de un vídeo: "yt:<id>" (YouTube) o "lv:<nombre>|<tamaño>" (un vídeo tuyo).

const Journal = (() => {
  let doc = { dev: '', seq: 0, events: [] };
  let latest = new Map(); // y\u0001k → apunte
  let ready = false, saveT = 0;
  const early = [];
  const keyOf = e => e.y + '\u0001' + e.k;
  const newer = (a, b) => a.t > b.t || (a.t === b.t && a.i > b.i);

  function index(e) { const k = keyOf(e), p = latest.get(k); if (!p || newer(e, p)) latest.set(k, e); }
  function reindex() { latest = new Map(); for (const e of doc.events) index(e); }

  async function load() {
    try {
      const d = await M4.api('/api/journal');
      if (d && Array.isArray(d.events)) doc = { dev: d.dev || '', seq: +d.seq || 0, events: d.events };
    } catch {}
    if (!doc.dev) doc.dev = M4.dev;
    for (const e of doc.events) if (e.d === doc.dev) doc.seq = Math.max(doc.seq, +String(e.i).split(':')[1] || 0);
    reindex();
    ready = true;
    for (const e of early.splice(0)) push(e);
    M4.emit('journal');
  }
  function save(now) {
    clearTimeout(saveT);
    const go = () => { saveT = 0; return fetch('/api/journal', { method: 'PUT', body: JSON.stringify(doc), keepalive: doc.events.length < 2000 }).catch(() => {}); };
    if (now) return go();
    saveT = setTimeout(go, 800);
  }
  addEventListener('pagehide', () => { if (saveT) save(true); });

  function push(e) {
    if (!ready) { early.push({ ...e, t: e.t || Date.now() }); return; }
    doc.seq++;
    const ev = { i: doc.dev + ':' + doc.seq, t: e.t || Date.now(), d: doc.dev, ...e };
    doc.events.push(ev);
    index(ev);
    if (doc.events.length > 30000) { doc.events = [...latest.values()].sort((a, b) => a.t - b.t).slice(-25000); reindex(); }
    save();
    M4.emit('journal', ev);
  }

  const add = (y, k, op, v) => push(op ? { y, k, op, v } : { y, k, v });
  const get = (y, k) => latest.get(y + '\u0001' + k);
  const isOn = (y, k) => { const e = get(y, k); return !!e && e.op === 'add'; };
  const toggle = (y, k, v) => { const on = !isOn(y, k); add(y, k, on ? 'add' : 'del', v); return on; };

  // todos los apuntes vivos de un tipo, el más reciente primero
  function all(y) {
    const out = [];
    for (const e of latest.values()) if (e.y === y && e.op === 'add') out.push(e);
    return out.sort((a, b) => b.t - a.t);
  }

  /* ---------- dónde te quedaste ---------- */
  const lastPos = {};
  function setPos(key, p, d, force) {
    if (!key || !(d > 0)) return;
    const prev = lastPos[key];
    // como mucho cada 15 s (y siempre al pausar o salir)
    if (!force && prev && Math.abs(prev - p) < 15) return;
    lastPos[key] = p;
    add('pos', key, null, { p: Math.round(p), d: Math.round(d) });
  }
  function pos(key) { const e = get('pos', key); return e && e.v ? { p: e.v.p, d: e.v.d, t: e.t } : null; }
  // para la barrita roja de las miniaturas: lo visto (0..1), si se empezó
  function watched(key) {
    const p = pos(key);
    if (!p || !(p.d > 0) || p.p < 5) return 0;
    return Math.min(1, p.p / p.d > 0.95 ? 1 : p.p / p.d);
  }

  /* ---------- el orden a mano (tu cola y las listas) ---------- */
  // items: [{ key, _t }] (con _t, cuándo se añadió). Devuelve otra lista, ordenada.
  function applyOrder(scope, items) {
    const e = get('ord', scope);
    const by = items.slice().sort((a, b) => a._t - b._t);
    if (!e || !e.v || !Array.isArray(e.v.o)) return by;
    const pos = new Map(e.v.o.map((k, i) => [k, i]));
    const ranked = [], rest = [];
    for (const it of by) (pos.has(it.key) && it._t <= e.t ? ranked : rest).push(it);
    ranked.sort((a, b) => pos.get(a.key) - pos.get(b.key));
    return ranked.concat(rest);
  }
  const setOrder = (scope, keys) => add('ord', scope, null, { o: keys.filter(Boolean) });
  // tu cola, en su orden (el primero, el que va antes)
  const cola = () => applyOrder('cola', all('cola').map(e => ({ ...(e.v || {}), key: e.k, _t: e.t })));

  /* ---------- listas ---------- */
  const field = (lid, f) => { const e = get('plx', lid + '|' + f); return e && e.v && e.v.s != null ? String(e.v.s) : ''; };
  const setField = (lid, f, s) => { if (field(lid, f) !== (s || '')) add('plx', lid + '|' + f, null, { s: s || '' }); };
  function lists() {
    const out = [];
    for (const e of latest.values()) {
      if (e.y !== 'pl' || e.op === 'del') continue;
      out.push({ id: e.k, name: (e.v && e.v.n) || 'Lista', t: e.t, items: [], desc: field(e.k, 'desc'), cover: field(e.k, 'cover'), sort: field(e.k, 'sort') || 'manual' });
    }
    const by = new Map(out.map(l => [l.id, l]));
    for (const e of latest.values()) {
      if (e.y !== 'plv' || e.op !== 'add') continue;
      const [lid] = e.k.split('|');
      const l = by.get(lid);
      if (l) l.items.push({ ...(e.v || {}), key: e.k.slice(lid.length + 1), _t: e.t });
    }
    for (const l of out) {
      l.items = applyOrder(l.id, l.items);
      // la portada: la elegida (si sigue en la lista) o la del primero
      const c = l.cover && l.items.find(x => x.key === l.cover) || l.items[0];
      l.thumb = c ? c.thumb || (c.id ? `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg` : '') : '';
      l.dur = l.items.reduce((a, x) => a + (+x.dur || 0), 0);
    }
    // (las que tocaste hace poco, primero)
    for (const l of out) l.t = Math.max(l.t, ...l.items.map(x => x._t));
    return out.sort((a, b) => b.t - a.t);
  }
  function newList(name, opts = {}) {
    const id = 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    add('pl', id, 'new', { n: name });
    if (opts.desc) setField(id, 'desc', opts.desc);
    if (opts.cover) setField(id, 'cover', opts.cover);
    for (const m of opts.items || []) add('plv', id + '|' + m.key, 'add', m);
    if (opts.items && opts.items.length > 1) setOrder(id, opts.items.map(m => m.key));
    return id;
  }
  const renameList = (id, name) => add('pl', id, 'name', { n: name });
  const deleteList = id => add('pl', id, 'del');
  const inList = (lid, key) => isOn('plv', lid + '|' + key);
  const setInList = (lid, meta, on) => add('plv', lid + '|' + meta.key, on ? 'add' : 'del', meta);

  /* ---------- lo que llega del otro aparato ---------- */
  function absorb(events) {
    if (!Array.isArray(events)) return 0;
    const have = new Set(doc.events.map(e => e.i));
    let n = 0;
    for (const e of events) {
      if (!e || !e.i || !e.y || have.has(e.i)) continue;
      have.add(e.i);
      doc.events.push(e);
      index(e);
      n++;
    }
    if (n) { save(); M4.emit('journal'); }
    return n;
  }
  // lo nuevo que hizo otro aparato desde `since` (para avisar)
  function freshFrom(since) {
    const out = { lists: 0, later: 0, likes: 0, seen: 0 };
    for (const e of latest.values()) {
      if (e.d === doc.dev || e.t <= since || e.op !== 'add') continue;
      if (e.y === 'plv') out.lists++;
      else if (e.y === 'wl') out.later++;
      else if (e.y === 'like') out.likes++;
      else if (e.y === 'hist') out.seen++;
    }
    return out;
  }

  // los datos de un vídeo que se guardan con él (para enseñarlo sin preguntar a nadie)
  function meta(v) {
    return { key: v.key || (v.id ? 'yt:' + v.id : ''), id: v.id || '', lid: v.lid || '', title: v.title || '', ch: v.channel || v.ch || '',
      chId: v.channelId || v.chId || '', thumb: v.thumb || '', dur: v.dur || v.duration || 0, src: v.src || (v.lid ? 'local' : 'yt') };
  }

  // lo que guarda un vídeo de una lista (sin lo que se añade al leerla)
  const clean = v => { const o = { ...v }; delete o._t; return o; };

  return { load, add, get, isOn, toggle, all, setPos, pos, watched, lists, newList, renameList, deleteList, inList, setInList,
    applyOrder, setOrder, cola, field, setField, clean,
    absorb, freshFrom, meta, events: () => doc.events, dev: () => doc.dev, saveNow: () => save(true) };
})();
