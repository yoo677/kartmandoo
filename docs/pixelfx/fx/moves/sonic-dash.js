// Kartmandu's mega-donation showpiece. The hit star and broken ring come from impacts/_lib.js, which adapts
// Sprite Fusion's open-source impact (https://www.spritefusion.com/pixel-art-vfx/impact), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Particles, Bits, Lights, P, B, Rng, fit, hex, clamp, lerp, seg, smooth, bump, ease, TAU, WHITE } from "../../core/index.js";
import { spikes, star, brokenRing } from "../impacts/_lib.js";

export const meta = {
  name: "Sonic dash",
  desc: "A go-kart charges and fires a crescent sound wave that stamps a ringing mark, then rockets into it: a white starburst, screen-wide shock rings, gold sparks, and it drives off.",
  tags: ["move", "kart", "dash", "wave", "crit", "celebration", "screen", "one-shot"],
  size: [320, 180],
  origin: [160, 100],
  duration: 4.4,
  loop: false,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#03182a", "#06406b", "#0a6fa8", "#00a9e7", "#5fd4ff", "#bff0ff", "#ffffff"],
    gold: ["#3a1a02", "#7a3b05", "#c96a0a", "#f5a623", "#ffd45c", "#fff1a8", "#ffffff"],
    span: 132,
    seed: 7,
  },
};

// timeline (s)
const FIRE = 0.62, ARRIVE = 0.98, DASH = 1.52, HIT = 1.64, LEAVE = 3.2, GONE = 3.55;

const K = {
  ink: hex("#0b0e12"), tire: hex("#1d2228"), tireHi: hex("#3a424c"), hub: hex("#aeb8c2"),
  steel: hex("#cfd7df"), steelLo: hex("#7d8792"), blue: hex("#00a9e7"), blueLo: hex("#0072a8"),
  lime: hex("#b2e85f"), limeLo: hex("#6fa52c"), suit: hex("#1f2a44"), visor: hex("#16323f"),
};

// the kart, facing right, wheels on y = 0 at x. g grows every shape by 1 px for the outline pass; mono paints all of it one color.
function kartShapes(p, x, y, spin, g, mono, a = 1) {
  const c = (col) => (mono ?? col);
  const wheel = (cx, r) => {
    p.circle(cx, y - r, r + g, c(K.tire), a);
    if (g) return;
    p.circle(cx, y - r, r - 1.6, c(K.tireHi), a);
    p.circle(cx, y - r, 1.6, c(K.hub), a);
    const s = spin + cx;
    p.px(cx + Math.round(Math.cos(s) * (r - 1)), y - r + Math.round(Math.sin(s) * (r - 1)), c(K.steelLo));
  };
  // spoiler and seat back
  p.rect(x - 17 - g, y - 16 - g, 7 + 2 * g, 2 + 2 * g, c(K.lime), a);
  p.rect(x - 15 - g, y - 14 - g, 2 + 2 * g, 6 + 2 * g, c(K.steelLo), a);
  p.rect(x - 9 - g, y - 15 - g, 3 + 2 * g, 7 + 2 * g, c(K.suit), a);
  // driver: body, arm to the wheel, helmet with a visor
  p.rect(x - 6 - g, y - 15 - g, 6 + 2 * g, 7 + 2 * g, c(K.suit), a);
  p.line(x - 1, y - 13, x + 5, y - 12, c(K.suit), a);
  if (g) p.line(x - 1, y - 14, x + 6, y - 13, c(K.ink), a);
  p.line(x + 6, y - 16, x + 7, y - 11, c(K.ink), a);
  p.circle(x - 3, y - 19, 4.2 + g, c(K.blue), a);
  if (!g) {
    p.rect(x - 1, y - 21, 4, 2, c(K.visor), a);
    p.px(x + 1, y - 21, c(K.steel));
    p.line(x - 6, y - 19, x - 1, y - 23, c(K.lime), a);
    p.px(x - 4, y - 22, c(WHITE));
  }
  // chassis: a steel rail, a blue side pod with a lime stripe, a wedge nose
  p.rect(x - 16 - g, y - 8 - g, 30 + 2 * g, 2 + 2 * g, c(K.steel), a);
  if (!g) p.line(x - 16, y - 7, x + 13, y - 7, c(K.steelLo), a);
  p.poly([[x - 7 - g, y - 11 - g], [x + 10, y - 11 - g], [x + 17 + g, y - 7], [x + 14, y - 5 + g], [x - 8 - g, y - 5 + g]], c(K.blue), a);
  if (!g) {
    p.line(x - 6, y - 9, x + 12, y - 9, c(K.lime), a);
    p.line(x - 7, y - 6, x + 14, y - 6, c(K.blueLo), a);
    p.px(x + 16, y - 7, c(WHITE));
  }
  wheel(x - 10, 5.5);
  wheel(x + 10, 4.5);
}

function drawKart(p, x, y, spin, a = 1) {
  kartShapes(p, x, y, spin, 1, K.ink, a);
  kartShapes(p, x, y, spin, 0, null, a);
}

// a crescent bowed toward +x: thick in the middle, tapering at both tips
function crescent(p, x, y, r, w, col, a) {
  for (let s = -1.15; s <= 1.15; s += 0.03) {
    const th = w * Math.pow(Math.cos(s * 1.3), 1.5);
    for (let d = -th; d <= th; d += 0.5) p.dot(x + Math.cos(s) * (r + d) - r, y + Math.sin(s) * (r + d), col, a);
  }
}

export function create(o) {
  const C = fit(o.palette, 7), G = fit(o.gold, 7), R = new Rng(o.seed), S = o.span, noFloor = () => 1e9;
  const X0 = -S, TX = 0, TY = -12; // kart start, the mark
  const ps = new Particles({ rng: R, ground: noFloor, sparks: [WHITE, G[5], G[4], G[3]] });
  const bits = new Bits({ ground: noFloor }), lights = new Lights();
  const sp = spikes(R, 18, 0, { len: [16, 24], w: [2.4, 3.4], fwd: 1.2, back: 0.5, jag: 0.55 });
  const segs = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU, gap: R.range(0.55, 0.85), dr: R.range(0.1, 0.4), w: R.range(0.7, 1.2) }));
  const lines = Array.from({ length: 16 }, () => ({ y: Math.round(R.range(-80, 70)), len: R.range(30, 110), sp: R.range(0.8, 1.6), off: R.range(0, 1) }));
  let t = 0, fired = false, landed = false, hit = false, left = false;

  const kartX = () => {
    if (t < DASH) return X0 - 2 * bump(t, FIRE - 0.04, FIRE + 0.16); // recoil when it fires
    if (t < HIT) return lerp(X0, TX - 18, ease.inCubic(seg(t, DASH, HIT)));
    if (t < LEAVE) return TX - 18 - 5 * bump(t, HIT, HIT + 0.3); // bounces back off the hit
    return lerp(TX - 18, S + 60, ease.inQuad(seg(t, LEAVE, GONE)));
  };
  const nose = () => kartX() + 17;
  const waveX = () => lerp(X0 + 20, TX, ease.inQuad(seg(t, FIRE, ARRIVE)));

  return {
    update(dt) {
      t += dt;
      // gather: streaks pulled into the nose
      if (t < FIRE - 0.06 && R.chance(dt * 70)) {
        const a = R.range(0, TAU), d = R.range(18, 34);
        ps.spawn(P.STREAK, nose() + Math.cos(a) * d, TY + Math.sin(a) * d, -Math.cos(a) * d * 3.4, -Math.sin(a) * d * 3.4, 0.28, R.pick([C[5], C[4], WHITE]));
      }
      // exhaust while revving
      if (t > ARRIVE + 0.15 && t < DASH && R.chance(dt * 50)) ps.spawn(P.SPARK, kartX() - 10, -1, R.range(-160, -60), R.range(-60, -10), R.range(0.1, 0.25), G[5]);
      if (t < DASH && R.chance(dt * (t > ARRIVE ? 40 : 18))) ps.spawn(P.VAPOUR, kartX() - 18, -9, R.range(-40, -20), R.range(-12, -4), R.range(0.4, 0.7), hex("#9aa7b4"), R.range(1.4, 2.2));
      if (!fired && t >= FIRE) {
        fired = true;
        lights.add(nose(), TY, 46, C[5], 0.7, 0.25);
        for (let i = 0; i < 14; i++) { const a = R.range(-0.9, 0.9); ps.spawn(P.SPARK, nose(), TY, Math.cos(a) * R.range(120, 260), Math.sin(a) * R.range(60, 160), R.range(0.12, 0.3), WHITE); }
      }
      // the wave sheds motes as it flies
      if (fired && t < ARRIVE && R.chance(dt * 120)) ps.spawn(P.MOTE, waveX() - R.range(0, 6), TY + R.range(-14, 14), R.range(-90, -40), R.range(-20, 20), R.range(0.2, 0.4), R.pick([C[5], C[4]]));
      if (!landed && t >= ARRIVE) {
        landed = true;
        lights.add(TX, TY, 60, C[4], 0.8, 0.35);
        for (let i = 0; i < 20; i++) { const a = R.range(0, TAU), v = R.range(80, 200); ps.spawn(P.SPARK, TX, TY, Math.cos(a) * v, Math.sin(a) * v, R.range(0.15, 0.35), C[5]); }
      }
      // the mark hums
      if (landed && t < DASH && R.chance(dt * 40)) { const a = R.range(0, TAU); ps.spawn(P.MOTE, TX + Math.cos(a) * 20, TY + Math.sin(a) * 20, -Math.cos(a) * 50, -Math.sin(a) * 50, 0.3, C[5]); }
      if (!hit && t >= HIT) {
        hit = true;
        lights.add(TX, TY, 170, G[4], 0.75, 1.1);
        lights.add(TX, TY, 60, WHITE, 0.9, 0.25);
        lights.add(TX, TY, 110, C[4], 0.35, 0.8);
        for (let i = 0; i < 110; i++) {
          const a = R.range(0, TAU), v = R.range(160, 520);
          ps.spawn(P.SPARK, TX, TY, Math.cos(a) * v, Math.sin(a) * v - 60, R.range(0.25, 0.9), WHITE, 1, R.chance(0.3) ? R.range(0, 0.08) : 0);
        }
        for (let i = 0; i < 26; i++) {
          const a = R.range(0, TAU), v = R.range(120, 330);
          bits.add({ kind: B.SHARD, x: TX, y: TY, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, g: 0.7, drag: 0.6, bounce: 0, life: R.range(0.9, 1.6), a: R.range(0, TAU), va: R.range(-20, 20), s: R.range(2.5, 6), c: R.pick([G[6], G[5], G[5], G[4], C[5]]) });
        }
        for (let i = 0; i < 40; i++) {
          const a = R.range(0, TAU), d = R.range(20, 140);
          ps.spawn(P.STAR, TX + Math.cos(a) * d, TY + Math.sin(a) * d * 0.6, 0, R.range(-10, -2), R.range(0.3, 0.6), R.pick([G[5], WHITE, C[5]]), R.range(1.6, 3.4), R.range(0.25, 1.9));
        }
        for (let i = 0; i < 30; i++) {
          const a = -Math.PI / 2 + R.range(-1.6, 1.6), v = R.range(30, 110);
          ps.spawn(P.MOTE, TX, TY, Math.cos(a) * v, Math.sin(a) * v, R.range(0.6, 1.4), R.pick([G[5], G[4], C[5]]), 0.8, R.range(0.1, 0.9));
        }
      }
      if (!left && t >= LEAVE) {
        left = true;
        for (let i = 0; i < 8; i++) ps.spawn(P.DUST, kartX() - 14, -2, R.range(-70, -20), R.range(-20, -5), R.range(0.5, 0.9), hex("#8b93a0"), R.range(1.5, 2.5));
      }
      ps.update(dt); bits.update(dt); lights.update(dt);
    },
    drawBack(p) {
      ps.draw(p, "back");
    },
    draw(p) {
      const kx = kartX(), spin = t * 40;
      // speed lines through the dash and the blast
      const sl = bump(t, DASH - 0.05, HIT + 0.55);
      if (sl > 0) for (const l of lines) {
        if (l.off > sl * 1.1) continue; // fewer lines as it eases off
        const x = Math.round(lerp(S + 40, -S - 120, (l.off + t * l.sp * 1.6) % 1)), L = l.len * Math.min(1, sl * 1.5);
        p.line(x, l.y, x + L * 0.25, l.y, WHITE);
        p.line(x + L * 0.25, l.y, x + L * 0.7, l.y, C[5]);
        p.line(x + L * 0.7, l.y, x + L, l.y, C[3]);
      }
      // the charge at the nose
      const ch = seg(t, 0.05, FIRE);
      if (t < FIRE + 0.08) {
        const r = 1 + 5 * ease.inQuad(ch), pulse = 0.5 + 0.5 * Math.sin(t * 55);
        p.circle(nose() + 2, TY, r + 1, C[4], 0.9);
        p.circle(nose() + 2, TY, r * 0.6, WHITE);
        p.glow(nose() + 2, TY, 10 + 26 * ch, C[4], (0.35 + 0.25 * pulse) * ch);
        if (t > FIRE - 0.02) p.glow(nose() + 2, TY, 50, WHITE, 0.6);
      }
      // the wave: a crescent with fading echoes behind it
      if (fired && t < ARRIVE + 0.04) {
        const wx = waveX(), u = seg(t, FIRE, ARRIVE);
        for (let e = 4; e >= 1; e--) crescent(p, wx - e * (5 + 7 * u), TY, 16 - e, 1.4, C[4 - Math.min(2, e - 1)], 0.6 - e * 0.12);
        crescent(p, wx, TY, 16, 2.6, C[4], 1);
        crescent(p, wx, TY, 16, 1.2, C[5], 1);
        crescent(p, wx + 0.8, TY, 16, 0.5, WHITE, 1);
        p.glowLine(wx - 60 * u - 10, TY, wx, TY, 12, C[4], 0.35);
        p.glow(wx, TY, 26, C[4], 0.5);
      }
      // the mark: two dotted rings turning opposite ways and four chevrons pointing in, ringing faster before the dash
      if (landed && t < HIT + 0.05) {
        const life = seg(t, ARRIVE, ARRIVE + 0.12), close = seg(t, DASH - 0.08, HIT), hum = 0.5 + 0.5 * Math.sin(t * (30 + 50 * close));
        const r1 = (15 + 3 * hum) * (1 - 0.6 * close) * life, r2 = (26 - 2 * hum) * (1 - 0.7 * close) * life;
        for (let i = 0; i < 24; i++) { const g = (i / 24) * TAU + t * 4; if (i % 3) p.px(TX + Math.cos(g) * r1, TY + Math.sin(g) * r1, i % 3 === 1 ? C[5] : WHITE); }
        for (let i = 0; i < 56; i++) { const g = (i / 56) * TAU - t * 3; if (i % 4 < 3) p.px(TX + Math.cos(g) * r2, TY + Math.sin(g) * r2, i % 4 === 1 ? C[6] : C[4]); }
        p.glowRing(TX, TY, r2, 4, C[4], 0.3);
        for (let i = 0; i < 4; i++) {
          const g = (i / 4) * TAU + Math.PI / 4, d = r2 + 8 - 4 * hum;
          const cx = TX + Math.cos(g) * d, cy = TY + Math.sin(g) * d, nx = -Math.cos(g), ny = -Math.sin(g);
          for (const k of [0, 1]) {
            p.line(cx - ny * 4 - nx * (3 + k), cy + nx * 4 - ny * (3 + k), cx - nx * k, cy - ny * k, k ? C[4] : WHITE);
            p.line(cx + ny * 4 - nx * (3 + k), cy - nx * 4 - ny * (3 + k), cx - nx * k, cy - ny * k, k ? C[4] : WHITE);
          }
        }
        p.circle(TX, TY, 3 + hum, C[5]);
        p.circle(TX, TY, 1.6 + hum, WHITE);
        p.glow(TX, TY, 24 + 8 * hum, C[4], 0.45);
        p.glowLine(TX, TY - 70, TX, TY + 50, 3, C[5], 0.12 * life * (1 - close));
      }
      // after-images trailing the dash
      if (t >= DASH && t < HIT + 0.2) {
        const fade = seg(t, HIT, HIT + 0.2);
        for (let i = 4; i >= 1; i--) {
          if (i > 4 - fade * 4) continue; // the back ones drop out first
          const back = clamp((t - DASH) / (HIT - DASH) - i * 0.2);
          const gx = Math.round(lerp(X0, TX - 18, ease.inCubic(back)) - i * 6);
          if (back <= 0 && t < HIT) continue;
          kartShapes(p, gx, 0, spin, 1, [C[4], C[3], C[2], C[1]][i - 1], 1);
        }
      }
      // the kart (gone once it drives off)
      if (t < GONE) {
        const rev = seg(t, ARRIVE + 0.15, DASH); // revs harder and harder before the dash
        const shake = t < FIRE ? Math.round(Math.sin(t * 90) * ch) : t < DASH ? Math.round(Math.sin(t * 110) * rev * 1.2) : 0;
        drawKart(p, Math.round(kx), shake, spin);
      }
      // the blast: shock rings that cross the whole screen, a broken ring, the starburst, a long flare
      if (hit) {
        const h = t - HIT;
        for (let k = 0; k < 3; k++) {
          const u = clamp((h - k * 0.09) / 0.9);
          if (u <= 0 || u >= 1) continue;
          const r = 14 + (S + 120) * ease.outQuart(u);
          p.ring(TX, TY, r, Math.max(1, 4 * (1 - u)), k === 1 ? C[5] : G[5], (1 - u) * 0.9);
          p.glowRing(TX, TY, r, 5, k === 1 ? C[4] : G[4], 0.35 * (1 - u));
        }
        const ub = clamp((h - 0.02) / 0.5);
        if (ub < 1) brokenRing(p, TX, TY, 18 + 60 * ease.outCubic(ub), Math.max(1, 5 * (1 - ub)), segs, smooth(0.1, 0.6, ub), G[6], G[4], ub < 0.6 ? 1 : (1 - ub) / 0.4);
        bits.draw(p);
        ps.draw(p, "front");
        const KEYS = [[0, 1.4, 1, [6, 6, 6, 6]], [0.034, 1.7, 1, [3, 5, 6, 6]], [0.08, 1.35, 0.7, [2, 4, 5, 6]], [0.13, 1.6, 0.3, [1, 3, 4, 5]], [0.18]];
        for (let i = 0; i < KEYS.length - 1; i++)
          if (h >= KEYS[i][0] && h < KEYS[i + 1][0]) { const [, sc, th, cols] = KEYS[i]; star(p, TX, TY, sp, sc, th, cols.map((j) => G[j]), 1, 3.4); }
        const f = clamp((h - 0.03) / 0.45);
        if (f < 1) {
          const L = 150 * Math.pow(1 - f, 1.2);
          for (let d = 1; d <= L; d++) { const u = d / L; for (const s of [-1, 1]) { p.dot(TX + s * d, TY, u < 0.4 ? WHITE : G[5], u < 0.7 ? 1 : (1 - f) * 1.5 * (1 - u)); if (u < 0.3) { p.dot(TX + s * d, TY - 1, G[6], 1 - f); p.dot(TX + s * d, TY + 1, G[6], 1 - f); } } }
          for (let d = 1; d <= L * 0.4; d++) for (const s of [-1, 1]) p.dot(TX, TY + s * d, d < L * 0.15 ? WHITE : G[5], 1 - f);
          p.glowLine(TX - L, TY, TX + L, TY, 8, G[5], 0.5 * (1 - f));
          p.glow(TX, TY, 90, G[4], 0.55 * (1 - f));
        }
        const pop = Math.exp(-h / 0.08);
        if (pop > 0.02) { p.glow(TX, TY, 70, WHITE, 0.7 * pop); p.glow(TX, TY, 160, G[4], 0.4 * pop); }
      } else {
        ps.draw(p, "front");
      }
      lights.draw(p);
    },
  };
}
