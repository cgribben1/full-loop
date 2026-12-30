import type { Edge } from '@xyflow/react'
import { PART_BY_ID, type Category } from '../data/components'
import { SHAPE } from '../ui/shapes'
import type { PartNode } from '../sim'

// ── Auto-wiring: where a newly added part plugs in.
// A role is a category ('compute') or a specific part ('p:embed'); 'self' is the new part.
// A list of roles means "the first of these that's on the canvas".
type Role = string
type End = Role | Role[]
type Rule = { cut?: [End, End][]; link: [End, End][] }
type Rules = Record<string, Rule> // keyed by part id first, then category

const BASE: Rules = {
  client: { link: [['self', ['cdn', 'lb', 'compute']]] },
  cdn: { cut: [['client', 'lb'], ['client', 'compute']], link: [['client', 'self'], ['self', ['lb', 'compute']]] },
  lb: { cut: [['client', 'compute'], ['cdn', 'compute']], link: [[['cdn', 'client'], 'self'], ['self', 'compute']] },
  compute: { link: [[['lb', 'cdn', 'client'], 'self'], ['self', 'database'], ['self', 'cache'], ['self', 'idgen']] },
  cache: { link: [['compute', 'self']] },
  database: { link: [['compute', 'self']] },
  idgen: { link: [['compute', 'self']] },
  stream: { link: [['compute', 'self']] },
  worker: { link: [['stream', 'self']] },
  storage: { link: [['compute', 'self']] },
  llm: { link: [['compute', 'self']] },
  vector: { link: [['compute', 'self']] },
  auth: { link: [['compute', 'self']] },
}

const LEVEL_RULES: Record<string, Rules> = {
  rag: {
    client: { link: [['self', ['lb', 'compute']]] },
    lb: { cut: [['client', 'compute']], link: [['client', 'self'], ['self', 'compute']] },
    compute: {
      link: [[['lb', 'client'], 'self'], ['self', 'p:llm'], ['self', 'p:llmSmall'], ['self', 'p:embed'], ['self', 'vector'], ['self', 'cache'], ['self', 'auth']],
    },
    embed: { link: [['compute', 'self'], ['worker', 'self']] },
    vector: { link: [['compute', 'self'], ['worker', 'self']] },
    worker: { link: [[['stream', 'storage'], 'self'], ['self', 'p:embed'], ['self', 'vector']] },
    storage: { link: [['self', ['stream', 'worker']]] },
    stream: { cut: [['storage', 'worker']], link: [['storage', 'self'], ['self', 'worker']] },
    cdn: { link: [['client', 'self']] }, // nothing to cache here; it just sits off to the side
  },
}

const catOf = (partId?: string) => PART_BY_ID[partId ?? '']?.category

/** Requests flow one way, but a connection can be drawn either way: true when from → to runs against the flow and should be flipped. */
export function runsBackwards(levelId: string, fromPart: string, toPart: string): boolean {
  const is = (role: Role, key: string, pid: string) => {
    const r = role === 'self' ? key : role
    return r === pid || r === `p:${pid}` || r === catOf(pid)
  }
  const any = (end: End, key: string, pid: string) => (Array.isArray(end) ? end : [end]).some((r) => is(r, key, pid))
  const rules = [...Object.entries(LEVEL_RULES[levelId] ?? {}), ...Object.entries(BASE)]
  const has = (s: string, t: string) => rules.some(([key, rule]) => rule.link.some(([a, b]) => any(a, key, s) && any(b, key, t)))
  if (has(fromPart, toPart)) return false
  if (has(toPart, fromPart)) return true
  return catOf(toPart) === 'client' // users only ever send
}

/** The edges to add and remove when `node` joins the canvas. */
export function autoWire(levelId: string, node: PartNode, nodes: PartNode[], edges: Edge[]): Edge[] {
  const pid = node.data.partId
  const lv = LEVEL_RULES[levelId] ?? {}
  const cat = catOf(pid) ?? ''
  const rule = lv[pid] ?? lv[cat] ?? BASE[cat]
  if (!rule) return edges
  const others = nodes.filter((n) => n.id !== node.id)
  const find = (r: Role) => {
    if (r === 'self') return node.id
    if (r.startsWith('p:')) return others.find((n) => n.data.partId === r.slice(2))?.id
    return others.find((n) => catOf(n.data.partId) === r)?.id
  }
  const pick = (end: End) => (Array.isArray(end) ? end.map(find).find(Boolean) : find(end))
  let es = edges
  for (const [a, b] of rule.cut ?? []) {
    const s = pick(a)
    const t = pick(b)
    if (s && t) es = es.filter((e) => !(e.source === s && e.target === t))
  }
  for (const [a, b] of rule.link) {
    const s = pick(a)
    const t = pick(b)
    if (!s || !t || s === t) continue
    if (es.some((e) => (e.source === s && e.target === t) || (e.source === t && e.target === s))) continue
    es = [...es, { id: `e-${s}-${t}`, source: s, target: t, type: 'flow' }]
  }
  return es
}

// ── Tidy layout: parts sit in columns by type, left to right in the order a request travels.
export const COLUMN: Record<Category, number> = { client: 0, cdn: 1, lb: 2, compute: 3, auth: 4, cache: 4, database: 4, idgen: 4, vector: 4, stream: 5, storage: 5, llm: 5, worker: 6, human: 7, erp: 8 }
const COL_W = 300
const ROW_H = 220
const colOf = (partId: string) => COLUMN[catOf(partId) ?? 'stream']

const homeY = (partId: string) => {
  const c = catOf(partId)
  return c === 'cache' ? -ROW_H : c === 'idgen' || c === 'auth' ? ROW_H : 0
}

// ── Layered layout (the AI level): one column per layer, from the client's systems of source on the left
// to the application on the right, with security as a lane along the top, like an enterprise architecture diagram.
// "at" gives each part [layer, slot]: layer 0 is the application (rightmost), slot is its place down the column.
export type LayerRow = { id: string; label: string; sub: string }
type Layers = { rows: LayerRow[]; at: Record<string, [layer: number, slot: number]>; lane?: { label: string; sub: string } }
export const LAYERS: Record<string, Layers> = {
  rag: {
    rows: [
      { id: 'app', label: 'Application layer', sub: 'what users see and touch' },
      { id: 'logic', label: 'Business logic', sub: 'APIs and rules in the middle' },
      { id: 'intel', label: 'Intelligence layer', sub: 'models that turn data into answers' },
      { id: 'data', label: 'Data layer', sub: 'pipelines and storage, ready for use' },
      { id: 'source', label: 'Systems of source', sub: "the client's own documents" },
    ],
    // placed so links run along clear rows: the vector database talks to the API server through the empty
    // middle row, and the ingestion line (document store, worker, embedding model) runs along the row below
    at: {
      browser: [0, 1], lb: [0, 2], cdn: [0, 3],
      auth: [1, -1], api: [1, 1], cache: [1, 2], idgen: [1, 3],
      llm: [2, 0], embed: [2, 2], llmSmall: [2, 3],
      sql: [3, 0], vector: [3, 1], worker: [3, 2], queue: [3, 3], kv: [3, 4], docdb: [3, 5],
      objstore: [4, 2],
    },
    lane: { label: 'Security + identity', sub: 'applies to every layer' },
  },
  shortener: {
    rows: [
      { id: 'users', label: 'Users', sub: 'people clicking links, and the CDN near them' },
      { id: 'door', label: 'Front door', sub: 'spreads requests across servers' },
      { id: 'servers', label: 'Application', sub: 'your code, on servers you can scale' },
      { id: 'data', label: 'Data', sub: 'where links are stored and cached' },
    ],
    // the main path runs straight along row 1; the cache sits above the database, the ID generator below the server
    at: {
      cdn: [0, 0], browser: [0, 1],
      lb: [1, 1],
      api: [2, 1], idgen: [2, 2], queue: [2, 3],
      cache: [3, 0], sql: [3, 1], kv: [3, 2], docdb: [3, 3], objstore: [3, 4],
    },
  },
}
export const L_COL = 260 // one layer's column width
export const L_ROW = 210 // one slot down a column
const L_HEAD = 64 // room at the top of each column for its label
const WIDTH = { square: 96, circle: 84, rect: 112 }
const widthOf = (pid: string) => WIDTH[SHAPE[catOf(pid) ?? 'stream']]
const colX = (L: Layers, layer: number) => (L.rows.length - 1 - layer) * L_COL

function layeredLayout(L: Layers, nodes: PartNode[], slotParts: { id: string; partId: string }[]) {
  const taken = new Set<string>()
  for (const n of nodes) if (!n.data.auto) taken.add(`${L.rows.length - 1 - Math.round((n.position.x + widthOf(n.data.partId) / 2) / L_COL)}:${Math.round(n.position.y / L_ROW)}`)
  const cell = (pid: string) => {
    const [r, c0] = L.at[pid] ?? [3, 6]
    let c = c0
    while (taken.has(`${r}:${c}`)) c++
    taken.add(`${r}:${c}`)
    return { x: colX(L, r) - widthOf(pid) / 2, y: c < 0 ? -L_HEAD - 194 : c * L_ROW } // the lane sits clear above the columns' labels
  }
  const placed = nodes.map((n) => (n.data.auto ? { ...n, position: cell(n.data.partId) } : n))
  const slots = slotParts.map((sp) => ({ id: sp.id, position: cell(sp.partId) }))
  return { nodes: placed, slots, spot: cell }
}

/** The layer columns drawn behind the parts (display only). */
export function layerBands(levelId: string, ys: number[] = []) {
  const L = LAYERS[levelId]
  if (!L) return []
  // the columns grow to fit the parts on the canvas, at least three slots deep
  const deepest = Math.max(2, ...ys.map((y) => Math.round(y / L_ROW)))
  const y0 = -L_HEAD
  const y1 = (deepest + 1) * L_ROW - 20
  const bands = L.rows.map((r, i) => ({ id: `__layer-${r.id}`, row: r, i, x: colX(L, i) - L_COL / 2 + 10, y: y0, w: L_COL - 20, h: y1 - y0 }))
  if (!L.lane) return bands
  const x0 = colX(L, L.rows.length - 1) - L_COL / 2 + 10
  const x1 = colX(L, 0) + L_COL / 2 - 10
  const lane = { id: '__layer-lane', x: x0, y: y0 - 202, w: x1 - x0, h: 190 }
  return [...bands, { ...lane, row: { id: 'lane', label: L.lane.label, sub: L.lane.sub }, i: -1 }]
}

/** Lays out the auto-placed parts, plus spots for any open slots. Parts the player dragged stay put. */
export function layout(nodes: PartNode[], slotParts: { id: string; partId: string }[], adding: string[] = [], levelId = '') {
  if (LAYERS[levelId]) return layeredLayout(LAYERS[levelId], nodes, slotParts)
  const used = [...new Set([...nodes.map((n) => colOf(n.data.partId)), ...slotParts.map((s) => colOf(s.partId)), ...adding.map(colOf)])].sort((a, b) => a - b)
  const xOf = (pid: string) => used.indexOf(colOf(pid)) * COL_W
  const placed = nodes.map((n) => (n.data.auto ? { ...n, position: { ...n.position, x: xOf(n.data.partId) } } : n))
  const boxes = placed.map((n) => n.position)
  const spot = (pid: string) => {
    const x = xOf(pid)
    let y = homeY(pid)
    const taken = (yy: number) => boxes.some((p) => Math.abs(p.x - x) < 240 && Math.abs(p.y - yy) < 200)
    for (let i = 1; taken(y) && i < 12; i++) y += (i % 2 ? 1 : -1) * ROW_H * i
    const p = { x, y }
    boxes.push(p)
    return p
  }
  const slots = slotParts.map((s) => ({ id: s.id, position: spot(s.partId) }))
  return { nodes: placed, slots, spot }
}

// ── Slots: a "?" on the canvas where the next part belongs. Click it, pick a part.
export type SlotOption = { partId: string; hint: string }
export type Slot = {
  id: string
  accept: string[] // parts that fill it correctly (the first is used for its position and preview wiring)
  options: SlotOption[]
  needs?: string[] // slots (by id) that must be filled first
  afterRun?: boolean // only once this stage's traffic has shown the problem
}

const browser = { partId: 'browser', hint: 'Where people click and type' }
const api = { partId: 'api', hint: 'Runs your code for each request' }
const lb = { partId: 'lb', hint: 'Spreads requests across several servers' }
const cache = { partId: 'cache', hint: 'Keeps popular answers in memory' }
const cdn = { partId: 'cdn', hint: 'Copies of content in data centres near users' }
const sql = { partId: 'sql', hint: 'Tables, joins and transactions' }
const kv = { partId: 'kv', hint: 'Look up a value by its key, pay per request' }
const docdb = { partId: 'docdb', hint: 'Stores flexible JSON documents' }
const idgen = { partId: 'idgen', hint: 'Hands out unique IDs that never clash' }
const queue = { partId: 'queue', hint: 'Holds jobs so they can be done later' }
const worker = { partId: 'worker', hint: 'Does background jobs off the request path' }
const objstore = { partId: 'objstore', hint: 'Cheap storage for big files' }
const llm = { partId: 'llm', hint: 'Writes answers in natural language' }
const llmSmall = { partId: 'llmSmall', hint: 'A faster, cheaper model for easy questions' }
const embed = { partId: 'embed', hint: 'Turns text into a list of numbers that captures its meaning' }
const vector = { partId: 'vector', hint: 'Finds the stored items closest in meaning' }
const auth = { partId: 'auth', hint: 'Says who the user is and what groups they are in' }

const DBS = ['sql', 'kv', 'docdb']
const MODELS = ['llm', 'llmSmall']

export const SLOTS: Record<string, Slot[]> = {
  // URL shortener
  s1: [
    { id: 'client', accept: ['browser'], options: [browser, api, sql] },
    { id: 'server', accept: ['api'], options: [api, lb, cache, cdn], needs: ['client'] },
    { id: 'store', accept: DBS, options: [sql, kv, docdb, cache], needs: ['server'] },
  ],
  s2: [{ id: 'cache', accept: ['cache'], options: [cache, { ...sql, hint: 'A second database' }, lb, cdn], afterRun: true }],
  s3: [{ id: 'lb', accept: ['lb'], options: [lb, cache, idgen, cdn], afterRun: true }],
  s4: [{ id: 'idgen', accept: ['idgen'], options: [idgen, queue, cache, worker], afterRun: true }],
  s5: [{ id: 'cdn', accept: ['cdn'], options: [cdn, lb, cache, objstore], afterRun: true }],
  // News feed
  f1: [
    { id: 'client', accept: ['browser'], options: [browser, api, sql] },
    { id: 'server', accept: ['api'], options: [api, lb, cache, cdn], needs: ['client'] },
    { id: 'store', accept: DBS, options: [sql, kv, docdb, cache], needs: ['server'] },
  ],
  f2: [{ id: 'cache', accept: ['cache'], options: [cache, { ...sql, hint: 'A second database' }, queue, cdn], afterRun: true }],
  f3: [
    { id: 'lb', accept: ['lb'], options: [lb, cache, cdn, idgen], afterRun: true },
    { id: 'queue', accept: ['queue'], options: [queue, cache, sql, idgen], afterRun: true, needs: ['lb'] },
    { id: 'worker', accept: ['worker'], options: [worker, { ...api, hint: 'Another API server' }, lb, idgen], needs: ['queue'] },
  ],
  f5: [
    { id: 'objstore', accept: ['objstore'], options: [objstore, sql, docdb, cache], afterRun: true },
    { id: 'cdn', accept: ['cdn'], options: [cdn, lb, cache, api], needs: ['objstore'] },
  ],
  // Knowledge assistant
  r1: [
    { id: 'client', accept: ['browser'], options: [browser, api, llm] },
    { id: 'server', accept: ['api'], options: [api, lb, cache, llm], needs: ['client'] },
    { id: 'model', accept: MODELS, options: [llm, sql, embed, cache], needs: ['server'] },
  ],
  r2: [
    { id: 'vector', accept: ['vector'], options: [vector, sql, kv, cache], afterRun: true },
    { id: 'embed', accept: ['embed'], options: [embed, { ...llm, hint: 'A second Large LLM' }, llmSmall, api], needs: ['vector'] },
    { id: 'docs', accept: ['objstore'], options: [{ ...objstore, hint: 'Where the original files live' }, sql, cdn, cache], needs: ['embed'] },
    { id: 'indexer', accept: ['worker'], options: [{ ...worker, hint: 'Reads documents, chunks and embeds them' }, api, lb, queue], needs: ['docs'] },
  ],
  r3: [
    { id: 'cache', accept: ['cache'], options: [{ ...cache, hint: 'Remembers answers to questions already asked' }, kv, cdn, lb], afterRun: true },
    { id: 'small', accept: ['llmSmall'], options: [llmSmall, { ...llm, hint: 'A second Large LLM' }, embed, worker], afterRun: true, needs: ['cache'] },
  ],
  r4: [{ id: 'auth', accept: ['auth'], options: [auth, lb, cache, api], afterRun: true }],
  r5: [{ id: 'queue', accept: ['queue'], options: [{ ...queue, hint: 'Passes "this file changed" events along' }, { ...worker, hint: 'More indexing workers' }, cache, idgen], afterRun: true }],
}

/** The slots to show now: not yet filled, the slots they build on are, and the stage has shown the need. */
export function openSlots(stageId: string, nodes: PartNode[], ran: boolean, filled: Record<string, string>): Slot[] {
  const slots = SLOTS[stageId] ?? []
  const isFilled = (s: Slot) => {
    const by = filled[`${stageId}:${s.id}`]
    return (!!by && nodes.some((n) => n.id === by)) || s.accept.some((pid) => nodes.some((n) => n.data.partId === pid))
  }
  const done = new Set(slots.filter(isFilled).map((s) => s.id))
  return slots.filter((s) => !done.has(s.id) && (s.needs ?? []).every((d) => done.has(d)) && (!s.afterRun || ran))
}
