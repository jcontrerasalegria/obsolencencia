'use strict';
/* Gráficos SVG ligeros */
const Charts = {
  // Rampa secuencial de un solo tono (azul marino del tema), claro -> oscuro
  RAMP: ['#eef2f8', '#d6e1ef', '#b5c9e2', '#8eabd0', '#6a8dbd', '#4a70a6', '#30568c', '#1e3a5f'],
  heat(v, max) {
    if (!v) return null;
    const t = Math.sqrt(v / Math.max(1, max)); // raíz para que los valores bajos sigan siendo visibles
    const i = Math.min(this.RAMP.length - 1, Math.max(0, Math.round(t * (this.RAMP.length - 1))));
    return { bg: this.RAMP[i], fg: i >= 4 ? '#fff' : '#1c1917' };
  },
  niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  },

  /* Gráfico de líneas con tooltip + cruceta.
     opts: { labels:[...], series:[{name,color,values:[]}], height } */
  line(el, opts) {
    const H = opts.height || 260, W = Math.max(320, el.clientWidth || 600);
    const m = { t: 12, r: 92, b: 28, l: 44 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const n = opts.labels.length;
    const all = opts.series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
    const max = this.niceMax(Math.max(1, ...all));
    // Escala temporal si se pasan fechas (opts.xs en ms), si no, equiespaciado
    const xs = opts.xs || opts.labels.map((_, i) => i);
    const x0 = xs[0], x1 = xs[n - 1];
    const x = (i) => m.l + (n <= 1 || x1 === x0 ? iw / 2 : ((xs[i] - x0) / (x1 - x0)) * iw);
    const y = (v) => m.t + ih - (v / max) * ih;
    const ticks = 4;
    let svg = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(opts.aria || 'Gráfico de evolución')}">`;
    for (let i = 0; i <= ticks; i++) {
      const v = (max / ticks) * i, yy = y(v);
      svg += `<line class="grid-l" x1="${m.l}" x2="${m.l + iw}" y1="${yy}" y2="${yy}"/>`;
      svg += `<text class="axis-t" x="${m.l - 8}" y="${yy + 4}" text-anchor="end">${fmtN(Math.round(v))}</text>`;
    }
    // Etiquetas del eje X sin solapes: siempre la última, y las demás si caben (>= 56px)
    const shown = [n - 1];
    for (let i = 0; i < n - 1; i++) {
      if (shown.every((j) => Math.abs(x(i) - x(j)) >= 56)) shown.push(i);
    }
    shown.forEach((i) => { svg += `<text class="axis-t" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(opts.labels[i])}</text>`; });
    // Etiquetas finales evitando solapes
    const ends = opts.series.map((s) => ({ s, y: y(s.values[n - 1] ?? 0) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    for (const s of opts.series) {
      const pts = s.values.map((v, i) => Number.isFinite(v) ? `${x(i)},${y(v)}` : null).filter(Boolean);
      svg += `<polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const lv = s.values[n - 1];
      if (Number.isFinite(lv)) svg += `<circle cx="${x(n - 1)}" cy="${y(lv)}" r="4" fill="${s.color}" stroke="#fffefc" stroke-width="2"/>`;
    }
    for (const e of ends) {
      svg += `<text class="lbl-t" x="${m.l + iw + 10}" y="${e.y + 4}">${esc(e.s.name)} <tspan class="axis-t" style="fill:#6b6357">${fmtN(e.s.values[n - 1])}</tspan></text>`;
    }
    svg += `<line id="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" stroke="#8f8578" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/>`;
    svg += `<g id="xh-dots"></g><rect x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent" id="hit"/></svg>`;
    el.classList.add('chart');
    el.innerHTML = svg + '<div class="tip hidden"></div>';
    const tip = el.querySelector('.tip'), xh = el.querySelector('#xh'), dots = el.querySelector('#xh-dots');
    const sv = el.querySelector('svg');
    el.querySelector('#hit').addEventListener('mousemove', (ev) => {
      const r = sv.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      let i = 0;
      for (let k = 1; k < n; k++) if (Math.abs(x(k) - px) < Math.abs(x(i) - px)) i = k;
      xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('visibility', 'visible');
      dots.innerHTML = opts.series.map((s) => Number.isFinite(s.values[i]) ? `<circle cx="${x(i)}" cy="${y(s.values[i])}" r="4.5" fill="${s.color}" stroke="#fffefc" stroke-width="2"/>` : '').join('');
      tip.innerHTML = `<div class="t">${esc(opts.tipLabels ? opts.tipLabels[i] : opts.labels[i])}</div>` +
        opts.series.map((s) => `<div class="r"><span><span class="sw" style="background:${s.color}"></span> ${esc(s.name)}</span><b>${fmtN(s.values[i])}</b></div>`).join('');
      tip.classList.remove('hidden');
      const minY = Math.min(...opts.series.map((s) => y(s.values[i] ?? 0)));
      tip.style.left = Math.min(Math.max((x(i) / W) * r.width, 90), r.width - 90) + 'px';
      tip.style.top = (minY / H) * r.height + 'px';
    });
    el.querySelector('#hit').addEventListener('mouseleave', () => { tip.classList.add('hidden'); xh.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; });
  },

  /* Barras horizontales de una sola serie (HTML). items: [{label, value, onClick}] */
  bars(el, items, { total } = {}) {
    const max = Math.max(1, ...items.map((i) => i.value));
    el.innerHTML = `<div class="bars">${items.map((it, k) => `
      <div class="bar-row" data-k="${k}" title="${esc(it.label)}: ${fmtN(it.value)}${total ? ' (' + fmtPct((it.value / total) * 100) + ')' : ''}">
        <span class="n">${esc(it.label)}</span>
        <span class="track"><i style="width:${(it.value / max) * 100}%"></i></span>
        <span class="v">${fmtN(it.value)}</span></div>`).join('')}</div>`;
    el.querySelectorAll('.bar-row').forEach((r) => r.addEventListener('click', () => items[+r.dataset.k].onClick?.()));
  },
};

/* Donut con leyenda. items: [{label, value, onClick}] — máx. 6 categorías + "Otros" (gris) */
Charts.CAT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2'];
Charts.donut = function (el, items) {
  const total = items.reduce((n, i) => n + i.value, 0);
  if (!total) { el.innerHTML = '<div class="empty" style="padding:24px">Sin datos</div>'; return; }
  const R = 70, r = 46, C = 90;
  let a0 = -Math.PI / 2;
  const arc = (a1, a2) => {
    const large = a2 - a1 > Math.PI ? 1 : 0;
    const p = (rad, a) => `${C + rad * Math.cos(a)},${C + rad * Math.sin(a)}`;
    return `M${p(R, a1)} A${R},${R} 0 ${large} 1 ${p(R, a2)} L${p(r, a2)} A${r},${r} 0 ${large} 0 ${p(r, a1)} Z`;
  };
  const segs = items.map((it, i) => {
    const frac = it.value / total;
    const a1 = a0, a2 = a0 + frac * Math.PI * 2; a0 = a2;
    const color = it.color || this.CAT[i % this.CAT.length];
    const d = frac >= 0.9999 ? `M${C},${C - R} A${R},${R} 0 1 1 ${C - 0.01},${C - R} L${C - 0.01},${C - r} A${r},${r} 0 1 0 ${C},${C - r} Z` : arc(a1, a2);
    return { ...it, color, d, frac };
  });
  el.innerHTML = `<div class="donut">
    <svg viewBox="0 0 180 180" width="170" height="170" role="img" aria-label="Gráfico de distribución">
      ${segs.map((s, i) => `<path d="${s.d}" fill="${s.color}" stroke="#fffefc" stroke-width="2" data-i="${i}" class="seg-p"><title>${esc(s.label)}: ${fmtN(s.value)} (${fmtPct(s.frac * 100)})</title></path>`).join('')}
      <text x="90" y="88" text-anchor="middle" class="d-tot">${fmtN(total)}</text><text x="90" y="106" text-anchor="middle" class="axis-t">total</text>
    </svg>
    <div class="d-leg">${segs.map((s, i) => `<div class="d-row" data-i="${i}"><i style="background:${s.color}"></i><span class="n">${esc(s.label)}</span><b>${fmtN(s.value)}</b><span class="p">${fmtPct(s.frac * 100)}</span></div>`).join('')}</div>
  </div>`;
  el.querySelectorAll('[data-i]').forEach((n) => n.addEventListener('click', () => segs[+n.dataset.i].onClick?.()));
};
