import { motion } from 'motion/react'
import { useState } from 'react'
import { CATEGORY_META, type PartDef } from '../data/components'
import type { TraceView } from '../game'
import type { Trace } from '../trace'
import { PartIcon } from './PartIcon'
import { Scene } from './TraceScenes'

// Click-to-inspect, animated: instead of static input/output tables, the part plays what it does.
// When the system can already answer a request, it's this part's step of that request (the trace animation);
// before that, a simple in → work → out using the part's example input and output.

export function IoAnim({ id, part, trace }: { id: string; part: PartDef; trace?: Trace | null }) {
  const [play, setPlay] = useState(0)
  const idx = trace ? trace.stops.findIndex((s) => s.node === id && !s.back) : -1
  const stop = idx >= 0 ? trace!.stops[idx] : undefined
  const view: TraceView | null = stop ? { trace: trace!, idx, arrived: true, stop, elapsed: 0, pathNodes: new Set(), pathEdges: new Set(), doneEdges: new Set() } : null
  const input = stop?.packet || firstRow(part.io.input)
  const output = stop?.out || firstRow(part.io.output)

  return (
    <motion.div className="bubble io-bubble nodrag nowheel" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <span className="bubble-arrow" />
      <div className="io-head">
        <div>
          <b>{stop ? stop.title : part.name}</b>
          <span className="muted small">{stop ? stop.body : part.blurb}</span>
        </div>
        <button className="io-replay" title="Play again" onClick={() => setPlay((p) => p + 1)}>
          ↻
        </button>
      </div>
      <div className="io-stage" key={play}>
        {view ? <Scene t={view} part={part} /> : <Generic part={part} input={input} output={output} />}
      </div>
      {!view && <div className="io-note muted small">Connect it into the system to see it handle a real question.</div>}
    </motion.div>
  )
}

function firstRow(t: PartDef['io']['input']) {
  const r = t.rows[0]
  if (!r) return ''
  const v = [...r].sort((a, b) => b.length - a.length)[0].split('\n')[0] // the most telling cell
  return v.length > 46 ? v.slice(0, 44) + '…' : v
}

// in → work → out, for a part that isn't wired up yet
function Generic({ part, input, output }: { part: PartDef; input: string; output: string }) {
  const tone = CATEGORY_META[part.category].tone
  return (
    <div className="io-gen">
      <motion.span className="io-pill" initial={{ x: -90, opacity: 0 }} animate={{ x: [-90, 0, 0, 40], opacity: [0, 1, 1, 0] }} transition={{ duration: 1.6, times: [0, 0.35, 0.75, 1] }}>
        {input || 'request'}
      </motion.span>
      <motion.span className={`io-box fill-${tone}`} animate={{ scale: [1, 1, 1.08, 1, 1] }} transition={{ duration: 2.2, times: [0, 0.6, 0.72, 0.84, 1] }}>
        <PartIcon icon={part.icon} tone={tone} size={22} />
        <motion.i className="io-dots" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: 1.2, delay: 1, times: [0, 0.2, 0.8, 1] }}>
          working…
        </motion.i>
      </motion.span>
      <motion.span className="io-pill is-out" initial={{ x: -40, opacity: 0 }} animate={{ x: [-40, 0], opacity: [0, 1] }} transition={{ duration: 0.6, delay: 2.2 }}>
        {output || 'reply'}
      </motion.span>
    </div>
  )
}
