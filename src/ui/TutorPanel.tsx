import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useState, type ReactNode } from 'react'
import type { Option } from '../data/stages'
import type { Msg } from './useTutor'

// Tiny markdown: **bold**, *italic*, `code`
// "Run traffic" in tutor text shows as a small copy of the real button, so it's obvious what to press.
function runChips(text: string, key: number): ReactNode[] {
  return text.split(/(run traffic)/i).map((t, i) =>
    i % 2 ? (
      <span key={`${key}-${i}`} className="run-chip">
        ▶ Run traffic
      </span>
    ) : (
      t
    ),
  )
}

export function Md({ text }: { text: string }) {
  const parts: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(...runChips(text.slice(last, m.index), k++))
    const t = m[0]
    if (t.startsWith('**')) parts.push(<strong key={k++}>{runChips(t.slice(2, -2), k++)}</strong>)
    else if (t.startsWith('`')) parts.push(<code key={k++}>{t.slice(1, -1)}</code>)
    else parts.push(<em key={k++}>{t.slice(1, -1)}</em>)
    last = m.index + t.length
  }
  if (last < text.length) parts.push(...runChips(text.slice(last), k++))
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>
}

type Props = {
  stageTitle: string
  traceLabel: string
  stageNo: number
  messages: Msg[]
  typing: boolean
  options: Option[]
  hintsLeft: number
  finished: boolean
  isLast: boolean
  canTrace: boolean
  tracing: boolean
  onChoose: (o: Option) => void
  onHint: () => void
  onNext: () => void
  onTrace: () => void
  onTest?: () => void // shown on the last stage once it's complete
}

export function AskBox({ onAsk, busy }: { onAsk: (q: string) => void; busy: boolean }) {
  const [q, setQ] = useState('')
  const send = () => {
    if (!q.trim() || busy) return
    onAsk(q.trim())
    setQ('')
  }
  return (
    <form
      className="ask-box"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the tutor anything…" />
      <button type="submit" disabled={!q.trim() || busy} title="Ask">
        ↵
      </button>
    </form>
  )
}

// Only the current step is shown; earlier messages fade away as the conversation moves on.
export function TutorPanel(p: Props) {
  return (
    <section className="tutor">
      <header className="tutor-head">
        <span className="spark">✦</span>
        <span className="tutor-name">Tutor</span>
        <span className="muted small ellipsis">
          Stage {p.stageNo} · {p.stageTitle}
        </span>
        <span className="grow" />
        <button className="hint-btn" disabled={p.hintsLeft <= 0 || p.typing} onClick={p.onHint} title="Get a hint">
          Hint{p.hintsLeft > 0 ? ` · ${p.hintsLeft}` : ''}
        </button>
      </header>

      <div className="tutor-body">
        <AnimatePresence mode="popLayout" initial={false}>
          {p.messages.map((m) => (
            <motion.div
              key={m.id}
              layout
              className={`msg msg-${m.from}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            >
              <Md text={m.text} />
            </motion.div>
          ))}
        </AnimatePresence>
        {p.typing && (
          <div className="thinking">
            <span className="ray-spinner" />
            <span className="shimmer">Thinking</span>
          </div>
        )}

        {!p.typing && p.options.length > 0 && (
          <motion.div className="options" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            {p.options.map((o, i) => (
              <button key={o.label} className="option" onClick={() => p.onChoose(o)}>
                <span className="kbd">{String.fromCharCode(65 + i)}</span>
                {o.label}
              </button>
            ))}
          </motion.div>
        )}

        {!p.typing && p.finished && (
          <motion.div className="stage-done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="stage-done-title">✓ Stage {p.stageNo} complete</div>
            <div className="muted small">Watch one request travel through what you just built.</div>
            <div className="stage-done-actions">
              <button className="btn-trace" disabled={!p.canTrace || p.tracing} onClick={p.onTrace}>
                <span className="trace-ico" /> {p.tracing ? 'Tracing…' : p.traceLabel}
              </button>
              {!p.isLast && (
                <button className="btn-ghost" onClick={p.onNext}>
                  Next stage →
                </button>
              )}
              {p.isLast && p.onTest && (
                <button className="btn-ghost" onClick={p.onTest}>
                  Take the final test →
                </button>
              )}
            </div>
          </motion.div>
        )}
      </div>
    </section>
  )
}
