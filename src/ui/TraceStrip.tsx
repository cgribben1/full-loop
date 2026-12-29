import { useEffect, useRef, useState } from 'react'
import { CATEGORY_META, type PartDef } from '../data/components'
import type { TraceView } from '../game'
import type { PartNode } from '../sim'
import type { Trace, Verdict } from '../trace'
import { PartIcon } from './PartIcon'
import { tracePoint } from './TraceLayer'
import { Scene } from './TraceScenes'

// Trace mode as one straight row: every stop the request makes is its own card, already open,
// in the order it happens. Scrolling slides the row along and the request travels card to card.

const CARD_W = 264
const GAP = 120
const STEP = CARD_W + GAP
const VERDICT_W = 340
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

export function TraceStrip({ trace, verdict, pos, nodes, parts, onSeek }: { trace: Trace; verdict: Verdict; pos: number; nodes: PartNode[]; parts: Record<string, PartDef>; onSeek: (p: number) => void }) {
  const n = trace.stops.length
  const last = n // the verdict card comes after the last stop
  const { idx, arrived, t } = tracePoint(pos, last)
  const e = ease(t)
  const camX = arrived ? idx * STEP : (idx - 1 + e) * STEP
  const partOf = (nodeId: string) => parts[nodes.find((n) => n.id === nodeId)?.data.partId ?? '']

  // replay a card's animation each time the request arrives at it
  const [plays, setPlays] = useState<number[]>(() => trace.stops.map(() => 0))
  const lastActive = useRef(-1)
  const active = arrived ? idx : -1
  useEffect(() => {
    if (active >= 0 && active !== lastActive.current) setPlays((p) => p.map((n, i) => (i === active ? n + 1 : n)))
    lastActive.current = active
  }, [active])

  const travelling = !arrived && idx > 0
  const tokStop = trace.stops[idx] as (typeof trace.stops)[number] | undefined

  return (
    <div className="tstrip">
      <div className="tstrip-zoom">
      <div className="tstrip-track" style={{ transform: `translate(${-camX - CARD_W / 2}px, -50%)` }}>
        {trace.stops.map((s, i) => {
          if (i === 0) return null
          const passed = i < idx || (i === idx && arrived)
          return (
            <div key={`c${i}`} className={`tconn ${s.back ? 'is-back' : ''} ${passed ? 'is-passed' : ''}`} style={{ left: (i - 1) * STEP + CARD_W, width: GAP }}>
              <i />
              <span className="tconn-label">{s.packet}</span>
            </div>
          )
        })}
        {trace.stops.map((s, i) => {
          const part = partOf(s.node)
          if (!part) return null
          const meta = CATEGORY_META[part.category]
          const state = i === active ? 'is-active' : i < idx || (i === idx && arrived) ? 'is-done' : 'is-next'
          const view: TraceView = { trace, idx: i, arrived: true, stop: s, elapsed: 0, pathNodes: new Set(), pathEdges: new Set(), doneEdges: new Set() }
          return (
            <div key={i} className={`tcard ${state}`} style={{ left: i * STEP }} onClick={() => onSeek(i)}>
              <div className="tcard-step">{i + 1}</div>
              <div className={`tcard-box fill-${meta.tone}`}>
                <div className="tcard-head">
                  <span className="tcard-ico"><PartIcon icon={part.icon} tone={meta.tone} size={15} /></span>
                  <b>{s.title}</b>
                  {s.ms > 0 && <em className={verdict.hot[s.node] && !s.back ? 'is-hot' : ''}>{s.ms < 10 ? s.ms.toFixed(s.ms % 1 ? 1 : 0) : Math.round(s.ms).toLocaleString('en-GB')} ms</em>}
                </div>
                {verdict.hot[s.node] && !s.back && (
                  <div className="tcard-hot">Over capacity ({Math.round(verdict.hot[s.node] * 100)}%): at full traffic, requests queue or fail here</div>
                )}
                <div className="tcard-scene" key={`${i}-${plays[i] ?? 0}`}>
                  <Scene t={view} part={part} />
                </div>
              </div>
              <p className="tcard-cap">{s.body}</p>
            </div>
          )
        })}
        <div className={`tconn is-verdict ${idx >= n && arrived ? 'is-passed' : ''}`} style={{ left: (n - 1) * STEP + CARD_W, width: GAP }}>
          <i />
          <span className="tconn-label">result</span>
        </div>
        <div className={`tcard tverdict ${active === n ? 'is-active' : 'is-next'} ${verdict.pass ? 'is-pass' : 'is-fail'}`} style={{ left: n * STEP - (VERDICT_W - CARD_W) / 2, width: VERDICT_W }} onClick={() => onSeek(n)}>
          <div className="tcard-step">{verdict.pass ? '✓' : '!'}</div>
          <div className="tverdict-box">
            <div className="tverdict-head">{verdict.pass ? `✓ This design passes ${verdict.stage}` : `✕ This design doesn't pass ${verdict.stage} yet`}</div>
            {verdict.fails.length > 0 && (
              <ul className="tverdict-list">
                {verdict.fails.map((f) => (
                  <li key={f.label}>
                    <b>{f.label}</b> <span className="tv-num">{f.value}</span> <span className="tv-target">target {f.target}</span>
                    {f.why && <p>{f.why}</p>}
                  </li>
                ))}
              </ul>
            )}
            {verdict.pass && <p className="tverdict-ok">Every target on the scorecard is met at full traffic.</p>}
            {verdict.unused.length > 0 && (
              <div className="tverdict-unused">
                <span>Not used by this request</span>
                {verdict.unused.map((u, i) => (
                  <p key={i}><b>{u.name}</b> {u.why}</p>
                ))}
              </div>
            )}
          </div>
        </div>
        {travelling && tokStop && (
          <div className={`ttok ${tokStop.back ? 'is-back' : ''}`} style={{ left: (idx - 1) * STEP + CARD_W + e * GAP }}>
            <span className="tok-ring" />
            <span className="tok-core" />
          </div>
        )}
      </div>
      </div>
    </div>
  )
}

