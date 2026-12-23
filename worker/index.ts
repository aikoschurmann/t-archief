// Runs in front of the static site on Cloudflare: www and plain http are permanently
// redirected to https://tarchief.studio (same path and query); everything else is served
// from the built assets.

const CANONICAL_HOST = 'tarchief.studio';

// Part of the Workers runtime: a stream whose length is known, so Content-Length is sent
declare const FixedLengthStream: new (length: number) => TransformStream<Uint8Array, Uint8Array>;

// Written in by the build (vite.config.ts): { "<file name without hash>": bytes }
declare const __VIDEO_SIZES__: Record<string, number>;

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

  // "/assets/film-Cw5iJ0rg.mp4" -> "film"
  const name = decodeURIComponent(new URL(request.url).pathname).match(/([^/]+)-[\w-]{8}\.mp4$/)?.[1] ?? '';
  let size = __VIDEO_SIZES__[name];
  let body = full.body!;
  if (!size) {
    // Unknown size: read the whole file first (slower, same result)
    const file = await full.arrayBuffer();
    size = file.byteLength;
    body = new Response(file).body!;
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end) {
    await body.cancel();
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }

  out.set('Content-Range', `bytes ${start}-${end}/${size}`);
  out.set('Content-Length', String(end - start + 1));
  const whole = start === 0 && end === size - 1;
  return new Response(whole ? body : part(body, start, end), { status: 206, headers: out });
}

/** Passes on bytes start..end as they arrive, instead of waiting for the whole file. */
function part(file: ReadableStream<Uint8Array>, start: number, end: number): ReadableStream<Uint8Array> {
  const reader = file.getReader();
  let at = 0;
  const { readable, writable } = new FixedLengthStream(end - start + 1);
  const writer = writable.getWriter();
  (async () => {
    try {
      while (at <= end) {
        const { done, value } = await reader.read();
        if (done) break;
        const from = Math.max(0, start - at);
        const to = Math.min(value.length, end + 1 - at);
        if (from < to) await writer.write(value.subarray(from, to));
        at += value.length;
      }
      await writer.close();
    } catch (e) {
      await writer.abort(e).catch(() => {}); // the visitor left
    } finally {
      await reader.cancel().catch(() => {});
    }
  })();
  return readable;
}

/** Files in /assets/ have a hash in their name and never change, so browsers may keep them. */
function keep(response: Response): Response {
  // A page instead of a file means the file isn't there (yet): never keep that
  if (![200, 206].includes(response.status) || response.headers.get('Content-Type')?.startsWith('text/html')) return response;
  const kept = new Response(response.body, response);
  kept.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return kept;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.hostname === `www.${CANONICAL_HOST}` || (url.hostname === CANONICAL_HOST && url.protocol === 'http:')) {
      url.hostname = CANONICAL_HOST;
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    const response = await (url.pathname.endsWith('.mp4') ? serveVideo(request, env) : env.ASSETS.fetch(request));
    return url.pathname.startsWith('/assets/') ? keep(response) : response;
  }
};
