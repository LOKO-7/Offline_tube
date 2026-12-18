import './style.css';
import { App } from '@capacitor/app';
import { allItems, allPlaylists, deleteItem, deletePlaylist, putItem, putPlaylist, type Item, type Kind, type Playlist } from './db';
import { getFile, importToOpfs, listFiles, removeFile } from './files';
import { ic, injectIcons } from './icons';
import { clearLog, log, onLog, readLog } from './log';
import { Player } from './player';
import { getRelay, pingRelay, setRelay } from './relay';
import { isNative } from './native-http';
import { addToPlaylist, queue } from './queue';
import { getSettings, setSettings, QUALITY_LABELS, SPEEDS, ACCENTS, speedLabel, type Sort, type Theme } from './settings';
import { applyTheme, setPlayerOpen } from './theme';
import { allPositions, isResumable } from './positions';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { getMeta, getYtPlaylist, parsePlaylistId, parseVideoId, pickVideoItag, resetYt, searchVideos, type Hit, type Meta, type SearchPage, type YtPlaylist } from './yt';

injectIcons();
applyTheme();
// The app stays in portrait; only the video player may rotate (see openFull / renderPlayer).
const lockPortrait = () => { if (isNative) ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => {}); };
const allowRotation = () => { if (isNative) ScreenOrientation.unlock().catch(() => {}); };
lockPortrait();

// ---------- helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const num = (n: number, d = 1) => n.toLocaleString('ro-RO', { minimumFractionDigits: d, maximumFractionDigits: d });
const mb = (n: number) => n >= 1e9 ? `${num(n / 1e9)} GB` : n >= 1e7 ? `${Math.round(n / 1e6)} MB` : `${num(n / 1e6)} MB`;
const dur = (s: number) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`; };
const ytThumb = (id: string, size = 'mqdefault') => `https://i.ytimg.com/vi/${id}/${size}.jpg`;
const bg = (url: string) => url ? `style="background-image:url('${url}')"` : '';
const thumbUrls = new Map<string, string>();
const thumbOf = (it?: Item) => {
  if (!it?.thumb) return '';
  if (!thumbUrls.has(it.id)) thumbUrls.set(it.id, URL.createObjectURL(it.thumb));
  return thumbUrls.get(it.id)!;
};
const pill = (it: { kind: Kind; quality?: string }) => it.kind === 'audio' ? '<span class="pill a">AUDIO</span>' : `<span class="pill v">VIDEO${it.quality ? ' ' + esc(it.quality) : ''}</span>`;
const qLabel = (q: number) => q > 0 ? `${q}p` : 'Audio';

// ---------- shell ----------
const TABS = [
  { id: 'library', icon: 'lib', label: 'Bibliotecă' },
  { id: 'search', icon: 'search', label: 'Caută' },
  { id: 'queue', icon: 'down', label: 'Descărcări' },
  { id: 'storage', icon: 'disk', label: 'Stocare' },
  { id: 'settings', icon: 'gear', label: 'Setări' },
];
$('#app').innerHTML = `
  ${TABS.map((t, i) => `<section id="tab-${t.id}" class="tab ${i === 0 ? 'active' : ''}"></section>`).join('')}
  <div id="mini" hidden>
    <div class="art" id="mini-art"></div>
    <div class="meta"><b id="mini-title"></b><small id="mini-author"></small></div>
    <div class="ctl"><button id="mini-toggle" aria-label="Play sau pauză"></button><button id="mini-next" aria-label="Următorul">${ic('next')}</button></div>
    <div class="prog" id="mini-prog"></div>
  </div>
  <div id="full" hidden>
    <div class="bgimg" id="full-bg"></div><div class="shade"></div>
    <div class="in">
      <button class="grabzone" id="full-close" aria-label="Închide"><div class="grab"></div></button>
      <div class="stage"><div class="cover-xl" id="full-cover"></div><div class="vwrap" id="vwrap" hidden><video id="video" playsinline></video><span class="vhint" id="vhint">Dublu-tap: mărește</span></div></div>
      <div class="pbody">
        <div class="ptitle"><div class="meta"><b id="full-title"></b><small id="full-author"></small></div><button class="pmore" id="full-more" aria-label="Opțiuni">${ic('dots', 's')}</button></div>
        <div class="resume" id="full-resume" hidden><span id="full-resume-t"></span><button id="full-restart">De la început</button></div>
        <input class="seek" id="full-seek" type="range" min="0" max="1000" value="0" aria-label="Poziție">
        <div class="times"><span id="full-pos">0:00</span><span id="full-len">0:00</span></div>
        <div class="pctl">
          <button id="full-prev" aria-label="Anterior">${ic('prev', 'xl')}</button>
          <button id="full-toggle" class="play" aria-label="Play sau pauză"></button>
          <button id="full-next" aria-label="Următorul">${ic('next', 'xl')}</button>
        </div>
        <div class="psec">
          <button id="full-shuffle" aria-label="Amestecă">${ic('shuffle')}</button>
          <button id="full-speed" class="speed" aria-label="Viteză">1×</button>
          <button id="full-queue" aria-label="Urmează">${ic('list')}</button>
          <button id="full-pip" aria-label="Imagine în imagine" hidden>${ic('pip')}</button>
          <button id="full-repeat" aria-label="Repetă">${ic('repeat')}</button>
        </div>
      </div>
    </div>
    <div class="lov" id="lov" hidden>
      <div class="ltop"><button class="lbtn" id="l-close" aria-label="Închide">${ic('chevdown')}</button><div class="meta"><b id="l-title"></b><small id="l-author"></small></div><button class="speed" id="l-speed">1×</button><button class="lbtn" id="l-pip" aria-label="Imagine în imagine">${ic('pip', 's')}</button><button class="lbtn" id="l-more" aria-label="Opțiuni">${ic('dots', 's')}</button></div>
      <div class="lmid"><button id="l-prev" aria-label="Anterior">${ic('prev', 'xl')}</button><button class="play" id="l-toggle" aria-label="Play sau pauză"></button><button id="l-next" aria-label="Următorul">${ic('next', 'xl')}</button></div>
      <div class="lbot"><span id="l-pos">0:00</span><input class="seek" id="l-seek" type="range" min="0" max="1000" value="0" aria-label="Poziție"><span id="l-len">0:00</span></div>
    </div>
  </div>
  <div id="sheet" hidden><div class="dim"></div><div class="box"><div class="grab"></div><div id="sheet-body"></div></div></div>
  <div id="toast"></div>
  <audio id="audio"></audio>
  <nav class="tabbar">
    ${TABS.map((t, i) => `<button data-tab="${t.id}" class="${i === 0 ? 'on' : ''}">${ic(t.icon)}${t.label}${t.id === 'queue' ? '<i class="cnt" id="q-badge" hidden></i>' : ''}</button>`).join('')}
  </nav>`;

const player = new Player($('#audio'), $('#video'));
let items: Item[] = [];
let playlists: Playlist[] = [];
let currentTab = 'library';

document.querySelectorAll<HTMLButtonElement>('nav.tabbar button').forEach((b) => b.addEventListener('click', () => {
  // Tapping the active tab again goes back to that tab's first page.
  if (b.dataset.tab === currentTab) { resetTab(currentTab); $(`#tab-${currentTab}`).scrollTo({ top: 0, behavior: 'smooth' }); }
  showTab(b.dataset.tab!);
}));
function resetTab(name: string) {
  if (name === 'library') { openPlaylist = null; reorderMode = false; }
  if (name === 'search') searchView = 'results';
  if (name === 'settings') settingsView = 'root';
}
function showTab(name: string) {
  currentTab = name;
  document.querySelectorAll('nav.tabbar button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  renderTab(name);
}
function renderTab(name = currentTab) {
  if (name === 'library') renderLibrary();
  if (name === 'search') renderSearch();
  if (name === 'queue') renderQueue();
  if (name === 'storage') void renderStorage();
  if (name === 'settings') void renderSettings();
}

async function refresh() {
  [items, playlists] = await Promise.all([allItems(), allPlaylists()]);
  if (currentTab !== 'search') renderTab();
}

// ---------- sheet ----------
type SheetItem = { icon?: string; label: string; danger?: boolean; on?: boolean; run: () => void | Promise<void> };
function sheet(opts: { head?: string; title?: string; items: SheetItem[] }) {
  $('#sheet-body').innerHTML = `${opts.head ? `<div class="head">${opts.head}</div>` : ''}${opts.title ? `<p class="sheet-title">${esc(opts.title)}</p>` : ''}
    ${opts.items.map((a, i) => `<button class="sitem ${a.danger ? 'danger' : ''} ${a.on ? 'on' : ''}" data-i="${i}">${a.icon ? ic(a.icon) : ''}<span>${esc(a.label)}</span>${a.on ? ic('check', 's', 'tick') : ''}</button>`).join('')}`;
  $('#sheet').hidden = false;
  $('#sheet-body').querySelectorAll<HTMLButtonElement>('.sitem').forEach((b) => b.onclick = () => {
    closeSheet();
    void opts.items[Number(b.dataset.i)].run(); // called synchronously: keeps the tap's user activation (needed for Share)
  });
}
/** A sheet with custom content; `bind` wires up its controls. */
function sheetCustom(html: string, bind: (body: HTMLElement) => void) {
  $('#sheet-body').innerHTML = html;
  $('#sheet').hidden = false;
  bind($('#sheet-body'));
}
const closeSheet = () => { $('#sheet').hidden = true; };
$('#sheet .dim').onclick = closeSheet;

let toastTimer = 0;
function toast(msg: string, kind: 'ok' | 'warn' = 'ok') {
  const el = $('#toast');
  el.className = kind === 'warn' ? 'warn' : '';
  el.innerHTML = `${ic(kind === 'ok' ? 'check' : 'info', 's')}<span>${esc(msg)}</span>`;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 2400);
}

// ---------- library ----------
type LibFilter = 'all' | Kind | 'playlists';
let libFilter: LibFilter = 'all';
let libQuery = '';
let openPlaylist: string | null = null;
const SORTS: Record<Sort, string> = { date: 'Recente', title: 'Titlu', size: 'Mărime', duration: 'Durată' };

function sorted(list: Item[]): Item[] {
  const s = getSettings().sort;
  const out = [...list];
  if (s === 'title') out.sort((a, b) => a.title.localeCompare(b.title));
  else if (s === 'size') out.sort((a, b) => b.size - a.size);
  else if (s === 'duration') out.sort((a, b) => b.duration - a.duration);
  else out.sort((a, b) => b.createdAt - a.createdAt);
  return out;
}
function playlistItems(p: Playlist): Item[] { return p.itemIds.map((id) => items.find((i) => i.id === id)).filter((i): i is Item => !!i); }
function visibleItems(): Item[] {
  const pl = openPlaylist ? playlists.find((x) => x.id === openPlaylist) : null;
  const list = pl ? playlistItems(pl) : sorted(items.filter((i) => libFilter === 'all' || i.kind === libFilter));
  const q = libQuery.trim().toLowerCase();
  return q ? list.filter((i) => `${i.title} ${i.author}`.toLowerCase().includes(q)) : list;
}
const totalSize = (list: Item[]) => list.reduce((a, b) => a + b.size, 0);

function itemRow(it: Item, i: number): string {
  const now = player.current?.id === it.id;
  const art = thumbOf(it);
  return `<li class="row ${now ? 'now' : ''}" data-i="${i}">
    <div class="art" ${bg(art)}>${art ? (it.kind === 'video' && !resumeOf(it) ? `<span class="badge">${dur(it.duration)}</span>` : '') : ic(it.kind === 'audio' ? 'music' : 'film')}${resumeBar(it)}</div>
    <div class="meta"><b>${esc(it.title)}</b><small>${now ? `<span class="eq ${player.playing ? '' : 'paused'}"><i></i><i></i><i></i></span>` : ''}${resumeOf(it) ? `<span class="left">Rămas ${dur(resumeOf(it)!.d - resumeOf(it)!.t)}</span>` : pill(it)}${esc(it.author || '')}${it.author ? ' · ' : ''}${it.kind === 'audio' ? dur(it.duration) : mb(it.size)}</small></div>
    <button class="more" data-more="${esc(it.id)}" aria-label="Opțiuni">${ic('dots')}</button>
  </li>`;
}

/** Saved position for an item, if "resume" applies to it. */
function resumeOf(it: Item) {
  const s = getSettings();
  if (!s.resume || it.duration < s.resumeMinMinutes * 60) return undefined;
  const p = positions[it.id];
  return isResumable(p) ? p : undefined;
}
const resumeBar = (it: Item) => { const p = resumeOf(it); return p ? `<div class="rp"><i style="width:${Math.round((p.t / p.d) * 100)}%"></i></div>` : ''; };
let positions = allPositions();
let reorderMode = false;

function renderLibrary() {
  positions = allPositions();
  const t = $('#tab-library');
  const pl = openPlaylist ? playlists.find((x) => x.id === openPlaylist) : null;
  if (openPlaylist && !pl) openPlaylist = null;
  if (pl && reorderMode) return renderReorder(t, pl);
  if (pl) {
    const list = playlistItems(pl);
    t.innerHTML = `
      <div class="navrow"><button class="back" id="pl-back">${ic('left')}Bibliotecă</button><button class="btn-ico" id="pl-more" aria-label="Opțiuni">${ic('dots', 's')}</button></div>
      <h1>${esc(pl.name)}</h1>
      <div class="sub">${list.length} elemente · ${mb(totalSize(list))}${pl.source ? ' · din YouTube' : ''}</div>
      <div class="btns"><button class="btn pri" id="pl-play">${ic('play', 's')}Redă</button><button class="btn" id="pl-shuffle">${ic('shuffle', 's')}Amestecat</button><button class="btn" id="pl-reorder">${ic('sort', 's')}Ordine</button></div>
      <div class="searchbar"><span>${ic('search', 's')}</span><input id="lib-q" type="search" placeholder="Caută în playlist" value="${esc(libQuery)}" autocomplete="off"></div>
      <ul class="list" id="lib-list"></ul>`;
    $('#pl-back').onclick = () => { openPlaylist = null; libQuery = ''; renderLibrary(); };
    $('#pl-play').onclick = () => { const l = visibleItems(); if (l.length) { player.setShuffle(false); void player.playQueue(l, 0); } };
    $('#pl-shuffle').onclick = () => { const l = visibleItems(); if (l.length) { player.setShuffle(true); void player.playQueue(l, Math.floor(Math.random() * l.length)); } };
    $('#pl-reorder').onclick = () => { reorderMode = true; libQuery = ''; renderLibrary(); };
    $('#pl-more').onclick = () => sheet({ title: pl.name, items: [
      { icon: 'sort', label: 'Reordonează', run: () => { reorderMode = true; libQuery = ''; renderLibrary(); } },
      { icon: 'edit', label: 'Redenumește', run: async () => { const n = prompt('Nume nou', pl.name)?.trim(); if (n) { pl.name = n; await putPlaylist(pl); await refresh(); } } },
      { icon: 'trash', label: 'Șterge playlistul (fișierele rămân)', danger: true, run: async () => { if (confirm(`Ștergi playlistul „${pl.name}”?`)) { await deletePlaylist(pl.id); openPlaylist = null; await refresh(); } } },
      { icon: 'trash', label: 'Șterge playlistul și fișierele', danger: true, run: async () => {
        if (!confirm(`Ștergi playlistul „${pl.name}” și cele ${pl.itemIds.length} fișiere de pe telefon?`)) return;
        await removeItems([...pl.itemIds], false); await deletePlaylist(pl.id); openPlaylist = null; await refresh();
      } },
    ] });
  } else {
    const isPl = libFilter === 'playlists';
    t.innerHTML = `
      <div class="navrow"><span></span><button class="btn-ico" id="lib-action" aria-label="${isPl ? 'Playlist nou' : 'Sortare'}">${ic(isPl ? 'plus' : 'sort', 's')}</button></div>
      <h1>Bibliotecă</h1>
      <div class="sub">${isPl ? `${playlists.length} playlisturi` : `${items.length} elemente · ${mb(totalSize(items))}`}</div>
      <div class="searchbar"><span>${ic('search', 's')}</span><input id="lib-q" type="search" placeholder="Caută în bibliotecă" value="${esc(libQuery)}" autocomplete="off"></div>
      <div class="seg">${(['all', 'audio', 'video', 'playlists'] as const).map((f) => `<button data-f="${f}" class="${libFilter === f ? 'on' : ''}">${{ all: 'Toate', audio: 'Muzică', video: 'Video', playlists: 'Playlisturi' }[f]}</button>`).join('')}</div>
      ${isPl ? '' : `<div class="toolbar"><button id="lib-sort">Sortate după: <b>${SORTS[getSettings().sort]}</b></button><button class="act" id="lib-shuffle">${ic('shuffle', 's')}Amestecă tot</button></div>`}
      <div id="lib-list"></div>`;
    t.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.onclick = () => { libFilter = b.dataset.f as LibFilter; renderLibrary(); });
    $('#lib-action').onclick = () => isPl ? newPlaylist() : sortSheet();
    document.getElementById('lib-sort')?.addEventListener('click', sortSheet);
    document.getElementById('lib-shuffle')?.addEventListener('click', () => {
      const l = visibleItems();
      if (!l.length) return;
      player.setShuffle(true);
      void player.playQueue(l, Math.floor(Math.random() * l.length));
    });
  }
  ($('#lib-q') as HTMLInputElement).oninput = (e) => { libQuery = (e.target as HTMLInputElement).value; renderLibList(); };
  renderLibList();
}

/** Playlist reorder mode: hold the ≡ handle and drag; ✕ removes from the playlist (the file stays). */
function renderReorder(t: HTMLElement, pl: Playlist) {
  const list = playlistItems(pl);
  t.innerHTML = `
    <div class="navrow"><button class="back" id="ro-back">${ic('left')}Bibliotecă</button><button class="txt strong" id="ro-done">Gata</button></div>
    <h1>${esc(pl.name)}</h1>
    <div class="sub">${list.length} elemente · ${mb(totalSize(list))} · <span class="acc">Mod reordonare</span></div>
    <ul class="list reorder" id="ro-list">${list.map((it) => `
      <li class="row" data-id="${esc(it.id)}">
        <button class="grip" aria-label="Mută „${esc(it.title)}”">${ic('sort')}</button>
        <div class="art" ${bg(thumbOf(it))}>${thumbOf(it) ? '' : ic(it.kind === 'audio' ? 'music' : 'film')}</div>
        <div class="meta"><b>${esc(it.title)}</b><small>${pill(it)}${dur(it.duration)}</small></div>
        <button class="rm" aria-label="Scoate din playlist">${ic('x', 's')}</button>
      </li>`).join('')}</ul>
    <p class="hint">Trage de ≡ pentru a muta sau atinge ≡ pentru opțiuni · ✕ scoate din playlist</p>`;
  const done = () => { reorderMode = false; renderLibrary(); };
  $('#ro-done').onclick = done;
  $('#ro-back').onclick = () => { reorderMode = false; openPlaylist = null; renderLibrary(); };
  const ul = $('#ro-list');
  ul.querySelectorAll<HTMLButtonElement>('.rm').forEach((b) => b.onclick = async () => {
    const id = b.closest<HTMLElement>('li')!.dataset.id!;
    pl.itemIds = pl.itemIds.filter((x) => x !== id);
    await putPlaylist(pl);
    await refresh();
  });
  // Non-drag alternative (VoiceOver, or a simple tap on ≡): a sheet with move actions.
  const moveTo = async (id: string, to: number) => {
    const ids = [...pl.itemIds];
    const from = ids.indexOf(id);
    to = Math.max(0, Math.min(ids.length - 1, to));
    if (from < 0 || from === to) return;
    ids.splice(from, 1);
    ids.splice(to, 0, id);
    pl.itemIds = ids;
    await putPlaylist(pl);
    await refresh();
  };
  let dragged = false;
  ul.querySelectorAll<HTMLElement>('.grip').forEach((grip) => grip.addEventListener('click', () => {
    if (dragged) { dragged = false; return; }
    const id = grip.closest<HTMLElement>('li')!.dataset.id!;
    const i = pl.itemIds.indexOf(id);
    const last = pl.itemIds.length - 1;
    const it = items.find((x) => x.id === id);
    const acts: SheetItem[] = [];
    if (i > 0) acts.push({ icon: 'chevup', label: 'Mută mai sus', run: () => moveTo(id, i - 1) });
    if (i < last) acts.push({ icon: 'chevdown', label: 'Mută mai jos', run: () => moveTo(id, i + 1) });
    if (i > 1) acts.push({ icon: 'totop', label: 'Mută primul', run: () => moveTo(id, 0) });
    if (i < last - 1) acts.push({ icon: 'tobottom', label: 'Mută ultimul', run: () => moveTo(id, last) });
    if (acts.length) sheet({ title: it ? `${it.title} · poziția ${i + 1} din ${last + 1}` : undefined, items: acts });
  }));
  ul.querySelectorAll<HTMLElement>('.grip').forEach((grip) => grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    dragged = false;
    const li = grip.closest<HTMLElement>('li')!;
    const rows = [...ul.children] as HTMLElement[];
    const from = rows.indexOf(li);
    const h = li.getBoundingClientRect().height;
    const startY = e.clientY;
    const scroller = ul.closest<HTMLElement>('.tab')!;
    const startScroll = scroller.scrollTop;
    let y = startY;
    let to = from;
    li.classList.add('dragging');
    try { grip.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const layout = () => {
      const dy = y - startY + scroller.scrollTop - startScroll;
      if (Math.abs(dy) > 6) dragged = true;
      li.style.transform = `translateY(${dy}px) scale(1.02)`;
      to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / h)));
      rows.forEach((r, i) => {
        if (r === li) return;
        const shift = from < to && i > from && i <= to ? -h : from > to && i < from && i >= to ? h : 0;
        r.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // near the top or bottom edge (above the tab bar), keep scrolling the list while held
    let raf = 0;
    const edgeScroll = () => {
      const box = scroller.getBoundingClientRect();
      const top = box.top + 90, bottom = box.bottom - 130;
      const v = y < top ? -Math.min(14, (top - y) / 5) : y > bottom ? Math.min(14, (y - bottom) / 5) : 0;
      if (v) {
        const before = scroller.scrollTop;
        scroller.scrollTop += v;
        if (scroller.scrollTop !== before) layout();
      }
      raf = requestAnimationFrame(edgeScroll);
    };
    raf = requestAnimationFrame(edgeScroll);
    const move = (ev: PointerEvent) => { y = ev.clientY; layout(); };
    const up = async () => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      rows.forEach((r) => { r.style.transform = ''; });
      li.classList.remove('dragging');
      if (to === from) return;
      const ids = rows.map((r) => r.dataset.id!);
      const [moved] = ids.splice(from, 1);
      ids.splice(to, 0, moved);
      pl.itemIds = ids;
      await putPlaylist(pl);
      await refresh();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up, { once: true });
    grip.addEventListener('pointercancel', up, { once: true });
  }));
}

function sortSheet() {
  const s = getSettings().sort;
  sheet({ title: 'Sortează după', items: (Object.keys(SORTS) as Sort[]).map((k) => ({ label: SORTS[k], on: k === s, run: () => { setSettings({ sort: k }); renderLibrary(); } })) });
}

async function newPlaylist(withItem?: string) {
  const name = prompt('Numele playlistului')?.trim();
  if (!name) return;
  await putPlaylist({ id: `pl-${Date.now()}`, name, itemIds: withItem ? [withItem] : [], createdAt: Date.now() });
  await refresh();
  toast(withItem ? `Adăugat în „${name}”` : `Playlist creat: ${name}`);
}

function renderLibList() {
  const box = document.getElementById('lib-list');
  if (!box) return;
  if (libFilter === 'playlists' && !openPlaylist) {
    const q = libQuery.trim().toLowerCase();
    const list = playlists.filter((p) => !q || p.name.toLowerCase().includes(q));
    box.innerHTML = `<div class="grid2">${list.map((p) => {
      const arts = playlistItems(p).map(thumbOf).filter(Boolean).slice(0, 4);
      const cover = arts.length >= 4 ? `<div class="cover">${arts.map((a) => `<div ${bg(a)}></div>`).join('')}</div>`
        : arts.length ? `<div class="cover one"><div ${bg(arts[0])}></div></div>` : `<div class="cover empty">${ic('music', 'xl')}</div>`;
      return `<button class="card-pl" data-pl="${esc(p.id)}">${cover}<b>${esc(p.name)}</b><small>${p.itemIds.length} elemente${p.source ? ' · YouTube' : ''}</small></button>`;
    }).join('')}<button class="card-pl new" id="pl-new"><div class="cover">${ic('plus', 'xl')}</div><b>Playlist nou</b><small>&nbsp;</small></button></div>`;
    $('#pl-new').onclick = () => void newPlaylist();
    box.querySelectorAll<HTMLButtonElement>('[data-pl]').forEach((b) => b.onclick = () => { openPlaylist = b.dataset.pl!; libQuery = ''; renderLibrary(); $('#tab-library').scrollTo(0, 0); });
    return;
  }
  const list = visibleItems();
  if (!list.length) {
    box.innerHTML = items.length ? `<p class="empty">Nimic găsit pentru „${esc(libQuery)}”.</p>`
      : `<div class="empty">${ic('lib')}Biblioteca ta e goală.<br>Caută ceva în tab-ul „Caută” ca să începi.</div>`;
    return;
  }
  // "Continue" section: started long items, most recent first (main library view only).
  const cont = !openPlaylist && !libQuery.trim()
    ? list.filter((it) => resumeOf(it)).sort((a, b) => positions[b.id].at - positions[a.id].at).slice(0, 5) : [];
  box.innerHTML = cont.length
    ? `<div class="section-t">Continuă</div><ul class="list">${cont.map((it) => itemRow(it, list.indexOf(it))).join('')}</ul>
       <div class="section-t">Toate</div><ul class="list">${list.map(itemRow).join('')}</ul>`
    : `<ul class="list">${list.map(itemRow).join('')}</ul>`;
  box.querySelectorAll<HTMLLIElement>('li[data-i]').forEach((li) => li.onclick = (e) => {
    const more = (e.target as HTMLElement).closest<HTMLElement>('[data-more]');
    if (more) { e.stopPropagation(); itemMenu(more.dataset.more!); return; }
    void player.playQueue(list, Number(li.dataset.i));
  });
}

function itemHead(it: Item): string {
  return `<div class="art" ${bg(thumbOf(it))}>${thumbOf(it) ? '' : ic(it.kind === 'audio' ? 'music' : 'film')}</div>
    <div class="meta"><b>${esc(it.title)}</b><small>${pill(it)}${mb(it.size)}</small></div>`;
}

function itemMenu(id: string) {
  const it = items.find((x) => x.id === id);
  if (!it) return;
  // Load the file now, so "Export" can open the share sheet immediately on tap (iOS needs the tap gesture).
  let file: File | null = null;
  getFile(it.file).then((f) => { file = f; }).catch(() => {});
  const inPl = openPlaylist ? playlists.find((p) => p.id === openPlaylist) : null;
  sheet({ head: itemHead(it), items: [
    { icon: 'play', label: 'Redă', run: () => void player.playQueue(visibleItems().length ? visibleItems() : [it], Math.max(0, visibleItems().findIndex((x) => x.id === id))) },
    { icon: 'next', label: 'Redă următorul', run: async () => { await player.playNext(it); toast('Urmează după piesa curentă'); } },
    { icon: 'pladd', label: 'Adaugă la playlist', run: () => choosePlaylist(id) },
    ...(inPl ? [{ icon: 'x', label: `Scoate din „${inPl.name}”`, run: async () => { inPl.itemIds = inPl.itemIds.filter((x) => x !== id); await putPlaylist(inPl); await refresh(); } }] : []),
    { icon: 'share', label: 'Exportă în Fișiere', run: () => exportItem(it, file) },
    { icon: 'trash', label: 'Șterge de pe telefon', danger: true, run: () => removeItems([id]) },
  ] });
}

function exportItem(it: Item, file: File | null) {
  if (!file) { toast('Fișierul nu e încă pregătit, încearcă din nou', 'warn'); return; }
  const name = `${it.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'fisier'}.${it.kind === 'audio' ? 'm4a' : 'mp4'}`;
  const f = new File([file], name, { type: it.mime || (it.kind === 'audio' ? 'audio/mp4' : 'video/mp4') });
  if (!navigator.canShare?.({ files: [f] })) { toast('Exportul nu e disponibil pe acest dispozitiv', 'warn'); return; }
  navigator.share({ files: [f], title: it.title })
    .then(() => log(`exportat: ${it.title}`))
    .catch((e) => { if ((e as Error).name !== 'AbortError') { log(`export eșuat: ${(e as Error).message}`); toast('Export eșuat', 'warn'); } });
}

function choosePlaylist(itemId: string) {
  sheet({ title: 'Adaugă la playlist', items: [
    ...playlists.map((p) => ({ icon: 'list', label: p.name, on: p.itemIds.includes(itemId), run: async () => { await addToPlaylist(p.id, itemId); await refresh(); toast(`Adăugat în „${p.name}”`); } })),
    { icon: 'plus', label: 'Playlist nou…', run: () => newPlaylist(itemId) },
  ] });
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
type SearchView = 'results' | 'video' | 'playlist';
let searchView: SearchView = 'results';
let searchText = '';
let hits: Hit[] = [];
let searchMore: SearchPage['more'] = null;
let searchStatus = '';
let videoMeta: Meta | null = null;
let videoChoice = '';
let ytList: YtPlaylist | null = null;
let ytListVideo: string | null = null;
const inLibrary = (videoId: string) => items.some((i) => i.videoId === videoId);

function formatChips(): string {
  const q = getSettings().defaultQuality;
  return `<div class="chips">
    <button class="chip" id="s-paste">${ic('clip', 's')}Lipește link</button>
    <button class="chip ${q === 0 ? 'on' : ''}" id="s-audio">${ic('music', 's')}Audio</button>
    <button class="chip ${q > 0 ? 'on' : ''}" id="s-video">${ic('film', 's')}Video ${q > 0 ? q : (Number(localStorage.getItem('oft.lastVideoQ')) || 720)}p</button>
  </div>`;
}
function bindChips() {
  $('#s-paste').onclick = async () => {
    try { const text = await navigator.clipboard.readText(); searchText = text; void runSearch(text); }
    catch { toast('Nu pot citi clipboard-ul. Lipește în câmpul de căutare.', 'warn'); }
  };
  $('#s-audio').onclick = () => { setSettings({ defaultQuality: 0 }); renderSearch(); };
  $('#s-video').onclick = () => {
    const q = getSettings().defaultQuality;
    const last = Number(localStorage.getItem('oft.lastVideoQ')) || 720;
    if (q === 0) { setSettings({ defaultQuality: last }); renderSearch(); return; }
    sheet({ title: 'Calitate video', items: [360, 480, 720, 1080].map((h) => ({ icon: 'film', label: `Video ${h}p`, on: h === q, run: () => { setSettings({ defaultQuality: h }); localStorage.setItem('oft.lastVideoQ', String(h)); renderSearch(); } })) });
  };
}

function hitRow(h: Hit): string {
  const have = inLibrary(h.videoId);
  return `<li class="row wide" data-v="${h.videoId}">
    <div class="art wide" ${bg(h.thumbUrl)}>${h.duration ? `<span class="badge">${dur(h.duration)}</span>` : ''}</div>
    <div class="meta"><b>${esc(h.title)}</b><small>${esc(h.author)}</small></div>
    <button class="dl ${have ? 'done' : ''}" data-q="${h.videoId}" aria-label="${have ? 'În bibliotecă' : 'Descarcă'}">${ic(have ? 'check' : 'down', 's')}</button>
  </li>`;
}

function bindHits(root: ParentNode, list: Hit[]) {
  root.querySelectorAll<HTMLLIElement>('li[data-v]').forEach((li) => li.onclick = async (e) => {
    const h = list.find((x) => x.videoId === li.dataset.v);
    if (!h) return;
    if ((e.target as HTMLElement).closest('[data-q]')) {
      e.stopPropagation();
      const q = getSettings().defaultQuality;
      const n = await queue.add([{ videoId: h.videoId, title: h.title, author: h.author, kind: q > 0 ? 'video' : 'audio', quality: q }]);
      toast(n ? `Adăugat în descărcări · ${qLabel(q)}` : 'Există deja în bibliotecă sau în coadă', n ? 'ok' : 'warn');
      return;
    }
    void openVideo(h.videoId);
  });
}

function renderSearch() {
  const t = $('#tab-search');
  if (searchView === 'video' && videoMeta) return renderVideo(t, videoMeta);
  if (searchView === 'playlist' && ytList) return renderYtPlaylist(t, ytList);
  t.innerHTML = `
    <div class="navrow"></div>
    <h1>Caută</h1>
    <form id="s-form" class="searchbar lg"><span>${ic('search', 's')}</span>
      <input id="s-q" type="search" placeholder="Caută pe YouTube sau lipește un link" value="${esc(searchText)}" autocomplete="off" autocorrect="off" autocapitalize="off" enterkeyhint="search">
      <button type="button" class="clear" id="s-clear" aria-label="Șterge" ${searchText ? '' : 'hidden'}>${ic('x', 's')}</button>
    </form>
    ${formatChips()}
    ${searchStatus ? `<p class="${searchStatus.startsWith('!') ? 'err' : 'muted'}">${esc(searchStatus.replace(/^!/, ''))}</p>` : ''}
    <div id="s-history" ${searchText || hits.length || searchStatus ? 'hidden' : ''}>${historyHtml()}</div>
    <ul class="list" id="s-results">${hits.map(hitRow).join('')}</ul>
    ${searchMore ? '<button class="btn full" id="s-more">Mai multe rezultate</button>' : ''}`;
  const input = $('#s-q') as HTMLInputElement;
  $('#s-form').onsubmit = (e) => { e.preventDefault(); input.blur(); void runSearch(input.value); };
  // Recent searches show while the field is empty.
  const showHistory = () => { const h = $('#s-history'); h.hidden = !!input.value; if (!input.value) { h.innerHTML = historyHtml(); bindHistory(); } };
  input.oninput = () => { $('#s-clear').hidden = !input.value; showHistory(); };
  input.onfocus = () => { if (!input.value) showHistory(); };
  $('#s-clear').onclick = () => { input.value = ''; searchText = ''; hits = []; searchMore = null; searchStatus = ''; renderSearch(); input.focus(); };
  bindHistory();
  bindChips();
  bindHits($('#s-results'), hits);
  document.getElementById('s-more')?.addEventListener('click', async (e) => {
    if (!searchMore) return;
    (e.target as HTMLButtonElement).textContent = 'Se încarcă…';
    const page = await searchMore();
    hits = hits.concat(page.hits); searchMore = page.more;
    const top = $('#tab-search').scrollTop;
    renderSearch();
    $('#tab-search').scrollTop = top;
  });
}

// ---- search history (last 20, only on this phone) ----
type HistEntry = { q: string; at: number };
const HIST_KEY = 'oft.searchHistory';
const getHistory = (): HistEntry[] => { try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); } catch { return []; } };
const saveHistory = (h: HistEntry[]) => localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 20)));
const addHistory = (q: string) => saveHistory([{ q, at: Date.now() }, ...getHistory().filter((e) => e.q.toLowerCase() !== q.toLowerCase())]);
const isLinkText = (q: string) => /^(https?:\/\/|www\.|m\.|youtu)/i.test(q);

function historyHtml(): string {
  const h = getHistory();
  if (!h.length) return `<div class="empty">${ic('search')}Caută un clip, o melodie sau lipește<br>un link de clip sau playlist YouTube.</div>`;
  return `<div class="section-t">Căutări recente <button class="txt" id="h-clear">Șterge tot</button></div>
    <ul class="list hist">${h.map((e, i) => `
      <li data-h="${i}"><span class="hi">${ic(isLinkText(e.q) ? 'link' : 'retry', 's')}</span><span class="hq">${esc(isLinkText(e.q) ? e.q.replace(/^https?:\/\/(www\.)?/, '') : e.q)}</span>
        <button class="hx" data-hx="${i}" aria-label="Șterge căutarea">${ic('x', 's')}</button></li>`).join('')}</ul>
    <p class="hint">Ultimele 20 de căutări, păstrate doar pe telefon.</p>`;
}
function bindHistory() {
  const box = document.getElementById('s-history');
  if (!box) return;
  document.getElementById('h-clear')?.addEventListener('click', () => { saveHistory([]); box.innerHTML = historyHtml(); });
  box.querySelectorAll<HTMLLIElement>('li[data-h]').forEach((li) => li.onclick = (e) => {
    const h = getHistory();
    const x = (e.target as HTMLElement).closest<HTMLElement>('[data-hx]');
    if (x) {
      e.stopPropagation();
      h.splice(Number(x.dataset.hx), 1);
      saveHistory(h);
      box.innerHTML = historyHtml();
      bindHistory();
      return;
    }
    const q = h[Number(li.dataset.h)]?.q;
    if (q) { ($('#s-q') as HTMLInputElement).value = q; void runSearch(q); }
  });
}

async function runSearch(text: string) {
  const s = text.trim();
  searchText = s;
  if (!s) return;
  addHistory(s);
  const looksLikeUrl = /^(https?:\/\/|www\.|m\.|youtu)/i.test(s);
  const listId = parsePlaylistId(s);
  const videoId = looksLikeUrl ? parseVideoId(s) : null;
  searchView = 'results';
  try {
    if ((listId && looksLikeUrl) || /^(PL|OL)[\w-]{10,}$/.test(s)) return await openYtPlaylist(listId!, videoId);
    if (videoId) return await openVideo(videoId);
    if (looksLikeUrl) { searchStatus = '!Linkul nu e recunoscut.'; hits = []; searchMore = null; renderSearch(); return; }
    searchStatus = 'Se caută…'; hits = []; searchMore = null; renderSearch();
    const page = await searchVideos(s);
    hits = page.hits; searchMore = page.more;
    searchStatus = hits.length ? '' : 'Niciun rezultat.';
    renderSearch();
    $('#tab-search').scrollTo(0, 0);
  } catch (e) {
    log(`căutare eșuată: ${(e as Error).message}`);
    searchStatus = `!${(e as Error).message}`;
    renderSearch();
  }
}

async function openVideo(videoId: string) {
  searchStatus = 'Se încarcă detaliile…'; searchView = 'results'; renderSearch();
  try {
    videoMeta = await getMeta(videoId);
    const q = getSettings().defaultQuality;
    videoChoice = q > 0 ? String(pickVideoItag(videoMeta, q) ?? 'audio') : 'audio';
    searchStatus = ''; searchView = 'video';
    renderSearch();
    $('#tab-search').scrollTo(0, 0);
  } catch (e) {
    searchStatus = `!${(e as Error).message}`; renderSearch();
  }
}

function renderVideo(t: HTMLElement, m: Meta) {
  const a = m.audio?.size ?? 0;
  const opts = [
    { key: 'audio', kind: 'a', icon: 'music', title: 'Audio', sub: `M4A · ${Math.round((m.audio?.bitrate ?? 128000) / 1000)} kbps`, size: a },
    ...m.videos.filter((v) => v.height >= 360).map((v) => ({ key: String(v.itag), kind: 'v', icon: 'film', title: `Video ${v.label}`, sub: 'MP4 · H.264', size: v.size + a })),
  ];
  t.innerHTML = `
    <div class="navrow"><button class="back" id="v-back">${ic('left')}Caută</button></div>
    <div class="hero" ${bg(ytThumb(m.videoId, 'hqdefault'))}><span class="dur">${dur(m.duration)}</span></div>
    <p class="h2">${esc(m.title)}</p>
    <div class="sub">${esc(m.author)}${inLibrary(m.videoId) ? ' · în bibliotecă' : ''}</div>
    ${opts.map((o) => `<button class="opt ${o.key === videoChoice ? 'on' : ''}" data-k="${o.key}"><div class="ic ${o.kind}">${ic(o.icon, 's')}</div><div class="meta"><b>${o.title}</b><small>${o.sub}</small></div><span class="sz">${mb(o.size)}</span><span class="radio"></span></button>`).join('')}
    <div style="height:6px"></div>
    <button class="btn pri full" id="v-add">${ic('down', 's')}Descarcă</button>`;
  $('#v-back').onclick = () => { searchView = 'results'; renderSearch(); };
  t.querySelectorAll<HTMLButtonElement>('.opt').forEach((b) => b.onclick = () => { videoChoice = b.dataset.k!; t.querySelectorAll('.opt').forEach((x) => x.classList.toggle('on', x === b)); });
  $('#v-add').onclick = async () => {
    const kind: Kind = videoChoice === 'audio' ? 'audio' : 'video';
    const height = kind === 'video' ? (m.videos.find((x) => x.itag === Number(videoChoice))?.height ?? 360) : 0;
    if (kind === 'video' && items.some((i) => i.id === `${m.videoId}.video`)) {
      if (!confirm('Video-ul există deja. Îl înlocuiești cu această calitate?')) return;
      await removeItems([`${m.videoId}.video`], false);
    }
    const n = await queue.add([{ videoId: m.videoId, title: m.title, author: m.author, kind, quality: height }]);
    toast(n ? `Adăugat în descărcări · ${kind === 'audio' ? 'Audio' : `${height}p`}` : 'Există deja în bibliotecă sau în coadă', n ? 'ok' : 'warn');
  };
}

async function openYtPlaylist(listId: string, videoId: string | null) {
  searchStatus = 'Se încarcă playlistul…'; searchView = 'results'; hits = []; searchMore = null; renderSearch();
  try {
    ytList = await getYtPlaylist(listId);
    ytListVideo = videoId;
    searchStatus = ''; searchView = 'playlist';
    renderSearch();
    $('#tab-search').scrollTo(0, 0);
  } catch (e) {
    if (videoId) return openVideo(videoId); // e.g. YouTube "Mix" lists can't be read; fall back to the video
    searchStatus = `!${(e as Error).message}`; renderSearch();
  }
}

function renderYtPlaylist(t: HTMLElement, p: YtPlaylist) {
  t.innerHTML = `
    <div class="navrow"><button class="back" id="p-back">${ic('left')}Caută</button></div>
    <div class="hero" ${bg(p.hits[0] ? ytThumb(p.hits[0].videoId, 'hqdefault') : '')}></div>
    <p class="h2">${esc(p.title)}</p>
    <div class="sub">Playlist YouTube · ${p.hits.length} clipuri</div>
    ${formatChips()}
    <button class="btn pri full" id="p-all">${ic('down', 's')}Descarcă tot (${p.hits.length})</button>
    ${ytListVideo ? '<div style="height:8px"></div><button class="btn full" id="p-one">Doar clipul din link</button>' : ''}
    <p class="foot">Se creează playlistul „${esc(p.title)}” în bibliotecă, iar clipurile intră în descărcări.</p>
    <ul class="list" id="p-results">${p.hits.map(hitRow).join('')}</ul>`;
  $('#p-back').onclick = () => { searchView = 'results'; renderSearch(); };
  bindChips();
  bindHits($('#p-results'), p.hits);
  document.getElementById('p-one')?.addEventListener('click', () => void openVideo(ytListVideo!));
  $('#p-all').onclick = async () => {
    const q = getSettings().defaultQuality;
    let local = playlists.find((x) => x.source === p.id);
    if (!local) { local = { id: `pl-${Date.now()}`, name: p.title, itemIds: [], source: p.id, createdAt: Date.now() }; await putPlaylist(local); }
    const n = await queue.add(p.hits.map((h) => ({ videoId: h.videoId, title: h.title, author: h.author, kind: q > 0 ? 'video' as const : 'audio' as const, quality: q, playlistId: local!.id })));
    await refresh();
    toast(`${n} descărcări adăugate · ${qLabel(q)}`);
  };
}

// ---------- downloads (queue) ----------
function renderQueue() {
  const t = $('#tab-queue');
  const all = [...queue.jobs].reverse();
  const active = all.filter((j) => j.status !== 'done');
  const done = all.filter((j) => j.status === 'done');
  const working = all.filter((j) => j.status === 'pending' || j.status === 'running').length;
  const errors = all.filter((j) => j.status === 'error').length;
  const status: Record<string, string> = { pending: 'În așteptare', running: '', error: 'Eroare', canceled: 'Anulat' };
  t.innerHTML = `
    <div class="navrow"><span></span>${done.length || all.some((j) => j.status === 'canceled') ? '<button class="txt" id="q-clear">Șterge terminate</button>' : ''}</div>
    <h1>Descărcări</h1>
    <div class="sub">${working ? `${working} în lucru` : 'Nicio descărcare activă'}${errors ? ` · ${errors} ${errors === 1 ? 'eroare' : 'erori'}` : ''}</div>
    ${queue.waitingForWifi && working ? `<div class="note">${ic('wifi', 's')}Aștept Wi-Fi. Descărcările pornesc singure când te conectezi (setarea „Doar pe Wi-Fi”).</div>` : ''}
    ${working ? `<div class="note">${ic('info', 's')}Descărcările merg cât aplicația e deschisă și continuă singure la redeschidere.</div>` : ''}
    ${errors > 1 ? `<button class="btn full" id="q-retry" style="margin-bottom:10px">${ic('retry', 's')}Reîncearcă toate erorile</button>` : ''}
    ${!all.length ? `<div class="empty">${ic('down')}Nicio descărcare.<br>Caută ceva în tab-ul „Caută”.</div>` : ''}
    ${active.map((j) => `
      <div class="qcard" data-j="${esc(j.id)}">
        <div class="row">
          <div class="art wide" ${bg(ytThumb(j.videoId))}></div>
          <div class="meta"><b>${esc(j.title)}</b><small>${j.kind === 'audio' ? '<span class="pill a">AUDIO</span>' : `<span class="pill v">${j.quality}p</span>`}${j.status === 'running' ? esc(j.phase ?? '') : status[j.status]}</small></div>
          ${j.status === 'pending' || j.status === 'running' ? `<button class="icbtn" data-act="cancel" aria-label="Anulează">${ic('x', 's')}</button>`
            : `<button class="icbtn acc" data-act="retry" aria-label="Reîncearcă">${ic('retry', 's')}</button><button class="icbtn" data-act="remove" aria-label="Elimină">${ic('trash', 's')}</button>`}
        </div>
        ${j.status === 'error' && j.error ? `<p class="qerr">${esc(j.error)}</p>` : ''}
        ${j.status === 'running' ? `<div class="bar"><i style="width:${Math.round(j.progress * 100)}%"></i></div>
          <div class="qstat"><span>${j.totalBytes ? `${mb(j.doneBytes ?? 0)} / ${mb(j.totalBytes)}` : ''}</span><span>${j.speed ? `${num(j.speed / 1e6)} MB/s · ` : ''}${Math.round(j.progress * 100)}%</span></div>` : ''}
      </div>`).join('')}
    ${done.length ? `<div class="section-t">Terminate</div><ul class="list">${done.map((j) => `
      <li class="row"><div class="art" ${bg(ytThumb(j.videoId))}></div><div class="meta"><b>${esc(j.title)}</b><small>${ic('check', 's')}Gata${j.size ? ` · ${mb(j.size)}` : ''}</small></div></li>`).join('')}</ul>` : ''}`;
  document.getElementById('q-clear')?.addEventListener('click', () => void queue.clearFinished());
  document.getElementById('q-retry')?.addEventListener('click', () => void queue.retryFailed());
  t.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) => b.onclick = () => {
    const id = b.closest<HTMLElement>('[data-j]')!.dataset.j!;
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
  if (currentTab === 'queue' && !queueRenderPending) {
    queueRenderPending = true;
    setTimeout(() => { queueRenderPending = false; if (currentTab === 'queue') renderQueue(); }, 300);
  }
});
queue.onLibraryChange = () => void refresh();

// ---------- storage ----------
let selectMode = false;
const selected = new Set<string>();

async function renderStorage() {
  const t = $('#tab-storage');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const limit = getSettings().storageLimitGB * 1e9;
  const audio = items.filter((i) => i.kind === 'audio'), video = items.filter((i) => i.kind === 'video');
  const total = totalSize(items);
  const cap = limit || (est?.quota ? total + Math.max(0, est.quota - (est.usage ?? 0)) : total || 1);
  const free = Math.max(0, cap - total);
  const pct = (n: number) => `${Math.min(100, (n / cap) * 100)}%`;
  const bySize = [...items].sort((a, b) => b.size - a.size);
  const selSize = bySize.filter((i) => selected.has(i.id)).reduce((a, b) => a + b.size, 0);
  t.innerHTML = `
    <div class="navrow"><span></span>${items.length ? `<button class="txt" id="st-mode">${selectMode ? 'Gata' : 'Selectează'}</button>` : ''}</div>
    <h1>Stocare</h1>
    <div class="big">${total >= 1e9 ? num(total / 1e9) : Math.round(total / 1e6)} <small>${total >= 1e9 ? 'GB' : 'MB'} ${limit ? `din limita de ${getSettings().storageLimitGB} GB` : 'folosiți'}</small></div>
    <div class="stack"><i style="width:${pct(totalSize(audio))};background:var(--accent)"></i><i style="width:${pct(totalSize(video))};background:var(--video)"></i></div>
    <div class="legend"><span><i style="background:var(--accent)"></i>Audio ${mb(totalSize(audio))}</span><span><i style="background:var(--video)"></i>Video ${mb(totalSize(video))}</span><span><i style="background:var(--surface3)"></i>${limit ? 'Rămas din limită' : 'Liber'} ${mb(free)}</span></div>
    <div class="tiles">
      <div class="tile"><div class="ic" style="background:var(--accent-soft);color:var(--ink)">${ic('music', 's')}</div><b>${audio.length}</b><small>piese audio</small></div>
      <div class="tile"><div class="ic" style="background:rgba(124,108,255,.18);color:var(--video-text)">${ic('film', 's')}</div><b>${video.length}</b><small>video</small></div>
    </div>
    ${bySize.length ? `<div class="section-t">Cele mai mari</div>` : `<div class="empty">${ic('disk')}Nimic descărcat încă.</div>`}
    <ul class="list">${bySize.map((it) => `
      <li class="row" data-id="${esc(it.id)}"><div class="art" ${bg(thumbOf(it))}>${thumbOf(it) ? '' : ic(it.kind === 'audio' ? 'music' : 'film')}</div>
        <div class="meta"><b>${esc(it.title)}</b><small>${pill(it)}${mb(it.size)}</small></div>
        ${selectMode ? `<span class="check ${selected.has(it.id) ? 'on' : ''}">${ic('check', 's')}</span>` : `<span class="more">${ic('dots')}</span>`}</li>`).join('')}</ul>
    ${selectMode && selected.size ? `<div class="floatbar"><button class="btn danger full" id="st-del">${ic('trash', 's')}Șterge ${selected.size} ${selected.size === 1 ? 'element' : 'elemente'} · ${mb(selSize)}</button></div>` : ''}`;
  document.getElementById('st-mode')?.addEventListener('click', () => { selectMode = !selectMode; selected.clear(); void renderStorage(); });
  t.querySelectorAll<HTMLLIElement>('li[data-id]').forEach((li) => li.onclick = () => {
    const id = li.dataset.id!;
    if (!selectMode) { itemMenu(id); return; }
    if (selected.has(id)) selected.delete(id); else selected.add(id);
    void renderStorage();
  });
  document.getElementById('st-del')?.addEventListener('click', async () => {
    await removeItems([...selected]);
    selected.clear(); selectMode = false;
    void renderStorage();
  });
}

// ---------- settings ----------
type SettingsView = 'root' | 'shortcut' | 'log';
let settingsView: SettingsView = 'root';
let lastIp = '';

async function renderSettings() {
  const t = $('#tab-settings');
  if (settingsView === 'shortcut') return renderShortcutHelp(t);
  if (settingsView === 'log') return renderLogPage(t);
  const s = getSettings();
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const opfsFiles = await listFiles().catch(() => []);
  const known = new Set(items.map((i) => i.file));
  const busy = queue.jobs.filter((j) => j.status !== 'done').map((j) => j.id);
  const orphan = opfsFiles.filter((f) => !known.has(f.name) && !busy.some((id) => f.name.startsWith(`${id}.`)));
  const row = (id: string, color: string, icon: string, label: string, val = '', chevron = true) =>
    `<button class="srow" id="${id}"><span class="sq" style="background:${color}">${ic(icon, 's')}</span><span class="lbl">${label}</span><span class="val">${val}${chevron ? ic('right', 's') : ''}</span></button>`;
  t.innerHTML = `
    <div class="navrow"></div>
    <h1>Setări</h1>
    <div class="group-t">Aspect</div>
    <div class="group">
      <div class="themeseg">${(['auto', 'dark', 'light'] as Theme[]).map((th) => `
        <button data-theme="${th}" class="${s.theme === th ? 'on' : ''}"><span class="pv pv-${th}"></span>${{ auto: 'Automat', dark: 'Întunecat', light: 'Luminos' }[th]}</button>`).join('')}</div>
      <div class="sw-label">Culoare de accent</div>
      <div class="swatches">${ACCENTS.map((a) => `<button class="sw ${s.accent === a.key ? 'on' : ''}" data-accent="${a.key}" aria-label="${a.label}" style="background:linear-gradient(135deg,${a.from},${a.to})"></button>`).join('')}</div>
    </div>
    <div class="group-t">Redare</div>
    <div class="group">
      ${row('set-speed', '#ff375f', 'play', 'Viteză implicită', speedLabel(s.speed))}
      <button class="srow tall" id="set-resume"><span class="sq" style="background:#0a84ff">${ic('retry', 's')}</span><span class="lbl">Reia de unde ai rămas<span class="ssub">pentru elemente mai lungi de ${s.resumeMinMinutes} min</span></span><span class="toggle ${s.resume ? 'on' : ''}"></span></button>
      ${row('set-resume-min', '#7c6cff', 'gauge', 'Prag reluare', `${s.resumeMinMinutes} min`)}
    </div>
    <div class="group-t">Descărcări</div>
    <div class="group">
      ${row('set-q', '#ff375f', 'down', 'Format implicit', esc(QUALITY_LABELS[s.defaultQuality] ?? 'Audio'))}
      ${row('set-limit', '#7c6cff', 'gauge', 'Limită de spațiu', s.storageLimitGB ? `${s.storageLimitGB} GB` : 'Fără')}
      <button class="srow" id="set-wifi"><span class="sq" style="background:#32d74b">${ic('wifi', 's')}</span><span class="lbl">Doar pe Wi-Fi</span><span class="toggle ${s.wifiOnly ? 'on' : ''}"></span></button>
    </div>
    <div class="group-t">Partajare din YouTube</div>
    <div class="group">
      ${row('set-help', '#0a84ff', 'share', 'Cum configurez scurtătura')}
      ${row('set-test-link', '#0a84ff', 'link', 'Testează legătura')}
    </div>
    <div class="group-t">Bibliotecă</div>
    <div class="group">
      ${row('set-import', '#ff9f0a', 'doc', 'Importă fișiere')}
      ${row('set-orphans', '#8e8e93', 'trash', 'Curăță fișiere orfane', String(orphan.length), false)}
      ${isNative
        // iOS apps can't get persistent-storage approval (that's a Safari website feature); files stay in the
        // app's own container until the app is deleted.
        ? `<div class="srow"><span class="sq" style="background:#ff9f0a">${ic('shield', 's')}</span><span class="lbl">Fișierele rămân în aplicație</span><span class="val">până o ștergi</span></div>`
        : row('set-persist', '#ff9f0a', 'shield', 'Stocare protejată', persisted ? 'Activă' : 'Cere', !persisted)}
    </div>
    <div class="group-t">Diagnostic</div>
    <div class="group">
      ${row('set-log', '#5e5ce6', 'info', 'Jurnal evenimente')}
      ${row('set-net', '#5e5ce6', 'wifi', 'Testează conexiunea', esc(lastIp))}
      ${isNative ? '' : row('set-relay', '#5e5ce6', 'link', 'Releu (teste pe PC)', esc(new URL(getRelay().url).host))}
    </div>
    <p class="foot">Offline Tube ${__APP_VERSION__} · build ${__BUILD__} · ${isNative ? 'aplicație nativă' : 'web'}</p>
    <input type="file" id="set-file" accept="audio/*,video/*,.m4a,.mp3,.mp4,.mov" multiple hidden>`;
  t.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach((b) => b.onclick = () => { setSettings({ theme: b.dataset.theme as Theme }); applyTheme(); void renderSettings(); });
  t.querySelectorAll<HTMLButtonElement>('[data-accent]').forEach((b) => b.onclick = () => { setSettings({ accent: b.dataset.accent as any }); applyTheme(); void renderSettings(); });
  $('#set-speed').onclick = () => sheet({ title: 'Viteză implicită', items: SPEEDS.map((v) => ({ icon: 'play', label: speedLabel(v), on: v === s.speed, run: () => {
    setSettings({ speed: v });
    // Apply to what's playing unless that item has its own speed.
    if (player.current) { const sp = player.speedFor(player.current); player.el.defaultPlaybackRate = sp; player.el.playbackRate = sp; renderPlayer(); }
    void renderSettings();
  } })) });
  $('#set-resume').onclick = () => { setSettings({ resume: !getSettings().resume }); void renderSettings(); };
  $('#set-resume-min').onclick = () => sheet({ title: 'Reia doar elementele mai lungi de', items: [1, 5, 10, 20, 30].map((m) => ({ icon: 'gauge', label: `${m} min`, on: m === s.resumeMinMinutes, run: () => { setSettings({ resumeMinMinutes: m }); void renderSettings(); } })) });
  $('#set-q').onclick = () => sheet({ title: 'Format implicit', items: [0, 360, 480, 720, 1080].map((q) => ({ icon: q ? 'film' : 'music', label: QUALITY_LABELS[q], on: q === s.defaultQuality, run: () => { setSettings({ defaultQuality: q }); if (q) localStorage.setItem('oft.lastVideoQ', String(q)); void renderSettings(); } })) });
  $('#set-limit').onclick = () => sheet({ title: 'Limită de spațiu', items: [
    ...[0, 5, 10, 20, 50, 100].map((g) => ({ icon: 'gauge', label: g ? `${g} GB` : 'Fără limită', on: g === s.storageLimitGB, run: () => { setSettings({ storageLimitGB: g }); void renderSettings(); } })),
    { icon: 'edit', label: 'Altă valoare…', run: () => { const v = Number(prompt('Limită în GB (0 = fără)', String(s.storageLimitGB))); if (Number.isFinite(v) && v >= 0) { setSettings({ storageLimitGB: Math.round(v) }); void renderSettings(); } } },
  ] });
  $('#set-wifi').onclick = () => { setSettings({ wifiOnly: !getSettings().wifiOnly }); queue.kick(); void renderSettings(); };
  $('#set-help').onclick = () => { settingsView = 'shortcut'; void renderSettings(); t.scrollTo(0, 0); };
  $('#set-test-link').onclick = () => handleIncoming('offlinetube://add?url=https://www.youtube.com/watch?v=aqz-KE-bpKQ');
  $('#set-import').onclick = () => $('#set-file').click();
  $('#set-file').onchange = (e) => void importFiles([...((e.target as HTMLInputElement).files ?? [])]);
  $('#set-orphans').onclick = async () => {
    if (!orphan.length) { toast('Nu există fișiere orfane'); return; }
    for (const f of orphan) await removeFile(f.name);
    log(`șterse ${orphan.length} fișiere orfane`); toast(`Șterse ${orphan.length} fișiere`); void renderSettings();
  };
  document.getElementById('set-persist')?.addEventListener('click', async () => { const ok = await navigator.storage?.persist?.().catch(() => false); log(`persist() → ${ok}`); toast(ok ? 'Stocare protejată activată' : 'Browserul nu a aprobat', ok ? 'ok' : 'warn'); void renderSettings(); });
  $('#set-log').onclick = () => { settingsView = 'log'; void renderSettings(); t.scrollTo(0, 0); };
  $('#set-net').onclick = async () => {
    toast('Testez conexiunea…', 'warn');
    const r = await pingRelay();
    lastIp = r.ok ? (r.egress_ip ?? 'OK') : 'eroare';
    log(`test rețea: ${JSON.stringify(r)}`);
    toast(r.ok ? `Conexiune OK · IP ${r.egress_ip ?? ''}` : `Eroare: ${r.error}`, r.ok ? 'ok' : 'warn');
    void renderSettings();
  };
  document.getElementById('set-relay')?.addEventListener('click', () => {
    const r = getRelay();
    const url = prompt('Adresa releului', r.url)?.trim(); if (!url) return;
    const key = prompt('Cheia releului', r.key)?.trim() ?? '';
    try { setRelay({ url: new URL(url).origin, key }); resetYt(); void renderSettings(); } catch { toast('Adresă invalidă', 'warn'); }
  });
}

function renderShortcutHelp(t: HTMLElement) {
  t.innerHTML = `
    <div class="navrow"><button class="back" id="sh-back">${ic('left')}Setări</button></div>
    <h1>Scurtătură</h1>
    <div class="sub">O singură dată, în aplicația Scurtături (Shortcuts)</div>
    <div class="group"><ol class="steps">
      <li><b>+</b> sus în dreapta → scurtătură nouă.</li>
      <li>Atinge numele de sus → <b>Redenumește</b> → „Offline Tube”.</li>
      <li>Atinge din nou numele → <b>Detalii</b> → activează <b>Afișează în foaia de partajare</b> → Gata.</li>
      <li>Jos, în „Caută acțiuni”, scrie <b>URL</b> și alege <b>Deschide URL-urile</b>.</li>
      <li>Atinge câmpul albastru <b>URL</b>, scrie <code>offlinetube://add?url=</code> și, lipit de text, alege <b>Intrarea scurtăturii</b> din bara de deasupra tastaturii.</li>
      <li><b>Gata</b>.</li>
    </ol></div>
    <div class="group-t">Folosire</div>
    <div class="group"><ol class="steps">
      <li>În YouTube: <b>Distribuie</b> → (dacă nu apare: <b>Mai multe</b>) → <b>Offline Tube</b>.</li>
      <li>Prima dată iOS întreabă dacă permiți deschiderea aplicației → <b>Permite</b>.</li>
      <li>Offline Tube se deschide în „Caută”, cu clipul sau playlistul pregătit.</li>
    </ol></div>`;
  $('#sh-back').onclick = () => { settingsView = 'root'; void renderSettings(); };
}

function renderLogPage(t: HTMLElement) {
  t.innerHTML = `
    <div class="navrow"><button class="back" id="lg-back">${ic('left')}Setări</button><button class="txt" id="lg-copy">Copiază</button></div>
    <h1>Jurnal</h1>
    <div class="sub">Trimite-l când ceva nu merge</div>
    <div class="btns"><button class="btn" id="lg-clear">${ic('trash', 's')}Golește</button></div>
    <pre class="log" id="lg-text"></pre>`;
  renderLogText();
  $('#lg-back').onclick = () => { settingsView = 'root'; void renderSettings(); };
  $('#lg-clear').onclick = () => clearLog();
  $('#lg-copy').onclick = () => {
    navigator.clipboard?.writeText(readLog().map((e) => `${new Date(e.t).toLocaleString('ro-RO')} ${e.msg}`).join('\n'))
      .then(() => toast('Jurnal copiat')).catch(() => toast('Nu pot copia', 'warn'));
  };
}
function renderLogText() {
  const pre = document.getElementById('lg-text');
  if (pre) pre.textContent = readLog().slice().reverse().map((e) => `${new Date(e.t).toLocaleTimeString('ro-RO')}  ${e.msg}`).join('\n') || 'Jurnalul e gol.';
}
onLog(renderLogText);

async function importFiles(files: File[]) {
  for (const f of files) {
    const kind: Kind = f.type.startsWith('video') || /\.(mp4|mov|m4v)$/i.test(f.name) ? 'video' : 'audio';
    const id = `import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const name = `${id}.${f.name.split('.').pop() || 'bin'}`;
    try {
      toast(`Import: ${f.name}`, 'warn');
      await importToOpfs(f, name);
      const duration = await probeDuration(name, kind);
      await putItem({ id, kind, title: f.name.replace(/\.[^.]+$/, ''), author: 'Import', duration, size: f.size, file: name, mime: f.type, createdAt: Date.now() });
      log(`importat: ${f.name} (${mb(f.size)})`);
    } catch (err) {
      log(`import eșuat: ${(err as Error).message}`);
      await removeFile(name);
    }
  }
  toast(`${files.length} ${files.length === 1 ? 'fișier importat' : 'fișiere importate'}`);
  await refresh();
}

async function probeDuration(name: string, kind: Kind): Promise<number> {
  const el = document.createElement(kind === 'video' ? 'video' : 'audio');
  const url = URL.createObjectURL(await getFile(name));
  try {
    el.preload = 'metadata'; el.src = url;
    return await new Promise<number>((res) => { el.onloadedmetadata = () => res(el.duration || 0); el.onerror = () => res(0); setTimeout(() => res(0), 8000); });
  } finally { URL.revokeObjectURL(url); }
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
  closeFull();
  showTab('search');
  void runSearch(found);
}
if (isNative) {
  App.addListener('appUrlOpen', (e) => handleIncoming(e.url));
  App.getLaunchUrl().then((r) => { if (r?.url) handleIncoming(r.url); }).catch(() => {});
}

// ---------- mini + full player ----------
const landscape = matchMedia('(orientation: landscape)');
const fullOpen = () => !$('#full').hidden;

function openFull() {
  const f = $('#full');
  f.classList.add('closing');
  f.hidden = false;
  setPlayerOpen(true);
  syncOrientation();
  renderPlayer();
  setTimeout(() => f.classList.remove('closing'), 30); // let the start position render, then slide up
}
function closeFull() {
  const f = $('#full');
  if (f.hidden) return;
  f.classList.add('closing');
  setPlayerOpen(false);
  lockPortrait();
  setTimeout(() => { f.hidden = true; f.classList.remove('closing'); }, 280);
}
/** Only the open video player may rotate; everything else stays portrait. */
function syncOrientation() {
  if (fullOpen() && player.current?.kind === 'video') allowRotation(); else lockPortrait();
}

function renderPlayer() {
  const it = player.current;
  $('#mini').hidden = !it;
  if (!it) { closeFull(); return; }
  const isVideo = it.kind === 'video';
  const art = thumbOf(it);
  const big = art || (it.videoId ? ytThumb(it.videoId) : '');
  $('#mini-art').style.backgroundImage = art ? `url('${art}')` : '';
  $('#mini-art').innerHTML = art ? '' : ic(isVideo ? 'film' : 'music', 's');
  $('#mini-title').textContent = it.title;
  $('#mini-author').textContent = it.author;
  $('#full-bg').style.backgroundImage = big ? `url('${big}')` : '';
  $('#full-cover').style.backgroundImage = big ? `url('${big}')` : '';
  $('#full-title').textContent = it.title; $('#l-title').textContent = it.title;
  $('#full-author').textContent = it.author; $('#l-author').textContent = it.author;
  const playing = player.playing;
  $('#mini-toggle').innerHTML = ic(playing ? 'pause' : 'play', 'l');
  $('#full-toggle').innerHTML = ic(playing ? 'pause' : 'play', 'xl');
  $('#l-toggle').innerHTML = ic(playing ? 'pause' : 'play', 'xl');
  $('#full-cover').classList.toggle('paused', !playing);
  const full = $('#full');
  full.classList.toggle('video', isVideo);
  full.classList.toggle('land', isVideo && landscape.matches);
  $('#vwrap').hidden = !isVideo;
  $('#full-pip').hidden = !isVideo || !pipSupported();
  $('#l-pip').hidden = !pipSupported();
  $('#full-cover').hidden = isVideo;
  $('#lov').hidden = !(isVideo && landscape.matches) || !overlayVisible;
  const sp = speedLabel(player.speed);
  for (const id of ['#full-speed', '#l-speed']) { $(id).textContent = sp; $(id).classList.toggle('on', player.speed !== 1); }
  // "Resumed from …" banner
  const r = player.resumedFrom;
  $('#full-resume').hidden = r == null;
  if (r != null) $('#full-resume-t').innerHTML = `Reluat de la <b>${dur(r)}</b>`;
  $('#full-shuffle').classList.toggle('on', player.shuffle);
  $('#full-repeat').classList.toggle('on', player.repeat !== 'off');
  $('#full-repeat').innerHTML = ic(player.repeat === 'one' ? 'repeat1' : 'repeat');
  if (fullOpen()) syncOrientation();
  updateTime();
}
let seeking = false;
function updateTime() {
  const el = player.el;
  const d = isFinite(el.duration) ? el.duration : 0;
  const p = d ? el.currentTime / d : 0;
  $('#mini-prog').style.width = `${p * 100}%`;
  if (!fullOpen()) return;
  for (const [pos, len, sk] of [['#full-pos', '#full-len', '#full-seek'], ['#l-pos', '#l-len', '#l-seek']]) {
    $(pos).textContent = dur(el.currentTime);
    $(len).textContent = `-${dur(d - el.currentTime)}`;
    if (!seeking) { const s = $(sk) as HTMLInputElement; s.value = String(p * 1000); s.style.setProperty('--p', `${p * 100}%`); }
  }
}
let lastListRender = 0;
player.onChange = () => {
  renderPlayer();
  if (currentTab === 'library' && !reorderMode && Date.now() - lastListRender > 200) { lastListRender = Date.now(); renderLibList(); }
};
player.onTime = updateTime;
// Video needs a visible surface: open the full player when a video starts (otherwise only audio is heard).
player.onLoad = (it) => {
  if (it.kind === 'video' && !document.hidden && !fullOpen()) openFull();
  $('#full').classList.remove('zoom');
  if (fullOpen()) syncOrientation();
};
$('#mini').onclick = (e) => { if (!(e.target as HTMLElement).closest('button')) openFull(); };
$('#mini-toggle').onclick = () => player.toggle();
$('#mini-next').onclick = () => void player.next();
$('#full-close').onclick = closeFull;
$('#l-close').onclick = closeFull;
for (const id of ['#full-toggle', '#l-toggle']) $(id).onclick = () => { player.toggle(); pokeOverlay(); };
for (const id of ['#full-next', '#l-next']) $(id).onclick = () => { void player.next(); pokeOverlay(); };
for (const id of ['#full-prev', '#l-prev']) $(id).onclick = () => { void player.prev(); pokeOverlay(); };
$('#full-restart').onclick = () => player.restart();
$('#full-shuffle').onclick = () => { player.setShuffle(!player.shuffle); toast(player.shuffle ? 'Amestecare pornită' : 'Amestecare oprită'); };
$('#full-repeat').onclick = () => {
  player.repeat = player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off';
  renderPlayer();
  toast({ off: 'Repetare oprită', all: 'Repetă toată lista', one: 'Repetă piesa curentă' }[player.repeat]);
};
for (const id of ['#full-more', '#l-more']) $(id).onclick = () => { if (player.current) itemMenu(player.current.id); };
for (const id of ['#full-speed', '#l-speed']) $(id).onclick = () => speedSheet();
$('#full-queue').onclick = () => upNextSheet();
for (const id of ['#full-pip', '#l-pip']) $(id).onclick = () => void togglePip();

// Picture in Picture (the native iOS video controls that had this button are replaced by our own).
function pipSupported(): boolean {
  const v = $('#video') as any;
  return !!(document.pictureInPictureEnabled || v.webkitSupportsPresentationMode?.('picture-in-picture'));
}
async function togglePip() {
  const v = $('#video') as any;
  try {
    if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return; }
    if (v.webkitSupportsPresentationMode?.('picture-in-picture')) {
      v.webkitSetPresentationMode(v.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture');
    } else if (v.requestPictureInPicture) {
      await v.requestPictureInPicture();
    } else { toast('PiP nu e disponibil aici', 'warn'); return; }
    log('PiP pornit');
  } catch (e) { log(`PiP eșuat: ${(e as Error).message}`); toast('PiP nu a putut porni', 'warn'); }
}
for (const id of ['#full-seek', '#l-seek']) {
  const sk = $(id) as HTMLInputElement;
  sk.oninput = () => { seeking = true; sk.style.setProperty('--p', `${Number(sk.value) / 10}%`); pokeOverlay(); };
  sk.onchange = () => { seeking = false; const d = player.el.duration; if (isFinite(d)) player.seek((Number(sk.value) / 1000) * d); };
}

function speedSheet() {
  const cur = player.speed;
  let scope: 'all' | 'item' = 'all';
  const render = (body: HTMLElement) => {
    body.innerHTML = `
      <p class="sheet-h">Viteză de redare</p>
      <p class="sheet-sub">Se aplică pieselor și clipurilor; tonul vocii rămâne natural.</p>
      <div class="speeds">${SPEEDS.map((s) => `<button data-s="${s}" class="${s === cur ? 'on' : ''}">${speedLabel(s)}</button>`).join('')}</div>
      <button class="sitem ${scope === 'all' ? 'on' : ''}" data-scope="all">${ic('check', '', scope === 'all' ? 'tickl' : 'blank')}<span>Păstrează viteza pentru toate</span></button>
      <button class="sitem ${scope === 'item' ? 'on' : ''}" data-scope="item">${ic('check', '', scope === 'item' ? 'tickl' : 'blank')}<span>Doar pentru acest element</span></button>`;
    body.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach((b) => b.onclick = () => { scope = b.dataset.scope as 'all' | 'item'; render(body); });
    body.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => b.onclick = () => {
      player.setSpeed(Number(b.dataset.s), scope);
      closeSheet();
      toast(`Viteză ${speedLabel(Number(b.dataset.s))}${scope === 'item' ? ' · doar acest element' : ''}`);
    });
  };
  sheetCustom('', render);
}

function upNextSheet() {
  const cur = player.current;
  if (!cur) return;
  const render = (body: HTMLElement) => {
    const next = player.upcoming();
    const total = next.reduce((a, b) => a + (b.duration || 0), 0);
    const row = (it: Item, n: number) => `
      <li class="row un" data-n="${n}">
        <span class="n">${n + 1}</span>
        <div class="art" ${bg(thumbOf(it))}>${thumbOf(it) ? '' : ic(it.kind === 'audio' ? 'music' : 'film', 's')}</div>
        <div class="meta"><b>${esc(it.title)}</b><small>${pill(it)}${esc(it.author || '')}${it.author ? ' · ' : ''}${dur(it.duration)}</small></div>
        <button class="rm" data-rm="${n}" aria-label="Scoate din coadă">${ic('x', 's')}</button>
      </li>`;
    body.innerHTML = `
      <div class="un-h"><b>Acum se redă</b><span class="un-tags"><span class="tag ${player.shuffle ? 'on' : ''}">${ic('shuffle', 's')}Amestecat</span><span class="tag ${player.repeat !== 'off' ? 'on' : ''}">${ic(player.repeat === 'one' ? 'repeat1' : 'repeat', 's')}Repetă</span></span></div>
      <div class="row un-now"><div class="art" ${bg(thumbOf(cur))}>${thumbOf(cur) ? '' : ic(cur.kind === 'audio' ? 'music' : 'film', 's')}</div>
        <div class="meta"><b>${esc(cur.title)}</b><small><span class="eq ${player.playing ? '' : 'paused'}"><i></i><i></i><i></i></span>${esc(cur.author || '')}${cur.author ? ' · ' : ''}${dur(cur.duration)}</small></div></div>
      <div class="un-h" style="margin-top:14px"><b>Urmează</b><span class="muted small">${next.length ? `${next.length} ${next.length === 1 ? 'element' : 'elemente'} · ${Math.round(total / 60)} min` : ''}</span></div>
      ${next.length ? `<ul class="list">${next.map(row).join('')}</ul><p class="hint">Atinge un element ca să sari la el · ✕ îl scoate din coadă</p>`
        : `<p class="hint">Nu mai urmează nimic${player.repeat === 'all' ? ' (lista se reia de la început)' : ''}.</p>`}`;
    body.querySelectorAll<HTMLLIElement>('li[data-n]').forEach((li) => li.onclick = (e) => {
      const rm = (e.target as HTMLElement).closest<HTMLElement>('[data-rm]');
      const n = Number(li.dataset.n);
      if (rm) { e.stopPropagation(); player.removeAt(player.index + 1 + n); render(body); return; }
      closeSheet();
      void player.jumpTo(player.index + 1 + n);
    });
  };
  sheetCustom('', render);
}

// Video: double-tap toggles a bigger, cropped view (portrait). In landscape a tap shows/hides the controls.
let overlayVisible = true;
let overlayTimer = 0;
function pokeOverlay() {
  if (!$('#full').classList.contains('land')) return;
  overlayVisible = true;
  $('#lov').hidden = false;
  clearTimeout(overlayTimer);
  overlayTimer = window.setTimeout(() => { if (player.playing && !seeking) { overlayVisible = false; $('#lov').hidden = true; } }, 3000);
}
let lastTap = 0;
$('#vwrap').addEventListener('click', () => {
  if ($('#full').classList.contains('land')) { if ($('#lov').hidden) pokeOverlay(); return; }
  const now = Date.now();
  if (now - lastTap < 320) {
    const z = $('#full').classList.toggle('zoom');
    const hint = $('#vhint');
    hint.textContent = z ? 'Dublu-tap: normal' : 'Dublu-tap: mărește';
    hint.classList.add('show');
    setTimeout(() => hint.classList.remove('show'), 1500);
    lastTap = 0;
  } else lastTap = now;
});
$('#lov').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button, input')) return;
  overlayVisible = false; $('#lov').hidden = true; clearTimeout(overlayTimer);
});
let wasLand = landscape.matches;
const onRotate = () => { if (landscape.matches === wasLand) return; wasLand = landscape.matches; renderPlayer(); if (landscape.matches) pokeOverlay(); };
landscape.addEventListener('change', onRotate);
window.addEventListener('resize', onRotate); // some WebViews only report the rotation as a resize
// Swipe down on the full player to close it (portrait only).
let touchY = 0;
$('#full').addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
$('#full').addEventListener('touchend', (e) => {
  const dy = e.changedTouches[0].clientY - touchY;
  if (dy > 90 && !landscape.matches && !(e.target as HTMLElement).closest('input, video, .vwrap')) closeFull();
}, { passive: true });

// ---------- accessibility: mirror the visual `.on` state for VoiceOver ----------
const PRESSABLE = '.seg button, .themeseg button, .sw, .speeds button, .opt, #s-audio, #s-video, #full-shuffle, #full-repeat';
function syncA11y() {
  const set = (el: Element, attr: string, v: string) => { if (el.getAttribute(attr) !== v) el.setAttribute(attr, v); };
  document.querySelectorAll('nav.tabbar button').forEach((b) => {
    if (b.classList.contains('on')) set(b, 'aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.querySelectorAll(PRESSABLE).forEach((b) => set(b, 'aria-pressed', String(b.classList.contains('on'))));
  // option lists in sheets (sort order, speed scope): only when the list shows a current choice
  document.querySelectorAll('#sheet-body').forEach((body) => {
    const opts = body.querySelectorAll('.sitem');
    if (![...opts].some((o) => o.classList.contains('on'))) return;
    opts.forEach((o) => set(o, 'aria-pressed', String(o.classList.contains('on'))));
  });
  document.querySelectorAll('.srow').forEach((r) => {
    const tg = r.querySelector('.toggle');
    if (!tg) return;
    set(r, 'role', 'switch');
    set(r, 'aria-checked', String(tg.classList.contains('on')));
  });
  document.querySelectorAll('li.row').forEach((li) => {
    const ck = li.querySelector(':scope > .check');
    if (!ck) return;
    set(li, 'role', 'checkbox');
    set(li, 'aria-checked', String(ck.classList.contains('on')));
  });
  // tappable rows: expose the title block as the button (the row itself holds other buttons)
  document.querySelectorAll('li[data-i] > .meta, li[data-v] > .meta, li[data-n] > .meta, li[data-id]:not([role]) > .meta, li[data-h] > .hq').forEach((m) => {
    if (m.closest('#ro-list')) return;
    set(m, 'role', 'button');
  });
}
let a11yQueued = false;
new MutationObserver(() => {
  if (a11yQueued) return;
  a11yQueued = true;
  queueMicrotask(() => { a11yQueued = false; syncA11y(); });
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
syncA11y();

// ---------- lifecycle logging (helps diagnose iOS background behaviour) ----------
document.addEventListener('visibilitychange', () => log(`visibility: ${document.visibilityState}`));
window.addEventListener('online', () => log('online'));
window.addEventListener('offline', () => log('offline'));
log(`pornire aplicație ${__APP_VERSION__} (${isNative ? 'nativ' : 'web'})`);

void refresh().then(() => queue.init());
