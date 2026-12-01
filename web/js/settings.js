'use strict';
// Ajustes: la cuenta de YouTube, el aspecto (personalizable), la reproducción,
// tus carpetas, el móvil y las actualizaciones.

const SettingsPage = (() => {
  const { h, icon, $, api, toast, Settings, ANDROID, DESKTOP, route } = M4;
  const S = window.Mix4UpShell, A = window.Mix4UpAndroid;
  // el Mac sin firma de Apple no se instala solo: avisa y se baja desde la web
  const MAC = !!S && S.platform === 'darwin';

  const THEMES = [
    ['dark', 'Oscuro', '#0f0f13', '#22222b'], ['light', 'Claro', '#f7f6f3', '#ecebe7'], ['oled', 'Negro puro', '#000', '#18181c'],
    ['zine', 'Fanzine', '#0a0a0d', '#222226'], ['ocean', 'Océano', '#0b1420', '#183047'],
  ];
  const ACCENTS = ['#ff2e88', '#ff0033', '#ff7a00', '#ffd400', '#c8ff00', '#22d39a', '#00c2ff', '#4d7cff', '#9b5cff', '#ffffff'];
  const PRESETS = [
    ['Mix4Up', { theme: 'dark', accent: '#ff2e88', accent2: '#c8ff00', radius: 12, font: 'system' }],
    ['Clásico', { theme: 'dark', accent: '#ff0033', accent2: '#3ea6ff', radius: 12, font: 'system' }],
    ['Fanzine', { theme: 'zine', accent: '#c8ff00', accent2: '#ff2e88', radius: 2, font: 'narrow' }],
    ['Suave', { theme: 'light', accent: '#4d7cff', accent2: '#22d39a', radius: 18, font: 'rounded' }],
    ['Noche', { theme: 'oled', accent: '#9b5cff', accent2: '#00c2ff', radius: 14, font: 'system' }],
  ];

  /* ---------- conectar la cuenta de YouTube ---------- */
  async function connect() {
    if (DESKTOP && S.login) {
      toast('Inicia sesión en la ventana de Google que se abre');
      const r = await S.login();
      if (r && r.ok) await afterLogin(); else if (r && r.msg) toast(r.msg, { ms: 6000 });
      return;
    }
    if (ANDROID) { try { A.login(); } catch { toast('Actualiza Mix4Up para conectar tu cuenta'); } return; }
    // en un navegador normal (desarrollo): con un cookies.txt
    importCookies();
  }
  function importCookies() {
    M4.modal((box, close) => {
      const f = h('input', { type: 'file', accept: '.txt,text/plain' });
      f.onchange = async () => {
        const text = await f.files[0].text();
        try { await api('/api/yt/cookies', { method: 'POST', body: text }); close(); await afterLogin(); }
        catch (e) { toast('No se pudo: ' + e.message); }
      };
      box.append(h('h2', null, 'Conectar con un archivo de cookies'),
        h('p', null, 'Si tienes un cookies.txt de YouTube (exportado de tu navegador), elígelo aquí. Se guarda solo en este aparato.'), f,
        h('div.btns', null, h('button.btn.ghost', { onclick: () => close() }, 'Cerrar')));
    });
  }
  async function afterLogin() {
    const c = await YT.getCfg(true);
    M4.emit('account');
    if (c.connected && c.loggedIn) toast('¡Cuenta conectada! Tu inicio ya es el tuyo, sin Shorts.', { ms: 5000 });
    else if (c.connected) toast('Cuenta conectada. Si el inicio no cambia, vuelve a conectar.', { ms: 6000 });
    else toast('No se completó el inicio de sesión. Vuelve a intentarlo.', { ms: 5000 });
    if (location.hash === '' || location.hash === '#/' || location.hash.startsWith('#/settings')) M4.render();
  }
  window.M4loggedIn = afterLogin; // (lo llama la app del móvil)
  async function disconnect() {
    if (!await M4.confirm('¿Desconectar tu cuenta de YouTube?', 'Se borra la sesión guardada en este aparato.', 'Desconectar')) return;
    await api('/api/yt/cookies', { method: 'DELETE' }).catch(() => {});
    try { if (DESKTOP && S.logout) await S.logout(); if (ANDROID) A.logout(); } catch {}
    await YT.getCfg(true);
    M4.emit('account');
    toast('Cuenta desconectada');
    M4.render();
  }

  async function addFolder() {
    let p = '';
    if (DESKTOP && S.pickFolder) p = await S.pickFolder();
    else p = await M4.prompt('Ruta de la carpeta', '', 'Añadir', 'C:\\Users\\…\\Vídeos');
    if (!p) return;
    try { await api('/api/folders', { json: { add: p } }); toast('Carpeta añadida. Leyendo los vídeos…'); setTimeout(() => M4.go('/local?r=1'), 400); }
    catch (e) { toast(e.message); }
  }

  /* ---------- piezas de la página ---------- */
  // cada fila: el nombre y la explicación a la izquierda, lo que se toca a la derecha
  // (data-q: lo que mira el buscador de arriba)
  // (sub puede ser un elemento, para cambiarlo luego: «Mirando…» → «120 MB»)
  const row = (label, sub, ...ctrl) => h('div.set', { 'data-q': label + ' ' + (typeof sub === 'string' ? sub : '') }, h('span', null, label, sub ? h('small', null, sub) : ''), ...ctrl);
  // la fila ancha: lo que se toca va debajo, a todo lo ancho (temas, colores…)
  const wide = (label, sub, ...ctrl) => { const r = row(label, sub, ...ctrl); r.classList.add('wide'); return r; };
  const sw = (key, label, sub, onChange) => {
    const on = !!Settings.get()[key];
    const s = h('span.switch' + (on ? '.on' : ''), { role: 'switch', tabindex: 0, 'aria-checked': on, 'aria-label': label }, h('i'));
    const flip = () => { const v = !Settings.get()[key]; Settings.set({ [key]: v }); s.classList.toggle('on', v); s.setAttribute('aria-checked', v); M4.haptic('tick'); onChange && onChange(v); };
    s.onclick = flip;
    s.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } };
    const r = row(label, sub, s);
    r.classList.add('tog');
    // en el móvil, toda la fila es el interruptor (más fácil de acertar con el dedo)
    r.onclick = e => { if (e.target !== s && !s.contains(e.target)) flip(); };
    return r;
  };
  const sel = (key, label, sub, opts, onChange) => {
    const s = h('select', { 'aria-label': label, onchange: e => { const v = isNaN(+e.target.value) || e.target.value === '' ? e.target.value : +e.target.value; Settings.set({ [key]: v }); onChange && onChange(v); } },
      ...opts.map(([v, l]) => h('option', { value: v, selected: String(Settings.get()[key]) === String(v) }, l)));
    return row(label, sub, s);
  };
  // botones de «elige uno» (para pocas opciones: se ve todo de un vistazo)
  const seg = (key, label, sub, opts, onChange) => {
    const box = h('div.ajx-seg', { role: 'radiogroup', 'aria-label': label });
    const paint = () => box.replaceChildren(...opts.map(([v, l]) => h('button' + (String(Settings.get()[key]) === String(v) ? '.on' : ''), { role: 'radio', 'aria-checked': String(Settings.get()[key]) === String(v),
      onclick: () => { Settings.set({ [key]: v }); M4.haptic('tick'); paint(); onChange && onChange(v); } }, l)));
    paint();
    return row(label, sub, box);
  };
  // una barra con su valor al lado
  const rng = (label, sub, { min, max, step = 1, get, set, fmt = x => x }) => {
    const out = h('output.ajx-val', null, fmt(get()));
    const r = h('input', { type: 'range', min, max, step, value: get(), 'aria-label': label, oninput: e => { set(+e.target.value); out.textContent = fmt(+e.target.value); } });
    return row(label, sub, h('div.ajx-range', null, r, out));
  };
  const grp = t => h('h3.ajx-grp', null, t);
  const NS = 'http://www.w3.org/2000/svg';
  // iconos que no están en la página (el teclado y el candado)
  const svg = d => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.style.fill = 'none'; s.innerHTML = d; return s; };
  const IC_KEYS = '<rect x="2.5" y="6" width="19" height="12.5" rx="2.6"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14.5h9"/>';
  const IC_LOCK = '<rect x="4.5" y="10.5" width="15" height="10" rx="2.6"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><path d="M12 14.5v2.2"/>';
  const ico = ic => ic.startsWith('<') ? svg(ic) : icon(ic);
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const bytes = n => n >= 1 << 30 ? (n / (1 << 30)).toFixed(1).replace('.', ',') + ' GB' : n >= 1 << 20 ? Math.round(n / (1 << 20)) + ' MB' : n > 0 ? Math.max(1, Math.round(n / 1024)) + ' KB' : 'nada';
  const danger = { background: '#e5484d', color: '#fff', borderColor: 'transparent' };

  /* ---------- copia de los ajustes (exportar / importar / restablecer) ---------- */
  // lo que no se copia: el móvil emparejado y las marcas internas
  const PRIVATE = ['pc', 'qualMax', 'fsFitV1'];
  function exportSettings() {
    const out = {};
    for (const [k, v] of Object.entries(Settings.get())) if (!PRIVATE.includes(k)) out[k] = v;
    const json = JSON.stringify({ mix4up: 'ajustes', v: 1, at: new Date().toISOString(), settings: out }, null, 2);
    if (ANDROID) {
      navigator.clipboard.writeText(json).then(() => toast('Ajustes copiados: pégalos donde quieras guardarlos'))
        .catch(() => { try { A.share(json); } catch { toast('No se pudieron copiar'); } });
      return;
    }
    const a = h('a', { href: URL.createObjectURL(new Blob([json], { type: 'application/json' })), download: 'mix4up-ajustes.json' });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Ajustes guardados en «mix4up-ajustes.json»');
  }
  function applyImport(text) {
    let d;
    try { d = JSON.parse(text); } catch { throw new Error('Eso no parece un archivo de ajustes de Mix4Up'); }
    const src = d && typeof d.settings === 'object' ? d.settings : d;
    if (!src || typeof src !== 'object' || Array.isArray(src)) throw new Error('Eso no parece un archivo de ajustes de Mix4Up');
    const ok = new Set([...Object.keys(Settings.defaults), 'sleepFade', 'sleepCustom']);
    const patch = {};
    for (const [k, v] of Object.entries(src)) if (ok.has(k) && !PRIVATE.includes(k) && v !== null && typeof v !== 'object') patch[k] = v;
    if (!Object.keys(patch).length) throw new Error('No había ningún ajuste que traer');
    Settings.set({ ...patch, lookVer: Date.now() });
    return Object.keys(patch).length;
  }
  function importSettings() {
    M4.modal((box, close) => {
      const ta = h('textarea.ajx-paste', { placeholder: '{ "mix4up": "ajustes", … }', rows: 6 });
      const f = h('input', { type: 'file', accept: '.json,application/json,text/plain' });
      const go = text => { try { const n = applyImport(text); close(); toast('Listo: ' + n + ' ajustes traídos'); M4.render(); } catch (e) { toast(e.message, { ms: 5000 }); } };
      f.onchange = async () => { if (f.files[0]) go(await f.files[0].text()); };
      box.append(h('h2', null, 'Traer ajustes'),
        h('p', null, 'Elige el archivo que guardaste (mix4up-ajustes.json) o pega aquí su contenido. Lo que traigas sustituye a lo que tienes.'), f, ta,
        h('div.btns', null, h('button.btn.ghost', { onclick: () => close() }, 'Cancelar'), h('button.btn.acc', { onclick: () => go(ta.value) }, 'Traer')));
    });
  }
  async function resetAll() {
    if (!await M4.confirm('¿Dejar todos los ajustes como al principio?', 'El aspecto, la reproducción, el inicio… Tu cuenta, tus carpetas, tu historial y tus listas no se tocan.', 'Restablecer', true)) return;
    Settings.set({ ...Settings.defaults, lookVer: Date.now() });
    toast('Ajustes como recién instalado');
    M4.render();
  }

  // cada aparato ve solo sus ajustes: en el móvil no salen los del PC y al revés
  // (en un navegador normal, sin la app, salen todos)
  const onPhone = ANDROID || !DESKTOP, onPC = DESKTOP || !ANDROID;

  /* ---------- la página ---------- */
  route(/^\/settings$/, async () => {
    const v = $('#view');
    v.className = '';
    const main = $('#main');
    main.scrollTop = 0;
    const cfg = await YT.getCfg();
    let info = {};
    try { info = await api('/api/info'); } catch {}

    const cards = [];
    const sec = (id, ic, title, sub, ...kids) => {
      const c = h('section.ajx-card', { id: 'ajx-' + id, 'data-title': title, },
        h('header.ajx-head', null, h('i.ajx-ic', null, ico(ic)), h('div', null, h('h2', null, title), sub ? h('p', null, sub) : '')),
        h('div.ajx-rows', null, ...kids));
      c._ic = ic;
      cards.push(c);
      return c;
    };

    /* cuenta */
    const me = cfg.connected ? YT.meCached() : null;
    const who = h('div.ajx-who', null,
      me && me.photo ? h('img', { src: me.photo, alt: '' }) : h('i', null, icon('user')),
      h('div', null, h('b', null, me && me.name ? me.name : cfg.connected ? 'Tu cuenta de YouTube' : 'Sin conectar'),
        h('span.ajx-pill' + (cfg.connected ? (cfg.loggedIn ? '.ok' : '.wait') : ''), null, cfg.connected ? (cfg.loggedIn ? 'Conectada' : 'Comprobando la sesión…') : 'Sin cuenta'),
        h('small', null, cfg.connected ? 'Tu inicio, suscripciones, historial y listas vienen de tu cuenta. La sesión se guarda solo en este aparato.' : 'Conéctala para ver tus recomendaciones (sin Shorts), suscripciones, historial y listas.')),
      cfg.connected ? h('div.btns', null, h('button.btn', { onclick: connect }, 'Volver a conectar'), h('button.btn.ghost', { onclick: disconnect }, 'Desconectar'))
        : h('button.btn.acc', { onclick: connect }, 'Conectar con YouTube'));
    who.dataset.q = 'cuenta youtube conectar desconectar sesion';
    who.classList.add('set');
    const cuenta = sec('cuenta', 'user', 'Cuenta de YouTube', 'Tus recomendaciones, sin Shorts.', who,
      !onPC ? '' : row('Con la sesión de tu navegador', 'Si ya tienes YouTube abierto en el navegador del PC (mejor Firefox), Mix4Up puede usar esa sesión.',
        h('div.btns', null, ...[['firefox', 'Firefox'], ['chrome', 'Chrome'], ['edge', 'Edge']].map(([b, n]) => h('button.btn.ghost', { onclick: async e => {
          const btn = e.currentTarget; btn.disabled = true; toast('Leyendo la sesión de ' + n + '… (ciérralo si da error)');
          try { await api('/api/yt/frombrowser?b=' + b, { method: 'POST' }); await afterLogin(); } catch (err) { toast(err.message, { ms: 7000 }); } finally { btn.disabled = false; }
        } }, n)))),
      ANDROID ? row('Traer la sesión del PC', Sync.paired() ? 'Si en el PC ya conectaste YouTube, el móvil la recibe por tu WiFi (no pasa por internet).' : 'Primero conecta el móvil con el PC (más abajo, en «Conectar con el PC»). Luego la sesión del PC pasa al móvil por tu WiFi.',
        h('button.btn' + (cfg.connected ? '.ghost' : '.acc'), { disabled: !Sync.paired(), onclick: async e => {
          const btn = e.currentTarget; btn.disabled = true;
          try { await Sync.pullAccount(); await afterLogin(); } catch (err) { toast(err.message, { ms: 7000 }); } finally { btn.disabled = false; }
        } }, 'Traer del PC')) : '',
      !DESKTOP && !ANDROID ? '' : row('Con un archivo de cookies', 'Por si el inicio de sesión de Google no deja entrar desde aquí.', h('button.btn.ghost', { onclick: importCookies }, 'Elegir cookies.txt')));

    /* aspecto */
    const themeBox = h('div.themes');
    const paintThemes = () => themeBox.replaceChildren(...THEMES.map(([id, name, bg, card]) => h('button' + (Settings.get().theme === id ? '.sel' : ''), { onclick: () => { Settings.set({ theme: id, lookVer: Date.now() }); paintThemes(); } },
      h('div.sw', { style: { background: bg } }, h('i', { style: { background: card } }), h('i', { style: { background: Settings.get().accent } }), h('i', { style: { background: Settings.get().accent2 } })), h('b', null, name))));
    paintThemes();
    const accBox = h('div.swatches');
    const paintAcc = () => accBox.replaceChildren(...ACCENTS.map(c => h('button' + (Settings.get().accent === c ? '.sel' : ''), { style: { background: c }, title: c, 'aria-label': c, onclick: () => { Settings.set({ accent: c, lookVer: Date.now() }); paintAcc(); paintThemes(); acc1.value = c; } })));
    const acc1 = h('input', { type: 'color', value: Settings.get().accent, title: 'Otro color', oninput: e => { Settings.set({ accent: e.target.value, lookVer: Date.now() }); paintAcc(); paintThemes(); } });
    paintAcc();
    const acc2 = h('input', { type: 'color', value: Settings.get().accent2, oninput: e => { Settings.set({ accent2: e.target.value, lookVer: Date.now() }); paintThemes(); } });
    const NAVS = [['float', 'Flotante', 'Semitransparente, flotando'], ['floatSolid', 'Flotante sólido', 'Flotando, sin transparencia'], ['mini', 'Mini', 'Solo iconos, pequeño y centrado'], ['solid', 'Clásico', 'Pegado abajo, como YouTube']];
    const navBox = h('div.navopts');
    const paintNav = () => navBox.replaceChildren(...NAVS.map(([id, name, sub]) => h('button' + (Settings.get().navStyle === id ? '.sel' : ''), { onclick: () => { Settings.set({ navStyle: id, lookVer: Date.now() }); M4.haptic('tick'); paintNav(); } },
      h('i.nprev.n-' + id, null, h('b'), h('b'), h('b'), h('b')), h('span', null, name), h('small', null, sub))));
    paintNav();
    const aspecto = sec('aspecto', 'palette', 'Aspecto', 'Colores, tema, letra y formas: a tu gusto.',
      wide('Estilos listos', 'Un toque y cambia todo; luego lo retocas a tu gusto.',
        h('div.ajx-presets', null, PRESETS.map(([n, p]) => h('button', { onclick: () => { Settings.set({ ...p, lookVer: Date.now() }); M4.render(); } },
          h('i', { style: { background: THEMES.find(t => t[0] === p.theme)[2] } }, h('b', { style: { background: p.accent } }), h('b', { style: { background: p.accent2 } })), n)))),
      wide('Tema', '', themeBox),
      grp('Colores'),
      wide('Color principal', 'Botones, la barra del vídeo, lo seleccionado.', h('div.ajx-colors', null, accBox, h('label.ajx-pick', { title: 'Elegir otro' }, acc1, 'Otro'))),
      row('Color secundario', 'Detalles: el temporizador, «Suscrito», el tramo A-B.', h('label.ajx-pick', null, acc2, 'Elegir')),
      grp('Formas y letra'),
      rng('Esquinas', 'De rectas a muy redondeadas.', { min: 0, max: 24, get: () => +Settings.get().radius || 0, set: x => Settings.set({ radius: x, lookVer: Date.now() }), fmt: x => x + ' px' }),
      sel('font', 'Letra', 'La de toda la app.', [['system', 'La del sistema'], ['rounded', 'Redondeada'], ['narrow', 'Estrecha'], ['serif', 'Con serifa'], ['mono', 'Máquina de escribir']]),
      !onPC ? '' : seg('density', 'Tamaño de las miniaturas', 'Cuántos vídeos caben por fila.', [['compact', 'Pequeñas'], ['normal', 'Normales'], ['big', 'Grandes']]),
      !onPhone ? '' : grp('Menú de abajo (móvil)'),
      !onPhone ? '' : wide('Estilo del menú', 'Cómo quieres la barra de Inicio, Suscripciones, Mis vídeos y Tú.', navBox),
      !onPhone ? '' : rng('Transparencia del menú', 'Cuánto se ve lo de detrás (en el menú flotante).', { min: 25, max: 100, get: () => +Settings.get().navAlpha || 72, set: x => Settings.set({ navAlpha: x, lookVer: Date.now() }), fmt: x => x + ' %' }),
      grp('Más'),
      sw('syncLook', 'Mismo aspecto en el móvil y el PC', 'Al sincronizar, el aspecto que cambies en uno pasa al otro (lo que solo es de un aparato, como el menú de abajo del móvil, se queda en el suyo).'),
      row('Volver al aspecto de siempre', 'El de Mix4Up recién instalado.', h('button.btn.ghost', { onclick: () => { Settings.set({ ...PRESETS[0][1], density: 'normal', lookVer: Date.now() }); M4.render(); } }, icon('refresh'), 'Restablecer')));

    /* inicio */
    const inicio = sec('inicio', 'home', 'Inicio', 'Con qué se abre Mix4Up y qué sale en tu inicio.',
      seg('startPage', 'Al abrir Mix4Up', 'La página con la que empieza.', [['home', 'Inicio'], ['subs', 'Suscripciones'], ['local', 'Mis vídeos'], ['cola', 'Tu cola']]),
      sw('homeContinue', 'Fila de «Seguir viendo»', 'Los vídeos que dejaste a medias, arriba del todo.'),
      sw('homeChips', 'Temas encima de las recomendaciones', 'Todo, Música, Directos… (los de YouTube).'),
      sw('hideWatched', 'Ocultar lo que ya has visto', 'En el inicio no salen los vídeos que viste casi enteros.'));

    /* reproducción */
    const stepLabel = h('span');
    const paintStep = () => { stepLabel.textContent = (+Settings.get().seekStep || 10) + ' s'; };
    paintStep();
    const repro = sec('repro', 'play', 'Reproducción', 'Cómo empiezan, suenan y se ven los vídeos.',
      grp('Al ver un vídeo'),
      sw('autoplay', 'Reproducción automática', 'Al acabar un vídeo, empieza el siguiente.'),
      sw('nextUpCard', 'Aviso de «A continuación»', 'Los últimos segundos sale el siguiente con una cuenta atrás, para verlo ya o cancelarlo.'),
      sw('resume', 'Seguir donde lo dejaste', 'Los vídeos empiezan donde te quedaste (también si lo empezaste en el otro aparato).'),
      seg('seekStep', 'Salto al adelantar o atrasar', 'Al tocar dos veces a un lado del vídeo' + (onPC ? ' y con las teclas J y L.' : '.'), [[5, '5 s'], [10, '10 s'], [15, '15 s'], [30, '30 s']], paintStep),
      grp('Calidad'),
      sel('quality', 'Calidad de YouTube', 'La que se elige al abrir un vídeo (luego se puede cambiar en ⚙).', [['max', 'La máxima'], ['auto', 'Automática (según la pantalla)'], ['2160', '4K'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']]),
      sel('qualityCap', 'Calidad automática como mucho', 'Solo con «Automática», para no gastar datos de más.', [[2160, '4K'], [1440, '1440p'], [1080, '1080p'], [720, '720p'], [480, '480p']]),
      grp('Sonido y velocidad'),
      rng('Volumen', 'El mismo que el del reproductor.', { min: 0, max: 100, step: 5, get: () => Math.round((+Settings.get().volume || 0) * 100), set: x => Settings.set({ volume: x / 100, muted: false }), fmt: x => x + ' %' }),
      sel('speed', 'Velocidad', 'La de cada vídeo nuevo.', [[0.75, '0,75×'], [1, 'Normal'], [1.25, '1,25×'], [1.5, '1,5×'], [1.75, '1,75×'], [2, '2×']]),
      sel('audioLang', 'Idioma del audio', 'En los vídeos con varios idiomas (doblados). Se puede cambiar en cada vídeo desde ⚙.', [['orig', 'El original del vídeo'], ['es', 'Español'], ['en', 'Inglés'], ['ca', 'Catalán'], ['fr', 'Francés'], ['pt', 'Portugués'], ['it', 'Italiano'], ['de', 'Alemán'], ['ja', 'Japonés']]),
      ANDROID ? grp('En el móvil') : '',
      ANDROID ? sw('fillScreen', 'Llenar la pantalla en pantalla completa', 'Sin bordes negros, también por la zona de la cámara. Pellizca el vídeo para cambiarlo al momento.') : '',
      ANDROID ? sw('haptics', 'Vibración', 'Una vibración suave al tocar, al dar a me gusta, al mantener pulsado…') : '',
      ANDROID ? sw('bgPlay', 'Seguir sonando en segundo plano', 'Al salir de la app o apagar la pantalla, el vídeo sigue sonando, con controles en la notificación.') : '',
      ANDROID ? sw('autoPip', 'Ventanita al salir de la app', 'Si sales con el botón de inicio mientras ves un vídeo, sigue en una ventanita flotante (como YouTube).') : '',
      grp('Temporizador para dormir'),
      sel('sleepAction', 'Al acabar el temporizador', '', [['pause', 'Parar el vídeo'], ['close', 'Parar y cerrar Mix4Up'], ...(DESKTOP ? [['shutdown', 'Parar y apagar el PC']] : [])]));

    /* subtítulos */
    const cue = h('div.ajx-cue', null, h('span', null, 'Así se verán los subtítulos'));
    const paintCue = () => cue.style.setProperty('--cue', (+Settings.get().subSize || 100) + '%');
    paintCue();
    const subt = sec('subs', 'cc', 'Subtítulos', 'Si el vídeo los tiene.',
      sw('subs', 'Subtítulos activados', 'Al abrir un vídeo (con la C los quitas y pones).'),
      sel('subLang', 'Idioma de los subtítulos', 'Si no está, sale el inglés.', [['es', 'Español'], ['en', 'Inglés'], ['ca', 'Catalán'], ['fr', 'Francés'], ['pt', 'Portugués'], ['it', 'Italiano'], ['de', 'Alemán']]),
      seg('subSize', 'Tamaño de la letra', '', [[80, 'Pequeña'], [100, 'Normal'], [130, 'Grande'], [160, 'Enorme']], paintCue),
      cue);

    /* atajos de teclado (lo que hace el reproductor con cada tecla) */
    const KEYS = [
      [['Espacio', 'K'], 'Reproducir o pausar'], [['←', '→'], 'Atrasar o adelantar 5 s'], [['J', 'L'], ['Atrasar o adelantar ', stepLabel]],
      [['↑', '↓'], 'Subir o bajar el volumen'], [['M'], 'Silenciar'], [['F'], 'Pantalla completa'], [['T'], 'Modo cine'],
      [['C'], 'Subtítulos'], [['I'], 'Imagen dentro de imagen'], [['Mayús', 'N'], 'Siguiente vídeo'], [['<', '>'], 'Más lento o más rápido'],
      [[',', '.'], 'Fotograma a fotograma (en pausa)'], [['0', '…', '9'], 'Ir al 0 %, 10 %… 90 %'],
    ];
    const teclado = !onPC ? null : sec('teclado', IC_KEYS, 'Atajos de teclado', 'Mientras ves un vídeo.',
      h('div.ajx-keys', null, KEYS.map(([ks, what]) => h('div.ajx-kbd', { 'data-q': ks.join(' ') + ' ' + (typeof what === 'string' ? what : what[0] + ' salto') },
        h('span', null, ks.map(k => k === '…' ? h('em', null, '…') : h('kbd', null, k))), h('small', null, what)))));

    /* sin shorts */
    const shorts = sec('shorts', 'hide', 'Sin Shorts', 'Ni uno, en ningún sitio.',
      row('Los Shorts no salen nunca', 'Ni en inicio, ni en búsquedas, ni en canales, ni en relacionados, ni en suscripciones.', h('div.ajx-stat', null, h('b', null, YT.shortsRemoved()), 'quitados en esta sesión')),
      sw('strictShorts', 'Quitar también los vídeos de menos de 1 minuto', 'Por si alguno se cuela sin parecer un Short.'));

    /* privacidad */
    const histN = () => Journal.all('hist').length;
    const histSub = h('span');
    const paintHist = () => { histSub.textContent = histN() ? histN() + ' vídeos en tu historial de Mix4Up (también se borran en el otro aparato al sincronizar). El de YouTube no se toca.' : 'Tu historial de Mix4Up está vacío.'; };
    paintHist();
    const histRow = row('Borrar el historial', histSub, h('button.btn.ghost.ajx-danger', { onclick: async () => {
      if (!histN()) { toast('No hay nada que borrar'); return; }
      if (!await M4.confirm('¿Borrar tu historial de Mix4Up?', 'Se quitan ' + histN() + ' vídeos del historial y de «Seguir viendo». Tu historial de YouTube no se toca.', 'Borrar', true)) return;
      for (const e of Journal.all('hist')) Journal.add('hist', e.k, 'del');
      paintHist();
      toast('Historial borrado');
    } }, icon('trash'), 'Borrar'));
    const cacheSub = h('span', null, 'Mirando…');
    const paintCache = () => api('/api/yt/cache/info').then(c => { cacheSub.textContent = (c.bytes ? bytes(c.bytes) + ' en ' + c.files + (c.files === 1 ? ' vídeo' : ' vídeos') : 'Vacía') + ' · como mucho ' + bytes(c.max) + '. Se vacía sola cada vez que abres Mix4Up.'; }).catch(() => { cacheSub.textContent = 'No se pudo mirar'; });
    const cacheRow = row('Caché de vídeos de YouTube', cacheSub, h('button.btn.ghost', { onclick: async () => {
      try { const r = await api('/api/yt/cache/clear', { method: 'POST' }); toast(r.freed ? 'Liberados ' + bytes(r.freed) : 'Ya estaba vacía'); } catch (e) { toast(e.message); }
      paintCache();
    } }, 'Vaciar'));
    paintCache();
    const priv = sec('privacidad', IC_LOCK, 'Privacidad', 'Lo que se apunta de lo que ves. Todo se queda en tus aparatos.',
      sw('markWatched', 'Contar en tu historial de YouTube lo que ves aquí', 'Así YouTube aprende de lo que ves en Mix4Up y te recomienda mejor.'),
      sw('histPause', 'Pausar el historial de Mix4Up', 'Lo que veas no se apunta en tu historial ni en «Seguir viendo» (sí se guarda dónde te quedaste).'),
      histRow, cacheRow);

    /* tus vídeos */
    const folders = h('div.ajx-folders');
    const paintFolders = list => folders.replaceChildren(...(list || []).map(f => h('div.set', { 'data-q': 'carpeta ' + f }, h('span.ajx-path', null, icon('folder'), h('code', null, f)),
      DESKTOP ? h('button.btn.ghost', { onclick: async () => { const r = await api('/api/folders', { json: { remove: f } }); paintFolders(r.folders); } }, 'Quitar') : '')));
    paintFolders(info.folders);
    const vids = sec('videos', 'folder', 'Mis vídeos', ANDROID ? 'Los vídeos de tu móvil.' : 'Las carpetas de tu PC que se leen.',
      row(ANDROID ? 'Los vídeos del móvil' : 'Carpetas que se leen', ANDROID ? 'Mix4Up enseña todos los vídeos de tu móvil.' : 'MP4, MKV, WebM, MOV, AVI… (los que la ventana no abre tal cual se convierten al vuelo).',
        DESKTOP ? h('button.btn', { onclick: addFolder }, icon('folder'), 'Añadir carpeta') : ''),
      folders,
      row('Las descargas van a', '', h('code.ajx-code', null, info.downloads || '—')));

    /* móvil y PC */
    const syncBox = h('div.ajx-sync');
    const movil = sec('movil', 'devices', ANDROID ? 'Conectar con el PC' : 'Conectar el móvil', 'En la misma WiFi, sin pasar por internet.',
      row('Sincroniza lo que ves, dónde te quedaste, tus listas y los vídeos ocultos', 'Lo que borras en uno se borra en el otro y no vuelve.'),
      syncBox);
    Sync.paintSettings(syncBox);

    /* actualizaciones */
    const upd = h('div.set', { 'data-q': 'version actualizacion buscar' });
    const act = sec('updates', 'refresh', 'Actualizaciones', '', upd,
      MAC ? row('En el Mac', 'Mix4Up te avisa cuando hay una versión nueva y abre la web para bajarla.') : sw('autoUpdate', 'Actualizar sola', 'Mix4Up se baja e instala las versiones nuevas sin preguntar.'),
      row('Web oficial', 'Mix²: Mix4Up y MixUp en una web, con las descargas y las novedades.', h('a.btn.ghost', { href: 'https://luckicla.github.io/mix2-project/', target: '_blank', rel: 'noopener' }, icon('link'), 'Abrir')));
    paintUpdate(upd, info);

    /* avanzado */
    const tools = row('yt-dlp (lo que habla con YouTube)', 'Comprobando…', h('button.btn.ghost', { onclick: async () => { await api('/api/yt/tools', { method: 'POST' }); toast('Buscando la última versión de yt-dlp…'); } }, 'Actualizar ya'));
    const adv = sec('avanzado', 'gear', 'Avanzado', 'Copias de tus ajustes, herramientas y datos.',
      grp('Tus ajustes'),
      row('Guardar una copia', ANDROID ? 'Se copian para que los pegues donde quieras.' : 'Un archivo con todos tus ajustes, para otro PC o por si acaso.', h('button.btn', { onclick: exportSettings }, icon('download'), ANDROID ? 'Copiar' : 'Guardar')),
      row('Traer una copia', 'Desde el archivo que guardaste.', h('button.btn.ghost', { onclick: importSettings }, 'Traer')),
      row('Restablecer todos los ajustes', 'Como recién instalado. Tu cuenta, carpetas, historial y listas se quedan.', h('button.btn.ghost.ajx-danger', { onclick: resetAll }, 'Restablecer')),
      grp('Herramientas'),
      tools,
      row('Carpeta de datos', '', h('code.ajx-code', null, info.data || '—')),
      h('div.ajx-about', null, h('img', { src: 'img/logo.svg', alt: '' }), h('div', null, h('b', null, 'Mix4Up ' + (info.version || '')), h('small', null, 'Hermano de MixUp. Sin anuncios, sin Shorts, sin enviar tus datos a nadie.'))));
    api('/api/yt/tools?v=1').then(t => { tools.querySelector('small').textContent = t.ready ? 'Lista' + (t.version ? ' · versión ' + t.version : '') + (t.busy ? ' · actualizando…' : '') : t.busy ? 'Descargando (solo la primera vez)…' : 'Se descargará al ver el primer vídeo'; }).catch(() => {});

    /* el índice de la izquierda (en el móvil, una fila de botones que se desliza) y el buscador */
    const list = [cuenta, aspecto, inicio, repro, subt, teclado, shorts, priv, vids, movil, act, adv].filter(Boolean);
    const nav = h('nav.ajx-nav', { 'aria-label': 'Secciones de Ajustes' }, list.map(c => h('a', { href: '#' + c.id, 'data-for': c.id, onclick: e => { e.preventDefault(); jump(c); } },
      ico(c._ic), h('span', null, c.dataset.title))));
    const q = h('input', { type: 'search', placeholder: 'Buscar un ajuste…', 'aria-label': 'Buscar un ajuste', autocomplete: 'off' });
    const none = h('div.ajx-none', { hidden: true }, icon('search', 'big'), h('b', null, 'Ningún ajuste coincide'), h('small', null, 'Prueba con otra palabra: «calidad», «subtítulos», «tema»…'));
    const body = h('div.ajx-body', null, ...list, none);
    const page = h('div.settings.ajx', null, nav, body);
    v.replaceChildren(h('div.pagehead.ajx-top', null, h('h1', null, 'Ajustes'), h('label.ajx-search', null, icon('search'), q)), page);

    function jump(c) {
      if (c.hidden) { q.value = ''; filter(''); }
      const y = c.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - (innerWidth <= 760 ? nav.offsetHeight + 8 : 14);
      main.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      mark(c.id);
    }
    let cur = '';
    function mark(id) {
      if (id === cur) return;
      cur = id;
      for (const a of nav.children) a.classList.toggle('on', a.dataset.for === id);
      const a = nav.querySelector('.on');
      // en el móvil, que el botón de la sección se vea en la fila
      if (a && nav.scrollWidth > nav.clientWidth + 4) nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' });
    }
    // la sección que estás viendo se marca en el índice
    const spy = () => {
      if (!page.isConnected) { main.removeEventListener('scroll', spy); return; }
      const vis = list.filter(c => !c.hidden);
      if (!vis.length) return;
      const top = main.getBoundingClientRect().top + (innerWidth <= 760 ? nav.offsetHeight + 40 : 120);
      let at = vis[0];
      for (const c of vis) if (c.getBoundingClientRect().top <= top) at = c;
      if (main.scrollTop + main.clientHeight >= main.scrollHeight - 4) at = vis[vis.length - 1];
      mark(at.id);
    };
    main.addEventListener('scroll', spy, { passive: true });
    spy();

    // el buscador: deja solo las filas que dicen lo que buscas (sin mirar tildes)
    function filter(text) {
      const w = norm(text.trim());
      page.classList.toggle('searching', !!w);
      let shown = 0;
      for (const c of list) {
        const all = !w || norm(c.dataset.title).includes(w);
        let hits = 0;
        for (const r of c.querySelectorAll('.set, .ajx-kbd, .ajx-cue')) {
          const t = r.dataset.q || (r.firstElementChild ? r.firstElementChild.textContent : r.textContent);
          const ok = all || norm(t).includes(w);
          r.classList.toggle('ajx-out', !ok);
          if (ok) hits++;
        }
        c.hidden = !all && !hits;
        if (!c.hidden) shown++;
        const a = nav.querySelector(`[data-for="${c.id}"]`);
        if (a) a.classList.toggle('dim', c.hidden);
      }
      none.hidden = shown > 0;
      cur = ''; spy();
    }
    q.addEventListener('input', () => filter(q.value));
    q.addEventListener('keydown', e => { if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; filter(''); } });
    // si vienes de un enlace a una sección (#/settings?s=repro), allí
    const want = M4.parseHash().q.get('s');
    const target = want && list.find(c => c.id === 'ajx-' + want);
    if (target) setTimeout(() => jump(target), 60);
  });

  /* ---------- actualizaciones (las mismas en el PC y en el móvil) ---------- */
  let updState = null;
  const updListeners = new Set();
  let toldMac = '';
  function onUpdState(s) {
    updState = s; updListeners.forEach(f => f(s));
    if (s && s.state === 'ready' && !Settings.get().autoUpdate) toast('Hay una versión nueva de Mix4Up', { action: 'Actualizar', fn: install });
    if (s && s.mac && s.state === 'available' && toldMac !== s.version) { toldMac = s.version; toast('Hay una versión nueva de Mix4Up: ' + (s.version || ''), { action: 'Descargar', fn: install, ms: 12000 }); }
  }
  if (DESKTOP && S.onUpdate) S.onUpdate(onUpdState);
  window.M4update = json => { try { onUpdState(typeof json === 'string' ? JSON.parse(json) : json); } catch {} };
  function check() { if (DESKTOP) S.check().then(s => s && onUpdState(s)); else if (ANDROID) A.checkUpdate(true); }
  function install() { if (DESKTOP) S.install(); else if (ANDROID) A.installUpdate(); }
  function paintUpdate(box, info) {
    const label = h('span', null, 'Versión ' + (info.version || '').split('.').slice(0, 3).join('.'), h('small'));
    const btn = h('button.btn.acc', { onclick: () => { if (updState && updState.state === 'ready') install(); else { check(); } } }, 'Buscar actualización');
    box.replaceChildren(label, btn);
    const paint = s => {
      if (!box.isConnected) { updListeners.delete(paint); return; }
      const small = label.querySelector('small');
      if (!s) { small.textContent = DESKTOP || ANDROID ? 'Toca para mirar si hay una nueva' : 'En el navegador no se actualiza sola'; return; }
      const map = { checking: 'Mirando si hay una nueva…', none: 'Tienes la última', available: 'Hay una nueva: ' + (s.version || '') + (s.mac ? ' · se baja desde la web' : ''), downloading: 'Bajando la nueva… ' + (s.pct || 0) + '%', ready: 'Lista para instalar: ' + (s.version || ''), installing: 'Instalando…', error: 'No se pudo: ' + (s.msg || '') };
      small.textContent = map[s.state] || '';
      btn.textContent = s.mac && s.state === 'available' ? 'Descargar' : s.state === 'ready' || s.state === 'available' ? 'Actualizar' : s.state === 'downloading' || s.state === 'installing' ? 'Un momento…' : 'Buscar actualización';
      btn.disabled = s.state === 'downloading' || s.state === 'installing' || s.state === 'checking';
      if (s.state === 'available') btn.onclick = () => install();
    };
    updListeners.add(paint);
    paint(updState);
    if (DESKTOP && S.state) S.state().then(s => s && onUpdState(s)).catch(() => {});
  }

  return { connect, disconnect, addFolder, check, install };
})();
