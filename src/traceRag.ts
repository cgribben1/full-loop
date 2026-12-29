import type { Edge } from '@xyflow/react'
import { PART_BY_ID } from './data/components'
import type { PartNode, SimResult } from './sim'
import type { Stop, Trace } from './trace'

// Knowledge assistant trace: Priya asks a policy question and gets a grounded answer with a source.

const Q = 'How many days of holiday do I get?'

export function canTraceRag(sim: SimResult) {
  const c = sim.chain
  return !!(c.client && c.compute && (c.llm || c.llmSmall))
}

export function buildRagTrace(nodes: PartNode[], edges: Edge[], sim: SimResult, flags: Record<string, boolean>): Trace {
  const { client, lb, compute, cache, llm, llmSmall, embed, vector, auth } = sim.chain
  const part = (id?: string) => PART_BY_ID[nodes.find((n) => n.id === id)?.data.partId ?? '']
  const has = (a?: string, b?: string) => !!a && !!b && edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))
  const inst = nodes.find((n) => n.id === compute)?.data.instances ?? 1
  const api = part(compute)
  const retrieval = !!(embed && vector && has(compute, embed) && has(compute, vector))
  const routed = !!(llm && llmSmall)
  const model = routed || !llm ? llmSmall! : llm
  const byGroup = !!flags.cacheByGroup
  const stops: Stop[] = []
  const via = (packet: string, back = false) => {
    if (lb) stops.push({ node: lb, title: part(lb).name, packet, back, ms: 2, say: back ? 'The load balancer passes the answer back out.' : 'The load balancer hands the question to the least busy API server.', verb: back ? 'pass the reply back' : `pick least busy of ${inst}`, body: back ? 'Passes the answer back out.' : 'Sends the question to the least busy API server.' })
  }

  // every call is made by the API server, so each answer comes back to it before the next call goes out
  const backToApi = (packet: string, out: string, verb: string, code: string, body: string, say: string) =>
    stops.push({ node: compute!, title: api.name, packet, out, back: true, ms: 1, verb, code: [code], body, say })
  // the calls the API server makes, in order: who is this, what does the question mean, have we answered it before, which documents match.
  // A semantic cache matches by meaning, so the question is embedded before the cache is checked.
  const useCache = !!(cache && has(compute, cache))
  const canEmbed = !!(embed && has(compute, embed))
  const calls: ('auth' | 'embed' | 'cache' | 'vector')[] = []
  if (auth) calls.push('auth')
  if (canEmbed && (useCache || retrieval)) calls.push('embed')
  if (useCache) calls.push('cache')
  if (retrieval) calls.push('vector')
  const sends = { auth: 'login token', embed: 'question', cache: `${canEmbed ? 'similar vector?' : 'similar question?'}${byGroup ? ' (her group)' : ''}`, vector: 'similarity search' }
  const after = (k: (typeof calls)[number]) => {
    const n = calls[calls.indexOf(k) + 1]
    return n ? sends[n] : 'prompt'
  }

  stops.push({ node: client!, title: 'Priya asks', say: 'Priya types her question into the chat app.', packet: '', out: 'question', scene: 'ask', ms: 0, body: `Priya, in the London office, types "${Q}"` })
  via('question')
  stops.push({ node: compute!, title: api.name, say: 'The API server receives the question.', packet: 'question', out: calls.length ? sends[calls[0]] : 'prompt', ms: 3, code: ['on("POST /ask", async req => {', '  const q = readQuestion(req)', auth ? '  const user = await sso.verify(req)' : '  // no login check yet', canEmbed ? '  const v = await embedQuestion(q)' : '  const prompt = q', '})'], verb: 'read the question', body: 'Receives the question and starts gathering what the model will need.' })

  if (auth) {
    stops.push({ node: auth, title: part(auth).name, say: 'The identity provider confirms who Priya is and which groups she\'s in.', packet: 'login token', out: "Priya's groups", ms: 20, verb: 'check token → list groups', body: 'Confirms who Priya is and which groups she belongs to. Searches will only cover documents those groups may read.' })
    backToApi("Priya's groups", after('auth'), 'note her groups → next call', 'const groups = user.groups // uk-staff, eng', 'Gets Priya\'s groups back, keeps them for the search, and moves on.', 'Her groups come back to the API server, ready to filter the search.')
  }
  if (calls.includes('embed')) {
    stops.push({ node: embed!, title: part(embed).name, say: 'The embedding model turns the question into numbers that capture its meaning.', packet: 'question', out: 'vector', ms: 40, verb: 'text → 1,536 numbers', body: 'Turns the question into a vector: a list of numbers that captures its meaning, so similar questions land near each other.' })
    backToApi(
      'vector', after('embed'),
      useCache ? 'got the vector → check the cache' : 'got the vector → search',
      useCache ? 'const hit = await cache.similar(v)' : 'const results = await vectors.search(v, 3)',
      useCache ? 'Gets the question\'s vector back and checks the cache with it first.' : 'Gets the question\'s vector back and uses it to search the documents.',
      'The vector comes back to the API server.',
    )
  }
  if (useCache) {
    stops.push({
      node: cache!, title: part(cache).name, say: canEmbed ? 'The cache compares the question\'s meaning with past questions: nothing close enough yet.' : 'The cache looks for a past answer to a similar question: none yet.', packet: sends.cache, out: 'no match', tone: 'miss', ms: 2,
      keys: {
        mode: 'miss',
        rows: [
          [byGroup ? 'us · PTO?' : '"PTO allowance?"', '15 days (US)…'],
          [byGroup ? 'uk · Expenses?' : '"Dinner limit?"', '£40 per person'],
          [byGroup ? 'uk · Parental?' : '"Parental leave?"', '26 weeks…'],
        ],
        target: 'holiday', value: '',
      },
      body: byGroup ? 'Looks for a past answer to a question like this, but only among answers built for Priya\'s group. None yet.' : 'Looks for a past answer to a question with the same meaning. Nothing close enough yet.',
    })
    backToApi('no match', after('cache'), 'no cached answer → carry on', 'if (!hit) { /* work it out */ }', 'Nothing usable in the cache, so it carries on and works the answer out.', 'No match, so the API server carries on.')
  }
  if (retrieval) {
    stops.push({
      node: vector!, title: part(vector).name, say: auth ? 'The vector database finds the 3 closest chunks Priya is allowed to see.' : 'The vector database finds the 3 chunks closest in meaning.', packet: 'similarity search', out: '3 chunks', tone: 'hit', ms: 25,
      keys: {
        mode: 'hit',
        rows: [
          ['US benefits', auth ? 'no access: skipped' : '15 days PTO…'],
          ['Travel policy', 'Book trains early…'],
          ['UK handbook', '25 days + bank hols'],
        ],
        target: 'UK handbook', value: '25 days + bank hols',
      },
      body: auth ? 'Finds the chunks closest in meaning to the question, skipping any Priya isn\'t allowed to see. The UK handbook is the best match.' : 'Finds the chunks closest in meaning to the question. Without a permission filter, the US-only benefits doc comes back too.',
    })
  }
  stops.push({
    node: compute!, title: api.name, packet: retrieval ? '3 chunks' : 'question', out: 'prompt', ms: 2,
    say: retrieval ? 'The API server builds a prompt from the chunks and the question.' : 'The API server sends the bare question to the model.',
    verb: retrieval ? (routed ? 'build prompt → easy, use small model' : 'question + chunks → prompt') : routed ? 'easy question → small model' : 'question → prompt',
    code: [
      retrieval ? 'const chunks = allowedOnly(results)' : '// no documents to add',
      retrieval ? 'const prompt = buildPrompt(chunks, q)' : 'const prompt = q',
      routed ? 'const model = pickModel(q)' : '// one model for everything',
      'return askModel(model, prompt)',
    ],
    body: retrieval ? 'Builds a prompt: "Answer using only these passages, and cite them", then the chunks, then Priya\'s question.' : 'Sends the bare question. The model has never seen the company\'s handbook.',
  })
  stops.push({
    node: model, title: part(model).name, say: retrieval ? 'The LLM writes the answer from the chunks, citing its source.' : 'The LLM guesses from general knowledge.', packet: retrieval ? 'prompt + 3 chunks' : 'prompt', out: retrieval ? 'answer + source' : 'answer', ms: part(model).latencyMs,
    verb: retrieval ? 'read passages → write answer' : 'guess from general knowledge',
    stream: retrieval
      ? [['25', '28', '20'], ['days', 'working', 'annual'], ['plus', 'and', '+'], ['bank', 'public', 'national'], ['holidays', 'days', 'leave'], ['[§6.1]', '[§6.2]', '(UK)']]
      : [['Typically', 'Usually', 'Most'], ['20–28', '25', '28'], ['days,', 'days', 'working'], ['depending', 'based', 'varying'], ['on', 'by', 'with'], ['contract', 'country', 'role']],
    body: retrieval ? 'Reads the passages and writes a short answer, citing where it came from.' : 'Writes a confident, generic answer. It might be right, it might not: it can\'t know your policy.',
  })
  stops.push({ node: compute!, title: api.name, say: cache && has(compute, cache) ? 'The API server saves the answer to the cache and sends it back.' : 'The API server sends the answer back.', packet: 'answer', out: 'answer', back: true, ms: 1, code: [...(cache && has(compute, cache) ? [byGroup ? 'await cache.save(group, q, answer)' : 'await cache.save(q, answer)'] : []), 'logCost(q, model)', 'return sendAnswer(answer, sources)'], verb: cache && has(compute, cache) ? 'save to cache → reply' : 'send the answer back', body: cache ? 'Saves the answer in the semantic cache for the next similar question, then replies.' : 'Sends the answer back to Priya.' })
  via('answer', true)
  stops.push({ node: client!, title: 'Priya gets her answer', say: retrieval ? 'Priya sees the answer, with a link to the exact source.' : 'Priya sees an answer, but with no source to check.', packet: 'answer', back: true, tone: 'done', scene: retrieval ? 'answer' : 'guess', ms: 20, body: retrieval ? 'The answer appears with a link to the exact handbook section.' : 'An answer appears, with no source. Priya has no way to check it.' })

  const total = stops.reduce((a, s) => a + s.ms, 0)
  return { scenario: 'cold', stops, total, servers: inst, finale: { url: 'ask', label: 'Answered' } }
}

// Ingestion trace: HR uploads a new UK handbook, and it flows into the vector database so questions can find it.
// Needs a worker that reads the document store (directly, or via a queue of change events), an embedding model and the vector database.
export function buildRagIngestTrace(nodes: PartNode[], edges: Edge[], sim: SimResult): Trace | null {
  const { worker, objstore, queue, embed, auth } = sim.chain
  const has = (a?: string, b?: string) => !!a && !!b && edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))
  const vector = nodes.find((n) => PART_BY_ID[n.data.partId]?.category === 'vector' && has(worker, n.id))?.id
  if (!worker || !objstore || !embed || !vector || !has(worker, embed)) return null
  const name = (id: string) => PART_BY_ID[nodes.find((n) => n.id === id)?.data.partId ?? '']?.name ?? ''
  const viaQueue = !!queue && has(objstore, queue) && has(queue, worker)
  const stops: Stop[] = []
  const add = (node: string, packet: string, say: string, back = false) => stops.push({ node, title: name(node), packet, say, body: say, back, ms: 0 })

  add(objstore, '', 'HR uploads the new UK handbook to the document store.')
  if (viaQueue) {
    add(queue!, 'change event', 'The document store posts a "document changed" event on the queue.')
    add(worker, 'change event', 'The worker picks up the event straight away.')
    add(objstore, 'file request', 'The worker asks the document store for the new file.')
    add(worker, 'handbook file', 'The file comes back to the worker.', true)
  } else {
    add(worker, 'handbook file', 'Overnight, the worker reads every document in the store, including the new handbook.')
  }
  add(embed, 'text chunks', 'The worker cuts the handbook into 42 chunks and sends them to the embedding model.')
  add(worker, 'vectors', 'Each chunk comes back as a vector: numbers that capture its meaning.', true)
  add(vector, auth ? 'chunks + vectors + access tags' : 'chunks + vectors', auth ? 'The worker saves the chunks, their vectors and who may read them in the vector database.' : 'The worker saves the chunks and their vectors in the vector database.')
  return { scenario: 'create', stops, total: 0, servers: 1, finale: { url: 'ingest', label: 'Indexed' } }
}
