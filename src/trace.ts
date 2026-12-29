import type { Edge } from '@xyflow/react'
import { PART_BY_ID } from './data/components'
import type { PartNode, SimResult } from './sim'

// One request, told hop by hop, built from whatever the player actually wired up.

export type Scenario = 'cold' | 'warm' | 'create'

export type Stop = {
  node: string
  title: string
  body: string
  say?: string // one short sentence for the step-through card (else the first sentence of body)
  packet: string // what travels INTO this stop (shown on the moving token)
  out?: string // what this stop produces
  ms: number // time spent getting here + working here
  net?: number // the part of ms that was travel over the network
  back?: boolean // response leg
  tone?: 'hit' | 'miss' | 'write' | 'done'
  verb?: string // the one-line step shown in the part's animation, when it isn't obvious from its type
  code?: string[] // API server: the handler's lines, shown as a little editor (generated from verb when absent)
  stream?: [string, string, string][] // LLM: each output word with two runner-up candidates
  scene?: 'compose' | 'open' | 'feed' | 'ask' | 'answer' | 'guess' // which browser animation to play (feed and assistant levels)
  keys?: KeyView // a key/value lookup or write to animate (caches and key-value stores)
}

export type KeyView = { mode: 'hit' | 'miss' | 'store' | 'push'; rows: [string, string][]; target: string; value: string; more?: string; cols?: [string, string] }

export type Trace = { scenario: Scenario; stops: Stop[]; total: number; servers: number; finale: { url: string; label: string } }

const SHORT_DOMAIN = 'example-shop.com/products/shoes/running/mens'

export function scenarios(sim: SimResult): { id: Scenario; label: string }[] {
  const { cdn, cache, idgen } = sim.chain
  const list: { id: Scenario; label: string }[] = [{ id: 'cold', label: cdn || cache ? 'First click (cold)' : 'Click a link' }]
  if (cdn || cache) list.push({ id: 'warm', label: cdn ? 'Popular link (edge hit)' : 'Popular link (cache hit)' })
  list.push({ id: 'create', label: idgen ? 'Create a link' : 'Create a link' })
  return list
}

export function canTrace(sim: SimResult) {
  return !!(sim.chain.client && sim.chain.compute && sim.chain.db)
}

export function buildTrace(nodes: PartNode[], edges: Edge[], sim: SimResult, scenario: Scenario, global: boolean): Trace {
  const { client, cdn, lb, compute, cache, db, idgen } = sim.chain
  const part = (id?: string) => PART_BY_ID[nodes.find((n) => n.id === id)?.data.partId ?? '']
  const data = (id?: string) => nodes.find((n) => n.id === id)?.data
  const has = (a?: string, b?: string) => !!a && !!b && edges.some((e) => e.source === a && e.target === b)
  const P = { cdn: part(cdn), lb: part(lb), c: part(compute), k: part(cache), d: part(db), i: part(idgen) }
  const inst = data(compute)?.instances ?? 1
  const server = lb && inst > 1 ? `api-${Math.min(inst, 3)}` : 'the server'
  const readThrough = has(cache, db) && !has(compute, db)
  const firstHopMs = cdn ? 6 : global ? 80 : 14
  const originMs = global ? 75 : 1
  const stops: Stop[] = []

  const dbRead = () => {
    switch (P.d?.id) {
      case 'kv': return { q: 'key lookup', how: 'Finds the item by its key in a few milliseconds, however big the table gets.' }
      case 'docdb': return { q: 'document lookup', how: 'Finds the document by its ID, which is always indexed.' }
      default: return { q: 'SQL query', how: 'Uses its index to jump straight to the row for this code.' }
    }
  }

  // ── outbound
  if (scenario === 'create') {
    stops.push({
      node: client!, title: 'You hit "Shorten"', packet: '', out: 'long URL to shorten',
      body: 'You paste a long URL and hit Shorten, so the browser sends it to your API.', ms: 0,
    })
  } else {
    stops.push({
      node: client!, title: 'You click sho.rt/3xK9pQ', packet: '', out: 'short link request',
      body: 'You click the short link, so the browser asks your service for /3xK9pQ.', ms: 0,
    })
  }
  const req = scenario === 'create' ? 'long URL to shorten' : 'short link request'

  if (cdn) {
    if (scenario === 'warm') {
      stops.push({
        node: cdn, title: `${P.cdn.name} · nearest edge`, packet: req, out: 'cached redirect', tone: 'hit', ms: firstHopMs + P.cdn.latencyMs, net: firstHopMs,
        body: 'This link is popular, so the nearby edge already has the answer and replies straight away.',
      })
    } else {
      stops.push({
        node: cdn, title: `${P.cdn.name} · nearest edge`, packet: req, out: req, tone: scenario === 'create' ? 'write' : 'miss', ms: firstHopMs + P.cdn.latencyMs, net: firstHopMs,
        body: scenario === 'create'
          ? 'New links can\'t be cached, so the edge passes the request straight on.'
          : 'The nearby edge doesn\'t have this link yet, so it forwards the request to your servers.',
      })
    }
  }

  if (!(cdn && scenario === 'warm')) {
    if (lb) {
      stops.push({
        node: lb, title: P.lb.name, packet: req, out: 'to a server', ms: (cdn ? originMs : firstHopMs) + P.lb.latencyMs, net: cdn ? originMs : firstHopMs,
        body: inst > 1
          ? `Sends the request to the least busy of your ${inst} servers.`
          : 'Passes the request to your only server.',
      })
    }
    stops.push({
      node: compute!, title: `${P.c.name} · ${server}`, packet: req, ms: (lb ? 0.3 : cdn ? originMs : firstHopMs) + P.c.latencyMs, net: lb ? 0.3 : cdn ? originMs : firstHopMs,
      out: scenario === 'create' ? (idgen ? 'code request' : 'save request') : cache ? 'cache lookup' : dbRead().q,
      body: scenario === 'create'
        ? idgen
          ? 'Checks the URL, then asks the ID generator for a fresh code.'
          : `Checks the URL and makes up a random code.${inst > 1 ? ' Another server could pick the same one.' : ''}`
        : cache
          ? 'Reads the code from the link and checks the cache first.'
          : `Reads the code from the link and asks the ${/^[A-Z][a-z]/.test(P.d.name) ? P.d.name[0].toLowerCase() + P.d.name.slice(1) : P.d.name} where it points.`,
    })

    if (scenario === 'create') {
      if (idgen) {
        stops.push({
          node: idgen, title: P.i.name, packet: 'code request', out: 'new code', back: false, tone: 'write', ms: 0.3 + P.i.latencyMs,
          body: 'Hands out the next unused code, q7Rt2B.',
        })
        stops.push({ node: compute!, title: `${P.c.name} · ${server}`, packet: 'new code', out: 'save request', back: true, ms: 0.3, body: 'Pairs the new code with the long URL and saves it.' })
      }
      stops.push({
        node: db!, title: P.d.name, packet: 'save request', out: 'saved', tone: 'write', ms: 0.5 + P.d.latencyMs + 2,
        body: P.d.id === 'kv'
          ? 'Saves the new link, with copies in three places.'
          : 'Saves the new link safely to disk.',
      })
      stops.push({ node: compute!, title: `${P.c.name} · ${server}`, packet: 'saved', out: 'new short link', back: true, ms: 0.5, body: 'Replies with your new short link.' })
    } else if (cache && scenario === 'warm') {
      stops.push({
        node: cache, title: P.k.name, packet: 'cache lookup', out: 'long URL', tone: 'hit', ms: 0.3 + P.k.latencyMs,
        body: 'Found in memory, so the database isn\'t needed.',
      })
      stops.push({ node: compute!, title: `${P.c.name} · ${server}`, packet: 'long URL', out: 'redirect', back: true, ms: 0.3, body: 'Sends the long URL back as a redirect.' })
    } else {
      if (cache) {
        stops.push({
          node: cache, title: P.k.name, packet: 'cache lookup', out: readThrough ? 'miss' : 'not found', tone: 'miss', ms: 0.3 + P.k.latencyMs,
          body: readThrough
            ? 'Not in memory, so the cache fetches it from the database itself.'
            : 'Not in memory, as nobody has clicked this link recently.',
        })
        if (!readThrough) stops.push({ node: compute!, title: `${P.c.name} · ${server}`, packet: 'not found', out: dbRead().q, back: true, ms: 0.3, body: 'The cache was empty, so it asks the database.' })
      }
      const r = dbRead()
      stops.push({ node: db!, title: P.d.name, packet: r.q, out: 'long URL', ms: 0.5 + P.d.latencyMs, body: r.how })
      if (cache && readThrough) stops.push({ node: cache, title: P.k.name, packet: 'long URL', out: 'long URL', back: true, ms: 0.3, body: 'Keeps a copy for next time and passes the answer back.' })
      stops.push({
        node: compute!, title: `${P.c.name} · ${server}`, packet: 'long URL', out: 'redirect', back: true, ms: 0.5,
        body: cache && !readThrough ? 'Saves the answer in the cache, then sends it back as a redirect.' : 'Sends the long URL back as a redirect.',
      })
    }

    if (lb) stops.push({ node: lb, title: P.lb.name, packet: scenario === 'create' ? 'new short link' : 'redirect', back: true, ms: P.lb.latencyMs, body: 'Passes the reply back out.' })
    if (cdn) stops.push({
      node: cdn, title: `${P.cdn.name} · nearest edge`, packet: scenario === 'create' ? 'new short link' : 'redirect', back: true, ms: originMs, net: originMs,
      body: scenario === 'create' ? 'Passes the reply back.' : 'Keeps a copy here, so the next person nearby gets it instantly.',
    })
  }

  stops.push({
    node: client!, title: scenario === 'create' ? 'Your short link is ready' : 'Redirected', back: true, tone: 'done',
    packet: scenario === 'create' ? 'short link' : 'redirect', ms: cdn ? firstHopMs : global ? 80 : 14, net: cdn ? firstHopMs : global ? 80 : 14,
    body: scenario === 'create'
      ? 'Your short link appears, ready to share.'
      : 'The browser follows the redirect and opens the real page.',
  })

  const total = stops.reduce((a, s) => a + s.ms, 0)

  return {
    scenario, stops, total, servers: inst,
    finale: scenario === 'create' ? { url: 'sho.rt/q7Rt2B', label: 'Link created' } : { url: SHORT_DOMAIN, label: 'Redirected' },
  }
}

// The last card of a trace: does this design pass the stage, and if not, why (computed at full load).
export type Verdict = {
  pass: boolean
  stage: string
  fails: { label: string; value: string; target: string; why: string }[]
  unused: { name: string; why: string }[]
  hot: Record<string, number> // node id → share of capacity, for parts over 100% at full load
}
