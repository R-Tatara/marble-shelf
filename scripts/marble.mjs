// マーブル模様 docs/marble.webp を生成する（ノイズで座標を何度も歪ませ、絵の具の帯を引き伸ばす）
import { execFileSync } from 'node:child_process';
import { root } from './lib.mjs';

const W = 1600, H = 900;
let seed = 41;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const perm = Array.from({ length: 256 }, (_, i) => i);
for (let i = 255; i; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
const val = perm.map(() => rnd());
const at = (x, y) => val[(perm[x & 255] + y) & 255];
const s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const noise = (x, y) => {
  const X = Math.floor(x), Y = Math.floor(y), u = s(x - X), v = s(y - Y);
  const a = at(X, Y), b = at(X + 1, Y), c = at(X, Y + 1), d = at(X + 1, Y + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const fbm = (x, y) => noise(x, y) * 0.62 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.27 + noise(x * 4.3 + 2, y * 4.3 + 7) * 0.11;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const paints = ['#3350f0', '#a9c4ff', '#fdfcff', '#ffc2d4', '#ff6f5e', '#ffd9c7', '#fdfcff', '#9be3e0', '#3350f0', '#1b1f5e', '#c9b8ff', '#fdfcff', '#ff9dbb'].map(hex);

const px = (X, Y) => {
  const x = X / 760, y = Y / 330;
  const a = fbm(x + 3, y + 1), b = fbm(x + 8, y + 5);
  const c = fbm(x + 2.3 * a + 1, y + 2.3 * b + 9), d = fbm(x + 2.3 * b + 6, y + 2.3 * a + 2);
  const t = fbm(x * 0.8 + 3.2 * c, y * 0.8 + 3.2 * d) * 21;
  const i = Math.floor(t), f = t - i;
  const p = paints[i % paints.length], q = paints[(i + 1) % paints.length];
  const e = Math.min(1, Math.max(0, (f - 0.45) / 0.55)); // 帯の後半を次の色へにじませる
  return p.map((v, k) => v + (q[k] - v) * e);
};
const buf = Buffer.alloc(W * H * 3);
for (let y = 0, o = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const p = px(x, y), q = px(x + 0.5, y + 0.5);
    for (let k = 0; k < 3; k++) buf[o++] = (p[k] + q[k]) / 2;
  }
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-',
  '-c:v', 'libwebp', '-quality', '80', root + 'docs/marble.webp'], { input: buf });
