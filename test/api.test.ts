import { describe, expect, it } from 'vitest';
import worker, { type Env } from '../src/index';
import { modules, exampleRoutes } from '../src/catalog';
import { homePage } from '../src/website';

const ctx = { waitUntil() {} } as unknown as ExecutionContext;
const get = (path: string, init: RequestInit = {}, env: Env = {}) => worker.fetch(new Request(`https://wtfaas.dev${path}`, init), env, ctx);
const json = async (path: string) => await (await get(path)).json() as Record<string, any>;
const HTML = { headers: { Accept: 'text/html' } };
const TEXT = { headers: { Accept: 'text/plain' } };

describe('routes', () => {
  it('resolves corpus aliases to the same seeded reply', async () => {
    expect(await json('/ack/receipt?seed=x')).toEqual(await json('/ack/received?seed=x'));
  });
  it('explains HTTP errors', async () => {
    expect(await json('/wtf/http/502')).toMatchObject({ code: 502, name: 'Bad Gateway' });
  });
  it('accepts wtf lookups without the kind', async () => {
    expect(await json('/wtf/502?seed=x')).toEqual(await json('/wtf/http/502?seed=x'));
    expect(await json('/wtf/econnreset?seed=x')).toEqual(await json('/wtf/error/ECONNRESET?seed=x'));
    expect(await json('/wtf/cors?seed=x')).toEqual(await json('/wtf/acronym/cors?seed=x'));
  });
  it('is deterministic with a seed', async () => {
    expect(await json('/excuse/deploy?seed=repeat')).toEqual(await json('/excuse/deploy?seed=repeat'));
  });
  it.each([
    ['/nope', 404, 'UNKNOWN_MODULE'],
    ['/blame/printer', 404, 'UNKNOWN_CATEGORY'],
    ['/wtf/http', 404, 'UNKNOWN_CODE'],
    ['/wtf/error', 404, 'UNKNOWN_TERM'],
    ['/eta/software?estimate=tomorrow', 400, 'INVALID_DURATION'],
    ['/decide?choices=one', 400, 'INVALID_CHOICES'],
    ['/decide?choices=a%E2%80%AE,b', 400, 'INVALID_INPUT'],
    ['/placeholder/users?count=26', 400, 'INVALID_COUNT'],
    [`/ack/done?seed=${'x'.repeat(129)}`, 400, 'INVALID_INPUT'],
    ['/%E0%A4%A', 400, 'INVALID_INPUT'],
    ['/ack/received?format=xml', 406, 'INVALID_FORMAT'],
  ])('%s fails with %i %s', async (path, status, code) => {
    const response = await get(path);
    expect(response.status).toBe(status);
    expect((await response.json() as any).error.code).toBe(code);
  });
  it('never treats built-in object keys as categories', async () => {
    for (const key of ['constructor', 'toString', '__proto__']) {
      for (const path of [`/${key}`, `/ack/${key}`, `/wtf/http/${key}`, `/wtf/${key}`, `/eta/${key}`, `/placeholder/${key}`]) {
        expect([path, (await get(path)).status]).toEqual([path, 404]);
      }
    }
  });
  it('suggests only values that work', async () => {
    for (const path of ['/wtf/nope', '/ack/nope', '/eta/nope', '/placeholder/nope']) {
      const { suggestions } = (await json(path)).error;
      expect(suggestions.length).toBeGreaterThan(5);
      for (const value of suggestions) expect([value, (await get(path.replace('nope', value))).status]).toEqual([value, 200]);
    }
  });
  it('describes itself at the root', async () => {
    const index = await json('/');
    expect(index.try).toHaveLength(modules.length);
  });
});

describe('HTTP behaviour', () => {
  it('negotiates plain text and supports HEAD', async () => {
    const response = await get('/ack/received?seed=n', TEXT);
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(await response.text()).toBe((await json('/ack/received?seed=n')).message);
    expect(await (await get('/ack/received', { method: 'HEAD' })).text()).toBe('');
  });
  it('keeps plain-text errors readable', async () => {
    expect(await (await get('/ack/nope', TEXT)).text()).toMatch(/^Unknown ack category: nope\nTry: approved, /);
  });
  it('caches seeded answers only', async () => {
    const cache = async (path: string) => (await get(path)).headers.get('cache-control');
    expect(await cache('/ack/done?seed=x')).toContain('max-age=86400');
    expect(await cache('/ack/done')).toBe('no-store');
    expect(await cache('/ack/nope?seed=x')).toBe('no-store');
    expect((await get('/ack/done?seed=x')).headers.get('vary')).toBe('Accept, User-Agent');
  });
  it('rejects writes and answers preflight', async () => {
    expect((await get('/health', { method: 'POST' })).status).toBe(405);
    expect((await get('/health', { method: 'OPTIONS' })).status).toBe(204);
  });
  it('enforces the rate limit once a KV binding exists', async () => {
    const store = new Map<string, string>();
    const RATE_LIMIT_KV = { get: async (key: string) => store.get(key) ?? null, put: async (key: string, value: string) => { store.set(key, value); } } as unknown as KVNamespace;
    const env = { RATE_LIMIT: '1', API_KEYS: 'secret', RATE_LIMIT_KV };
    const first = await get('/ack/done', {}, env);
    expect([first.status, first.headers.get('ratelimit-remaining')]).toEqual([200, '0']);
    const second = await get('/ack/done', {}, env);
    expect(second.status).toBe(429);
    expect(second.headers.get('access-control-allow-origin')).toBe('*');
    expect(Number(second.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await get('/ack/done', { headers: { 'X-API-Key': 'secret' } }, env)).status).toBe(200);
  });
});

describe('OpenAPI', () => {
  it('documents paths that resolve, with every path parameter declared', async () => {
    const { paths } = await json('/openapi.json');
    for (const [template, { get: operation }] of Object.entries<any>(paths)) {
      const inPath = operation.parameters.filter((parameter: any) => parameter.in === 'path');
      expect(inPath.map((parameter: any) => `{${parameter.name}}`)).toEqual(template.match(/\{\w+\}/g) ?? []);
      let path = template;
      for (const { name, schema } of inPath) path = path.replace(`{${name}}`, schema.enum[0]);
      if (path === '/decide') path += '?choices=a,b';
      expect([path, (await get(path)).status]).toEqual([path, 200]);
    }
  });
});

describe('pages', () => {
  const page = homePage('/ack/received', { module: 'ack', message: '<b>hi</b>' }, 'x');

  it('opens the homepage on a real answer that varies', async () => {
    const paths = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const body = await (await get('/', HTML)).text();
      expect(body).toMatch(/id="answer"[^>]*>[^<]+</);
      paths.add(/id="path"[^>]*value="([^"]+)"/.exec(body)![1]);
    }
    expect(paths.size).toBeGreaterThan(1);
    for (const path of paths) expect(Object.values(exampleRoutes)).toContain(path);
  });
  it('links only to requests that work', async () => {
    const links = [...page.matchAll(/data-run="([^"]+)"/g)].map(match => match[1]);
    expect(links.length).toBeGreaterThan(100);
    for (const link of links) expect([link, (await get(link)).status]).toEqual([link, 200]);
  });
  it('documents every module', () => {
    for (const id of modules) expect(page).toContain(`class="module" data-module="${id}"`);
  });
  it('escapes everything it did not write', async () => {
    expect(page).not.toContain('<b>hi</b>');
    for (const path of ['/decide?choices=%3Cscript%3Ealert(1)%3C%2Fscript%3E,%3Cscript%3Ealert(1)%3C%2Fscript%3E&format=html', '/%3Cscript%3Ealert(1)', "/ack/'%22%3E%3Cscript%3E"]) {
      expect(await (await get(path, HTML)).text()).not.toContain('<script>');
    }
  });
  it('shows an API path opened in a browser as a readable page', async () => {
    const response = await get('/wtf/http/404', HTML);
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(await response.text()).toContain('href="/wtf/http/404?format=json"');
    expect((await get('/ack/nope', HTML)).status).toBe(404);
  });
});

describe('link previews', () => {
  const DISCORD = { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' } };
  const tag = (page: string, name: string) => new RegExp(`"${name}" content="([^"]*)"`).exec(page)?.[1].replaceAll('&#38;', '&').replaceAll('&#39;', "'");

  it.each(['/', '/wtf/http/404', '/decide?choices=ship,wait', '/ack/done?seed=mine', '/placeholder/ecommerce?count=2'])('gives Discord a card for %s', async path => {
    const page = await (await get(path, DISCORD)).text();
    const image = new URL(tag(page, 'og:image')!);
    expect(image.pathname).toMatch(/^\/card\//);
    const card = await get(image.pathname + image.search);
    expect([card.status, card.headers.get('content-type')]).toEqual([200, 'image/png']);
    const png = new DataView(await card.arrayBuffer());
    expect([png.getUint32(0), png.getUint32(16), png.getUint32(20)]).toEqual([0x89504e47, 1200, 630]);
  });
  it('puts the same answer on the page and its card', async () => {
    const page = await (await get('/wtf/http/404', DISCORD)).text();
    const image = new URL(tag(page, 'og:image')!);
    const { wtf } = await json(image.pathname.replace('/card', '') + image.search);
    expect(tag(page, 'og:image:alt')).toBe(wtf);
    expect(page).toContain('Another one');
  });
  it('varies the colour', async () => {
    const colors = new Set<string>();
    for (let i = 0; i < 40; i++) colors.add(tag(await (await get('/ack/done', DISCORD)).text(), 'theme-color')!);
    expect(colors.size).toBeGreaterThan(4);
  });
  it('still gives scripts JSON, and has no card without an answer', async () => {
    expect((await get('/ack/done', { headers: { 'User-Agent': 'curl/8' } })).headers.get('content-type')).toContain('json');
    expect((await get('/card/nope')).status).toBe(404);
    expect((await get('/card/modules')).status).toBe(404);
  });
});
