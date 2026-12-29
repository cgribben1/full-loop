import { SHORTENER_BEATS } from './beats'
import { SHORTENER_REACTIONS, SHORTENER_STAGES } from '../data/stages'
import { simulate } from '../sim'
import { buildTrace, canTrace } from '../trace'
import type { Level } from './types'

export const SHORTENER: Level = {
  id: 'shortener',
  title: 'URL shortener',
  classic: true,
  tagline: 'A warm-up with no AI: the classic first system design question. Turn long links into short ones, then keep redirects instant as traffic explodes.',
  topics: ['Caching', 'Load balancing', 'Unique IDs', 'CDNs'],
  stages: SHORTENER_STAGES,
  reactions: SHORTENER_REACTIONS,
  parts: ['browser', 'cdn', 'lb', 'api', 'cache', 'sql', 'kv', 'docdb', 'idgen', 'queue', 'objstore'],
  simulate,
  canTrace,
  animatedIo: true,
  loopTrace: true,
  buildTrace: (nodes, edges, sim, stage) => buildTrace(nodes, edges, sim, 'cold', stage.region === 'global'),
  traceLabel: 'Trace a request',
  beats: SHORTENER_BEATS,
  choiceFlags: [{ id: 'dbSequence', meaning: 'They chose to generate codes from a single database sequence / auto-increment counter (avoids duplicates without an ID generator part).' }],
  quiz: [
    {
      q: 'Why does a cache help a URL shortener so much?',
      options: ['Redirects are read far more often than links are created, and a few links get most clicks', 'Caches are cheaper than databases per gigabyte', 'It removes the need for a database'],
      answer: 0, why: 'Read-heavy and skewed traffic means a small cache answers most lookups.',
    },
    {
      q: 'What makes it safe to put a load balancer in front of many API servers?',
      options: ['The servers are stateless: links live in the database and cache', 'Each server has its own copy of the database', 'The load balancer remembers which server owns each link'],
      answer: 0, why: 'Any server can answer any request, so traffic can go anywhere.',
    },
    {
      q: 'Two servers each generate a random 6-character code at the same moment. What is the risk, and the fix?',
      options: ['They might pick the same code; hand out unique codes from an ID generator', 'The codes will be too short; use 10 characters', 'Nothing: random codes never collide'],
      answer: 0, why: 'Counter ranges or pre-generated keys are unique by construction.',
    },
    {
      q: 'What do you give up by caching redirects at a CDN?',
      options: ['Your servers stop seeing most clicks, so analytics need the CDN logs', 'Redirects become slower', 'Links can no longer be created'],
      answer: 0, why: 'The edge answers without asking the origin.',
    },
    {
      q: '301 or 302: which redirect keeps every click reaching your servers?',
      options: ['302 (temporary): browsers ask again each time', '301 (permanent)', 'Both are cached forever'],
      answer: 0, why: 'Browsers cache 301s, so repeat clicks skip your service.',
    },
  ],
}
