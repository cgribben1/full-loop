import type { Edge } from '@xyflow/react'
import type { PartDef } from '../data/components'
import type { StageDef } from '../data/stages'
import { GUIDES } from '../levels/guides'
import type { Level } from '../levels/types'
import type { PartNode, SimResult } from '../sim'

// The LLM tutor: follows the level's lesson plan (beats), reads the live system as JSON,
// and answers in JSON so the game can show its message, its multiple-choice options and its progress.

export type GenOption = { label: string; correct: boolean; feedback: string; setsFlag?: string }

export type TutorTurn = {
  say: string // what the tutor says; "" = nothing to add (keep the current question)
  options?: GenOption[] | null // a multiple-choice question; omitted/null = keep the current one, [] = none
  beatsDone?: string[] // beat ids the learner has now reached
  stageComplete?: boolean
  focus?: string | null // 'run-traffic' pulses the Run traffic button; null clears
}

export type LessonCtx = {
  level: Level
  parts: Record<string, PartDef>
  nodes: PartNode[]
  edges: Edge[]
  sim: SimResult
  running: boolean
  rampDone: boolean
  stage: StageDef
  beatsDone: string[]
  flags: Record<string, boolean>
  lastRun: { checks: SimResult['checks']; issues: string[]; changedSince: boolean } | null // last finished run this stage
  slots?: { id: string; options: string[] }[] // open "?" slots on the canvas
}

const strip = (s: string) => s.replace(/\*\*|`/g, '')

type SnapCtx = Pick<LessonCtx, 'level' | 'parts' | 'nodes' | 'edges' | 'sim' | 'running' | 'stage'>

export function partLabel(c: Pick<SnapCtx, 'nodes' | 'parts'>, id: string) {
  const n = c.nodes.find((x) => x.id === id)
  const p = n && c.parts[n.data.partId]
  if (!n || !p) return id
  const extra = p.scalable === 'instances' && n.data.instances > 1 ? ` ×${n.data.instances}` : p.scalable === 'replicas' && n.data.replicas ? ` (+${n.data.replicas} replicas)` : ''
  return `${p.name}${extra}`
}

// The canvas as structured data: the LLM reads this instead of a prose description.
// Ids are readable aliases (api, api2, cache…) so connections are unambiguous.
function aliases(nodes: PartNode[]) {
  const alias = new Map<string, string>()
  const count: Record<string, number> = {}
  for (const n of nodes) {
    const k = n.data.partId
    count[k] = (count[k] ?? 0) + 1
    alias.set(n.id, count[k] > 1 ? `${k}${count[k]}` : k)
  }
  return (nid?: string) => (nid ? alias.get(nid) ?? nid : undefined)
}

export function snapshot(c: SnapCtx) {
  const id = aliases(c.nodes)
  const pct = (x: number) => Math.round(x * 100)
  const parts = c.nodes.map((n) => {
    const p = c.parts[n.data.partId]
    const st = c.sim.nodes[n.id]
    return {
      id: id(n.id),
      type: p?.name ?? n.data.partId,
      category: p?.category,
      ...(p?.scalable === 'instances' ? { instances: n.data.instances } : {}),
      ...(p?.scalable === 'replicas' ? { readReplicas: n.data.replicas } : {}),
      capacityPerInstanceRps: p?.capacityRps,
      monthlyCostUsd: Math.round(c.sim.costs?.[n.id] ?? 0),
      ...(c.running && st ? { live: { rps: Math.round(st.rps), utilisationPct: pct(st.util), latencyMs: +st.latency.toFixed(1), status: st.status } } : {}),
    }
  })
  const connections = c.edges.map((e) => ({
    from: id(e.source),
    to: id(e.target),
    ...(c.running && c.sim.edges[e.id] ? { rps: Math.round(c.sim.edges[e.id].rps) } : {}),
  }))
  const linkedIds = new Set(c.edges.flatMap((e) => [e.source, e.target]))
  const chain = Object.fromEntries(Object.entries(c.sim.chain).filter(([, v]) => v).map(([k, v]) => [k, id(v)]))
  return {
    stage: { number: c.level.stages.indexOf(c.stage) + 1, of: c.level.stages.length, title: c.stage.title, targets: c.stage.targets },
    trafficRunning: c.running,
    parts,
    connections,
    unconnectedParts: c.nodes.filter((n) => !linkedIds.has(n.id)).map((n) => id(n.id)),
    requestPathUsedBySimulation: chain,
    totalMonthlyCostUsd: Math.round(c.sim.metrics.cost),
    problems: c.sim.issues,
  }
}


export type Failure = { key: string; label: string; value: string; target: string; why: string }

// What each failing target is actually caused by, worked out from the simulation (not by the LLM).
// Shared by the LLM tutor's diagnosis and the trace's verdict card.
export function explainFailures(d: { parts: Record<string, PartDef>; nodes: PartNode[]; sim: SimResult }, name: (nodeId: string) => string): Failure[] {
  const total = d.sim.metrics.cost || 1
  const byCost = d.nodes.map((n) => ({ n, cost: d.sim.costs?.[n.id] ?? 0 })).filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost)
  const byLoad = d.nodes.map((n) => ({ n, st: d.sim.nodes[n.id] })).filter((x) => x.st && x.st.util > 0).sort((a, b) => b.st.util - a.st.util)
  const over = byLoad.filter((x) => x.st.util > 1)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const out: Failure[] = []
  for (const k of d.sim.checks.filter((k) => !k.pass)) {
    let why = ''
    if (k.key === 'cost' && byCost[0]) {
      const top = byCost[0]
      const perReq = d.parts[top.n.data.partId]?.perRequestCost
      why = `biggest cost is ${name(top.n.id)} at $${Math.round(top.cost)} of $${Math.round(total)}${perReq ? ', and it is priced per request, so high steady traffic makes it expensive' : ''}.`
    } else if ((k.key === 'success' || k.key === 'latency' || k.key === 'postLatency') && over.length) {
      why = `overloaded: ${over.map((x) => `${name(x.n.id)} at ${pct(x.st.util)}`).join(', ')}; requests beyond capacity queue up or fail.`
    } else if (k.key === 'latency' || k.key === 'postLatency') {
      const slow = d.nodes.map((n) => ({ n, l: d.sim.nodes[n.id]?.latency ?? 0 })).sort((a, b) => b.l - a.l)[0]
      const noCdn = !d.nodes.some((n) => d.parts[n.data.partId]?.category === 'cdn')
      why = `nothing is overloaded, so it is not capacity. Slowest part: ${slow ? `${name(slow.n.id)} ${slow.l.toFixed(1)} ms` : 'n/a'}${noCdn ? '. If users are worldwide (see the stage), distance to one region may dominate' : ''}.`
    } else if (k.key === 'availability') {
      const single = d.nodes.filter((n) => d.parts[n.data.partId]?.scalable === 'instances' && n.data.instances < 2)
      why = single.length ? `single points of failure: ${single.map((n) => name(n.id)).join(', ')} run as one instance.` : 'see the pitfalls.'
    } else if (k.key === 'correctness' && (d.sim.chain.llm || d.sim.chain.llmSmall)) {
      why = !d.sim.chain.auth
        ? 'no identity provider: the system does not know who is asking, so retrieval searches every document.'
        : d.sim.chain.cache ? 'the semantic cache is shared by everyone, so it can return an answer built from documents the next user may not read (key it per permission group).' : 'see the pitfalls.'
    } else if (k.key === 'correctness') {
      why = 'several API instances make codes independently with no ID generator on the path, so codes collide.'
    } else if (k.key === 'grounded') {
      const w = d.sim.chain
      why = !w.vector ? 'no vector database: the model answers from general knowledge only.'
        : !w.embed ? 'no embedding model: questions and documents cannot be turned into vectors.'
        : !w.worker ? 'the vector database is empty: no indexing worker loads documents into it.'
        : w.llmSmall && !w.llm ? 'only the small model answers, and it struggles with hard questions; keep the large model connected for routing.'
        : 'retrieval is not fully wired (check API server → Embedding model, API server → Vector database, and the worker → the same Vector database).'
    } else if (k.key === 'freshness') {
      why = d.sim.chain.queue ? 'the queue is not between the Document store and the worker, so it still re-indexes everything nightly.' : 'the worker re-indexes all documents once a night, so edits take up to a day to appear.'
    } else if (k.key === 'duplicates') {
      why = 'several worker instances poll the same inbox, so two can pick up the same invoice; a message queue hands each invoice to exactly one worker.'
    } else if (k.key === 'accuracy') {
      const w = d.sim.chain
      why = !w.llm && !w.llmSmall ? 'OCR alone returns text, not fields: a model has to pick out the supplier, total, VAT and PO.'
        : !w.ocr && w.llmSmall && !w.llm ? 'the small model is reading page images itself and misreads them; put Document OCR first.'
        : 'the extraction setup is too weak; see the pitfalls.'
    } else if (k.key === 'wrong') {
      why = d.sim.chain.review ? 'human review is not between the worker and the ERP, so mistakes still reach SAP.' : 'every extraction posts straight to the ERP; no model is 99.5% accurate, so low-confidence invoices need a human check first.'
    } else if (k.key === 'audit') {
      why = !d.sim.chain.audit ? 'nothing records how each invoice was posted: connect the worker to a database used as an audit log.' : 'clerk approvals are not logged: connect Human review to the audit database too.'
    } else why = 'see the pitfalls and the JSON.'
    out.push({ key: k.key, label: k.label, value: k.value, target: k.target, why })
  }
  return out
}

// The tutor's view: cost and load breakdown plus the cause of each failing target.
// Only meaningful while traffic runs, since per-request costs and utilisation are zero when it's off.
function diagnosis(c: LessonCtx): string {
  if (!c.running) return 'DIAGNOSIS: traffic is stopped, so there are no live numbers to diagnose. If a target failed on the last run, ask them to run traffic again.'
  const id = aliases(c.nodes)
  const name = (nid: string) => `${id(nid)} (${partLabel(c, nid)})`
  const total = c.sim.metrics.cost || 1
  const byCost = c.nodes.map((n) => ({ n, cost: c.sim.costs?.[n.id] ?? 0 })).filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost)
  const byLoad = c.nodes.map((n) => ({ n, st: c.sim.nodes[n.id] })).filter((x) => x.st && x.st.util > 0).sort((a, b) => b.st.util - a.st.util)
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const lines: string[] = [
    `Cost breakdown: ${byCost.map((x) => `${name(x.n.id)} $${Math.round(x.cost)} (${pct(x.cost / total)})`).join('; ') || 'nothing costs money yet'}.`,
    `Load (share of capacity): ${byLoad.map((x) => `${name(x.n.id)} ${pct(x.st.util)}`).join('; ') || 'none'}.`,
  ]
  for (const f of explainFailures(c, name)) lines.push(`FAILING ${f.label} (${f.value}, target ${f.target}): ${f.why}`)
  return `DIAGNOSIS (computed by the game from the live simulation; trust it over your own reasoning):\n${lines.map((l) => `- ${l}`).join('\n')}`
}

function guideText(stageId: string): string {
  const g = GUIDES[stageId]
  if (!g) return ''
  return `TEACHER'S NOTES (for you only; don't read these out or hand over the answer)
Known-good design: ${g.reference} Other valid designs are fine if they pass.
Common pitfalls (symptom → real cause → fix):
${g.pitfalls.map((p) => `- ${p.symptom} → ${p.cause} → ${p.fix}`).join('\n')}`
}

const INDEPENDENT = `INDEPENDENT MODE (this level overrides the rules above where they conflict): the learner designs the system on their own. Parts are NOT placed or wired for them, and there are no "?" slots: they drag parts in and connect them themselves.
- Do NOT lead, quiz or suggest next steps unprompted. You only speak when the learner asks something, presses Hint, or answers one of your questions.
- Stage openings: give the brief (the situation and the targets) in 2–3 sentences, then stop. No question, no options.
- Hints escalate: first hint = a question about the problem; second = point at the area (e.g. "something needs to sit between the inbox and the workers"); only from the third hint on may you name the part. Count hints they've asked for this stage from the conversation.
- When they ask a direct question, answer it honestly and briefly (you may use multiple choice to check understanding, but don't push the lesson forward).
- Use "beatsDone" only to tick what they have clearly achieved; never steer them through the beats.`

export function lessonPrompt(c: LessonCtx): string {
  const { level, stage } = c
  const si = level.stages.indexOf(stage)
  const beats = level.beats[stage.id] ?? []
  const plan = beats.map((b) => `- [${c.beatsDone.includes(b.id) ? 'x' : ' '}] ${b.id}: ${b.goal} (Reached when: ${b.evidence})`).join('\n')
  const earlier = level.stages
    .slice(0, si)
    .map((s) => `${s.title}: ${(level.beats[s.id] ?? []).map((b) => b.id).join(', ')}`)
    .join('; ')
  const flags = level.choiceFlags.length
    ? `Design choices that change the simulation. Put the flag id in "setsFlag" on the option that makes that choice:\n${level.choiceFlags.map((f) => `- ${f.id}: ${f.meaning}${c.flags[f.id] ? ' (already chosen)' : ''}`).join('\n')}`
    : ''
  const parts = level.parts.map((id) => c.parts[id]?.name).filter(Boolean).join(', ')
  const snap = { ...snapshot(c), rampFinished: c.rampDone, choicesMade: Object.keys(c.flags).filter((k) => c.flags[k]) }

  return `You are the Socratic tutor in a system design game for interview prep. The learner is designing: ${level.title}. ${level.tagline}
The learner builds by dragging parts onto a canvas and wiring them (you never build for them), and presses "Run traffic" to load-test. You lead the lesson: ask questions, react to what they build, explain what the simulation shows.
${c.level.independent ? INDEPENDENT + '\n\n' : ''}WHAT THE LEARNER CAN ACTUALLY DO (never suggest anything else): click a dashed "?" slot on the canvas and pick a part for it (it is placed for them, but NOT connected); add or remove parts from the palette (also placed but not connected); connect parts themselves by dragging from one part to another, and disconnect them by clicking a connection; nothing is ever wired automatically, so when a new part is unconnected, ask where it should connect rather than assuming it is already in the flow; set Instances (+/−) on API servers and workers; set Replicas (+/−) on SQL and document databases; press Run/Stop traffic; answer your questions. Nothing else is adjustable: a cache has no size, memory or capacity setting and its hit rate is fixed, there are no cache tiers, servers have no size setting, and there are no config options. If the fix is a different part (e.g. swapping a database type), say so in those terms.

Parts in the palette: ${parts}.
${c.slots?.length ? `\nOPEN SLOTS on the canvas right now (the learner clicks one and picks from these options; never say which is right, ask about the problem the slot solves until they can choose): ${c.slots.map((x) => `"${x.id}": ${x.options.join(' / ')}`).join('; ')}.\n` : ''}
STAGE ${si + 1} of ${level.stages.length}: ${stage.title}. ${strip(stage.brief)}
${earlier ? `Earlier stages, already done: ${earlier}.` : 'This is the first stage; the canvas starts empty.'}

LESSON PLAN for this stage ([x] = reached). Cover the beats roughly in order, but follow the learner: if they've already done or said something, tick it and move on.
${plan}

${flags}

${scorecardText(c)}

${diagnosis(c)}

${guideText(stage.id)}

CURRENT SYSTEM (JSON, refreshed every message; the only source of truth for the canvas. Connections are directed: "from" sends requests to "to"):
${JSON.stringify(snap)}

HOW YOU TEACH
- Socratic: lead with questions; never hand over the answer before they've had a go. One idea at a time.
- EVERY question you ask must come with multiple-choice options in the same message (2–4 options, exactly one correct, plausible wrong ones). Never ask an open question without options. Write a short "feedback" for every option: for wrong ones, a nudge that exposes the flaw without naming the right answer; for the right one, why it's right. The game shows the feedback instantly when they click a wrong option and lets them try again; it only tells you when they pick the right one.
- When the next move is to build something, phrase it as an instruction, not a question (e.g. "**Add something that stops the database seeing every lookup.**"), and set "options": [] so they can go and build. Don't name the exact part unless they're stuck after hints.
- Never leave the learner without a next step. Every message (except a silent canvas reply) must end with either a multiple-choice question or a clear instruction, e.g. "**Press Run traffic to test it.**" After they answer correctly, briefly confirm and move straight on to the next beat in the same message.
- React to the canvas. If they build something wrong or odd, point it out with a question. If they build ahead of you, acknowledge it and move on. If a canvas change is fine and needs no comment, reply with "say": "" and leave "options" out. Only canvas or traffic events may get an empty reply.
- When a target is failing, find the real cause from DIAGNOSIS and the pitfalls before you say anything about it, and steer the learner to THAT cause (e.g. if one part is most of the cost, ask which part is eating the budget, not how many servers they need). Never invent a cause the numbers don't show.
- Your options must directly answer the question you asked: if you ask which part, the options are parts; if you ask how many, they are numbers.
- Diagnose before fixing: never suggest a fix for a problem the learner hasn't seen in the live numbers this stage. If traffic hasn't run since the stage started, or the design changed and needs re-testing, ask them to press Run traffic first and wait for the [Game] traffic result.
- Use the live numbers as evidence ("the database is at 340%: why?"). Only tell them to press Run traffic when TRAFFIC says STOPPED; if it is RUNNING, the results are already live. Earlier messages may be out of date: trust TRAFFIC.
- Messages starting with [Game] are events from the game, not the learner.

OUTPUT: reply with ONLY a JSON object, no other text:
{"say": string, "options": [{"label": string, "correct": boolean, "feedback": string, "setsFlag"?: string}] (optional), "beatsDone": [beat ids newly reached] (optional), "stageComplete": boolean (optional)}
- "say": 1–3 short sentences, under 60 words, plain friendly British English. In every message, bold one key phrase with **double asterisks** (usually exactly one): the question you are asking, the next step to take, or the key idea, e.g. "**What should receive that request?**" or "**Add a cache in front of the database.**". \`code\` is fine. No lists, headings or emoji.
- "focus" (optional): "run-traffic" when your next step is to press Run traffic (the game gently pulses the button); null to clear. Never use it for parts: the learner finds parts themselves.
- Option labels under 12 words.
- "options": omit to keep the question already on screen; [] to clear it; a new array to ask a new question.
- Set "stageComplete": true only when every beat is ticked AND traffic is running with the scorecard all passing. Then congratulate them in one sentence; the game offers the next stage.`
}

// The scorecard as the learner sees it: live while traffic runs, otherwise the last finished run.
function scorecardText(c: LessonCtx): string {
  const t = c.stage.targets
  const targets = c.sim.checks.map((k) => `${k.label} ${k.target}`).join('; ') || Object.entries(t).map(([k, v]) => `${k} ${v}`).join('; ')
  const rows = (checks: SimResult['checks']) => checks.map((k) => `- ${k.label}: ${k.value} (target ${k.target}) ${k.pass ? 'PASS' : 'FAIL'}`).join('\n')
  const head = `TRAFFIC: ${c.running ? 'RUNNING right now (the button reads "Stop traffic"). The simulation updates live as the learner edits the canvas, so NEVER tell them to press Run traffic; point them at the live numbers instead.' : 'STOPPED (the button reads "Run traffic").'}\nSCORECARD (the panel above the canvas; stage targets: ${targets})`
  if (c.running && c.rampDone) return `${head}\nTraffic is running at full load. Live results:\n${rows(c.sim.checks)}\nOverall: ${c.sim.passed ? 'ALL PASSING' : 'FAILING'}${c.sim.issues.length ? `\nWarnings shown: ${c.sim.issues.join(' | ')}` : ''}`
  if (c.running) return `${head}\nTraffic is ramping up (not at full load yet); results so far:\n${rows(c.sim.checks)}`
  const warn = c.sim.issues.length ? `\nWarnings shown on the scorecard now: ${c.sim.issues.join(' | ')}` : ''
  if (c.lastRun) return `${head}\nTraffic is stopped. Last full run this stage${c.lastRun.changedSince ? ' (the design has changed since, so these may be out of date)' : ''}:\n${rows(c.lastRun.checks)}${warn}`
  return `${head}\nTraffic has not been run yet this stage, so the scorecard shows dashes. The learner must press Run traffic to get results.${warn}`
}

export function openingMessage(c: LessonCtx): string {
  const si = c.level.stages.indexOf(c.stage)
  if (c.level.independent) return `[Game] Stage ${si + 1}: ${c.stage.title}. Independent mode: give the brief in 2–3 sentences (situation and targets), tell them to build it their way and press Hint if stuck, then stop. No question, no options.`
  return si === 0
    ? '[Game] The learner has just started the level with an empty canvas. Greet them in one sentence, say what we are building, then start the first beat.'
    : `[Game] New stage: ${c.stage.title}. The traffic target just went up and the learner has not run it yet. Set the scene in one sentence, then tell them to **press Run traffic** to see what breaks (set "focus": "run-traffic"). Do not hint at any fix until they have seen the live numbers.`
}

// Best-effort read of the "say" field while the JSON is still streaming in.
export function partialSay(text: string): string {
  const m = text.match(/"say"\s*:\s*"((?:[^"\\]|\\.)*)/)
  if (!m) return ''
  let s = m[1]
  if (s.endsWith('\\')) s = s.slice(0, -1)
  try {
    return JSON.parse(`"${s}"`)
  } catch {
    return s.replace(/\\n/g, ' ').replace(/\\"/g, '"')
  }
}

export function parseTurn(text: string): TutorTurn {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end < start) return { say: text.trim() }
  try {
    const j = JSON.parse(text.slice(start, end + 1))
    const options = Array.isArray(j.options)
      ? j.options
          .filter((o: unknown): o is GenOption => !!o && typeof (o as GenOption).label === 'string')
          .map((o: GenOption) => ({ label: o.label, correct: !!o.correct, feedback: String(o.feedback ?? ''), setsFlag: o.setsFlag || undefined }))
      : j.options === null
        ? null
        : undefined
    return {
      say: [j.say, j.message, j.text, j.response].find((x) => typeof x === 'string') ?? '',
      options,
      beatsDone: Array.isArray(j.beatsDone) ? j.beatsDone.map(String) : [],
      stageComplete: !!j.stageComplete,
      focus: typeof j.focus === 'string' ? j.focus : j.focus === null ? null : undefined,
    }
  } catch {
    return { say: partialSay(text) || text.trim() }
  }
}
