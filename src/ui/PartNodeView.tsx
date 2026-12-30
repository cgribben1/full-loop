import { IoAnim } from './IoAnim'
import { Handle, NodeToolbar, Position, type NodeProps } from '@xyflow/react'
import { motion } from 'motion/react'
import { memo, useState } from 'react'
import { CATEGORY_META, type PartDef } from '../data/components'
import { useGame, type TraceView } from '../game'
import { fmtInt, fmtRps, type NodeStat, type PartNode } from '../sim'
import { PartIcon } from './PartIcon'
import { MAX_ROWS, SHAPE } from './shapes'
import { Scene } from './TraceScenes'

function PartNodeViewInner({ id, data, dragging }: NodeProps<PartNode>) {
  const { sim, running, trace, inspected, updateNode, removeNode, parts, ioTrace, animatedIo } = useGame()
  const part = parts[data.partId]
  if (!part) return null
  const meta = CATEGORY_META[part.category]
  const stat = sim.nodes[id]
  const live = running && !trace && stat
  const status = live ? stat.status : 'idle'
  const isClient = part.category === 'client'
  const shape = SHAPE[part.category]
  // copies shown as rows: server instances, or a database's primary plus its read replicas
  const copies = part.scalable === 'instances' ? data.instances : part.scalable === 'replicas' ? 1 + data.replicas : 1
  const rowLabel = (i: number) => (part.scalable === 'replicas' ? (i === 0 ? 'primary' : `replica ${i}`) : String(i + 1))
  const showCap = live && !isClient && stat.util > 0
  const rows = Math.min(MAX_ROWS, copies)

  const onPath = trace?.pathNodes.has(id)
  const isCurrent = trace?.stop.node === id
  const visited = trace && trace.trace.stops.slice(0, trace.idx + (trace.arrived ? 1 : 0)).some((s) => s.node === id)
  const showScene = !!isCurrent && !!trace?.arrived
  const traceCls = trace ? (isCurrent ? `trace-current ${showScene ? 'is-here' : ''}` : onPath ? (visited ? 'trace-visited' : 'trace-path') : 'trace-dim') : ''

  const cost = sim.costs?.[id] ?? 0
  return (
    <div className={`pnode shape-${shape} ${showCap ? 'has-cap' : ''} ${live ? 'is-live' : ''} ${copies > 1 ? 'is-split' : ''} status-${status} ${(inspected === id || dragging) && !trace ? 'is-selected' : ''} ${traceCls}`}>
      <span className={`tag tone-${meta.tone}`}>{meta.tag}</span>
      {showCap && (
        // share of capacity in use, above the part
        <div className={`cap ${stat.util > 1 ? 'bad' : stat.util > 0.8 ? 'warn' : ''}`}>
          <span className="cap-track">
            <i style={{ width: `${Math.min(100, stat.util * 100)}%` }} />
          </span>
          <b>{Math.round(stat.util * 100)}%</b>
        </div>
      )}
      <div className={`pnode-card fill-${meta.tone}`}>
        {/* drop anywhere on a part to connect to it (only catches the pointer while a connection is being dragged) */}
        <Handle type="target" position={Position.Left} className="h-drop" />
        {/* a dot on each side to drag a connection from (links are stored in the direction requests travel either way) */}
        <Handle type="source" position={Position.Right} className="h-out" title="Drag onto another part to connect" />
        <Handle type="source" position={Position.Left} id="left" className="h-out h-out-left" title="Drag onto another part to connect" />
        {!trace && <span className="spawn-ring" />}
        {isCurrent && trace?.arrived && <span key={trace.idx} className="arrive-ring" />}
        {visited && !isCurrent ? (
          <span className="visited-tick">✓</span>
        ) : (
          !trace && (
            <button
              className="pnode-x nodrag"
              title="Remove"
              onClick={(e) => {
                e.stopPropagation()
                removeNode(id)
              }}
            >
              ×
            </button>
          )
        )}

        {showScene && trace ? (
          <>
            <div className="pnode-head">
              <span className="pnode-icon">
                <PartIcon icon={part.icon} tone={meta.tone} size={16} />
              </span>
              <div className="pnode-title">{part.name}</div>
            </div>
            <Scene t={trace} part={part} />
          </>
        ) : (
          copies > 1 ? (
            // one row per copy, so connections can fan out to each
            <div className="inst-rows">
              {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="inst-row">
                  <PartIcon icon={part.icon} tone={meta.tone} size={11} color="#fff" />
                  {i === rows - 1 && copies > rows ? <span>+{copies - rows + 1}</span> : <span>{rowLabel(i)}</span>}
                </div>
              ))}
            </div>
          ) : (
            <PartIcon icon={part.icon} tone={meta.tone} size={shape === 'square' ? 38 : 30} color="#fff" />
          )
        )}
      </div>
      {!showScene && (
          <div className="pnode-label">
            <div className="pnode-title">{part.name}</div>
            {live ? (
              // latency and cost on one line; the rate is already on the connections
              (stat.latency > 0 || cost > 0) && (
                <div className="pnode-live">
                  {stat.latency > 0 && (
                    <span className={stat.util > 1 ? 'bad' : stat.util > 0.8 ? 'warn' : ''}>
                      <b>{stat.latency < 10 ? stat.latency.toFixed(1) : Math.round(stat.latency)}</b> ms
                    </span>
                  )}
                  {stat.latency > 0 && cost > 0 && ' · '}
                  {cost > 0 && <span>${fmtInt(cost)}/mo</span>}
                </div>
              )
            ) : (
              <>
                <div className="pnode-vendor">{part.vendor}</div>
                {cost > 0 && <div className="pnode-cost">${fmtInt(cost)}/mo</div>}
              </>
            )}
          </div>
      )}
      {part.scalable && !trace && (
        <div className="pnode-count nodrag" title={part.scalable === 'instances' ? 'How many copies of this server run' : 'Read-only copies of the database'}>
          <span>{part.scalable === 'instances' ? 'Instances' : 'Replicas'}</span>
          <div className="stepper">
            {(
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (part.scalable === 'instances') updateNode(id, { instances: Math.max(1, data.instances - 1) })
                else updateNode(id, { replicas: Math.max(0, data.replicas - 1) })
              }}
            >
              −
            </button>
            )}
            <b>{part.scalable === 'instances' ? data.instances : data.replicas}</b>
            {(
            <button
              onClick={(e) => {
                e.stopPropagation()
                if (part.scalable === 'instances') updateNode(id, { instances: Math.min(40, data.instances + 1) })
                else updateNode(id, { replicas: Math.min(5, data.replicas + 1) })
              }}
            >
              +
            </button>
            )}
          </div>
        </div>
      )}
      {/* inspector bubble */}
      <NodeToolbar className="side-pop" isVisible={inspected === id && !dragging && !trace} position={Position.Right} offset={18}>
        {animatedIo ? <IoAnim id={id} part={part} trace={ioTrace} /> : <Inspector part={part} stat={live ? stat : undefined} />}
      </NodeToolbar>

      {/* trace callout */}
      <NodeToolbar isVisible={!!isCurrent && !!trace?.arrived} position={Position.Bottom} offset={14}>
        {trace && isCurrent && <Callout t={trace} />}
      </NodeToolbar>
    </div>
  )
}

export const PartNodeView = memo(PartNodeViewInner)

// ── click-to-inspect bubble
function Inspector({ part, stat }: { part: PartDef; stat?: NodeStat }) {
  const [tab, setTab] = useState<'input' | 'output'>('input')
  const table = part.io[tab]
  return (
    <motion.div className="bubble inspector-bubble nodrag nowheel" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
      <span className="bubble-arrow" />
      <div className="bubble-head">
        <div className="bubble-title">
          <b>What goes in and out</b>
          <span className="muted small">{part.blurb}</span>
        </div>
        <div className="seg">
          <button className={tab === 'input' ? 'on' : ''} onClick={() => setTab('input')}>
            Input
          </button>
          <button className={tab === 'output' ? 'on' : ''} onClick={() => setTab('output')}>
            Output
          </button>
        </div>
      </div>
      {stat && (
        <div className="insp-stats">
          <span>
            <b>{fmtRps(stat.rps)}</b> rps
          </span>
          {stat.util > 0 && (
            <span className={stat.util > 1 ? 'bad' : stat.util > 0.8 ? 'warn' : ''}>
              <b>{Math.round(stat.util * 100)}%</b> of capacity
            </span>
          )}
          {stat.latency > 0 && (
            <span>
              <b>{stat.latency < 10 ? stat.latency.toFixed(1) : Math.round(stat.latency)} ms</b> each
            </span>
          )}
          {stat.detail && <span className="muted">{stat.detail}</span>}
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {table.cols.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r, i) => (
              <motion.tr key={`${tab}-${i}`} initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                {r.map((cell, j) => (
                  <td key={j} className={cellClass(cell)} title={cell}>
                    {cell}
                  </td>
                ))}
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  )
}

function cellClass(cell: string) {
  if (cell === 'HIT' || cell === 'healthy' || cell === 'OK' || cell === 'ok') return 'cell-good'
  if (cell === 'MISS') return 'cell-warn'
  if (/^(GET|POST|PUT|SET|SELECT|INSERT|GetItem|PutItem|3\d\d|2\d\d)/.test(cell)) return 'mono cell-code'
  return 'mono'
}

// ── trace callout attached to the current hop

function Callout({ t }: { t: TraceView }) {
  const s = t.stop
  return (
    <motion.div
      key={t.idx}
      className={`bubble callout ${s.back ? 'is-back' : ''}`}
      initial={{ opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 380, damping: 28 }}
    >
      <span className="bubble-arrow" />
      <div className="callout-body">{t.stop.body}</div>
    </motion.div>
  )
}
