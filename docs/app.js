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
const icon = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  copy: icon('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5.5 15H5a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 5 3.5h8.5A1.5 1.5 0 0 1 15 5v.5"/>'),
  check: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  back: icon('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  filter: icon('<path d="M4 7h16M7 12h10M10 17h4"/>'),
  skill: icon('<path d="M10 4.5a2 2 0 0 1 4 0V6h4v4h1.5a2 2 0 0 1 0 4H18v5H5v-5h1.5a2 2 0 0 0 0-4H5V6h5Z"/>'),
  image: icon('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.5"/><path d="m5 18 5-4.5 3 2.5 3-3 4.5 4"/>'),
};
const shot = (e, id) => !e ? `<p class="blank">${posts[id].missing ? '元投稿を取得できません' : 'サンプルなし'}</p>` : `<img class="${e.fit}" src="${e.poster}" alt="" loading="lazy">` +
  (e.clip ? `<video class="${e.fit}" data-src="${e.clip}" muted loop playsinline preload="none" tabindex="-1" aria-hidden="true"></video>` : '');
const source = (id) => `<a class="src" href="${esc(posts[id].url)}" target="_blank" rel="noopener noreferrer" title="${esc(posts[id].author)}" aria-label="@${esc(posts[id].handle)} の元投稿をXで開く">@${esc(posts[id].handle)} <span aria-hidden="true">↗</span></a>`;
const copyBtn = (text, name) => `<button class="copy" type="button" data-copy="${esc(text)}" aria-label="${esc(name)}をコピー" title="コピー">${I.copy}</button>`;
const skillName = (k) => k.name ?? repoName(k.repo);
const repoName = (url) => url.replace('https://github.com/', '');

const gist = (i) => i.install ? `<p class="needs">${I.skill}<b>Skill</b> ${esc(skillName(i.install))}</p>`
  : i.prompts.length ? `<p class="say">「${esc(i.prompts[0].text)}」</p>` : `<p class="none">${i.skills ? `${i.skills}件のスキルを抽出済み` : 'プロンプト未抽出'}</p>`;
const PICKS = 4;
const card = (i) => `<article class="card ${i.type}" data-id="${esc(i.id)}">
  <div class="shot">${shot(i.examples[0], i.id)}</div>
  <div class="body">
    <div class="name"><h2><a href="#/s/${encodeURIComponent(i.id)}">${esc(i.name)}</a></h2>
    ${i.examples.length > 1 ? `<div class="picks" role="group" aria-label="デザイン例 ${i.examples.length}件">${i.examples.slice(0, PICKS).map((e, n) =>
    `<button type="button" data-pick="${n}" aria-pressed="${n === 0}" aria-label="例${n + 1}：@${esc(posts[e.post].handle)}"><img src="${e.poster}" alt="" loading="lazy"></button>`).join('')}${i.examples.length > PICKS ? `<span>+${i.examples.length - PICKS}</span>` : ''}</div>` : ''}</div>
    ${gist(i)}
    <div class="foot"><span class="src-slot">${source(i.examples[0]?.post ?? i.id)}</span>${i.prompts.length ? copyBtn(i.prompts[0].text, i.install?.repo ? '導入用プロンプト' : 'プロンプト') : ''}</div>
  </div>
</article>`;

/* ---- 一覧 ---- */
const renderFilters = () => axes.map((a) => `<fieldset class="axis"><legend>${esc(a.label)}</legend><div class="tags">${a.tags.map((t) => {
  const on = state.tags.includes(t);
  // その軸でこのタグだけを選んだときの件数
  const n = search([...state.tags.filter((x) => axisOf.get(x) !== a.id), t], state.q).length;
  return `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="${on}" ${n || on ? '' : 'disabled'}><span>${esc(t)}</span><small>${n || ''}</small></button>`;
}).join('')}</div></fieldset>`).join('');

const renderList = () => {
  if (!$('.browse')) {
    app.innerHTML = `<div class="browse"><details class="filters" aria-label="絞り込み"><summary></summary><div class="sheet"><div class="axes"></div><button class="done-btn" type="button"></button></div></details>
      <section class="results"><div class="bar"></div><div class="grid"></div></section></div>`;
    $('.filters').open = !narrow.matches;
  }
  const found = search(state.tags, state.q);
  const focused = document.activeElement?.closest?.('.axes [data-tag]')?.dataset.tag;
  $('.filters summary').innerHTML = `${I.filter}<span class="sr">絞り込み</span>${state.tags.length ? `<b>${state.tags.length}</b>` : ''}`;
  $('.done-btn').textContent = `${found.length}件を見る`;
  $('.axes').innerHTML = renderFilters();
  if (focused) $(`.axes [data-tag="${CSS.escape(focused)}"]`)?.focus();
  const active = state.tags.length || state.q;
  $('.bar').innerHTML = `<h1>${found.length}<small>${found.length === items.length ? '件' : ` / ${items.length}件`}</small></h1>` +
    state.tags.map((t) => `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="true" aria-label="${esc(t)} を外す">${esc(t)}</button>`).join('') +
    (active && found.length ? '<button class="clear" type="button">クリア</button>' : '');
  $('.grid').innerHTML = found.map(card).join('') ||
    '<div class="empty"><p>見つかりません</p><button class="clear" type="button">条件をクリア</button></div>';
  document.title = 'marble-shelf';
  watch();
};

/* ---- 詳細 ---- */
const prompt = (p) => `<blockquote${p.text.length > 300 ? ' tabindex="0"' : ''}>${esc(p.text)}</blockquote>
  <div class="foot">${source(p.post)}${p.from === '画像' ? `<span class="from" role="img" aria-label="画像から書き起こし" title="画像から書き起こし">${I.image}</span>` : ''}${copyBtn(p.text, 'プロンプト')}</div>`;
const slab = ({ install: k, prompts }) => {
  if (!prompts.length) return '<p class="unread">プロンプト未抽出</p>';
  if (!k) return `<ul class="slab">${prompts.map((p) => `<li>${p.label ? `<h3>${esc(p.label)}</h3>` : ''}${prompt(p)}</li>`).join('')}</ul>`;
  // Skillの導入が必要なもの: 導入 → 頼む の手順で見せる
  return `<div class="slab"><div class="skill-head">${I.skill}<p><b>${k.without ? 'Skillを導入して使う' : 'Skillの導入が必要'}</b>${k.repo ? `<a href="${esc(k.repo)}" target="_blank" rel="noopener noreferrer">${esc(repoName(k.repo))} ↗</a>` : esc(k.name)}</p></div>
    <ol>${k.command ? `<li><h3>導入</h3>${prompt({ text: k.command, post: k.post })}</li>` : ''}${prompts.map((p) => `<li><h3>${esc(p.label ?? '導入')}</h3>${prompt(p)}</li>`).join('')}
    ${k.then ? `<li><h3>頼む</h3><blockquote>${esc(k.then)}</blockquote><div class="foot">${source(k.post)}${copyBtn(k.then, '頼み方')}</div></li>` : ''}</ol>
    ${k.without ? `<div class="alt"><b>導入しない場合</b><p>${esc(k.without)}</p></div>` : ''}</div>`;
};
const KIN = 12;
const renderSkill = (i) => {
  const from = [...new Set([...(i.type === 'post' ? [i.id] : []), ...i.examples.map((e) => e.post), ...i.prompts.map((p) => p.post)])];
  const kin = items.filter((x) => x !== i && x.type === 'skill' && x.examples.some((e) => from.includes(e.post)))
    .map((x) => [x, x.tags.filter((t) => i.tags.includes(t)).length]).sort((a, b) => b[1] - a[1]).slice(0, KIN).map(([x]) => x); // 近い順
  const told = new Set(); // 本文は投稿ごとに1回だけ添える
  const text = (id, open) => told.has(id) || !posts[id].text ? '' : told.add(id) && `<details ${open ? 'open' : ''}><summary>${esc(posts[id].title)}</summary><p>${esc(posts[id].text)}</p></details>`;
  app.innerHTML = `<article class="page ${i.type}">
    <header><a class="back" href="${esc(listHash(state))}" aria-label="一覧に戻る" title="一覧に戻る">${I.back}</a><h1>${esc(i.name)}</h1></header>
    <div class="tags">${i.tags.map((t) => `<a class="tag" href="${esc(listHash({ tags: [t], q: '' }))}">${esc(t)}</a>`).join('')}</div>
    <div class="split ${i.examples.length < 2 ? 'one' : ''}">
      <section><h2 class="sr">デザイン例 ${i.examples.length}件</h2><div class="gallery">${i.examples.map((e, n) => `<figure>
        <button class="shot" type="button" data-view="${n}" aria-label="例${n + 1}の元のサンプルを大きく見る">${shot(e)}</button>
        <figcaption>${source(e.post)}${text(e.post)}</figcaption></figure>`).join('') || `<figure><div class="shot">${shot(null, i.id)}</div><figcaption>${source(i.id)}${text(i.id, true)}</figcaption></figure>`}</div></section>
      <section class="prompts"><h2 class="sr">プロンプト</h2>${slab(i)}</section>
    </div>
    ${kin.length ? `<section class="more"><h2>同じ投稿から</h2><div class="kin">${kin.map((k) => {
      const e = k.examples.find((x) => from.includes(x.post));
      return `<a href="#/s/${encodeURIComponent(k.id)}"><img src="${e.poster}" alt="" loading="lazy">${esc(k.name)}</a>`;
    }).join('')}</div></section>` : ''}
  </article>`;
  document.title = `${i.name} | marble-shelf`;
  watch();
};

const openViewer = (e) => {
  const p = posts[e.post], m = p.media[e.media];
  viewer.innerHTML = `<div class="stage">${m.type === 'photo' ? `<img src="${m.full}" alt="${esc(p.title)}">`
    : `<video src="${esc(m.full)}" poster="${m.poster}" style="--ratio:${m.w / m.h}" controls autoplay loop playsinline></video>`}</div>
    <div class="foot">${source(e.post)}<button class="round" type="button" data-close aria-label="閉じる" title="閉じる">${I.close}</button></div>`;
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
  themeBtn.setAttribute('aria-label', `${t === 'dark' ? 'ライト' : 'ダーク'}モードに切り替える`);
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
  const text = btn.dataset.copy;
  let ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (!ok) {
    const t = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  btn.innerHTML = ok ? I.check : I.close;
  btn.classList.toggle('done', ok);
  $('#live').textContent = ok ? 'プロンプトをコピーしました' : 'コピーできませんでした';
  setTimeout(() => { btn.innerHTML = I.copy; btn.classList.remove('done'); }, 1600);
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
  else if (b.matches('.done-btn')) $('.filters').open = false;
  else if (b.matches('.clear')) location.hash = '#/';
});
app.addEventListener('pointerover', (ev) => {
  const b = ev.pointerType === 'mouse' && ev.target.closest('[data-pick]');
  if (b) pick(b);
});
// スマホの絞り込みシートは、外側を触るかEscで閉じる
const closeSheet = () => { const f = $('.filters'); if (narrow.matches && f?.open) { f.open = false; return true; } };
document.addEventListener('click', (ev) => { if (ev.target.isConnected && !ev.target.closest('.filters')) closeSheet(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && closeSheet()) $('.filters summary').focus(); });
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
