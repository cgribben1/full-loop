import { ragWiring } from '../simRag'
import { SHORTENER_REACTIONS, hasPart, linked, runOk, type Ctx, type Reaction, type StageDef } from './stages'

// Company knowledge assistant (RAG): "ask our policies and contracts anything".

const wire = (c: Ctx) => ragWiring(c.nodes, c.edges)
const ran = (c: Ctx) => c.running && c.rampDone

export const RAG_REACTIONS: Reaction[] = [
  ...SHORTENER_REACTIONS.filter((r) => r.id === 'multi-no-lb'),
  {
    id: 'rag-client-to-llm',
    when: (c) => linked(c, 'client', 'llm'),
    say: [
      "Hold on: the chat app is wired **straight to the model**.",
      'To call a model you need an API key. If the browser calls it, the key ships inside the web page, and anyone can copy it and run up your bill. Put an API server in between.',
    ],
  },
  {
    id: 'rag-db',
    when: (c) => c.nodes.some((n) => n.data.partId === 'sql' || n.data.partId === 'kv'),
    say: ['A regular database finds rows by exact values. Our questions rarely use the exact words in the policy ("holiday" vs "annual leave"). What kind of search do we need?'],
  },
  {
    id: 'rag-cdn',
    when: (c) => hasPart(c, 'cdn'),
    say: ["A CDN caches identical responses near users. Every answer here depends on the question and on who's asking, so there's little for it to cache."],
  },
]

export const RAG_STAGES: StageDef[] = [
  // ───────────────────────────────────────────── 1
  {
    id: 'r1', title: 'Walking skeleton', short: 'Skeleton',
    brief: 'A pilot for one team: staff ask questions in a chat app. 2 questions/s at peak.',
    load: 2, writeFrac: 0, region: 'single', rag: { qps: 2, monthly: 50_000, chunks: 200_000 },
    targets: { success: 0.99, latency: 6_000, cost: 1_000 },
    steps: [
      {
        say: [
          "A client wants a **company knowledge assistant**: staff ask questions in a chat app (\"How many days of holiday do I get?\") and get answers from the company's own policies and contracts.",
          "This is the most common enterprise AI build there is. Let's start with a pilot for one team. **What actually writes the answer?**",
        ],
        ask: [
          {
            label: 'A large language model (LLM)', advance: true,
            reply: ['Right. A model like Claude or GPT writes the answer. Our system decides what to send it and what to do with the reply.'],
          },
          {
            label: 'A search engine over the documents', advance: false,
            reply: ['Search will play a part. But staff want a written answer, not a list of links. What turns information into a sentence?'],
          },
        ],
      },
      {
        say: ['Build the skeleton: a **Web browser** (our chat app), an **API server** and a **Large LLM**. Wire **browser → API server → Large LLM**.'],
        waitFor: (c) => linked(c, 'client', 'compute') && !!wire(c).llm,
        hints: ['The LLMs are under **AI models** in the parts list.', 'Drag from the dot on the right of one part to the dot on the left of the next.'],
      },
      {
        say: ['**Why put an API server in the middle, rather than calling the model from the browser?**'],
        ask: [
          {
            label: 'To keep the model API key secret', advance: true,
            reply: ['Yes. The key lives on the server. The server is also where we\'ll add everything else: company documents, permissions, logging and cost controls.'],
          },
          {
            label: "It's faster", advance: false,
            reply: ["It's actually one extra hop. What would a browser need in order to call the model directly?"],
          },
        ],
      },
      {
        say: ['Run it.'],
        waitFor: runOk,
        hints: ['Press **▶ Run traffic** in the top right.'],
        done: ['Questions go in, answers come out. A working skeleton.'],
      },
      {
        say: ['Answers take a couple of seconds: models write a word at a time. In real apps you **stream** the words to the screen as they arrive so it feels instant.'],
      },
    ],
  },

  // ───────────────────────────────────────────── 2
  {
    id: 'r2', title: 'It makes things up', short: 'Grounding',
    brief: 'The pilot widens. Staff report confident, wrong answers about company policy.',
    load: 5, writeFrac: 0, region: 'single', rag: { qps: 5, monthly: 200_000, chunks: 200_000 },
    targets: { success: 0.99, latency: 6_000, grounded: 0.9, cost: 3_000 },
    steps: [
      {
        say: ['The pilot is widening, and staff are reporting **confident, wrong answers** about company policy. Run it and look at **Grounded answers**.'],
        waitFor: ran,
      },
      {
        say: ['Only about a quarter of answers are backed by company documents. **Why does the model get company policy wrong?**'],
        ask: [
          {
            label: "It has never seen the company's documents", advance: true,
            reply: [
              "Exactly. The model learned from the public internet. It has never read this company's leave policy, so it **makes up** something plausible.",
              "This is called **hallucination**, and it's the number one complaint about enterprise chatbots.",
            ],
          },
          {
            label: 'The model is too small', advance: false,
            reply: ["Even the biggest model can't know a document it has never seen. What's missing from what we send it?"],
          },
        ],
      },
      {
        say: ['We could fine-tune a model on the documents, but it\'s slow, expensive and goes stale. **What\'s a simpler way to get the right facts in front of the model?**'],
        ask: [
          {
            label: 'Find the relevant passages and put them in the prompt', advance: true,
            reply: [
              "Yes: **retrieval-augmented generation (RAG)**. For each question, look up the few most relevant chunks of company documents and send them with the question: \"Answer using only these extracts.\"",
              'The model becomes a reader of your documents, not a memoriser of the internet.',
            ],
          },
          {
            label: 'Paste every document into every prompt', advance: false,
            reply: ['200,000 chunks is millions of words: far more than a prompt can hold, and you\'d pay for every word on every question. How could we send just the relevant few?'],
          },
        ],
      },
      {
        say: ['"Relevant" has to mean *similar in meaning*: "How much holiday do I get?" should find a policy that says "annual leave". **How can a computer search by meaning?**'],
        ask: [
          {
            label: 'Turn text into vectors and find the nearest ones', advance: true,
            reply: [
              'Right. An **embedding model** turns any text into a list of numbers (a vector) where similar meanings land close together.',
              'A **vector database** stores every chunk\'s vector and finds the closest ones to the question\'s vector in milliseconds.',
            ],
          },
          {
            label: 'Keyword search', advance: false,
            reply: ['Keywords miss "holiday" vs "annual leave". What kind of search matches meaning rather than exact words?'],
          },
        ],
      },
      {
        say: [
          'Two pieces to build. **Answering:** API server → **Embedding model** (turn the question into a vector) and API server → **Vector database** (find the closest chunks).',
          '**Loading the documents:** a **Worker** that reads the **Object storage** where the documents live, sends chunks to an embedding model, and writes them into the vector database.',
        ],
        waitFor: (c) => wire(c).retrieval,
        hints: [
          'Answering: connect the API server to an Embedding model and to a Vector database.',
          'Loading: connect the Worker to Object storage, to an Embedding model and to the same Vector database.',
          'One Embedding model can serve both the API server and the worker.',
        ],
        done: ['The index is loaded and every question now brings its own evidence.'],
      },
      {
        say: ['Run it and check **Grounded answers**.'],
        waitFor: runOk,
        hints: ['Make sure traffic is running and the vector database is connected on both sides.'],
        done: ["Over 90% grounded. The model now answers from the company's actual documents, and can cite them."],
      },
    ],
  },

  // ───────────────────────────────────────────── 3
  {
    id: 'r3', title: 'Company-wide rollout', short: 'Rollout',
    brief: 'Rolled out to all 40,000 staff: 60 questions/s at peak, 3 million a month.',
    load: 60, writeFrac: 0, region: 'single', rag: { qps: 60, monthly: 3_000_000, chunks: 200_000 },
    targets: { success: 0.99, latency: 3_000, grounded: 0.9, cost: 6_000 },
    steps: [
      {
        say: ['It works, so it\'s going **company-wide**: 40,000 staff, 60 questions a second at peak, 3 million a month. Run it.'],
        waitFor: ran,
      },
      {
        say: ['Answers are crawling and the bill has exploded. **What is the bottleneck?**'],
        skipIf: runOk,
        ask: [
          {
            label: 'The Large LLM: rate limit and price per question', advance: true,
            reply: [
              'Yes. Model providers cap how many requests you can send (here, about 40 a second), and the large model costs about half a cent per question.',
              "At this traffic you're queuing behind the rate limit and paying for every question at the top price.",
            ],
          },
          {
            label: 'The vector database', advance: false,
            reply: ['Check its numbers: a vector search takes milliseconds. Which part is over its limit, and which part is most of the bill?'],
          },
          {
            label: 'Not enough API servers', advance: false,
            reply: ["The API server is barely working. It's waiting. What is it waiting for?"],
          },
        ],
      },
      {
        say: ['Lots of staff ask the same things: "How much holiday do I get?", "How do I book travel?". **How can we avoid paying the model to answer the same question twice?**'],
        ask: [
          {
            label: 'Cache answers to similar questions', advance: true,
            reply: [
              'Yes: a **semantic cache**. It stores each answer with the question\'s vector, so "how much holiday do I get" and "what\'s my annual leave" hit the same entry.',
              'About a third of questions are repeats like this, answered in milliseconds for free.',
            ],
          },
          {
            label: 'Cache answers by exact question text', advance: false,
            reply: ['That helps a little, but people rarely type a question exactly the same way. What could match questions that *mean* the same thing?'],
          },
        ],
      },
      {
        say: ['Most remaining questions are simple look-ups. **Does every question need the biggest model?**'],
        ask: [
          {
            label: 'No: route easy ones to a small, cheap model', advance: true,
            reply: [
              'Exactly: **model routing**. A small model is about 10× cheaper and 3× faster, and with good retrieved context it handles simple questions well.',
              'Send the easy ~70% to the small model and keep the large one for the hard ones.',
            ],
          },
          {
            label: 'Yes: quality matters most', advance: false,
            reply: ['Quality matters. But when the right policy extract is in the prompt, does "Where do I submit expenses?" need the most powerful model on earth?'],
          },
        ],
      },
      {
        say: ['Add a **Cache** (API server → Cache) and a **Small LLM** alongside the large one (API server → Small LLM). Then get everything green.'],
        waitFor: runOk,
        hints: [
          'The API server should connect to the Cache, the Small LLM and the Large LLM.',
          'Using only the small model saves money but fails Grounded answers: it struggles with the hard questions.',
          'Cache alone still leaves the large model at its rate limit. You need both.',
        ],
        done: ['A third of questions are answered from the cache; most of the rest go to the small model. Faster and much cheaper.'],
      },
    ],
  },

  // ───────────────────────────────────────────── 4
  {
    id: 'r4', title: 'Who can see what', short: 'Permissions',
    brief: 'HR and finance documents are now indexed. An intern asked about salaries and got the CEO\'s pay.',
    load: 60, writeFrac: 0, region: 'single', rag: { qps: 60, monthly: 3_000_000, chunks: 200_000, acl: true },
    targets: { success: 0.99, latency: 3_000, grounded: 0.9, correctness: true, cost: 6_000 },
    steps: [
      {
        say: ['HR and finance documents have been added to the index. Then an intern asked "what are salaries like here?" and got **the CEO\'s pay**. Run it and look at **Access respected**.'],
        waitFor: ran,
      },
      {
        say: ['**What does the system need to know before it searches?**'],
        ask: [
          {
            label: 'Who is asking, and what they may see', advance: true,
            reply: [
              "Right. Today every question searches every document. The system needs the user's identity and groups (all-staff, finance, HR…) from the company's **single sign-on**.",
              'Each chunk is tagged with the groups allowed to read it, and the vector search only looks at chunks the user is allowed to see.',
            ],
          },
          {
            label: 'Tell the model not to reveal secrets', advance: false,
            reply: ["Once the CEO's salary is in the prompt, you're trusting the model not to repeat it, and people are very good at talking models round. Where should the filtering happen instead?"],
          },
        ],
      },
      {
        say: ['Add an **Identity provider** and connect **API server → Identity provider**.'],
        waitFor: (c) => !!wire(c).auth,
        hints: ['The identity provider is under **Identity** in the parts list.'],
      },
      {
        say: ['There\'s one more leak, and it\'s sneaky. **What about the semantic cache?**'],
        skipIf: (c) => !wire(c).cache,
        ask: [
          {
            label: "Keep cached answers separate per permission group", advance: true, flag: 'cacheByGroup',
            reply: [
              "Yes. Otherwise a finance manager's answer about salaries is cached, and the intern asking a similar question gets it straight back without any permission check.",
              "I've set the cache to keep answers per permission group. Slightly fewer hits, but no leaks.",
            ],
          },
          {
            label: "It's fine: the cache only stores answers", advance: false,
            reply: ['Who asked the question that produced a cached answer, and who might receive it next?'],
          },
        ],
      },
      {
        say: ['Get everything green.'],
        waitFor: runOk,
        hints: ['Check the cost: permission checks and a slightly lower cache hit rate add a little.'],
        done: ['Every search is filtered by what the person may see, and the cache can no longer leak between groups.'],
      },
    ],
  },

  // ───────────────────────────────────────────── 5
  {
    id: 'r5', title: 'Stale answers', short: 'Freshness',
    brief: 'All 2 million chunks of company documents are indexed. Policies change daily, but the index rebuilds nightly.',
    load: 60, writeFrac: 0, region: 'single', rag: { qps: 60, monthly: 3_000_000, chunks: 2_000_000, acl: true },
    targets: { success: 0.99, latency: 3_000, grounded: 0.9, correctness: true, freshness: 900, cost: 6_500 },
    steps: [
      {
        say: ['Every document in the company is now indexed: **2 million chunks**. HR changed the travel policy this morning, and the assistant is still quoting the old one. Run it.'],
        waitFor: ran,
      },
      {
        say: ['**Index freshness** says 24 hours, and the embedding bill has jumped. **Why both?**'],
        ask: [
          {
            label: 'The worker re-embeds everything every night', advance: true,
            reply: ['Exactly. A nightly batch re-indexes all 2 million chunks, even though only about 2% change on a typical day. You pay for the other 98% every night, and changes wait up to a day.'],
          },
          {
            label: 'The vector database is slow', advance: false,
            reply: ['Searches are fine. Look at how documents get into the index, and how often.'],
          },
        ],
      },
      {
        say: ['**How could we re-index only what changed, as soon as it changes?**'],
        ask: [
          {
            label: 'Send "document changed" events through a queue', advance: true,
            reply: [
              'Yes. The document store emits an event whenever a file is added, edited or deleted. Events go onto a **message queue**, and the worker re-embeds just that document.',
              'Changes reach answers within a minute, and you only pay to embed what changed.',
            ],
          },
          {
            label: 'Re-index every hour', advance: false,
            reply: ['Fresher, but now you pay to re-embed all 2 million chunks 24 times a day. How could the worker know which documents changed?'],
          },
        ],
      },
      {
        say: ['Add a **Message queue**: connect **Object storage → queue → Worker**. Then get everything green.'],
        waitFor: runOk,
        hints: [
          'The queue is under **Streaming**.',
          'The worker should still connect to the embedding model and the vector database.',
        ],
        done: ['Edits reach answers within a minute, and the embedding bill dropped.'],
      },
      {
        say: [
          "**That's a production RAG system.** Documents flow in through change events, a worker and an embedding model into a vector database; each question is checked against single sign-on, served from a semantic cache or answered by a routed model with permission-filtered context.",
          'Press **Trace a question** to follow one question end to end.',
        ],
      },
    ],
  },
]
