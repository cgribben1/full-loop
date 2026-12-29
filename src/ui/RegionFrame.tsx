import type { Edge, Node, NodeProps } from '@xyflow/react'
import type { PartDef } from '../data/components'
import type { PartNode } from '../sim'

// Once a CDN is in front, the parts behind it live in one region (the "origin") while the CDN answers
// from edge locations worldwide. These frames sit behind the parts to make that split visible.
type RegionData = { w: number; h: number; kind: 'origin' | 'edge' }
export type RegionNode = Node<RegionData, 'region'>

export function RegionFrame({ data }: NodeProps<RegionNode>) {
  return (
    <div className={`region region-${data.kind}`} style={{ width: data.w, height: data.h }}>
      <div className="region-label">
        {data.kind === 'origin' ? (
          <>
            <b>Origin · one region</b> <span>e.g. us-east-1 · serves what the CDN can't</span>
          </>
        ) : (
          <>
            <b>Edge · worldwide</b> <span>near users</span>
          </>
        )}
      </div>
    </div>
  )
}

const W = 96 // part width
const H = 134 // tag + card
const PAD = { x: 34, top: 44, bottom: 120 } // room for the labels and the instances pill under each part

function frame(id: string, kind: RegionData['kind'], ns: PartNode[]): RegionNode | null {
  if (!ns.length) return null
  const xs = ns.map((n) => n.position.x)
  const ys = ns.map((n) => n.position.y)
  const x = Math.min(...xs) - PAD.x
  const y = Math.min(...ys) - PAD.top
  const w = Math.max(...ns.map((n) => n.position.x + (n.measured?.width ?? W))) + PAD.x - x
  const h = Math.max(...ns.map((n) => n.position.y + (n.measured?.height ?? H))) + PAD.bottom - y
  // sized up front (width/height/measured) so the canvas shows it without waiting to measure it
  return { id, type: 'region', position: { x, y }, data: { w, h, kind }, width: w, height: h, measured: { width: w, height: h }, draggable: false, selectable: false, focusable: false, zIndex: -1 }
}

/** Frames for the edge (CDN) and the origin (everything downstream of it), or none without a CDN. */
export function regionFrames(nodes: PartNode[], edges: Edge[], parts: Record<string, PartDef>): RegionNode[] {
  const cdns = nodes.filter((n) => parts[n.data.partId]?.category === 'cdn')
  if (!cdns.length) return []
  const down = new Set<string>()
  const queue = cdns.map((n) => n.id)
  while (queue.length) {
    const cur = queue.shift()!
    for (const e of edges)
      if (e.source === cur && !down.has(e.target) && !cdns.some((c) => c.id === e.target)) {
        down.add(e.target)
        queue.push(e.target)
      }
  }
  if (!down.size) return []
  return [frame('__region-edge', 'edge', cdns), frame('__region-origin', 'origin', nodes.filter((n) => down.has(n.id)))].filter(
    (f): f is RegionNode => !!f,
  )
}
