// data/ を検証して site/data.json を作る。根拠のない引用・未定義タグ・欠けたメディアはエラーにする。
import { existsSync } from 'node:fs';
import { bookmarks, readJson, writeJson, root } from './lib.mjs';
import { pickMp4 } from './media-url.mjs';

const axes = readJson('data/tags.json');
const known = new Set(axes.flatMap((a) => a.tags));
const curation = readJson('data/curation.json', {});
const skills = readJson('data/skills.json');
const errors = [];
const squash = (s) => s.replace(/\s+/g, '');

const posts = {};
const pending = [];
for (const b of bookmarks()) {
  const t = readJson(`data/posts/${b.id}.json`);
  if (!t) { pending.push(b.id); continue; }
  posts[b.id] = {
    title: b.title, url: b.url, text: t.text,
    author: t.author.name, handle: t.author.screen_name,
    date: new Date(t.created_timestamp * 1000).toISOString().slice(0, 10),
    media: (t.media?.all ?? []).map((m, i) => {
      const base = `media/${b.id}-${i}`;
      return m.type === 'photo'
        ? { type: 'photo', thumb: `${base}-s.webp`, full: `${base}.webp`, w: m.width, h: m.height }
        : { type: 'video', poster: `${base}.webp`, clip: `${base}.mp4`, full: pickMp4(m), w: m.width, h: m.height };
    }),
  };
}

const example = ({ post, media = 0, tile }, where) => {
  const m = posts[post]?.media[media];
  if (!m) { errors.push(`${where}: 投稿 ${post} のメディア ${media} がない`); return null; }
  if (!tile) return { post, media, kind: m.type, poster: m.poster ?? m.thumb, clip: m.clip };
  const base = `media/${post}-${media}-t${tile}`;
  return { post, media, tile, kind: m.type, poster: base + '.webp', clip: m.type === 'video' ? base + '.mp4' : undefined };
};
const checkTags = (tags, where) => tags.forEach((t) => known.has(t) || errors.push(`${where}: 未定義のタグ「${t}」`));

const items = skills.map((s) => {
  checkTags(s.tags, s.name);
  for (const p of s.prompts) {
    if (!posts[p.post]) errors.push(`${s.name}: 出典の投稿 ${p.post} がない`);
    else if (p.from === '本文' && !squash(posts[p.post].text).includes(squash(p.text)))
      errors.push(`${s.name}: 本文に存在しない引用「${p.text}」`);
    else if (!['本文', '画像'].includes(p.from)) errors.push(`${s.name}: from は 本文 か 画像`);
  }
  // install = Skillの導入が必要なもの。タグ「AIスキル」と必ず一致させ、文言は本文と照合する
  if (!!s.install !== s.tags.includes('AIスキル')) errors.push(`${s.name}: install とタグ「AIスキル」が食い違っている`);
  if (s.install) for (const q of [s.install.repo, s.install.then, s.install.without])
    if (q && !squash(posts[s.install.post]?.text ?? '').includes(squash(q))) errors.push(`${s.name}: 本文に存在しない導入情報「${q}」`);
  return { ...s, type: 'skill', examples: s.examples.map((e) => example(e, s.name)).filter(Boolean) };
});

// どのスキルにも束ねられていない投稿は、スキル未抽出のまま1枚のカードとして出す
const used = new Set(skills.flatMap((s) => s.examples.map((e) => e.post)));
for (const [id, p] of Object.entries(posts)) {
  if (used.has(id)) continue;
  const tags = curation[id]?.tags ?? [];
  checkTags(tags, p.title);
  if (!tags.length) errors.push(`${p.title}: タグがない (data/curation.json)`);
  items.push({ id, name: p.title, type: 'post', tags, prompts: [],
    examples: p.media.map((_, media) => example({ post: id, media }, p.title)) });
}
const ids = items.map((i) => i.id);
ids.filter((id, i) => ids.indexOf(id) !== i).forEach((id) => errors.push(`idが重複: ${id}`));
for (const e of items.flatMap((i) => i.examples))
  for (const f of [e.poster, e.clip]) if (f && !existsSync(`${root}site/${f}`)) errors.push(`ファイルがない: ${f}（npm run media）`);

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
writeJson('site/data.json', { axes, posts, items });
console.log(`カード ${items.length}（スキル ${skills.length} / 未抽出の投稿 ${items.length - skills.length}）、投稿 ${Object.keys(posts).length}、未取得 ${pending.length}`);
