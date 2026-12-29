import type { Edge } from '@xyflow/react'
import type { PartNode, SimResult, Stage } from '../sim'
import { PART_BY_ID, type Category } from './components'

// Everything the tutor can look at when deciding what to say next.
export type Ctx = {
  nodes: PartNode[]
  edges: Edge[]
  sim: SimResult
  running: boolean
  rampDone: boolean
  passed: boolean
  selected?: string
  flags: Record<string, boolean>
}

export type Option = {
  label: string
  reply: string[]
  advance?: boolean // false = a nudge; the question stays open
  flag?: string // remember the choice
}

export type Step = {
  say: string[]
  ask?: Option[]
  waitFor?: (c: Ctx) => boolean
  hints?: string[]
  done?: string[] | ((c: Ctx) => string[]) // said when waitFor becomes true
  skipIf?: (c: Ctx) => boolean
}

export type Reaction = { id: string; when: (c: Ctx) => boolean; say: string[] }

export type StageDef = Stage & {
  id: string
  title: string
  short: string
  brief: string
  steps: Step[]
  reactions?: Reaction[]
}

// ── helpers
export const has = (c: Ctx, cat: Category) => c.nodes.some((n) => PART_BY_ID[n.data.partId]?.category === cat)
export const hasPart = (c: Ctx, id: string) => c.nodes.some((n) => n.data.partId === id)
export const catOf = (c: Ctx, nodeId: string) => PART_BY_ID[c.nodes.find((n) => n.id === nodeId)?.data.partId ?? '']?.category
export const linked = (c: Ctx, a: Category, b: Category) => c.edges.some((e) => catOf(c, e.source) === a && catOf(c, e.target) === b)
export const selectedCat = (c: Ctx) => (c.selected ? catOf(c, c.selected) : undefined)
export const instances = (c: Ctx) => Math.max(0, ...c.nodes.filter((n) => PART_BY_ID[n.data.partId]?.category === 'compute').map((n) => n.data.instances))
export const runOk = (c: Ctx) => c.running && c.rampDone && c.passed

// Reactions that can fire in any stage.
export const SHORTENER_REACTIONS: Reaction[] = [
  {
    id: 'client-to-db',
    when: (c) => linked(c, 'client', 'database'),
    say: [
      "Hold on — you've wired the browser **straight to the database**.",
      'For that to work, your database would need to accept connections from anyone on the internet, with credentials shipped inside the web page. What could a curious stranger do with that?',
      "Delete that connection and put a server in between — it's the only thing that should talk to the database.",
    ],
  },
  {
    id: 'queue',
    when: (c) => hasPart(c, 'queue'),
    say: [
      "A message queue is a great tool — a durable log for streaming events between systems.",
      'Which problem in front of you right now does it solve? If you can\'t name one, it\'s cost and complexity without a payoff.',
    ],
  },
  {
    id: 'objstore',
    when: (c) => hasPart(c, 'objstore'),
    say: ['Object storage is brilliant for files — images, logs, backups. Are our records files? Think about how you\'d look up one code among a billion objects, 10,000 times a second.'],
  },
  {
    id: 'docdb',
    when: (c) => hasPart(c, 'docdb'),
    say: ['A document database works fine here. Worth asking yourself, though: our records are two fields — a code and a URL. What does the document model buy you that a key-value or relational store wouldn\'t?'],
  },
  {
    id: 'kv',
    when: (c) => hasPart(c, 'kv'),
    say: ['A key-value database — a natural fit: our access pattern is literally `get(code)`. Keep an eye on the **cost** line though: managed versions charge per request, and redirects are a *lot* of requests.'],
  },
  {
    id: 'multi-no-lb',
    when: (c) => instances(c) > 1 && !has(c, 'lb'),
    say: ['You\'ve added more API servers — but the browser only knows one address. How does a request end up at server #2? Look at the node: only one of them is getting traffic.'],
  },
]

export const SHORTENER_STAGES: StageDef[] = [
  // ───────────────────────────────────────────── 1
  {
    id: 's1', title: 'Walking skeleton', short: 'Skeleton',
    brief: 'Build the simplest thing that works: shorten a URL, follow a short link. 10 requests/s, one region.',
    load: 10, writeFrac: 0.1, region: 'single',
    targets: { success: 0.99, latency: 300, cost: 700 },
    steps: [
      {
        say: [
          "Welcome. We're designing a **URL shortener** — paste in a long link, get back something like `sho.rt/3xK9pQ`, and anyone who clicks it lands on the original page.",
          "It's the classic first system design question, and we'll build it the way real systems grow: something tiny that works end to end, then fix whatever breaks as traffic climbs.",
          'First question. When someone clicks `sho.rt/3xK9pQ`, **where does that request begin?**',
        ],
        ask: [
          {
            label: "In the user's browser", advance: true,
            reply: ['Exactly. Every request starts at a **client** — a browser or an app. Systems are easiest to design if you follow the request from where it starts.'],
          },
          {
            label: 'In the database', advance: false,
            reply: ["The database is where the *answer* lives. But something has to ask the question first. Who's asking?"],
          },
          {
            label: 'At a load balancer', advance: false,
            reply: ["Good instinct for later — but a load balancer only forwards requests. Where are they coming *from*?"],
          },
        ],
      },
      {
        say: ['Drag a **client** onto the canvas from the parts panel.'],
        waitFor: (c) => has(c, 'client'),
        hints: ['Open **Clients** in the parts panel on the left and drag *Web browser* onto the canvas. You can also click a part to drop it in.'],
      },
      {
        say: [
          'The browser sends `GET /3xK9pQ`. Something has to receive that and work out where to send the user.',
          '**What kind of component does that job?**',
        ],
        ask: [
          {
            label: 'A server running our code', advance: true,
            reply: ['Yes — an **application server** (an API). It reads the code, finds the long URL and answers with a redirect.'],
          },
          {
            label: 'The database, directly', advance: false,
            reply: [
              "Could a browser speak SQL to the database directly? Technically… if you opened the database to the whole internet and shipped its password in your web page.",
              "What would stop someone running `DELETE FROM links`?",
            ],
          },
          {
            label: 'A CDN', advance: false,
            reply: ["A CDN can *cache* answers — but on day one there's nothing cached. Someone has to compute the first answer. What runs our logic?"],
          },
        ],
      },
      {
        say: ['Add an **API server** and connect the browser to it — drag from the dot on the right of the browser to the dot on the left of the server.', 'Node.js, Go or Python would all be fine at this scale.'],
        waitFor: (c) => linked(c, 'client', 'compute'),
        hints: [
          'API servers are under **API servers** in the parts panel.',
          "To connect: hover the browser, grab the small dot on its right edge, and drag onto the server's left edge.",
        ],
        done: ['Connected. Notice the server can\'t answer anything yet — it doesn\'t know a single link.'],
      },
      {
        say: ['The server receives `3xK9pQ`. To redirect the user, **what does it need to know?**'],
        ask: [
          {
            label: 'The long URL that code points to', advance: true,
            reply: ["Right — so we need somewhere to keep **code → long URL** pairs, one that survives restarts and crashes."],
          },
          {
            label: "The user's location", advance: false,
            reply: ['Handy for analytics later, but it doesn\'t tell us *where to send them*. What\'s the minimum the server needs?'],
          },
          {
            label: 'Nothing — it can work it out from the code', advance: false,
            reply: [
              'Can it? Try to squeeze an 80-character URL into 6 characters and get it back out. There\'s not enough information in the code.',
              "So the mapping has to be *stored* somewhere. What does that tell us?",
            ],
          },
        ],
      },
      {
        say: [
          'Think about the data: potentially **billions of tiny records**, each just a code and a URL, almost always looked up by exact code.',
          '**What kind of store fits that?**',
        ],
        ask: [
          {
            label: 'Relational, e.g. PostgreSQL', advance: true, flag: 'pickedSql',
            reply: ['Solid choice. One table, a primary key on `code`, and a unique constraint to protect us from duplicates. A SQL database will take us a long way.'],
          },
          {
            label: 'Key-value, e.g. DynamoDB', advance: true, flag: 'pickedKv',
            reply: ["Also a great fit — the access pattern is literally `get(code)`. You trade SQL's flexibility for near-effortless scale, and you pay per request."],
          },
          {
            label: 'Document, e.g. MongoDB', advance: true,
            reply: ['That works. Just be ready for an interviewer to ask what the document model buys you when every record has two fields.'],
          },
          {
            label: "A file on the server's disk", advance: false,
            reply: ['Fine on your laptop. What happens when we add a second server — which disk has the links? Or when this one dies?'],
          },
        ],
      },
      {
        say: ['Add a **database** and connect your API server to it.'],
        waitFor: (c) => linked(c, 'compute', 'database'),
        hints: ['Databases are under **Databases**. Drag one in, then connect the server\'s right dot to the database\'s left dot.'],
        done: ['That\'s a **walking skeleton**: request in, answer out, every layer present.'],
      },
      {
        say: ['Press **Run traffic** (top right) and watch requests flow. Click any component to see what goes in and comes out.'],
        waitFor: runOk,
        hints: [
          'The **Run traffic** button is in the top bar. The scorecard in the top-right of the canvas shows whether you\'re meeting the targets.',
          'Check the path is complete: browser → API server → database, connected in that direction.',
        ],
        done: ['Green across the board. 🎉 It\'s tiny — but it *works*, and that\'s the most important milestone in any build.'],
      },
      {
        say: ["Before we scale it, one thing to lock in. **Redirects** (reads) versus **creating links** (writes) — which happens more?"],
        ask: [
          {
            label: 'Reads, by a lot', advance: true,
            reply: ['Typically **100:1 or more**. A link is created once and clicked many, many times. Hold onto that — it shapes nearly every decision from here.'],
          },
          {
            label: 'Writes', advance: false,
            reply: ['Think about your own behaviour. How many short links have you *made* this year, versus *clicked*?'],
          },
          {
            label: 'Roughly even', advance: false,
            reply: ['Picture one link in a viral tweet. Created once — clicked how many times?'],
          },
        ],
      },
    ],
  },

  // ───────────────────────────────────────────── 2
  {
    id: 's2', title: 'Reads pile up', short: 'Cache',
    brief: 'A newsletter features you. 4,000 requests/s, 99% of them redirects.',
    load: 4_000, writeFrac: 0.01, region: 'single',
    targets: { success: 0.999, latency: 100, cost: 600 },
    steps: [
      {
        say: ['Launch day. A popular newsletter links to us and traffic jumps to **4,000 requests a second**.', 'Press **Run traffic** and watch what happens.'],
        waitFor: (c) => c.running && c.rampDone,
        hints: ['Hit **Run traffic** in the top bar.'],
      },
      {
        say: ['Look at the scorecard, then **click the component that\'s struggling** and read its numbers.'],
        skipIf: (c) => c.passed,
        waitFor: (c) => runOk(c) || (!!c.selected && (c.selected === c.sim.bottleneck || selectedCat(c) === 'database')),
        hints: ['Red or amber nodes are running hot. The database line shows reads against its capacity.'],
        done: (c) =>
          runOk(c)
            ? ["You've already fixed it — nice. Every request was hitting the database; now most stop at the cache.", "Let's make sure you can explain *why* it worked."]
            : ['There it is. The database is doing all the work.'],
      },
      {
        say: ['Remember our read:write ratio. Of these 4,000 requests a second, most are…?'],
        ask: [
          {
            label: 'Redirects for the same popular links', advance: true,
            reply: [
              'Yes — and the answer to *"where does 3xK9pQ go?"* almost never changes.',
              'So why are we asking the database the same question thousands of times a second?',
            ],
          },
          {
            label: 'New links being created', advance: false,
            reply: ['Check the database node: reads vs writes. Writes are about 1% of traffic.'],
          },
        ],
      },
      {
        say: ['**How could we stop asking the database the same question over and over?**'],
        ask: [
          {
            label: 'Put a cache in front of it', advance: true, flag: 'planCache',
            reply: [
              'Yes. Keep hot answers in **memory** — a cache lookup takes well under a millisecond, versus several for a database query.',
              'The usual pattern is **cache-aside**: the server checks the cache first; on a miss it asks the database, then stores the answer in the cache for next time.',
            ],
          },
          {
            label: 'Add read replicas', advance: true, flag: 'planReplicas',
            reply: [
              'A valid, real move: copies of the database that serve reads. Use the **+** on the database node.',
              'Each replica is a full database, though — pay attention to cost. And ask: does the hot set fit in memory, more cheaply?',
            ],
          },
          {
            label: 'Buy a bigger database', advance: false,
            reply: [
              "Vertical scaling is legit and sometimes the right call. But it gets expensive quickly and has a ceiling.",
              'Given the same few links get clicked again and again, is there a cheaper trick?',
            ],
          },
        ],
      },
      {
        say: ['Make your change, then run traffic again.'],
        waitFor: runOk,
        hints: [
          'Drag a **Cache** onto the canvas. Connect **API server → Cache**, and keep **API server → database** for misses and writes.',
          'If you went with replicas, use the **+** on the database node until reads fit — then check the cost.',
        ],
        done: ['Database load collapses, latency drops. That\'s the single highest-leverage change in most read-heavy systems.'],
      },
      {
        say: ['Two follow-ups an interviewer will ask. First: **someone edits where a short link points. What can go wrong?**'],
        ask: [
          {
            label: 'The cache keeps serving the old URL', advance: true,
            reply: ['Right — the cache holds a *copy*. Fixes: delete the cache key when a link changes (invalidation), and give every key a **TTL** so stale entries eventually expire anyway.'],
          },
          {
            label: 'Nothing — the cache is always right', advance: false,
            reply: ['Is it? The cache has a copy of the answer. What happens to the copy when the original changes?'],
          },
        ],
      },
      {
        say: ['Second: **the cache node crashes. What happens?**'],
        ask: [
          {
            label: 'Requests fall through to the database — which may buckle', advance: true,
            reply: [
              'Exactly — a **cold cache** can stampede the database you were protecting.',
              'Real systems replicate the cache, warm it up before taking traffic, and limit how many requests can rebuild the same key at once.',
            ],
          },
          {
            label: 'The whole site goes down', advance: false,
            reply: ["Look at your wiring. The server can still reach the database — so what actually happens to those requests, and can the database take them?"],
          },
        ],
      },
    ],
  },

  // ───────────────────────────────────────────── 3
  {
    id: 's3', title: 'One server isn\'t enough', short: 'Scale out',
    brief: 'You\'re on the front page. 20,000 requests/s — and the site can\'t go down when one machine does.',
    load: 20_000, writeFrac: 0.01, region: 'single',
    targets: { success: 0.999, latency: 100, cost: 1_000, availability: 0.9985 },
    steps: [
      {
        say: ["You're on the front page of a big news site: **20,000 requests a second**. There's also a new line on the scorecard — **availability**.", 'Run it.'],
        waitFor: (c) => c.running && c.rampDone,
      },
      {
        say: ['Your API server is maxed out. **What are your options?**'],
        ask: [
          {
            label: 'Run more copies of the server', advance: true,
            reply: ['**Horizontal scaling.** Cheap boxes, add more as needed. But if there are four servers, how does each request know which one to go to?'],
          },
          {
            label: 'Get a much bigger machine', advance: false,
            reply: ['Works up to a point. But when that one machine reboots for a patch, the whole site is down. Look at the **availability** target.'],
          },
          {
            label: 'Rewrite it in a faster language', advance: false,
            reply: ["A faster language would buy you some headroom. Does it fix the fact that there's only *one* server?"],
          },
        ],
      },
      {
        say: ['**With several servers, how does each request find one?**'],
        ask: [
          {
            label: 'A load balancer that spreads requests', advance: true,
            reply: ['Yes. One stable address for clients; behind it, the load balancer health-checks servers and only sends traffic to healthy ones.'],
          },
          {
            label: 'DNS round robin', advance: false,
            reply: ['That\'s a real technique! But DNS answers get cached for minutes, so it reacts slowly when a server dies. What could react in milliseconds?'],
          },
          {
            label: 'Give the client a list of servers', advance: false,
            reply: ['And when one dies, every client still holding its address is stuck. What could sit in the middle and make that decision for them?'],
          },
        ],
      },
      {
        say: ['Put a **load balancer** between the browser and your servers, and add instances with the **+** on the API server node.'],
        waitFor: runOk,
        hints: [
          'Delete the browser → server connection (click it, press Delete), add a load balancer, then wire browser → load balancer → API server.',
          'Each API server instance handles ~5,000 rps. How many do you need for 20,000 — with headroom for one to fail?',
        ],
        done: ['Traffic is spread, and losing one server no longer takes the site down.'],
      },
      {
        say: ['One detail that makes all of this work: your servers keep **nothing in their own memory** between requests — every lookup goes to the cache or the database. **Why does that matter?**'],
        ask: [
          {
            label: 'Any server can handle any request', advance: true,
            reply: ['Exactly — **stateless** servers are interchangeable. The load balancer can send a request anywhere, and you can add or kill servers freely. Keep state in the data tier.'],
          },
          {
            label: "It doesn't really matter", advance: false,
            reply: ["Imagine server 2 kept a link in its own memory that server 3 doesn't have. The same user clicks twice and lands on different servers. What do they see?"],
          },
        ],
      },
    ],
  },

  // ───────────────────────────────────────────── 4
  {
    id: 's4', title: 'Duplicate codes', short: 'Unique IDs',
    brief: 'A marketing campaign drives link creation up to 500 a second, across all your servers at once.',
    load: 20_000, writeFrac: 0.025, region: 'single',
    targets: { success: 0.999, latency: 100, cost: 1_200, availability: 0.9985, correctness: true },
    steps: [
      {
        say: ['Marketing launches a campaign and **link creation spikes to 500 a second**, spread across all your servers.', 'Run it and watch the new **Unique codes** check.'],
        waitFor: (c) => c.running && c.rampDone,
      },
      {
        say: [
          'Support tickets roll in: two customers got the **same short code** — and one of them now redirects to the other\'s page. 😬',
          '**How is each server choosing codes today?**',
        ],
        skipIf: (c) => c.passed,
        ask: [
          {
            label: 'Each picks a random 6-character code', advance: true,
            reply: [
              "Probably. With 62⁶ ≈ 57 billion possibilities collisions are rare — but 'rare' times millions of links is 'every day'.",
              "Worse, two servers can both check *is 3xK9pQ free?*, both see yes, and both insert. That's a **race condition**.",
            ],
          },
          {
            label: 'Hashing the long URL', advance: true,
            reply: [
              'Take MD5 of the URL and keep the first 6 characters? Then two *different* URLs can share a prefix — a collision.',
              "And with several servers checking and inserting at the same time, you've also got a race.",
            ],
          },
        ],
      },
      {
        say: ['**How can every server hand out codes that are guaranteed to be unique?**'],
        ask: [
          {
            label: 'A counter, converted to base62', advance: true,
            reply: [
              'A counter never repeats. 1,000,000,000 in base62 is just `15ftgG` — six characters.',
              "One counter is a bottleneck… unless each server **claims a range** (say 1M numbers) and counts within it. That's what ZooKeeper is often used for.",
            ],
          },
          {
            label: 'A service that pre-generates codes', advance: true,
            reply: ['A **Key Generation Service**: generate unique codes ahead of time, hand them to servers in batches. Fast, and no collision checks needed.'],
          },
          {
            label: 'Timestamp + machine ID', advance: true,
            reply: ["**Snowflake-style IDs** — Twitter's approach. Unique by construction, no coordination. The catch: 64-bit IDs make longer codes (~11 characters)."],
          },
          {
            label: 'Just retry when you hit a collision', advance: false,
            reply: [
              'With a unique constraint in the database, retries do work — plenty of real systems do it.',
              'But at high write rates you burn extra round trips and still race. Can we make collisions *impossible* instead?',
            ],
          },
        ],
      },
      {
        say: ['Add an **ID generator** and connect your API server to it.'],
        waitFor: runOk,
        hints: ['ID generators are under **ID generation**. Connect API server → ID generator.'],
        done: ['Collisions gone — by construction, not by luck. That\'s the answer interviewers want to hear.'],
      },
      {
        say: ['Trade-off check: **should codes be guessable?** With a counter, `4c92` is followed by `4c93`.'],
        ask: [
          {
            label: 'No — shuffle or encrypt the counter', advance: true,
            reply: ['Good. Sequential codes let anyone walk through every link you\'ve made, including private ones. Shuffle the bits or encrypt the counter before encoding.'],
          },
          {
            label: 'Doesn\'t matter, they\'re public anyway', advance: true,
            reply: ['Some are. But people shorten private doc links too. Sequential codes let anyone enumerate them — worth shuffling the bits before encoding.'],
          },
        ],
      },
    ],
  },

  // ───────────────────────────────────────────── 5
  {
    id: 's5', title: 'Global & viral', short: 'Global',
    brief: 'A celebrity shares a link. 100,000 requests/s from every continent.',
    load: 100_000, writeFrac: 0.003, region: 'global',
    targets: { success: 0.999, latency: 60, cost: 2_000, availability: 0.9995, correctness: true },
    steps: [
      {
        say: ['A celebrity shares one of your links. **100,000 requests a second**, from every continent. Run it.'],
        waitFor: (c) => c.running && c.rampDone,
      },
      {
        say: ['Users in Sydney are waiting ~300ms for a redirect. Your servers are in Virginia. **What\'s slow?**'],
        ask: [
          {
            label: 'Distance — every request crosses the planet', advance: true,
            reply: ['Yes. Light in fibre takes roughly **80ms each way** between Sydney and Virginia. No amount of server tuning beats physics.'],
          },
          {
            label: 'The database', advance: false,
            reply: ["Click the database — it's fine. Where is the time actually going between Sydney and Virginia?"],
          },
        ],
      },
      {
        say: ['A redirect is the **same answer for everyone**. Where could we serve it from?'],
        ask: [
          {
            label: 'A CDN edge near each user', advance: true,
            reply: ['Exactly. Cache the redirect at hundreds of edge locations. Most clicks never reach Virginia — single-digit milliseconds.'],
          },
          {
            label: 'Servers in every region', advance: false,
            reply: ["Valid, and real (multi-region) — but now your data has to be copied everywhere and kept in sync. What's the cheap version for an answer that never changes?"],
          },
        ],
      },
      {
        say: ['Put a **CDN** in front of everything, then fix anything still red.'],
        waitFor: runOk,
        hints: [
          'Wire **browser → CDN → load balancer**. Delete the old browser → load balancer connection.',
          'Check the API server and database nodes — 10% of traffic still reaches the origin.',
        ],
        done: ['Most redirects are served at the edge now; your origin only handles misses and new links.'],
      },
      {
        say: ['Last one. **We\'re caching redirects at the edge — what do we lose?**'],
        ask: [
          {
            label: 'Click analytics — the origin never sees most clicks', advance: true,
            reply: [
              "That's the trade-off. Many shorteners use **302** (temporary) redirects so browsers don't cache forever, and stream the CDN's logs into an analytics pipeline.",
              'Which, incidentally, is where that message queue would finally earn its keep.',
            ],
          },
          {
            label: 'Nothing', advance: false,
            reply: ["If the CDN answers a click, does your server ever find out it happened? Who wants to know how many times their link was clicked?"],
          },
        ],
      },
      {
        say: [
          "**That's the full design.** Client → CDN → load balancer → stateless API servers → cache → database, with collision-free ID generation.",
          'In an interview, walk it in exactly the order you built it: requirements, walking skeleton, then each bottleneck and the trade-off you made to fix it.',
        ],
      },
    ],
  },
]
