// data/posts/*.json のメディアを .cache/ に落とし、一覧用の軽いプレビューを docs/media/ に作る。
// 動画: 無音・横480px・最大8秒のループ + ポスター / 画像: 詳細用1400px と一覧用640px の webp
// skills.json が tile を参照する投稿は、curation.json の grid に従って1コマずつ切り出す。
// 既に作ったものは飛ばす。clipStart や grid を変えたら docs/media/ の該当ファイルを消して作り直す。
import { existsSync, mkdirSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readJson, root, sources } from './lib.mjs';
import { pickMp4 } from './media-url.mjs';

const run = promisify(execFile);
const CLIP_SEC = 8;
const PARALLEL = 3;
const cache = root + '.cache/';
const out = root + 'docs/media/';
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });
const curation = readJson('data/curation.json', {});

const download = async (url, file) => {
  if (existsSync(file)) return;
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  writeFileSync(file + '.part', Buffer.from(await res.arrayBuffer()));
  renameSync(file + '.part', file);
};
const ff = async (args, file) => {
  const tmp = file.replace(/(\.\w+)$/, '.tmp$1');
  await run('ffmpeg', ['-y', '-v', 'error', ...args, tmp]);
  renameSync(tmp, file);
};
// まとめ画像・動画の1コマ（1始まり）の切り出し範囲
const cropOf = (grid, tile) => {
  const c = (tile - 1) % grid.cols, r = Math.floor((tile - 1) / grid.cols);
  const [x, y] = grid.at?.[tile] ?? [grid.x + c * grid.dx, grid.y + r * grid.dy]; // at: 並びから外れたコマの位置
  const pad = grid.pad ? `,pad=${grid.w}:${grid.pad}:0:-1:white` : ''; // pad: 横長のコマを白地で補う高さ
  return `crop=${grid.w}:${grid.h}:${Math.round(x)}:${Math.round(y)}${pad}`;
};
const tilesOf = (id, media) => [...new Set(readJson('data/skills.json', []).flatMap((s) => s.examples)
  .filter((e) => e.post === id && (e.media ?? 0) === media && e.tile).map((e) => e.tile))];

const jobs = readdirSync(root + 'data/posts').flatMap((f) => {
  const post = readJson('data/posts/' + f);
  const c = curation[post.id] ?? {};
  return sources(post, c.quote).flatMap(({ post: p, media }) => media.map((m, n) => ({ key: `${p.id}-${n}`, m,
    start: p === post ? c.clipStart ?? 0 : 0, grid: curation[p.id]?.grid, tiles: tilesOf(p.id, n) })));
});
const failed = [];
const x264 = ['-an', '-c:v', 'libx264', '-crf', '27', '-maxrate', '450k', '-bufsize', '900k', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
const posterOf = (clip, file) => ff(['-i', clip, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '80'], file);
const work = async ({ key, m, start, grid, tiles }) => {
  for (const t of tiles) {
    const base = `${out}${key}-t${t}`;
    if (m.type === 'photo') {
      if (existsSync(base + '.webp')) continue;
      await download(m.url, `${cache}${key}.img`);
      await ff(['-i', `${cache}${key}.img`, '-vf', cropOf(grid, t), '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86'], base + '.webp');
    } else {
      if (existsSync(base + '.mp4') && existsSync(base + '.webp')) continue;
      await download(m.url, `${cache}${key}-hi.mp4`); // コマは小さいので最高画質から切る
      await ff(['-i', `${cache}${key}-hi.mp4`, '-vf', `${cropOf(grid, t)},scale=480:-2:flags=lanczos,fps=24`, ...x264], base + '.mp4');
      await posterOf(base + '.mp4', base + '.webp');
    }
  }
  if (m.type === 'photo') {
    const src = `${cache}${key}.img`;
    await download(m.url, src);
    for (const [suffix, w] of [['', 1400], ['-s', 640]]) {
      const file = `${out}${key}${suffix}.webp`;
      if (!existsSync(file))
        await ff(['-i', src, '-vf', `scale='min(${w},iw)':-2`, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82'], file);
    }
    return;
  }
  const src = `${cache}${key}.mp4`;
  const clip = `${out}${key}.mp4`;
  const poster = `${out}${key}.webp`;
  if (existsSync(clip) && existsSync(poster)) return;
  await download(pickMp4(m), src);
  const vf = 'scale=480:-2:flags=lanczos';
  await ff(['-ss', String(start), '-t', String(CLIP_SEC), '-i', src, '-vf', `${vf},fps=24`, ...x264], clip);
  await posterOf(clip, poster);
};
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let j; (j = jobs.shift()); )
    await work(j).then(() => console.log('ok ', j.key), (e) => { failed.push(j.key); console.error('NG ', j.key, e.message); });
}));
if (failed.length) { console.error('失敗: ' + failed.join(', ')); process.exitCode = 1; }
