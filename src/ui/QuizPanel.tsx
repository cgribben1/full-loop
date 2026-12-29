import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import type { QuizQ } from '../levels/types'
import { Md } from './TutorPanel'

// End-of-level test: multiple choice, with the reason after each answer.
type Props = {
  quiz: QuizQ[]
  levelTitle: string
  traceLabel: string
  canTrace: boolean
  onTrace: () => void
  onBack: () => void
  onExit: () => void
}

const shuffle = <T,>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x)

export function QuizPanel(p: Props) {
  const order = useMemo(() => p.quiz.map((q) => shuffle(q.options.map((label, i) => ({ label, right: i === q.answer })))), [p.quiz])
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  const done = i >= p.quiz.length
  const q = p.quiz[i]

  const pick = (k: number) => {
    if (picked !== null) return
    setPicked(k)
    const opt = order[i][k]
    if (opt.right) setScore((s) => s + 1)
  }
  const next = () => {
    setPicked(null)
    setI(i + 1)
  }

  return (
    <section className="tutor is-test">
      <header className="tutor-head">
        <span className="spark">✦</span>
        <span className="tutor-name">Final test</span>
        <span className="muted small ellipsis">{done ? p.levelTitle : `Question ${i + 1} of ${p.quiz.length}`}</span>
        <span className="grow" />
        <button className="hint-btn" onClick={p.onBack} title="Back to the tutor">
          Back
        </button>
      </header>
      <div className="quiz-progress">
        <span style={{ width: `${(Math.min(i + (picked !== null ? 1 : 0), p.quiz.length) / p.quiz.length) * 100}%` }} />
      </div>

      <div className="tutor-body">
        {done ? (
          <motion.div className="stage-done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="stage-done-title">
              ✓ Test complete · {score}/{p.quiz.length}
            </div>
            <div className="muted small">{score === p.quiz.length ? 'Full marks. You know why every part is there.' : score >= p.quiz.length - 1 ? 'Nearly perfect. Worth one more look at the one you missed.' : 'Worth replaying a stage or two and tracing a request.'}</div>
            <div className="stage-done-actions">
              <button className="btn-trace" disabled={!p.canTrace} onClick={p.onTrace}>
                <span className="trace-ico" /> {p.traceLabel}
              </button>
              <button className="btn-primary" onClick={p.onExit}>
                Finish level →
              </button>
            </div>
          </motion.div>
        ) : (
          <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
            <div className="msg msg-tutor">
              <Md text={q.q} />
            </div>
            <div className="options">
              {order[i].map((o, k) => {
                const state = picked === null ? '' : o.right ? 'is-right' : picked === k ? 'is-wrong' : 'is-dim'
                return (
                  <button key={o.label} className={`option ${state}`} disabled={picked !== null} onClick={() => pick(k)}>
                    <span className="kbd">{picked !== null && o.right ? '✓' : picked === k ? '✕' : String.fromCharCode(65 + k)}</span>
                    {o.label}
                  </button>
                )
              })}
            </div>
            {picked !== null && (
              <>
                <div className="msg msg-tutor quiz-why">
                  <Md text={(order[i][picked].right ? '**Right.** ' : '**Not quite.** ') + q.why} />
                </div>
                <button className="btn-primary quiz-next" onClick={next}>
                  {i === p.quiz.length - 1 ? 'See score' : 'Next question →'}
                </button>
              </>
            )}
          </motion.div>
        )}
      </div>
    </section>
  )
}
