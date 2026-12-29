import { useCallback, useEffect, useRef, useState } from 'react'
import { chat, LlmError, type ChatMsg } from './client'
import { lessonPrompt, openingMessage, parseTurn, partialSay, type GenOption, type LessonCtx } from './lesson'
import { shuffle } from '../shuffle'

export type Line = { id: number; from: 'tutor' | 'user' | 'right' | 'wrong'; text: string }
export type ShownOption = GenOption & { tried?: boolean }

let lineId = 0
const NEXT = '[Game] Your last message was empty but the learner is waiting. Briefly say what comes next: a multiple-choice question or a clear instruction (such as pressing Run traffic).'
const RE_ASK = '[Game] Your last message asked a question but had no options. Send it again with 2–4 multiple-choice options (or rephrase it as an instruction with "options": [] if they should build).'
const HISTORY = 20 // messages kept per stage

// Runs the LLM tutor for one stage at a time. Every learner action or game event becomes one turn;
// turns never overlap: anything that arrives while the tutor is replying is merged into the next turn.
export function useLessonTutor(opts: {
  enabled: boolean
  stageId: string
  apiKey: string
  model: string
  getCtx: () => LessonCtx
  onFlag: (flag: string) => void
}) {
  const [lines, setLines] = useState<Line[]>([])
  const [options, setOptions] = useState<ShownOption[]>([])
  const [streaming, setStreaming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [beatsDone, setBeatsDone] = useState<string[]>([])
  const [complete, setComplete] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)

  const optsRef = useRef(opts)
  optsRef.current = opts
  const beatsRef = useRef<string[]>([])
  const optionsRef = useRef<ShownOption[]>([])
  optionsRef.current = options
  beatsRef.current = beatsDone
  const history = useRef<ChatMsg[]>([])
  const queue = useRef<string[]>([]) // waiting to be sent as the next turn
  const notes = useRef<string[]>([]) // wrong picks, told to the tutor with the next turn
  const running = useRef(false)
  const abort = useRef<AbortController | null>(null)
  const lastFailed = useRef<string | null>(null)

  const push = useCallback((from: Line['from'], text: string) => setLines((l) => [...l, { id: ++lineId, from, text }].slice(-8)), [])

  const pump = useCallback(async () => {
    if (running.current || !queue.current.length) return
    const { enabled, apiKey, model, getCtx } = optsRef.current
    if (!enabled) return
    running.current = true
    const content = [...notes.current, ...queue.current].join('\n')
    queue.current = []
    notes.current = []
    const ac = new AbortController()
    abort.current = ac
    setBusy(true)
    setError(null)
    const ctx = { ...getCtx(), beatsDone: beatsRef.current }
    const user: ChatMsg = { role: 'user', content }
    try {
      const raw = await chat(apiKey, model, [{ role: 'system', content: lessonPrompt(ctx) }, ...history.current, user], (t) => setStreaming(partialSay(t)), ac.signal, true)
      if (ac.signal.aborted) return
      history.current = [...history.current, user, { role: 'assistant' as const, content: raw }].slice(-HISTORY)
      const turn = parseTurn(raw)
      // a question must come with options: if it didn't, ask once for the same question again with them
      const asks = turn.say.includes('?')
      const hasOptions = turn.options ? turn.options.length > 0 : turn.options === undefined && optionsRef.current.length > 0
      if (asks && !hasOptions && !content.includes(RE_ASK)) queue.current.unshift(RE_ASK)
      // only canvas/traffic events may get no reply; anything the learner did needs a next step
      const eventOnly = /^\[Game\] (The learner changed the canvas|Traffic finished)/.test(content)
      if (!turn.say.trim() && !eventOnly && !content.includes(NEXT)) queue.current.unshift(NEXT)
      if (turn.say.trim()) push('tutor', turn.say.trim())
      if (turn.options === null) setOptions([])
      else if (turn.options) setOptions(shuffle(turn.options))
      if (turn.beatsDone?.length) setBeatsDone((b) => [...new Set([...b, ...turn.beatsDone!])])
      if (turn.stageComplete) setComplete(true)
      if (turn.focus !== undefined) setFocus(turn.focus)
      else if (turn.say.trim()) setFocus(/run traffic/i.test(turn.say) ? 'run-traffic' : null)
      lastFailed.current = null
    } catch (e) {
      if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return
      lastFailed.current = content
      setError(e instanceof LlmError && e.status === 401 ? e.message : `The tutor couldn't reply: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      if (abort.current === ac) {
        running.current = false
        setStreaming(null)
        setBusy(false)
        // anything that arrived meanwhile goes next
        if (queue.current.length) setTimeout(() => void pump(), 0)
      }
    }
  }, [push])

  const send = useCallback(
    (content: string) => {
      queue.current.push(content)
      void pump()
    },
    [pump],
  )

  // each stage starts a fresh conversation
  useEffect(() => {
    if (!opts.enabled) return
    abort.current?.abort()
    running.current = false
    history.current = []
    queue.current = []
    notes.current = []
    setLines([])
    setOptions([])
    setBeatsDone([])
    setComplete(false)
    setFocus(null)
    setStreaming(null)
    setBusy(false)
    const t = setTimeout(() => send(openingMessage({ ...optsRef.current.getCtx(), beatsDone: [] })), 0)
    return () => {
      clearTimeout(t)
      abort.current?.abort()
    }
  }, [opts.enabled, opts.stageId, send])

  const choose = (o: ShownOption) => {
    if (o.tried || busy) return
    push('user', o.label)
    if (o.setsFlag) optsRef.current.onFlag(o.setsFlag)
    if (!o.correct) {
      // instant feedback; the question stays open
      if (o.feedback) push('wrong', o.feedback)
      setOptions((os) => os.map((x) => (x === o ? { ...x, tried: true } : x)))
      notes.current.push(`[Game] The learner first picked "${o.label}" (wrong) and saw your feedback.`)
      return
    }
    setLines((l) => l.slice(-1)) // a new page: keep just their pick
    setOptions([])
    send(`[Game] The learner picked the correct option: "${o.label}". Confirm briefly and move on to the next step in the same message.`)
  }

  return {
    lines,
    options,
    streaming,
    busy,
    error,
    beatsDone,
    complete,
    focus,
    choose,
    ask: (text: string) => {
      push('user', text)
      send(text)
    },
    hint: () => {
      push('user', 'Can I have a hint?')
      send('[Game] The learner asked for a hint for what you are currently asking. Give one, more direct if they have already had hints.')
    },
    event: send, // game events: canvas changes, traffic results
    nudge: () => send(NEXT), // the learner asks what to do next
    retry: () => {
      if (lastFailed.current) send(lastFailed.current)
    },
  }
}
