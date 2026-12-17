// Fetch wrapper that sends every request through the Ofline_Tube relay.
// The relay is needed because YouTube does not allow CORS for foreign origins.

import { isNative, nativeFetch } from './native-http';

const KEY = 'oft.relay';
export type RelayConfig = { url: string; key: string };

export function getRelay(): RelayConfig {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (c?.url) return c;
  } catch { /* ignore */ }
  // Default: local relay during development, the deployed relay (address is not secret) otherwise.
  return location.hostname === 'localhost'
    ? { url: 'http://localhost:8787', key: 'dev-key' }
    : { url: 'https://ofline-tube-relay.busaga-danut.workers.dev', key: '' };
}

export function setRelay(c: RelayConfig): void {
  localStorage.setItem(KEY, JSON.stringify({ url: c.url.trim().replace(/\/+$/, ''), key: c.key.trim() }));
}

function headersToObject(h?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!h) return out;
  new Headers(h).forEach((v, k) => { out[k.toLowerCase()] = v; });
  return out;
}

export async function relayFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  // In the native iOS app, go straight to YouTube from the phone; the relay is only for the web version.
  if (isNative) return nativeFetch(input, init);
  const cfg = getRelay();
  let url: string;
  let method = init.method;
  let body: BodyInit | null | undefined = init.body;
  const hdrs: Record<string, string> = {};

  if (input instanceof Request) {
    url = input.url;
    method ??= input.method;
    Object.assign(hdrs, headersToObject(input.headers));
    if (body == null && method !== 'GET' && method !== 'HEAD') body = await input.clone().arrayBuffer();
  } else {
    url = input.toString();
  }
  // Note: a standalone Headers object keeps "forbidden" headers (User-Agent etc.), so we can forward them.
  Object.assign(hdrs, headersToObject(init.headers));

  const send: Record<string, string> = { 'x-relay-key': cfg.key };
  if (hdrs['range']) { send['range'] = hdrs['range']; delete hdrs['range']; }
  if (hdrs['content-type']) send['content-type'] = hdrs['content-type'];
  send['x-relay-headers'] = JSON.stringify(hdrs);

  return fetch(`${cfg.url}/?url=${encodeURIComponent(url)}`, {
    method: method || 'GET',
    headers: send,
    body: method && method !== 'GET' && method !== 'HEAD' ? body : undefined,
    signal: init.signal,
    cache: 'no-store', // never let the browser HTTP cache serve stale/partial relay responses
  });
}

export async function pingRelay(): Promise<{ ok: boolean; egress_ip?: string; colo?: string; error?: string }> {
  if (isNative) {
    // Native app: no relay. Report the phone's own public IP instead.
    try {
      const r = await nativeFetch('https://api.ipify.org?format=json');
      return { ok: true, egress_ip: (await r.json()).ip, colo: 'telefon (nativ, fără releu)' };
    } catch (e) { return { ok: false, error: (e as Error).message }; }
  }
  const cfg = getRelay();
  try {
    const r = await fetch(`${cfg.url}/ping`, { headers: { 'x-relay-key': cfg.key } });
    const j = await r.json();
    return r.ok ? j : { ok: false, error: j.error || `HTTP ${r.status}` };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
