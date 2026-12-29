import type { Edge } from '@xyflow/react'
import type { PartDef } from '../data/components'
import type { Reaction, StageDef } from '../data/stages'
import type { PartNode, SimResult } from '../sim'
import type { Trace } from '../trace'
import type { Beat } from './beats'

// End-of-level test: multiple choice. With LLM help on, wrong picks also get an explanation.
export type QuizQ = { q: string; options: string[]; answer: number; why: string }

export type Level = {
  id: string
  title: string
  tagline: string
  topics: string[]
  stages: StageDef[]
  reactions: Reaction[]
  parts: string[] // part ids in the palette, in order
  overrides?: Record<string, Partial<Pick<PartDef, 'blurb' | 'io' | 'name'>>> // level-specific inspector text
  simulate: (nodes: PartNode[], edges: Edge[], stage: StageDef, loadFactor: number, flags: Record<string, boolean>) => SimResult
  canTrace: (sim: SimResult) => boolean
  classic?: boolean // a classic interview question: shown as a warm-up rather than a numbered level
  animatedIo?: boolean // clicking a part plays its trace animation instead of showing static input/output tables
  loopTrace?: boolean // Trace steps one request through the canvas itself (rather than the card strip)
  // a second request to step through in One request mode (e.g. a new document being loaded), with labels for the choice
  altTrace?: { mainLabel: string; label: string; why: string; build: (nodes: PartNode[], edges: Edge[], sim: SimResult) => Trace | null }
  buildTrace: (nodes: PartNode[], edges: Edge[], sim: SimResult, stage: StageDef, flags: Record<string, boolean>) => Trace
  traceLabel: string
  beats: Record<string, Beat[]> // LLM tutor's lesson plan, per stage id
  choiceFlags: { id: string; meaning: string }[] // design choices (made in conversation) the simulation reads
  quiz: QuizQ[]
  section?: 'ai' // shown under AI products on the start screen
  independent?: boolean // harder: no slots or auto-wiring, and the tutor only helps when asked
}
