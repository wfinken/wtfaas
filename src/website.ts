// The two HTML pages. Their stylesheet, script, and font are plain files in public/.
import { replyCount, categoryCount } from './api';
import { cardColor } from './card';
import { ORIGIN, modules, exampleRoutes } from './catalog';
import { docs, type Link } from './docs';
import { ApiError } from './errors';

const REPO = 'https://github.com/wfinken/wtfaas';
const TITLE = 'WTFaaS: What The Fuck as a Service';
const DESCRIPTION = 'A tiny API for the sentence you were about to write by hand: errors explained, excuses, decisions, statuses, culprits, and ETAs.';

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
}

/** The one line worth reading aloud. public/app.js has the same rule for answers it fetches. */
export function headline(data: unknown): string {
  const answer = data as Record<string, any>;
  const item = Array.isArray(answer.data) ? answer.data[0] : answer.data;
  return answer.message ?? answer.wtf ?? item?.headline ?? item?.title ?? item?.name ?? item?.subject ?? '';
}

/** Long lines get smaller type. public/app.js uses the same limits. */
const size = (line: string) => line.length > 90 ? 'long' : line.length > 48 ? 'medium' : 'short';

const withJson = (path: string) => `${path}${path.includes('?') ? '&' : '?'}format=json`;

const head = (title: string, extra = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/instrument-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
${extra}</head>`;

/** Tags that chat apps and social sites read to build a link preview. */
function previewTags(title: string, line: string, path: string, seed: string): string {
  const card = new URL(`/card${path}`, ORIGIN);
  card.searchParams.delete('format');
  card.searchParams.set('seed', seed);
  const image = line ? card.href : `${ORIGIN}/og.jpg`;
  return `<meta name="theme-color" content="${cardColor(seed)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="WTFaaS">
<meta property="og:title" content="${escapeHtml(title)}">
<meta property="og:image" content="${escapeHtml(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(line || TITLE)}">
<meta name="twitter:card" content="summary_large_image">
`;
}

const siteHeader = `<header>
<a class="wordmark" href="/">WTFaaS</a>
<nav aria-label="Site"><a href="/#modules">Modules</a><a href="/#use">Use it</a><a href="/#pricing">Pricing</a><a href="${REPO}">GitHub</a></nav>
</header>`;

const moduleRow = (id: (typeof modules)[number]) => {
  const { about, notes, links } = docs[id];
  const link = ({ path, label, note }: Link) => `<a data-run="${path}" href="${withJson(path).replace('&', '&amp;')}">${label}${note ? ` <small>${note}</small>` : ''}</a>`;
  return `<section class="module" data-module="${id}" id="${id}">
<div><h3>${id}</h3><p>${about}</p></div>
<div>
<div class="links">${links.map(link).join('')}</div>
<dl>${notes.map(([term, text]) => `<div><dt>${term}</dt><dd>${text}</dd></div>`).join('')}</dl>
</div>
</section>`;
};

const tiers = [
  { name: 'Free', price: '$0', note: 'The whole product.', features: [`${modules.length} modules, ${replyCount.toLocaleString('en-US')} replies`, 'JSON, plain text, and HTML', 'The same answer twice, with a seed', 'No account, no key'], button: '<a class="button" href="#top">Get an answer</a>' },
  { name: 'Pro', price: '<s>$500</s> $5', note: '99% off, achieved by not having built it yet.', features: ['Unlimited requests', 'GraphQL access', '99.99% uptime SLA', 'Support with a response time'], button: '<button class="button" disabled>Coming soon</button>' },
  { name: 'Enterprise', price: 'Contact sales', note: 'For teams that need procurement around an excuse generator.', features: ['SSO via SAML 2.0', 'Audit logs and data residency', 'Role-based access control', 'Named solutions architect'], button: '<button class="button" disabled>There is no sales team</button>' },
];

export function homePage(path: string, data: unknown, cardSeed: string): string {
  const line = headline(data);
  const json = JSON.stringify(data, null, 2);
  return `${head(TITLE, `<meta name="description" content="${DESCRIPTION}">
<link rel="canonical" href="${ORIGIN}/">
<meta property="og:url" content="${ORIGIN}/">
<meta property="og:description" content="${DESCRIPTION}">
${previewTags(TITLE, 'An answer from WTFaaS on a coloured card.', path, cardSeed)}<script src="/app.js" defer></script>
`)}
<body>
<div class="stage" id="top" data-module="${path.split(/[/?]/)[1]}">
${siteHeader}
<main>
<h1>What The Fuck as a Service. <span>A tiny API for the sentence you were about to write by hand.</span></h1>
<nav class="picker" aria-label="Pick a module">${modules.map(id => `<a data-run="${exampleRoutes[id]}" data-pick="${id}" href="${exampleRoutes[id]}"${path === exampleRoutes[id] ? ' aria-current="true"' : ''}>${id}</a>`).join('')}</nav>
<p class="answer" id="answer" data-size="${size(line)}" aria-live="polite">${escapeHtml(line)}</p>
<form id="runner">
<label class="path"><span>GET</span><input id="path" aria-label="Request path" value="${escapeHtml(path)}" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
<label class="seed"><span>seed</span><input id="seed" maxlength="128" placeholder="random" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
<button class="button" id="run">Another one</button>
</form>
</main>
</div>

<section class="response" aria-label="Full response">
<div class="command"><code id="curl">curl ${escapeHtml(`'${ORIGIN}${path}'`)}</code><button type="button" id="copy">Copy</button></div>
<pre id="json" tabindex="0">${escapeHtml(json)}</pre>
</section>

<section class="band" id="modules">
<h2>Nine modules</h2>
<p class="intro">${categoryCount} categories with at least 20 replies each. Pick any of them to run it.</p>
${modules.map(moduleRow).join('\n')}
</section>

<section class="band" id="use">
<h2>Use it anywhere you can send a request</h2>
<div class="columns">
<div><h3>Just the sentence</h3><p>Ask for plain text and drop it into a script, a bot, or a commit message.</p><pre tabindex="0">curl '${ORIGIN}/excuse/deploy?format=text'</pre></div>
<div><h3>The same answer twice</h3><p>Add a seed for tests and screenshots. Any text works.</p><pre tabindex="0">curl '${ORIGIN}/blame/outage?seed=demo'</pre></div>
<div><h3>From a web page</h3><p>Any site can call it. There is no key to hide.</p><pre tabindex="0">const url = '${ORIGIN}/ack/done';
const res = await fetch(url);
const { message } = await res.json();</pre></div>
</div>
<p>Nothing here is generated by AI. Every reply is a line in a text file, and you can <a href="${REPO}/tree/main/categories">add your own</a>. For tooling, there is a <a href="/modules?format=json">JSON catalogue</a> and an <a href="/openapi.json?format=json">OpenAPI schema</a>.</p>
</section>

<section class="band" id="pricing">
<h2>Pricing</h2>
<p class="intro">One of these is real.</p>
<div class="columns">${tiers.map(({ name, price, note, features, button }) => `<div class="tier"><h3>${name}</h3><p class="price">${price}</p><p>${note}</p><ul>${features.map(feature => `<li>${feature}</li>`).join('')}</ul>${button}</div>`).join('')}</div>
</section>

<footer><span>Built because typing “Received, thanks” one more time felt unreasonable.</span><span><a href="${REPO}">GitHub</a> <a href="${REPO}/blob/main/LICENSE">MIT license</a></span></footer>
</body>
</html>`;
}

/** What a browser sees when it opens an API path directly. */
export function answerPage(url: URL, data: unknown, cardSeed: string): string {
  const failed = data instanceof ApiError;
  const line = failed ? data.message : headline(data);
  const path = url.pathname + url.search;
  const jsonUrl = new URL(url);
  jsonUrl.searchParams.set('format', 'json');
  // The URL API leaves apostrophes alone in paths, so everything is escaped before it reaches an attribute.
  const jsonPath = escapeHtml(jsonUrl.pathname + jsonUrl.search);
  const again = !failed && line && !url.searchParams.has('seed');

  return `${head(line ? `${line} | WTFaaS` : `${url.pathname} | WTFaaS`, `<meta name="robots" content="noindex">
${failed ? '' : previewTags(`GET ${url.pathname}`, line, path, cardSeed)}`)}
<body>
<div class="stage page" data-module="${failed ? 'error' : escapeHtml(url.pathname.split('/')[1])}">
${siteHeader}
<main>
<p class="source">${failed ? `${data.status} for ` : 'GET '}${escapeHtml(path)}</p>
${line ? `<h1 class="answer" data-size="${size(line)}">${escapeHtml(line)}</h1>` : `<pre tabindex="0">${escapeHtml(JSON.stringify(data, null, 2))}</pre>`}
${failed && data.suggestions.length ? `<p>These work: ${escapeHtml(data.suggestions.join(', '))}</p>` : ''}
<p class="actions">${again ? `<a class="button" href="${escapeHtml(path)}">Another one</a>` : ''}<a class="button quiet" href="${jsonPath}">See the JSON</a></p>
</main>
</div>
</body>
</html>`;
}
