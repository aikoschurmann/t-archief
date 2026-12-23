// Runs in front of the static site on Cloudflare: www and plain http are permanently
// redirected to https://tarchief.studio (same path and query); everything else is served
// from the built assets.

const CANONICAL_HOST = 'tarchief.studio';

interface Env {
  ASSETS: { fetch: (request: Request) => Promise<Response> };
}

/**
 * Static assets ignore Range requests, but Safari only plays a video when the server can send
 * it in parts. This cuts the asked part ("bytes=0-1", "bytes=500-", "bytes=-500") out of the file.
 */
async function serveVideo(request: Request, env: Env): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete('Range');
  const full = await env.ASSETS.fetch(new Request(request, { headers }));
  if (full.status !== 200 || !full.headers.get('Content-Type')?.startsWith('video/')) return full;

  const out = new Headers(full.headers);
  out.set('Accept-Ranges', 'bytes');
  const match = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (request.method !== 'GET' || !match || (!match[1] && !match[2])) {
    return new Response(full.body, { status: 200, headers: out });
  }

  const file = await full.arrayBuffer();
  const size = file.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }

  out.set('Content-Range', `bytes ${start}-${end}/${size}`);
  out.set('Content-Length', String(end - start + 1));
  return new Response(new Uint8Array(file, start, end - start + 1), { status: 206, headers: out });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname === `www.${CANONICAL_HOST}` || (url.hostname === CANONICAL_HOST && url.protocol === 'http:')) {
      url.hostname = CANONICAL_HOST;
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.endsWith('.mp4')) return serveVideo(request, env);
    return env.ASSETS.fetch(request);
  }
};
