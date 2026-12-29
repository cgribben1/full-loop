import { Fragment, useEffect, useRef, useState } from 'react'
import { chat, settings, type ChatMsg } from '../llm/client'
import { GlassLogo } from '../ui/GlassLogo'
import { Md } from '../ui/TutorPanel'
import { tutorPrompt } from './prompt'
import { forget, save, saved, TOPIC } from './topics'

// The Socratic tutor: an open-ended session run by the socratic-tutor skill's method.
// The conversation is saved in the browser, so it picks up where it left off.
type Props = { onExit: () => void; onSettings: () => void }
type Turn = { role: 'user' | 'assistant'; content: string }

const START = (topic: string) => `Tutor me on ${topic}.`
const COMMANDS = ['just tell me']

// paragraphs, "- " lists and ``` blocks (the skill map) on top of the inline renderer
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

export function TutorScreen({ onExit, onSettings }: Props) {
  const topic = TOPIC
  const [turns, setTurns] = useState<Turn[]>(() => saved(topic))
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const end = useRef<HTMLDivElement>(null)
  const llm = settings.mode() === 'llm' && !!settings.key()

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
        {!llm ? (
          <section className="eng-card mock-nokey">
            <h3>Needs an API key</h3>
            <p>The Socratic tutor is a live LLM: it reads your answers and decides what to ask next, so it can't run on a script. Add a key from any supported provider. It stays in your browser.</p>
            <button className="btn-primary" onClick={onSettings}>
              Add an API key
            </button>
          </section>
        ) : (
          <section className="mock-room">
            <div className="mock-chat">
              {turns
                .filter((t, i) => !(i === 0 && t.role === 'user' && t.content === START(topic)))
                .map((t, i) => (
                  <div key={i} className={`eng-say ${t.role === 'user' ? 'is-you' : 'is-them'}`}>
                    <div className="eng-bubble tutor-rich">{t.role === 'user' ? <Md text={t.content} /> : <Rich text={t.content} />}</div>
                  </div>
                ))}
              {busy && (
                <div className="eng-say is-them">
                  <div className="eng-bubble tutor-rich">{reply ? <Rich text={reply} /> : <span className="typing">…</span>}</div>
                </div>
              )}
              {error && (
                <div className="assist-err">
                  <span>{error}</span>
                  <span className="err-actions">
                    <button onClick={retry}>Try again</button>
                    <button onClick={onSettings}>Settings</button>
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
