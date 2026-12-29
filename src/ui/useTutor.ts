import { useCallback, useEffect, useRef, useState } from 'react'
import type { Ctx, Option, Reaction, StageDef, Step } from '../data/stages'
import { shuffle } from '../shuffle'

export type Msg = { id: number; from: 'tutor' | 'user'; text: string }
type Mode = 'speaking' | 'asking' | 'waiting' | 'finished'

let msgId = 0
const FAST = new URLSearchParams(location.search).has('fast')
const typingDelay = (text: string) => (FAST ? 40 : Math.min(1400, 350 + text.length * 7))
const AHEAD = "You're a step ahead of me: you've already done that."
const doneLines = (s: Step, c: Ctx) => (typeof s.done === 'function' ? s.done(c) : s.done ?? [])
// A question that leads straight into "now build it" is moot once the player has built it.
const alreadyBuilt = (steps: Step[], i: number, c: Ctx) => !!steps[i]?.ask && !!steps[i + 1]?.waitFor?.(c)

// Drives the scripted Socratic dialogue for one stage at a time.
// onWrong (optional): takes over the reply to a wrong multiple-choice pick; call fallback to use the script's.
export function useTutor(
  stage: StageDef,
  ctx: Ctx,
  setFlag: (f: string) => void,
  reactions: Reaction[],
  onWrong?: (opt: Option, fallback: () => void) => void,
) {
  const [messages, setMessages] = useState<Msg[]>([])
  const [queue, setQueue] = useState<string[]>([])
  const [typing, setTyping] = useState(false)
  const [stepIdx, setStepIdx] = useState(0)
  const [mode, setMode] = useState<Mode>('speaking')
  const [options, setOptions] = useState<Option[]>([])
  const [hintIdx, setHintIdx] = useState(0)
  // Only messages after this id are shown: the chat shows the current step, not a never-ending log.
  const [boundary, setBoundary] = useState(0)
  const newPage = useCallback(() => setBoundary(msgId), [])

  const afterDrain = useRef<(() => void) | null>(null)
  const [tick, setTick] = useState(0)
  const whenDone = useCallback((fn: () => void) => {
    afterDrain.current = fn
    setTick((t) => t + 1)
  }, [])
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  const fired = useRef(new Set<string>())
  const startedStage = useRef<string | null>(null)

  const saidAt = useRef(0) // when the script last queued a line: lets callers tell if it reacted to something
  const say = useCallback((lines: string[]) => {
    if (lines.length) saidAt.current = performance.now()
    setQueue((q) => [...q, ...lines])
  }, [])
  const push = useCallback((from: Msg['from'], text: string) => {
    const id = ++msgId
    setMessages((m) => [...m, { id, from, text }])
  }, [])

  const enterStep = useCallback(
    (idx: number, quietAhead = false) => {
      let i = idx
      let ahead: string[] = []
      for (;;) {
        while (i < stage.steps.length && stage.steps[i].skipIf?.(ctxRef.current)) i++
        if (!alreadyBuilt(stage.steps, i, ctxRef.current)) break
        ahead = doneLines(stage.steps[i + 1], ctxRef.current)
        i += 2
      }
      if (ahead.length && !quietAhead) say([AHEAD, ...ahead.slice(0, 2)])
      setStepIdx(i)
      setHintIdx(0)
      setOptions([])
      if (i >= stage.steps.length) {
        setMode('finished')
        return
      }
      const step = stage.steps[i]
      setMode('speaking')
      say(step.say)
      whenDone(() => {
        if (step.ask) {
          setOptions(shuffle(step.ask))
          setMode('asking')
        } else if (step.waitFor) {
          setMode('waiting')
        } else enterStep(i + 1)
      })
    },
    [stage, say, whenDone],
  )

  // start each stage once (guards against StrictMode double effects)
  useEffect(() => {
    if (startedStage.current === stage.id) return
    startedStage.current = stage.id
    newPage()
    enterStep(0)
  }, [stage, enterStep, newPage])

  // typewriter queue: one line at a time, then run whatever was waiting for the tutor to finish
  const busy = useRef(false)
  useEffect(() => {
    if (busy.current) return
    if (queue.length === 0) {
      if (afterDrain.current) {
        const fn = afterDrain.current
        afterDrain.current = null
        fn()
      }
      return
    }
    busy.current = true
    setTyping(true)
    const line = queue[0]
    setTimeout(() => {
      busy.current = false
      push('tutor', line)
      setTyping(false)
      setQueue((q) => q.slice(1))
    }, typingDelay(line))
  }, [queue, tick, push])

  // wait conditions
  const step = stage.steps[stepIdx]
  useEffect(() => {
    if (mode !== 'waiting' || !step?.waitFor) return
    if (step.waitFor(ctx)) {
      newPage()
      setMode('speaking')
      if (step.done) say(typeof step.done === 'function' ? step.done(ctx) : step.done)
      whenDone(() => enterStep(stepIdx + 1))
    }
  })

  // the player built what the open question was leading to: skip the question
  useEffect(() => {
    if (mode !== 'asking' || !alreadyBuilt(stage.steps, stepIdx, ctx)) return
    newPage()
    setOptions([])
    setMode('speaking')
    say([AHEAD, ...doneLines(stage.steps[stepIdx + 1], ctx).slice(0, 2)])
    whenDone(() => enterStep(stepIdx + 2, true))
  })

  // reactions to what the player builds
  useEffect(() => {
    for (const r of reactions.concat(stage.reactions ?? [])) {
      if (fired.current.has(r.id)) continue
      if (r.when(ctx)) {
        fired.current.add(r.id)
        say(r.say)
      }
    }
  })

  const choose = (opt: Option) => {
    if (opt.advance !== false) newPage()
    push('user', opt.label)
    if (opt.flag) setFlag(opt.flag)
    const remaining = options.filter((o) => o !== opt)
    if (opt.advance === false && onWrong) {
      setOptions(remaining)
      onWrong(opt, () => say(opt.reply))
      return
    }
    setOptions([])
    setMode('speaking')
    say(opt.reply)
    whenDone(
      opt.advance === false
        ? () => {
            setOptions(remaining)
            setMode('asking')
          }
        : () => enterStep(stepIdx + 1),
    )
  }

  const hints = step?.hints ?? []
  const hint = () => {
    if (hintIdx >= hints.length) return
    push('user', 'Can I have a hint?')
    say([hints[hintIdx]])
    setHintIdx((h) => h + 1)
  }

  // the player asked for a hint that something else (the LLM) will answer
  const askedForHint = () => {
    push('user', 'Can I have a hint?')
    setHintIdx((h) => h + 1)
  }

  return {
    page: boundary,
    step,
    hintsSeen: hintIdx,
    askedForHint,
    saidAt: () => saidAt.current,
    recent: messages.filter((m) => m.from === 'tutor').slice(-4).map((m) => m.text),
    messages: messages.filter((m) => m.id > boundary),
    typing: typing || queue.length > 0,
    mode,
    options,
    choose,
    hint,
    hintsLeft: mode === 'waiting' || mode === 'asking' ? hints.length - hintIdx : 0,
  }
}
