import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const root = new URL('..', import.meta.url).pathname;
export const readJson = (p, fallback) =>
  existsSync(root + p) ? JSON.parse(readFileSync(root + p, 'utf8')) : fallback;
export const writeJson = (p, v) => {
  mkdirSync(dirname(root + p), { recursive: true });
  writeFileSync(root + p, JSON.stringify(v, null, 2) + '\n');
};
export const parseUrl = (url) => {
  const m = url.match(/^https:\/\/(?:x|twitter)\.com\/(\w+)\/status\/(\d+)/);
  if (!m) throw new Error(`投稿URLとして読めません: ${url}`);
  return { user: m[1], id: m[2] };
};
export const bookmarks = () => readJson('data/bookmarks.json').map((b) => ({ ...b, ...parseUrl(b.url) }));
