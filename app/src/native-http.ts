// Native HTTP for the iOS app (Capacitor). Requests go out from the phone itself (its own IP),
// with no CORS restrictions — so no relay is needed and YouTube sees a normal mobile/home IP.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

function headersToObject(h?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (h) new Headers(h).forEach((v, k) => { out[k] = v; });
  return out;
}

function isBinaryUrl(url: string): boolean {
  const host = new URL(url).hostname;
  return host.endsWith('.googlevideo.com') || /(^|\.)ytimg\.com$/.test(host) || host.endsWith('ggpht.com') || host.endsWith('googleusercontent.com');
}

function base64ToBytes(b64: string): Uint8Array {
  const fromBase64 = (Uint8Array as any).fromBase64;
  if (typeof fromBase64 === 'function') return fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function nativeFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  let url: string;
  let method = init.method;
  let body: unknown = init.body;
  const headers: Record<string, string> = {};
  if (input instanceof Request) {
    url = input.url;
    method ??= input.method;
    Object.assign(headers, headersToObject(input.headers));
    if (body == null && method !== 'GET' && method !== 'HEAD') body = await input.clone().text();
  } else {
    url = input.toString();
  }
  // A standalone Headers object keeps User-Agent etc., which the native layer will send as-is.
  Object.assign(headers, headersToObject(init.headers));
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) body = new TextDecoder().decode(body as ArrayBuffer);
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const binary = isBinaryUrl(url);
  const res = await CapacitorHttp.request({
    url,
    method: method || 'GET',
    headers,
    data: body ?? undefined,
    responseType: binary ? 'arraybuffer' : 'text',
    readTimeout: 60000,
    connectTimeout: 20000,
  });
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  let payload: BodyInit;
  if (binary) payload = base64ToBytes(typeof res.data === 'string' ? res.data : '') as unknown as BodyInit;
  else payload = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? ''); // JSON is pre-parsed natively

  const outHeaders = new Headers();
  for (const [k, v] of Object.entries(res.headers ?? {})) {
    // The body is already decoded natively; length/encoding headers would no longer match.
    if (!/^(content-length|content-encoding|transfer-encoding)$/i.test(k)) outHeaders.set(k, String(v));
  }
  const nullBody = res.status === 204 || res.status === 304;
  return new Response(nullBody ? null : payload, { status: res.status, headers: outHeaders });
}
