const data = window.MARBLE_DATA ?? await fetch('data.json').then((r) => r.json());
const { axes, posts, items } = data;
const byId = new Map(items.map((i) => [i.id, i]));
const axisOf = new Map(axes.flatMap((a) => a.tags.map((t) => [t, a.id])));
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app'), viewer = $('#viewer'), qInput = $('#q');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const norm = (s) => s.normalize('NFKC').toLowerCase();
const haystack = new Map(items.map((i) => [i.id, norm([
  i.name, ...i.tags, ...i.prompts.map((p) => p.text),
  ...i.examples.flatMap((e) => [posts[e.post].title, posts[e.post].author, posts[e.post].handle]),
].join('\n'))]));

/* ---- 状態はURLに置く:  #/?t=タグ,タグ&q=語   #/s/<id>  ---- */
let state = { tags: [], q: '' };
let listScroll = 0;
const listHash = ({ tags, q }) => {
  const p = new URLSearchParams();
  if (tags.length) p.set('t', tags.join(','));
  if (q) p.set('q', q);
  return '#/' + (p.size ? '?' + p : '');
};
const parse = () => {
  const [path, query = ''] = location.hash.slice(1).split('?');
  const p = new URLSearchParams(query);
  return {
    id: path.startsWith('/s/') ? decodeURIComponent(path.slice(3)) : null,
    tags: (p.get('t') ?? '').split(',').filter((t) => axisOf.has(t)),
    q: p.get('q') ?? '',
  };
};

/* 同じ軸の中は「どれか」、軸どうしは「かつ」 */
const match = (item, tags, q) => {
  const byAxis = Map.groupBy ? Map.groupBy(tags, (t) => axisOf.get(t)) : group(tags);
  for (const set of byAxis.values()) if (!set.some((t) => item.tags.includes(t))) return false;
  return norm(q).split(/\s+/).every((w) => haystack.get(item.id).includes(w));
};
const group = (tags) => {
  const m = new Map();
  for (const t of tags) m.set(axisOf.get(t), [...(m.get(axisOf.get(t)) ?? []), t]);
  return m;
};
const search = (tags, q) => items.filter((i) => match(i, tags, q));

/* ---- 部品 ---- */
const shot = (e) => `<img class="${e.kind === 'photo' ? 'fit' : ''}" src="${e.poster}" alt="" loading="lazy">` +
  (e.clip ? `<video data-src="${e.clip}" muted loop playsinline preload="none" tabindex="-1" aria-hidden="true"></video>` : '');
const source = (id) => `<a class="src" href="${esc(posts[id].url)}" target="_blank" rel="noopener noreferrer" title="${esc(posts[id].author)}（@${esc(posts[id].handle)}）の元投稿をXで開く">@${esc(posts[id].handle)} の元投稿 ↗</a>`;
const copyBtn = (id, n) => `<button class="copy" type="button" data-copy="${esc(id)}" data-n="${n}">コピー</button>`;

const card = (i) => `<article class="card ${i.type}" data-id="${esc(i.id)}">
  <div class="frame"><div class="shot">${shot(i.examples[0])}</div>${i.examples.length > 1 ? `<div class="picks" role="group" aria-label="デザイン例 ${i.examples.length}件">${i.examples.map((e, n) =>
    `<button type="button" data-pick="${n}" aria-pressed="${n === 0}" aria-label="例${n + 1}：@${esc(posts[e.post].handle)}"><img src="${e.poster}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>
  <div class="body">
    <h2><a href="#/s/${encodeURIComponent(i.id)}">${esc(i.name)}</a></h2>
    ${i.prompts.length ? `<p class="say">「${esc(i.prompts[0].text)}」</p>`
      : `<p class="none">${i.type === 'post' ? 'スキル・プロンプト未抽出' : 'プロンプト未抽出'}</p>`}
    <div class="foot"><span class="src-slot" style="display:contents">${source(i.examples[0].post)}</span>${i.prompts.length ? copyBtn(i.id, 0) : ''}</div>
  </div>
</article>`;

/* ---- 一覧 ---- */
const renderFilters = () => axes.map((a) => `<fieldset class="axis"><legend>${esc(a.label)}</legend><div class="tags">${a.tags.map((t) => {
  const on = state.tags.includes(t);
  // その軸でこのタグだけを選んだときの件数
  const n = search([...state.tags.filter((x) => axisOf.get(x) !== a.id), t], state.q).length;
  return `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="${on}" ${n || on ? '' : 'disabled'}>${esc(t)}<small>${n}</small></button>`;
}).join('')}</div></fieldset>`).join('');

const renderList = () => {
  if (!$('.browse')) {
    app.innerHTML = `<div class="browse"><details class="filters" aria-label="絞り込み"><summary></summary><div class="axes"></div></details>
      <section class="results"><div class="bar"></div><div class="grid"></div></section></div>`;
    $('.filters').open = !narrow.matches;
  }
  const found = search(state.tags, state.q);
  const focused = document.activeElement?.closest?.('.axes [data-tag]')?.dataset.tag;
  $('.filters summary').textContent = state.tags.length ? `カテゴリで絞る（${state.tags.length}件選択中）` : 'カテゴリで絞る';
  $('.axes').innerHTML = renderFilters();
  if (focused) $(`.axes [data-tag="${CSS.escape(focused)}"]`)?.focus();
  $('.bar').innerHTML = `<h1>${found.length === items.length ? `すべて ${items.length}件` : `${found.length}件 / ${items.length}件`}</h1>` +
    state.tags.map((t) => `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="true" aria-label="${esc(t)} を外す">${esc(t)}</button>`).join('') +
    (state.tags.length || state.q ? '<button class="clear" type="button">条件をすべて外す</button>' : '');
  $('.grid').innerHTML = found.map(card).join('') ||
    '<p class="empty">この組み合わせに合うものはありません。条件を1つ外してみてください。</p>';
  document.title = 'marble-shelf';
  watch();
};

/* ---- 詳細 ---- */
const need = ({ install: k, prompts }) => k ? `<div class="need"><h3>${k.without ? 'Skillを導入して使うのが基本です' : 'Skillの導入が必要です'}</h3>
    <p>下の文は導入用です。AIに送ると、次のSkillが入ります。<br><a href="${esc(k.repo)}" target="_blank" rel="noopener noreferrer">${esc(k.repo.replace('https://github.com/', ''))} ↗</a></p>
    ${k.then ? `<p>導入した後の頼み方：「${esc(k.then)}」</p>` : ''}
    ${k.without ? `<p>導入しない場合：${esc(k.without)}</p>` : ''}</div>`
  : prompts.length ? '<p class="plain">Skillの導入は不要です。コピーしてそのままAIに渡せます。</p>' : '';
const renderSkill = (i) => {
  const from = [...new Set([...i.examples.map((e) => e.post), ...i.prompts.map((p) => p.post)])];
  const kin = items.filter((x) => x !== i && x.examples.some((e) => from.includes(e.post)));
  app.innerHTML = `<article class="page ${i.type}">
    <a class="back" href="${esc(listHash(state))}">← 一覧に戻る</a>
    <h1>${esc(i.name)}</h1>
    <div class="tags">${i.tags.map((t) => `<a class="tag" href="${esc(listHash({ tags: [t], q: '' }))}">${esc(t)}</a>`).join('')}</div>
    <div class="split">
      <section class="prompts"><h2>${i.install ? '導入用プロンプト' : 'プロンプト'}</h2>${need(i)}${i.prompts.length ? `<ul class="slab">${i.prompts.map((p, n) => `<li>
        <blockquote>${esc(p.text)}</blockquote>
        <div class="foot">${source(p.post)}<span class="none">${p.from === '本文' ? '本文より' : '画像より'}</span>${copyBtn(i.id, n)}</div></li>`).join('')}</ul>`
      : `<p class="unread">未抽出です。元投稿に根拠のある指示文を確認できるまで、空けたままにしています。</p>`}</section>
      <section><h2>デザイン例 ${i.examples.length}件</h2><div class="gallery">${i.examples.map((e, n) => `<figure>
        <button class="shot" type="button" data-view="${n}" aria-label="例${n + 1}の元のサンプルを大きく見る">${shot(e)}</button>
        <figcaption><p>${esc(posts[e.post].title)}</p>${source(e.post)}</figcaption></figure>`).join('')}</div></section>
    </div>
    <section class="more"><h2>元投稿の本文</h2>${from.map((id) => `<details><summary>${esc(posts[id].author)}（@${esc(posts[id].handle)}）${posts[id].date}</summary><p>${esc(posts[id].text)}</p></details>`).join('')}</section>
    ${kin.length ? `<section class="more"><h2>同じ投稿から見つかったもの</h2><div class="tags">${kin.map((k) => `<a class="tag" href="#/s/${encodeURIComponent(k.id)}">${esc(k.name)}</a>`).join('')}</div></section>` : ''}
  </article>`;
  document.title = `${i.name} | marble-shelf`;
  watch();
};

const openViewer = (e) => {
  const p = posts[e.post], m = p.media[e.media];
  viewer.innerHTML = `<div class="stage">${m.type === 'photo' ? `<img src="${m.full}" alt="${esc(p.title)}">`
    : `<video src="${esc(m.full)}" poster="${m.poster}" controls autoplay loop playsinline></video>`}</div>
    <div class="foot">${source(e.post)}<button class="quiet" type="button" data-close>閉じる</button></div>`;
  const v = $('video', viewer);
  // 元動画が読めないときは手元の短いクリップを見せる
  v?.addEventListener('error', () => { if (v.getAttribute('src') !== m.clip) v.src = m.clip; });
  viewer.showModal();
};
viewer.addEventListener('close', () => { viewer.innerHTML = ''; });
viewer.addEventListener('click', (ev) => { if (ev.target === viewer || ev.target.closest('[data-close]')) viewer.close(); });

/* ---- 再生: 見えているものだけ読み込んで動かす ---- */
const narrow = matchMedia('(max-width: 860px)');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches; // OSで動きを減らす設定なら静止画のまま
const visible = new Set();
const play = (v) => {
  if (!v.src) { v.src = v.dataset.src; v.addEventListener('playing', () => v.classList.add('on'), { once: true }); }
  v.play().catch(() => {});
};
const io = new IntersectionObserver((entries) => {
  for (const { target: v, isIntersecting } of entries) {
    if (isIntersecting) { visible.add(v); if (!still) play(v); }
    else { visible.delete(v); v.pause(); }
  }
}, { threshold: 0.25 });
const watch = () => {
  io.disconnect(); visible.clear();
  app.querySelectorAll('.shot video').forEach((v) => io.observe(v));
};
document.addEventListener('visibilitychange', () => visible.forEach((v) => (document.hidden || still ? v.pause() : play(v))));

/* ---- 配色 ---- */
const themeBtn = $('#theme'), html = document.documentElement;
const setTheme = (t) => {
  html.dataset.theme = t;
  const next = t === 'dark' ? 'ライト' : 'ダーク';
  $('span', themeBtn).textContent = next;
  themeBtn.setAttribute('aria-label', `${next}モードに切り替える`);
};
themeBtn.addEventListener('click', () => {
  setTheme(html.dataset.theme === 'dark' ? 'light' : 'dark');
  try { localStorage.setItem('theme', html.dataset.theme); } catch {}
});
setTheme(html.dataset.theme);

/* ---- 操作 ---- */
const pick = (btn) => {
  const el = btn.closest('.card'), e = byId.get(el.dataset.id).examples[btn.dataset.pick];
  if (btn.getAttribute('aria-pressed') === 'true') return;
  el.querySelectorAll('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', b === btn));
  const old = $('.shot video', el);
  if (old) { io.unobserve(old); visible.delete(old); }
  $('.shot', el).innerHTML = shot(e);
  $('.src-slot', el).innerHTML = source(e.post); // 表示中の例の作者に合わせる
  const v = $('.shot video', el);
  if (v) io.observe(v);
};
const copy = async (btn) => {
  const text = byId.get(btn.dataset.copy).prompts[btn.dataset.n].text;
  let ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (!ok) {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  btn.textContent = ok ? 'コピー済み' : 'コピー失敗';
  btn.classList.toggle('done', ok);
  $('#live').textContent = ok ? 'プロンプトをコピーしました' : 'コピーできませんでした';
  setTimeout(() => { btn.textContent = 'コピー'; btn.classList.remove('done'); }, 1600);
};
const toggle = (t) => {
  const tags = state.tags.includes(t) ? state.tags.filter((x) => x !== t) : [...state.tags, t];
  location.hash = listHash({ ...state, tags });
};
app.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.tag) toggle(b.dataset.tag);
  else if (b.dataset.copy) copy(b);
  else if (b.dataset.pick) pick(b);
  else if (b.dataset.view) openViewer(byId.get(parse().id).examples[b.dataset.view]);
  else if (b.matches('.clear')) location.hash = '#/';
});
app.addEventListener('pointerover', (ev) => {
  const b = ev.pointerType === 'mouse' && ev.target.closest('[data-pick]');
  if (b) pick(b);
});
qInput.addEventListener('input', () => {
  const tags = parse().id ? [] : state.tags;
  history.replaceState(null, '', listHash({ tags, q: qInput.value.trim() }));
  route();
});

let shown; // 直前に表示していた画面
const route = () => {
  const next = parse();
  if (viewer.open) viewer.close();
  if (next.id && byId.has(next.id)) {
    if (shown === 'list') listScroll = lastY;
    shown = 'skill';
    qInput.value = '';
    renderSkill(byId.get(next.id));
    scrollTo(0, 0);
    return;
  }
  const same = next.q === state.q && String(next.tags) === String(state.tags);
  state = { tags: next.tags, q: next.q };
  if (qInput.value.trim() !== state.q) qInput.value = state.q;
  renderList();
  if (shown === 'skill') scrollTo(0, same ? listScroll : 0);
  shown = 'list';
};
let lastY = 0;
addEventListener('scroll', () => { if (shown === 'list') lastY = scrollY; }, { passive: true });
addEventListener('hashchange', route);
narrow.addEventListener('change', () => { const f = $('.filters'); if (f) f.open = !narrow.matches; });
history.scrollRestoration = 'manual';
route();
