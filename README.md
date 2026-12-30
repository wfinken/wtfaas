# 🤯 WTFaaS: What The Fuck as a Service

[![CI](https://github.com/wfinken/wtfaas/actions/workflows/ci.yml/badge.svg)](https://github.com/wfinken/wtfaas/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

A tiny API for the sentence you were about to write by hand: an error explained, an excuse, a decision, a status, a culprit, or an ETA.

**Try it at [wtfaas.dev](https://wtfaas.dev)**, or from a terminal:

```console
$ curl 'https://wtfaas.dev/blame/outage?format=text'
DNS remains a person of interest.
```

![WTFaaS](public/og.jpg)

There is no AI in it. Every reply is a line in a [text file](categories), picked at random or by seed.

## The modules

| Module | What it does | Try |
| :--- | :--- | :--- |
| `wtf` | Explains an HTTP status, system error, or acronym | [`/wtf/http/502`](https://wtfaas.dev/wtf/http/502) |
| `excuse` | A reason you can send to a person | [`/excuse/deploy`](https://wtfaas.dev/excuse/deploy) |
| `decide` | Picks one of your options, yes or no, or a coin side | [`/decide?choices=ship,wait`](https://wtfaas.dev/decide?choices=ship,wait) |
| `status` | A line for a status page or channel topic | [`/status/investigating`](https://wtfaas.dev/status/investigating) |
| `ack` | Ten shades of "got it" | [`/ack/received`](https://wtfaas.dev/ack/received) |
| `blame` | A plausible culprit, and something to check | [`/blame/outage`](https://wtfaas.dev/blame/outage) |
| `eta` | What a stated duration tends to mean | [`/eta/software?estimate=2d`](https://wtfaas.dev/eta/software?estimate=2d) |
| `reason` | A defensible reason for something you did | [`/reason/delay`](https://wtfaas.dev/reason/delay) |
| `placeholder` | Fictional data shaped like the real thing | [`/placeholder/ecommerce`](https://wtfaas.dev/placeholder/ecommerce) |

Also: `/random` for a surprise, `/modules` for every category, `/openapi.json` for tooling, and `/health`.

Get a category wrong and the 404 lists the ones that work.

## Link previews

Paste any link into Discord, Slack, or a social site and it shows a card with a real answer on a random colour. Add a seed to keep the same answer and colour every time. The image itself is at `/card` plus the path, such as [`/card/wtf/http/502`](https://wtfaas.dev/card/wtf/http/502).

## Options

Add these to any request:

| Parameter | What it does |
| :--- | :--- |
| `seed` | Same seed, same answer. Good for tests and screenshots. Up to 128 characters. |
| `format` | `json`, `text`, or `html`. Without it, the `Accept` header decides, and JSON is the default. |

And these where they apply:

| Parameter | Used by | What it does |
| :--- | :--- | :--- |
| `choices` | `decide` | 2 to 20 options, separated by commas |
| `estimate` | `eta` | One duration: `30s`, `15m`, `2h`, `1d`, `2w` |
| `count` | `placeholder` | 1 to 25 items. Above 1, `data` is an array. |
| `tone`, `context` | `ack`, `status`, `excuse`, `reason`, `blame` | Any text. Changes which reply a seed lands on. |

Seeds stay stable until someone adds replies to that category.

## Add a reply

Open a file in [`categories/`](categories), add a line, and run `npm run corpus`. No TypeScript needed. The [corpus guide](categories/README.md) covers the format and how to add a whole category.

## Run it yourself

You need Node.js 22.19 or newer.

```bash
npm install
npm run dev      # http://localhost:8787
npm run check    # types and tests
npm run deploy   # to your own Cloudflare account
```

To deploy your own copy, replace the `d1_databases` entry in `wrangler.jsonc` with your own database, or delete it. Merges to `main` in this repository deploy to wtfaas.dev automatically.

Two Cloudflare bindings are optional:

- **`DB` (D1)** counts total requests. Create the table with `npx wrangler d1 migrations apply DB --remote`.
- **`RATE_LIMIT_KV` (KV)** switches on the hourly limit per IP address, set by `RATE_LIMIT`. Without this binding there is no limit. Keys listed in the `API_KEYS` secret skip it.

## Find your way around

```text
categories/       every reply, as plain text
public/           the site's stylesheet, script, font, and images
src/index.ts      the Worker: methods, rate limit, response formats
src/api.ts        the routes
src/website.ts    the homepage, and the page for a single answer
src/card.ts       draws the link preview images
src/docs.ts       what the homepage says about each module
src/wtf-data.ts   facts about HTTP statuses, errors, and acronyms
src/openapi.ts    the OpenAPI document
src/generated/    built by scripts/, never edited by hand
docs/             the original product specs, kept for history
```

## License

[MIT](LICENSE). The fonts, [Instrument Sans](public/fonts/LICENSE.txt) and [JetBrains Mono](public/fonts/LICENSE-jetbrains-mono.txt), use the SIL Open Font License.
