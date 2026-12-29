import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { StageDef } from '../data/stages'
import { fmtRps, type SimResult } from '../sim'
import { GlassLogo } from './GlassLogo'

// ── Scorecard (strip across the top of the canvas)
export function Scorecard({ sim, running, stage }: { sim: SimResult; running: boolean; stage: StageDef }) {
  const fails = sim.checks.filter((c) => !c.pass).length
  return (
    <div className="scorecard">
      <div className="score-head">
        <span className="spark">✦</span>
        <b>Scorecard</b>
        <span className="muted small">
          {stage.inv ? `${fmtRps(stage.inv.perMin)} invoices / min at peak` : `${fmtRps(stage.load)} rps · ${stage.region === 'global' ? 'global' : '1 region'}`}
        </span>
        <span className="grow" />
        {running ? (
          fails ? (
            <span className="score-flag bad">
              <span className="dot" /> {fails} failing
            </span>
          ) : (
            <span className="score-flag good">
              <span className="dot" /> all passing
            </span>
          )
        ) : (
          <span className="muted small">press Run traffic to score</span>
        )}
      </div>
      <div className="score-cells">
        {sim.checks.map((c) => (
          <div key={c.key} className={`score-row ${running ? (c.pass ? 'pass' : 'fail') : ''}`}>
            <div className="score-top">
              <span className="score-label">{c.label}</span>
              <span className="score-target muted mono">{c.target}</span>
            </div>
            <span className="score-val mono">{running ? c.value : '—'}</span>
            <span className="score-bar">
              <motion.span
                className="score-fill"
                animate={{ width: `${(running ? c.ratio : 0) * 100}%` }}
                transition={{ type: 'spring', stiffness: 120, damping: 20 }}
              />
            </span>
          </div>
        ))}
      </div>
      {sim.issues.length > 0 && (
        <div className="score-issues">
          {sim.issues.slice(0, 2).map((i) => (
            <div key={i} className="issue">
              <span className="issue-dot" /> {i}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Top bar with metro-style stage map
export function TopBar(p: {
  levelTitle: string
  traceLabel: string
  onExit: () => void
  stages: StageDef[]
  stageIdx: number
  maxReached: number
  running: boolean
  canTrace: boolean
  traceBlock?: string // why the trace can't run yet
  tracing: boolean
  nudgeRun?: boolean
  onRun: () => void
  onTrace: () => void
  onJump: (i: number) => void
  trafficMode?: 'off' | 'all' | 'one' // set: Trace and Run traffic act as two on/off buttons over the canvas
  onTrafficMode?: (m: 'off' | 'all' | 'one') => void
}) {
  return (
    <div className="topbar">
      <div className="crumbs">
        <button className="logo-glass" onClick={p.onExit} title="Back to levels">
          <GlassLogo size={30} spin={false} />
        </button>
        <button className="crumb-back" onClick={p.onExit}>Levels</button>
        <span className="muted">/</span>
        <b>{p.levelTitle}</b>
      </div>
      <div className="metro">
        {p.stages.map((s, i) => (
          <div key={s.id} className="metro-seg">
            {i > 0 && <span className={`metro-line ${i <= p.maxReached ? 'is-done' : ''}`} />}
            <button
              className={`metro-stop ${i === p.stageIdx ? 'is-current' : i <= p.maxReached ? 'is-done' : ''}`}
              disabled={i > p.maxReached}
              onClick={() => p.onJump(i)}
              title={s.title}
            >
              <span className="metro-dot" />
              <span className="metro-label">{s.short}</span>
            </button>
          </div>
        ))}
      </div>
      <div className="top-actions">
      {p.trafficMode ? (
        <>
          {/* two buttons, each on/off: trace one request, or run all the traffic */}
          <TraceButton {...p} tracing={p.trafficMode === 'one'} onTrace={() => p.onTrafficMode?.(p.trafficMode === 'one' ? 'off' : 'one')} />
          <button
            className={`btn-run ${p.trafficMode === 'all' ? 'is-running' : ''} ${p.nudgeRun && p.trafficMode === 'off' ? 'is-nudge' : ''}`}
            onClick={() => p.onTrafficMode?.(p.trafficMode === 'all' ? 'off' : 'all')}
          >
            {p.trafficMode === 'all' ? (
              <>
                <span className="live-dot" /> Stop traffic
              </>
            ) : (
              <>▶ Run traffic</>
            )}
          </button>
        </>
      ) : <>
      <TraceButton {...p} />
      <button className={`btn-run ${p.running ? 'is-running' : ''} ${p.nudgeRun && !p.running ? 'is-nudge' : ''}`} onClick={p.onRun} disabled={p.tracing}>
        {p.running ? (
          <>
            <span className="live-dot" /> Stop traffic
          </>
        ) : (
          <>▶ Run traffic</>
        )}
      </button>
      </>}
      </div>
    </div>
  )
}

// Trace button: when the design has no path to follow yet, a click explains why instead of doing nothing.
function TraceButton(p: { canTrace: boolean; traceBlock?: string; tracing: boolean; traceLabel: string; onTrace: () => void }) {
  const [why, setWhy] = useState(false)
  useEffect(() => {
    if (!why) return
    const id = setTimeout(() => setWhy(false), 3500)
    return () => clearTimeout(id)
  }, [why])
  return (
    <span className="trace-btn-wrap">
      <button
        className={`btn-trace small ${p.tracing ? 'is-on' : ''} ${p.canTrace ? '' : 'is-blocked'}`}
        onClick={() => (p.canTrace || p.tracing ? p.onTrace() : setWhy(true))}
        title={p.canTrace ? 'Follow one request through your system' : p.traceBlock}
      >
        <span className="trace-ico" /> {p.tracing ? 'Exit trace' : p.traceLabel}
      </button>
      {why && p.traceBlock && <span className="trace-why">{p.traceBlock}</span>}
    </span>
  )
}
