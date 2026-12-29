import { RAG } from './rag'
import { SHORTENER } from './shortener'
import type { Level } from './types'

// The classic first, then a real AI system.
export const LEVELS: Level[] = [SHORTENER, RAG]
