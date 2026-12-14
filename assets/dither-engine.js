/* Engram-exact Dither Engine for Avaia Microvascular Tissue Scan
   Faithful reproduction of engram.co stippled dither engine:
   - Stipple dot dither grid using interleaved gradient noise
   - Lens effect: dots under cursor swell and darken
   - Spread effect: color wave radiates through hovered cellular region
   - Hover focus: hovered section intensifies (1.35x), non-hovered sections dim (0.65x)
   - Zero name tags / zero text tooltips
   - Supports prefers-reduced-motion and high-DPI retina rendering */
(function() {
  'use strict';

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const ign = (i, j) => (52.9829189 * ((.06711056 * i + .00583715 * j) % 1)) % 1;

  function h3(a, b, t) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(t | 0, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }

  function mount(canvas, map, opts = {}) {
    if (!map) return;
    if (!map._l) {
      map._l = bytes(map.lum);
      map._c = bytes(map.col);
      map._s = bytes(map.sec);
    }

    const fx = new Set(opts.fx || ['lens', 'spread']);
    const P = map.palette;
    const spread = {}; // sec -> {x, y, r}

    const d = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.round(r.width * d);
    canvas.height = Math.round(H_dpr(r.height * d));

    function H_dpr(v) { return v; }

    const x = canvas.getContext('2d');
    x.setTransform(d, 0, 0, d, 0, 0);

    const W = r.width;
    const H = r.height;
    const cell = opts.cell || 2.8;
    const jit = cell * 0.22;
    const R = Math.min(W, H) * 0.16; // lens radius

    // Fit map keeping aspect ratio centered
    const sc = Math.min(W / map.w, H / map.h) * 0.98;
    const ox = (W - map.w * sc) / 2;
    const oy = (H - map.h * sc) / 2;

    const cols = Math.ceil(W / cell);
    const rows = Math.ceil(H / cell);
    const at = (mx, my) => {
      mx |= 0; my |= 0;
      return (mx < 0 || my < 0 || mx >= map.w || my >= map.h) ? -1 : (my * map.w + mx);
    };

    // Pointer state
    const ptr = { x: -1e4, y: -1e4, in: false };

    const move = e => {
      const b = canvas.getBoundingClientRect();
      ptr.x = e.clientX - b.left;
      ptr.y = e.clientY - b.top;
      ptr.in = true;
      if (reduce) draw(0);
    };
    const leave = () => {
      ptr.in = false;
      ptr.x = ptr.y = -1e4;
      if (reduce) draw(0);
    };

    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);

    function regionAt(u, v) {
      const mx = (u - ox) / sc;
      const my = (v - oy) / sc;
      const rad = 8 / sc;
      for (let da = 0; da <= rad; da += rad / 2) {
        for (let db = 0; db <= rad; db += rad / 2) {
          for (const sgnX of [1, -1]) {
            for (const sgnY of [1, -1]) {
              const k = at(mx + da * sgnX, my + db * sgnY);
              if (k >= 0 && map._s[k] > 0) return map._s[k];
            }
          }
        }
      }
      return 0;
    }

    function draw(t) {
      const hov = ptr.in ? regionAt(ptr.x, ptr.y) : 0;

      // Color spread wave through hovered cellular region
      if (fx.has('spread')) {
        if (hov > 0) {
          if (!spread[hov]) spread[hov] = { x: ptr.x, y: ptr.y, r: 0 };
          spread[hov].r = Math.min(W * 1.5, spread[hov].r + R * (reduce ? 3 : 0.06));
        }
        for (const k in spread) {
          if (+k !== hov) {
            spread[k].r -= R * (reduce ? 99 : 0.08);
            if (spread[k].r <= 0) delete spread[k];
          }
        }
      }

      x.clearRect(0, 0, W, H);
      const paths = P.map(() => new Path2D());

      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const u = i * cell + cell / 2;
          const v = j * cell + cell / 2;

          let mx = (u - ox) / sc;
          let my = (v - oy) / sc;

          const k = at(mx, my);
          if (k < 0 || map._s[k] === 0) continue;

          let l = map._l[k] / 255;
          let c = map._c[k];
          const s = map._s[k];

          // Hover focus: hovered section intensifies, non-hovered sections dim to 65%
          if (hov > 0) {
            l *= (s === hov) ? 1.35 : 0.65;
          }

          // Spread wave: color front per cellular region
          const sp = spread[s];
          if (sp && Math.hypot(u - sp.x, v - sp.y) < sp.r - h3(i, j, 9) * cell * 5) {
            c = (s === 1) ? (h3(i, j, 11) < 0.7 ? 0 : 4) :
                (s === 2) ? (h3(i, j, 11) < 0.7 ? 2 : 5) : 6;
            l = Math.max(l, 0.45) * 1.05;
          }

          // Interleaved jitter
          const cx = u + (h3(i, j, 3) - 0.5) * 2 * jit;
          const cy = v + (h3(i, j, 5) - 0.5) * 2 * jit;
          let rs = 1;

          // Lens magnification: dots under cursor swell and darken
          if (ptr.in && fx.has('lens')) {
            const dd = Math.hypot(u - ptr.x, v - ptr.y);
            if (dd < R) {
              const f = Math.pow(1 - dd / R, 2);
              l *= 1 + 0.8 * f;
              rs = 1 + 0.6 * f;
            }
          }

          // Dither threshold test
          if (l <= ign(i, j)) continue;

          const rr = cell * (0.2 + 0.3 * Math.min(1, l)) * rs;
          paths[c].moveTo(cx + rr, cy);
          paths[c].arc(cx, cy, rr, 0, 6.2831853);
        }
      }

      for (let b = 0; b < P.length; b++) {
        x.fillStyle = P[b];
        x.fill(paths[b]);
      }
    }

    let raf = 0, last = -1e9, visible = true, stopped = false;
    const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; });
    io.observe(canvas);

    function frame(now) {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden || now - last < 33) return; // ~30fps
      last = now;
      draw(now / 1000);
    }

    draw(0);
    if (!reduce) raf = requestAnimationFrame(frame);

    return {
      stop() {
        stopped = true;
        cancelAnimationFrame(raf);
        io.disconnect();
        canvas.removeEventListener('pointermove', move);
        canvas.removeEventListener('pointerleave', leave);
      }
    };
  }

  window.AvaiaDither = { mount };
})();
