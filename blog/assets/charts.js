/* Engram blog charts: draws every ::: {.chart} block in a post.

   In Markdown:
     ::: {.chart type=line src="data.json"}     data from a file next to the post
     Caption, in Markdown.
     :::
   or put the data inline, as a ```json code block inside the block.

   Spec (JSON): {title, subtitle, ...fields for the type}
            or  {title, subtitle, views: [{label, ...fields}, ...]}   adds a toggle; each view overrides the top level
   Types: bars, line, scatter (field reference in blog/README.md). Add your own with
   EngramCharts.register(name, draw); draw(body, spec, ctx) runs again on resize and view change.
   Start from blog/chart-starter.js. */
(() => {
  // Colors come from blog.css (--series, --c-engram, --c-ablation, --c-baseline), so the palette lives in one place.
  // A series can set role: "engram" | "ablation" | "baseline" (the design brief's fixed mapping) or an explicit color.
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const PALETTE = () => (css('--series') || '#2c4bd6, #9aa0ab').split(',').map(c => c.trim());
  const roleColor = role => role && css('--c-' + role);
  const types = {};
  const register = (name, draw) => { types[name] = draw; };

  function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    e.append(...kids.flat().filter(k => k != null && k !== false));
    return e;
  }
  function s(tag, attrs = {}, parent) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    if (parent) parent.appendChild(e);
    return e;
  }
  function fmt(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '–';
    const a = Math.abs(v);
    if (a >= 1e4) return Math.round(v).toLocaleString('en-US');
    if (a >= 100) return String(Math.round(v));
    return String(+v.toPrecision(3));
  }

  // Axis scale. axis = {label, min, max, log}; returns {f: value -> px, inv: px -> value, ticks}
  function niceStep(span, count) {
    const raw = span / count, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }
  function scale(values, axis = {}, r0, r1, count) {
    let lo = axis.min ?? Math.min(...values), hi = axis.max ?? Math.max(...values);
    if (lo === hi) { lo -= 1; hi += 1; }
    if (axis.log) {
      const a = Math.log10(lo), b = Math.log10(hi), ticks = [];
      for (let e = Math.ceil(a - 1e-9); e <= Math.floor(b + 1e-9); e++) ticks.push(10 ** e);
      return {ticks, f: v => r0 + (Math.log10(v) - a) / (b - a) * (r1 - r0), inv: px => 10 ** (a + (px - r0) / (r1 - r0) * (b - a))};
    }
    const step = niceStep(hi - lo, count), ticks = [];
    if (axis.min == null) lo = Math.floor(lo / step) * step;
    if (axis.max == null) hi = Math.ceil(hi / step) * step;
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) ticks.push(+v.toPrecision(12));
    return {ticks, f: v => r0 + (v - lo) / (hi - lo) * (r1 - r0), inv: px => lo + (px - r0) / (r1 - r0) * (hi - lo)};
  }

  /* Line and scatter plots.
     spec: {x: axis, y: axis, series: [{label, points, role?, color?, dashed?}], refs?: [{x | y, label}], diagonal?, height?}
     points: [x, y], or [x, y, lo, hi] for a shaded band (lines), or [x, y, "name"] for a labelled point (scatter) */
  function plot(body, spec, ctx, mode = 'lines') {
    const pal = PALETTE();
    const series = (spec.series || []).map((sr, i) => ({...sr, color: sr.color || roleColor(sr.role) || pal[i % pal.length], key: sr.label ?? String(i)}));
    const hidden = ctx.state.hidden ||= new Set();
    const shown = series.filter(sr => !hidden.has(sr.key));
    const W = body.clientWidth || 600;
    const H = spec.height || Math.round(Math.max(220, Math.min(380, W * 0.56)));
    const M = {t: spec.y?.label ? 30 : 12, r: 16, b: spec.x?.label ? 46 : 28, l: 46};
    const pts = (shown.length ? shown : series).flatMap(sr => sr.points);
    const ys = pts.flatMap(p => typeof p[2] === 'number' ? [p[1], p[2], p[3]] : [p[1]]);
    const X = scale(pts.map(p => p[0]), spec.x, M.l, W - M.r, Math.max(3, Math.round(W / 110)));
    const Y = scale(ys, spec.y, H - M.b, M.t, 5);
    const svg = s('svg', {viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'plot', role: 'img', 'aria-label': spec.title || 'Chart'});

    for (const t of Y.ticks) {
      s('line', {x1: M.l, x2: W - M.r, y1: Y.f(t), y2: Y.f(t), class: 'grid'}, svg);
      s('text', {x: M.l - 8, y: Y.f(t) + 4, class: 'tick', 'text-anchor': 'end'}, svg).textContent = fmt(t);
    }
    for (const t of X.ticks) {
      s('line', {x1: X.f(t), x2: X.f(t), y1: H - M.b, y2: H - M.b + 5, class: 'axis'}, svg);
      s('text', {x: X.f(t), y: H - M.b + 19, class: 'tick', 'text-anchor': 'middle'}, svg).textContent = fmt(t);
    }
    s('line', {x1: M.l, x2: W - M.r, y1: H - M.b, y2: H - M.b, class: 'axis'}, svg);
    if (spec.x?.label) s('text', {x: (M.l + W - M.r) / 2, y: H - 6, class: 'axis-label', 'text-anchor': 'middle'}, svg).textContent = spec.x.label;
    if (spec.y?.label) s('text', {x: 0, y: 14, class: 'axis-label'}, svg).textContent = spec.y.label;

    const clip = ctx.id + '-clip';
    s('rect', {x: M.l, y: M.t - 4, width: W - M.l - M.r, height: H - M.t - M.b + 8}, s('clipPath', {id: clip}, s('defs', {}, svg)));
    const g = s('g', {'clip-path': `url(#${clip})`}, svg);
    if (spec.diagonal) s('line', {x1: X.f(X.inv(M.l)), y1: Y.f(X.inv(M.l)), x2: X.f(X.inv(W - M.r)), y2: Y.f(X.inv(W - M.r)), class: 'ref'}, g);
    for (const r of spec.refs || []) {
      const ln = r.x != null ? {x1: X.f(r.x), x2: X.f(r.x), y1: M.t, y2: H - M.b} : {x1: M.l, x2: W - M.r, y1: Y.f(r.y), y2: Y.f(r.y)};
      s('line', {...ln, class: 'ref'}, g);
      if (r.label) s('text', {x: (r.x != null ? ln.x1 + 6 : W - M.r - 4), y: (r.x != null ? M.t + 12 : ln.y1 - 6), class: 'ref-label', 'text-anchor': r.x != null ? 'start' : 'end'}, svg).textContent = r.label;
    }
    const line = P => P.map((p, i) => `${i ? 'L' : 'M'}${X.f(p[0]).toFixed(1)},${Y.f(p[1]).toFixed(1)}`).join('');
    for (const sr of shown) {
      if (mode === 'lines') {
        if (typeof sr.points[0]?.[2] === 'number') {
          const band = sr.points.map(p => [p[0], p[3]]), back = sr.points.map(p => [p[0], p[2]]).reverse();
          s('path', {d: line(band) + line(back).replace('M', 'L') + 'Z', fill: sr.color, 'fill-opacity': 0.12}, g);
        }
        s('path', {d: line(sr.points), fill: 'none', stroke: sr.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-dasharray': sr.dashed ? '5 4' : null}, g);
      } else {
        for (const p of sr.points) s('circle', {cx: X.f(p[0]), cy: Y.f(p[1]), r: 3.5, fill: sr.color, 'fill-opacity': 0.75}, g);
      }
    }

    // Hover: nearest x on each line, or the nearest point on a scatter
    const hover = s('g', {visibility: 'hidden'}, svg);
    const cross = s('line', {y1: M.t, y2: H - M.b, class: 'crosshair'}, hover);
    const tip = h('div', {class: 'tip', hidden: ''});
    const overlay = s('rect', {x: M.l, y: M.t, width: W - M.l - M.r, height: H - M.t - M.b, class: 'overlay'}, svg);
    const dot = (p, color) => s('circle', {cx: X.f(p[0]), cy: Y.f(p[1]), r: 4.5, fill: '#fff', stroke: color, 'stroke-width': 2}, hover);
    const val = p => fmt(p[1]) + (typeof p[2] === 'number' ? ` <span class="tip-range">(${fmt(p[2])}–${fmt(p[3])})</span>` : '');
    overlay.addEventListener('pointermove', e => {
      const b = svg.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
      hover.querySelectorAll('circle').forEach(c => c.remove());
      let html = '', ax = null;
      if (mode === 'lines') {
        for (const sr of shown) {
          let best = null, bd = Infinity;
          for (const p of sr.points) { const d = Math.abs(X.f(p[0]) - px); if (d < bd) { bd = d; best = p; } }
          if (!best) continue;
          ax ??= best;
          dot(best, sr.color);
          html += `<div><span class="swatch" style="background:${sr.color}"></span>${sr.label ?? ''} <b>${val(best)}</b></div>`;
        }
        if (!ax) return;
        html = `<div class="tip-head">${spec.x?.label || 'x'}: ${fmt(ax[0])}</div>` + html;
        cross.setAttribute('x1', X.f(ax[0])); cross.setAttribute('x2', X.f(ax[0])); cross.removeAttribute('visibility');
      } else {
        let best = null, bd = 30, bs = null;
        for (const sr of shown) for (const p of sr.points) { const d = Math.hypot(X.f(p[0]) - px, Y.f(p[1]) - py); if (d < bd) { bd = d; best = p; bs = sr; } }
        cross.setAttribute('visibility', 'hidden');
        if (!best) { hover.setAttribute('visibility', 'hidden'); tip.hidden = true; return; }
        ax = best;
        dot(best, bs.color);
        html = `<div class="tip-head">${typeof best[2] === 'string' ? best[2] : bs.label ?? ''}</div>${spec.x?.label || 'x'} <b>${fmt(best[0])}</b><br>${spec.y?.label || 'y'} <b>${fmt(best[1])}</b>`;
      }
      hover.setAttribute('visibility', 'visible');
      tip.innerHTML = html; tip.hidden = false;
      const tx = X.f(ax[0]), left = tx + 14 + tip.offsetWidth > W ? tx - 14 - tip.offsetWidth : tx + 14;
      tip.style.left = left + 'px'; tip.style.top = Math.max(0, Math.min(H - tip.offsetHeight, py - tip.offsetHeight / 2)) + 'px';
    });
    overlay.addEventListener('pointerleave', () => { hover.setAttribute('visibility', 'hidden'); tip.hidden = true; });

    body.append(h('div', {class: 'plot-wrap'}, svg, tip));
    if (series.length > 1) {
      const legend = h('div', {class: 'legend'});
      for (const sr of series) {
        const on = !hidden.has(sr.key);
        const b = h('button', {type: 'button', class: 'legend-item' + (on ? '' : ' off'), 'aria-pressed': String(on)}, h('span', {class: 'swatch', style: `background:${sr.color}`}), sr.label ?? '');
        b.addEventListener('click', () => {
          if (on) hidden.add(sr.key); else hidden.delete(sr.key);
          if (hidden.size === series.length) hidden.delete(sr.key);  // never hide every series
          ctx.rerender();
        });
        legend.append(b);
      }
      body.append(legend);
    }
  }

  /* Bar comparison. spec: {groups: [{label, unit, suffix, bars: [{label, value, highlight}]}], scale: "group" | "shared"}
     Each group is scaled on its own unless scale is "shared". */
  register('bars', (body, spec, ctx) => {
    const groups = spec.groups || [{bars: spec.bars || []}];
    const shared = spec.scale === 'shared' ? Math.max(...groups.flatMap(g => g.bars.map(b => b.value))) : 0;
    for (const g of groups) {
      const max = shared || Math.max(...g.bars.map(b => b.value));
      const group = h('div', {class: 'bars'}, g.label ? h('div', {class: 'bars-label'}, g.label) : null, g.unit ? h('div', {class: 'bars-unit'}, g.unit) : null);
      for (const b of g.bars) {
        const fill = h('div', {class: 'bar-fill' + (b.highlight ? ' hi' : '')});
        fill.style.width = `${Math.max(0, b.value) / max * 100}%`;
        group.append(h('div', {class: 'bar-row'}, h('span', {class: 'bar-name'}, b.label), h('div', {class: 'bar-track'}, fill),
          h('span', {class: 'bar-val'}, fmt(b.value) + (g.suffix ?? spec.suffix ?? ''))));
      }
      body.append(group);
    }
  });
  register('line', (body, spec, ctx) => plot(body, spec, ctx, 'lines'));
  register('scatter', (body, spec, ctx) => plot(body, spec, ctx, 'points'));

  let uid = 0;
  async function mount(el) {
    const type = el.getAttribute('type') || el.dataset.type || 'line';
    const src = el.getAttribute('src') || el.dataset.src;
    const pre = el.querySelector('pre');
    const inline = pre ? pre.textContent : null;
    if (pre) (pre.closest('div.sourceCode') || pre).remove();
    const caption = h('div', {class: 'chart-caption'}, ...el.childNodes);
    const title = h('div', {class: 'chart-title'}), sub = h('div', {class: 'chart-sub'});
    const views = h('div', {class: 'views', role: 'tablist'}), controls = h('div', {class: 'chart-controls'}), body = h('div', {class: 'chart-body'});
    el.replaceChildren(h('div', {class: 'chart-head'}, h('div', {}, title, sub), views), controls, body, caption.childNodes.length ? caption : null);
    el.setAttribute('role', 'figure');
    const ctx = {id: 'chart' + ++uid, state: {}, controls};
    let spec;
    try {
      spec = src ? await (await fetch(src)).json() : JSON.parse(inline);
    } catch (err) {
      el.classList.add('chart-error'); body.textContent = `Chart error: could not read the data (${err.message}).`; return;
    }
    let view = 0, lastW = 0;
    function render() {
      const sp = spec.views?.[view] ? {...spec, ...spec.views[view]} : spec;
      title.textContent = sp.title || ''; sub.textContent = sp.subtitle || '';
      if (sp.title) el.setAttribute('aria-label', sp.title);
      const draw = types[sp.type || type];
      body.replaceChildren();
      if (!draw) { el.classList.add('chart-error'); body.textContent = `Chart error: unknown chart type "${sp.type || type}".`; return; }
      try { draw(body, sp, ctx); } catch (err) { el.classList.add('chart-error'); body.textContent = `Chart error: ${err.message}`; console.error(err); }
      lastW = body.clientWidth;
    }
    ctx.rerender = render;
    (spec.views || []).forEach((v, i) => {
      const b = h('button', {type: 'button', role: 'tab', 'aria-selected': String(i === view)}, v.label);
      b.addEventListener('click', () => {
        view = i;
        views.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-selected', String(j === i)));
        render();
      });
      views.append(b);
    });
    render();
    new ResizeObserver(() => { if (Math.abs(body.clientWidth - lastW) > 1) render(); }).observe(body);
  }

  window.EngramCharts = {register, plot, scale, fmt, h, s, PALETTE};
  // Wait for DOMContentLoaded so a post's own chart scripts (loaded after this file) can register their types first
  document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('.chart').forEach(mount));
})();
