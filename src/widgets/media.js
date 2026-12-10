// Reproduciendo ahora (Spotify, navegador, etc. vía controles multimedia de Windows)
// window.Media lo comparten los widgets «media», «nowplaying» y «nowplaying-mini» (infox.js):
// un solo sondeo para todos y la portada se pide una vez por canción.
(() => {
  const state = { active: false, thumb: null, key: '', at: 0, position: 0, duration: 0, playing: false, raw: null };
  let inflight = null, last = 0;
  async function fetchNow() {
    const r = await api.media(!state.thumb);
    if (!r || !r.ok) return state;
    const key = `${r.title}|${r.artist}`;
    const same = key === state.key;
    if (!same) { state.thumb = null; state.key = key; }
    if (r.thumb) state.thumb = r.thumb;
    // Algunas apps no actualizan la posición a menudo: si no ha cambiado y sigue sonando, seguimos contando desde la última vez.
    const keepClock = same && r.playing && state.playing && r.position === state.raw && state.at;
    const { position, ...rest } = r;
    Object.assign(state, rest, { thumb: state.thumb, raw: r.position });
    if (!keepClock) { state.position = position || 0; state.at = Date.now(); }
    bus.emit('media', state);
    return state;
  }
  // force: ignora el mínimo de 1,2 s entre sondeos (varios tiles llaman a la vez)
  function poll(force) {
    if (inflight) return inflight;
    if (!force && Date.now() - last < 1200) return Promise.resolve(state);
    inflight = fetchNow().catch(() => state).finally(() => { last = Date.now(); inflight = null; });
    return inflight;
  }
  const appName = (id) => {
    if (!id) return '';
    let s = id.includes('!') ? id.split('!').pop() : id;
    s = s.replace(/\.exe$/i, '').replace(/^.*[\\/]/, '');
    if (/spotify/i.test(id)) return 'Spotify';
    if (/chrome/i.test(id)) return 'Chrome';
    if (/msedge/i.test(id)) return 'Edge';
    if (/firefox/i.test(id)) return 'Firefox';
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const ctl = (k) => {
    api.key(k);
    if (k === 'play' && state.active) { // respuesta inmediata; el sondeo lo confirma
      if (state.playing) state.position = posSec();
      state.playing = !state.playing; state.at = Date.now();
      bus.emit('media', state);
    }
    setTimeout(() => Media.poll(true), 450);
    setTimeout(() => Media.poll(true), 1500);
  };
  const posSec = () => (state.duration > 0 ? Math.min(state.duration, state.position + (state.playing ? (Date.now() - state.at) / 1000 : 0)) : 0);
  const progress = () => (state.duration > 0 ? posSec() / state.duration : 0);
  const cover = (cls) => state.thumb ? h('img', { class: cls, src: state.thumb }) : h('div', { class: cls }, icon('music', cls === 'cover' ? 0 : 64));
  window.Media = { state, poll, ctl, appName, progress, posSec };

  defineWidget('media', {
    name: 'Reproduciendo ahora',
    width: 320,
    mount(tile, ctx) {
      tile.classList.add('clickable', 'media-tile');
      const draw = () => {
        tile.innerHTML = '';
        if (!state.active) {
          tile.classList.add('square');
          tile.append(icon('music'));
          tile.title = 'Nada sonando';
          return;
        }
        tile.classList.remove('square'); tile.title = '';
        const btn = h('button', { class: 'mini-btn', onClick: (e) => { e.stopPropagation(); ctl('play'); } }, icon(state.playing ? 'pause' : 'play'));
        tile.append(cover('cover'), h('div', { class: 'stack media-info' },
          h('div', { class: 'ellipsis media-title' }, state.title || 'Sin título'),
          h('div', { class: 'lbl ellipsis media-artist' }, state.artist || appName(state.app))), btn);
      };
      ctx.on('media', draw);
      draw();
      ctx.every(2500, () => Media.poll());
    },
    popover(body) {
      const wrapEl = h('div');
      body.append(wrapEl);
      let raf;
      const draw = () => {
        cancelAnimationFrame(raf);
        wrapEl.innerHTML = '';
        if (!state.active) {
          wrapEl.append(h('div', { class: 'empty' }, 'No suena nada. Pon música en Spotify, YouTube…'));
        } else {
          const prog = h('i', { style: { width: '0%' } });
          const pos = h('span'), dur = h('span');
          wrapEl.append(cover('np-cover'),
            h('div', { style: { marginTop: '12px' } },
              h('div', { class: 'big ellipsis' }, state.title || 'Sin título'),
              h('div', { class: 'muted ellipsis', style: { fontSize: '13px' } }, [state.artist, state.album].filter(Boolean).join(' · ')),
              h('div', { class: 'lbl', style: { marginTop: '2px' } }, appName(state.app))),
            state.duration > 0 ? h('div', { style: { marginTop: '12px' } }, h('div', { class: 'progress' }, prog), h('div', { class: 'row between lbl', style: { marginTop: '4px' } }, pos, dur)) : null,
            h('div', { class: 'controls' },
              h('button', { class: 'btn round ghost', onClick: () => ctl('prev') }, icon('prev')),
              h('button', { class: 'btn round primary', style: { width: '54px', height: '54px', borderRadius: '27px', background: 'var(--blue)' }, onClick: () => ctl('play') }, icon(state.playing ? 'pause' : 'play')),
              h('button', { class: 'btn round ghost', onClick: () => ctl('next') }, icon('next'))));
          const tick = () => {
            if (state.duration > 0) {
              const p = posSec();
              prog.style.width = (100 * p / state.duration) + '%';
              pos.textContent = fmt.mmss(p * 1000); dur.textContent = fmt.mmss(state.duration * 1000);
            }
            raf = requestAnimationFrame(tick);
          };
          tick();
        }
        wrapEl.append(h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '14px', gap: '6px' } },
          h('button', { class: 'btn', onClick: () => api.key('voldown') }, icon('voldown'), '−'),
          h('button', { class: 'btn', onClick: () => api.key('mute') }, icon('mute')),
          h('button', { class: 'btn', onClick: () => api.key('volup') }, icon('volup'), '+')));
      };
      draw();
      const off = bus.on('media', draw);
      Media.poll(true);
      return () => { off(); cancelAnimationFrame(raf); };
    },
  });
})();
