// What the homepage says about each module. Categories come from the corpus, so only prose lives here.
import { corpus, categoryMetadata } from './generated/corpus';
import { modules, etaCategories, placeholderCategories, placeholderKinds } from './catalog';
import { HTTP, TERMS, ERRORS } from './wtf-data';

type Note = readonly [term: string, text: string];
/** `label` is shown on the button; `note` is a quieter hint beside it. */
export type Link = { path: string; label: string; note?: string };
export type ModuleDoc = { about: string; notes: readonly Note[]; links: readonly Link[] };

const aliases = categoryMetadata as unknown as Record<string, Record<string, { aliases: readonly string[] }>>;
const pool = (module: keyof typeof corpus): Link[] => Object.keys(corpus[module]).map(slug => (
  { path: `/${module}/${slug}`, label: slug, note: aliases[module][slug].aliases.join(', ') }));

// CORS, DNS, and TLS are errors as well as acronyms; list each of them once.
const errorCodes = Object.keys(ERRORS).filter(code => !(code in TERMS));

export const docs: Record<(typeof modules)[number], ModuleDoc> = {
  wtf: {
    about: 'Hand it an HTTP status, a system error, or an acronym. You get one plain sentence and the facts around it.',
    notes: [
      ['wtf', 'The plain sentence. The only field that varies.'],
      ['meaning', 'The definition. Fixed text.'],
      ['likely_causes, try', 'HTTP statuses only. The usual suspects, and what to check next.'],
      ['expansion, common_mistake', 'Acronyms only. What the letters stand for, and what people get wrong.'],
    ],
    links: [
      ...Object.entries(HTTP).map(([code, { name }]) => ({ path: `/wtf/http/${code}`, label: code, note: name })),
      ...errorCodes.map(code => ({ path: `/wtf/error/${code}`, label: code })),
      ...Object.keys(TERMS).map(term => ({ path: `/wtf/acronym/${term.toLowerCase()}`, label: term })),
    ],
  },
  excuse: {
    about: 'A reason you can send to a person, scaled to the situation. Nobody has to invent a family emergency.',
    notes: [
      ['?tone=', 'Shifts the wording, and is echoed back. Up to 32 characters.'],
      ['plausibility', 'Always 0.78. It is a joke, not a score.'],
      ['follow_up_risk', 'Always 0.25. The odds someone asks a second question.'],
    ],
    links: pool('excuse'),
  },
  decide: {
    about: 'Hand off a small decision. It commits to an answer, which is more than most meetings manage.',
    notes: [
      ['?choices=a,b,c', 'Two to twenty options, up to 128 characters each. /decide/a/b/c works too.'],
      ['choice, index', 'What it picked, and where that sat in your list. Yes or no comes back as answer.'],
    ],
    links: [
      { path: '/decide?choices=ship,wait,rollback', label: 'your own list' },
      { path: '/decide/yes-no', label: 'yes-no' },
      { path: '/decide/coin', label: 'coin' },
    ],
  },
  status: {
    about: 'A short line for a status page, a channel topic, or a dashboard tile.',
    notes: [
      ['state', 'The category, except broken becomes down and done becomes complete.'],
      ['severity', '5 for broken, 2 for everything else.'],
    ],
    links: pool('status'),
  },
  ack: {
    about: 'Ten shades of “got it”, so you can stop typing “noted” by hand.',
    notes: [['acknowledged', 'true for everything except rejected.']],
    links: pool('ack'),
  },
  blame: {
    about: 'A plausible suspect, and something real to check.',
    notes: [
      ['culprit', 'The component being accused. Never a person.'],
      ['check', 'A diagnostic step that tests the theory.'],
      ['confidence', 'Always 0.74. It is a bit, not telemetry.'],
    ],
    links: pool('blame'),
  },
  eta: {
    about: 'Give it a stated duration. It returns what that tends to mean once the work starts.',
    notes: [
      ['?estimate=2d', 'A whole number and a unit: s, m, h, d, or w.'],
      ['interpreted_eta', 'The realistic range. Only honest never inflates it.'],
      ['normalized_seconds', 'Your estimate in seconds, for doing arithmetic.'],
    ],
    links: etaCategories.map(category => ({ path: `/eta/${category}?estimate=2d`, label: category })),
  },
  reason: {
    about: 'The grown-up sibling of excuse: a defensible reason for something you already did.',
    notes: [['?tone=', 'Shifts the wording, and is echoed back. Defaults to professional.']],
    links: pool('reason'),
  },
  placeholder: {
    about: 'Fictional content shaped like the real thing, for demos and tests. Better than Latin.',
    notes: [
      ['?count=12', 'From 1 to 25 items. Above 1, data is an array.'],
      ['/:kind', `Add a shape to the path: ${placeholderKinds.join(', ')}.`],
    ],
    links: placeholderCategories.map(category => ({ path: `/placeholder/${category}`, label: category })),
  },
};
