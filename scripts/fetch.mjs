// fxtwitter から投稿を直列取得して data/posts/<id>.json に保存する。
//   node scripts/fetch.mjs <id> <id> ...   指定分だけ
//   node scripts/fetch.mjs --all           未取得をすべて
// 403 / 429 / 通信エラーが出たら即停止し、data/fetch-log.json に記録する（再試行しない）。
import { existsSync } from 'node:fs';
import { bookmarks, readJson, writeJson, root } from './lib.mjs';

const INTERVAL_MS = 4000;
const args = process.argv.slice(2);
const all = args.includes('--all');
if (!all && !args.length) {
  console.error('取得するIDか --all を指定してください');
  process.exit(1);
}
const unknown = args.filter((a) => a !== '--all' && !bookmarks().some((b) => b.id === a));
if (unknown.length) {
  console.error('data/bookmarks.json にないID: ' + unknown.join(', '));
  process.exit(1);
}
const targets = bookmarks().filter(
  (b) => (all || args.includes(b.id)) && !existsSync(`${root}data/posts/${b.id}.json`),
);
const log = readJson('data/fetch-log.json', []);
const record = (e) => {
  log.push({ at: new Date().toISOString(), ...e });
  writeJson('data/fetch-log.json', log);
};

console.log(`対象 ${targets.length} 件`);
for (const [i, b] of targets.entries()) {
  if (i) await new Promise((r) => setTimeout(r, INTERVAL_MS));
  let status = 0, body;
  try {
    const res = await fetch(`https://api.fxtwitter.com/${b.user}/status/${b.id}`, {
      headers: { 'user-agent': 'marble-shelf/0.1' },
      signal: AbortSignal.timeout(30000),
    });
    status = res.status;
    body = await res.json().catch(() => null);
  } catch (e) {
    record({ id: b.id, result: 'stopped', reason: String(e.cause ?? e) });
    console.error(`停止: ${b.id} 通信エラー ${e.cause ?? e}`);
    process.exit(2);
  }
  // HTTP 200 でも本文の code に実際の状態が入ることがある
  const code = status === 200 ? (body?.code ?? 0) : status;
  if (code === 200 && body.tweet) {
    writeJson(`data/posts/${b.id}.json`, body.tweet);
    record({ id: b.id, result: 'ok' });
    console.log(`ok   ${b.id} ${b.title}`);
  } else if (code === 404 || code === 401) {
    // 削除・非公開は投稿ごとの問題なので記録して次へ
    record({ id: b.id, result: 'unavailable', code, reason: body?.message ?? '' });
    console.log(`なし ${b.id} ${code}`);
  } else {
    record({ id: b.id, result: 'stopped', code, reason: body?.message ?? '' });
    console.error(`停止: ${b.id} HTTP ${code}`);
    process.exit(2);
  }
}
