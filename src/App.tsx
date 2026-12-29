import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PART_BY_ID, type PartDef } from './data/components'
import { autoWire, layout, openSlots, type Slot } from './levels/placement'
import { SlotNode } from './ui/SlotNode'
import { LayerBand, layerNodes } from './ui/LayerBand'
import { L_ROW, LAYERS } from './levels/placement'
import type { Ctx } from './data/stages'
import { GameContext } from './game'
import { LEVELS } from './levels'
import { settings, type TutorMode } from './llm/client'
import { partLabel } from './llm/lesson'
import { useLessonTutor } from './llm/useLessonTutor'
import { LessonPanel } from './ui/LessonPanel'
import { QuizPanel } from './ui/QuizPanel'
import { EngagementScreen } from './engage/EngagementScreen'
import { TutorScreen } from './interview/TutorScreen'
import { SCENARIOS } from './engage/scenario'
import { TutorSettings } from './ui/TutorSettings'
import type { Level } from './levels/types'
import type { PartNode, PartNodeData, SimResult } from './sim'
import { markDone, markReached, markSeen, seen } from './progress'
import { FirstRunHint, LevelComplete } from './ui/LevelComplete'
import { LevelPicker } from './ui/LevelPicker'
import { FlowEdge } from './ui/FlowEdge'
import { Scorecard, TopBar } from './ui/Panels'
import { Palette } from './ui/Palette'
import { PartNodeView } from './ui/PartNodeView'
import { ConnectionLine } from './ui/ConnectionLine'
import { RegionFrame, regionFrames } from './ui/RegionFrame'
import { DWELL, StepToken, TraceScrubber } from './ui/TraceLayer'
import { TraceStrip } from './ui/TraceStrip'
import { MISFITS } from './levels/misfits'
import { explainFailures } from './llm/lesson'
import type { Verdict } from './trace'
import { TutorPanel } from './ui/TutorPanel'
import { useTutor } from './ui/useTutor'

const nodeTypes = { part: PartNodeView, region: RegionFrame, slot: SlotNode, layer: LayerBand }
const edgeTypes = { flow: FlowEdge }
const RAMP_MS = 2600
// fit the whole design in view, below the scorecard (its height varies with the window and its messages)
function fitOpts() {
  const card = document.querySelector('.scorecard')?.getBoundingClientRect()
  const pane = document.querySelector('.react-flow')?.getBoundingClientRect()
  const top = card && pane ? Math.max(40, Math.round(card.bottom - pane.top + 24)) : 130
  return { padding: { left: '40px', right: '40px', top: `${top}px`, bottom: '60px' } as const, minZoom: 0.3, maxZoom: 1 }
}
const CANVAS_PAUSE_MS = 1500 // wait for the player to stop building before telling the LLM tutor

function Game({ level, mode, onExit, onNext, nextTitle, onSettings }: { level: Level; mode: TutorMode; onExit: () => void; onNext?: () => void; nextTitle?: string; onSettings: () => void }) {
  const [finished, setFinished] = useState<SimResult | null>(null)
  const [hint, setHint] = useState(() => !seen('howto'))
  const llmOn = mode === 'llm' // the LLM tutor leads instead of the script
  const rf = useReactFlow()
  const STAGES = level.stages
  // the level's view of each part: same numbers, level-specific names and examples
  const parts = useMemo(() => {
    const m: Record<string, PartDef> = {}
    for (const [id, p] of Object.entries(PART_BY_ID)) m[id] = { ...p, ...(level.overrides?.[id] ?? {}) }
    return m
  }, [level])
  const [nodes, setNodes, onNodesChange] = useNodesState<PartNode>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const nodesNow = useRef(nodes)
  nodesNow.current = nodes
  const slotPartsNow = useRef<{ id: string; partId: string }[]>([])
  const slotsNow = useRef<Slot[]>([])
  const [stageIdx, setStageIdx] = useState(0)
  const [maxReached, setMaxReached] = useState(0)
  const [running, setRunning] = useState(false)
  const [testOn, setTestOn] = useState(false)
  const [reconnecting, setReconnecting] = useState<{ source: string; target: string } | null>(null) // a connection end being dragged
  const [connecting, setConnecting] = useState(false) // a new connection is being dragged: parts become drop targets
  const [loadFactor, setLoadFactor] = useState(0)
  const [flags, setFlags] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<string | undefined>()
  const stage = STAGES[stageIdx]

  // trace mode
  const [traceOn, setTraceOn] = useState(false)
  const [oneReq, setOneReq] = useState(false) // loopTrace levels: traffic shows as one looping request
  // the request's position along the trace, driven by scrolling: whole numbers are stops
  const [tPos, setTPos] = useState(0)
  const tTarget = useRef(0)
  const tSpeed = useRef(0)
  const canvasRef = useRef<HTMLDivElement>(null)

  // ramp traffic up when running so you can watch the strain build
  useEffect(() => {
    if (!running) {
      setLoadFactor(0)
      return
    }
    const start = performance.now()
    const t = setInterval(() => {
      const f = Math.min(1, (performance.now() - start) / RAMP_MS)
      setLoadFactor(f * f * (3 - 2 * f))
      if (f >= 1) clearInterval(t)
    }, 60)
    return () => clearInterval(t)
  }, [running, stageIdx])

  // edge/origin frames drawn behind the parts once a CDN is in front (display only; not part of the game state)
  const layered = !!LAYERS[level.id]
  const depthKey = layered ? Math.max(0, ...nodes.map((n) => Math.round(n.position.y / L_ROW))) : 0
  const bands = useMemo(() => layerNodes(level.id, [depthKey * L_ROW]), [level.id, depthKey])
  const shownNodes = useMemo(() => [...(layered ? bands : regionFrames(nodes, edges, parts)), ...nodes], [layered, bands, nodes, edges, parts])
  const onShownNodesChange = useCallback(
    (cs: Parameters<typeof onNodesChange>[0]) => {
      // region frames and slots are display-only
      for (const c of cs.toArray()) if ('id' in c && (c.id.startsWith('__region') || c.id.startsWith('__layer') || c.id.startsWith('slot:'))) cs.removeForElement(c.id)
      onNodesChange(cs)
    },
    [onNodesChange],
  )
  const onShownEdgesChange = useCallback(
    (cs: Parameters<typeof onEdgesChange>[0]) => {
      for (const c of cs.toArray()) if ('id' in c && c.id.startsWith('ghost:')) cs.removeForElement(c.id)
      onEdgesChange(cs)
    },
    [onEdgesChange],
  )
  const sim = useMemo(() => level.simulate(nodes, edges, stage, running ? loadFactor : 0, flags), [level, nodes, edges, stage, running, loadFactor, flags])
  const rampDone = running && loadFactor >= 1
  const passed = rampDone && sim.passed
  const traceable = level.canTrace(sim)
  // when there's no path to follow, say exactly what's missing
  const traceBlock = traceable
    ? ''
    : !sim.chain.client
      ? 'Add a client first: that\'s where the request starts.'
      : !sim.chain.compute
        ? 'Nothing connects the client to a server yet.'
        : level.id === 'rag'
          ? 'The API server isn\'t connected to a model, so there\'s nothing to answer the question.'
          : 'The API server isn\'t connected to a database, so there\'s nowhere to look anything up.'

  const ctx: Ctx = { nodes, edges, sim, running, rampDone, passed, selected, flags }
  const setFlag = (f: string) => setFlags((x) => ({ ...x, [f]: true }))
  const tutor = useTutor(stage, ctx, setFlag, level.reactions)

  // ── LLM tutor: follows the stage's lesson plan, sees the system as JSON, writes its own questions
  // the last finished run's scorecard, kept after traffic stops so the tutor can still talk about it
  const designKey = JSON.stringify([nodes.map((n) => [n.id, n.data.partId, n.data.instances, n.data.replicas]), edges.map((e) => [e.source, e.target]), flags])
  const lastRun = useRef<{ stageId: string; design: string; checks: typeof sim.checks; issues: string[] } | null>(null)
  if (rampDone) lastRun.current = { stageId: stage.id, design: designKey, checks: sim.checks, issues: sim.issues }
  const prevRun = lastRun.current && lastRun.current.stageId === stage.id ? { checks: lastRun.current.checks, issues: lastRun.current.issues, changedSince: lastRun.current.design !== designKey } : null
  // "?" slots: where the next part belongs. Click one and pick a part; wrong picks go in too.
  const [filled, setFilled] = useState<Record<string, string>>({})
  const ranStage = rampDone || lastRun.current?.stageId === stage.id
  const slots = useMemo(() => (traceOn || testOn ? [] : openSlots(stage.id, nodes, ranStage, filled)), [traceOn, testOn, stage.id, nodes, ranStage, filled])
  const slotParts = useMemo(() => slots.map((x) => ({ id: x.id, partId: x.accept[0] })), [slots])
  slotPartsNow.current = slotParts
  slotsNow.current = slots
  const slotKey = slotParts.map((x) => x.id).join(',')
  // make room for new slots: auto-placed parts shuffle into columns
  useEffect(() => {
    if (!slotKey) return
    setNodes((ns) => {
      const L = layout(ns, slotPartsNow.current, [], level.id)
      return L.nodes.some((n, i) => n.position.x !== ns[i].position.x || n.position.y !== ns[i].position.y) ? L.nodes : ns
    })
    setTimeout(() => rf.fitView({ ...fitOpts(), duration: 350 }), 80)
  }, [slotKey, setNodes, rf, level.id])
  const slotView = useMemo(() => {
    const L = layout(nodes, slotParts, [], level.id)
    const ns = slots.map((x, i) => ({ id: `slot:${x.id}`, type: 'slot' as const, position: L.slots[i].position, data: { slot: x }, draggable: false, selectable: false, width: 96, height: 160, measured: { width: 96, height: 160 } }))
    // dashed preview of how the right part would plug in
    const es: Edge[] = []
    for (const n of ns) {
      const fake: PartNode = { id: n.id, type: 'part', position: n.position, data: { partId: n.data.slot.accept[0], instances: 1, replicas: 0 } }
      for (const e of autoWire(level.id, fake, [...nodes, fake], edges))
        if ((e.source === n.id || e.target === n.id) && !edges.includes(e)) es.push({ ...e, id: `ghost:${e.source}-${e.target}`, type: 'flow', className: 'ghost-edge', selectable: false, focusable: false })
    }
    return { nodes: ns, edges: es }
  }, [slots, slotParts, nodes, edges, level.id])
  const live = useRef({ nodes, edges, sim, running, rampDone, stage, flags, lastRun: prevRun })
  live.current = { nodes, edges, sim, running, rampDone, stage, flags, lastRun: prevRun }
  const lesson = useLessonTutor({
    enabled: llmOn,
    stageId: stage.id,
    apiKey: settings.key(),
    model: settings.model(),
    getCtx: () => ({ level, parts, ...live.current, beatsDone: [], slots: slotsNow.current.map((x) => ({ id: x.id, options: x.options.map((o) => parts[o.partId]?.name ?? o.partId) })) }),
    onFlag: setFlag,
  })
  const tellTutor = lesson.event

  // traffic results reach the tutor once the ramp finishes
  useEffect(() => {
    if (!llmOn || !rampDone || level.independent) return
    tellTutor(`[Game] Traffic finished ramping up. Scorecard: ${sim.passed ? 'all passing' : 'failing: ' + sim.checks.filter((k) => !k.pass).map((k) => `${k.label} ${k.value} (target ${k.target})`).join(', ')}.`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rampDone, llmOn])

  // canvas changes go to the LLM tutor once the player pauses
  const shapeOf = (ns: PartNode[], es: Edge[]) => ({
    parts: new Map(ns.map((n) => [n.id, partLabel({ nodes: ns, parts }, n.id)])),
    links: new Set(es.map((e) => `${partLabel({ nodes: ns, parts }, e.source)} → ${partLabel({ nodes: ns, parts }, e.target)}`)),
  })
  const prevShape = useRef(shapeOf([], []))
  const shapeKey = JSON.stringify([nodes.map((n) => [n.id, n.data.partId, n.data.instances, n.data.replicas]), edges.map((e) => [e.source, e.target])])
  useEffect(() => {
    const before = prevShape.current
    const after = shapeOf(nodes, edges)
    prevShape.current = after
    if (!llmOn || traceOn || !nodes.length || level.independent) return
    const changes: string[] = []
    for (const [id, l] of after.parts) if (!before.parts.has(id)) changes.push(`added ${l}`)
    for (const [id, l] of before.parts) if (!after.parts.has(id)) changes.push(`removed ${l}`)
    for (const [id, l] of after.parts) if (before.parts.has(id) && before.parts.get(id) !== l) changes.push(`changed ${before.parts.get(id)} to ${l}`)
    for (const k of after.links) if (!before.links.has(k)) changes.push(`connected ${k}`)
    for (const k of before.links) if (!after.links.has(k)) changes.push(`disconnected ${k}`)
    if (!changes.length) return
    const t = setTimeout(() => tellTutor(`[Game] The learner changed the canvas: ${changes.join('; ')}.`), CANVAS_PAUSE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKey])

  // ── trace: rebuild only when the system's shape changes (not on selection/drag)
  const shape = JSON.stringify([sim.chain, nodes.map((n) => [n.id, n.data.partId, n.data.instances]), edges.map((e) => [e.source, e.target])])
  const trace = useMemo(
    () => (traceOn && traceable ? level.buildTrace(nodes, edges, sim, stage, flags) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [traceOn, traceable, shape, stage, flags],
  )

  // one-request mode: the same traced request, looping on the canvas
  const oneOn = !!level.loopTrace && oneReq && running && traceable
  const loop = useMemo(
    () => {
      if (!oneOn) return null
      try { return level.buildTrace(nodes, edges, sim, stage, flags) } catch { return null }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [oneOn, shape, stage, flags],
  )
  const alt = useMemo(
    () => {
      if (!oneOn || !level.altTrace) return null
      try { return level.altTrace.build(nodes, edges, sim) } catch { return null }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [oneOn, shape, level],
  )
  const trafficMode: 'off' | 'all' | 'one' = !running ? 'off' : oneOn ? 'one' : 'all'
  const setTrafficMode = (m: 'off' | 'all' | 'one') => {
    if (m === 'off') return setRunning(false)
    if (m === 'one' && !traceable) return
    setOneReq(m === 'one')
    setRunning(true)
  }

  // levels with animated input/output: the clicked part plays its step of the traced request
  const ioTrace = useMemo(
    () => {
      if (!level.animatedIo || !selected || !traceable) return null
      try { return level.buildTrace(nodes, edges, sim, stage, flags) } catch { return null }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [level, !!selected, traceable, shape, stage, flags],
  )

  // scrolling sets a target; the position glides towards it so wheel notches feel continuous
  useEffect(() => {
    if (!traceOn) return
    let raf = 0
    const step = () => {
      setTPos((p) => {
        const d = tTarget.current - p
        if (Math.abs(d) < 0.002) {
          tSpeed.current = 0
          return tTarget.current
        }
        // steady glide for one step, quicker for long jumps (the strip eases each hop itself)
        const v = Math.sign(d) * Math.min(Math.abs(d), Math.max(Math.abs(d) * 0.06, 0.014))
        tSpeed.current = v
        return p + v
      })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [traceOn])
  const lastIdx = trace ? trace.stops.length : 0 // the verdict card sits after the last stop
  // the verdict: run the design at full traffic and explain anything that fails
  const verdict: Verdict | null = useMemo(() => {
    if (!trace) return null
    const full = level.simulate(nodes, edges, stage, 1, flags)
    const nameOf = (nid: string) => parts[nodes.find((x) => x.id === nid)?.data.partId ?? '']?.name ?? 'a part'
    const fails = explainFailures({ parts, nodes, sim: full }, nameOf).map((f) => ({ ...f, why: f.why.startsWith('see the') ? '' : f.why[0].toUpperCase() + f.why.slice(1) }))
    const onPath = new Set(trace.stops.map((x) => x.node))
    const linked = new Set(edges.flatMap((e) => [e.source, e.target]))
    const unused = nodes
      .filter((x) => !onPath.has(x.id))
      .map((x) => ({ name: nameOf(x.id), why: !linked.has(x.id) ? 'Not connected to anything.' : (MISFITS[level.id]?.[x.data.partId] ?? 'Connected, but this request never needs it.') }))
    const hot: Record<string, number> = {}
    for (const x of nodes) if ((full.nodes[x.id]?.util ?? 0) > 1) hot[x.id] = full.nodes[x.id].util
    return { pass: fails.length === 0, stage: `stage ${stageIdx + 1}`, fails, unused, hot }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trace])
  const seek = (p: number) => {
    const to = Math.min(lastIdx, Math.max(0, p))
    // moving on from a box: skip the time spent resting at it, so the request sets off straight away
    setTPos((cur) => (to > cur && Math.abs(cur - Math.round(cur)) < 0.003 ? Math.round(cur) + DWELL : cur))
    tTarget.current = to
  }

  const startTrace = () => {
    if (level.loopTrace) return setTrafficMode('one') // this level traces on the canvas instead
    if (traceOn) return exitTrace()
    setRunning(false)
    setSelected(undefined)
    setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
    tTarget.current = 0
    setTPos(0)
    setTraceOn(true)
  }
  const exitTrace = () => {
    setTraceOn(false)
    setTimeout(() => rf.fitView({ ...fitOpts(), duration: 500 }), 40)
  }
  // ← / → glide to the previous / next stop
  useEffect(() => {
    if (!traceOn) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') seek(Math.floor(tTarget.current + 1e-6) + 1)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') seek(Math.ceil(tTarget.current - 1e-6) - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ── graph editing
  // Every new part goes into the tidy column layout and plugs itself in where it belongs.
  const addPart = useCallback(
    (partId: string, dropAt?: { x: number; y: number }) => {
      const id = `n${Math.random().toString(36).slice(2, 9)}`
      if (level.independent) {
        // independent mode: the part goes where it's dropped (or to the right of the rest) and isn't wired up
        const ns = nodesNow.current
        const right = ns.length ? Math.max(...ns.map((n) => n.position.x)) + 260 : 0
        const node: PartNode = { id, type: 'part', position: dropAt ?? { x: right, y: 0 }, data: { partId, instances: 1, replicas: 0 } }
        nodesNow.current = [...ns, node]
        setNodes(nodesNow.current)
        if (!dropAt) setTimeout(() => rf.fitView({ ...fitOpts(), duration: 350 }), 120)
        return id
      }
      const data: PartNodeData = { partId, instances: 1, replicas: 0, auto: true }
      const L = layout(nodesNow.current, slotPartsNow.current.filter((x) => x.partId !== partId), [partId], level.id)
      const node: PartNode = { id, type: 'part', position: L.spot(partId), data }
      const next = [...L.nodes, node]
      nodesNow.current = next
      setNodes(next)
      setEdges((es) => autoWire(level.id, node, next, es))
      setTimeout(() => rf.fitView({ ...fitOpts(), duration: 350 }), 120)
      return id
    },
    [rf, setNodes, setEdges, level.id, level.independent],
  )

  const pickSlot = useCallback(
    (slotId: string, partId: string) => {
      const id = addPart(partId)
      setFilled((f) => ({ ...f, [`${stage.id}:${slotId}`]: id }))
    },
    [addPart, stage.id],
  )

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      const partId = e.dataTransfer.getData('application/x-part')
      if (!partId || traceOn) return
      addPart(partId, level.independent ? rf.screenToFlowPosition({ x: e.clientX - 48, y: e.clientY - 60 }) : undefined)
    },
    [addPart, traceOn, rf, level.independent],
  )

  const onConnect = useCallback(
    (c: Connection) => {
      if (c.source === c.target) return
      // dragging back onto a part that already sends to this one just keeps the existing link
      setEdges((es) => (es.some((e) => (e.source === c.source && e.target === c.target) || (e.source === c.target && e.target === c.source)) ? es : addEdge({ ...c, type: 'flow' }, es)))
    },
    [setEdges],
  )

  const game = useMemo(
    () => ({
      sim,
      running,
      parts,
      trace: null, // trace mode draws its own straight-line view
      inspected: selected,
      updateNode: (id: string, patch: Partial<PartNodeData>) =>
        setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n))),
      removeNode: (id: string) => {
        setNodes((ns) => ns.filter((n) => n.id !== id))
        setEdges((es) => es.filter((e) => e.source !== id && e.target !== id))
        setSelected((s) => (s === id ? undefined : s))
      },
      removeEdge: (id: string) => setEdges((es) => es.filter((e) => e.id !== id)),
      pickSlot,
      layered,
      ioTrace,
      animatedIo: !!level.animatedIo,
      oneReq: oneOn,
    }),
    [sim, running, parts, selected, setNodes, setEdges, pickSlot, layered, ioTrace, level.animatedIo, oneOn],
  )

  const goStage = (i: number) => {
    setRunning(false)
    setTraceOn(false)
    setSelected(undefined)
    setStageIdx(i)
    setMaxReached((m) => Math.max(m, i))
    markReached(level.id, i)
  }
  const finish = () => {
    markDone(level.id, STAGES.length)
    setFinished(level.simulate(nodes, edges, stage, 1, flags))
  }
  // dev-only test hook: lets automated checks load a design and jump to a stage
  if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { goStage, setNodes, setEdges, setFlags, setTestOn }

  return (
    <GameContext.Provider value={game}>
      <div className={`app ${traceOn ? 'is-tracing' : ''}`}>
        <aside className="rail">
          {testOn ? (
            <QuizPanel
              quiz={level.quiz}
              levelTitle={level.title}
              traceLabel={level.traceLabel}
              canTrace={traceable}
              onTrace={() => {
                setRunning(true)
                setTimeout(startTrace, 50)
              }}
              onBack={() => setTestOn(false)}
              onExit={finish}
            />
          ) : llmOn ? (
            <LessonPanel
              onSettings={onSettings}
              stageNo={stageIdx + 1}
              stageTitle={stage.title}
              beatsTotal={(level.beats[stage.id] ?? []).length}
              beatsDone={lesson.beatsDone.length}
              lines={lesson.lines}
              streaming={lesson.streaming}
              busy={lesson.busy}
              error={lesson.error}
              options={lesson.options}
              stageDone={lesson.complete && passed}
              isLast={stageIdx === STAGES.length - 1}
              canTrace={traceable}
              tracing={traceOn}
              traceLabel={level.traceLabel}
              onChoose={lesson.choose}
              onAsk={lesson.ask}
              onHint={lesson.hint}
              onRetry={lesson.retry}
              onNudge={lesson.nudge}
              onNext={() => goStage(stageIdx + 1)}
              onTrace={startTrace}
              onTest={() => setTestOn(true)}
            />
          ) : (
            <TutorPanel
              stageTitle={stage.title}
              traceLabel={level.traceLabel}
              stageNo={stageIdx + 1}
              messages={tutor.messages}
              typing={tutor.typing}
              options={tutor.options}
              hintsLeft={tutor.hintsLeft}
              finished={tutor.mode === 'finished'}
              isLast={stageIdx === STAGES.length - 1}
              canTrace={traceable}
              tracing={traceOn}
              onChoose={tutor.choose}
              onHint={tutor.hint}
              onNext={() => goStage(stageIdx + 1)}
              onTrace={startTrace}
              onTest={() => setTestOn(true)}
            />
          )}
          {!testOn && <Palette parts={level.parts.map((id) => parts[id])} onAdd={(id) => !traceOn && addPart(id)} />}
        </aside>
        <main className="workspace">
          <TopBar
            levelTitle={level.title}
            traceLabel={level.traceLabel}
            onExit={onExit}
            stages={STAGES}
            stageIdx={stageIdx}
            maxReached={maxReached}
            running={running}
            canTrace={traceable}
            traceBlock={traceBlock}
            tracing={traceOn}
            nudgeRun={llmOn && !traceOn && lesson.focus === "run-traffic"}
            onRun={() => setRunning((r) => !r)}
            onTrace={startTrace}
            trafficMode={level.loopTrace ? trafficMode : undefined}
            onTrafficMode={setTrafficMode}
            onJump={goStage}
          />
          <div className={`canvas ${connecting || reconnecting ? 'is-connecting' : ''}`} ref={canvasRef} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
            {/* keep the dragged connection's part dots hidden while its end is moved */}
            {reconnecting && <style>{`.react-flow__handle.source[data-nodeid="${reconnecting.source}"], .react-flow__handle.target[data-nodeid="${reconnecting.target}"] { opacity: 0; } .react-flow__edgeupdater { display: none; }`}</style>}
            <ReactFlow
              nodes={[...shownNodes, ...slotView.nodes] as PartNode[]}
              edges={slotView.edges.length ? [...edges, ...slotView.edges] : edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onShownNodesChange}
              onEdgesChange={onShownEdgesChange}
              onConnect={onConnect}
              onConnectStart={() => setConnecting(true)}
              onConnectEnd={() => setConnecting(false)}
              connectionRadius={40}
              edgesReconnectable={!traceOn}
              connectionLineComponent={ConnectionLine}
              onReconnect={(old, c) => c.source !== c.target && setEdges((es) => reconnectEdge(old, c, es))}
              onReconnectStart={(_, e) => setReconnecting({ source: e.source, target: e.target })}
              onReconnectEnd={() => setReconnecting(null)}
              onNodeClick={(_, n) => setSelected(n.id)}
              onNodeDragStart={() => setSelected(undefined)}
              onNodeDragStop={(_, n) => setNodes((ns) => ns.map((x) => (x.id === n.id && x.data.auto ? { ...x, data: { ...x.data, auto: false } } : x)))}
              onPaneClick={() => setSelected(undefined)}
              onNodesDelete={(ds) => setSelected((s) => (ds.some((d) => d.id === s) ? undefined : s))}
              nodesDraggable={!traceOn}
              nodesConnectable={!traceOn}
              elementsSelectable={!traceOn}
              deleteKeyCode={traceOn ? null : ['Backspace', 'Delete']}
              defaultViewport={{ x: 0, y: 0, zoom: 1 }}
              minZoom={0.3}
              maxZoom={1.6}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color="#d4d4d8" />
              {loop && (
                <StepToken
                  traces={[{ label: level.altTrace?.mainLabel ?? 'A request', trace: loop }, ...(level.altTrace ? [{ label: level.altTrace.label, trace: alt, why: level.altTrace.why }] : [])]}
                  edges={edges}
                />
              )}
                          </ReactFlow>
            {trace && verdict && <TraceStrip trace={trace} verdict={verdict} pos={tPos} nodes={nodes} parts={parts} onSeek={seek} />}
            {!traceOn && <Scorecard sim={sim} running={running} stage={stage} />}
            <AnimatePresence>
              {trace && (
                <TraceScrubber pos={tPos} last={lastIdx} onSeek={seek} />
              )}
            </AnimatePresence>
            {!traceOn && !loop && <ZoomBar />}
            {hint && nodes.length === 0 && (
              <FirstRunHint
                onClose={() => {
                  markSeen('howto')
                  setHint(false)
                }}
              />
            )}
          </div>
        </main>
        {finished && <LevelComplete title={level.title} sim={finished} next={nextTitle} onNext={onNext} onExit={onExit} onClose={() => setFinished(null)} />}
      </div>
    </GameContext.Provider>
  )
}

function ZoomBar() {
  const rf = useReactFlow()
  return (
    <div className="zoombar">
      <button onClick={() => rf.zoomOut()}>−</button>
      <button onClick={() => rf.zoomIn()}>+</button>
      <button onClick={() => rf.fitView({ ...fitOpts(), duration: 400 })} title="Fit to screen">
        ⤢
      </button>
    </div>
  )
}

export default function App() {
  const [levelId, setLevelId] = useState<string | null>(() => new URLSearchParams(location.search).get('level'))
  const [mode, setMode] = useState<TutorMode>(settings.mode)
  const [run, setRun] = useState(0) // bumps to restart the level when the tutor changes
  const [showSettings, setShowSettings] = useState(false)
  const [pending, setPending] = useState<string | null>(null) // level picked, waiting for the tutor choice
  const level = LEVELS.find((l) => l.id === levelId)
  const nextLevel = level ? LEVELS[LEVELS.indexOf(level) + 1] : undefined
  const modal = showSettings && (
    <TutorSettings
      onClose={() => setShowSettings(false)}
      onSaved={(m) => {
        setShowSettings(false)
        setMode(m)
        setRun((r) => r + 1)
      }}
    />
  )
  // engagements only need the tutor choice when there's no key yet
  // the Socratic tutor always needs the LLM, so it explains that itself instead of offering the scripted tutor
  const pick = (id: string) => (id === 'tutor' || (id.startsWith('eng:') && settings.mode() === 'llm') ? setLevelId(id) : setPending(id))
  if (levelId === 'tutor')
    return (
      <>
        <TutorScreen key={`${mode}-${run}`} onExit={() => setLevelId(null)} onSettings={() => setShowSettings(true)} />
        {modal}
      </>
    )
  const scenario = SCENARIOS.find((s) => `eng:${s.id}` === levelId)
  if (scenario)
    return (
      <>
        <EngagementScreen key={`${mode}-${run}`} scenario={scenario} onExit={() => setLevelId(null)} onSettings={() => setShowSettings(true)} />
        {modal}
      </>
    )
  if (!level)
    return (
      <>
        <LevelPicker levels={LEVELS} scenarios={SCENARIOS} onPick={pick} />
        {pending && (
          <TutorSettings
            title="Choose your tutor"
            action="Start"
            onClose={() => setPending(null)}
            onSaved={(m) => {
              setMode(m)
              setLevelId(pending)
              setPending(null)
            }}
          />
        )}
      </>
    )
  return (
    <>
      <ReactFlowProvider key={`${level.id}-${mode}-${run}`}>
        <Game
          level={level}
          mode={mode}
          onExit={() => setLevelId(null)}
          nextTitle={nextLevel?.title}
          onNext={nextLevel ? () => setLevelId(nextLevel.id) : undefined}
          onSettings={() => setShowSettings(true)}
        />
      </ReactFlowProvider>
      {modal}
    </>
  )
}
