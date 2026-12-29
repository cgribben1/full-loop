import { ENGAGE_WORDS, type Option, type Project, type Scenario, type Wait } from './scenario'

// The engagement's rules: weekly actions, things that take time, events, and the final score.
// Everything scenario-specific (who, what, how long) comes from the Scenario.

export type Log = { week: number; text: string; tone?: 'good' | 'bad' | 'info' }
export type Build = { done: number; piloted: boolean; unsafe?: boolean; at?: number }
export type Pending = { state: 'none' | 'pending' | 'done'; ready?: number }
export type State = {
  week: number
  left: number
  trust: Record<string, number>
  facts: string[]
  waits: Record<string, Pending>
  builds: Record<string, Build>
  risk: number
  promises: string[]
  met: Record<string, number>
  shadowed: boolean
  flags: Record<string, boolean>
  log: Log[]
  over: boolean
  proposal?: Record<string, string> // pitch: choice id → option id
}

const clamp = (x: number) => Math.max(-5, Math.min(5, x))

export function initState(s: Scenario): State {
  return {
    week: 1, left: s.slots,
    trust: Object.fromEntries(s.people.map((p) => [p.id, p.trust])),
    facts: [...s.start], waits: Object.fromEntries(s.waits.map((w) => [w.id, { state: 'none' }])), builds: {},
    risk: 0, promises: [], met: {}, shadowed: false, flags: {},
    log: [{ week: 1, text: s.intro, tone: 'info' }],
    over: false,
  }
}

const add = (st: State, text: string, tone?: Log['tone']): State => ({ ...st, log: [...st.log, { week: st.week, text, tone }] })
const learn = (st: State, ids: string[]): State => ({ ...st, facts: [...new Set([...st.facts, ...ids])] })
const nudge = (st: State, who: string, d: number): State => ({ ...st, trust: { ...st.trust, [who]: clamp((st.trust[who] ?? 0) + d) } })
const nudgeAll = (st: State, by: Record<string, number>): State => Object.entries(by).reduce((s, [who, d]) => nudge(s, who, d), st)
const spend = (st: State): State => ({ ...st, left: st.left - 1 })
export const knows = (st: State, id: string) => st.facts.includes(id)
export const built = (st: State, p: Project) => (st.builds[p.id]?.done ?? 0) >= p.build
export const waitState = (st: State, id: string): Pending => st.waits[id] ?? { state: 'none' }
export const canAsk = (st: State, w: Wait) => waitState(st, w.id).state === 'none' && w.unlock.some((f) => knows(st, f))
export const words = (sc: Scenario) => sc.words ?? ENGAGE_WORDS
export const canMeet = (st: State, p: { hidden?: string }) => !p.hidden || knows(st, p.hidden)
export const isQuick = (st: State, w: Wait) => (w.fast.fact ? knows(st, w.fast.fact) : false) || (w.fast.trust !== undefined && (st.trust[w.owner] ?? 0) >= w.fast.trust)

// ── actions (each costs one of the week's slots)

export function afterMeeting(st: State, who: string, name: string, revealed: string[], trust: number, promises: string[]): State {
  let s = spend({ ...st, met: { ...st.met, [who]: (st.met[who] ?? 0) + 1 } })
  const fresh = revealed.filter((f) => !s.facts.includes(f))
  s = learn(s, revealed)
  s = nudge(s, who, Math.max(-3, Math.min(3, trust)))
  if (promises.length) s = { ...s, promises: [...s.promises, ...promises], risk: s.risk + promises.length }
  const mood = trust >= 2 ? 'went well' : trust <= -2 ? 'went badly' : trust < 0 ? 'was frosty' : 'was useful'
  return add(s, `Met ${name}: the meeting ${mood}${fresh.length ? `. You learned ${fresh.length} new thing${fresh.length === 1 ? '' : 's'}` : ''}.`, trust < 0 ? 'bad' : fresh.length ? 'good' : undefined)
}

export function shadow(st: State, sc: Scenario): State {
  const sh = sc.shadow
  const blessed = (st.met[sh.owner] ?? 0) > 0
  let s = learn(spend({ ...st, shadowed: true }), sh.facts)
  s = nudge(nudge(s, sh.helper, 1), sh.owner, blessed ? 1 : -1)
  return add(s, blessed ? sh.blessed : sh.unblessed, 'good')
}

export function ask(st: State, w: Wait): State {
  const quick = isQuick(st, w)
  const s = spend({ ...st, waits: { ...st.waits, [w.id]: { state: 'pending', ready: st.week + w.weeks[quick ? 0 : 1] } } })
  return add(nudge(s, w.owner, 1), w.start[quick ? 0 : 1], 'info')
}

export function build(st: State, sc: Scenario, p: Project): State {
  const b = st.builds[p.id] ?? { done: 0, piloted: false }
  const s = spend({ ...st, builds: { ...st.builds, [p.id]: { ...b, done: b.done + 1 } } })
  const done = b.done + 1 >= p.build
  const w = words(sc)
  return add(s, done ? `${p.name}: ${w.ready}.` : `${p.name}: week ${b.done + 1} of ${p.build} of ${w.verbing} done.`, done ? 'good' : undefined)
}

// what stops a built project going live: a wait (by id), the gatekeeper, or nothing
export function pilotBlock(st: State, p: Project): string | null {
  const wait = p.requires.find((id) => waitState(st, id).state !== 'done')
  if (wait) return wait
  if (p.gate && (st.trust[p.gate.person] ?? 0) < 0) return 'gate'
  return null
}
export const blockText = (sc: Scenario, p: Project, block: string) => (block === 'gate' ? p.gate?.text ?? '' : sc.waits.find((w) => w.id === block)?.block ?? '')
// the risky shortcut is offered only when the one thing missing is the wait it skips
export const canCutCorner = (st: State, sc: Scenario, p: Project) => pilotBlock(st, p) === sc.unsafe.wait && p.requires.every((id) => id === sc.unsafe.wait || waitState(st, id).state === 'done')

export function pilot(st: State, sc: Scenario, p: Project, unsafe = false): State {
  const block = pilotBlock(st, p)
  if (block === 'gate' && p.gate) return add(nudge(spend(st), p.gate.person, -1), p.gate.refuse, 'bad')
  const s = spend({ ...st, builds: { ...st.builds, [p.id]: { ...st.builds[p.id], piloted: true, unsafe, at: st.week } }, risk: st.risk + (unsafe ? 2 : 0) })
  return add(nudge(s, sc.sponsor.id, 1), unsafe ? `${p.name}: ${sc.unsafe.live}` : `${p.name}: ${words(sc).liveLog} ${p.where}.`, unsafe ? 'bad' : 'good')
}

export function updateSponsor(st: State, sc: Scenario): State {
  const progress = Object.values(st.builds).some((b) => b.done > 0)
  const s = nudge(spend(st), sc.sponsor.id, progress ? 1 : -1)
  return add(s, progress ? sc.sponsor.good : sc.sponsor.bad, progress ? 'good' : 'bad')
}

// ── the week turns over: things finish, and the world reacts
export function endWeek(st: State, sc: Scenario): State {
  let s: State = { ...st, week: st.week + 1, left: sc.slots }
  if (s.week > sc.weeks) return { ...s, week: sc.weeks, left: 0, over: true }
  const w = s.week
  s = add(s, `Week ${w}.`, 'info')
  for (const wt of sc.waits) {
    const p = waitState(s, wt.id)
    if (p.state === 'pending' && (p.ready ?? 99) <= w) s = add({ ...s, waits: { ...s.waits, [wt.id]: { state: 'done' } } }, wt.done, 'good')
  }
  const unsafe = sc.projects.filter((p) => s.builds[p.id]?.unsafe)
  if (unsafe.length) {
    const builds = { ...s.builds }
    for (const p of unsafe) builds[p.id] = { ...builds[p.id], piloted: false, unsafe: false }
    s = nudgeAll({ ...s, builds, risk: s.risk + 2, flags: { ...s.flags, breach: true } }, sc.unsafe.trust)
    s = add(s, sc.unsafe.found, 'bad')
  }
  for (const p of sc.projects) {
    const key = `flop:${p.id}`
    if (p.flop && s.builds[p.id]?.piloted && !s.flags[key]) {
      s = nudgeAll({ ...s, risk: s.risk + p.flop.risk, flags: { ...s.flags, [key]: true } }, p.flop.trust)
      s = add(s, p.flop.text, 'bad')
    }
  }
  for (const e of sc.events) {
    if (e.week !== w) continue
    const fire = e.if === 'noBuild' ? !Object.values(s.builds).some((b) => b.done > 0)
      : e.if === 'noPilot' ? !Object.values(s.builds).some((b) => b.piloted)
      : !s.met[e.if.notMet]
    if (fire) s = add(nudgeAll(s, e.trust), e.text, 'bad')
  }
  return s
}

// ── the board meeting (or, for a bid, the decision)
export type Outcome = {
  tier: 'scale' | 'extend' | 'shelve'
  headline: string
  metrics: [string, string][]
  footer: string[] // what's running, or what can't be delivered
  race?: { name: string; score: number; you?: boolean }[]
  summary: string // for the debrief
}
const signed = (x: number) => `${x > 0 ? '+' : ''}${x}`
const avgTrust = (st: State, sc: Scenario) => Math.round((Object.values(st.trust).reduce((a, b) => a + b, 0) / sc.people.length) * 10) / 10
const found = (st: State, sc: Scenario) => `${st.facts.length} / ${sc.facts.length}`

export function score(st: State, sc: Scenario): Outcome {
  if (sc.pitch) return pitchScore(st, sc)
  const live = sc.projects.filter((p) => st.builds[p.id]?.piloted)
  const on = (id: string) => live.some((p) => p.id === id)
  let value = live.reduce((a, p) => a + (st.flags[`flop:${p.id}`] ? p.value / 2 : p.value), 0)
  for (const [a, b, minus] of sc.overlaps) if (on(a) && on(b)) value -= minus
  const trust = avgTrust(st, sc)
  const risk = st.risk + (st.flags.breach ? 2 : 0)
  const sponsor = st.trust[sc.sponsor.id] ?? 0
  const tier = value >= sc.tiers.scale && sponsor >= 2 && risk <= 2 ? 'scale' : value >= sc.tiers.extend && risk <= 4 && sponsor >= 0 ? 'extend' : 'shelve'
  const headline = tier === 'scale' ? 'The board approves a full rollout.' : tier === 'extend' ? 'The board gives you another quarter to prove it.' : 'The board shelves the programme.'
  return {
    tier, headline,
    metrics: [['Value piloted', `£${value}k / yr`], ['Average trust', signed(trust)], ['Risk', String(risk)], ['Found out', found(st, sc)]],
    footer: [live.length ? `Running: ${live.map((p) => p.name).join(' · ')}` : 'Nothing was running in a live pilot.'],
    summary: `${headline} Value piloted £${value}k a year; risk ${risk}.`,
  }
}

/** The options of a proposal choice the learner can see (some need a fact first). */
export const optionsFor = (st: State, opts: Option[]) => opts.filter((o) => (o.needs ?? []).every((f) => knows(st, f)))

/** A bid: each person's view (trust plus what they liked in what you showed and proposed), weighted, against the rivals. */
function pitchScore(st: State, sc: Scenario): Outcome {
  const P = sc.pitch!
  const shown = sc.projects.filter((p) => st.builds[p.id]?.piloted)
  const chosen = P.choices.map((c) => c.options.find((o) => o.id === st.proposal?.[c.id])).filter((o): o is Option => !!o)
  const liked = (who: string) => [...shown, ...chosen].reduce((a, x) => a + (x.appeal?.[who] ?? 0), 0)
  let points = Object.entries(P.weights).reduce((a, [who, w]) => a + w * ((st.trust[who] ?? 0) + liked(who)), 0)
  if (st.flags.breach) points -= 2 // a data breach during the bid all but rules you out
  points = Math.round(points * 10) / 10
  const best = [...P.rivals].sort((a, b) => b.score - a.score)[0]
  const win = points > best.score
  const breaks = [
    ...chosen.flatMap((o) => (o.breaks ? [o.breaks] : [])),
    ...shown.flatMap((p) => (p.breaks ? [p.breaks] : [])),
    ...st.promises.map((p) => `You promised: "${p}".`),
    ...(st.flags.breach ? ['Real patient data was used without an NDA.'] : []),
  ]
  const tier = !win ? 'shelve' : breaks.length ? 'extend' : 'scale'
  const headline = !win ? `The ${best.name} wins the contract.` : breaks.length ? 'You win the contract, but you sold something you can\'t deliver.' : 'You win the contract, and you can deliver it.'
  const proposal = chosen.map((o) => o.label).join(' · ')
  return {
    tier, headline,
    metrics: [['Your score', points.toFixed(1)], [`Best rival`, best.score.toFixed(1)], ['Deliverable', breaks.length ? `No (${breaks.length})` : 'Yes'], ['Found out', found(st, sc)]],
    footer: breaks.length ? breaks : ['Nothing in what you sold is at risk.'],
    race: [{ name: 'You', score: points, you: true }, ...P.rivals.map((r) => ({ name: r.name, score: r.score }))].sort((a, b) => b.score - a.score),
    summary: `${headline} Their proposal: ${proposal || 'nothing chosen'}. Shown to the panel: ${shown.map((p) => p.name).join(', ') || 'nothing'}. Score ${points.toFixed(1)} against ${P.rivals.map((r) => `${r.name} ${r.score}`).join(', ')}. What can't be delivered: ${breaks.join(' ') || 'nothing'}`,
  }
}
