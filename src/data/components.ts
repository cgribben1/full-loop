// Catalogue of generic parts the player can place; each lists common real-world providers.
// Numbers are rough, interview-grade estimates — good enough to show bottlenecks, not benchmarks.

export type Category =
  | 'client'
  | 'cdn'
  | 'lb'
  | 'compute'
  | 'cache'
  | 'database'
  | 'idgen'
  | 'stream'
  | 'storage'
  | 'worker'
  | 'llm'
  | 'vector'
  | 'auth'
  | 'human'
  | 'erp'

export const CATEGORY_META: Record<Category, { label: string; tag: string; tone: string }> = {
  client: { label: 'Clients', tag: 'CLIENT', tone: 'slate' },
  cdn: { label: 'Edge / CDN', tag: 'EDGE', tone: 'cyan' },
  lb: { label: 'Load balancers', tag: 'NETWORK', tone: 'blue' },
  compute: { label: 'API servers', tag: 'COMPUTE', tone: 'violet' },
  cache: { label: 'Caches', tag: 'CACHE', tone: 'orange' },
  database: { label: 'Databases', tag: 'DATABASE', tone: 'green' },
  idgen: { label: 'ID generation', tag: 'SERVICE', tone: 'pink' },
  stream: { label: 'Streaming', tag: 'STREAM', tone: 'amber' },
  storage: { label: 'Object storage', tag: 'STORAGE', tone: 'amber' },
  worker: { label: 'Workers', tag: 'WORKER', tone: 'pink' },
  llm: { label: 'AI models', tag: 'MODEL', tone: 'indigo' },
  vector: { label: 'Vector databases', tag: 'VECTOR', tone: 'teal' },
  auth: { label: 'Identity', tag: 'IDENTITY', tone: 'slate' },
  human: { label: 'People', tag: 'HUMAN', tone: 'rose' },
  erp: { label: 'Business systems', tag: 'ERP', tone: 'sky' },
}

export type IoTable = { cols: string[]; rows: string[][] }

export type PartDef = {
  id: string
  name: string
  vendor: string // common providers, e.g. "Redis · Memcached"
  category: Category
  icon: string // PartIcon name
  blurb: string
  costPerMonth: number // per instance / base
  latencyMs: number
  capacityRps?: number // per instance (compute, lb, cache, idgen, cdn, queue)
  readCap?: number // databases
  writeCap?: number
  replicaCost?: number // databases: cost per read replica
  perRequestCost?: { read: number; write: number } // $ per million (managed key-value stores; AI models: per million questions)
  hitRate?: number // cache / cdn
  scalable?: 'instances' | 'replicas'
  io: { input: IoTable; output: IoTable }
}

const L1 = 'https://www.example-shop.com/products/shoes/running/mens?colour=blue&size=10'
const L2 = 'https://news.example.org/2026/12/16/climate-summit-live-updates'
const L3 = 'https://docs.example.dev/guides/getting-started#install'

const httpIn: IoTable = {
  cols: ['method', 'path', 'body'],
  rows: [
    ['GET', '/3xK9pQ', '—'],
    ['GET', '/aZ81kL', '—'],
    ['POST', '/api/links', `{ "url": "${L3}" }`],
  ],
}

const redirectOut: IoTable = {
  cols: ['status', 'header', 'body'],
  rows: [
    ['301', `Location: ${L1}`, '—'],
    ['301', `Location: ${L2}`, '—'],
    ['201', '—', '{ "short": "https://sho.rt/q7Rt2B" }'],
  ],
}

const sqlIn: IoTable = {
  cols: ['query', 'params'],
  rows: [
    ['SELECT long_url FROM links WHERE code = $1', "'3xK9pQ'"],
    ['SELECT long_url FROM links WHERE code = $1', "'aZ81kL'"],
    ['INSERT INTO links (code, long_url, created_at) VALUES ($1, $2, now())', `'q7Rt2B', '${L3}'`],
  ],
}
const sqlOut: IoTable = {
  cols: ['rows', 'long_url', 'time'],
  rows: [
    ['1', L1, '2.8 ms'],
    ['1', L2, '3.1 ms'],
    ['INSERT 0 1', '—', '4.6 ms'],
  ],
}

const cacheIn: IoTable = {
  cols: ['command', 'key', 'value'],
  rows: [
    ['GET', 'link:3xK9pQ', '—'],
    ['GET', 'link:Zt00xx', '—'],
    ['SET', 'link:Zt00xx', `${L2}  EX 86400`],
  ],
}
const cacheOut: IoTable = {
  cols: ['result', 'value', 'time'],
  rows: [
    ['HIT', L1, '0.3 ms'],
    ['MISS', '(nil) → server asks the database', '0.2 ms'],
    ['OK', 'stored for 24h', '0.3 ms'],
  ],
}

const cdnIn: IoTable = {
  cols: ['from', 'request', 'edge'],
  rows: [
    ['Sydney', 'GET sho.rt/3xK9pQ', 'SYD'],
    ['London', 'GET sho.rt/3xK9pQ', 'LHR'],
    ['São Paulo', 'GET sho.rt/new123', 'GRU'],
  ],
}
const cdnOut: IoTable = {
  cols: ['cache', 'response', 'time'],
  rows: [
    ['HIT', `301 → ${L1}`, '9 ms'],
    ['HIT', `301 → ${L1}`, '6 ms'],
    ['MISS', 'forwarded to origin (Virginia)', '182 ms'],
  ],
}

const lbIn: IoTable = {
  cols: ['client ip', 'request'],
  rows: [
    ['81.2.69.142', 'GET /3xK9pQ'],
    ['203.0.113.9', 'GET /aZ81kL'],
    ['198.51.100.4', 'POST /api/links'],
  ],
}
const lbOut: IoTable = {
  cols: ['routed to', 'health', 'reason'],
  rows: [
    ['api-1 (10.0.1.11)', 'healthy', 'round robin'],
    ['api-2 (10.0.1.12)', 'healthy', 'round robin'],
    ['api-3 (10.0.1.13)', 'healthy', 'least connections'],
  ],
}

const idIn: IoTable = {
  cols: ['caller', 'request'],
  rows: [
    ['api-1', 'give me a batch of 1,000 codes'],
    ['api-2', 'give me a batch of 1,000 codes'],
    ['api-1', 'next code please'],
  ],
}
const idOut: IoTable = {
  cols: ['response', 'note'],
  rows: [
    ['range 1,000,000 – 1,000,999', 'api-1 owns these; nobody else will get them'],
    ['range 1,001,000 – 1,001,999', 'api-2 owns these'],
    ['4c92 (base62 of 1,000,001)', 'unique by construction — no collision check needed'],
  ],
}

const clientIn: IoTable = {
  cols: ['user action'],
  rows: [['clicks sho.rt/3xK9pQ in a tweet'], ['clicks sho.rt/aZ81kL in an email'], ['pastes a long URL and hits Shorten']],
}
const clientOut: IoTable = {
  cols: ['sends'],
  rows: [['GET https://sho.rt/3xK9pQ'], ['GET https://sho.rt/aZ81kL'], [`POST https://sho.rt/api/links  { "url": "${L3}" }`]],
}

export const PARTS: PartDef[] = [
  // ── clients
  {
    id: 'browser', name: 'Web browser', vendor: 'Chrome · Safari · Firefox', category: 'client', icon: 'globe',
    blurb: "The user's browser. Sends requests and follows redirects.",
    costPerMonth: 0, latencyMs: 0, io: { input: clientIn, output: clientOut },
  },

  // ── edge
  {
    id: 'cdn', name: 'CDN', vendor: 'Cloudflare · CloudFront · Akamai', category: 'cdn', icon: 'cloud',
    blurb: 'Edge servers worldwide that answer cached requests near users.',
    costPerMonth: 250, latencyMs: 8, capacityRps: 1_000_000, hitRate: 0.9, io: { input: cdnIn, output: cdnOut },
  },

  // ── load balancers
  {
    id: 'lb', name: 'Load balancer', vendor: 'AWS ALB · NGINX · HAProxy', category: 'lb', icon: 'split',
    blurb: 'Spreads incoming requests across your healthy servers.',
    costPerMonth: 25, latencyMs: 2, capacityRps: 100_000, io: { input: lbIn, output: lbOut },
  },

  // ── compute
  {
    id: 'api', name: 'API server', vendor: 'Node.js · Go · Python', category: 'compute', icon: 'server',
    blurb: 'Runs your code: looks up the code and sends a redirect.',
    costPerMonth: 60, latencyMs: 4, capacityRps: 5_000, scalable: 'instances', io: { input: httpIn, output: redirectOut },
  },

  // ── caches
  {
    id: 'cache', name: 'Cache', vendor: 'Redis · Memcached', category: 'cache', icon: 'zap',
    blurb: 'Keeps hot answers in memory for sub-millisecond lookups.',
    costPerMonth: 90, latencyMs: 0.5, capacityRps: 100_000, hitRate: 0.95, io: { input: cacheIn, output: cacheOut },
  },

  // ── databases
  {
    id: 'sql', name: 'SQL database', vendor: 'PostgreSQL · MySQL · SQL Server', category: 'database', icon: 'database',
    blurb: 'Relational tables. Fast key lookups; one primary takes writes.',
    costPerMonth: 140, latencyMs: 3, readCap: 1_500, writeCap: 1_000, replicaCost: 140, scalable: 'replicas',
    io: { input: sqlIn, output: sqlOut },
  },
  {
    id: 'kv', name: 'Key-value database', vendor: 'DynamoDB · Cassandra · Bigtable', category: 'database', icon: 'grid',
    blurb: 'Looks records up by key. Scales almost without limit.',
    costPerMonth: 0, latencyMs: 6, readCap: 40_000, writeCap: 40_000, perRequestCost: { read: 0.25, write: 1.25 },
    io: {
      input: {
        cols: ['operation', 'key'],
        rows: [['get', 'code = "3xK9pQ"'], ['get', 'code = "aZ81kL"'], ['put', `code = "q7Rt2B", url = "${L3}"`]],
      },
      output: {
        cols: ['item', 'time'],
        rows: [[`{ code: "3xK9pQ", url: "${L1}" }`, '5 ms'], [`{ code: "aZ81kL", url: "${L2}" }`, '6 ms'], ['ok', '8 ms']],
      },
    },
  },
  {
    id: 'docdb', name: 'Document database', vendor: 'MongoDB · Firestore · Cosmos DB', category: 'database', icon: 'braces',
    blurb: 'Stores flexible JSON-like documents. Our records have two fields.',
    costPerMonth: 390, latencyMs: 4, readCap: 3_000, writeCap: 2_000, replicaCost: 200, scalable: 'replicas',
    io: {
      input: {
        cols: ['call'],
        rows: [["links.findOne({ _id: '3xK9pQ' })"], ["links.findOne({ _id: 'aZ81kL' })"], [`links.insertOne({ _id: 'q7Rt2B', url: '${L3}' })`]],
      },
      output: {
        cols: ['document', 'time'],
        rows: [[`{ _id: '3xK9pQ', url: '${L1}' }`, '3 ms'], [`{ _id: 'aZ81kL', url: '${L2}' }`, '4 ms'], ["{ acknowledged: true }", '5 ms']],
      },
    },
  },

  // ── id generation
  {
    id: 'idgen', name: 'ID generator', vendor: 'Key service · ZooKeeper · Snowflake IDs', category: 'idgen', icon: 'key',
    blurb: 'Hands out short codes that are guaranteed to be unique.',
    costPerMonth: 40, latencyMs: 0.5, capacityRps: 50_000, io: { input: idIn, output: idOut },
  },

  // ── distractors / later
  {
    id: 'queue', name: 'Message queue', vendor: 'Kafka · SQS · RabbitMQ', category: 'stream', icon: 'queue',
    blurb: 'A durable log: producers drop events in, consumers read them later.',
    costPerMonth: 400, latencyMs: 1, capacityRps: 500_000,
    io: {
      input: { cols: ['topic', 'event'], rows: [['clicks', '{ code: "3xK9pQ", ts: 1765900000, country: "GB" }']] },
      output: { cols: ['consumer', 'offset'], rows: [['analytics-job', '1,284,551']] },
    },
  },
  {
    id: 'worker', name: 'Worker', vendor: 'Celery · Sidekiq · Lambda', category: 'worker', icon: 'cog',
    blurb: 'Background jobs: picks events off a queue and does the slow work.',
    costPerMonth: 120, latencyMs: 2, capacityRps: 50_000, scalable: 'instances',
    io: {
      input: { cols: ['job'], rows: [['fan out post 9812 by @sam']] },
      output: { cols: ['result'], rows: [['pushed to 400 timelines in 8 ms']] },
    },
  },
  {
    id: 'objstore', name: 'Object storage', vendor: 'S3 · Azure Blob · GCS', category: 'storage', icon: 'box',
    blurb: 'Cheap storage for files: images, logs, backups.',
    costPerMonth: 20, latencyMs: 30, capacityRps: 5_500,
    io: {
      input: { cols: ['request'], rows: [['PUT logs/2026-12-16/edge-001.gz']] },
      output: { cols: ['response'], rows: [['200 OK · ETag "9b2cf5…"']] },
    },
  },

  // ── AI (knowledge assistant level)
  {
    id: 'llm', name: 'Large LLM', vendor: 'Claude Opus · GPT · Gemini Pro', category: 'llm', icon: 'sparkle',
    blurb: 'The most capable model: best answers, but slow, pricey, and rate-limited.',
    costPerMonth: 0, latencyMs: 2500, capacityRps: 40, perRequestCost: { read: 6_000, write: 0 },
    io: {
      input: { cols: ['prompt'], rows: [['Context: [3 policy extracts]\nQuestion: How many days of holiday do I get?']] },
      output: { cols: ['answer', 'time'], rows: [['"25 days a year, plus bank holidays (Leave policy §2.1)."', '2.4 s']] },
    },
  },
  {
    id: 'llmSmall', name: 'Small LLM', vendor: 'Claude Haiku · GPT mini · Llama', category: 'llm', icon: 'feather',
    blurb: 'A fast, cheap model. Great at simple, well-grounded questions; weaker on hard ones.',
    costPerMonth: 0, latencyMs: 700, capacityRps: 300, perRequestCost: { read: 600, write: 0 },
    io: {
      input: { cols: ['prompt'], rows: [['Context: [3 policy extracts]\nQuestion: Where do I submit expenses?']] },
      output: { cols: ['answer', 'time'], rows: [['"In Workday, under Expenses (Expenses policy §1)."', '0.6 s']] },
    },
  },
  {
    id: 'embed', name: 'Embedding model', vendor: 'OpenAI · Cohere · Voyage', category: 'llm', icon: 'embed',
    blurb: 'Turns text into a list of numbers (a vector) that captures its meaning.',
    costPerMonth: 0, latencyMs: 60, capacityRps: 3_000, perRequestCost: { read: 20, write: 0 },
    io: {
      input: { cols: ['text'], rows: [['"How many days of holiday do I get?"'], ['"Staff receive 25 days of annual leave…"']] },
      output: { cols: ['vector (1,024 numbers)'], rows: [['[0.021, -0.113, 0.087, …]'], ['[0.019, -0.108, 0.091, …]']] },
    },
  },
  {
    id: 'vector', name: 'Vector database', vendor: 'Pinecone · pgvector · Weaviate', category: 'vector', icon: 'scatter',
    blurb: 'Stores text chunks with their vectors, and finds the chunks closest in meaning to a question.',
    costPerMonth: 300, latencyMs: 30, capacityRps: 1_500,
    io: {
      input: { cols: ['query'], rows: [['nearest 3 to [0.021, -0.113, …]  where groups ∋ "all-staff"']] },
      output: { cols: ['chunk', 'score'], rows: [['Leave policy §2.1: "25 days of annual leave…"', '0.91'], ['Leave policy §2.4: "bank holidays are…"', '0.84'], ['HR FAQ: "carrying over leave…"', '0.79']] },
    },
  },
  {
    id: 'auth', name: 'Identity provider', vendor: 'Okta · Entra ID · Auth0', category: 'auth', icon: 'lock',
    blurb: 'Single sign-on: says who the user is and which groups they belong to.',
    costPerMonth: 200, latencyMs: 20, capacityRps: 5_000,
    io: {
      input: { cols: ['request'], rows: [['who is token eyJhbGci…?']] },
      output: { cols: ['answer'], rows: [['priya@acme.com · groups: all-staff, finance']] },
    },
  },

  // ── Invoice automation level
  {
    id: 'ocr', name: 'Document OCR', vendor: 'Azure Document Intelligence · Textract · Document AI', category: 'llm', icon: 'scan',
    blurb: 'Reads scans and PDFs into text and tables. Fast and cheap, but it doesn\'t know which number is the total.',
    costPerMonth: 0, latencyMs: 1500, capacityRps: 10, perRequestCost: { read: 1_500, write: 0 },
    io: {
      input: { cols: ['file'], rows: [['INV-20931.pdf (2 pages, scanned)'], ['acme-dec.pdf (1 page)']] },
      output: { cols: ['text'], rows: [['"ACME Ltd … Net 4,010.00 … VAT 802.00 … Total 4,812.00"'], ['"Invoice no. 7781 … Amount due £96.50"']] },
    },
  },
  {
    id: 'review', name: 'Human review', vendor: 'AP clerks · review app', category: 'human', icon: 'usercheck',
    blurb: 'Finance clerks check the invoices the AI isn\'t sure about, fix any mistakes and approve them. Each clerk handles about 5 a minute.',
    costPerMonth: 2_500, latencyMs: 0, capacityRps: 5 / 60, scalable: 'instances',
    io: {
      input: { cols: ['invoice', 'why it\'s here'], rows: [['INV-20944 · Bolt & Co', 'total unclear (0.62)'], ['INV-20951 · Nordwind', 'PO number missing']] },
      output: { cols: ['result'], rows: [['corrected total → approved'], ['PO added → approved']] },
    },
  },
  {
    id: 'erp', name: 'ERP', vendor: 'SAP S/4HANA · Oracle · Dynamics 365', category: 'erp', icon: 'building',
    blurb: 'The company\'s finance system of record. A posted invoice gets paid, so wrong data here means wrong payments.',
    costPerMonth: 0, latencyMs: 800, capacityRps: 10,
    io: {
      input: { cols: ['request'], rows: [['POST /invoices { supplier: "ACME Ltd", total: 4812.00, vat: 802.00, po: "PO-5521" }']] },
      output: { cols: ['response'], rows: [['201 document 5105600123 · due 2027-01-17']] },
    },
  },
]

export const PART_BY_ID: Record<string, PartDef> = Object.fromEntries(PARTS.map((p) => [p.id, p]))
