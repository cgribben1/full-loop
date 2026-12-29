import type { Edge } from '@xyflow/react'
import { PART_BY_ID, type PartDef } from './data/components'
import { GEO_RTT, dropFrac, fmtInt, fmtRps, pct, queueFactor, statusOf, type Check, type EdgeStat, type NodeStat, type PartNode, type SimResult, type Stage } from './sim'

// Company knowledge assistant (RAG). Staff ask questions in a chat app. An API server can answer with
// an LLM alone (which makes things up about the company), or first look up relevant chunks of company
// documents in a vector database (retrieval), so answers are grounded in the real policies.
// Documents get into the vector database through an ingestion pipeline: document store → worker →
// embedding model → vector database, either as a nightly re-index or as change events through a queue.

const CACHE_HIT = 0.35 // semantic cache: share of questions close enough to one already answered
const CACHE_HIT_BY_GROUP = 0.3 // a little lower when answers are kept separately per permission group
const ROUTE_SMALL = 0.7 // with both models, the share of (easy) questions routed to the small one
const GROUNDED = { none: 0.25, large: 0.94, small: 0.84, routed: 0.92 }
const NIGHTLY_S = 24 * 3600
const EVENT_S = 60
const CHANGED_PER_DAY = 0.02 // share of chunks that change on a typical day

export type RagWiring = ReturnType<typeof ragWiring>

// Who is connected to what, worked out from the canvas. Shared with the tutor script and the trace.
export function ragWiring(nodes: PartNode[], edges: Edge[]) {
  const pid = (id?: string) => nodes.find((n) => n.id === id)?.data.partId
  const cat = (id?: string) => PART_BY_ID[pid(id) ?? '']?.category
  const out = (id?: string) => (id ? edges.filter((e) => e.source === id).map((e) => e.target) : [])
  const linkedEither = (a?: string, b?: string) => !!a && !!b && edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))
  const childCat = (ids: (string | undefined)[], c: string) => {
    for (const id of ids) for (const t of out(id)) if (cat(t) === c) return t
    return undefined
  }
  const childPart = (ids: (string | undefined)[], p: string) => {
    for (const id of ids) for (const t of out(id)) if (pid(t) === p) return t
    return undefined
  }

  const client = nodes.find((n) => cat(n.id) === 'client')?.id
  const lb = childCat([client], 'lb')
  const compute = childCat([client, lb], 'compute')
  const llm = childPart([compute], 'llm')
  const llmSmall = childPart([compute], 'llmSmall')
  const embed = childPart([compute], 'embed')
  const vector = childCat([compute], 'vector')
  const cache = childCat([compute], 'cache')
  const auth = childCat([compute, client], 'auth')

  // ingestion: a worker that reads the document store, embeds chunks and writes them to the vector database
  const workers = nodes.filter((n) => cat(n.id) === 'worker').map((n) => n.id)
  const stores = nodes.filter((n) => cat(n.id) === 'storage').map((n) => n.id)
  const queues = nodes.filter((n) => cat(n.id) === 'stream').map((n) => n.id)
  let worker: string | undefined
  let objstore: string | undefined
  let queue: string | undefined
  let ingestVector: string | undefined
  for (const w of workers) {
    const st = stores.find((s) => linkedEither(w, s))
    const q = queues.find((q) => edges.some((e) => e.source === q && e.target === w))
    const stViaQueue = q ? stores.find((s) => linkedEither(s, q)) : undefined
    const v = childCat([w], 'vector')
    const e = childPart([w], 'embed')
    if ((st || stViaQueue) && v && e) {
      worker = w
      objstore = st ?? stViaQueue
      ingestVector = v
      if (q && stViaQueue) queue = q
      break
    }
    worker ??= w
  }
  const ingested = !!(objstore && ingestVector)
  const retrieval = !!(vector && embed && ingested && ingestVector === vector)
  return { client, lb, compute, llm, llmSmall, embed, vector, cache, auth, worker, objstore, queue, ingested, retrieval, ingestVector, linkedEither }
}

export function simulateRag(nodes: PartNode[], edges: Edge[], stage: Stage, loadFactor: number, flags: Record<string, boolean>): SimResult {
  const r = stage.rag ?? { qps: 0, monthly: 0, chunks: 0 }
  const part = (id?: string): PartDef | undefined => (id ? PART_BY_ID[nodes.find((n) => n.id === id)?.data.partId ?? ''] : undefined)
  const data = (id?: string) => nodes.find((n) => n.id === id)?.data
  const edgeId = (a?: string, b?: string) => (a && b ? edges.find((e) => e.source === a && e.target === b)?.id : undefined)
  const w = ragWiring(nodes, edges)
  const { client, lb, compute, llm, llmSmall, embed, vector, cache, auth, worker, objstore, queue, retrieval } = w

  const issues: string[] = []
  const nodeStats: Record<string, NodeStat> = {}
  const edgeStats: Record<string, EdgeStat> = {}
  const model = llm ?? llmSmall
  const routed = !!(llm && llmSmall)

  // ── wiring problems, in the order a learner would hit them
  if (!client) issues.push('No chat app yet: nobody is asking questions.')
  else if (!compute) issues.push('Connect the chat app to an API server.')
  else if (!model) issues.push('The API server needs a model to write answers: connect it to an LLM.')
  if (client && nodes.some((n) => part(n.id)?.category === 'llm' && edges.some((e) => e.source === client && e.target === n.id)))
    issues.push('The chat app talks straight to the model. That puts your API key in every browser: put an API server in between.')
  if (vector && !w.ingested) issues.push('The vector database is empty: nothing loads company documents into it.')
  if (vector && !embed) issues.push('To search the vector database, the API server first turns the question into a vector: connect it to an embedding model.')
  if (worker && !w.ingested) issues.push('The ingestion worker needs a document store to read, an embedding model, and the vector database to write to.')
  if (w.ingestVector && vector && w.ingestVector !== vector) issues.push('Documents are loaded into a different vector database from the one the API server searches.')

  const Q = r.qps * loadFactor
  const keyed = !!flags.cacheByGroup
  const hit = cache ? (keyed ? CACHE_HIT_BY_GROUP : CACHE_HIT) : 0
  const M = Q * (1 - hit) // questions that need a model
  const toSmall = routed ? ROUTE_SMALL : llmSmall ? 1 : 0
  const geo = GEO_RTT[stage.region]

  // ── load balancer / API server (never the bottleneck here; the models are)
  const lbPart = part(lb)
  if (lb && lbPart) nodeStats[lb] = { rps: Q, util: Q / (lbPart.capacityRps ?? 1e9), latency: lbPart.latencyMs, status: statusOf(Q / (lbPart.capacityRps ?? 1e9)), detail: 'spreading questions across API servers' }
  const cPart = part(compute)
  let cLat = 0
  if (compute && cPart) {
    const inst = data(compute)?.instances ?? 1
    const u = Q / ((cPart.capacityRps ?? 1) * inst)
    cLat = cPart.latencyMs * queueFactor(u)
    nodeStats[compute] = { rps: Q, util: u, latency: cLat, status: statusOf(u), detail: `${fmtRps(Q)} questions / s` }
  }

  // ── identity
  const aPart = part(auth)
  let aLat = 0
  if (auth && aPart) {
    aLat = aPart.latencyMs
    const u = Q / (aPart.capacityRps ?? 1e9)
    nodeStats[auth] = { rps: Q, util: u, latency: aLat, status: statusOf(u), detail: 'who is asking, and which groups they are in' }
  }

  // ── semantic cache
  const kPart = part(cache)
  if (cache && kPart) {
    const u = Q / (kPart.capacityRps ?? 1e9)
    nodeStats[cache] = { rps: Q, util: u, latency: kPart.latencyMs, status: statusOf(u), detail: `${pct(hit, 0)} of questions answered from earlier answers${keyed ? ' (kept per permission group)' : ''}` }
  }

  // ── retrieval: embed the question, then search the vector database
  const ePart = part(embed)
  let eLat = 0
  if (embed && ePart) {
    eLat = ePart.latencyMs
    const u = Q / (ePart.capacityRps ?? 1e9)
    nodeStats[embed] = { rps: Q, util: u, latency: eLat, status: statusOf(u), detail: 'turns each question into a vector' }
  }
  const vPart = part(vector)
  let vLat = 0
  if (vector && vPart) {
    const vq = retrieval ? M : 0
    const u = vq / (vPart.capacityRps ?? 1e9)
    vLat = retrieval ? vPart.latencyMs * queueFactor(u) : 0
    nodeStats[vector] = { rps: vq, util: u, latency: vLat, status: w.ingested ? statusOf(u) : 'idle', detail: w.ingested ? `${fmtInt(r.chunks)} chunks · finds the 3 closest to each question` : 'empty: no documents loaded' }
  }

  // ── models: the large one is rate-limited, so it's the usual bottleneck
  const modelStat = (id: string | undefined, share: number) => {
    const p = part(id)
    if (!id || !p) return { lat: 0, drop: 0 }
    const rps = M * share
    const u = rps / (p.capacityRps ?? 1e9)
    const lat = p.latencyMs * queueFactor(u)
    nodeStats[id] = { rps, util: u, latency: lat, status: share ? statusOf(u) : 'idle', detail: `${fmtRps(rps)} answers / s · limit ${fmtInt(p.capacityRps ?? 0)} / s` }
    return { lat, drop: dropFrac(u) }
  }
  const L = modelStat(llm, 1 - toSmall)
  const S = modelStat(llmSmall, toSmall)
  const modelLat = (1 - toSmall) * L.lat + toSmall * S.lat
  const modelDrop = (1 - toSmall) * L.drop + toSmall * S.drop

  // ── ingestion
  const nightly = w.ingested && !queue
  const ingestPerDay = !w.ingested ? 0 : nightly ? r.chunks : r.chunks * CHANGED_PER_DAY
  const wPart = part(worker)
  if (worker && wPart) nodeStats[worker] = { rps: 0, util: w.ingested ? 0.3 : 0, latency: 0, status: w.ingested ? 'ok' : 'idle', detail: !w.ingested ? 'not connected up' : nightly ? `re-indexes all ${fmtInt(r.chunks)} chunks every night` : `re-indexes ~${fmtInt(ingestPerDay)} changed chunks a day as they change` }
  const oPart = part(objstore)
  if (objstore && oPart) nodeStats[objstore] = { rps: 0, util: 0.1, latency: 0, status: 'ok', detail: 'policies, contracts and handbooks (PDF and Word)' }
  const qPart = part(queue)
  if (queue && qPart) nodeStats[queue] = { rps: 0, util: 0.05, latency: qPart.latencyMs, status: 'ok', detail: '"document changed" events' }

  // ── other nodes
  for (const n of nodes) if (!nodeStats[n.id]) {
    nodeStats[n.id] = { rps: n.id === client ? Q : 0, util: 0, latency: 0, status: n.id === client && Q > 0 ? 'ok' : 'idle', detail: n.id === client ? `${fmtRps(Q)} questions / s` : 'not on the question path' }
  }

  // ── edges
  const setEdge = (a: string | undefined, b: string | undefined, rps: number, kind: EdgeStat['kind']) => {
    const id = edgeId(a, b)
    if (id) edgeStats[id] = { rps, kind, hot: (nodeStats[b ?? '']?.status ?? 'ok') === 'over' }
  }
  setEdge(client, lb ?? compute, Q, 'mixed')
  if (lb) setEdge(lb, compute, Q, 'mixed')
  setEdge(compute, auth, Q, 'read')
  setEdge(client, auth, Q, 'read')
  setEdge(compute, cache, Q, 'hit')
  setEdge(compute, embed, embed ? Q : 0, 'read')
  setEdge(compute, vector, retrieval ? M : 0, 'read')
  setEdge(compute, llm, M * (1 - toSmall), 'mixed')
  setEdge(compute, llmSmall, M * toSmall, 'mixed')
  for (const e of edges) if (worker && (e.source === worker || e.target === worker) && !edgeStats[e.id]) edgeStats[e.id] = { rps: w.ingested && Q ? 1 : 0, kind: 'write', hot: false }
  if (queue && objstore) setEdge(objstore, queue, Q ? 1 : 0, 'event')

  // ── outcomes
  const working = !!(client && compute && model)
  const success = working ? 1 - modelDrop * (1 - hit) : 0
  const baseLat = geo + (lb ? 2 : 0) + cLat + aLat + eLat
  const latency = working ? hit * (baseLat + (kPart?.latencyMs ?? 0) + 10) + (1 - hit) * (baseLat + vLat + modelLat) : 0
  const g = !retrieval ? GROUNDED.none : routed ? GROUNDED.routed : llmSmall ? GROUNDED.small : GROUNDED.large
  const grounded = working ? g : 0
  const aclOk = !!auth && !(cache && !keyed)
  if (r.acl && !auth) issues.push('Anyone can get answers from any document: nothing checks who is asking.')
  if (r.acl && auth && cache && !keyed) issues.push('The cache can hand one person\'s answer to someone who isn\'t allowed to see it.')
  const fresh = !w.ingested ? 0 : nightly ? NIGHTLY_S : EVENT_S

  // ── cost: models and embeddings bill per question; everything else is a monthly fee
  const costs: Record<string, number> = {}
  let cost = 0
  const share = (id: string) => {
    if (id === llm) return (1 - hit) * (1 - toSmall)
    if (id === llmSmall) return (1 - hit) * toSmall
    return 0
  }
  const PER_DOC_EMBED = 0.00002
  for (const n of nodes) {
    const p = PART_BY_ID[n.data.partId]
    if (!p) continue
    let c = p.scalable === 'instances' ? p.costPerMonth * (n.data.instances ?? 1) : p.costPerMonth
    if (p.id === 'llm' || p.id === 'llmSmall') c += r.monthly * share(n.id) * ((p.perRequestCost?.read ?? 0) / 1e6)
    if (p.id === 'embed') {
      if (n.id === embed) c += r.monthly * PER_DOC_EMBED
      if (w.ingested && edges.some((e) => e.source === worker && e.target === n.id)) c += ingestPerDay * 30 * PER_DOC_EMBED
    }
    costs[n.id] = c
    cost += c
  }

  const t = stage.targets
  const checks: Check[] = [
    { key: 'success', label: 'Questions answered', value: pct(success, success > 0.999 ? 2 : 1), target: `≥ ${pct(t.success, 1)}`, pass: success >= t.success, ratio: Math.min(1, success) },
    {
      key: 'latency', label: 'Answer time', value: latency ? (latency >= 1000 ? `${(latency / 1000).toFixed(1)} s` : `${Math.round(latency)} ms`) : '—',
      target: `≤ ${(t.latency / 1000).toFixed(t.latency % 1000 ? 1 : 0)} s`, pass: working && latency <= t.latency, ratio: latency ? Math.min(1, t.latency / latency) : 0,
    },
  ]
  if (t.grounded) checks.push({ key: 'grounded', label: 'Grounded answers', value: working ? pct(grounded, 0) : '—', target: `≥ ${pct(t.grounded, 0)}`, pass: working && grounded >= t.grounded, ratio: Math.min(1, grounded / t.grounded) })
  if (t.correctness) checks.push({ key: 'correctness', label: 'Access respected', value: !working ? '—' : aclOk ? 'yes' : 'no', target: 'yes', pass: working && aclOk, ratio: aclOk ? 1 : 0 })
  if (t.freshness) {
    const v = !working || !w.ingested ? '—' : fresh >= 3600 ? `${Math.round(fresh / 3600)} h` : fresh >= 60 ? `${Math.round(fresh / 60)} min` : `${fresh} s`
    checks.push({ key: 'freshness', label: 'Index freshness', value: v, target: `≤ ${Math.round(t.freshness / 60)} min`, pass: working && w.ingested && fresh <= t.freshness, ratio: fresh ? Math.min(1, t.freshness / fresh) : 0 })
  }
  checks.push({ key: 'cost', label: 'Monthly cost', value: `$${fmtInt(cost)}`, target: `≤ $${fmtInt(t.cost)}`, pass: cost <= t.cost, ratio: cost ? Math.min(1, t.cost / cost) : 1 })

  let bottleneck: string | undefined
  let worst = 1
  for (const [id, s] of Object.entries(nodeStats)) if (s.util > worst) { worst = s.util; bottleneck = id }

  return {
    nodes: nodeStats, edges: edgeStats, checks, issues,
    passed: working && checks.every((c) => c.pass),
    metrics: { success, latency, cost, availability: 1, collisions: false },
    costs, bottleneck,
    chain: { client, lb, compute, cache, llm, llmSmall, embed, vector, auth, worker, objstore, queue },
  }
}
