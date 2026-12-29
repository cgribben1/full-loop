import { createContext, useContext } from 'react'
import type { PartDef } from './data/components'
import type { PartNodeData, SimResult } from './sim'
import type { Stop, Trace } from './trace'

export type TraceView = {
  trace: Trace
  idx: number
  arrived: boolean
  stop: Stop
  elapsed: number // ms of the request so far, up to this stop
  pathNodes: Set<string>
  pathEdges: Set<string>
  doneEdges: Set<string>
}

export type GameCtx = {
  sim: SimResult
  running: boolean
  parts: Record<string, PartDef> // the current level's view of each part
  trace: TraceView | null
  inspected?: string // part whose input/output bubble is open (set on click, not drag)
  updateNode: (id: string, patch: Partial<PartNodeData>) => void
  removeNode: (id: string) => void
  removeEdge: (id: string) => void
  pickSlot?: (slotId: string, partId: string) => void
  ioTrace?: Trace | null // levels with animated input/output: the request the clicked part's animation is taken from
  animatedIo?: boolean
  oneReq?: boolean // one-request mode: no traffic dots or rates on the links
  layered?: boolean // parts sit in horizontal layers, so connections run up and down
}

export const GameContext = createContext<GameCtx | null>(null)

export function useGame() {
  const g = useContext(GameContext)
  if (!g) throw new Error('GameContext missing')
  return g
}
