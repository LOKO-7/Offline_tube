// Native HTTP for the iOS app (Capacitor). Requests go out from the phone itself (its own IP),
// with no CORS restrictions — so no relay is needed and YouTube sees a normal mobile/home IP.
//
// Uses our own tiny Swift plugin "RawHttp" (ios/App/App/CapacitorView.swift), NOT CapacitorHttp:
// CapacitorHttp parses every JSON-labelled response natively, which destroys YouTube's
// `)]}'`-prefixed session data (→ no visitorData → "Sign in to confirm you're not a bot"),
// and it also shares cookies with the WebView. RawHttp passes bytes through untouched.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isNative = Capacitor.isNativePlatform();

type RawResponse = { status: number; headers: Record<string, string>; url: string; bodyBase64: string };
const RawHttp = registerPlugin<{
  request(opts: { url: string; method: string; headers: Record<string, string>; bodyBase64?: string }): Promise<RawResponse>;
}>('RawHttp');

function headersToObject(h?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (h) new Headers(h).forEach((v, k) => { out[k] = v; });
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const fromBase64 = (Uint8Array as any).fromBase64;
  if (typeof fromBase64 === 'function') return fromBase64(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  const toBase64 = (bytes as any).toBase64;
  if (typeof toBase64 === 'function') return toBase64.call(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function bodyToBytes(body: unknown): Promise<Uint8Array | undefined> {
  if (body == null) return undefined;
  if (typeof body === 'string') return new TextEncoder().encode(body);
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  return new TextEncoder().encode(String(body));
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
    if (body == null && method !== 'GET' && method !== 'HEAD') body = await input.clone().arrayBuffer();
  } else {
    url = input.toString();
  }
  // A standalone Headers object keeps User-Agent etc., which the native layer sends as-is.
  Object.assign(headers, headersToObject(init.headers));
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const m = (method || 'GET').toUpperCase();
  const bytes = m === 'GET' || m === 'HEAD' ? undefined : await bodyToBytes(body);
  const res = await RawHttp.request({ url, method: m, headers, bodyBase64: bytes ? bytesToBase64(bytes) : undefined });
  if (init.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const outHeaders = new Headers();
  for (const [k, v] of Object.entries(res.headers ?? {})) {
    // URLSession already decompressed the body; length/encoding headers would no longer match.
    if (!/^(content-length|content-encoding|transfer-encoding)$/i.test(k)) outHeaders.set(k, v);
  }
  const nullBody = res.status === 204 || res.status === 304 || m === 'HEAD';
  return new Response(nullBody ? null : (base64ToBytes(res.bodyBase64 || '') as unknown as BodyInit), { status: res.status, headers: outHeaders });
}
