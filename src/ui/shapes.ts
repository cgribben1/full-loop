import type { Category } from '../data/components'

// Main parts (client, server, database, worker) are rounded squares; supporting parts get their own shapes
// so the canvas reads at a glance. Card centres stay level so connections between parts run straight.
export type Shape = 'square' | 'rect' | 'circle'

export const SHAPE: Record<Category, Shape> = {
  client: 'square',
  compute: 'square',
  database: 'square',
  worker: 'square',
  lb: 'circle',
  cdn: 'rect',
  idgen: 'rect',
  cache: 'rect',
  stream: 'rect',
  storage: 'rect',
  llm: 'square',
  vector: 'square',
  auth: 'rect',
  human: 'square',
  erp: 'square',
}

// A part running several instances is split into rows, one per instance (up to MAX_ROWS shown),
// so connections can fan out to each copy. These match the CSS for .inst-rows.
export const CARD_H = 96
const PAD = 0 // rows run edge to edge
const GAP = 0
export const MAX_ROWS = 4

/** Vertical offsets of each shown instance row's centre, relative to the card's centre. */
export function rowOffsets(instances: number): number[] {
  const n = Math.min(MAX_ROWS, Math.max(1, instances))
  if (n === 1) return [0]
  const slot = (CARD_H - 2 * PAD - GAP * (n - 1)) / n
  return Array.from({ length: n }, (_, i) => PAD + i * (slot + GAP) + slot / 2 - CARD_H / 2)
}
