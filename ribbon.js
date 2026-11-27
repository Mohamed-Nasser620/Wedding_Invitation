/*
 * Fiocchetto — a realistic satin bow rendered on canvas.
 *
 * Every ribbon piece (loops, knot, tails, the band) is modelled as a 3D strip:
 * a centreline with a width direction, puffed and pleated across its width.
 * Each facet is lit with a soft fabric model plus an anisotropic satin sheen
 * that runs along the threads, then drawn back-to-front with a cast shadow.
 * The opening animation is a real "pull": the right tail is yanked from
 * off-screen, its loop slides through the knot, then the other loop follows
 * and the knot lets go.
 */
(() => {
  'use strict';

  /* ---------------------------------------------------------------- */
  /* Math helpers                                                       */
  /* ---------------------------------------------------------------- */
  const PI = Math.PI;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const noise = (x) => {
    const i = Math.floor(x);
    return lerp(hash(i), hash(i + 1), smooth(x - i)) * 2 - 1;
  };

  const V = (x, y, z) => ({ x, y, z });
  const add = (a, b) => V(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => V(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, s) => V(a.x * s, a.y * s, a.z * s);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const norm = (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return V(a.x / l, a.y / l, a.z / l);
  };
  const Z = V(0, 0, 1);

  /* ---------------------------------------------------------------- */
  /* Material + lighting                                                */
  /* ---------------------------------------------------------------- */
  const LIGHT = norm(V(-0.42, -0.6, 0.68));
  const HALF = norm(add(LIGHT, Z));
  const FRONT = [243, 239, 237];
  const BACK = [228, 222, 220];
  // Detail is chosen per device (see pickQuality) and can step down mid-animation.
  const TIERS = [
    { lanes: 14, detail: 1, dpr: 2 },
    { lanes: 10, detail: 0.75, dpr: 2 },
    { lanes: 8, detail: 0.55, dpr: 1.5 },
    { lanes: 6, detail: 0.42, dpr: 1.25 },
  ];
  let tier = 0;
  let LANES = TIERS[0].lanes;
  let DETAIL = TIERS[0].detail;
  const steps = (n, min) => Math.max(min, Math.round(n * DETAIL));

  function setTier(i) {
    tier = Math.max(0, Math.min(TIERS.length - 1, i));
    LANES = TIERS[tier].lanes;
    DETAIL = TIERS[tier].detail;
  }

  function shade(nv, tangent, outer, g, ao, weave) {
    const ndl = dot(nv, LIGHT);
    const diff = clamp01((ndl + 0.32) / 1.32);
    // Kajiya-Kay style sheen: satin threads catch light across their length
    const th = dot(tangent, HALF);
    const sinTH = Math.sqrt(Math.max(0, 1 - th * th));
    const sheen = Math.pow(sinTH, outer ? 24 : 12) * (outer ? 0.1 : 0.04) * clamp01(dot(nv, HALF) * 1.6);
    const grazing = 0.94 + 0.06 * clamp01(nv.z);
    const lum = (0.79 + 0.25 * diff) * ao * (1 - 0.06 * g) * grazing * weave;
    const base = outer ? FRONT : BACK;
    const s = sheen * 255;
    const r = Math.min(255, base[0] * lum + s) | 0;
    const gg = Math.min(255, base[1] * lum + s) | 0;
    const b = Math.min(255, base[2] * lum + s * 0.98) | 0;
    return 'rgb(' + r + ',' + gg + ',' + b + ')';
  }

  /* ---------------------------------------------------------------- */
  /* Strip → lit, projected quads                                       */
  /* ---------------------------------------------------------------- */
  // sample: { p, b (width dir), up (outward ref), hw, g (gather 0..1), ao, rv (rounding vector) }
  // strip:  { samples, m0 | mEnd, bias, alpha, cup, pleat, phase, cut }
  function buildStrip(st, view, out, shOut) {
    const S = st.samples;
    const n = S.length;
    if (n < 2 || st.alpha <= 0.01) return;

    const arc = [0];
    for (let i = 1; i < n; i++) {
      const d = sub(S[i].p, S[i - 1].p);
      arc[i] = arc[i - 1] + Math.hypot(d.x, d.y, d.z);
    }
    const total = arc[n - 1];
    const m0 = st.mEnd != null ? st.mEnd - total : st.m0;
    const mSign = st.mSign || 1;

    const proj = (P) => {
      const k = view.f / (view.f - P.z);
      return [view.cx + P.x * k, view.cy + P.y * k];
    };
    const projShadow = (P) => [view.cx + P.x + P.z * view.sx, view.cy + P.y + P.z * view.sy];

    const rows = new Array(n);
    for (let i = 0; i < n; i++) {
      const s = S[i];
      const T = norm(sub(S[Math.min(i + 1, n - 1)].p, S[Math.max(i - 1, 0)].p));
      let N = norm(cross(T, s.b));
      if (dot(N, s.up) < 0) N = mul(N, -1);
      let B = norm(cross(N, T));
      if (dot(B, s.b) < 0) B = mul(B, -1);
      const m = m0 + mSign * arc[i];
      const pts = new Array(LANES + 1);
      for (let k = 0; k <= LANES; k++) {
        const v = -1 + (2 * k) / LANES;
        let hw = s.hw;
        if (k === 0 || k === LANES) hw *= 1 + 0.03 * noise(m * 0.42 + k * 11.3);
        const disp = s.hw * (
          st.cup * (1 - v * v) +
          s.g * st.pleat * Math.sin(v * PI * 2.6 + m * 0.004 + st.phase) +
          0.03 * noise(m * 0.018 + st.phase)
        );
        let P = add(add(s.p, mul(B, v * hw)), mul(N, disp));
        if (s.rv) P = add(P, mul(s.rv, v * v));
        if (st.cut) {
          // Dovetail: the centre of the free end is cut back further than its edges
          const over = arc[i] - (total - st.cut * (1 - Math.abs(v)));
          if (over > 0) P = sub(P, mul(T, over));
        }
        pts[k] = P;
      }
      rows[i] = { pts, N, m, g: s.g, ao: s.ao == null ? 1 : s.ao };
    }

    // One record per row segment: its outline (all lanes) filled with a gradient across the
    // width, so the satin shading is smooth instead of showing individual facets.
    for (let i = 0; i < n - 1; i++) {
      const r0 = rows[i];
      const r1 = rows[i + 1];
      const colors = [];
      let zSum = 0, outerAny = false;
      for (let k = 0; k < LANES; k++) {
        const a = r0.pts[k], b = r0.pts[k + 1], c = r1.pts[k + 1], d = r1.pts[k];
        zSum += a.z + d.z;
        let nrm = cross(sub(c, a), sub(b, d));
        if (Math.hypot(nrm.x, nrm.y, nrm.z) < 1e-9) nrm = r0.N;
        nrm = norm(nrm);
        if (dot(nrm, r0.N) < 0) nrm = mul(nrm, -1);
        const outer = nrm.z >= 0;
        outerAny = outerAny || outer;
        const nv = outer ? nrm : mul(nrm, -1);
        const tq = norm(sub(add(c, d), add(a, b)));
        const vMid = -1 + (2 * k + 1) / LANES;
        const weave = 1 + 0.008 * noise(vMid * 5.3 + st.phase * 3);
        colors.push(shade(nv, tq, outer, (r0.g + r1.g) / 2, (r0.ao + r1.ao) / 2, weave));
      }
      const top = r0.pts.map(proj);
      const bot = r1.pts.map(proj).map((q, k) => {
        const dx = q[0] - top[k][0], dy = q[1] - top[k][1];
        const l = Math.hypot(dx, dy);
        return l < 1e-3 ? q : [q[0] + (dx / l) * 0.7, q[1] + (dy / l) * 0.7];
      });
      const outline = top.concat(bot.reverse());
      const edgeL = [(top[0][0] + bot[LANES][0]) / 2, (top[0][1] + bot[LANES][1]) / 2];
      const edgeR = [(top[LANES][0] + bot[0][0]) / 2, (top[LANES][1] + bot[0][1]) / 2];
      out.push({
        key: st.bias + zSum / (2 * LANES),
        outline,
        g0: edgeL,
        g1: edgeR,
        colors,
        alpha: st.alpha,
        fibs: [
          { e: [top[0], bot[LANES]], m0: r0.m, m1: r1.m, side: 1, light: outerAny },
          { e: [top[LANES], bot[0]], m0: r0.m, m1: r1.m, side: 2, light: outerAny },
        ],
      });
      if (shOut && st.alpha > 0.35) {
        shOut.push([
          projShadow(r0.pts[0]), projShadow(r0.pts[LANES]),
          projShadow(r1.pts[LANES]), projShadow(r1.pts[0]),
        ]);
      }
    }
  }

  function polyPath(ctx, pts, grow) {
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; }
    cx /= pts.length;
    cy /= pts.length;
    for (let j = 0; j < pts.length; j++) {
      let x = pts[j][0], y = pts[j][1];
      const dx = x - cx, dy = y - cy;
      const l = Math.hypot(dx, dy) || 1;
      x += (dx / l) * grow;
      y += (dy / l) * grow;
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawFibers(ctx, f, cx, cy) {
    const [e0, e1] = f.e;
    const dx = e1[0] - e0[0], dy = e1[1] - e0[1];
    const L = Math.hypot(dx, dy);
    if (L < 0.2) return;
    let ox = -dy / L, oy = dx / L;
    if (ox * (cx - e0[0]) + oy * (cy - e0[1]) > 0) { ox = -ox; oy = -oy; }

    // Fibres are anchored to the material so they travel with it when pulled
    const SP = 2.6;
    const lo = Math.min(f.m0, f.m1), hi = Math.max(f.m0, f.m1);
    if (hi - lo < 1e-3) return;
    ctx.beginPath();
    for (let mt = Math.ceil(lo / SP) * SP; mt < hi; mt += SP) {
      const t = (mt - f.m0) / (f.m1 - f.m0);
      const id = Math.round(mt / SP) * 7.13 + f.side * 91.7;
      const h = hash(id);
      const len = 0.2 + 1.5 * h * h * h;
      const ang = (hash(id + 3.1) - 0.5) * 1.1;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const fx = ox * ca - oy * sa, fy = ox * sa + oy * ca;
      const x = e0[0] + dx * t, y = e0[1] + dy * t;
      ctx.moveTo(x - ox * 0.5, y - oy * 0.5);
      ctx.lineTo(x + fx * len, y + fy * len);
    }
    ctx.strokeStyle = f.light ? 'rgba(248,246,245,.5)' : 'rgba(225,219,217,.45)';
    ctx.lineWidth = 0.45;
    ctx.stroke();
  }

  function drawQuads(ctx, quads, fibers) {
    let alpha = -1;
    for (const q of quads) {
      if (q.alpha !== alpha) { alpha = q.alpha; ctx.globalAlpha = alpha; }
      const dx = q.g1[0] - q.g0[0], dy = q.g1[1] - q.g0[1];
      let fill;
      if (dx * dx + dy * dy < 0.01) {
        fill = q.colors[q.colors.length >> 1];
      } else {
        fill = ctx.createLinearGradient(q.g0[0], q.g0[1], q.g1[0], q.g1[1]);
        const nC = q.colors.length;
        fill.addColorStop(0, q.colors[0]);
        for (let k = 0; k < nC; k++) fill.addColorStop((k + 0.5) / nC, q.colors[k]);
        fill.addColorStop(1, q.colors[nC - 1]);
      }
      ctx.beginPath();
      polyPath(ctx, q.outline, 0.55);
      ctx.fillStyle = fill;
      ctx.fill();
      if (fibers) {
        const cx = (q.g0[0] + q.g1[0]) / 2, cy = (q.g0[1] + q.g1[1]) / 2;
        drawFibers(ctx, q.fibs[0], cx, cy);
        drawFibers(ctx, q.fibs[1], cx, cy);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Draws only the blurred shadow of the polygons: the shapes are filled far off-canvas and
  // their shadow is offset back into view. shadowBlur is fast and supported everywhere.
  function castShadow(ctx, polys, color, blurDevPx, scale, dyDevPx) {
    const OFF = 100000;
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blurDevPx;
    ctx.shadowOffsetX = OFF * scale;
    ctx.shadowOffsetY = dyDevPx || 0;
    ctx.translate(-OFF, 0);
    ctx.beginPath();
    for (const p of polys) {
      // Keep every sub-path wound the same way so overlaps union instead of cancelling
      const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
      polyPath(ctx, area >= 0 ? p : [p[3], p[2], p[1], p[0]], 0.6);
    }
    ctx.fillStyle = '#000';
    ctx.fill();
    ctx.restore();
  }

  /* ---------------------------------------------------------------- */
  /* Bow model                                                          */
  /* ---------------------------------------------------------------- */
  const RIBBON_W = 0.115;         // bow ribbon width, fraction of stage width
  const LOOP_L_ANG = PI + 0.16;   // up-left
  const LOOP_R_ANG = -0.2;        // up-right
  const TAIL_L_ANG = PI / 2 + 0.44;
  const TAIL_R_ANG = PI / 2 - 0.5;
  const PULL_ANG = PI / 2 - 0.66; // the hand pulls the right tail down and out
  const BOW_MS = 1100;
  // The bow's shadow is soft, so a tiny canvas (upscaled smoothly by the browser) is enough
  const SHADOW_RES = 0.25;

  function makeXform(rot, sx, sy, lift) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return {
      p: (P, lw) => V(P.x * c - P.y * s + sx, P.x * s + P.y * c + sy, P.z + lift * lw),
      v: (D) => V(D.x * c - D.y * s, D.x * s + D.y * c, D.z),
    };
  }

  function loopStrip(o, X, W) {
    if (o.k <= 0.02) return null;
    const d = V(Math.cos(o.ang), Math.sin(o.ang), 0);
    const bb = V(-Math.sin(o.ang), Math.cos(o.ang), 0);
    const cr = Math.cos(o.roll), sr = Math.sin(o.roll);
    // local (along, across, height) → world, rolling the loop about its own axis
    const toW = (ld, lb, lz) => add(add(mul(d, ld), mul(bb, lb * cr - lz * sr)), mul(Z, lb * sr + lz * cr));

    const k = o.k;
    const r0 = W * 0.1;
    const reach = r0 + (o.L - r0) * k;
    const Rc = W * (0.045 + 0.075 * k);
    const puff = W * 0.13 * k;
    const zb = W * 0.03, zk = W * 0.13;
    const wS = 0.5 + 0.5 * k;
    const xEnd = Math.max(r0 + 0.5, reach - Rc);
    const round = W * 0.12 * k;
    const samples = [];
    const push = (ld, lb, lz, up, g, hwq, rq) => samples.push({
      p: X.p(toW(ld, lb, lz), 1),
      b: X.v(toW(0, 1, 0)),
      up: X.v(toW(up[0], 0, up[2])),
      hw: W * 0.5 * wS * (1 - 0.66 * g) * hwq,
      g,
      ao: 1 - 0.1 * g,
      rv: rq > 0 ? X.v(mul(d, -round * rq)) : null,
    });

    const nTop = steps(36, 14), nCurl = steps(14, 7), nBot = steps(12, 6);
    for (let i = 0; i <= nTop; i++) {
      const q = i / nTop;
      const g = 1 - smooth(clamp01(q / 0.62));
      push(lerp(r0, xEnd, q), o.bend * W * Math.sin(PI * q) * k,
        lerp(zk, zb + 2 * Rc, smooth(q)) + puff * Math.sin(PI * q),
        [0, 0, 1], g, 1 + 0.12 * q, smooth(clamp01((q - 0.55) / 0.45)));
    }
    for (let i = 1; i < nCurl; i++) {
      const psi = PI / 2 - (PI * i) / nCurl;
      push(xEnd + Rc * Math.cos(psi), 0, zb + Rc + Rc * Math.sin(psi),
        [Math.cos(psi), 0, Math.sin(psi)], 0, 1.12, 1);
    }
    for (let i = 0; i <= nBot; i++) {
      const q = 1 - i / nBot;
      const g = 1 - smooth(clamp01(q / 0.62));
      push(lerp(r0, xEnd, q), o.bend * W * Math.sin(PI * q) * k * 0.7,
        lerp(zk * 0.35, zb, smooth(q)), [0, 0, -1], g, 0.88 + 0.1 * q, smooth(clamp01((q - 0.55) / 0.45)));
    }
    return { samples, m0: o.m0, mSign: o.mSign, bias: 1000, alpha: o.alpha, cup: 0.07, pleat: 0.08, phase: o.phase, cut: 0 };
  }

  function tailStrip(o, X, W) {
    if (o.len < W * 0.05 || o.alpha <= 0.01) return null;
    const restD = V(Math.cos(o.ang), Math.sin(o.ang), 0);
    const restP = V(-restD.y, restD.x, 0);
    const pullD = V(Math.cos(o.pullAng), Math.sin(o.pullAng), 0);
    const D = norm(add(mul(restD, 1 - o.tension), mul(pullD, o.tension)));
    const perp = V(-D.y, D.x, 0);
    const r0 = W * 0.06, zb = W * 0.03, zk = W * 0.1;
    const n = steps(Math.max(18, Math.min(70, Math.round(o.len / (W * 0.08)))), 10);
    const samples = [];
    for (let i = 0; i <= n; i++) {
      const q = i / n;
      const along = r0 + o.len * q;
      const rest = add(mul(restD, along), mul(restP, o.sCurve * W * Math.sin(1.7 * PI * q) * Math.min(1, q * 2)));
      const taut = mul(pullD, along);
      const P = add(add(mul(rest, 1 - o.tension), mul(taut, o.tension)), mul(pullD, o.slide));
      const zRest = lerp(zk * 0.55, zb + W * 0.04, smooth(clamp01(q * 1.4))) + W * 0.05 * Math.sin(PI * q);
      const zTaut = lerp(zk * 0.55, o.liftEnd, Math.pow(q, 1.3));
      P.z = lerp(zRest, zTaut, o.tension);
      const phi = o.twist * smooth(q) * (1 - 0.85 * o.tension);
      const b = add(mul(perp, Math.cos(phi)), mul(Z, Math.sin(phi)));
      const up = add(mul(Z, Math.cos(phi)), mul(perp, -Math.sin(phi)));
      const g = (1 - smooth(clamp01((q * o.len) / (W * 0.9)))) * (1 - (o.relax || 0));
      samples.push({ p: X.p(P, 1 - q * (1 - o.tension)), b: X.v(b), up: X.v(up), hw: W * 0.5 * (1 - 0.62 * g), g, ao: 1 - 0.08 * g });
    }
    return { samples, mEnd: o.mEnd, bias: 0, alpha: o.alpha, cup: 0.04, pleat: 0.07, phase: o.phase, cut: W * 0.34 };
  }

  function knotStrip(o, X, W) {
    if (o.k <= 0.03 || o.alpha <= 0.01) return null;
    const k = o.k;
    const Ry = W * 0.2 * (0.6 + 0.4 * k);
    const Rz = W * 0.1 * k;
    const zk = W * 0.1;
    const hw = W * 0.14 * (0.5 + 0.5 * k);
    const pullD = V(Math.cos(PULL_ANG), Math.sin(PULL_ANG), 0);
    const samples = [];
    const n = steps(22, 10);
    for (let i = 0; i <= n; i++) {
      const th = lerp(-1.95, 1.95, i / n);
      const P = add(V(0, Ry * Math.sin(th), zk + Rz * Math.cos(th)), mul(pullD, o.slide));
      const up = norm(V(0, Math.sin(th) * Math.max(Rz, 1e-3), Math.cos(th) * Ry));
      samples.push({ p: X.p(P, 1), b: X.v(V(1, 0, 0)), up: X.v(up), hw, g: 0.35, ao: 1 });
    }
    return { samples, m0: o.m0, mSign: 1, bias: 2000, alpha: o.alpha, cup: 0.12, pleat: 0.05, phase: 2.1, cut: 0 };
  }

  // Pose of the bow at time t (ms) of the pull. Lengths are fractions of the stage width.
  function bowState(t) {
    const ph = (a, b) => clamp01((t - a) / (b - a));
    const eIO = (p) => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));
    const eIn = (p) => p * p * p;
    const eOut = (p) => 1 - (1 - p) * (1 - p) * (1 - p);

    const grab = eOut(ph(0, 200));
    const kR = 1 - eIO(ph(150, 560));
    const kL = (1 - eIO(ph(470, 820))) * (1 - 0.06 * grab);
    const tailIn = eIn(ph(680, 960));
    const knot = 1 - eIO(ph(760, 990));
    const rel = ph(760, 1020) ** 2;
    const wt = Math.max(0, t - 560);
    const wob = t > 560 ? 0.15 * Math.exp(-wt / 130) * Math.sin(wt / 38) : 0;

    return {
      grab, kR, kL, tailIn, knot, rel,
      lift: 0.075 * grab * (1 - eIO(ph(700, 1000))),
      rot: 0.09 * grab * (1 - rel),
      sx: 0.012 * grab * Math.cos(PULL_ANG),
      sy: 0.012 * grab * Math.sin(PULL_ANG),
      angL: wob + 0.35 * (1 - kL) * (t > 470 ? 1 : 0),
      angR: 0.4 * (1 - kR),
      rollL: 0.3 * (1 - kL),
      tenseL: 0.7 * eIO(ph(620, 800)),
      alphaR: 1 - ph(860, 990),
      blur: 2 * rel,
    };
  }

  function bowStrips(st, sw) {
    const W = sw * RIBBON_W;
    const X = makeXform(st.rot, st.sx * sw, st.sy * sw, st.lift * sw);
    const L = sw * 0.235;
    const loopMat = 2 * (L - W * 0.1) + PI * W * 0.12;
    const tailL = sw * 0.19;
    return [
      tailStrip({
        ang: TAIL_L_ANG, len: tailL * (1 - st.tailIn), twist: 0.9, sCurve: 0.2,
        tension: st.tenseL, pullAng: TAIL_L_ANG, liftEnd: W * 0.05, mEnd: 0, phase: 0.7, slide: 0, alpha: 1,
      }, X, W),
      tailStrip({
        ang: TAIL_R_ANG, len: sw * 0.205 + (1 - st.kR) * loopMat + (1 - st.kL) * loopMat + st.tailIn * tailL,
        twist: -0.7, sCurve: -0.16, tension: st.grab, pullAng: PULL_ANG, liftEnd: W * 0.7,
        mEnd: 9000, phase: 1.9, slide: st.rel * sw * 1.8, alpha: st.alphaR, relax: st.rel,
      }, X, W),
      loopStrip({
        ang: LOOP_L_ANG + st.angL, L: L * 1.03, k: st.kL, roll: 0.07 + st.rollL, bend: -0.08,
        m0: 4000 + (1 - st.kL) * loopMat, mSign: -1, phase: 2.6, alpha: 1,
      }, X, W),
      loopStrip({
        ang: LOOP_R_ANG + st.angR, L: L * 0.97, k: st.kR, roll: -0.05, bend: 0.07,
        m0: 6000 + (1 - st.kR) * loopMat, mSign: 1, phase: 4.1, alpha: 1,
      }, X, W),
      knotStrip({ k: st.knot, m0: 8000 + st.rel * 400, slide: st.rel * sw * 0.2, alpha: 1 }, X, W),
    ];
  }

  /* ---------------------------------------------------------------- */
  /* Band (the ribbon lying across the envelope), rendered once         */
  /* ---------------------------------------------------------------- */
  const BAND_MARGIN = 12;

  function renderBand(canvas, bw, bh, knotAtBottom, dpr, stageH) {
    if (!bw || !bh) return;
    const cw = Math.round((bw + BAND_MARGIN * 2) * dpr);
    const ch = Math.round(bh * dpr);
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);

    const samples = [];
    const n = Math.ceil(bh / 5);
    for (let i = 0; i <= n; i++) {
      const y = (bh * i) / n;
      const dist = knotAtBottom ? bh - y : y;
      const g = 1 - smooth(clamp01(dist / (bw * 1.1)));
      const ao = 1 - 0.1 * (1 - smooth(clamp01(dist / (bw * 0.5))));
      samples.push({ p: V(0, y, bw * 0.02 * noise(y * 0.012 + (knotAtBottom ? 3 : 9))), b: V(1, 0, 0), up: Z, hw: (bw / 2) * (1 - 0.18 * g), g: g * 0.7, ao });
    }
    const strip = { samples, m0: knotAtBottom ? 0 : 20000, mSign: 1, bias: 0, alpha: 1, cup: 0.035, pleat: 0.09, phase: knotAtBottom ? 0.4 : 3.3, cut: 0 };
    const quads = [];
    const polys = [];
    buildStrip(strip, { cx: BAND_MARGIN + bw / 2, cy: 0, f: 1e7, sx: 0, sy: 0 }, quads, polys);

    // Soft drop shadow (was a CSS filter that had to be recomputed every animation frame)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    castShadow(ctx, polys, 'rgba(70,50,40,.22)', stageH * 0.009 * dpr, dpr, stageH * 0.0035 * dpr);

    // Draw the ribbon off-screen, then composite it once with a hair of blur to melt row seams
    const off = document.createElement('canvas');
    off.width = cw;
    off.height = ch;
    const octx = off.getContext('2d');
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawQuads(octx, quads, true);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if ('filter' in ctx) ctx.filter = 'blur(' + (0.4 * dpr).toFixed(2) + 'px)';
    ctx.drawImage(off, 0, 0);
    if ('filter' in ctx) ctx.filter = 'none';
  }

  /* ---------------------------------------------------------------- */
  /* Public API                                                         */
  /* ---------------------------------------------------------------- */
  function mount({ stage, canvas, shadow, bands }) {
    const ctx = canvas.getContext('2d');
    const sctx = shadow.getContext('2d');
    let sw = 0, sh = 0, dpr = 1, lastT = null, slowFrames = 0, picked = false;

    function sizeCanvas() {
      dpr = Math.min(window.devicePixelRatio || 1, TIERS[tier].dpr);
      canvas.width = Math.round(sw * dpr);
      canvas.height = Math.round(sh * dpr);
    }

    function layout() {
      sw = stage.clientWidth;
      sh = stage.clientHeight;
      sizeCanvas();
      shadow.width = Math.max(1, Math.round(sw * SHADOW_RES));
      shadow.height = Math.max(1, Math.round(sh * SHADOW_RES));
      const bandDpr = Math.min(window.devicePixelRatio || 1, 2);
      bands.forEach((b) => renderBand(b.canvas, b.el.offsetWidth, b.el.offsetHeight, b.knotAtBottom, bandDpr, sh));
      lastT = null;
      if (!picked) pickQuality();
    }

    function render(t) {
      const st = bowState(t);
      const view = { cx: sw / 2, cy: sh * 0.54, f: sw * 1.3, sx: 0.3, sy: 0.45 };
      const quads = [];
      const polys = [];
      bowStrips(st, sw).forEach((s) => s && buildStrip(s, view, quads, polys));
      quads.sort((a, b) => a.key - b.key);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, sw, sh);
      sctx.setTransform(SHADOW_RES, 0, 0, SHADOW_RES, 0, 0);
      sctx.clearRect(0, 0, sw, sh);
      const blurCss = sh * 0.008 + st.lift * sw * 0.12;
      castShadow(sctx, polys, 'rgb(88,64,50)', Math.max(0.6, blurCss * SHADOW_RES), SHADOW_RES);
      // Loose fibres are only visible up close, so they're drawn while the bow is at rest
      drawQuads(ctx, quads, t <= 0);
    }

    // Time a few representative frames once and start at a tier this device can hold at 60fps.
    function pickQuality() {
      picked = true;
      const now = () => (window.performance ? performance.now() : Date.now());
      render(450);
      const t0 = now();
      render(300);
      render(600);
      const ms = (now() - t0) / 2;
      const want = ms > 14 ? 3 : ms > 8 ? 2 : ms > 4.5 ? 1 : 0;
      if (want !== tier) {
        setTier(want);
        sizeCanvas();
      }
      lastT = null;
    }

    function draw(t) {
      if (t === lastT) return;
      lastT = t;
      const start = performance.now();
      render(t);
      // If frames still run long mid-animation, step down for the rest of it.
      if (t > 0 && performance.now() - start > 11) {
        if (++slowFrames >= 2 && tier < TIERS.length - 1) {
          setTier(tier + 1);
          slowFrames = 0;
        }
      } else {
        slowFrames = 0;
      }
    }

    return { layout, draw, duration: BOW_MS, get tier() { return tier; } };
  }

  window.Fiocchetto = { mount };
})();
