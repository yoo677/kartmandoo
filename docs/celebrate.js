// 후원 축하 이펙트. 금액이 클수록 화려해지고, 아주 큰 금액이면 모든 사용자 화면에서 잠깐 조작을 막고 대형 연출을 띄운다.
// 이펙트는 pixelfx(MIT, docs/pixelfx/LICENSE)로 그린다. sonic-dash만 이 프로젝트에서 새로 만든 것이다.
//
// app.js가 부르는 법: window.KartFx.celebrate({ id, name, amount, mine })
//   id     같은 후원을 두 번 터뜨리지 않으려고 쓴다
//   name   익명 후원이면 별명. 별명이 없으면 null
//   mine   내 후원이면 true (문구만 다르다)
// 시험: 주소 끝에 ?fx=50000 (&name=홍길동) 을 붙이면 그 화면에서만 터진다. 서버에는 아무것도 보내지 않는다.

import { createFrame, clearFrame, createFx, composite, hash } from "./pixelfx/core/index.js";
import * as collect from "./pixelfx/fx/pickups/collect-burst.js";
import * as coins from "./pixelfx/fx/spawn/coin-drop.js";
import * as confetti from "./pixelfx/fx/ui/confetti.js";
import * as burst from "./pixelfx/fx/explosions/firework-burst.js";
import * as rocket from "./pixelfx/fx/explosions/firework-rocket.js";
import * as crit from "./pixelfx/fx/impacts/crit-hit.js";
import * as impact from "./pixelfx/fx/impacts/impact-frame.js";
import * as sonic from "./pixelfx/fx/moves/sonic-dash.js";

const cfg = window.KARTMANDOO_CONFIG || {};
const TIERS = cfg.fxTiers || { t2: 5000, t3: 9000, t4: 20000, mega: 50000 };
// 동전이 튀어나올 때 피어오르는 연기를 회색 대신 금빛으로
const COIN_SMOKE = ["#9a5200", "#d98a00", "#ffd45c", "#fff1a8"];
const GOLD = ["#2b1500", "#5a2d00", "#9a5200", "#d98a00", "#f5b301", "#ffd45c", "#fff1a8", "#ffffff"];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";

/* ---------- 화면에 깔리는 요소 ---------- */
const root = document.createElement("div");
root.className = "fx-root";
root.innerHTML = `<div class="boost" role="status" hidden></div><div class="fx-dim"></div><div class="fx-flash"></div><canvas class="fx-canvas"></canvas>
  <div class="fx-banner" role="status" aria-live="polite"><div class="fx-kicker"></div><div class="fx-name"></div><div class="fx-amount num"></div></div>`;
document.body.appendChild(root);
const dim = root.querySelector(".fx-dim"), canvas = root.querySelector(".fx-canvas"), flash = root.querySelector(".fx-flash");
const banner = root.querySelector(".fx-banner"), ctx = canvas.getContext("2d");

/* ---------- 픽셀 프레임 ---------- */
// 화면 폭이 대략 320 픽셀이 되게 한 픽셀을 키운다. 휴대폰에서는 2배.
let S = 2, W = 0, H = 0, frame = null, img = null;
function resize() {
  S = Math.max(2, Math.round(innerWidth / 320));
  W = Math.ceil(innerWidth / S); H = Math.ceil(innerHeight / S);
  canvas.width = W; canvas.height = H;
  frame = createFrame(W, H); img = new ImageData(W, H);
}
resize();
addEventListener("resize", resize);

/* ---------- 이펙트 재생 ---------- */
const live = []; // { fx, start }
let clock = 0, last = 0, raf = 0;
function spawn(mod, opts, delay = 0) { live.push({ mod, opts, start: clock + delay, fx: null }); run(); }
function run() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
function tick(now) {
  if (reduced.matches) {
    live.length = 0;
    ctx.clearRect(0, 0, W, H);
    raf = 0;
    return;
  }
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  clearFrame(frame);
  for (let i = live.length - 1; i >= 0; i--) {
    const e = live[i];
    if (clock < e.start) continue;
    if (!e.fx) e.fx = createFx(e.mod, e.opts);
    else e.fx.update(dt);
    if (e.fx.done()) { live.splice(i, 1); continue; }
  }
  for (const e of live) if (e.fx) e.fx.draw(frame, "back");
  for (const e of live) if (e.fx) e.fx.draw(frame, "front");
  composite(frame, img.data, null);
  ctx.putImageData(img, 0, 0);
  if (live.length) raf = requestAnimationFrame(tick);
  else { raf = 0; ctx.clearRect(0, 0, W, H); }
}

/* ---------- 연출 도우미 ---------- */
let dimTimer = 0, bannerTimer = 0;
function dimFor(level, sec) {
  clearTimeout(dimTimer);
  dim.style.opacity = level;
  dimTimer = setTimeout(() => (dim.style.opacity = 0), sec * 1000);
}
function showBanner(kicker, name, amount, sec, big = false) {
  clearTimeout(bannerTimer);
  banner.querySelector(".fx-kicker").textContent = kicker;
  banner.querySelector(".fx-name").textContent = name;
  banner.querySelector(".fx-amount").textContent = amount;
  banner.classList.toggle("big", big);
  banner.classList.remove("show"); void banner.offsetWidth; banner.classList.add("show");
  bannerTimer = setTimeout(() => banner.classList.remove("show"), sec * 1000);
}
function shake(cls = "shake") { root.classList.remove("shake", "shake-big"); void root.offsetWidth; root.classList.add(cls); }
function doFlash() { flash.classList.remove("go"); void flash.offsetWidth; flash.classList.add("go"); }
let locked = false;
function lock(sec) {
  locked = true;
  root.classList.add("locked");
  document.documentElement.classList.add("fx-lock");
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  setTimeout(() => { locked = false; root.classList.remove("locked"); document.documentElement.classList.remove("fx-lock"); }, sec * 1000);
}
// 키보드 조작도 막는다(잠긴 동안만)
addEventListener("keydown", (e) => { if (locked) { e.preventDefault(); e.stopPropagation(); } }, true);

const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const floor = () => H - 4;

/* ---------- 금액 등급별 연출. 각각 다음 연출까지 기다릴 시간(초)을 돌려준다. ---------- */
const boost = root.querySelector(".boost");
function boostMessage(ev) {
  boost.textContent = ev.preview ? "이펙트 미리보기" : won(ev.amount) + " 후원 · 고마워요!";
  boost.hidden = false;
  setTimeout(() => { boost.hidden = true; }, 1900);
}

function small(r, seed) {
  dimFor(.46, 1.55);
  spawn(burst, { x: W / 2, y: H * .44, seed: seed + 2,
    palette: ["#06415e", "#007da3", "#16c2e8", "#62f2dc", "#b2e85f", "#e6ffae", "#fff"] });
  const x = W * (0.3 + 0.4 * r()), y = H * 0.4;
  spawn(collect, { x, y, palette: GOLD, seed });
  spawn(coins, { x, y: floor(), seed: seed + 1, smoke: COIN_SMOKE }, 0.1);
  return 2.2;
}
function medium(r, seed) {
  spawn(confetti, { x: W / 2, y: floor(), seed });
  spawn(collect, { x: W / 2, y: H * 0.42, palette: GOLD, seed: seed + 1 });
  spawn(coins, { x: W * 0.22, y: floor(), seed: seed + 2, smoke: COIN_SMOKE }, 0.15);
  spawn(coins, { x: W * 0.78, y: floor(), seed: seed + 3, smoke: COIN_SMOKE }, 0.3);
  return 2;
}
function large(r, seed, ev) {
  dimFor(0.72, 3.4);
  spawn(burst, { x: W * (0.25 + 0.1 * r()), y: H * 0.42, seed }, 0);
  spawn(burst, { x: W * (0.65 + 0.1 * r()), y: H * 0.36, seed: seed + 1 }, 0.45);
  spawn(crit, { x: W / 2, y: H * 0.5, palette: GOLD, seed: seed + 2, height: 0 }, 0.25);
  spawn(confetti, { x: W / 2, y: floor(), seed: seed + 3 }, 0.2);
  showBanner(ev.kicker, ev.who, won(ev.amount), 2.8);
  return 3.4;
}
function huge(r, seed, ev) {
  dimFor(0.84, 4.6);
  shake();
  [0.18, 0.5, 0.82].forEach((fx, i) => spawn(rocket, { x: W * fx, y: floor(), seed: seed + i }, i * 0.3));
  [0, 1, 2].forEach((i) => spawn(burst, { x: W * (0.2 + 0.6 * r()), y: H * (0.25 + 0.2 * r()), seed: seed + 10 + i }, 1.1 + i * 0.45));
  spawn(crit, { x: W / 2, y: H * 0.5, palette: GOLD, seed: seed + 20, height: 0 }, 0.1);
  [0.15, 0.5, 0.85].forEach((fx, i) => spawn(coins, { x: W * fx, y: floor(), seed: seed + 30 + i, smoke: COIN_SMOKE }, 0.4 + i * 0.2));
  spawn(confetti, { x: W / 2, y: floor(), seed: seed + 40 }, 0.6);
  showBanner(ev.kicker, ev.who, won(ev.amount), 3.6, true);
  return 4.6;
}
const HIT = 1.64; // sonic-dash가 꽂히는 순간(이펙트 파일의 HIT 상수와 같게)
function mega(r, seed, ev) {
  const LOCK = 6.6;
  lock(LOCK);
  dimFor(0.96, LOCK - 0.3);
  const span = Math.max(60, Math.min(132, W / 2 - 24));
  spawn(sonic, { x: W / 2, y: H * 0.55, span, seed });
  setTimeout(() => {
    if (reduced.matches) return;
    doFlash();
    shake("shake-big");
    if (W / H > 1.3) spawn(impact, { x: W / 2, y: H * 0.55 - 12, seed });
    showBanner(ev.kicker, ev.who, won(ev.amount), LOCK - HIT - 0.2, true);
  }, HIT * 1000);
  for (let i = 0; i < 4; i++) spawn(rocket, { x: W * (0.12 + 0.76 * (i / 3)), y: floor(), seed: seed + 10 + i }, HIT + 0.3 + i * 0.25);
  for (let i = 0; i < 5; i++) spawn(burst, { x: W * (0.15 + 0.7 * r()), y: H * (0.2 + 0.25 * r()), seed: seed + 20 + i }, HIT + 1.1 + i * 0.4);
  spawn(confetti, { x: W * 0.28, y: floor(), seed: seed + 30 }, HIT + 0.5);
  spawn(confetti, { x: W * 0.72, y: floor(), seed: seed + 31, flip: true }, HIT + 0.8);
  for (let i = 0; i < 4; i++) spawn(coins, { x: W * (0.12 + 0.76 * (i / 3)), y: floor(), seed: seed + 40 + i, smoke: COIN_SMOKE }, HIT + 0.6 + i * 0.15);
  return LOCK + 0.4;
}

// 움직임 줄이기 설정을 켠 사람에게는 번쩍이는 이펙트 없이 글자만 보여 준다.
function calm(ev) {
  if (ev.amount >= TIERS.t3) showBanner(ev.kicker, ev.who, won(ev.amount), ev.amount >= TIERS.mega ? 3.5 : 2.5, ev.amount >= TIERS.t4);
  return ev.amount >= TIERS.t3 ? 2.6 : 0.3;
}

function play(ev) {
  const seed = hash(String(ev.id ?? ev.amount)) % 100000, r = rnd(seed);
  ev.who = ev.mine ? (ev.name ? `${ev.name}님, 고마워요!` : "고마워요!") : `${ev.name ?? "익명의 후원자"}님`;
  ev.kicker = ev.amount >= TIERS.mega ? "MEGA 후원" : ev.amount >= TIERS.t4 ? "큰 후원 도착" : "후원 도착";
  if (ev.preview) { ev.kicker = "이펙트 미리보기"; ev.who = "테스트"; }
  if (ev.amount < TIERS.t3) {
    boostMessage(ev);
    if (reduced.matches) return 2;
  }
  if (reduced.matches) return calm(ev);
  if (ev.amount >= TIERS.mega) return mega(r, seed, ev);
  if (ev.amount >= TIERS.t4) return huge(r, seed, ev);
  if (ev.amount >= TIERS.t3) return large(r, seed, ev);
  if (ev.amount >= TIERS.t2) return medium(r, seed);
  return small(r, seed);
}

/* ---------- 순서대로 하나씩 ---------- */
const played = new Set(), queue = [];
let busy = false;
function next() {
  if (busy || !queue.length) return;
  if (document.hidden) return; // 탭이 보이면 이어서 튼다
  busy = true;
  const wait = play(queue.shift());
  setTimeout(() => { busy = false; next(); }, wait * 1000);
}
document.addEventListener("visibilitychange", next);

function celebrate(ev) {
  const amount = Number(ev.amount) || 0;
  if (amount <= 0) return;
  if (ev.id != null) { if (played.has(ev.id)) return; played.add(ev.id); }
  queue.push({ ...ev, amount });
  // 한꺼번에 많이 쌓이면(탭을 오래 가려 뒀다 돌아온 경우 등) 큰 것 위주로 남긴다
  if (queue.length > 4) {
    queue.sort((a, b) => Number(!!b.mine) - Number(!!a.mine) || b.amount - a.amount);
    queue.length = 4;
  }
  next();
}

window.KartFx = { celebrate };
for (const ev of window.__kartFxQueue || []) celebrate(ev);
window.__kartFxQueue = [];

const q = new URLSearchParams(location.search);
if (q.has("fx")) setTimeout(() => celebrate({ preview: true, id: "test-" + Date.now(), name: q.get("name") || "테스트", amount: Number(q.get("fx")) || 50000 }), 1200);
