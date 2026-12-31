// 確認用: 画像・クリップまで埋め込んだ1枚のHTMLを preview/ に作る（公開用ではない）
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readJson, root } from './lib.mjs';

const site = (f) => readFileSync(root + 'site/' + f);
const mime = { webp: 'image/webp', mp4: 'video/mp4' };
const uri = (f) => `data:${mime[f.split('.').pop()]};base64,${site(f).toString('base64')}`;
const files = {};
const data = JSON.stringify(readJson('site/data.json'), (k, v) => {
  if (typeof v !== 'string' || !v.startsWith('media/')) return v;
  files[v] ??= uri(v);
  return v;
});
const safe = (s) => s.replace(/</g, '\\u003c');
// 同じファイルを何度も埋め込まないよう、表を別に持って起動時に差し替える
const boot = `const F=${JSON.stringify(files)};window.MARBLE_DATA=JSON.parse(${JSON.stringify(safe(data))},(k,v)=>F[v]??v);`;
const html = site('index.html').toString()
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${site('style.css').toString().replace('url(marble.webp)', () => `url(${uri('marble.webp')})`)}</style>`)
  .replace('<script type="module" src="app.js"></script>', () => `<script>${boot}</script>\n<script type="module">${site('app.js')}</script>`);
mkdirSync(root + 'preview', { recursive: true });
writeFileSync(root + 'preview/marble-shelf-preview.html', html);
console.log(`preview/marble-shelf-preview.html ${(html.length / 1e6).toFixed(1)}MB`);
