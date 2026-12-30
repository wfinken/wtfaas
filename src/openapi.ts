// The OpenAPI document, built from the same lists the router uses.
import { corpus } from './generated/corpus';
import { ORIGIN, VERSION, descriptions, etaCategories, placeholderCategories, placeholderKinds } from './catalog';
import { HTTP, TERMS, ERRORS } from './wtf-data';

const pathParam = (name: string, values: readonly string[]) => ({ name, in: 'path', required: true, schema: { type: 'string', enum: values } });
const queryParam = (name: string, description: string, schema: object = { type: 'string' }, required = false) => ({ name, in: 'query', description, required, schema });

const shared = ['seed', 'format'].map(name => ({ $ref: `#/components/parameters/${name}` }));
const wording = [queryParam('tone', 'Shifts the wording.', { type: 'string', maxLength: 32 }), queryParam('context', 'Shifts the wording.', { type: 'string', maxLength: 256 })];
const error = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });

function get(operationId: string, summary: string, parameters: object[] = []) {
  return { get: {
    operationId, summary, parameters: [...parameters, ...shared],
    responses: {
      200: { description: 'The answer.', content: { 'application/json': { schema: { type: 'object' } }, 'text/plain': { schema: { type: 'string' } }, 'text/html': { schema: { type: 'string' } } } },
      400: error('Invalid input.'), 404: error('Unknown module or category. Valid values are in error.suggestions.'),
      406: error('Unknown format.'), 429: error('Rate limited, when the host has rate limiting switched on.'),
    },
  } };
}

export function openapi() {
  const messages = (['ack', 'status', 'reason', 'excuse', 'blame'] as const).map(id =>
    [`/${id}/{category}`, get(id, descriptions[id], [pathParam('category', Object.keys(corpus[id])), ...wording])]);
  return {
    openapi: '3.1.0',
    info: { title: 'WTFaaS', version: VERSION, description: 'What The Fuck as a Service. Tiny answers over HTTP.', license: { name: 'MIT', identifier: 'MIT' } },
    servers: [{ url: ORIGIN }],
    paths: {
      '/wtf/http/{code}': get('wtfHttp', 'Explain an HTTP status.', [pathParam('code', Object.keys(HTTP))]),
      '/wtf/error/{code}': get('wtfError', 'Explain a system error code.', [pathParam('code', Object.keys(ERRORS))]),
      '/wtf/acronym/{term}': get('wtfAcronym', 'Expand and explain an acronym.', [pathParam('term', Object.keys(TERMS))]),
      ...Object.fromEntries(messages),
      '/decide': get('decide', 'Pick one of your options.', [queryParam('choices', 'Two to twenty comma-separated options.', { type: 'string', examples: ['ship,wait,rollback'] }, true)]),
      '/decide/yes-no': get('decideYesNo', 'Answer yes or no.'),
      '/decide/coin': get('decideCoin', 'Flip a coin.'),
      '/eta/{category}': get('eta', descriptions.eta, [pathParam('category', etaCategories), queryParam('estimate', 'One duration.', { type: 'string', pattern: '^\\d{1,4}[smhdw]$', default: '2d' })]),
      ...Object.fromEntries(['', '/{kind}'].map(kind => [`/placeholder/{category}${kind}`, get(kind ? 'placeholderKind' : 'placeholder', descriptions.placeholder, [
        pathParam('category', placeholderCategories), ...(kind ? [pathParam('kind', placeholderKinds)] : []),
        queryParam('count', 'How many items. Above 1, data is an array.', { type: 'integer', minimum: 1, maximum: 25, default: 1 }),
      ])])),
      '/random': get('random', 'A reply from a random message module.', wording),
      '/modules': get('modules', 'Every module, category, and alias.'),
      '/health': get('health', 'Liveness check and corpus size.'),
    },
    components: {
      parameters: {
        seed: queryParam('seed', 'Send the same seed to get the same answer.', { type: 'string', maxLength: 128 }),
        format: queryParam('format', 'Overrides the Accept header.', { type: 'string', enum: ['json', 'text', 'html'] }),
      },
      schemas: { Error: { type: 'object', required: ['error'], properties: { error: {
        type: 'object', required: ['code', 'message', 'status'],
        properties: { code: { type: 'string' }, message: { type: 'string' }, status: { type: 'integer' }, suggestions: { type: 'array', items: { type: 'string' } } },
      } } } },
    },
  };
}
