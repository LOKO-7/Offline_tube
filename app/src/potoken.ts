// PO token ("Proof of Origin") generation with BotGuard, run inside this app's own web engine.
// YouTube may require it for googlevideo downloads: without it, a session can fetch only the first
// ~1–2 MB of a file and then gets HTTP 403 (observed on the iPhone 18.12.2026).
// Flow (see bgutils-js README): WAA Create challenge → run BotGuard VM → snapshot → GenerateIT
// (integrity token) → WebPoMinter → mint(contentBinding).
import { BotGuardClient, getChallenge } from 'bgutils-js/botguard';
import { WebPoMinter } from 'bgutils-js/webpo';
import { buildURL, getHeaders } from 'bgutils-js/utils';
import { relayFetch } from './relay';
import { log } from './log';

// YouTube's WAA request key (same as the YouTube web player / yt-dlp providers use).
const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';

type MinterState = { minter: WebPoMinter; refreshAt: number };
let state: Promise<MinterState> | null = null;

async function createMinter(): Promise<MinterState> {
  const t0 = performance.now();
  const challenge = await getChallenge({ requestKey: REQUEST_KEY, fetchFunction: relayFetch as any });
  let js = challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
  if (!js && challenge.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue) {
    const u = challenge.interpreterUrl.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;
    js = await (await relayFetch(u.startsWith('//') ? `https:${u}` : u)).text();
  }
  if (!js || !challenge.program || !challenge.globalName) throw new Error('BotGuard: provocare incompletă');
  // Load the BotGuard VM into this page.
  new Function(js)();
  const bg = await BotGuardClient.create({ program: challenge.program, globalName: challenge.globalName, globalObject: globalThis });
  const webPoSignalOutput: unknown[] = [];
  const botguardResponse = await bg.snapshot({ webPoSignalOutput: webPoSignalOutput as any });
  const r = await relayFetch(buildURL('GenerateIT'), {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify([REQUEST_KEY, botguardResponse]),
  });
  if (!r.ok) throw new Error(`GenerateIT HTTP ${r.status}`);
  const [integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken] = await r.json();
  if (!integrityToken) throw new Error('BotGuard: fără integrity token');
  const minter = await WebPoMinter.create({ integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken }, webPoSignalOutput as any);
  const ttl = Math.max(60, (estimatedTtlSecs ?? 3600) - (mintRefreshThreshold ?? 300));
  log(`BotGuard pregătit în ${((performance.now() - t0) / 1000).toFixed(1)} s (valabil ~${Math.round(ttl / 60)} min)`);
  return { minter, refreshAt: Date.now() + ttl * 1000 };
}

async function getMinter(): Promise<WebPoMinter> {
  if (state) {
    const s = await state.catch(() => null);
    if (s && Date.now() < s.refreshAt) return s.minter;
  }
  state = createMinter();
  state.catch(() => { state = null; });
  return (await state).minter;
}

/** Mint a PO token bound to `binding` (visitor data for the session, or a video ID). */
export async function mintPoToken(binding: string): Promise<string> {
  const minter = await getMinter();
  return minter.mintAsWebsafeString(binding);
}
