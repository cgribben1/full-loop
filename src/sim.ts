import type { Edge, Node } from '@xyflow/react'
import { PART_BY_ID, type Category, type PartDef } from './data/components'

export type PartNodeData = { partId: string; instances: number; replicas: number; auto?: boolean }
export type PartNode = Node<PartNodeData, 'part'>

export type Stage = {
  load: number // peak requests / s
  writeFrac: number // share of requests that create links
  region: 'single' | 'global'
  feed?: FeedParams // news feed level only
  rag?: RagParams // knowledge assistant level only
  inv?: InvParams // invoice automation level only
  targets: {
    success: number // e.g. 0.999
    latency: number // avg ms
    cost: number // $/month
    availability?: number // e.g. 0.9985
    correctness?: boolean
    postLatency?: number // ms to publish a post
    freshness?: number // seconds until followers see a post (or a document change reaches answers)
    grounded?: number // share of answers backed by company documents
    accuracy?: number // invoices: share of extractions that are right
    wrong?: number // invoices: max share of postings to the ERP with wrong data
    noDuplicates?: boolean // invoices: no invoice posted twice
    audit?: boolean // invoices: every posting is logged
  }
}

export type FeedParams = {
  reads: number // timeline loads / s
  posts: number // new posts / s
  followers: number // average followers per poster
  celebrity?: boolean // one account with 30M followers is posting
  media?: boolean // posts carry photos
}

export type RagParams = {
  qps: number // questions / s at peak
  monthly: number // questions / month (what the bill is based on)
  chunks: number // document chunks in the index
  acl?: boolean // permissions matter this stage
}

export type InvParams = {
  perMin: number // invoices arriving per minute at peak (month-end)
  monthly: number // invoices per month (what the bill is based on)
}

export type NodeStatus = 'idle' | 'ok' | 'hot' | 'over'
export type NodeStat = { rps: number; util: number; latency: number; status: NodeStatus; detail: string }
export type EdgeStat = { rps: number; hot: boolean; kind: 'read' | 'write' | 'mixed' | 'hit' | 'event' }

export type Check = {
  key: 'success' | 'latency' | 'cost' | 'availability' | 'correctness' | 'postLatency' | 'freshness' | 'grounded' | 'accuracy' | 'wrong' | 'duplicates' | 'audit'
  label: string
  value: string
  target: string
  pass: boolean
  ratio: number // 0..1 for the bar
}

export type SimResult = {
  nodes: Record<string, NodeStat>
  edges: Record<string, EdgeStat>
  checks: Check[]
  issues: string[]
  passed: boolean
  metrics: { success: number; latency: number; cost: number; availability: number; collisions: boolean }
  costs: Record<string, number> // $/month per node
  bottleneck?: string
  chain: { client?: string; cdn?: string; lb?: string; compute?: string; cache?: string; db?: string; idgen?: string; queue?: string; worker?: string; objstore?: string; llm?: string; llmSmall?: string; embed?: string; vector?: string; auth?: string; ocr?: string; review?: string; erp?: string; audit?: string }
}

export const GEO_RTT = { single: 25, global: 160 }

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-GB')
export const fmtRps = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : fmtInt(n))
export const pct = (n: number, dp = 2) => `${(n * 100).toFixed(dp)}%`

export function queueFactor(u: number) {
  if (u <= 0) return 1
  if (u < 0.95) return 1 / (1 - u)
  return 20 + Math.max(0, u - 1) * 20
}
export const dropFrac = (u: number) => (u > 1 ? 1 - 1 / u : 0)
export const statusOf = (u: number): NodeStatus => (u <= 0 ? 'idle' : u > 1 ? 'over' : u > 0.8 ? 'hot' : 'ok')

export function simulate(nodes: PartNode[], edges: Edge[], stage: Stage, loadFactor: number, flags: Record<string, boolean>): SimResult {
  const part = (id?: string): PartDef | undefined => (id ? PART_BY_ID[nodes.find((n) => n.id === id)?.data.partId ?? ''] : undefined)
  const data = (id?: string) => nodes.find((n) => n.id === id)?.data
  const cat = (id: string): Category | undefined => part(id)?.category
  const out = (id: string) => edges.filter((e) => e.source === id).map((e) => e.target)
  const childOf = (ids: (string | undefined)[], c: Category) => {
    for (const id of ids) if (id) for (const t of out(id)) if (cat(t) === c) return t
    return undefined
  }
  const edgeId = (a?: string, b?: string) => (a && b ? edges.find((e) => e.source === a && e.target === b)?.id : undefined)

  const issues: string[] = []
  const nodeStats: Record<string, NodeStat> = {}
  const edgeStats: Record<string, EdgeStat> = {}

  // ── resolve the request path
  const client = nodes.find((n) => part(n.id)?.category === 'client')?.id
  const cdn = childOf([client], 'cdn')
  const lb = childOf([client, cdn], 'lb')
  const compute = childOf([client, cdn, lb], 'compute')
  const cache = childOf([compute], 'cache')
  const db = childOf([compute], 'database') ?? childOf([cache], 'database')
  const idgen = childOf([compute], 'idgen')
  const chain = { client, cdn, lb, compute, cache, db, idgen }

  if (client && childOf([client], 'database')) issues.push('The browser is wired straight to the database — that exposes your data to the internet.')
  if (!client) issues.push('No client yet: nothing is sending requests.')
  else if (!compute) issues.push('Requests have nowhere to go: connect the client to an API server.')
  else if (!db) issues.push('Your API server has nowhere to store or look up links: connect it to a database.')
  if (cache && !db) issues.push('Cache misses have nowhere to go.')
  if ((lb || cdn) && client && out(client).some((t) => cat(t) === 'compute'))
    issues.push('The browser still connects straight to the API server, skipping the layer in front — delete that connection.')
  if (cdn && lb && client && out(client).includes(lb)) issues.push('The browser still connects straight to the load balancer, skipping the CDN — delete that connection.')

  const L = stage.load * loadFactor
  const R = L * (1 - stage.writeFrac)
  const W = L * stage.writeFrac

  // ── CDN
  const cdnPart = part(cdn)
  const hc = cdnPart?.hitRate ?? 0
  const originReads = R * (1 - hc)
  const originL = originReads + W
  if (cdn && cdnPart) {
    const u = L / (cdnPart.capacityRps ?? 1e9)
    nodeStats[cdn] = { rps: L, util: u, latency: cdnPart.latencyMs, status: statusOf(u), detail: `${pct(hc, 0)} served at the edge` }
  }

  // ── LB
  const lbPart = part(lb)
  let fLb = 0
  let lbLat = 0
  if (lb && lbPart) {
    const u = originL / (lbPart.capacityRps ?? 1e9)
    fLb = dropFrac(u)
    lbLat = lbPart.latencyMs * queueFactor(u)
    nodeStats[lb] = { rps: originL, util: u, latency: lbLat, status: statusOf(u), detail: `spreading across ${data(compute)?.instances ?? 0} servers` }
  }

  // ── compute
  const cPart = part(compute)
  let fC = 1
  let cLat = 0
  let effInstances = 0
  if (compute && cPart) {
    const inst = data(compute)?.instances ?? 1
    effInstances = lb ? inst : 1
    if (!lb && inst > 1) issues.push(`You have ${inst} API servers but nothing spreading traffic across them — only one receives requests.`)
    const inC = originL * (1 - fLb)
    const u = inC / ((cPart.capacityRps ?? 1) * effInstances)
    fC = dropFrac(u)
    cLat = cPart.latencyMs * queueFactor(u)
    nodeStats[compute] = {
      rps: inC, util: u, latency: cLat, status: statusOf(u),
      detail: `${effInstances} × ${fmtInt(cPart.capacityRps ?? 0)} rps capacity`,
    }
  }
  const pass1 = (1 - fLb) * (1 - fC)
  const readsAtC = compute ? originReads * pass1 : 0
  const writesAtC = compute ? W * pass1 : 0

  // ── cache
  const kPart = part(cache)
  const h = kPart?.hitRate ?? 0
  let fK = 0
  let kLat = 0
  if (cache && kPart) {
    const u = readsAtC / (kPart.capacityRps ?? 1e9)
    fK = dropFrac(u)
    kLat = kPart.latencyMs * queueFactor(u)
    nodeStats[cache] = { rps: readsAtC, util: u, latency: kLat, status: statusOf(u), detail: `${pct(h, 0)} hit rate` }
  }
  const effHit = cache ? h * (1 - fK) : 0
  const dbReads = readsAtC * (1 - effHit)

  // ── database
  const dPart = part(db)
  let fD = 1
  let dLat = 0
  let dbCost = 0
  if (db && dPart) {
    const reps = dPart.scalable === 'replicas' ? (data(db)?.replicas ?? 0) : 0
    const rCap = (dPart.readCap ?? 1) * (1 + reps)
    const uR = dbReads / rCap
    const uW = writesAtC / (dPart.writeCap ?? 1)
    const u = Math.max(uR, uW)
    fD = dropFrac(u)
    dLat = dPart.latencyMs * queueFactor(u)
    dbCost = dPart.costPerMonth + reps * (dPart.replicaCost ?? 0)
    if (dPart.perRequestCost) {
      const secs = 2.6e6 // seconds per month
      dbCost += (dbReads * secs * dPart.perRequestCost.read + writesAtC * secs * dPart.perRequestCost.write) / 1e6
    }
    nodeStats[db] = {
      rps: dbReads + writesAtC, util: u, latency: dLat, status: statusOf(u),
      detail: `${fmtRps(dbReads)} reads / ${fmtRps(rCap)} · ${fmtRps(writesAtC)} writes / ${fmtRps(dPart.writeCap ?? 0)}`,
    }
  }

  // ── id generator
  const iPart = part(idgen)
  let fI = 0
  if (idgen && iPart) {
    const u = writesAtC / (iPart.capacityRps ?? 1e9)
    fI = dropFrac(u)
    nodeStats[idgen] = { rps: writesAtC, util: u, latency: iPart.latencyMs, status: statusOf(u), detail: 'unique codes, no collisions' }
  }
  const collisions = !!compute && effInstances > 1 && W > 300 && !idgen && !flags.dbSequence

  // ── nodes not on the path
  for (const n of nodes) if (!nodeStats[n.id]) {
    const p = part(n.id)
    const onPath = Object.values(chain).includes(n.id)
    nodeStats[n.id] = {
      rps: n.id === client ? L : 0, util: 0, latency: 0, status: n.id === client && L > 0 ? 'ok' : 'idle',
      detail: n.id === client ? `${fmtRps(L)} requests / s` : onPath ? '' : p?.category === 'client' ? 'extra client' : 'not on the request path',
    }
  }

  // ── edges
  const setEdge = (a: string | undefined, b: string | undefined, rps: number, kind: EdgeStat['kind']) => {
    const id = edgeId(a, b)
    if (id) edgeStats[id] = { rps, kind, hot: (nodeStats[b ?? '']?.status ?? 'ok') === 'over' }
  }
  const firstHop = cdn ?? lb ?? compute
  setEdge(client, firstHop, L, 'mixed')
  if (cdn) setEdge(cdn, lb ?? compute, originL, 'mixed')
  if (lb) setEdge(lb, compute, originL * (1 - fLb), 'mixed')
  if (cache) setEdge(compute, cache, readsAtC, 'hit')
  if (db) {
    if (edgeId(compute, db)) setEdge(compute, db, dbReads + writesAtC, cache ? 'write' : 'mixed')
    else setEdge(cache, db, dbReads, 'read')
    if (cache && edgeId(cache, db) && edgeId(compute, db)) setEdge(cache, db, 0, 'read')
  }
  if (idgen) setEdge(compute, idgen, writesAtC, 'write')

  // ── success
  const working = !!(client && compute && db)
  const sRead = working ? pass1 * (effHit + (1 - effHit) * (1 - fD)) : 0
  const sWrite = working ? pass1 * (1 - fD) * (1 - fI) * (collisions ? 0.995 : 1) : 0
  const cdnServes = cdn && client ? R * hc : 0
  const success = L > 0 ? (cdnServes + (working ? originReads : 0) * sRead + W * sWrite) / L : 0

  // ── latency (mean)
  const geo = GEO_RTT[stage.region]
  const cdnHitLat = 10 + (cdnPart?.latencyMs ?? 0)
  const readOrigin = geo + (cdnPart?.latencyMs ?? 0) + lbLat + cLat + (cache ? kLat + (1 - effHit) * dLat : dLat)
  const writeLat = geo + lbLat + cLat + dLat + (iPart?.latencyMs ?? 0)
  const latency = working && L > 0 ? (cdnServes * cdnHitLat + originReads * readOrigin + W * writeLat) / L : 0

  // ── cost
  let cost = 0
  const costs: Record<string, number> = {}
  for (const n of nodes) {
    const p = PART_BY_ID[n.data.partId]
    if (!p) continue
    const c =
      n.id === db
        ? dbCost
        : p.scalable === 'instances'
          ? p.costPerMonth * (n.data.instances ?? 1)
          : p.category === 'database'
            ? p.costPerMonth + (n.data.replicas ?? 0) * (p.replicaCost ?? 0)
            : p.costPerMonth
    costs[n.id] = c
    cost += c
  }

  // ── availability
  const aLb = lb ? 0.9999 : 1
  const aC = compute ? (effInstances >= 2 ? 0.9995 : 0.995) : 0
  const reps = db ? (data(db)?.replicas ?? 0) : 0
  const aD = db ? (dPart?.id === 'kv' ? 0.9999 : reps > 0 ? 0.9999 : 0.9995) : 0
  const aOrigin = aLb * aC * aD
  const availability = cdn ? hc * 0.9999 + (1 - hc) * 0.9999 * aOrigin : aOrigin

  // ── checks
  const t = stage.targets
  const checks: Check[] = [
    {
      key: 'success', label: 'Requests served', value: pct(success, success > 0.999 ? 2 : 1), target: `≥ ${pct(t.success, 1)}`,
      pass: success >= t.success, ratio: Math.min(1, success),
    },
    {
      key: 'latency', label: 'Avg latency', value: latency ? `${Math.round(latency)} ms` : '—', target: `≤ ${t.latency} ms`,
      pass: working && latency <= t.latency, ratio: latency ? Math.min(1, t.latency / latency) : 0,
    },
    {
      key: 'cost', label: 'Monthly cost', value: `$${fmtInt(cost)}`, target: `≤ $${fmtInt(t.cost)}`,
      pass: cost <= t.cost, ratio: cost ? Math.min(1, t.cost / cost) : 1,
    },
  ]
  if (t.availability)
    checks.push({
      key: 'availability', label: 'Availability', value: pct(availability, 2), target: `≥ ${pct(t.availability, 2)}`,
      pass: availability >= t.availability, ratio: Math.max(0, 1 - (t.availability - availability) * 100),
    })
  if (t.correctness)
    checks.push({
      key: 'correctness', label: 'Unique codes', value: collisions ? 'collisions!' : 'no collisions', target: 'no collisions',
      pass: working && !collisions, ratio: collisions ? 0.2 : 1,
    })

  let bottleneck: string | undefined
  let worst = 1
  for (const [id, s] of Object.entries(nodeStats)) if (s.util > worst) { worst = s.util; bottleneck = id }

  return {
    nodes: nodeStats, edges: edgeStats, checks, issues,
    passed: working && checks.every((c) => c.pass),
    metrics: { success, latency, cost, availability, collisions },
    costs,
    bottleneck, chain,
  }
}
