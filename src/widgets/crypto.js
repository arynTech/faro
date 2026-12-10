// Precios de criptomonedas (CoinGecko, sin clave)
(() => {
  const load = (cfg) => Data.get('crypto', 60e3, () => api.json(
    `https://api.coingecko.com/api/v3/coins/markets?vs_currency=${cfg.currency || 'eur'}&ids=${encodeURIComponent((cfg.cryptos || []).join(','))}&sparkline=true&price_change_percentage=24h`));

  const spark = (pts, up) => {
    if (!pts || pts.length < 2) return h('span');
    const lo = Math.min(...pts), hi = Math.max(...pts), n = pts.length;
    const d = pts.map((p, i) => `${(i / (n - 1)) * 100},${30 - ((p - lo) / (hi - lo || 1)) * 28}`).join(' ');
    const el = h('div', { class: 'spark' });
    el.innerHTML = `<svg viewBox="0 0 100 32" preserveAspectRatio="none" width="100%" height="34"><polyline points="${d}" fill="none" stroke="${up ? 'var(--green)' : 'var(--red)'}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
    return el;
  };

  defineWidget('crypto', {
    name: 'Cripto',
    width: 340,
    mount(tile, ctx) {
      tile.classList.add('clickable');
      const sym = h('div', { class: 'lbl' }), price = h('div', { style: { fontWeight: 700, fontSize: '13px' } }), ch = h('div', { class: 'lbl' });
      tile.append(h('div', { class: 'stack' }, sym, price), ch);
      let i = 0;
      ctx.every(8000, async () => {
        try {
          const list = await load(ctx.cfg);
          if (!list.length) { sym.textContent = 'CRIPTO'; price.textContent = '—'; return; }
          const c = list[i++ % list.length];
          const p = c.price_change_percentage_24h || 0;
          sym.textContent = c.symbol.toUpperCase();
          price.textContent = fmt.money(c.current_price, ctx.cfg.currency || 'eur');
          ch.textContent = fmt.pct(p); ch.className = 'lbl ' + (p >= 0 ? 'up' : 'down');
        } catch { sym.textContent = 'CRIPTO'; price.textContent = 'sin red'; }
      });
    },
    popover(body, ctx) {
      body.append(h('div', { class: 'pop-title' }, h('h3', {}, 'Cripto'), h('span', { class: 'lbl' }, 'Últimos 7 días')));
      const list = h('div', { class: 'list' });
      body.append(list, h('div', { class: 'lbl', style: { marginTop: '8px' } }, 'Datos de CoinGecko · cambia las monedas en Ajustes'));
      load(ctx.cfg).then((coins) => {
        for (const c of coins) {
          const p = c.price_change_percentage_24h || 0;
          list.append(h('div', { class: 'list-item', style: { display: 'grid', gridTemplateColumns: '1fr 90px auto', gap: '12px' } },
            h('div', { class: 'stack' }, h('b', {}, c.name), h('span', { class: 'lbl' }, c.symbol.toUpperCase())),
            spark(c.sparkline_in_7d && c.sparkline_in_7d.price, p >= 0),
            h('div', { class: 'stack', style: { alignItems: 'flex-end' } }, h('b', {}, fmt.money(c.current_price, ctx.cfg.currency || 'eur')), h('span', { class: 'lbl ' + (p >= 0 ? 'up' : 'down') }, fmt.pct(p)))));
        }
      }).catch((e) => list.append(h('div', { class: 'empty' }, 'Sin conexión: ' + e.message)));
    },
  });
})();
