import type { Node, NodeProps } from '@xyflow/react'
import { layerBands } from '../levels/placement'

type LayerData = { id: string; label: string; sub: string; w: number; h: number }
export type LayerNode = Node<LayerData, 'layer'>

// One horizontal band per layer (and a lane for security), drawn behind the parts.
export function LayerBand({ data }: NodeProps<LayerNode>) {
  return (
    <div className={`layer layer-${data.id}`} style={{ width: data.w, height: data.h }}>
      <div className="layer-label">
        <b>{data.label}</b> <span>{data.sub}</span>
      </div>
    </div>
  )
}

export function layerNodes(levelId: string, ys: number[] = []): LayerNode[] {
  return layerBands(levelId, ys).map((b) => ({
    id: b.id,
    type: 'layer',
    position: { x: b.x, y: b.y },
    data: { id: b.row.id, label: b.row.label, sub: b.row.sub, w: b.w, h: b.h },
    width: b.w,
    height: b.h,
    measured: { width: b.w, height: b.h },
    draggable: false,
    selectable: false,
    focusable: false,
    zIndex: -2,
  }))
}
