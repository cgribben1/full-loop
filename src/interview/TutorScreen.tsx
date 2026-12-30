import { Fragment, useEffect, useRef, useState } from 'react'
import { chat, settings, type ChatMsg } from '../llm/client'
import { GlassLogo } from '../ui/GlassLogo'
import { Md } from '../ui/TutorPanel'
import { tutorPrompt } from './prompt'
import { forget, save, saved, TOPIC } from './topics'

// The Socratic tutor: an open-ended session run by the socratic-tutor skill's method.
// The conversation is saved in the browser, so it picks up where it left off.
type Props = { onExit: () => void }
type Turn = { role: 'user' | 'assistant'; content: string }

const START = (topic: string) => `Tutor me on ${topic}.`
const COMMANDS = ['just tell me']

// paragraphs, "- " lists and ``` blocks (the skill map) on top of the inline renderer
// A reply with several parts (feedback, an explanation, the next question) shows as one bubble per part:
// split on a line of just --- (the prompt asks for it), and always before a new numbered question.
function parts(text: string): string[] {
  const NEW_Q = /^\s*\*\*(?:Question|Next question|Diagnostic question|Review|Surprise review|Final assessment)\b/i
  const out: string[][] = [[]]
  let fenced = false
  for (const line of text.split('\n')) {
    if (line.trim().startsWith('```')) fenced = !fenced
    if (!fenced && /^\s*---+\s*$/.test(line)) { out.push([]); continue }
    if (!fenced && NEW_Q.test(line) && out[out.length - 1].some((l) => l.trim())) out.push([])
    out[out.length - 1].push(line)
  }
  return out.map((p) => p.join('\n').trim()).filter(Boolean)
}

function Rich({ text }: { text: string }) {
  const parts = text.split(/```[a-z]*\n?/)
  return (
    <>
      {parts.map((part, i) =>
        i % 2 ? (
          <pre key={i} className="tutor-map">{part.replace(/\n$/, '')}</pre>
        ) : (
          part
            .split(/\n{2,}/)
            .filter((b) => b.trim())
            .map((block, j) => {
              const lines = block.split('\n').filter((l) => l.trim())
              if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l)))
                return (
                  <ul key={`${i}-${j}`}>
                    {lines.map((l, k) => (
                      <li key={k}>
                        <Md text={l.replace(/^\s*([-*]|\d+\.)\s/, '')} />
                      </li>
                    ))}
                  </ul>
                )
              return (
                <p key={`${i}-${j}`}>
                  {lines.map((l, k) => (
                    <Fragment key={k}>
                      {k > 0 && <br />}
                      <Md text={l.replace(/^#+\s*/, '')} />
                    </Fragment>
                  ))}
                </p>
              )
            })
        ),
      )}
    </>
  )
}

export function TutorScreen({ onExit }: Props) {
  const topic = TOPIC
  const [turns, setTurns] = useState<Turn[]>(() => saved(topic))
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const llm = true

  const send = async (text: string, past: Turn[]) => {
    const next: Turn[] = [...past, { role: 'user', content: text }]
    setTurns(next)
    setDraft('')
    setBusy(true)
    setError('')
    setReply('')
    abort.current = new AbortController()
    try {
      const msgs: ChatMsg[] = [{ role: 'system', content: tutorPrompt(topic) }, ...next]
      const out = await chat(settings.key(), settings.model(), msgs, setReply, abort.current.signal, false, 2500)
      const done: Turn[] = [...next, { role: 'assistant', content: out.trim() }]
      setTurns(done)
      save(topic, done)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setError((e as Error).message)
    } finally {
      setReply('')
      setBusy(false)
    }
  }

  // a new session opens with the tutor's first message
  useEffect(() => {
    if (llm && turns.length === 0) send(START(topic), [])
    return () => abort.current?.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!busy) input.current?.focus()
  }, [busy])
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [turns, reply, error])

  const submit = (text = draft) => {
    const t = text.trim()
    if (t && !busy) send(t, turns)
  }
  const retry = () => {
    const last = turns[turns.length - 1]
    if (last?.role === 'user') send(last.content, turns.slice(0, -1))
  }
  const restart = () => {
    abort.current?.abort()
    forget(topic)
    setTurns([])
    send(START(topic), [])
  }

  return (
    <div className="eng tutor-chat">
      <header className="eng-top">
        <button className="eng-home" onClick={onExit} title="Back to the start">
          <GlassLogo size={28} spin={false} />
        </button>
        <div className="crumbs">
          <b>Socratic tutor</b> <span className="muted">· AI engineering interview prep</span>
        </div>
        <span className="grow" />
        {llm && turns.length > 1 && (
          <button className="btn-ghost tutor-restart" onClick={restart} disabled={busy}>
            Start over
          </button>
        )}
      </header>

      <div className="mock-body">
        {(
          <section className="mock-room">
            <div className="mock-chat">
              {turns
                .filter((t, i) => !(i === 0 && t.role === 'user' && t.content === START(topic)))
                .map((t, i) =>
                  t.role === 'user' ? (
                    <div key={i} className="eng-say is-you">
                      <div className="eng-bubble tutor-rich"><Md text={t.content} /></div>
                    </div>
                  ) : (
                    <div key={i} className="eng-say is-them tutor-parts">
                      {parts(t.content).map((x, j) => <div key={j} className="eng-bubble tutor-rich"><Rich text={x} /></div>)}
                    </div>
                  ),
                )}
              {busy && (
                <div className="eng-say is-them tutor-parts">
                  {reply ? parts(reply).map((x, j) => <div key={j} className="eng-bubble tutor-rich"><Rich text={x} /></div>) : <div className="eng-bubble tutor-rich"><span className="typing">…</span></div>}
                </div>
              )}
              {error && (
                <div className="assist-err">
                  <span>{error}</span>
                  <span className="err-actions">
                    <button onClick={retry}>Try again</button>
                  </span>
                </div>
              )}
              <div ref={end} />
            </div>

            <div className="exam-box mock-box">
              <textarea
                ref={input}
                rows={3}
                value={draft}
                placeholder="Your answer…"
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submit()
                  }
                }}
                disabled={busy}
              />
              <div className="mock-box-row">
                <div className="tutor-cmds">
                  {COMMANDS.map((c) => (
                    <button key={c} disabled={busy} onClick={() => submit(c)}>
                      {c}
                    </button>
                  ))}
                </div>
                <button className="btn-primary" disabled={busy || !draft.trim()} onClick={() => submit()}>
                  Send
                </button>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
