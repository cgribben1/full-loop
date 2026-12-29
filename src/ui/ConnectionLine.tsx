import { getBezierPath, type ConnectionLineComponentProps } from '@xyflow/react'

// The line drawn while connecting (or moving a connection's end): a move dot rides on the end
// you're dragging, and another marks the fixed end, where the part's own dot is hidden.
export function ConnectionLine({ fromX, fromY, toX, toY, fromPosition, toPosition }: ConnectionLineComponentProps) {
  const [path] = getBezierPath({ sourceX: fromX, sourceY: fromY, sourcePosition: fromPosition, targetX: toX, targetY: toY, targetPosition: toPosition })
  return (
    <g>
      <path d={path} fill="none" className="conn-line" />
      <circle cx={fromX} cy={fromY} r={5} className="conn-dot" />
      <circle cx={toX} cy={toY} r={5} className="conn-dot" />
    </g>
  )
}
