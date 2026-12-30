// The Worker: check the method, apply the optional rate limit, run the route, render the format.
import { route } from './api';
import { cardColor, drawCard } from './card';
import { exampleRoutes } from './catalog';
import { ApiError } from './errors';
import { answerPage, headline, homePage } from './website';

export interface Env { RATE_LIMIT?: string; API_KEYS?: string; RATE_LIMIT_KV?: KVNamespace; DB?: D1Database }
type Format = 'json' | 'text' | 'html';

const CONTENT_TYPES: Record<Format, string> = { json: 'application/json', text: 'text/plain', html: 'text/html' };
const isFormat = (value: string): value is Format => Object.hasOwn(CONTENT_TYPES, value);

// Apps that fetch a pasted link to build a preview. Most do not ask for HTML, so they would get JSON.
const PREVIEW_BOTS = /discordbot|slackbot|twitterbot|facebookexternalhit|facebot|linkedinbot|telegrambot|whatsapp|redditbot|mastodon|bluesky|cardyb|skypeuripreview|embedly|iframely/i;

function chooseFormat(request: Request, url: URL): Format {
  const requested = url.searchParams.get('format') ?? '';
  if (isFormat(requested)) return requested;
  const accept = request.headers.get('accept') ?? '';
  return accept.includes('text/html') ? 'html' : accept.includes('text/plain') ? 'text'
    : PREVIEW_BOTS.test(request.headers.get('user-agent') ?? '') ? 'html' : 'json';
}

/** Plain text is just the sentence. Data without one falls back to indented JSON. */
function toText(data: unknown): string {
  if (data instanceof ApiError) return [data.message, data.suggestions.length ? `Try: ${data.suggestions.join(', ')}` : ''].filter(Boolean).join('\n');
  const { message, wtf } = data as Record<string, unknown>;
  return String(message ?? wtf ?? JSON.stringify(data, null, 2));
}

function render(request: Request, url: URL, data: unknown, extraHeaders: Record<string, string> = {}, cardSeed = ''): Response {
  const format = chooseFormat(request, url);
  const failed = data instanceof ApiError;
  const home = url.pathname === '/' && !failed;
  const body = format === 'json' ? JSON.stringify(data) : format === 'text' ? toText(data) : home ? homePage(...openingAnswer(), cardSeed || randomSeed()) : answerPage(url, data, cardSeed);
  const repeatable = !failed && !home && url.searchParams.has('seed');

  return new Response(request.method === 'HEAD' ? null : body, {
    status: failed ? data.status : 200,
    headers: {
      'Content-Type': `${CONTENT_TYPES[format]}; charset=utf-8`,
      'Cache-Control': repeatable ? 'public, max-age=86400' : 'no-store',
      'Vary': 'Accept, User-Agent',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...(format === 'html' ? { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" } : {}),
      ...extraHeaders,
    },
  });
}

const randomSeed = () => crypto.randomUUID().slice(0, 8);

/** /card/ack/done?seed=x is the preview image for /ack/done?seed=x. */
async function cardResponse(request: Request, url: URL): Promise<Response> {
  const target = new URL(url);
  target.pathname = url.pathname.slice('/card'.length);
  target.searchParams.delete('format');
  const seed = url.searchParams.get('seed');
  const line = headline(route(target));
  if (!line) throw new ApiError('NO_CARD', 'There is no sentence to draw for this path.', 404);

  target.searchParams.delete('seed');
  const image = await drawCard(line, decodeURIComponent(target.pathname + target.search), cardColor(seed || randomSeed()));
  return new Response(request.method === 'HEAD' ? null : image, { headers: {
    'Content-Type': 'image/png',
    'Cache-Control': seed ? 'public, max-age=86400' : 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
  } });
}

/** The homepage opens on a real, unseeded answer from the API, not a canned sample. */
function openingAnswer(): [path: string, data: unknown] {
  const paths = Object.values(exampleRoutes);
  const path = paths[Math.floor(Math.random() * paths.length)];
  return [path, route(new URL(path, 'https://wtfaas.dev'))];
}

/** Does nothing unless a RATE_LIMIT_KV binding exists. Returns headers to attach, or throws a 429. */
async function rateLimit(request: Request, env: Env, headers: Record<string, string>): Promise<void> {
  if (!env.RATE_LIMIT_KV || !env.RATE_LIMIT) return;
  const key = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || request.headers.get('x-api-key');
  if (key && env.API_KEYS?.split(',').map(item => item.trim()).includes(key)) return;

  const hour = Math.floor(Date.now() / 3_600_000);
  const counter = `rl:${request.headers.get('cf-connecting-ip') ?? 'unknown'}:${hour}`;
  const limit = Number(env.RATE_LIMIT) || 100;
  const used = Number(await env.RATE_LIMIT_KV.get(counter)) || 0;
  const reset = (hour + 1) * 3600;
  Object.assign(headers, { 'RateLimit-Limit': String(limit), 'RateLimit-Remaining': String(Math.max(0, limit - used - 1)), 'RateLimit-Reset': String(reset) });
  if (used >= limit) {
    headers['Retry-After'] = String(Math.max(1, reset - Math.floor(Date.now() / 1000)));
    throw new ApiError('RATE_LIMITED', 'Too many requests. Please retry later.', 429);
  }
  await env.RATE_LIMIT_KV.put(counter, String(used + 1), { expirationTtl: 3700 });
}

function countRequest(env: Env, ctx: ExecutionContext): void {
  if (!env.DB) return;
  const query = env.DB.prepare('INSERT INTO counters(key,value) VALUES(?1,1) ON CONFLICT(key) DO UPDATE SET value=value+1');
  ctx.waitUntil(query.bind('requests:total').run().catch(() => undefined));
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS', 'Access-Control-Allow-Headers': 'Accept, Authorization, X-API-Key' } });
    }
    const url = new URL(request.url);
    const headers: Record<string, string> = {};
    try {
      if (!['GET', 'HEAD'].includes(request.method)) {
        headers.Allow = 'GET, HEAD, OPTIONS';
        throw new ApiError('METHOD_NOT_ALLOWED', 'Only GET, HEAD, and OPTIONS are supported.', 405);
      }
      await rateLimit(request, env, headers);
      const format = url.searchParams.get('format');
      if (format && !isFormat(format)) throw new ApiError('INVALID_FORMAT', 'format must be json, text, or html.', 406, Object.keys(CONTENT_TYPES));
      if (url.pathname.startsWith('/card/')) return await cardResponse(request, url);
      const html = chooseFormat(request, url) === 'html';
      // Settle on a seed for pages, so the preview card shows the same answer as the page it came from.
      const cardSeed = url.searchParams.get('seed') || randomSeed();
      const pinned = new URL(url);
      if (html) pinned.searchParams.set('seed', cardSeed);
      const data = route(pinned);
      countRequest(env, ctx);
      const module = url.pathname.split('/')[1];
      if (module) headers['X-WTFAAS-Module'] = module;
      return render(request, url, data, headers, cardSeed);
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      const known = error instanceof ApiError ? error : new ApiError('INTERNAL_ERROR', 'The machinery encountered an unexpected condition.', 500);
      return render(request, url, known, headers);
    }
  },
};
