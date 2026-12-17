// Ofline_Tube relay — a minimal, locked-down CORS pass-through for YouTube hosts only.
// It stores nothing. Every request must carry the secret key (header x-relay-key).
// Deploy as a Cloudflare Worker (env.RELAY_KEY = secret) or run locally with dev-server.mjs.

const ALLOWED_HOSTS = [
  /^(www\.|m\.|music\.)?youtube\.com$/,
  /^youtubei\.googleapis\.com$/,
  /^[a-z0-9-]+\.googlevideo\.com$/,
  /^i\d?\.ytimg\.com$/,
  /^yt\d\.ggpht\.com$/,
  /^lh\d\.googleusercontent\.com$/,
  /^jnn-pa\.googleapis\.com$/,
];
const DROP_REQUEST_HEADERS = new Set(['host', 'cookie', 'content-length', 'connection', 'accept-encoding']);
const PASS_RESPONSE_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

function corsHeaders(req) {
  return {
    'Access-Control-Allow-Origin': req.headers.get('origin') || '*',
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'x-relay-key, x-relay-headers, range, content-type',
    'Access-Control-Expose-Headers': 'content-length, content-range, accept-ranges, x-relay-final-url',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function json(req, status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { ...corsHeaders(req), 'content-type': 'application/json' } });
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req) });

    const key = env?.RELAY_KEY;
    if (!key || req.headers.get('x-relay-key') !== key) return json(req, 401, { error: 'bad key' });

    const self = new URL(req.url);
    if (self.pathname === '/ping') {
      // Also report the egress IP as seen by the outside world (helps diagnose IP binding).
      let ip = null;
      try { ip = (await (await fetch('https://api.ipify.org?format=json')).json()).ip; } catch {}
      return json(req, 200, { ok: true, egress_ip: ip, colo: req.cf?.colo ?? null });
    }

    let target;
    try { target = new URL(self.searchParams.get('url') || ''); } catch { return json(req, 400, { error: 'missing/invalid url' }); }
    if (target.protocol !== 'https:' || !ALLOWED_HOSTS.some((re) => re.test(target.hostname))) {
      return json(req, 403, { error: 'host not allowed', host: target.hostname });
    }
    if (!['GET', 'POST', 'HEAD'].includes(req.method)) return json(req, 405, { error: 'method not allowed' });

    const headers = new Headers();
    let forwarded = {};
    try { forwarded = JSON.parse(req.headers.get('x-relay-headers') || '{}'); } catch {}
    for (const [k, v] of Object.entries(forwarded)) {
      if (!DROP_REQUEST_HEADERS.has(k.toLowerCase())) headers.set(k, String(v));
    }
    const range = req.headers.get('range');
    if (range) headers.set('range', range);

    const upstream = await fetch(target.toString(), {
      method: req.method,
      headers,
      // InnerTube POST bodies are small JSON; buffering keeps this portable (Workers + Node).
      body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
      redirect: 'follow',
    });

    const out = new Headers(corsHeaders(req));
    // fetch() transparently decompresses gzip/br bodies, so an upstream content-length would be the
    // *compressed* size and truncate the body. Only pass it through for unencoded responses.
    const encoded = !!upstream.headers.get('content-encoding');
    for (const h of PASS_RESPONSE_HEADERS) {
      if (encoded && h === 'content-length') continue;
      const v = upstream.headers.get(h);
      if (v) out.set(h, v);
    }
    out.set('x-relay-final-url', upstream.url);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  },
};
