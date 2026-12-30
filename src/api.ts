// Every JSON route. Each function takes the parsed request and returns plain data, or throws an ApiError.
import { corpus, categoryMetadata } from './generated/corpus';
import { ORIGIN, VERSION, modules, descriptions, exampleRoutes, etaCategories, placeholderCategories, placeholderDefaultKinds } from './catalog';
import { HTTP, TERMS, ERRORS } from './wtf-data';
import { ApiError } from './errors';
import { openapi } from './openapi';
import { hash, pick } from './pick';

type Blame = { message: string; culprit: string; check: string };
type Category = { slug: string; name: string; description: string; aliases: readonly string[] };
type Input = { parts: string[]; query: URLSearchParams; seed: string; tone: string; context: string };

const pools = corpus as unknown as Record<string, Record<string, readonly unknown[]>>;
const metadata = categoryMetadata as unknown as Record<string, Record<string, Category>>;
export const replyCount = Object.values(pools).flatMap(Object.values).reduce((total, pool) => total + pool.length, 0);
export const categoryCount = Object.values(pools).flatMap(Object.keys).length;

/** Own keys only, so a path like /ack/constructor cannot reach Object.prototype. */
function lookup<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

function clean(value: string | null, max: number): string {
  if (!value) return '';
  if (value.length > max || /[\0-\x08\x0b\x0c\x0e-\x1f\u200b-\u200f\u202a-\u202e]/.test(value)) {
    throw new ApiError('INVALID_INPUT', 'Input contains prohibited characters or exceeds its limit.');
  }
  return value.trim();
}

const meta = (seed: string) => ({ seed: seed || null, deterministic: Boolean(seed) });

export function route(url: URL): unknown {
  let parts: string[];
  try { parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); }
  catch { throw new ApiError('INVALID_INPUT', 'The path is not valid percent-encoding.'); }

  const query = url.searchParams;
  const [module, ...rest] = parts;
  const input: Input = { parts: rest, query, seed: clean(query.get('seed'), 128), tone: clean(query.get('tone'), 32), context: clean(query.get('context'), 256) };

  switch (module) {
    case undefined: return index();
    case 'health': return { ok: true, service: 'wtfaas', version: VERSION, modules: modules.length, entries: replyCount, uptime: 'edge' };
    case 'modules': return { modules: modules.map(describeModule) };
    case 'openapi.json': return openapi();
    case 'random': return random(input);
    case 'wtf': return wtf(input);
    case 'decide': return decide(input);
    case 'eta': return eta(input);
    case 'placeholder': return placeholder(input);
    case 'ack': case 'status': case 'reason': case 'excuse': case 'blame': return message(module, input.parts[0], input);
    default: throw new ApiError('UNKNOWN_MODULE', `Unknown module: ${module}`, 404, modules);
  }
}

function index() {
  return {
    service: 'WTFaaS',
    message: 'What The Fuck as a Service. Tiny answers over HTTP.',
    try: Object.values(exampleRoutes).map(path => ORIGIN + path),
    modules: `${ORIGIN}/modules`,
    openapi: `${ORIGIN}/openapi.json`,
  };
}

function describeModule(id: string) {
  const categories = id === 'wtf' ? ['http', 'error', 'acronym']
    : id === 'decide' ? ['yes-no', 'coin', 'choices']
    : id === 'placeholder' ? placeholderCategories
    : Object.keys(pools[id]);
  return { id, description: descriptions[id], ...(metadata[id] ? { category_details: Object.values(metadata[id]) } : {}), categories };
}

/** One line from a pool whose entries are plain strings. */
function reply(collection: string, category: string, seed: string, namespace: string): string {
  return pick(pools[collection][category] as readonly string[], seed, namespace);
}

// --- ack, status, reason, excuse, blame -------------------------------------------------------

const STATES: Record<string, string> = { broken: 'down', done: 'complete' };
const EMOJI: Record<string, string> = { deploying: '🚀', investigating: '🔎', degraded: '⚠️', done: '✓' };

function message(module: string, requested: string | undefined, { seed, tone, context }: Input) {
  const slug = requested || (module === 'blame' ? 'general' : '');
  if (!slug) throw new ApiError('UNKNOWN_CATEGORY', `Choose a category, such as /${module}/${Object.keys(pools[module])[0]}.`, 404, Object.keys(pools[module]));
  const category = Object.values(metadata[module]).find(item => item.slug === slug || item.aliases.includes(slug))?.slug;
  if (!category) throw new ApiError('UNKNOWN_CATEGORY', `Unknown ${module} category: ${slug}`, 404, Object.keys(pools[module]));

  const entry = pick(pools[module][category], seed, `${module}:${category}:${tone}:${context}`) as string | Blame;
  const text = typeof entry === 'string' ? { message: entry } : entry;
  return { module, category, ...text, ...messageExtras(module, category, text.message, tone), meta: meta(seed) };
}

function messageExtras(module: string, category: string, text: string, tone: string) {
  switch (module) {
    case 'ack': return { acknowledged: category !== 'rejected' };
    case 'status': return { state: STATES[category] ?? category, emoji: EMOJI[category] ?? '•', severity: category === 'broken' ? 5 : 2 };
    case 'excuse': return { excuse: text, plausibility: .78, follow_up_risk: .25, tone: tone || 'professional' };
    case 'reason': return { tone: tone || 'professional' };
    case 'blame': return { confidence: .74 };
  }
}

function random(input: Input) {
  const module = pick(['ack', 'status', 'blame', 'reason', 'excuse'], input.seed, 'random');
  const category = pick(Object.keys(pools[module]), input.seed, `random:${module}`);
  return message(module, category, input);
}

// --- wtf --------------------------------------------------------------------------------------

function wtf({ parts, seed }: Input) {
  const [first, second] = parts;
  if (!first) throw new ApiError('UNKNOWN_CATEGORY', 'Choose http, error, acronym, or a topic.', 404, ['http', 'error', 'acronym']);
  // The kind is optional: /wtf/502, /wtf/ECONNRESET, and /wtf/cors all work.
  const kind = ['http', 'error', 'acronym'].includes(first) ? first : /^\d+$/.test(first) ? 'http' : '';
  const term = kind === first ? second ?? '' : second || first;
  if (kind === 'http') return httpStatus(term, seed);

  const find = (dictionary: object) => Object.keys(dictionary).find(key => key.toUpperCase() === term.toUpperCase());
  const acronym = kind === 'error' ? undefined : find(TERMS);
  const key = acronym ?? (kind === 'acronym' ? undefined : find(ERRORS));
  if (!key) {
    const known = [...(kind === 'error' ? [] : Object.keys(TERMS)), ...(kind === 'acronym' ? [] : Object.keys(ERRORS))];
    throw new ApiError('UNKNOWN_TERM', term ? `Unknown technical term: ${term}` : `Choose an ${kind} to explain.`, 404, [...new Set(known)]);
  }

  // CORS, DNS, and TLS are listed as errors too, but share the acronym's replies.
  const category = key.toLowerCase();
  const collection = lookup(pools['wtf-error'], category) ? 'wtf-error' : 'wtf-acronym';
  return {
    module: 'wtf', type: acronym ? 'acronym' : 'error', term: key.toUpperCase(), ...(acronym ? TERMS : ERRORS)[key],
    wtf: reply(collection, category, seed, `${collection}:${category}`), meta: meta(seed),
  };
}

function httpStatus(code: string, seed: string) {
  const record = lookup(HTTP, code);
  if (!record) throw new ApiError('UNKNOWN_CODE', code ? `Unknown HTTP status: ${code}` : 'Choose an HTTP status to explain.', 404, Object.keys(HTTP));
  return {
    module: 'wtf', type: 'http', code: Number(code), name: record.name, meaning: record.meaning,
    wtf: reply('wtf-http', code, seed, `wtf:http:${code}`), likely_causes: record.causes, try: record.try, meta: meta(seed),
  };
}

// --- decide -----------------------------------------------------------------------------------

const DECKS: Record<string, string[]> = { 'yes-no': ['yes', 'no'], coin: ['heads', 'tails'] };

function decide({ parts, query, seed }: Input) {
  const deck = lookup(DECKS, parts[0] ?? '');
  const choices = deck ?? (query.get('choices') || parts.join(',')).split(',').map(choice => choice.trim()).filter(Boolean);
  if (choices.length < 2 || choices.length > 20 || choices.some(choice => choice.length > 128)) {
    throw new ApiError('INVALID_CHOICES', 'Provide between 2 and 20 non-empty choices.');
  }
  choices.forEach(choice => clean(choice, 128));

  const namespace = `decide:${JSON.stringify(choices)}`;
  const choice = pick(choices, seed, namespace);
  const text = reply('decide', deck ? choice : 'choices', seed, `${namespace}:wording`).replaceAll('{choice}', () => choice);
  return parts[0] === 'yes-no'
    ? { module: 'decide', answer: choice, confidence: .73, message: text, meta: meta(seed) }
    : { module: 'decide', choices, choice, index: choices.indexOf(choice), decided: true, message: text, meta: meta(seed) };
}

// --- eta --------------------------------------------------------------------------------------

const UNITS: Record<string, { name: string; seconds: number }> = {
  s: { name: 'second', seconds: 1 }, m: { name: 'minute', seconds: 60 }, h: { name: 'hour', seconds: 3600 },
  d: { name: 'day', seconds: 86400 }, w: { name: 'week', seconds: 604800 },
};

function eta({ parts, query, seed }: Input) {
  const category = parts[0] || 'software';
  if (!etaCategories.includes(category)) throw new ApiError('UNKNOWN_CATEGORY', `Unknown ETA category: ${category}`, 404, etaCategories);
  const input = query.get('estimate') || '2d';
  const match = /^(\d{1,4})([smhdw])$/.exec(input);
  if (!match) throw new ApiError('INVALID_DURATION', 'Use one duration such as 30s, 15m, 2h, 1d, or 2w.');

  const amount = Number(match[1]);
  const unit = UNITS[match[2]];
  const stated = `${amount} ${unit.name}${amount === 1 ? '' : 's'}`;
  const factor = category === 'honest' ? 1 : pick([1, 1.5, 2], seed, `eta:${category}:${input}`);
  return {
    module: 'eta', category, input, normalized_seconds: amount * unit.seconds, stated_eta: stated,
    interpreted_eta: factor === 1 ? stated : `${stated}–${Math.ceil(amount * factor)} ${unit.name}s`,
    message: reply('eta', category, seed, `eta:${category}:${input}:wording`).replaceAll('{estimate}', stated),
    meta: { ...meta(seed), note: 'interpreted_eta is a humorous heuristic, not a prediction.' },
  };
}

// --- placeholder ------------------------------------------------------------------------------

function placeholder({ parts, query, seed }: Input) {
  const category = parts[0] ?? '';
  if (!placeholderCategories.includes(category)) {
    throw new ApiError('UNKNOWN_CATEGORY', category ? `Unknown placeholder category: ${category}` : 'Choose a placeholder category.', 404, placeholderCategories);
  }
  const kind = parts[1] || lookup(placeholderDefaultKinds, category) || 'card';
  const count = Number(query.get('count') || 1);
  if (!Number.isInteger(count) || count < 1 || count > 25) throw new ApiError('INVALID_COUNT', 'count must be an integer from 1 to 25.');

  const items = Array.from({ length: count }, (_, i) => fixture(category, kind, seed && `${seed}:${i}`));
  return { module: 'placeholder', category, kind, data: count === 1 ? items[0] : items, meta: meta(seed) };
}

function fixture(category: string, kind: string, seed: string) {
  const pool = pools.placeholder[category] as readonly { title: string; description: string }[];
  const { title, description } = pick(pool, seed, `placeholder:${category}:${kind}`);

  // Some categories always use their own shape, whichever kind was asked for.
  if (category === 'saas') return { eyebrow: 'A place for the next step', headline: title, description, cta: 'Explore the workspace' };
  if (category === 'github' || kind === 'issue') return { title, body: description, labels: ['sample', 'needs-triage'] };
  if (category === 'ecommerce' || category === 'products' || kind === 'product') {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return { name: title, slug, price: 89, currency: 'USD', rating: 4.6, review_count: 218, description };
  }
  if (kind === 'profile' || category === 'users') return { name: title, email: `fixture-${hash(title)}@example.com`, role: 'Demo member', bio: description };
  if (kind === 'review' || category === 'reviews') return { title, body: description, rating: 4, synthetic: true };
  if (kind === 'article') return { title, summary: description, body: description };
  if (kind === 'commit') return { subject: title, body: description };
  if (kind === 'status') return { title, message: description, state: 'example' };
  if (kind === 'company') return { name: title, description, website: 'https://example.com' };
  return { title, description, cta: 'Learn more' };
}
