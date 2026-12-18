import './style.css';
import { App } from '@capacitor/app';
import { allItems, allPlaylists, deleteItem, deletePlaylist, putItem, putPlaylist, type Item, type Kind, type Playlist } from './db';
import { getFile, importToOpfs, listFiles, removeFile, supportsWritable } from './files';
import { clearLog, log, onLog, readLog } from './log';
import { Player } from './player';
import { getRelay, pingRelay, setRelay } from './relay';
import { isNative } from './native-http';
import { addToPlaylist, queue } from './queue';
import { getSettings, setSettings, QUALITY_LABELS, type Sort } from './settings';
import { getMeta, getYtPlaylist, parsePlaylistId, parseVideoId, pickVideoItag, resetYt as _resetYt, searchVideos, type Hit, type SearchPage } from './yt';

// ---------- helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const mb = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`;
const dur = (s: number) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`; };
const thumbUrls = new Map<string, string>();
const thumbOf = (it: Item) => {
  if (!it.thumb) return '';
  if (!thumbUrls.has(it.id)) thumbUrls.set(it.id, URL.createObjectURL(it.thumb));
  return thumbUrls.get(it.id)!;
};
const qualityOptions = (sel: number) => Object.entries(QUALITY_LABELS).map(([v, l]) => `<option value="${v}" ${Number(v) === sel ? 'selected' : ''}>${l}</option>`).join('');
const kindOf = (q: number): Kind => (q > 0 ? 'video' : 'audio');

// ---------- shell ----------
$('#app').innerHTML = `
  <header><h1>Offline Tube</h1><span id="hdr-storage"></span></header>
  <main>
    <section id="tab-library" class="tab active"></section>
    <section id="tab-search" class="tab"></section>
    <section id="tab-queue" class="tab"></section>
    <section id="tab-storage" class="tab"></section>
    <section id="tab-settings" class="tab"></section>
  </main>
  <div id="mini" hidden>
    <img id="mini-art" alt="">
    <div id="mini-text"><b id="mini-title"></b><small id="mini-time"></small></div>
    <button id="mini-prev" aria-label="Anterior">⏮</button>
    <button id="mini-toggle" aria-label="Play/Pauză">▶</button>
    <button id="mini-next" aria-label="Următor">⏭</button>
  </div>
  <div id="full" hidden>
    <button id="full-close" aria-label="Închide">⌄</button>
    <video id="video" playsinline controls></video>
    <img id="full-art" alt="">
    <h2 id="full-title"></h2><p id="full-author"></p>
    <input id="full-seek" type="range" min="0" max="1000" value="0">
    <div class="row between"><small id="full-pos">0:00</small><small id="full-len">0:00</small></div>
    <div class="row center controls">
      <button id="full-shuffle">🔀</button><button id="full-prev">⏮</button>
      <button id="full-toggle" class="big">▶</button>
      <button id="full-next">⏭</button><button id="full-repeat">🔁</button>
    </div>
  </div>
  <div id="sheet" hidden><div class="sheet-box"><div id="sheet-body"></div><button id="sheet-cancel">Renunță</button></div></div>
  <audio id="audio"></audio>
  <nav>
    <button data-tab="library" class="active">📚<span>Bibliotecă</span></button>
    <button data-tab="search">🔎<span>Caută</span></button>
    <button data-tab="queue">⬇️<span>Descărcări</span><i id="q-badge" hidden></i></button>
    <button data-tab="storage">💾<span>Stocare</span></button>
    <button data-tab="settings">⚙️<span>Setări</span></button>
  </nav>`;

const player = new Player($('#audio'), $('#video'));
let items: Item[] = [];
let playlists: Playlist[] = [];
let currentTab = 'library';

document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab!)));
function showTab(name: string) {
  currentTab = name;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'library') renderLibrary();
  if (name === 'queue') renderQueue();
  if (name === 'storage') void renderStorage();
  if (name === 'settings') void renderSettings();
  window.scrollTo(0, 0);
}

async function refresh() {
  [items, playlists] = await Promise.all([allItems(), allPlaylists()]);
  if (currentTab === 'library') renderLibrary();
  if (currentTab === 'storage') void renderStorage();
  const total = items.reduce((a, b) => a + b.size, 0);
  $('#hdr-storage').textContent = items.length ? `${items.length} · ${mb(total)}` : '';
}

// ---------- action sheet ----------
function sheet(title: string, actions: { label: string; danger?: boolean; run: () => void | Promise<void> }[]) {
  $('#sheet-body').innerHTML = `<p class="sheet-title">${esc(title)}</p>` + actions.map((a, i) => `<button data-i="${i}" class="${a.danger ? 'danger' : ''}">${esc(a.label)}</button>`).join('');
  $('#sheet').hidden = false;
  $('#sheet-body').querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.onclick = async () => {
    $('#sheet').hidden = true;
    await actions[Number(b.dataset.i)].run();
  });
}
$('#sheet-cancel').onclick = () => { $('#sheet').hidden = true; };
$('#sheet').onclick = (e) => { if (e.target === $('#sheet')) $('#sheet').hidden = true; };

// ---------- library ----------
type LibFilter = 'all' | Kind | 'playlists';
let libFilter: LibFilter = 'all';
let libQuery = '';
let openPlaylist: string | null = null;

function sorted(list: Item[]): Item[] {
  const s = getSettings().sort;
  const out = [...list];
  if (s === 'title') out.sort((a, b) => a.title.localeCompare(b.title));
  else if (s === 'size') out.sort((a, b) => b.size - a.size);
  else if (s === 'duration') out.sort((a, b) => b.duration - a.duration);
  else out.sort((a, b) => b.createdAt - a.createdAt);
  return out;
}

function visibleItems(): Item[] {
  let list: Item[];
  if (openPlaylist) {
    const p = playlists.find((x) => x.id === openPlaylist);
    list = (p?.itemIds ?? []).map((id) => items.find((i) => i.id === id)).filter((i): i is Item => !!i);
  } else {
    list = sorted(items.filter((i) => libFilter === 'all' || i.kind === libFilter));
  }
  const q = libQuery.trim().toLowerCase();
  return q ? list.filter((i) => `${i.title} ${i.author}`.toLowerCase().includes(q)) : list;
}

function renderLibrary() {
  const t = $('#tab-library');
  const pl = openPlaylist ? playlists.find((x) => x.id === openPlaylist) : null;
  if (openPlaylist && !pl) openPlaylist = null;
  const s = getSettings().sort;
  t.innerHTML = `
    <div class="row">
      <input id="lib-q" type="search" placeholder="Caută în bibliotecă" value="${esc(libQuery)}" autocomplete="off">
      ${pl ? '' : `<select id="lib-sort" aria-label="Sortare">
        ${(['date', 'title', 'size', 'duration'] as Sort[]).map((k) => `<option value="${k}" ${k === s ? 'selected' : ''}>${{ date: 'Recente', title: 'Titlu', size: 'Mărime', duration: 'Durată' }[k]}</option>`).join('')}
      </select>`}
    </div>
    ${pl ? `
      <div class="row between pl-head">
        <button id="pl-back">‹ Playlisturi</button>
        <button id="pl-more">⋯</button>
      </div>
      <h2 class="pl-name">${esc(pl.name)}</h2>
      <div class="row"><button id="pl-play">▶ Redă</button><button id="pl-shuffle">🔀 Amestecat</button><small>${pl.itemIds.length} elemente</small></div>`
    : `<div class="chips">
      ${(['all', 'audio', 'video', 'playlists'] as const).map((f) => `<button data-f="${f}" class="${libFilter === f ? 'on' : ''}">${{ all: 'Toate', audio: 'Muzică', video: 'Video', playlists: 'Playlisturi' }[f]}</button>`).join('')}
    </div>`}
    <div id="lib-list"></div>`;
  ($('#lib-q') as HTMLInputElement).oninput = (e) => { libQuery = (e.target as HTMLInputElement).value; renderLibList(); };
  const sortSel = document.getElementById('lib-sort') as HTMLSelectElement | null;
  if (sortSel) sortSel.onchange = () => { setSettings({ sort: sortSel.value as Sort }); renderLibList(); };
  t.querySelectorAll<HTMLButtonElement>('.chips button').forEach((b) => b.onclick = () => { libFilter = b.dataset.f as LibFilter; renderLibrary(); });
  if (pl) {
    $('#pl-back').onclick = () => { openPlaylist = null; renderLibrary(); };
    $('#pl-play').onclick = () => { const l = visibleItems(); if (l.length) { player.shuffle = false; void player.playQueue(l, 0); } };
    $('#pl-shuffle').onclick = () => { const l = visibleItems(); if (l.length) { player.shuffle = true; void player.playQueue(l, Math.floor(Math.random() * l.length)); } };
    $('#pl-more').onclick = () => sheet(pl.name, [
      { label: 'Redenumește', run: async () => { const n = prompt('Nume nou', pl.name)?.trim(); if (n) { pl.name = n; await putPlaylist(pl); await refresh(); } } },
      { label: 'Șterge playlistul (fișierele rămân)', danger: true, run: async () => { if (confirm(`Ștergi playlistul „${pl.name}”?`)) { await deletePlaylist(pl.id); openPlaylist = null; await refresh(); } } },
      { label: 'Șterge playlistul și fișierele lui', danger: true, run: async () => {
        if (!confirm(`Ștergi playlistul „${pl.name}” și cele ${pl.itemIds.length} fișiere de pe telefon?`)) return;
        await removeItems([...pl.itemIds], false); await deletePlaylist(pl.id); openPlaylist = null; await refresh();
      } },
    ]);
  }
  renderLibList();
}

function renderLibList() {
  const box = document.getElementById('lib-list');
  if (!box) return;
  if (libFilter === 'playlists' && !openPlaylist) {
    const q = libQuery.trim().toLowerCase();
    const list = playlists.filter((p) => !q || p.name.toLowerCase().includes(q));
    box.innerHTML = `
      <button id="pl-new" class="wide">＋ Playlist nou</button>
      ${list.length ? '' : '<p class="empty">Niciun playlist încă.<br>Creează unul sau descarcă un playlist YouTube din „Caută”.</p>'}
      <ul class="list">${list.map((p) => {
        const first = items.find((i) => i.id === p.itemIds[0]);
        const size = p.itemIds.reduce((a, id) => a + (items.find((i) => i.id === id)?.size ?? 0), 0);
        return `<li data-pl="${esc(p.id)}"><div class="art">${first?.thumb ? `<img src="${thumbOf(first)}" alt="">` : '🎶'}</div>
          <div class="meta"><b>${esc(p.name)}</b><small>${p.itemIds.length} elemente · ${mb(size)}${p.source ? ' · din YouTube' : ''}</small></div><span class="chev">›</span></li>`;
      }).join('')}</ul>`;
    $('#pl-new').onclick = async () => {
      const name = prompt('Numele playlistului')?.trim();
      if (!name) return;
      await putPlaylist({ id: `pl-${Date.now()}`, name, itemIds: [], createdAt: Date.now() });
      await refresh();
    };
    box.querySelectorAll<HTMLLIElement>('li[data-pl]').forEach((li) => li.onclick = () => { openPlaylist = li.dataset.pl!; libQuery = ''; renderLibrary(); });
    return;
  }
  const list = visibleItems();
  box.innerHTML = `
    ${list.length ? '' : `<p class="empty">${items.length ? 'Nimic găsit.' : 'Biblioteca e goală.<br>Caută ceva în tab-ul „Caută”.'}</p>`}
    <ul class="list">${list.map((it, i) => `
      <li data-i="${i}" class="${player.current?.id === it.id ? 'now' : ''}">
        <div class="art">${it.thumb ? `<img src="${thumbOf(it)}" alt="">` : (it.kind === 'audio' ? '🎵' : '🎬')}</div>
        <div class="meta"><b>${esc(it.title)}</b><small>${esc(it.author || '')} · ${dur(it.duration)} · ${mb(it.size)} · ${it.kind === 'audio' ? 'audio' : 'video ' + (it.quality ?? '')}</small></div>
        <button class="more" data-more="${esc(it.id)}" aria-label="Opțiuni">⋯</button>
      </li>`).join('')}</ul>`;
  box.querySelectorAll<HTMLLIElement>('li[data-i]').forEach((li) => li.onclick = (e) => {
    const more = (e.target as HTMLElement).closest<HTMLElement>('[data-more]');
    if (more) { e.stopPropagation(); itemMenu(more.dataset.more!); return; }
    void player.playQueue(list, Number(li.dataset.i));
  });
}

function itemMenu(id: string) {
  const it = items.find((x) => x.id === id);
  if (!it) return;
  const inPl = openPlaylist ? playlists.find((p) => p.id === openPlaylist) : null;
  sheet(it.title, [
    { label: 'Adaugă la playlist', run: () => choosePlaylist(id) },
    ...(inPl ? [{ label: `Scoate din „${inPl.name}”`, run: async () => { inPl.itemIds = inPl.itemIds.filter((x) => x !== id); await putPlaylist(inPl); await refresh(); } }] : []),
    { label: 'Șterge de pe telefon', danger: true, run: () => removeItems([id]) },
  ]);
}

function choosePlaylist(itemId: string) {
  sheet('Adaugă la playlist', [
    ...playlists.map((p) => ({ label: `${p.name}${p.itemIds.includes(itemId) ? ' ✓' : ''}`, run: async () => { await addToPlaylist(p.id, itemId); await refresh(); } })),
    { label: '＋ Playlist nou…', run: async () => {
      const name = prompt('Numele playlistului')?.trim();
      if (!name) return;
      await putPlaylist({ id: `pl-${Date.now()}`, name, itemIds: [itemId], createdAt: Date.now() });
      await refresh();
    } },
  ]);
}

async function removeItems(ids: string[], confirmIt = true) {
  if (confirmIt && !confirm(ids.length === 1 ? 'Ștergi acest element de pe telefon?' : `Ștergi ${ids.length} elemente de pe telefon?`)) return;
  for (const id of ids) {
    const it = items.find((x) => x.id === id);
    player.forget(id);
    if (it) await removeFile(it.file);
    await deleteItem(id);
    thumbUrls.delete(id);
    log(`șters: ${it?.title ?? id}`);
  }
  for (const p of playlists) {
    const left = p.itemIds.filter((x) => !ids.includes(x));
    if (left.length !== p.itemIds.length) { p.itemIds = left; await putPlaylist(p); }
  }
  await refresh();
}

// ---------- search (YouTube) ----------
let searchMore: SearchPage['more'] = null;

function renderSearch() {
  const t = $('#tab-search');
  t.innerHTML = `
    <form id="s-form" class="row">
      <input id="s-q" type="search" placeholder="Caută pe YouTube sau lipește un link" autocomplete="off" autocorrect="off" autocapitalize="off" enterkeyhint="search">
      <button type="submit">Caută</button>
    </form>
    <div class="row">
      <button id="s-paste" type="button">📋 Lipește link</button>
      <select id="s-quality" aria-label="Format implicit">${qualityOptions(getSettings().defaultQuality)}</select>
    </div>
    <div id="s-out"></div>`;
  $('#s-form').onsubmit = (e) => { e.preventDefault(); void runSearch(($('#s-q') as HTMLInputElement).value); };
  $('#s-paste').onclick = async () => {
    try {
      const text = await navigator.clipboard.readText();
      ($('#s-q') as HTMLInputElement).value = text;
      void runSearch(text);
    } catch { alert('Nu pot citi clipboard-ul. Lipește manual în câmpul de căutare.'); }
  };
  ($('#s-quality') as HTMLSelectElement).onchange = (e) => setSettings({ defaultQuality: Number((e.target as HTMLSelectElement).value) });
}

const selectedQuality = () => Number((document.getElementById('s-quality') as HTMLSelectElement | null)?.value ?? getSettings().defaultQuality);
const inLibrary = (videoId: string, kind: Kind) => items.some((i) => i.id === `${videoId}.${kind}`);

async function runSearch(text: string) {
  const out = $('#s-out');
  const s = text.trim();
  if (!s) return;
  const looksLikeUrl = /^(https?:\/\/|www\.|m\.|youtu)/i.test(s);
  const listId = parsePlaylistId(s);
  const videoId = looksLikeUrl ? parseVideoId(s) : null;
  out.innerHTML = '<p class="muted">Caut…</p>';
  try {
    if (listId && looksLikeUrl || /^(PL|OL)[\w-]{10,}$/.test(s)) return await showYtPlaylist(listId!, videoId);
    if (videoId) return await showVideo(videoId);
    if (looksLikeUrl) { out.innerHTML = '<p class="err">Link nerecunoscut.</p>'; return; }
    const page = await searchVideos(s);
    out.innerHTML = `<ul class="list results" id="s-results"></ul><button id="s-more" class="wide" hidden>Mai multe rezultate</button>`;
    appendHits(page);
    $('#s-more').onclick = async () => {
      if (!searchMore) return;
      $('#s-more').textContent = 'Încarc…';
      appendHits(await searchMore());
      $('#s-more').textContent = 'Mai multe rezultate';
    };
  } catch (e) {
    log(`căutare eșuată: ${(e as Error).message}`);
    out.innerHTML = `<p class="err">${esc((e as Error).message)}</p>`;
  }
}

function hitRow(h: Hit): string {
  const have = inLibrary(h.videoId, 'audio') || inLibrary(h.videoId, 'video');
  return `<li data-v="${h.videoId}">
    <div class="art wide"><img src="${h.thumbUrl}" alt="" loading="lazy"></div>
    <div class="meta"><b>${esc(h.title)}</b><small>${esc(h.author)}${h.duration ? ' · ' + dur(h.duration) : ''}${have ? ' · ✅ în bibliotecă' : ''}</small></div>
    <button class="quick" data-q="${h.videoId}" aria-label="Descarcă">⬇</button>
  </li>`;
}

function bindHits(root: ParentNode, hits: Hit[]) {
  root.querySelectorAll<HTMLLIElement>('li[data-v]').forEach((li) => {
    if (li.dataset.bound) return;
    li.dataset.bound = '1';
    li.onclick = async (e) => {
      const h = hits.find((x) => x.videoId === li.dataset.v);
      if (!h) return;
      if ((e.target as HTMLElement).closest('[data-q]')) {
        e.stopPropagation();
        const q = selectedQuality();
        const n = await queue.add([{ videoId: h.videoId, title: h.title, author: h.author, kind: kindOf(q), quality: q }]);
        toast(n ? `Adăugat în coadă: ${QUALITY_LABELS[q]}` : 'Există deja în bibliotecă sau în coadă');
        return;
      }
      await showVideo(h.videoId);
    };
  });
}

let shownHits: Hit[] = [];
function appendHits(page: SearchPage) {
  searchMore = page.more;
  shownHits = shownHits.concat(page.hits);
  const ul = document.getElementById('s-results');
  if (!ul) return;
  ul.insertAdjacentHTML('beforeend', page.hits.map(hitRow).join(''));
  bindHits(ul, shownHits);
  const more = document.getElementById('s-more');
  if (more) more.hidden = !page.more;
  if (!ul.children.length) ul.outerHTML = '<p class="muted">Niciun rezultat.</p>';
}

async function showVideo(videoId: string) {
  const out = $('#s-out');
  out.innerHTML = '<p class="muted">Încarc detaliile…</p>';
  const m = await getMeta(videoId);
  const q = selectedQuality();
  const defaultItag = q > 0 ? pickVideoItag(m, q) : null;
  out.innerHTML = `
    <div class="card">
      <img class="thumb" src="https://i.ytimg.com/vi/${videoId}/hqdefault.jpg" alt="">
      <b>${esc(m.title)}</b><small>${esc(m.author)} · ${dur(m.duration)}</small>
      <label class="opt"><input type="radio" name="kind" value="audio" ${defaultItag == null ? 'checked' : ''}> Audio M4A (${mb(m.audio?.size ?? 0)})${inLibrary(videoId, 'audio') ? ' · ✅ există' : ''}</label>
      ${m.videos.map((v) => `<label class="opt"><input type="radio" name="kind" value="${v.itag}" ${v.itag === defaultItag ? 'checked' : ''}> Video ${v.label} H.264 (${mb(v.size + (m.audio?.size ?? 0))})</label>`).join('')}
      ${inLibrary(videoId, 'video') ? '<small>✅ Video deja în bibliotecă (o nouă descărcare îl înlocuiește).</small>' : ''}
      <div class="row"><button id="v-add">⬇ Adaugă în coadă</button><button id="v-back" type="button">‹ Înapoi</button></div>
    </div>`;
  $('#v-back').onclick = () => { const q2 = ($('#s-q') as HTMLInputElement).value; if (q2) void runSearch(q2); else out.innerHTML = ''; };
  $('#v-add').onclick = async () => {
    const v = (document.querySelector('input[name=kind]:checked') as HTMLInputElement).value;
    const kind: Kind = v === 'audio' ? 'audio' : 'video';
    const height = kind === 'video' ? (m.videos.find((x) => x.itag === Number(v))?.height ?? 360) : 0;
    if (kind === 'video' && inLibrary(videoId, 'video')) await removeItems([`${videoId}.video`], false);
    const n = await queue.add([{ videoId, title: m.title, author: m.author, kind, quality: height }]);
    toast(n ? 'Adăugat în coadă' : 'Există deja în coadă');
  };
}

async function showYtPlaylist(listId: string, videoId: string | null) {
  const out = $('#s-out');
  out.innerHTML = '<p class="muted">Încarc playlistul…</p>';
  let p;
  try { p = await getYtPlaylist(listId); } catch (e) {
    if (videoId) return showVideo(videoId); // e.g. YouTube "mix" lists cannot be read; fall back to the video
    throw e;
  }
  out.innerHTML = `
    <div class="card">
      <b>📃 ${esc(p.title)}</b><small>${p.hits.length} clipuri</small>
      <div class="row"><select id="p-quality">${qualityOptions(selectedQuality())}</select></div>
      <div class="row"><button id="p-all">⬇ Descarcă tot (${p.hits.length})</button>${videoId ? '<button id="p-one">Doar clipul</button>' : ''}</div>
      <small>Se creează playlistul „${esc(p.title)}” în bibliotecă și descărcările intră în coadă.</small>
    </div>
    <ul class="list results" id="p-results">${p.hits.map(hitRow).join('')}</ul>`;
  bindHits($('#p-results'), p.hits);
  const one = document.getElementById('p-one');
  if (one) one.onclick = () => void showVideo(videoId!);
  $('#p-all').onclick = async () => {
    const q = Number(($('#p-quality') as HTMLSelectElement).value);
    let local = playlists.find((x) => x.source === p.id);
    if (!local) { local = { id: `pl-${Date.now()}`, name: p.title, itemIds: [], source: p.id, createdAt: Date.now() }; await putPlaylist(local); }
    const n = await queue.add(p.hits.map((h) => ({ videoId: h.videoId, title: h.title, author: h.author, kind: kindOf(q), quality: q, playlistId: local!.id })));
    await refresh();
    toast(`${n} descărcări adăugate în coadă`);
  };
}

// ---------- download queue ----------
function renderQueue() {
  const t = $('#tab-queue');
  const jobs = [...queue.jobs].reverse();
  const counts = { active: queue.activeCount, error: jobs.filter((j) => j.status === 'error').length, done: jobs.filter((j) => j.status === 'done').length };
  const statusText: Record<string, string> = { pending: '⏳ în așteptare', running: '⬇️ se descarcă', done: '✅ gata', error: '❌ eroare', canceled: '⏹ anulat' };
  t.innerHTML = `
    <div class="row">
      ${counts.error ? `<button id="q-retry">↻ Reîncearcă erorile (${counts.error})</button>` : ''}
      ${counts.done || jobs.some((j) => j.status === 'canceled') ? '<button id="q-clear">Șterge terminate</button>' : ''}
    </div>
    <small class="muted">Descărcările merg cât timp aplicația e deschisă. Dacă o închizi, continuă de unde au rămas la următoarea deschidere.</small>
    ${jobs.length ? '' : '<p class="empty">Nicio descărcare.<br>Caută ceva în tab-ul „Caută”.</p>'}
    <ul class="list jobs">${jobs.map((j) => `
      <li data-j="${esc(j.id)}" class="job-${j.status}">
        <div class="art wide"><img src="https://i.ytimg.com/vi/${j.videoId}/mqdefault.jpg" alt="" loading="lazy"></div>
        <div class="meta">
          <b>${esc(j.title)}</b>
          <small>${j.kind === 'audio' ? 'audio' : `video ≤${j.quality}p`} · ${statusText[j.status]}${j.status === 'running' ? ` · ${esc(j.phase ?? '')} ${Math.round(j.progress * 100)}%` : ''}</small>
          ${j.status === 'running' ? `<progress max="1" value="${j.progress}"></progress>` : ''}
          ${j.error ? `<small class="err">${esc(j.error)}</small>` : ''}
        </div>
        ${j.status === 'pending' || j.status === 'running' ? `<button data-act="cancel" aria-label="Anulează">✕</button>`
          : j.status === 'error' || j.status === 'canceled' ? `<button data-act="retry" aria-label="Reîncearcă">↻</button><button data-act="remove" aria-label="Elimină">🗑</button>`
          : `<button data-act="remove" aria-label="Elimină">🗑</button>`}
      </li>`).join('')}</ul>`;
  document.getElementById('q-retry')?.addEventListener('click', () => void queue.retryFailed());
  document.getElementById('q-clear')?.addEventListener('click', () => void queue.clearFinished());
  t.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => b.onclick = () => {
    const id = b.closest<HTMLElement>('li')!.dataset.j!;
    const act = b.dataset.act;
    if (act === 'cancel') void queue.cancel(id);
    if (act === 'retry') void queue.retry(id);
    if (act === 'remove') void queue.remove(id);
  });
}

let queueRenderPending = false;
queue.onChange(() => {
  const n = queue.activeCount;
  const badge = $('#q-badge');
  badge.hidden = !n; badge.textContent = String(n);
  // Progress updates are frequent; render at most ~4×/s.
  if (currentTab === 'queue' && !queueRenderPending) {
    queueRenderPending = true;
    setTimeout(() => { queueRenderPending = false; if (currentTab === 'queue') renderQueue(); }, 250);
  }
});
queue.onLibraryChange = () => void refresh();

// ---------- storage ----------
async function renderStorage() {
  const t = $('#tab-storage');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const limitGB = getSettings().storageLimitGB;
  const sum = (k?: Kind) => items.filter((i) => !k || i.kind === k).reduce((a, b) => a + b.size, 0);
  const total = sum();
  const bySize = [...items].sort((a, b) => b.size - a.size);
  t.innerHTML = `
    <div class="card">
      <div class="row between"><span>Total bibliotecă</span><b>${mb(total)}</b></div>
      ${limitGB ? `<progress max="${limitGB * 1e9}" value="${Math.min(total, limitGB * 1e9)}"></progress><small>${Math.round((total / (limitGB * 1e9)) * 100)}% din limita de ${limitGB} GB</small>` : ''}
      <div class="row between"><span>Muzică/audio</span><span>${mb(sum('audio'))} · ${items.filter((i) => i.kind === 'audio').length}</span></div>
      <div class="row between"><span>Video</span><span>${mb(sum('video'))} · ${items.filter((i) => i.kind === 'video').length}</span></div>
      ${est ? `<div class="row between"><span>Spațiu disponibil pentru aplicație</span><span>${mb(Math.max(0, (est.quota ?? 0) - (est.usage ?? 0)))}</span></div>` : ''}
      <small>Limita de spațiu se setează în „Setări”.</small>
    </div>
    <div class="row"><button id="st-sel-all">Selectează tot</button><button id="st-del" class="danger">Șterge selectate</button></div>
    <ul class="list compact">${bySize.map((it) => `
      <li><label><input type="checkbox" value="${esc(it.id)}"> <span class="meta"><b>${esc(it.title)}</b><small>${it.kind} · ${mb(it.size)}</small></span></label></li>`).join('')}</ul>`;
  $('#st-sel-all').onclick = () => t.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c) => c.checked = true);
  $('#st-del').onclick = async () => {
    const ids = [...t.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map((c) => c.value);
    if (ids.length) await removeItems(ids);
  };
}

// ---------- settings / diagnostics ----------
async function renderSettings() {
  const t = $('#tab-settings');
  const s = getSettings();
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const relay = getRelay();
  const opfsFiles = await listFiles().catch(() => []);
  const known = new Set(items.map((i) => i.file));
  const active = new Set(queue.jobs.filter((j) => j.status !== 'done').map((j) => j.id));
  const orphan = opfsFiles.filter((f) => !known.has(f.name) && ![...active].some((id) => f.name.startsWith(`${id}.`)));
  t.innerHTML = `
    <div class="card">
      <b>Descărcări</b>
      <label>Format implicit <select id="set-q">${qualityOptions(s.defaultQuality)}</select></label>
      <label>Limită de spațiu (GB, 0 = fără) <input id="set-limit" type="number" min="0" step="1" inputmode="numeric" value="${s.storageLimitGB}"></label>
    </div>
    <div class="card">
      <b>Partajare din aplicația YouTube</b>
      <small>O singură dată, în aplicația <b>Scurtături</b> (Shortcuts). Pașii detaliați sunt în ghidul INSTALARE_IOS.md.</small>
      <ol class="steps">
        <li><b>+</b> (sus dreapta) → scurtătură nouă.</li>
        <li>Atinge numele de sus → <b>Redenumește</b> → „Offline Tube”.</li>
        <li>Atinge din nou numele → <b>Detalii</b> (ⓘ) → activează <b>Afișează în foaia de partajare</b> (Show in Share Sheet) → <b>Gata</b>.</li>
        <li>În „Caută acțiuni” (jos) scrie <b>URL</b> și alege <b>Deschide URL-urile</b> (Open URLs).</li>
        <li>Atinge câmpul albastru <b>URL</b> și scrie <code>offlinetube://add?url=</code>, apoi, lipit, alege variabila <b>Intrarea scurtăturii</b> (Shortcut Input) din bara de deasupra tastaturii.</li>
        <li><b>Gata</b>.</li>
      </ol>
      <small>Folosire: YouTube → <b>Distribuie</b> → <b>Mai multe</b> (dacă nu apare direct) → derulează în jos → <b>Offline Tube</b>. Prima dată, iOS întreabă dacă permiți deschiderea aplicației → Permite.</small>
      ${isNative ? '<button id="set-test-link">Testează legătura (fără scurtătură)</button>' : ''}
    </div>
    <div class="card">
      <b>Mediu</b>
      <div class="row between"><span>Mod</span><span>${isNative ? '📱 aplicație nativă' : 'web'}</span></div>
      <div class="row between"><span>Online</span><span>${navigator.onLine ? 'da' : 'nu (offline)'}</span></div>
      <div class="row between"><span>Scriere fișiere (OPFS)</span><span>${supportsWritable() ? '✅' : '❌'}</span></div>
      <div class="row between"><span>Stocare persistentă</span><span>${persisted ? '✅' : '❌'} <button id="t-persist">Cere</button></span></div>
      <div class="row between"><span>Fișiere / orfane</span><span>${opfsFiles.length} / ${orphan.length} ${orphan.length ? '<button id="t-orphans">Curăță</button>' : ''}</span></div>
      <small class="ua">${esc(navigator.userAgent)}</small>
    </div>
    <div class="card">
      <b>Import fișier local</b>
      <input id="t-file" type="file" accept="audio/*,video/*,.m4a,.mp3,.mp4,.mov" multiple>
      <small id="t-file-status"></small>
    </div>
    <div class="card">
      <b>${isNative ? 'Rețea' : 'Releu (doar pentru teste pe PC)'}</b>
      ${isNative ? '<small>Aplicația descarcă direct de pe telefon.</small>' : `
      <label>Adresă <input id="r-url" type="url" value="${esc(relay.url)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label>Cheie <input id="r-key" type="text" value="${esc(relay.key)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>`}
      <div class="row"><button id="r-ping">Testează conexiunea</button></div>
      <small id="r-status"></small>
    </div>
    <div class="card">
      <div class="row between"><b>Jurnal evenimente</b><span><button id="t-copy">Copiază</button><button id="t-clear">Golește</button></span></div>
      <pre id="t-log"></pre>
    </div>`;
  renderLog();
  ($('#set-q') as HTMLSelectElement).onchange = (e) => setSettings({ defaultQuality: Number((e.target as HTMLSelectElement).value) });
  ($('#set-limit') as HTMLInputElement).onchange = (e) => setSettings({ storageLimitGB: Math.max(0, Number((e.target as HTMLInputElement).value) || 0) });
  document.getElementById('set-test-link')?.addEventListener('click', () => handleIncoming('offlinetube://add?url=' + encodeURIComponent('https://www.youtube.com/watch?v=aqz-KE-bpKQ')));
  $('#t-persist').onclick = async () => { const ok = await navigator.storage.persist(); log(`persist() → ${ok}`); void renderSettings(); };
  const orphans = document.getElementById('t-orphans');
  if (orphans) orphans.onclick = async () => { for (const f of orphan) await removeFile(f.name); log(`șterse ${orphan.length} fișiere orfane`); void renderSettings(); };
  $('#t-file').onchange = async (e) => {
    const files = [...((e.target as HTMLInputElement).files ?? [])];
    for (const f of files) {
      const kind: Kind = f.type.startsWith('video') || /\.(mp4|mov|m4v)$/i.test(f.name) ? 'video' : 'audio';
      const id = `import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const name = `${id}.${f.name.split('.').pop() || 'bin'}`;
      try {
        await importToOpfs(f, name, (n) => $('#t-file-status').textContent = `${f.name}: ${mb(n)} / ${mb(f.size)}`);
        const duration = await probeDuration(name, kind);
        await putItem({ id, kind, title: f.name.replace(/\.[^.]+$/, ''), author: 'Import', duration, size: f.size, file: name, mime: f.type, createdAt: Date.now() });
        log(`importat: ${f.name} (${mb(f.size)})`);
      } catch (err) {
        log(`import eșuat: ${(err as Error).message}`);
        await removeFile(name);
      }
    }
    $('#t-file-status').textContent = 'Gata.';
    await refresh();
  };
  $('#r-ping').onclick = async () => {
    if (!isNative) {
      const url = ($('#r-url') as HTMLInputElement).value.replace(/\s+/g, '');
      const key = ($('#r-key') as HTMLInputElement).value.replace(/\s+/g, '');
      try { setRelay({ url: new URL(url).origin, key }); _resetYt(); } catch { $('#r-status').textContent = '❌ Adresă invalidă'; return; }
    }
    $('#r-status').textContent = 'Testez…';
    const r = await pingRelay();
    $('#r-status').textContent = r.ok ? `✅ OK · IP: ${r.egress_ip ?? '?'}` : `❌ ${r.error}`;
    log(`test rețea: ${JSON.stringify(r)}`);
  };
  $('#t-clear').onclick = () => clearLog();
  $('#t-copy').onclick = () => navigator.clipboard?.writeText(readLog().map((e) => `${new Date(e.t).toLocaleString('ro-RO')} ${e.msg}`).join('\n'));
}
function renderLog() {
  const pre = document.getElementById('t-log');
  if (pre) pre.textContent = readLog().slice().reverse().map((e) => `${new Date(e.t).toLocaleTimeString('ro-RO')} ${e.msg}`).join('\n');
}
onLog(renderLog);

async function probeDuration(name: string, kind: Kind): Promise<number> {
  const el = document.createElement(kind === 'video' ? 'video' : 'audio');
  const url = URL.createObjectURL(await getFile(name));
  try {
    el.preload = 'metadata'; el.src = url;
    return await new Promise<number>((res) => { el.onloadedmetadata = () => res(el.duration || 0); el.onerror = () => res(0); setTimeout(() => res(0), 8000); });
  } finally { URL.revokeObjectURL(url); }
}

// ---------- toast ----------
let toastTimer = 0;
function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('show'), 2200);
}

// ---------- incoming links (Share → Shortcut → offlinetube://add?url=…) ----------
function linkFromIncoming(url: string): string {
  // The Shortcut may pass the YouTube link encoded or raw: offlinetube://add?url=https://youtu.be/ID?si=x&list=y
  // Take everything after "url=" (not just up to the next "&") so raw links keep all their parameters.
  let link = url;
  const i = url.indexOf('url=');
  if (i >= 0) link = url.slice(i + 4);
  if (/^https?%3A/i.test(link)) { try { link = decodeURIComponent(link); } catch { /* keep as is */ } }
  return link.match(/https?:\/\/\S+/)?.[0] ?? link;
}

function handleIncoming(url: string) {
  const found = linkFromIncoming(url);
  log(`link primit: ${found}`);
  showTab('search');
  ($('#s-q') as HTMLInputElement).value = found;
  void runSearch(found);
}
if (isNative) {
  App.addListener('appUrlOpen', (e) => handleIncoming(e.url));
  App.getLaunchUrl().then((r) => { if (r?.url) handleIncoming(r.url); }).catch(() => {});
}

// ---------- mini / full player ----------
function renderPlayer() {
  const it = player.current;
  $('#mini').hidden = !it;
  if (!it) { $('#full').hidden = true; return; }
  const art = thumbOf(it);
  ($('#mini-art') as HTMLImageElement).src = art; $('#mini-art').hidden = !art;
  ($('#full-art') as HTMLImageElement).src = art;
  $('#mini-title').textContent = it.title;
  $('#full-title').textContent = it.title;
  $('#full-author').textContent = it.author;
  const icon = player.playing ? '⏸' : '▶';
  $('#mini-toggle').textContent = icon; $('#full-toggle').textContent = icon;
  $('#video').hidden = it.kind !== 'video';
  $('#full-art').hidden = it.kind === 'video' || !art;
  $('#full-shuffle').classList.toggle('on', player.shuffle);
  $('#full-repeat').classList.toggle('on', player.repeat !== 'off');
  $('#full-repeat').textContent = player.repeat === 'one' ? '🔂' : '🔁';
  document.querySelectorAll('#lib-list li[data-i]').forEach((li) => li.classList.remove('now'));
  updateTime();
}
function updateTime() {
  const el = player.el;
  const d = isFinite(el.duration) ? el.duration : 0;
  $('#mini-time').textContent = `${dur(el.currentTime)} / ${dur(d)}`;
  $('#full-pos').textContent = dur(el.currentTime);
  $('#full-len').textContent = dur(d);
  if (!seeking) ($('#full-seek') as HTMLInputElement).value = String(d ? (el.currentTime / d) * 1000 : 0);
}
let seeking = false;
player.onChange = () => { renderPlayer(); if (currentTab === 'library') renderLibList(); };
player.onTime = updateTime;
// Video needs a visible surface: open the full player when a video starts (otherwise only audio is heard).
player.onLoad = (it) => { if (it.kind === 'video' && !document.hidden) $('#full').hidden = false; };
$('#mini-toggle').onclick = (e) => { e.stopPropagation(); player.toggle(); };
$('#mini-next').onclick = (e) => { e.stopPropagation(); void player.next(); };
$('#mini-prev').onclick = (e) => { e.stopPropagation(); void player.prev(); };
$('#mini').onclick = () => { $('#full').hidden = false; };
$('#full-close').onclick = () => { $('#full').hidden = true; };
$('#full-toggle').onclick = () => player.toggle();
$('#full-next').onclick = () => void player.next();
$('#full-prev').onclick = () => void player.prev();
$('#full-shuffle').onclick = () => { player.shuffle = !player.shuffle; renderPlayer(); };
$('#full-repeat').onclick = () => { player.repeat = player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off'; renderPlayer(); };
const seek = $('#full-seek') as HTMLInputElement;
seek.oninput = () => { seeking = true; };
seek.onchange = () => { seeking = false; const d = player.el.duration; if (isFinite(d)) player.seek((Number(seek.value) / 1000) * d); };

// ---------- lifecycle logging (helps diagnose iOS background behaviour) ----------
document.addEventListener('visibilitychange', () => log(`visibility: ${document.visibilityState}`));
window.addEventListener('online', () => log('online'));
window.addEventListener('offline', () => log('offline'));
log(`pornire aplicație (${isNative ? 'nativ' : 'web'})`);

renderSearch();
void refresh().then(() => queue.init());
