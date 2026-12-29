// Teacher's notes for the LLM tutor, one per stage: a known-good design with its numbers,
// and the common ways a design breaks a target, with the real cause and the fix.
// Other valid designs are fine; these let the tutor tell what's actually wrong.

export type Pitfall = { symptom: string; cause: string; fix: string }
export type StageGuide = { reference: string; pitfalls: Pitfall[] }

const KV_COST =
  'The key-value database (DynamoDB-style) has no base fee but charges for every read and write (writes cost more), so it gets expensive at high steady traffic, even behind a cache.'

export const GUIDES: Record<string, StageGuide> = {
  // ── URL shortener ──
  s1: {
    reference: 'Web browser → API server (1 instance, $60) → SQL database ($140). About $200/month, passes easily at 10 req/s.',
    pitfalls: [
      { symptom: 'Browser wired straight to a database', cause: 'Browsers cannot safely query a database; there is no code to make the redirect.', fix: 'Browser → API server → database.' },
      { symptom: 'Requests served 0% / scorecard shows dashes', cause: 'The path is incomplete (no browser, server or database, or a missing connection), or traffic is not running.', fix: 'Complete browser → API server → database and run traffic.' },
    ],
  },
  s2: {
    reference:
      'Web browser → API server (1 instance) → Cache ($90) → SQL database ($140). The cache answers ~95% of lookups, so the database sees ~200 req/s. About $290/month.',
    pitfalls: [
      { symptom: 'Requests served low / latency high, database over 100%', cause: 'Every one of 4,000 lookups/s hits the database (SQL handles ~1,500 reads/s).', fix: 'A cache between the API server and the database.' },
      { symptom: 'Cost over budget with read replicas', cause: 'SQL needs ~3 replicas at $140 each to take 4,000 reads/s, which costs more than a $90 cache.', fix: 'A cache instead of (or as well as fewer) replicas.' },
      { symptom: 'Cost over budget with a key-value database and no cache', cause: KV_COST, fix: 'Put a cache in front, or use the SQL database.' },
      { symptom: 'Cost over budget with a document database', cause: 'The document database costs $390 base plus $200 per replica.', fix: 'SQL database + cache.' },
      { symptom: 'Cache on the canvas but database still overloaded', cause: 'The cache is not on the request path (e.g. not connected between the API server and the database).', fix: 'Wire API server → Cache → database.' },
    ],
  },
  s3: {
    reference:
      'Web browser → Load balancer ($25) → API server ×5 ($300) → Cache ($90) → SQL database ($140). About $555/month; cache misses (~1,000 req/s) fit within SQL’s ~1,500 reads/s. Each API instance handles ~5,000 req/s, so 4 is the bare minimum at 20,000 req/s and 5 gives headroom.',
    pitfalls: [
      { symptom: 'Monthly cost over budget, key-value database is most of it', cause: KV_COST + ' At 20,000 req/s even the ~1,000 cache misses/s plus writes come to ~$1,300/month.', fix: 'Swap the key-value database for the SQL database (flat $140).' },
      { symptom: 'Requests served low, API server over 100%', cause: 'Too few API instances for 20,000 req/s (~5,000 each).', fix: 'Load balancer in front and 4–5 instances.' },
      { symptom: 'Availability failing', cause: 'A single API instance is a single point of failure.', fix: 'Several instances behind a load balancer.' },
      { symptom: 'Instances added but no load balancer', cause: 'Nothing spreads requests across the copies.', fix: 'Browser → Load balancer → API server.' },
      { symptom: 'Cost over budget with many instances', cause: 'Each instance is $60/month; 10+ is waste.', fix: 'Use about 5.' },
    ],
  },
  s4: {
    reference:
      'The stage 3 design plus API server → ID generator ($40), which hands out unique code ranges. About $600/month. (Alternative: a single database sequence, the "dbSequence" choice.)',
    pitfalls: [
      { symptom: 'Unique codes: collisions!', cause: 'Several API instances each make random codes independently, so two can pick the same one.', fix: 'An ID generator connected to the API server (or a database sequence).' },
      { symptom: 'They suggest checking the database for duplicates first', cause: 'That adds a read to every write and still races between servers.', fix: 'Codes unique by construction from an ID generator.' },
    ],
  },
  s5: {
    reference:
      'Web browser → CDN ($250) → Load balancer → API server ×5 → Cache → SQL database, plus the ID generator. About $850/month. The CDN answers most redirects at edge locations near users.',
    pitfalls: [
      { symptom: 'Avg latency over target, nothing overloaded', cause: 'Users are worldwide; a round trip to one region is ~160 ms whatever the servers do.', fix: 'A CDN in front of the load balancer.' },
      { symptom: 'They add more servers or a bigger cache to fix latency', cause: 'The delay is distance, not capacity.', fix: 'A CDN.' },
    ],
  },

  // ── Knowledge assistant (RAG) ──
  r1: {
    reference: 'Web browser → API server ($60) → Large LLM ($0.006 per question × 50k/month = $300). About $360/month; answers in ~2.6 s.',
    pitfalls: [
      { symptom: 'Browser wired straight to an LLM', cause: 'The model API key would ship to every browser.', fix: 'Browser → API server → LLM.' },
      { symptom: 'Scorecard shows dashes / 0%', cause: 'Path incomplete or traffic not running.', fix: 'Browser → API server → Large LLM, then run traffic.' },
    ],
  },
  r2: {
    reference: 'Answer path: API server → Embedding model, API server → Vector database ($300), API server → Large LLM. Ingestion: Worker ($120) ↔ Object storage ($20), Worker → Embedding model, Worker → the same Vector database. About $1,800/month; grounded 94%.',
    pitfalls: [
      { symptom: 'Grounded answers ~25%', cause: 'No retrieval: the model only knows the public internet.', fix: 'Add the embedding model + vector database on the answer path and an ingestion worker.' },
      { symptom: 'Vector database on the canvas but grounded still ~25%', cause: 'The vector database is empty (no worker loading documents), or the API server has no embedding model to turn the question into a vector, or the worker writes to a different vector database.', fix: 'Worker linked to Object storage, an Embedding model and the same Vector database; API server → Embedding model.' },
      { symptom: 'SQL or key-value database added', cause: 'Exact-match databases cannot search by meaning.', fix: 'Use the Vector database.' },
    ],
  },
  r3: {
    reference: 'r2 design + Cache (semantic, $90) + Small LLM, with API server connected to Cache, Small LLM and Large LLM. ~35% cache hits; 70% of the rest to the small model. Models ~$4,300 → total about $5,100/month; answers ~1.2 s; grounded 92%.',
    pitfalls: [
      { symptom: 'Answer time huge / questions dropped, Large LLM over 100%', cause: 'The Large LLM rate limit is ~40 questions/s and all 60/s go to it.', fix: 'Semantic cache plus routing easy questions to a Small LLM.' },
      { symptom: 'Cost over budget with only the cache added', cause: 'The large model still answers 65% of 3M questions at $0.006 each (~$11,700).', fix: 'Also add a Small LLM so both models are connected (routing).' },
      { symptom: 'Cost slightly over budget with only the Small LLM added alongside', cause: 'Routing alone leaves models at ~$6,700.', fix: 'Add the semantic cache too.' },
      { symptom: 'Grounded answers fail (84%) after switching to the Small LLM only', cause: 'The small model struggles with hard questions when it gets every question.', fix: 'Keep the Large LLM connected too, so hard questions route to it.' },
    ],
  },
  r4: {
    reference: 'r3 design + Identity provider ($200), API server → Identity provider; cache keyed per permission group (the "cacheByGroup" choice). About $5,600/month.',
    pitfalls: [
      { symptom: 'Access respected: no, with no identity provider', cause: 'Nothing knows who is asking, so every search covers every document.', fix: 'API server → Identity provider; filter retrieval by the user\'s groups.' },
      { symptom: 'Access respected: no, identity provider present', cause: 'The semantic cache is shared across users, so it can return an answer built from documents the next person may not see.', fix: 'Choose to keep cached answers per permission group (cacheByGroup).' },
    ],
  },
  r5: {
    reference: 'r4 design + Message queue ($400): Object storage → queue → Worker (worker still → Embedding model and → Vector database). Only ~2% of 2M chunks re-embedded daily. About $5,900/month; freshness ~1 min.',
    pitfalls: [
      { symptom: 'Index freshness 24 h and cost over budget', cause: 'The worker re-embeds all 2M chunks every night (~$1,200/month of embeddings) and edits wait up to a day.', fix: 'Object storage → Message queue → Worker for change events.' },
      { symptom: 'Queue added but freshness still 24 h', cause: 'The queue is not between Object storage and the Worker (needs Object storage → queue and queue → Worker).', fix: 'Wire Object storage → Message queue → Worker.' },
    ],
  },
}
