// data/ を検証して docs/data.json を作る。根拠のない引用・未定義タグ・欠けたメディアはエラーにする。
import { existsSync } from 'node:fs';
import { bookmarks, readJson, writeJson, root, sources } from './lib.mjs';
import { pickMp4 } from './media-url.mjs';

const axes = readJson('data/tags.json');
const known = new Set(axes.flatMap((a) => a.tags));
const curation = readJson('data/curation.json', {});
const skills = readJson('data/skills.json');
const errors = [];
const squash = (s) => s.replace(/\s+/g, '');

const posts = {};
const missing = new Set(readJson('data/fetch-log.json', []).filter((l) => l.result === 'unavailable').map((l) => l.id));
const pending = [];
const mediaOf = (id, list) => list.map((m, i) => {
  const base = `media/${id}-${i}`;
  return m.type === 'photo'
    ? { type: 'photo', thumb: `${base}-s.webp`, full: `${base}.webp`, w: m.width, h: m.height }
    : { type: 'video', poster: `${base}.webp`, clip: `${base}.mp4`, full: pickMp4(m), w: m.width, h: m.height };
});
const entry = (t, title, url, media) => ({
  title, url, text: t.text, author: t.author.name, handle: t.author.screen_name,
  date: new Date(t.created_timestamp * 1000).toISOString().slice(0, 10), media: mediaOf(t.id, media),
});
const articles = {}; // 記事のコードブロック（指示文）
const quoted = {}; // 投稿 → 引用元
for (const b of bookmarks()) {
  const t = readJson(`data/posts/${b.id}.json`);
  if (!t) {
    // 削除・非公開で取れないものは、タイトルと元URLだけのカードにする
    if (missing.has(b.id)) posts[b.id] = { title: b.title, url: b.url, text: '', author: b.user, handle: b.user, media: [], missing: true };
    else pending.push(b.id);
    continue;
  }
  articles[b.id] = Object.values(t.article?.content?.entityMap ?? {}).map((e) => (e.value ?? e).data?.markdown ?? '').join('\n');
  const [own, quote] = sources(t, curation[b.id]?.quote);
  posts[b.id] = entry(t, b.title, b.url, own.media);
  if (quote) { posts[quote.post.id] ??= entry(quote.post, '引用元の投稿', quote.post.url, quote.media); quoted[b.id] = quote.post.id; }
}

const example = ({ post, media = 0, tile }, where) => {
  const m = posts[post]?.media[media];
  if (!m) { errors.push(`${where}: 投稿 ${post} のメディア ${media} がない`); return null; }
  if (!tile) return { post, media, kind: m.type, fit: m.w < m.h ? 'crop-top' : m.type === 'photo' ? 'fit-all' : '', poster: m.poster ?? m.thumb, clip: m.clip };
  const base = `media/${post}-${media}-t${tile}`;
  return { post, media, tile, kind: m.type, fit: m.type === 'photo' ? 'fit-all' : '', poster: base + '.webp', clip: m.type === 'video' ? base + '.mp4' : undefined };
};
const checkTags = (tags, where) => tags.forEach((t) => known.has(t) || errors.push(`${where}: 未定義のタグ「${t}」`));

const items = skills.map((s) => {
  checkTags(s.tags, s.name);
  for (const p of s.prompts) {
    if (!posts[p.post]) errors.push(`${s.name}: 出典の投稿 ${p.post} がない`);
    else if (p.from === '本文' && !squash(posts[p.post].text).includes(squash(p.text)))
      errors.push(`${s.name}: 本文に存在しない引用「${p.text}」`);
    else if (p.from === '記事' && !squash(articles[p.post] ?? '').includes(squash(p.text)))
      errors.push(`${s.name}: 記事に存在しない引用「${p.text.slice(0, 40)}」`);
    else if (!['本文', '記事', '画像'].includes(p.from)) errors.push(`${s.name}: from は 本文・記事・画像 のどれか`);
  }
  // install = Skillの導入が必要なもの。タグ「Skill」と必ず一致させ、文言は本文と照合する
  if (!!s.install !== s.tags.includes('Skill')) errors.push(`${s.name}: install とタグ「Skill」が食い違っている`);
  if (s.install) for (const q of [s.install.repo, s.install.command, s.install.then, s.install.without])
    if (q && !squash((posts[s.install.post]?.text ?? '') + articles[s.install.post]).includes(squash(q))) errors.push(`${s.name}: 本文に存在しない導入情報「${q}」`);
  return { ...s, type: 'skill', examples: s.examples.map((e) => example(e, s.name)).filter(Boolean) };
});

// スキルに束ねていない投稿は、未抽出のまま1枚のカードとして出す。
// 一部しか抽出していない投稿は curation.json に keep: true を付け、束ねた後も元のカードを残す
const used = new Set(skills.flatMap((s) => s.examples.map((e) => e.post)));
for (const { id } of bookmarks()) {
  const p = posts[id];
  if (!p || (used.has(id) && !curation[id]?.keep)) continue;
  const tags = curation[id]?.tags ?? [];
  checkTags(tags, p.title);
  if (!tags.length) errors.push(`${p.title}: タグがない (data/curation.json)`);
  const from = [id, quoted[id]].filter(Boolean);
  items.push({ id, name: p.title, type: 'post', tags, prompts: [],
    skills: skills.filter((s) => s.examples.some((e) => from.includes(e.post))).length,
    examples: from.flatMap((post) => posts[post].media.map((_, media) => example({ post, media }, p.title))) });
}
const ids = items.map((i) => i.id);
ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => errors.push(`idが重複: ${id}`));
for (const e of items.flatMap((i) => i.examples))
  for (const f of [e.poster, e.clip]) if (f && !existsSync(`${root}docs/${f}`)) errors.push(`ファイルがない: ${f}（npm run media）`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
writeJson('docs/data.json', { axes, posts, items });
const n = bookmarks().length;
console.log(`カード ${items.length}（スキル ${skills.length} / 投稿 ${items.length - skills.length}）、ブックマーク ${n}: 取得済み ${n - missing.size - pending.length}、取得不可 ${missing.size}、未取得 ${pending.length}`);
