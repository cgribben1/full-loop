// The lesson plan the LLM tutor follows: the main beats of each stage, in a sensible order.
// The tutor decides how to get there (questions, multiple choice, reacting to the canvas);
// these say what the learner should understand or build before the stage is done.

export type Beat = {
  id: string
  goal: string // what the learner should understand or have built
  evidence: string // how the tutor can tell it's been reached
}

export const SHORTENER_BEATS: Record<string, Beat[]> = {
  s1: [
    { id: 'client', goal: "Every request starts at a client: the user's web browser.", evidence: 'A Web browser is on the canvas, or they say the request starts in the browser.' },
    { id: 'server', goal: 'An API server that runs our code receives the request; the browser never talks to the database directly.', evidence: 'Browser → API server connection on the canvas.' },
    { id: 'database', goal: 'A database stores each short code with its long URL so the server can look it up (any database type is fine).', evidence: 'API server → a database on the canvas.' },
    { id: 'redirect', goal: 'The server replies with an HTTP redirect (301 or 302) whose Location header is the long URL; the browser follows it.', evidence: 'They pick or say redirect / 301 / 302.' },
    { id: 'run', goal: 'Run traffic and see the skeleton pass at 10 requests/s.', evidence: 'Traffic running and the scorecard all passing.' },
  ],
  s2: [
    { id: 'diagnose', goal: 'Run traffic at 4,000 requests/s and find the bottleneck: the database is overloaded by lookups.', evidence: 'Traffic has run; they identify the database as the part under strain.' },
    { id: 'read-heavy', goal: 'Redirects (reads) vastly outnumber new links (writes), and a few popular links get most clicks.', evidence: 'They pick or say reads ≫ writes / popular links repeat.' },
    { id: 'cache', goal: 'Put an in-memory cache (e.g. Redis) in front of the database so most lookups never reach it. Read replicas also work but cost more.', evidence: 'A Cache is connected between the API server and the database (or replicas added), and the scorecard passes.' },
    { id: 'hit-rate', goal: 'Understand hit rate: the database now only sees cache misses.', evidence: 'They answer a question about why the database load dropped.' },
  ],
  s3: [
    { id: 'maxed', goal: 'At 20,000 requests/s a single API server is maxed out, and if it dies the site goes down.', evidence: 'Traffic has run at 20,000 requests/s this stage and they identify the API server as the bottleneck or single point of failure.' },
    { id: 'scale-out', goal: 'Run several copies of the API server (instances) behind a load balancer: horizontal scaling.', evidence: 'Browser → Load balancer → API server with 4+ instances.' },
    { id: 'stateless', goal: 'Servers must be stateless (data lives in the cache/database) so any copy can serve any request.', evidence: 'They pick or say stateless / any server can handle any request.' },
    { id: 'pass', goal: 'Meet the targets within the cost budget (watch per-request database pricing).', evidence: 'Traffic running and the scorecard all passing.' },
  ],
  s4: [
    { id: 'collisions', goal: 'With many servers each making random codes, two can generate the same code: duplicates.', evidence: 'Traffic has run this stage and they identify the "unique codes" failure and why it happens.' },
    { id: 'idgen', goal: 'A central ID generator hands out codes that are unique by construction (counter ranges per server, or pre-generated keys); checking for duplicates in the database is slow and still races.', evidence: 'API server → ID generator on the canvas and the scorecard passes.' },
    { id: 'encoding', goal: 'Numbers are turned into short codes with base62 (a–z, A–Z, 0–9).', evidence: 'They answer a question about how a number becomes a short code.' },
  ],
  s5: [
    { id: 'distance', goal: 'Users far from the one region wait on distance (round-trip time), not on your servers.', evidence: 'Traffic has run this stage and they identify distance / latency for far-away users as the problem.' },
    { id: 'cdn', goal: 'Serve redirects from CDN edge locations near users; the redirect is the same for everyone so it caches perfectly.', evidence: 'Browser → CDN → the rest of the system, and the scorecard passes.' },
    { id: 'tradeoff', goal: 'Trade-off: answers served at the edge never reach your servers, so click counting needs logs or a 302 instead of a cached 301.', evidence: 'They answer a question about what you lose with a CDN.' },
  ],
}

export const RAG_BEATS: Record<string, Beat[]> = {
  r1: [
    { id: 'llm', goal: 'A large language model writes the answers; our system decides what to send it.', evidence: 'They pick or say an LLM writes the answer.' },
    { id: 'skeleton', goal: 'Walking skeleton: chat app (browser) → API server → Large LLM.', evidence: 'Browser → API server → Large LLM on the canvas.' },
    { id: 'server', goal: 'The API server sits in the middle so the model API key stays secret (and to add documents, permissions and logging later).', evidence: 'They pick or say the key must not ship to the browser.' },
    { id: 'run', goal: 'Run traffic and see it pass at 2 questions/s.', evidence: 'Traffic running and the scorecard all passing.' },
  ],
  r2: [
    { id: 'diagnose', goal: 'Grounded answers are ~25%: the model has never seen the company\'s documents, so it hallucinates plausible policy.', evidence: 'Traffic has run this stage; they identify missing company knowledge / hallucination.' },
    { id: 'rag', goal: 'Retrieval-augmented generation: for each question, find the few most relevant document chunks and put them in the prompt (not fine-tuning, not pasting everything).', evidence: 'They pick or describe retrieving relevant passages into the prompt.' },
    { id: 'vectors', goal: 'Search by meaning: an embedding model turns text into vectors; a vector database finds the chunks nearest the question.', evidence: 'They pick or say embeddings / vector search.' },
    { id: 'build', goal: 'Answer path: API server → Embedding model and → Vector database. Ingestion: Worker ↔ Object storage, Worker → Embedding model, Worker → the same Vector database.', evidence: 'Both paths on the canvas and Grounded answers passing.' },
  ],
  r3: [
    { id: 'diagnose', goal: 'At 60 questions/s the Large LLM is the bottleneck: it hits its ~40/s rate limit and costs ~$0.006 per question.', evidence: 'Traffic has run this stage; they identify the large model (rate limit / price) as the problem.' },
    { id: 'semantic-cache', goal: 'A semantic cache answers repeat questions (matched by meaning) without calling a model: ~35% of traffic.', evidence: 'API server → Cache on the canvas, and they explain matching similar questions.' },
    { id: 'routing', goal: 'Model routing: send easy questions (~70%) to a small, cheap, fast model; keep the large one for hard questions. Small-only fails grounding.', evidence: 'API server → Small LLM and → Large LLM, and the scorecard passes.' },
  ],
  r4: [
    { id: 'diagnose', goal: 'Every search covers every document, so people see answers from documents they may not read.', evidence: 'Traffic has run this stage; they identify the missing permission check.' },
    { id: 'identity', goal: 'Get who is asking and their groups from single sign-on, and filter the vector search to chunks the user may read (not "ask the model to keep secrets").', evidence: 'API server → Identity provider on the canvas, and they explain filtering at retrieval.' },
    { id: 'cache-leak', goal: 'The semantic cache must keep answers per permission group, or it hands one person\'s answer to someone else.', evidence: 'They choose to key the cache by permission group (sets the "cacheByGroup" flag), or there is no cache.' },
  ],
  r5: [
    { id: 'diagnose', goal: 'The worker re-embeds all 2M chunks nightly: answers lag by up to a day and the embedding bill is high, though only ~2% changes daily.', evidence: 'Traffic has run this stage; they identify the nightly full re-index as the cause.' },
    { id: 'events', goal: 'Incremental indexing: the document store emits change events onto a message queue; the worker re-embeds only what changed, within a minute.', evidence: 'Object storage → Message queue → Worker on the canvas, and freshness and cost pass.' },
  ],
}

// Independent mode: the tutor doesn't lead, so these are what to check the learner understood, not a script.
