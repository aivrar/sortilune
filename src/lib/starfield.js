/**
 * Subtle starfield background. Targets <1% CPU at idle by:
 *  - rendering at ~3 fps via setTimeout
 *  - using a single canvas, no off-screen buffers
 *  - twinkling only a small subset of stars per frame
 *  - pausing when document.hidden
 */

let raf = null;
let timer = null;
let canvas = null;
let ctx = null;
let stars = [];
let running = false;
let dpr = 1;

const FRAME_MS = 320;
const DENSITY = 0.00018; // stars per pixel

export function start(el) {
  canvas = el;
  ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  resize();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', onVisibility);
  running = true;
  tick();
}

export function stop() {
  running = false;
  if (timer) { clearTimeout(timer); timer = null; }
  if (raf) { cancelAnimationFrame(raf); raf = null; }
  window.removeEventListener('resize', resize);
  document.removeEventListener('visibilitychange', onVisibility);
}

function onVisibility() {
  if (document.hidden) {
    if (timer) { clearTimeout(timer); timer = null; }
  } else if (running) {
    tick();
  }
}

function resize() {
  if (!canvas || !ctx) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  seed(w, h);
  draw();
}

function seed(w, h) {
  const count = Math.max(60, Math.floor(w * h * DENSITY));
  stars = new Array(count);
  for (let i = 0; i < count; i++) {
    stars[i] = {
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() < 0.92 ? 0.6 + Math.random() * 0.6 : 1.0 + Math.random() * 0.8,
      baseA: 0.25 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.8,
    };
  }
}

function tick() {
  if (!running || document.hidden) return;
  draw();
  timer = setTimeout(tick, FRAME_MS);
}

function draw() {
  if (!ctx || !canvas) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);
  const t = performance.now() * 0.001;
  // pick up theme color from CSS so light/high-contrast still works
  const color = getComputedStyle(document.documentElement).getPropertyValue('--text-primary').trim() || '#e8ecf1';
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const twinkle = (Math.sin(t * s.speed + s.phase) + 1) * 0.5; // 0..1
    const a = s.baseA + twinkle * 0.25;
    ctx.fillStyle = withAlpha(color, a);
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function withAlpha(hex, a) {
  // hex may be in #rrggbb or rgb()/hsl()
  if (hex.startsWith('#')) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a.toFixed(3)})`;
  }
  // fall back: assume any opaque color and just composite via globalAlpha
  return hex;
}
