// Runs requests on the homepage. Without this file every link still works; it just opens its own page.
const $ = id => document.getElementById(id);
const stage = $('top'), answer = $('answer'), path = $('path'), seed = $('seed'), json = $('json'), curl = $('curl'), copy = $('copy');
let latest = 0;

// Same rules as headline() and size() in src/website.ts.
function headline(data) {
  const item = Array.isArray(data.data) ? data.data[0] : data.data;
  return data.error?.message ?? data.message ?? data.wtf ?? item?.headline ?? item?.title ?? item?.name ?? item?.subject ?? 'No sentence in this one. The full response is below.';
}
const size = line => line.length > 90 ? 'long' : line.length > 48 ? 'medium' : 'short';

function show(line, module) {
  answer.textContent = line;
  answer.dataset.size = size(line);
  stage.dataset.module = module;
  for (const link of document.querySelectorAll('[data-pick]')) {
    if (link.dataset.pick === module) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}

async function run() {
  const request = ++latest;
  // Collapse leading slashes so a typed path can only ever reach this site.
  const url = new URL('/' + path.value.trim().replace(/^[/\\]+/, ''), location.origin);
  url.hash = '';
  if (seed.value.trim()) url.searchParams.set('seed', seed.value.trim());
  curl.textContent = `curl '${`https://wtfaas.dev${url.pathname}${url.search}`.replaceAll("'", '%27')}'`;
  if (!url.searchParams.has('format')) url.searchParams.set('format', 'json');

  let text, data;
  try {
    const response = await fetch(url);
    text = await response.text();
  } catch {
    if (request === latest) show('The request did not make it back. Check your connection and try again.', 'error');
    return;
  }
  if (request !== latest) return; // A newer request has already replaced this one.
  try { data = JSON.parse(text); } catch { /* ?format=text or html */ }
  const isObject = data && typeof data === 'object';
  json.textContent = isObject ? JSON.stringify(data, null, 2) : text;
  const plain = text.length < 300 && !text.startsWith('<') ? text : 'The full response is below.';
  show(isObject ? headline(data) : plain, data?.error ? 'error' : data?.module ?? url.pathname.split('/')[1]);
}

// With a seed the answer cannot change, so the button stops promising a new one.
seed.addEventListener('input', () => { $('run').textContent = seed.value.trim() ? 'Run' : 'Another one'; });

$('runner').addEventListener('submit', event => { event.preventDefault(); run(); });

document.addEventListener('click', event => {
  const link = event.target.closest('[data-run]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  path.value = link.dataset.run;
  run();
  if (!stage.contains(link)) stage.scrollIntoView();
});

copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(curl.textContent);
    copy.textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren(curl); // Clipboard blocked: leave it selected instead.
    copy.textContent = 'Selected';
  }
  setTimeout(() => { copy.textContent = 'Copy'; }, 1200);
});
