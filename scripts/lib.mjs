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

// 投稿と、その見本の持ち主。curation の quote: true なら引用元も（引用元の作者のものとして）含める。
// 本文にメディアがない記事投稿は、記事の表紙を見本にする。
export const sources = (post, quote) => {
  const cover = post.article?.cover_media?.media_info;
  const own = post.media?.all ?? (cover ? [{ type: 'photo', url: cover.original_img_url, width: cover.original_img_width, height: cover.original_img_height }] : []);
  return [{ post, media: own }, ...(quote && post.quote ? [{ post: post.quote, media: post.quote.media?.all ?? [] }] : [])];
};
