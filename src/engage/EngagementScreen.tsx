import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { chat, settings, type ChatMsg } from '../llm/client'
import { partialSay } from '../llm/lesson'
import { Md } from '../ui/TutorPanel'
import { GlassLogo } from '../ui/GlassLogo'
import * as E from './engine'
import { debriefPrompt, OPENING, parseRole, rolePrompt, splitOptions } from './prompt'
import { hasScript, scriptedTurn, scriptFor } from './scripted'
import type { Person, Scenario } from './scenario'

type Props = { scenario: Scenario; onExit: () => void; onSettings: () => void }
type Line = { from: 'you' | 'them'; text: string }

export function EngagementScreen({ scenario: sc, onExit, onSettings }: Props) {
  const [st, setSt] = useState(() => E.initState(sc))
  const [meeting, setMeeting] = useState<Person | null>(null)
  const [notes, setNotes] = useState<Record<string, string[]>>({}) // per person: what was discussed before
  const [seed, setSeed] = useState(0)
  const llm = settings.mode() === 'llm'
  // without a key, scenarios with hand-written conversations still play
  const offline = !llm && hasScript(sc)
  const playable = llm || offline
  const w = E.words(sc)

  const restart = () => {
    setSt(E.initState(sc))
    setNotes({})
    setMeeting(null)
    setSeed((s) => s + 1)
  }
  const act = (f: (s: E.State) => E.State) => setSt((s) => (s.left > 0 && !s.over ? f(s) : s))
  const endWeek = () => setSt((s) => E.endWeek(s, sc))

  return (
    <div className="eng" key={seed}>
      <header className="eng-top">
        <button className="eng-home" onClick={onExit} title="Back to levels">
          <GlassLogo size={28} spin={false} />
        </button>
        <div className="crumbs">
          <span className="muted">Levels</span> <span className="muted">/</span> <b>{sc.client}</b> <span className="muted">· {sc.title}</span>
        </div>
        <div className="eng-weeks">
          {Array.from({ length: sc.weeks }, (_, i) => (
            <span key={i} className={`eng-wk ${i + 1 < st.week || st.over ? 'is-past' : i + 1 === st.week ? 'is-now' : ''}`}>
              {i + 1 === sc.weeks ? w.board : `W${i + 1}`}
            </span>
          ))}
        </div>
        <div className="eng-actions-left">
          {!st.over && (
            <>
              <span className="muted small">Actions left</span>
              {Array.from({ length: sc.slots }, (_, i) => <i key={i} className={`eng-pip ${i < st.left ? 'is-on' : ''}`} />)}
              <button className={`btn-primary eng-end ${st.left === 0 ? 'is-nudge' : ''}`} disabled={!!meeting} onClick={endWeek}>
                {st.week === sc.weeks ? w.toBoard : 'End week →'}
              </button>
            </>
          )}
        </div>
      </header>

      <div className="eng-body">
        <aside className="eng-side">
          <section className="eng-card">
            <h3>The brief</h3>
            {sc.brief.map((b, i) => (
              <p key={i}><Md text={b} /></p>
            ))}
          </section>
          <section className="eng-card">
            <h3>Your notes <span className="muted small">{st.facts.length} of {sc.facts.length}</span></h3>
            <ul className="eng-notes">
              <AnimatePresence initial={false}>
                {st.facts.map((id) => (
                  <motion.li key={id} initial={{ opacity: 0, x: -6, backgroundColor: '#fef9c3' }} animate={{ opacity: 1, x: 0, backgroundColor: 'rgba(0,0,0,0)' }} transition={{ duration: 0.8 }}>
                    {sc.facts.find((f) => f.id === id)?.text}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </section>
          <section className="eng-card eng-status">
            <h3>Waiting on</h3>
            {sc.waits.filter((w) => E.waitState(st, w.id).state !== 'none' || E.canAsk(st, w)).map((w) => {
              const p = E.waitState(st, w.id)
              return <div key={w.id}>{w.label}: <b className={`st-${p.state}`}>{p.state === 'none' ? 'not asked' : p.state === 'pending' ? `due week ${p.ready}` : w.word}</b></div>
            })}
            {!sc.waits.some((w) => E.waitState(st, w.id).state !== 'none' || E.canAsk(st, w)) && <div className="muted">Nothing yet.</div>}
          </section>
        </aside>

        <main className="eng-main">
          {!playable ? (
            <div className="eng-card eng-nokey">
              <h3>This scenario needs an API key</h3>
              <p>The stakeholders here are played by an LLM, so they respond to whatever you say. Add a key from OpenAI, Anthropic, Google, OpenRouter or DeepSeek to play. Hartwell & Co works without one.</p>
              <button className="btn-primary" onClick={onSettings}>Add a key</button>
            </div>
          ) : st.over && sc.pitch && !st.proposal ? (
            <Proposal sc={sc} st={st} onSubmit={(proposal) => setSt((s) => ({ ...s, proposal }))} />
          ) : st.over ? (
            <Board sc={sc} st={st} offline={offline} onRestart={restart} onExit={onExit} onSettings={onSettings} />
          ) : meeting ? (
            <Meeting
              key={meeting.id + st.week}
              sc={sc}
              st={st}
              person={meeting}
              offline={offline}
              past={notes[meeting.id] ?? []}
              onSettings={onSettings}
              onLeave={(r) => {
                setMeeting(null)
                if (!r) return
                setNotes((n) => ({ ...n, [meeting.id]: [...(n[meeting.id] ?? []), `week ${st.week}: they asked ${r.asked.map((q) => `"${q}"`).join(', ')}`] }))
                act((s) => E.afterMeeting(s, meeting.id, meeting.name, r.revealed, r.trust, r.promises))
              }}
            />
          ) : (
            <Board0 sc={sc} st={st} act={act} />
          )}
          {!meeting && !st.over && playable && <LogView st={st} />}
        </main>

        <aside className="eng-people">
          <h3 className="eng-h">People</h3>
          {sc.people.map((p) => {
            const t = st.trust[p.id] ?? 0
            const known = E.canMeet(st, p)
            return (
              <div key={p.id} className={`eng-person ${meeting?.id === p.id ? 'is-active' : ''} ${known ? '' : 'is-unknown'}`}>
                <span className="eng-av" style={{ background: p.tone }}>{p.initials}</span>
                <div className="eng-pinfo">
                  <b>{p.name}</b>
                  <span className="muted small">{known ? p.role : `${p.role} · not on the panel`}</span>
                  <div className="eng-trust" title={`Trust ${t > 0 ? '+' : ''}${t}`}>
                    <span className="eng-trust-mid" />
                    <span className={`eng-trust-bar ${t < 0 ? 'is-neg' : ''}`} style={{ left: t < 0 ? `${50 + t * 10}%` : '50%', width: `${Math.abs(t) * 10}%` }} />
                  </div>
                </div>
                <button className="eng-meet" disabled={!playable || st.over || st.left === 0 || !!meeting || !known} title={known ? '' : 'You have no reason to meet them yet'} onClick={() => setMeeting(p)}>
                  Meet
                </button>
              </div>
            )
          })}
          <p className="muted small eng-hint">A meeting uses one action. Ask good questions: people only tell you what you earn.</p>
        </aside>
      </div>
    </div>
  )
}

// ── this week's options
function Board0({ sc, st, act }: { sc: Scenario; st: E.State; act: (f: (s: E.State) => E.State) => void }) {
  const visible = sc.projects.filter((p) => p.needs.every((f) => E.knows(st, f)))
  const hidden = sc.projects.length - visible.length
  const none = st.left === 0
  const w = E.words(sc)
  return (
    <div className="eng-week">
      <div className="eng-week-head">
        <h2>Week {st.week}</h2>
        <span className="muted">{none ? 'No actions left this week. End the week when you\'re ready.' : `${st.left} action${st.left === 1 ? '' : 's'} left. Meet someone (right) or pick an action.`}</span>
      </div>
      <div className="eng-grid">
        {!st.shadowed && (
          <Action title={sc.shadow.title} sub={sc.shadow.sub} disabled={none} onClick={() => act((s) => E.shadow(s, sc))} />
        )}
        {sc.waits.filter((w) => E.canAsk(st, w)).map((w) => (
          <Action key={w.id} title={w.action} sub={w.sub[E.isQuick(st, w) ? 0 : 1]} disabled={none} onClick={() => act((s) => E.ask(s, w))} />
        ))}
        <Action title={sc.sponsor.title} sub={sc.sponsor.sub} disabled={none} onClick={() => act((s) => E.updateSponsor(s, sc))} />
      </div>

      <h3 className="eng-h">{w.what}</h3>
      <div className="eng-projects">
        {visible.map((p) => {
          const b = st.builds[p.id]
          const done = E.built(st, p)
          const block = done && !b?.piloted ? E.pilotBlock(st, p) : null
          return (
            <div key={p.id} className={`eng-proj ${b?.piloted ? 'is-live' : ''}`}>
              <div className="eng-proj-top">
                <b>{p.name}</b>
                {b?.piloted ? <span className="eng-tag is-live">{w.live}</span> : done ? <span className="eng-tag">{w.built}</span> : b ? <span className="eng-tag">{w.building}</span> : null}
              </div>
              <p className="muted small">{p.blurb}</p>
              <div className="eng-prog">
                {Array.from({ length: p.build }, (_, i) => <i key={i} className={i < (b?.done ?? 0) ? 'is-on' : ''} />)}
                <span className="muted small">{p.build} week{p.build === 1 ? '' : 's'} to {w.verb}</span>
              </div>
              {!done && <button className="btn-ghost" disabled={none} onClick={() => act((s) => E.build(s, sc, p))}>{w.build} (1 action)</button>}
              {done && !b?.piloted && (
                <div className="eng-proj-btns">
                  <button className="btn-primary" disabled={none || (!!block && block !== 'gate')} onClick={() => act((s) => E.pilot(s, sc, p))}>
                    {w.pilot}
                  </button>
                  {block && <span className="muted small">{E.blockText(sc, p, block)}</span>}
                  {E.canCutCorner(st, sc, p) ? (
                    <button className="link-danger" disabled={none} onClick={() => act((s) => E.pilot(s, sc, p, true))}>
                      {sc.unsafe.label}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          )
        })}
        {hidden > 0 && (
          <div className="eng-proj is-hidden">
            <b>{hidden} more option{hidden === 1 ? '' : 's'}</b>
            <p className="muted small">Other things to {w.verb} appear as you understand the problem better.</p>
          </div>
        )}
      </div>
    </div>
  )
}

function Action({ title, sub, disabled, onClick }: { title: string; sub: string; disabled: boolean; onClick: () => void }) {
  return (
    <button className="eng-action" disabled={disabled} onClick={onClick}>
      <b>{title}</b>
      <span className="muted small">{sub}</span>
      <span className="eng-cost">1 action</span>
    </button>
  )
}

function LogView({ st }: { st: E.State }) {
  const recent = st.log.slice(-6).reverse()
  return (
    <section className="eng-log">
      <h3 className="eng-h">What's happened</h3>
      {recent.map((l, i) => (
        <div key={st.log.length - i} className={`eng-log-row tone-${l.tone ?? 'plain'}`}>
          <span className="muted small">W{l.week}</span> {l.text}
        </div>
      ))}
    </section>
  )
}

// ── multiple choice replies, written by the LLM each turn
function shuffle<T>(xs: T[]): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function Choices({ options, busy, onPick }: { options: string[]; busy: boolean; onPick: (o: string) => void }) {
  if (busy || !options.length) return null
  return (
    <div className="eng-choices">
      {options.map((o, i) => (
        <motion.button key={o} className="eng-choice" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} onClick={() => onPick(o)}>
          {o}
        </motion.button>
      ))}
    </div>
  )
}

// ── a meeting: up to four questions, played by the LLM
const MAX_TURNS = 4
type MeetResult = { revealed: string[]; trust: number; promises: string[]; asked: string[] }

function Meeting({ sc, st, person: p, past, offline, onLeave, onSettings }: { sc: Scenario; st: E.State; person: Person; past: string[]; offline: boolean; onLeave: (r: MeetResult | null) => void; onSettings: () => void }) {
  const [lines, setLines] = useState<Line[]>([])
  const [history, setHistory] = useState<ChatMsg[]>([])
  const [live, setLive] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [options, setOptions] = useState<string[]>([])
  const got = useRef<MeetResult>({ revealed: [], trust: 0, promises: [], asked: [] })
  const abort = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const system = useMemo(() => rolePrompt(sc, p, st, past), [sc, p, st, past])
  const allowed = p.knows.map((k) => k.fact)
  const asked = lines.filter((l) => l.from === 'you').length
  const started = useRef(false)
  const lastSend = useRef<[string, string | null, ChatMsg[]]>([OPENING, null, []])

  const send = async (content: string, shown: string | null, base = history) => {
    lastSend.current = [content, shown, base]
    const msgs: ChatMsg[] = [...base, { role: 'user', content }]
    if (shown && !error) setLines((l) => [...l, { from: 'you', text: shown }])
    setBusy(true)
    setError('')
    setLive('')
    setOptions([])
    abort.current = new AbortController()
    try {
      let text: string, turn: { say: string; revealed: string[]; trust: number; promise: string; options: string[] }
      if (offline) {
        // hand-written reply, after a short pause so it reads like a conversation
        const script = scriptFor(sc, p.id)!
        turn = scriptedTurn(script, shown, (st.trust[p.id] ?? 0) + got.current.trust, new Set([...st.facts, ...got.current.revealed]), new Set(got.current.asked))
        text = turn.say
        await new Promise((r) => setTimeout(r, 500 + Math.min(900, turn.say.length * 6)))
      } else {
        text = await chat(settings.key(), settings.model(), [{ role: 'system', content: system }, ...msgs], (t) => setLive(partialSay(t)), abort.current.signal, true)
        turn = parseRole(text, allowed)
      }
      setHistory([...msgs, { role: 'assistant', content: text }])
      setLines((l) => [...l, { from: 'them', text: turn.say }])
      setOptions(shuffle(turn.options))
      setLive('')
      if (shown) {
        got.current.revealed.push(...turn.revealed)
        got.current.trust += turn.trust
        if (turn.promise) got.current.promises.push(turn.promise)
        got.current.asked.push(offline ? shown : shown.length > 80 ? shown.slice(0, 77) + '…' : shown)
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    send(OPENING, null, [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [lines, live])

  const say = (q: string) => {
    if (!q || busy || asked >= MAX_TURNS) return
    setDraft('')
    send(q, q)
  }
  const submit = () => say(draft.trim())

  return (
    <div className="eng-meeting">
      <div className="eng-meet-head">
        <span className="eng-av is-big" style={{ background: p.tone }}>{p.initials}</span>
        <div>
          <b>{p.name}</b>
          <div className="muted small">{p.role}</div>
        </div>
        <span className="grow" />
        <span className="muted small">{MAX_TURNS - asked} question{MAX_TURNS - asked === 1 ? '' : 's'} left</span>
        <button className="btn-ghost" disabled={busy} onClick={() => onLeave(asked ? got.current : null)}>
          {asked ? 'End meeting' : 'Cancel'}
        </button>
      </div>
      <div className="eng-chat">
        {lines.map((l, i) => (
          <div key={i} className={`eng-say is-${l.from}`}>
            {l.from === 'them' && <span className="eng-av is-sm" style={{ background: p.tone }}>{p.initials}</span>}
            <div className="eng-bubble"><Md text={l.text} /></div>
          </div>
        ))}
        {busy && (
          <div className="eng-say is-them">
            <span className="eng-av is-sm" style={{ background: p.tone }}>{p.initials}</span>
            <div className="eng-bubble">{live ? <Md text={live} /> : <span className="typing">…</span>}</div>
          </div>
        )}
        {error && (
          <div className="assist-err">
            <span>{error}</span>
            <span className="err-actions">
              <button onClick={() => send(...lastSend.current)}>Try again</button>
              <button onClick={onSettings}>Settings</button>
            </span>
          </div>
        )}
        <div ref={end} />
      </div>
      {asked >= MAX_TURNS && !busy ? (
        <div className="eng-meet-over">
          <span className="muted">Time's up: {p.name.split(' ')[0]} has another meeting.</span>
          <button className="btn-primary" onClick={() => onLeave(got.current)}>Leave the meeting</button>
        </div>
      ) : (
        <div className="exam-box">
          <Choices options={options} busy={busy} onPick={say} />
          {offline ? (
            !busy && !options.length && lines.length > 1 && <button className="btn-primary" onClick={() => onLeave(got.current)}>Leave the meeting</button>
          ) : (<>
          <textarea
            rows={options.length ? 1 : 2}
            value={draft}
            placeholder={options.length ? 'Or say something else…' : `Say something to ${p.name.split(' ')[0]}…`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            disabled={busy}
            autoFocus
          />
          <button className="btn-primary" disabled={busy || !draft.trim()} onClick={submit}>Say it</button>
          </>)}
        </div>
      )}
    </div>
  )
}

// ── the board meeting and the debrief
function Board({ sc, st, offline, onRestart, onExit, onSettings }: { sc: Scenario; st: E.State; offline: boolean; onRestart: () => void; onExit: () => void; onSettings: () => void }) {
  const out = useMemo(() => E.score(st, sc), [st, sc])
  const [lines, setLines] = useState<Line[]>([])
  const [history, setHistory] = useState<ChatMsg[]>([])
  const [live, setLive] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [options, setOptions] = useState<string[]>([])
  const started = useRef(false)
  const system = useMemo(() => debriefPrompt(sc, st, out), [sc, st, out])

  const send = async (content: string, shown: boolean) => {
    const msgs: ChatMsg[] = [...history, { role: 'user', content }]
    if (shown) setLines((l) => [...l, { from: 'you', text: content }])
    setBusy(true)
    setError('')
    setOptions([])
    try {
      const text = await chat(settings.key(), settings.model(), [{ role: 'system', content: system }, ...msgs], (t) => setLive(splitOptions(t.replace(/\n[ \t*]*OPT[A-Z]*[^\n]*$/, '')).say))
      const parts = splitOptions(text)
      setHistory([...msgs, { role: 'assistant', content: text }])
      setLines((l) => [...l, { from: 'them', text: parts.say }])
      setOptions(shuffle(parts.options))
      setLive('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (started.current || offline) return
    started.current = true
    send('[Start the debrief.]', false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="eng-board">
      <motion.div className={`eng-outcome is-${out.tier}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="muted small">{E.words(sc).boardTitle} · week {sc.weeks}</div>
        <h2>{out.headline}</h2>
        {out.race && (
          <div className="eng-race">
            {out.race.map((r) => (
              <div key={r.name} className={`eng-race-row ${r.you ? 'is-you' : ''}`}>
                <span>{r.name}</span>
                <span className="eng-race-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${Math.max(2, (r.score / Math.max(...out.race!.map((x) => x.score), 1)) * 100)}%` }} transition={{ duration: 0.8 }} /></span>
                <b>{r.score.toFixed(1)}</b>
              </div>
            ))}
          </div>
        )}
        <div className="eng-metrics">
          {out.metrics.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
        </div>
        {out.footer.length > 1 || sc.pitch ? (
          <ul className={`eng-footer ${sc.pitch && out.footer.length && out.metrics[2][1] !== 'Yes' ? 'is-bad' : ''}`}>
            {out.footer.map((f) => <li key={f}>{f}</li>)}
          </ul>
        ) : (
          <div className="muted small">{out.footer[0]}</div>
        )}
        <div className="eng-proj-btns">
          <button className="btn-primary" onClick={onRestart}>Play again</button>
          <button className="btn-ghost" onClick={onExit}>Back to levels</button>
        </div>
      </motion.div>

      {offline ? <OfflineDebrief sc={sc} st={st} onSettings={onSettings} /> : (
      <div className="eng-meeting is-debrief">
        <div className="eng-meet-head">
          <span className="spark">✦</span>
          <b>Debrief</b>
        </div>
        <div className="eng-chat">
          {lines.map((l, i) => (
            <div key={i} className={`eng-say is-${l.from}`}>
              <div className="eng-bubble"><Md text={l.text} /></div>
            </div>
          ))}
          {busy && <div className="eng-say is-them"><div className="eng-bubble">{live ? <Md text={live} /> : <span className="typing">…</span>}</div></div>}
          {error && (
            <div className="assist-err">
              <span>{error}</span>
              <span className="err-actions"><button onClick={onSettings}>Settings</button></span>
            </div>
          )}
        </div>
        <div className="exam-box">
          <Choices options={options} busy={busy} onPick={(o) => { send(o, true); setDraft('') }} />
          <textarea
            rows={options.length ? 1 : 2}
            value={draft}
            placeholder={options.length ? 'Or reply in your own words…' : 'Reply to your coach…'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && draft.trim() && !busy) {
                e.preventDefault()
                send(draft.trim(), true)
                setDraft('')
              }
            }}
            disabled={busy}
          />
          <button className="btn-primary" disabled={busy || !draft.trim()} onClick={() => { send(draft.trim(), true); setDraft('') }}>Send</button>
        </div>
      </div>
      )}
    </div>
  )
}

// Without a key there's no coach to talk to: show what was really going on, and what you found and missed.
function OfflineDebrief({ sc, st, onSettings }: { sc: Scenario; st: E.State; onSettings: () => void }) {
  const found = sc.facts.filter((f) => st.facts.includes(f.id))
  const missed = sc.facts.filter((f) => !st.facts.includes(f.id))
  return (
    <div className="eng-meeting is-debrief">
      <div className="eng-meet-head">
        <span className="spark">✦</span>
        <b>Debrief</b>
      </div>
      <div className="eng-chat">
        <div className="eng-debrief-block">
          <h4>What was really going on</h4>
          <Md text={sc.truth} />
        </div>
        <div className="eng-debrief-block">
          <h4>What you found out ({found.length} of {sc.facts.length})</h4>
          <ul className="eng-facts">{found.map((f) => <li key={f.id} className="is-found">{f.text}</li>)}</ul>
          {missed.length > 0 && (
            <>
              <h4>What you missed</h4>
              <ul className="eng-facts">{missed.map((f) => <li key={f.id} className="is-missed">{f.text}</li>)}</ul>
            </>
          )}
        </div>
        <div className="eng-debrief-block muted small">
          With an API key, a coach talks this through with you, and the stakeholders respond to whatever you say. <button className="link-btn" onClick={onSettings}>Add a key</button>
        </div>
      </div>
    </div>
  )
}

// ── a bid's last step: write the proposal
function Proposal({ sc, st, onSubmit }: { sc: Scenario; st: E.State; onSubmit: (p: Record<string, string>) => void }) {
  const P = sc.pitch!
  const [pick, setPick] = useState<Record<string, string>>({})
  const shown = sc.projects.filter((p) => st.builds[p.id]?.piloted)
  const ready = P.choices.every((c) => pick[c.id])
  return (
    <div className="eng-week eng-proposal">
      <div className="eng-week-head">
        <h2>Write the proposal</h2>
        <span className="muted">Pick one of each. The panel and the CFO compare it with the other two bids.</span>
      </div>
      {P.choices.map((c) => {
        const opts = E.optionsFor(st, c.options)
        const hidden = c.options.length - opts.length
        return (
          <section key={c.id} className="eng-choice">
            <h3 className="eng-h">{c.label}</h3>
            <div className="eng-opts">
              {opts.map((o) => (
                <button key={o.id} className={`eng-opt ${pick[c.id] === o.id ? 'is-on' : ''}`} onClick={() => setPick((p) => ({ ...p, [c.id]: o.id }))}>
                  <b>{o.label}</b>
                  <span className="muted small">{o.sub}</span>
                </button>
              ))}
              {hidden > 0 && <div className="eng-opt is-hidden"><b>{hidden} more option{hidden === 1 ? '' : 's'}</b><span className="muted small">You didn't find out enough to offer {hidden === 1 ? 'it' : 'them'}.</span></div>}
            </div>
          </section>
        )
      })}
      <section className="eng-choice">
        <h3 className="eng-h">Already shown to the panel</h3>
        <div className="muted small">{shown.length ? shown.map((p) => p.name).join(' · ') : 'Nothing: the panel has only your document to go on.'}</div>
      </section>
      <div className="eng-proj-btns">
        <button className="btn-primary" disabled={!ready} onClick={() => onSubmit(pick)}>Submit the proposal</button>
      </div>
    </div>
  )
}
