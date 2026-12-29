import { ViewportPortal, useReactFlow, type Edge } from '@xyflow/react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { Trace } from '../trace'

export const DWELL = 0.55 // share of each step spent at the box (the rest is travel to the next one)
const TRAIL = 9

export function edgeBetween(edges: Edge[], a: string, b: string) {
  const f = edges.find((e) => e.source === a && e.target === b)
  if (f) return { id: f.id, forward: true }
  const r = edges.find((e) => e.source === b && e.target === a)
  return r ? { id: r.id, forward: false } : undefined
}

// Where a scroll position puts the request: resting at stop idx, or travelling into it (t = 0…1 along the line).
export function tracePoint(pos: number, last: number) {
  const p = Math.min(last, Math.max(0, Math.abs(pos - Math.round(pos)) < 0.003 ? Math.round(pos) : pos))
  const base = Math.floor(p)
  const f = p - base
  if (base >= last || f < DWELL) return { idx: base, arrived: true, t: 1 }
  return { idx: base + 1, arrived: false, t: (f - DWELL) / (1 - DWELL) }
}

type Pt = { x: number; y: number }

export function nodeCentre(rf: ReturnType<typeof useReactFlow>, id: string): Pt {
  const n = rf.getInternalNode(id)
  const p = n?.internals.positionAbsolute ?? { x: 0, y: 0 }
  return { x: p.x + (n?.measured.width ?? 236) / 2, y: p.y + (n?.measured.height ?? 100) / 2 + 11 }
}

// A point on the real edge between two stops, t = 0 at `from`, 1 at `to`.
// The request rests at t = 0.5, but if that spot is on top of another part it would look stuck inside it,
// so the middle is moved along the link to the nearest clear spot, and the rest of the line stretches to match.
function rawPoint(rf: ReturnType<typeof useReactFlow>, edges: Edge[], from: string, to: string, t: number): Pt {
  const link = edgeBetween(edges, from, to)
  const path = link ? (document.getElementById(link.id) as SVGPathElement | null) : null
  const len = path?.getTotalLength() ?? 0
  if (path && len) {
    const q = path.getPointAtLength((link!.forward ? t : 1 - t) * len)
    return { x: q.x, y: q.y }
  }
  const a = nodeCentre(rf, from)
  const b = nodeCentre(rf, to)
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

const PAD = 26 // room around a part (the label on the token is wider than the dot)
function onAPart(rf: ReturnType<typeof useReactFlow>, p: Pt, skip: string[]) {
  return rf.getNodes().some((n) => {
    if (n.type !== 'part' || skip.includes(n.id)) return false
    const box = rf.getInternalNode(n.id)
    if (!box) return false
    const { x, y } = box.internals.positionAbsolute
    const w = box.measured.width ?? 96
    const h = box.measured.height ?? 130
    return p.x > x - PAD && p.x < x + w + PAD && p.y > y - PAD && p.y < y + h + PAD
  })
}

const midCache = new Map<string, number>()
function clearMiddle(rf: ReturnType<typeof useReactFlow>, edges: Edge[], from: string, to: string) {
  const a = nodeCentre(rf, from)
  const b = nodeCentre(rf, to)
  const key = `${from}>${to}@${Math.round(a.x)},${Math.round(a.y)},${Math.round(b.x)},${Math.round(b.y)}`
  const hit = midCache.get(key)
  if (hit !== undefined) return hit
  let mid = 0.5
  for (let d = 0; d <= 0.32; d += 0.04) {
    const t = [0.5 + d, 0.5 - d].find((c) => !onAPart(rf, rawPoint(rf, edges, from, to, c), [from, to]))
    if (t !== undefined) {
      mid = t
      break
    }
  }
  midCache.set(key, mid)
  return mid
}

export function pointBetween(rf: ReturnType<typeof useReactFlow>, edges: Edge[], from: string, to: string, t: number): Pt {
  const tt = Math.min(1, Math.max(0, t))
  const m = clearMiddle(rf, edges, from, to)
  const warped = tt <= 0.5 ? (tt / 0.5) * m : m + ((tt - 0.5) / 0.5) * (1 - m)
  return rawPoint(rf, edges, from, to, warped)
}

// The glowing request token, placed by the scroll position (rendered in flow coordinates).
export function TraceToken({ trace, pos, speed, edges }: { trace: Trace; pos: number; speed: number; edges: Edge[] }) {
  const rf = useReactFlow()
  const { idx, arrived, t } = tracePoint(pos, trace.stops.length - 1)
  if (arrived || idx === 0) return null
  const from = trace.stops[idx - 1].node
  const to = trace.stops[idx].node
  // the comet tail stretches with scroll speed, and points back the way it came
  const spread = Math.min(0.05, 0.006 + Math.abs(speed) * 0.4) * Math.sign(speed || 1)
  const pts = Array.from({ length: TRAIL }, (_, k) => pointBetween(rf, edges, from, to, t - k * spread))
  const stop = trace.stops[idx]
  const back = !!stop.back
  const head = pts[0]
  return (
    <ViewportPortal>
      {pts
        .slice(1)
        .reverse()
        .map((p, i, arr) => (
          <div
            key={i}
            className={`tok-trail ${back ? 'is-back' : ''}`}
            style={{ transform: `translate(${p.x}px, ${p.y}px) translate(-50%, -50%) scale(${0.35 + (i / arr.length) * 0.6})`, opacity: 0.15 + (i / arr.length) * 0.55 }}
          />
        ))}
      <div className={`tok ${back ? 'is-back' : ''}`} style={{ transform: `translate(${head.x}px, ${head.y}px)` }}>
        <span className="tok-ring" />
        <span className="tok-core" />
        <span className="tok-label" title={stop.packet}>{stop.packet.length > 26 ? `${stop.packet.slice(0, 24).trimEnd()}…` : stop.packet}</span>
      </div>
    </ViewportPortal>
  )
}

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {dir === 'left' ? <path d="M19 12H5M11 6l-6 6 6 6" /> : <path d="M5 12h14M13 6l6 6-6 6" />}
    </svg>
  )
}

// ← progress → at the bottom centre of the canvas
export function TraceScrubber({ pos, last, onSeek }: { pos: number; last: number; onSeek: (p: number) => void }) {
  const at = Math.round(pos)
  return (
    <motion.div className="trace-scrub" initial={{ opacity: 0, y: 12, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 12, x: '-50%' }}>
      <button className="scrub-btn" onClick={() => onSeek(at - 1)} disabled={at <= 0} title="Previous step (←)" aria-label="Previous step">
        <Arrow dir="left" />
      </button>
      <div className="scrub-track">
        <div className="scrub-fill" style={{ width: `${last ? (Math.min(last, Math.max(0, pos)) / last) * 100 : 0}%` }} />
        {Array.from({ length: last + 1 }, (_, i) => (
          <span key={i} className={`scrub-dot ${i <= pos + 1e-6 ? 'is-done' : ''}`} style={{ left: `${(i / Math.max(1, last)) * 100}%` }} onClick={() => onSeek(i)} />
        ))}
      </div>
      <button className="scrub-btn" onClick={() => onSeek(at + 1)} disabled={at >= last} title="Next step (→)" aria-label="Next step">
        <Arrow dir="right" />
      </button>
    </motion.div>
  )
}

// "One request" traffic mode: one request through the system, stepped through by the player.
// Each step is numbered with a one-line summary; the request travels to the next part and the camera follows it.
const HOP = 1.1 // seconds for the request to cross one whole link
// Progress is counted in hops: u = k − 1 + t while crossing the link into stop k (t = 0…1), so u = k is resting at it.
// Each step rests halfway along its link (u = k − ½), with the request's label in view; step 0 rests at the first part.
const restAt = (k: number) => (k <= 0 ? 0 : k - 0.5)
function posOf(u: number) {
  if (u <= 0) return 0
  const h = Math.ceil(u - 1e-9)
  const t = u - (h - 1)
  return t >= 1 ? h : h - 1 + DWELL + t * (1 - DWELL) // passing a part, the request goes straight through without resting
}
type Pick = { label: string; trace: Trace | null; why?: string }
export function StepToken({ traces, edges }: { traces: Pick[]; edges: Edge[] }) {
  const [which, setWhich] = useState(0)
  const trace = traces[which]?.trace ?? traces[0].trace!
  const last = trace.stops.length - 1
  const [step, setStep] = useState(0)
  const [u, setU] = useState(0)
  useEffect(() => {
    setStep(0)
    setU(0)
  }, [trace])
  // glide towards the step's resting point
  useEffect(() => {
    let raf = 0
    let prev = performance.now()
    const goal = restAt(step)
    const tick = (now: number) => {
      const dt = (now - prev) / 1000
      prev = now
      let done = false
      setU((x) => {
        const next = Math.min(goal, x + dt / HOP)
        if (next >= goal) done = true
        return next
      })
      if (!done) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [step])
  const go = (to: number) => {
    const t = Math.max(0, Math.min(last, to))
    if (t < step) setU(restAt(t)) // going back jumps
    setStep(t)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea')) return
      if (e.key === 'ArrowRight') go(step >= last ? 0 : step + 1)
      if (e.key === 'ArrowLeft') go(step - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const pos = posOf(u)
  const { idx, arrived } = tracePoint(pos, last)
  const here = arrived ? trace.stops[idx]?.node : undefined
  // the camera follows: it glides to where the step rests (halfway along the link), and back to the whole system when the mode ends
  const rf = useReactFlow()
  useEffect(() => {
    const to = trace.stops[step]?.node
    if (!to) return
    const c = step === 0 ? nodeCentre(rf, to) : pointBetween(rf, edges, trace.stops[step - 1].node, to, 0.5)
    const zoom = Math.max(rf.getZoom(), 1)
    rf.setCenter(c.x, c.y - 30 / zoom, { zoom, duration: HOP * 500 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, trace, rf])
  useEffect(() => () => void rf.fitView({ duration: 600, padding: 0.15 }), [rf])

  const s = trace.stops[step]
  return (
    <>
      {here && <style>{`.react-flow__node[data-id="${here}"] .pnode-card { box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.28), 0 8px 22px rgba(59, 130, 246, 0.25); transition: box-shadow .25s; }`}</style>}
      <TraceToken trace={trace} pos={pos} speed={0.012} edges={edges} />
      {traces.length > 1 && (
        <div className="step-pick nodrag nopan" role="radiogroup" aria-label="What to follow">
          {traces.map((t, i) => (
            <button key={t.label} role="radio" aria-checked={which === i} className={`ts-opt ${which === i ? 'is-on' : ''} ${t.trace ? '' : 'is-blocked'}`} title={t.trace ? `Follow ${t.label.toLowerCase()}` : t.why} disabled={!t.trace} onClick={() => setWhich(i)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="step-card nodrag nopan">
        <button className="scrub-btn" onClick={() => go(step - 1)} disabled={step <= 0} aria-label="Previous step" title="Previous step (←)">
          <Arrow dir="left" />
        </button>
        <motion.div key={step} className="step-body" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
          <span className="step-num">{step + 1}<i>/{last + 1}</i></span>
          <span className="step-text">{s ? stepLine(s) : ''}</span>
        </motion.div>
        <button className="scrub-btn" onClick={() => go(step >= last ? 0 : step + 1)} aria-label={step >= last ? 'Start again' : 'Next step'} title={step >= last ? 'Start again' : 'Next step (→)'}>
          {step >= last ? <span className="step-again">↻</span> : <Arrow dir="right" />}
        </button>
      </div>
    </>
  )
}

// one short sentence per step: the stop's own summary, else the first sentence of its description
function stepLine(s: Trace['stops'][number]) {
  if (s.say) return s.say
  const first = s.body.split(/(?<=\.)\s/)[0]
  return first.length > 90 ? first.slice(0, 88) + '…' : first
}
