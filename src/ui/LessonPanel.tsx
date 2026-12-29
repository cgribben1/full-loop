import { motion } from 'motion/react'
import type { Line, ShownOption } from '../llm/useLessonTutor'
import { AskBox, Md } from './TutorPanel'

// The LLM tutor's card: its latest lines, the multiple-choice question it wrote, and a box to ask anything.
type Props = {
  stageNo: number
  stageTitle: string
  beatsTotal: number
  beatsDone: number
  lines: Line[]
  streaming: string | null
  busy: boolean
  error: string | null
  options: ShownOption[]
  stageDone: boolean // tutor says so AND the scorecard passes
  isLast: boolean
  canTrace: boolean
  tracing: boolean
  traceLabel: string
  onChoose: (o: ShownOption) => void
  onAsk: (q: string) => void
  onHint: () => void
  onRetry: () => void
  onNudge: () => void
  onSettings: () => void
  onNext: () => void
  onTrace: () => void
  onTest: () => void
}

// Only the latest tutor message is shown, plus the feedback on a pick if one came after it.
// While the tutor is replying, its new message replaces the old one.
function latest(lines: Line[], replying: boolean): Line[] {
  if (replying) return []
  const t = lines.map((l) => l.from).lastIndexOf('tutor')
  const fb = [...lines].reverse().find((l, i) => (l.from === 'wrong' || l.from === 'right') && lines.length - 1 - i > t)
  return [...(t >= 0 ? [lines[t]] : []), ...(fb ? [fb] : [])]
}

export function LessonPanel(p: Props) {
  const shown = latest(p.lines, p.busy && !!p.streaming)
  return (
    <section className="tutor">
      <header className="tutor-head">
        <span className="spark">✦</span>
        <span className="tutor-name">Tutor</span>
        <span className="muted small ellipsis">
          Stage {p.stageNo} · {p.stageTitle}
        </span>
        <span className="grow" />
        <button className="hint-btn" disabled={p.busy} onClick={p.onHint} title="Get a hint">
          Hint
        </button>
      </header>
      <div className="quiz-progress" title={`${p.beatsDone} of ${p.beatsTotal} ideas covered this stage`}>
        <span style={{ width: `${p.beatsTotal ? (p.beatsDone / p.beatsTotal) * 100 : 0}%` }} />
      </div>

      <div className="tutor-body">
        {shown.map((m) => (
            <motion.div
              key={m.id}
              className={`msg ${m.from === 'tutor' ? 'msg-tutor' : `msg-tutor msg-${m.from}`}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
            >
              <Md text={m.text} />
            </motion.div>
          ))}

        {p.busy &&
          (p.streaming ? (
            <div className="msg msg-tutor">
              <Md text={p.streaming} />
              <span className="caret" />
            </div>
          ) : (
            <div className="thinking">
              <span className="ray-spinner" />
              <span className="shimmer">Thinking</span>
            </div>
          ))}

        {p.error && (
          <div className="assist-err">
            <span>{p.error}</span>
            <span className="err-actions">
              <button onClick={p.onRetry}>Try again</button>
              <button onClick={p.onSettings}>Settings</button>
            </span>
          </div>
        )}

        {!p.busy && p.options.length > 0 && (
          <motion.div className="options" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            {p.options.map((o, i) => (
              <button key={o.label} className={`option ${o.tried ? 'is-wrong is-dim' : ''}`} disabled={o.tried} onClick={() => p.onChoose(o)}>
                <span className="kbd">{o.tried ? '✕' : String.fromCharCode(65 + i)}</span>
                {o.label}
              </button>
            ))}
          </motion.div>
        )}

        {!p.busy && !p.error && !p.stageDone && p.options.length === 0 && (p.lines.length === 0 || p.lines[p.lines.length - 1].from !== 'tutor') && (
          <button className="btn-ghost next-nudge" onClick={p.onNudge}>
            What's next? →
          </button>
        )}

        {!p.busy && p.stageDone && (
          <motion.div className="stage-done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="stage-done-title">✓ Stage {p.stageNo} complete</div>
            <div className="muted small">Watch one request travel through what you just built.</div>
            <div className="stage-done-actions">
              <button className="btn-trace" disabled={!p.canTrace || p.tracing} onClick={p.onTrace}>
                <span className="trace-ico" /> {p.tracing ? 'Tracing…' : p.traceLabel}
              </button>
              <button className="btn-ghost" onClick={p.isLast ? p.onTest : p.onNext}>
                {p.isLast ? 'Take the final test →' : 'Next stage →'}
              </button>
            </div>
          </motion.div>
        )}
      </div>
      <AskBox onAsk={p.onAsk} busy={p.busy} />
    </section>
  )
}
