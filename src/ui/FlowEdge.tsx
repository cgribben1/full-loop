import { BaseEdge, EdgeLabelRenderer, getBezierPath, Position, useInternalNode, useNodesData, type EdgeProps } from '@xyflow/react'
import { useGame } from '../game'
import { fmtRps, type PartNode } from '../sim'
import { PacketStream } from './PacketStream'
import { rowOffsets } from './shapes'

// Requests travel along the edge and replies travel back on a lane just beside it; overloaded target → red.
// Queue events are fire-and-forget, so they get no replies. During a trace, traffic hides and the request's path lights up instead.
// Dot rate comes in three calm levels rather than being strictly proportional, so busy links don't look frantic.
function dotsPerSecond(rps: number) {
  return rps < 500 ? 0.35 : rps < 5_000 ? 2 : 6 // a trickle, a steady flow, a stream
}
const DUR = 1.8 // seconds for a dot to cross a connection

export function FlowEdge(raw: EdgeProps) {
  const { id, selected } = raw
  const { sim, running, trace, removeEdge, parts, layered, oneReq } = useGame()
  // In a layered layout the layers run left to right: links between layers go side to side,
  // and links within one layer (one column) leave the bottom (or top) of a part and enter the next from above (or below).
  const sN = useInternalNode(raw.source)
  const tN = useInternalNode(raw.target)
  let props = raw
  let vertical = false
  if (layered && sN && tN) {
    const box = (n: typeof sN) => {
      const p = n.internals.positionAbsolute
      const w = n.measured.width ?? 96
      return { cx: p.x + w / 2, w, top: p.y, bottom: p.y + (n.measured.height ?? 160) }
    }
    const a = box(sN)
    const b = box(tN)
    if (Math.abs(a.cx - b.cx) < 40) {
      vertical = true
      const down = b.top > a.top
      props = {
        ...raw,
        sourceX: a.cx,
        sourceY: down ? a.bottom : a.top,
        sourcePosition: down ? Position.Bottom : Position.Top,
        targetX: b.cx,
        targetY: down ? b.top : b.bottom,
        targetPosition: down ? Position.Top : Position.Bottom,
      }
    } else if (b.cx < a.cx) {
      // target in a layer to the left: leave from the left side, arrive on the right
      props = { ...raw, sourceX: a.cx - a.w / 2, sourceY: raw.sourceY, sourcePosition: Position.Left, targetX: b.cx + b.w / 2, targetY: raw.targetY, targetPosition: Position.Right }
    }
  }
  const [path, lx, ly] = getBezierPath(props)
  const stat = sim.edges[id]
  const live = running && !trace && !oneReq && stat && stat.rps > 0.01
  const colour = !live ? '' : stat.hot ? 'var(--red)' : 'var(--blue)'
  const traceCls = trace ? (trace.doneEdges.has(id) ? 'trace-done' : trace.pathEdges.has(id) ? 'trace-path' : 'trace-dim') : ''

  // One-to-many: a load balancer fans out to every instance of what it feeds, and each instance of a scaled part
  // sends its own line onward. Anything else feeding a scaled part only reaches its first instance.
  const [src, tgt] = useNodesData<PartNode>([props.source, props.target])
  const scal = (n?: { data: PartNode['data'] }) => (n ? parts[n.data.partId]?.scalable : undefined)
  const copies = (n?: { data: PartNode['data'] }) => (!n ? 1 : scal(n) === 'instances' ? n.data.instances : scal(n) === 'replicas' ? 1 + n.data.replicas : 1)
  const fromLb = src && parts[src.data.partId]?.category === 'lb'
  // reads spread across a database's primary and replicas; a load balancer spreads across server instances
  const spreads = fromLb || scal(tgt) === 'replicas'
  const srcRows = scal(src) === 'instances' && copies(src) > 1 ? rowOffsets(copies(src)) : [0]
  const tgtRows = copies(tgt) > 1 ? (spreads ? rowOffsets(copies(tgt)) : [rowOffsets(copies(tgt))[0]]) : [0]
  const lines = vertical ? [[0, 0]] : srcRows.length > 1 ? srcRows.map((so) => [so, tgtRows[0]]) : tgtRows.map((to) => [srcRows[0], to])
  const fanned = lines.length > 1 || lines[0][0] !== 0 || lines[0][1] !== 0
  const LANE = 3.5
  const lanes = lines.map(([so, to]) =>
    vertical
      ? {
          line: path,
          out: getBezierPath({ ...props, sourceX: props.sourceX - LANE, targetX: props.targetX - LANE })[0],
          back: getBezierPath({ ...props, sourceX: props.sourceX + LANE, targetX: props.targetX + LANE })[0],
        }
      : {
          line: getBezierPath({ ...props, sourceY: props.sourceY + so, targetY: props.targetY + to })[0],
          out: getBezierPath({ ...props, sourceY: props.sourceY + so - LANE, targetY: props.targetY + to - LANE })[0],
          back: getBezierPath({ ...props, sourceY: props.sourceY + so + LANE, targetY: props.targetY + to + LANE })[0],
        },
  )
  const rate = live ? dotsPerSecond(stat.rps) / lanes.length : 0
  const edgeCls = `fedge ${live ? 'is-live' : ''} ${stat?.hot && live ? 'is-hot' : ''} ${selected && !trace ? 'is-selected' : ''} ${traceCls}`

  return (
    <>
      {trace?.doneEdges.has(id) && <path d={path} className="trace-glow" />}
      {/* the base edge keeps the click target and selection; when fanned, the visible lines are drawn per instance */}
      <BaseEdge id={id} path={path} className={`${edgeCls} ${fanned ? 'is-fanned' : ''}`} />
      {fanned && lanes.map((l, i) => <path key={i} d={l.line} className={`${edgeCls} fan-line`} />)}
      {live &&
        lanes.map((l, i) => (
          <g key={i}>
            <PacketStream path={l.out} rate={rate} dur={DUR} colour={colour} />
            {stat.kind !== 'event' && <PacketStream path={l.back} rate={rate} dur={DUR} colour={colour} reverse reply />}
          </g>
        ))}
      {/* while selected, hide the two part dots under its ends so the move handles have room */}
      {selected && !trace && (
        <style>{`.react-flow__handle.source[data-nodeid="${props.source}"], .react-flow__handle.target[data-nodeid="${props.target}"] { opacity: 0; }`}</style>
      )}
      {selected && !trace && (
        <EdgeLabelRenderer>
          <div className="edge-tools nodrag nopan" style={{ transform: `translate(-50%, 0) translate(${lx}px, ${ly + 10}px)` }}>
            <span className="muted">Drag an end to move</span>
            <button onClick={() => removeEdge(id)} title="Delete connection">
              Delete
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
      {live && (
        <EdgeLabelRenderer>
          <div className={`edge-label ${stat.hot ? 'is-hot' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${vertical ? lx + 34 : lx}px, ${vertical ? ly : ly - 22}px)` }}>
            {fmtRps(stat.rps)}/s
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
