import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { useMemo, useState } from 'react'
import { CATEGORY_META } from '../data/components'
import { useGame } from '../game'
import type { Slot } from '../levels/placement'
import { PartIcon } from './PartIcon'

export type SlotNodeData = { slot: Slot }
export type SlotNodeT = Node<SlotNodeData, 'slot'>

// a stable shuffle, so the right answer isn't always first but the order doesn't jump about
const shuffle = <T,>(xs: T[], seed: string) => {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return xs
    .map((x, i) => ({ x, k: ((h ^ (i * 2654435761)) >>> 0) % 1000 }))
    .sort((a, b) => a.k - b.k)
    .map((o) => o.x)
}

export function SlotNode({ data }: NodeProps<SlotNodeT>) {
  const { parts, pickSlot } = useGame()
  const [open, setOpen] = useState(false)
  const [wrong, setWrong] = useState<string[]>([]) // options already tried and refused
  const options = useMemo(() => shuffle(data.slot.options, data.slot.id), [data.slot])
  return (
    <div className={`slot ${open ? 'is-open' : ''}`}>
      <Handle type="target" position={Position.Left} className="slot-h" isConnectable={false} />
      <button className="slot-box nodrag" onClick={() => setOpen((o) => !o)} title="Choose a part for this spot">
        <span className="slot-q">?</span>
      </button>
      <div className="slot-label">{open ? (wrong.length ? 'Not that one. Try again' : 'Pick a part') : 'What goes here?'}</div>
      <Handle type="source" position={Position.Right} className="slot-h" isConnectable={false} />
      {open && (
        <div className="slot-menu nodrag nowheel">
          {options.map((o) => {
            const p = parts[o.partId]
            if (!p) return null
            return (
              <button
                key={o.partId}
                className={`slot-opt ${wrong.includes(o.partId) ? 'is-wrong' : ''}`}
                disabled={wrong.includes(o.partId)}
                onClick={() => {
                  // a wrong part is never placed: mark it and leave the spot open
                  if (!data.slot.accept.includes(o.partId)) return setWrong((w) => [...w, o.partId])
                  pickSlot?.(data.slot.id, o.partId)
                }}
              >
                <span className={`slot-ico fill-${CATEGORY_META[p.category].tone}`}>
                  <PartIcon icon={p.icon} tone={CATEGORY_META[p.category].tone} size={15} color="#fff" />
                </span>
                <span className="slot-txt">
                  <b>{p.name}</b>
                  <span>{o.hint}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
