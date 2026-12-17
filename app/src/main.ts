import './style.css';
import { allItems, deleteItem, putItem, type Item, type Kind } from './db';
import { getFile, importToOpfs, listFiles, removeFile, supportsWritable } from './files';
import { clearLog, log, onLog, readLog } from './log';
import { Player } from './player';
import { getRelay, pingRelay, relayFetch, setRelay } from './relay';
import { isNative } from './native-http';
import { downloadToLibrary, getMeta, parseVideoId, resetYt, type Meta } from './yt';

// ---------- helpers ----------
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const mb = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`;
const dur = (s: number) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`; };
const thumbUrls = new Map<string, string>();
const thumbOf = (it: Item) => {
  if (!it.thumb) return '';
  if (!thumbUrls.has(it.id)) thumbUrls.set(it.id, URL.createObjectURL(it.thumb));
  return thumbUrls.get(it.id)!;
};

// ---------- shell ----------
$('#app').innerHTML = `
  <header><h1>Ofline Tube</h1><span id="hdr-storage"></span></header>
  <main>
    <section id="tab-library" class="tab active"></section>
    <section id="tab-download" class="tab"></section>
    <section id="tab-storage" class="tab"></section>
    <section id="tab-test" class="tab"></section>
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
  <audio id="audio"></audio>
  <nav>
    <button data-tab="library" class="active">📚<span>Bibliotecă</span></button>
    <button data-tab="download">⬇️<span>Descarcă</span></button>
    <button data-tab="storage">💾<span>Stocare</span></button>
    <button data-tab="test">🧪<span>Test</span></button>
  </nav>`;

const player = new Player($('#audio'), $('#video'));
let items: Item[] = [];
let filter: 'all' | Kind = 'all';

document.querySelectorAll<HTMLButtonElement>('nav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab!)));
function showTab(name: string) {
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.tab === name));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'storage') void renderStorage();
  if (name === 'test') void renderTest();
}

async function refresh() {
  items = await allItems();
  renderLibrary();
  const total = items.reduce((a, b) => a + b.size, 0);
  $('#hdr-storage').textContent = items.length ? `${items.length} · ${mb(total)}` : '';
}

// ---------- library ----------
function renderLibrary() {
  const list = items.filter((i) => filter === 'all' || i.kind === filter);
  $('#tab-library').innerHTML = `
    <div class="chips">
      ${(['all', 'audio', 'video'] as const).map((f) => `<button data-f="${f}" class="${filter === f ? 'on' : ''}">${{ all: 'Toate', audio: 'Muzică', video: 'Video' }[f]}</button>`).join('')}
    </div>
    ${list.length ? '' : `<p class="empty">Biblioteca e goală.<br>Descarcă ceva din tab-ul „Descarcă” sau importă un fișier din tab-ul „Test”.</p>`}
    <ul class="list">${list.map((it, i) => `
      <li data-i="${i}" class="${player.current?.id === it.id ? 'now' : ''}">
        <div class="art">${it.thumb ? `<img src="${thumbOf(it)}" alt="">` : (it.kind === 'audio' ? '🎵' : '🎬')}</div>
        <div class="meta"><b>${esc(it.title)}</b><small>${esc(it.author || '')} · ${dur(it.duration)} · ${mb(it.size)} · ${it.kind === 'audio' ? 'audio' : 'video ' + (it.quality ?? '')}</small></div>
        <button class="del" data-del="${esc(it.id)}" aria-label="Șterge">🗑</button>
      </li>`).join('')}</ul>`;
  $('#tab-library').querySelectorAll<HTMLButtonElement>('.chips button').forEach((b) => b.onclick = () => { filter = b.dataset.f as any; renderLibrary(); });
  $('#tab-library').querySelectorAll<HTMLLIElement>('.list li').forEach((li) => li.onclick = (e) => {
    const del = (e.target as HTMLElement).closest<HTMLElement>('[data-del]');
    if (del) { e.stopPropagation(); void removeItems([del.dataset.del!]); return; }
    void player.playQueue(list, Number(li.dataset.i));
  });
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
  await refresh();
}

// ---------- download ----------
let meta: Meta | null = null;
let abort: AbortController | null = null;
function renderDownload() {
  const t = $('#tab-download');
  t.innerHTML = `
    <form id="dl-form" class="row">
      <input id="dl-url" type="url" inputmode="url" placeholder="Lipește link YouTube" autocomplete="off" required>
      <button type="submit">Caută</button>
    </form>
    <div id="dl-result"></div>`;
  $('#dl-form').onsubmit = async (e) => {
    e.preventDefault();
    const id = parseVideoId(($('#dl-url') as HTMLInputElement).value);
    const out = $('#dl-result');
    if (!id) { out.innerHTML = `<p class="err">Link nerecunoscut.</p>`; return; }
    out.innerHTML = `<p>Caut…</p>`;
    try {
      meta = await getMeta(id);
      renderMeta();
    } catch (err) {
      log(`getMeta eșuat: ${(err as Error).message}`);
      out.innerHTML = `<p class="err">${esc((err as Error).message)}</p><p><small>Verifică releul în tab-ul „Test”.</small></p>`;
    }
  };
}
function renderMeta() {
  if (!meta) return;
  const m = meta;
  const exists = (k: Kind) => items.some((i) => i.id === `${m.videoId}.${k}`);
  $('#dl-result').innerHTML = `
    <div class="card">
      ${m.thumbUrl ? `<div class="thumb-ph">🎬</div>` : ''}
      <b>${esc(m.title)}</b><small>${esc(m.author)} · ${dur(m.duration)}</small>
      <label class="opt"><input type="radio" name="kind" value="audio" checked> Audio M4A (${mb(m.audio?.size ?? 0)})${exists('audio') ? ' · <i>există deja</i>' : ''}</label>
      ${m.videos.map((v) => `<label class="opt"><input type="radio" name="kind" value="${v.itag}"> Video ${v.label} H.264 (${mb(v.size + (m.audio?.size ?? 0))})</label>`).join('')}
      ${exists('video') ? '<small><i>Video deja în bibliotecă — va fi înlocuit.</i></small>' : ''}
      <div class="row"><button id="dl-go">Descarcă</button><button id="dl-cancel" hidden>Anulează</button></div>
      <div id="dl-prog" hidden><progress max="1" value="0"></progress><small id="dl-phase"></small></div>
    </div>`;
  $('#dl-go').onclick = async () => {
    const v = (document.querySelector('input[name=kind]:checked') as HTMLInputElement).value;
    const kind: Kind = v === 'audio' ? 'audio' : 'video';
    abort = new AbortController();
    $('#dl-go').hidden = true; $('#dl-cancel').hidden = false; $('#dl-prog').hidden = false;
    const bar = $('#dl-prog progress') as HTMLProgressElement;
    try {
      await downloadToLibrary(m, kind, kind === 'video' ? Number(v) : null, (p) => {
        bar.value = p.fraction;
        $('#dl-phase').textContent = `${p.phase} · ${Math.round(p.fraction * 100)}%`;
      }, abort.signal);
      $('#dl-phase').textContent = '✅ Gata — e în bibliotecă';
      await refresh();
    } catch (err) {
      const msg = (err as Error).name === 'AbortError' ? 'Anulat' : (err as Error).message;
      log(`descărcare eșuată: ${msg}`);
      $('#dl-phase').textContent = `❌ ${msg}`;
    } finally {
      $('#dl-go').hidden = false; $('#dl-cancel').hidden = true; abort = null;
    }
  };
  $('#dl-cancel').onclick = () => abort?.abort();
  // Thumbnail preview via relay (YouTube images are not CORS-friendly for storage).
  if (m.thumbUrl) {
    relayFetch(m.thumbUrl).then((r) => r.ok ? r.blob() : null).then((b) => {
      const ph = document.querySelector('.thumb-ph');
      if (b && ph) ph.outerHTML = `<img class="thumb" src="${URL.createObjectURL(b)}" alt="">`;
    }).catch(() => {});
  }
}

// ---------- storage ----------
async function renderStorage() {
  const t = $('#tab-storage');
  const est = await navigator.storage?.estimate?.().catch(() => null);
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const sum = (k?: Kind) => items.filter((i) => !k || i.kind === k).reduce((a, b) => a + b.size, 0);
  const sorted = [...items].sort((a, b) => b.size - a.size);
  t.innerHTML = `
    <div class="card">
      <div class="row between"><span>Total bibliotecă</span><b>${mb(sum())}</b></div>
      <div class="row between"><span>Muzică/audio</span><span>${mb(sum('audio'))}</span></div>
      <div class="row between"><span>Video</span><span>${mb(sum('video'))}</span></div>
      ${est ? `<div class="row between"><span>Folosit de aplicație (browser)</span><span>${mb(est.usage ?? 0)}</span></div>
      <div class="row between"><span>Cotă disponibilă</span><span>${mb(est.quota ?? 0)}</span></div>` : ''}
      <div class="row between"><span>Stocare persistentă</span><span>${persisted ? '✅ da' : '⚠️ nu'}</span></div>
    </div>
    <div class="row"><button id="st-sel-all">Selectează tot</button><button id="st-del" class="danger">Șterge selectate</button></div>
    <ul class="list compact">${sorted.map((it) => `
      <li><label><input type="checkbox" value="${esc(it.id)}"> <span class="meta"><b>${esc(it.title)}</b><small>${it.kind} · ${mb(it.size)}</small></span></label></li>`).join('')}</ul>`;
  $('#st-sel-all').onclick = () => t.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c) => c.checked = true);
  $('#st-del').onclick = async () => {
    const ids = [...t.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map((c) => c.value);
    if (!ids.length) return;
    await removeItems(ids);
    await renderStorage();
  };
}

// ---------- test / diagnostics ----------
async function renderTest() {
  const t = $('#tab-test');
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const relay = getRelay();
  const opfsFiles = await listFiles().catch(() => []);
  const orphan = opfsFiles.filter((f) => !items.some((i) => i.file === f.name));
  t.innerHTML = `
    <div class="card">
      <b>Mediu</b>
      <div class="row between"><span>Mod</span><span>${isNative ? '📱 aplicație nativă' : standalone ? '✅ web app pe Home Screen' : '❌ deschisă în browser'}</span></div>
      <div class="row between"><span>Online</span><span>${navigator.onLine ? 'da' : 'nu (offline)'}</span></div>
      <div class="row between"><span>OPFS scriere (createWritable)</span><span>${supportsWritable() ? '✅' : '❌'}</span></div>
      <div class="row between"><span>Media Session</span><span>${'mediaSession' in navigator ? '✅' : '❌'}</span></div>
      <div class="row between"><span>Service Worker</span><span>${navigator.serviceWorker?.controller ? '✅ activ' : '⏳ încă nu'}</span></div>
      <div class="row between"><span>Stocare persistentă</span><span>${persisted ? '✅' : '❌'} <button id="t-persist">Cere</button></span></div>
      <div class="row between"><span>Fișiere OPFS / orfane</span><span>${opfsFiles.length} / ${orphan.length} ${orphan.length ? '<button id="t-orphans">Curăță</button>' : ''}</span></div>
      <small class="ua">${esc(navigator.userAgent)}</small>
    </div>
    <div class="card">
      <b>Test A — import fișier local (fără YouTube)</b>
      <input id="t-file" type="file" accept="audio/*,video/*,.m4a,.mp3,.mp4,.mov" multiple>
      <small id="t-file-status"></small>
    </div>
    <div class="card">
      <b>${isNative ? 'Rețea' : 'Releu'}</b>
      ${isNative ? '<small>Aplicația nativă descarcă direct de pe telefon, fără releu.</small>' : `
      <label>Adresă <input id="r-url" type="url" inputmode="url" value="${esc(relay.url)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <label>Cheie <input id="r-key" type="text" value="${esc(relay.key)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>`}
      <div class="row"><button id="r-ping">${isNative ? 'Testează conexiunea' : 'Salvează și testează'}</button></div>
      <small id="r-status"></small>
    </div>
    <div class="card">
      <div class="row between"><b>Jurnal evenimente</b><span><button id="t-copy">Copiază</button><button id="t-clear">Golește</button></span></div>
      <pre id="t-log"></pre>
    </div>`;
  renderLog();
  $('#t-persist').onclick = async () => { const ok = await navigator.storage.persist(); log(`persist() → ${ok}`); void renderTest(); };
  const orphans = document.getElementById('t-orphans');
  if (orphans) orphans.onclick = async () => { for (const f of orphan) await removeFile(f.name); log(`șterse ${orphan.length} fișiere orfane`); void renderTest(); };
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
    if (isNative) {
      $('#r-status').textContent = 'Testez…';
      const r = await pingRelay();
      $('#r-status').textContent = r.ok ? `✅ Conexiune directă · IP telefon: ${r.egress_ip}` : `❌ ${r.error}`;
      log(`test rețea nativă: ${JSON.stringify(r)}`);
      return;
    }
    // Clean up what the phone keyboard may have added (spaces, capitals in the host).
    let url = ($('#r-url') as HTMLInputElement).value.replace(/\s+/g, '');
    // Generated keys are lowercase; undo the keyboard's automatic capital letter.
    const key = ($('#r-key') as HTMLInputElement).value.replace(/\s+/g, '').toLowerCase();
    if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
    let parsed: URL;
    try { parsed = new URL(url); } catch { $('#r-status').textContent = '❌ Adresă invalidă'; return; }
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') { $('#r-status').textContent = '❌ Adresa trebuie să înceapă cu https://'; return; }
    setRelay({ url: parsed.origin, key });
    resetYt();
    ($('#r-url') as HTMLInputElement).value = parsed.origin;
    $('#r-status').textContent = `Testez ${parsed.origin} …`;
    const r = await pingRelay();
    $('#r-status').textContent = r.ok ? `✅ OK · IP ieșire: ${r.egress_ip ?? '?'}${r.colo ? ' · ' + r.colo : ''}`
      : r.error === 'bad key' ? '❌ Cheie greșită' : `❌ ${r.error} (adresa: ${parsed.origin})`;
    log(`ping releu ${parsed.origin}: ${JSON.stringify(r)}`);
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
  document.querySelectorAll('#tab-library .list li').forEach((li) => li.classList.remove('now'));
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
player.onChange = () => { renderPlayer(); renderLibrary(); };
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
window.addEventListener('pagehide', () => log('pagehide'));
window.addEventListener('pageshow', (e) => log(`pageshow (din cache: ${(e as PageTransitionEvent).persisted})`));
window.addEventListener('online', () => log('online'));
window.addEventListener('offline', () => log('offline'));
log(`pornire aplicație (standalone=${matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true})`);

renderDownload();
void refresh();
