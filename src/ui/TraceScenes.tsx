import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import type { PartDef } from '../data/components'
import type { TraceView } from '../game'
import type { KeyView } from '../trace'

// Little animated "screens" that a part turns into while the traced request is visiting it.
// Each scene plays once (keyed by hop), roughly 2–3 seconds, then idles.

type SceneProps = { t: TraceView; part: PartDef }

export function Scene({ t, part }: SceneProps) {
  const s = t.stop
  const next = t.trace.stops[t.idx + 1]
  const outBack = !!next?.back
  const create = t.trace.scenario === 'create'
  let body: ReactNode

  if (part.category === 'client') {
    if (s.scene === 'compose') body = <ComposeScene packet={s.out ?? ''} />
    else if (s.scene === 'open') body = <OpenAppScene packet={s.out ?? ''} />
    else if (s.scene === 'feed') body = <FeedScene />
    else if (s.scene === 'ask') body = <AskScene packet={s.out ?? ''} />
    else if (s.scene === 'answer' || s.scene === 'guess') body = <AnswerScene grounded={s.scene === 'answer'} />
    else body = s.tone === 'done' ? <ClientArrive create={create} total={t.trace.total} /> : <ClientSend create={create} packet={s.out ?? ''} />
  } else {
    // every other part: what comes in → one short step → what goes out
    const write = s.tone === 'write'
    let inLabel = s.packet
    let verb = 'working…'
    let tone: Tone = 'plain'
    switch (part.category) {
      case 'cdn':
        if (s.back) verb = create ? 'pass the reply back' : 'keep a copy at the edge'
        else if (s.tone === 'hit') [verb, tone] = ['✓ cached copy found', 'hit']
        else if (create) verb = "writes aren't cached → forward"
        else [verb, tone] = ['✕ not cached → forward', 'miss']
        break
      case 'lb':
        verb = s.back ? 'pass the reply back' : `pick least busy of ${t.trace.servers}`
        break
      case 'compute':
        verb = serverVerb(s.packet, s.out, s.body)
        break
      case 'cache':
        if (s.back) verb = 'keep a copy (24h)'
        else if (s.tone === 'hit') [verb, tone] = ['✓ key found in memory', 'hit']
        else [verb, tone] = ['✕ key not in memory', 'miss']
        break
      case 'database': {
        const kv = part.id === 'kv'
        if (write && kv) inLabel = 'save request'
        if (write) verb = kv ? 'store item by key' : 'save the new row'
        else [verb, tone] = [kv ? 'find item by key' : part.id === 'docdb' ? 'find document by _id' : 'find row via index', 'hit']
        break
      }
      case 'idgen':
        verb = 'hand out next unused code'
        break
    }
    if (s.verb) verb = s.verb
    // caches and every database show the actual rows being searched; tables and documents name their columns
    const kvStore = part.category === 'cache' || part.category === 'database'
    const cols: [string, string] | undefined = part.id === 'sql' ? ['code', 'long_url'] : part.id === 'docdb' ? ['_id', 'url'] : undefined
    const isModel = part.id === 'llm' || part.id === 'llmSmall'
    if (part.category === 'compute' && !s.keys) body = <CodeScene inLabel={inLabel} inBack={!!s.back} lines={s.code ?? codeFromVerb(inLabel, verb, s.out ?? s.packet)} outLabel={s.out ?? s.packet} outBack={outBack} />
    else if (isModel) body = <ModelScene inLabel={inLabel} words={s.stream ?? streamFrom(s.out ?? '')} outLabel={s.out ?? s.packet} small={part.id === 'llmSmall'} />
    else if (s.keys) body = <KeyScene inLabel={inLabel} inBack={!!s.back} outLabel={s.out ?? s.packet} outBack={outBack} view={s.keys} />
    else if (kvStore) {
      const mode: KeyView['mode'] = s.back || write ? 'store' : s.tone === 'miss' ? 'miss' : 'hit'
      const target = write ? 'q7Rt2B' : '3xK9pQ'
      const rows: [string, string][] = mode === 'miss' ? [...STORED, ['Bc9mYt', 'shop.example.net/…']] : mode === 'hit' ? [...STORED, [target, 'example-shop.com/…']] : STORED
      body = <KeyScene inLabel={inLabel} inBack={!!s.back} outLabel={s.out ?? s.packet} outBack={outBack} view={{ mode, rows, target, value: 'example-shop.com/…', cols }} />
    } else body = <FlowScene inLabel={inLabel} inBack={!!s.back} verb={verb} outLabel={s.out ?? s.packet} outBack={outBack} tone={tone} />
  }

  return (
    <motion.div key={t.idx} className={`scene sc-${part.category}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      {body}
    </motion.div>
  )
}

// ── shared pieces
function Packet({ label, back, className = '', style }: { label: string; back?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={`sc-pkt ${back ? 'is-back' : ''} ${className}`} style={style}>
      <i />
      {label}
    </span>
  )
}

const flyOut = (dir: 'left' | 'right', delay: number) => ({
  initial: { x: 0, opacity: 0, scale: 0.6 },
  animate: { x: dir === 'right' ? [0, 10, 170] : [0, -10, -170], opacity: [0, 1, 1, 0], scale: [0.6, 1, 1, 0.9] },
  transition: { delay, duration: 1.1, times: [0, 0.25, 0.85, 1], ease: 'easeIn' as const },
})

const flyIn = (from: 'left' | 'right', delay = 0) => ({
  initial: { x: from === 'left' ? -150 : 150, opacity: 0 },
  animate: { x: 0, opacity: [0, 1, 1] },
  transition: { delay, duration: 0.55, ease: 'easeOut' as const },
})

// ── client: someone clicks a link, the request flies out of the screen
function ClientSend({ create, packet }: { create: boolean; packet: string }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor">
        <div className="sc-bar">
          <span className="sc-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="sc-url">{create ? 'sho.rt' : 'social.example'}</span>
        </div>
        {create ? (
          <div className="sc-page">
            <div className="sc-input">
              <motion.span initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.9, ease: 'linear' }}>
                https://www.example-shop.com/products/shoes/run…
              </motion.span>
            </div>
            <motion.span className="sc-btn" animate={{ scale: [1, 1, 0.9, 1] }} transition={{ times: [0, 0.75, 0.85, 1], duration: 1.3 }}>
              Shorten
            </motion.span>
          </div>
        ) : (
          <div className="sc-page sc-tweet">
            <span className="sc-avatar">🙂</span>
            <div className="sc-tlines">
              <b>@sam</b> these are 🔥
              <motion.span className="sc-link" animate={{ backgroundColor: ['rgba(59,130,246,0)', 'rgba(59,130,246,0)', 'rgba(59,130,246,0.18)'] }} transition={{ times: [0, 0.7, 0.8], duration: 1.2 }}>
                sho.rt/3xK9pQ
              </motion.span>
            </div>
          </div>
        )}
        {/* the cursor */}
        <motion.svg
          className="sc-cursor"
          width="14"
          height="18"
          viewBox="0 0 14 18"
          initial={{ x: 150, y: 70 }}
          animate={{ x: create ? 148 : 96, y: create ? 50 : 52 }}
          transition={{ duration: 0.8, ease: 'easeInOut' }}
        >
          <path d="M1 1l11 9-5 1 3 6-2 1-3-6-4 3z" fill="#111" stroke="#fff" strokeWidth="1" />
        </motion.svg>
        <motion.span
          className="sc-ripple"
          style={{ left: create ? 152 : 100, top: create ? 52 : 54 }}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: [0, 2.6], opacity: [0.7, 0] }}
          transition={{ delay: 0.9, duration: 0.5 }}
        />
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyOut('right', 1.15)}>
        <Packet label={packet} />
      </motion.div>
    </div>
  )
}

// ── client: the response lands, the page loads
function ClientArrive({ create, total }: { create: boolean; total: number }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor">
        <div className="sc-bar">
          <span className="sc-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="sc-url">
            <motion.span initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 0.75, duration: 0.15 }} className="sc-url-a">
              {create ? 'sho.rt' : 'sho.rt/3xK9pQ'}
            </motion.span>
            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.85 }} className="sc-url-b">
              🔒 {create ? 'sho.rt' : 'example-shop.com/…/mens'}
            </motion.span>
          </span>
        </div>
        <motion.div className="sc-load" initial={{ scaleX: 0 }} animate={{ scaleX: [0, 1, 1] }} transition={{ delay: 0.45, duration: 0.7 }} />
        {create ? (
          <motion.div className="sc-page" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
            <div className="sc-result">
              <span className="mono">sho.rt/q7Rt2B</span>
              <motion.span initial={{ scale: 0 }} animate={{ scale: [0, 1.2, 1] }} transition={{ delay: 1.3, duration: 0.35 }} className="sc-copied">
                Copied ✓
              </motion.span>
            </div>
          </motion.div>
        ) : (
          <motion.div className="sc-page sc-shop" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.95 }}>
            <motion.span className="sc-shoe" animate={{ rotate: [0, -8, 0] }} transition={{ delay: 1.3, duration: 0.5 }}>
              👟
            </motion.span>
            <div className="sc-tlines">
              <b>Trail Runner 3</b>
              <span>£89.00</span>
              <span className="sc-btn sm">Add to bag</span>
            </div>
          </motion.div>
        )}
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyIn('right')}>
        <Packet label={create ? '201' : '301'} back />
      </motion.div>
      <motion.div className="sc-badge" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4 }}>
        ⚡ {Math.round(total)} ms
      </motion.div>
    </div>
  )
}

// ── simple "in → transform → out" scene, used for every part except the browser
type Tone = 'plain' | 'hit' | 'miss'
const short = (l: string, max = 32) => {
  const t = l.replace(/^[→←]\s*/, '')
  return t.length > max ? t.slice(0, max - 2).trimEnd() + '…' : t
}

function FlowScene({ inLabel, inBack, verb, outLabel, outBack, tone = 'plain' }: { inLabel: string; inBack: boolean; verb: string; outLabel: string; outBack: boolean; tone?: Tone }) {
  return (
    <div className="sc-stage sc-flow">
      <motion.div className="sc-flow-row" style={{ top: 25 }} initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: 'easeOut' }}>
        <span className="sc-flow-tag">in</span>
        <Packet label={short(inLabel)} back={inBack} />
      </motion.div>
      <svg className="sc-flow-arrows" width="100%" height="190">
        <motion.line x1="50%" y1="47" x2="50%" y2="65" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.5, duration: 0.3 }} />
        <motion.line x1="50%" y1="113" x2="50%" y2="131" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.6, duration: 0.3 }} />
      </svg>
      <motion.div
        className={`sc-flow-box is-${tone}`}
        initial={{ scale: 0.96, opacity: 0.5 }}
        animate={{ scale: [0.96, 1.04, 1], opacity: 1 }}
        transition={{ delay: 0.8, duration: 0.4 }}
      >
        <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.85 }}>
          {verb}
        </motion.span>
        <span className="sc-flow-bar">
          <motion.i initial={{ width: '0%' }} animate={{ width: '100%' }} transition={{ delay: 0.8, duration: 0.8, ease: 'easeInOut' }} />
        </span>
      </motion.div>
      {outLabel && (
        <motion.div className="sc-flow-row" style={{ top: 135 }} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 1.9, type: 'spring', stiffness: 380, damping: 18 }}>
          <span className="sc-flow-tag">out</span>
          <Packet label={short(outLabel)} back={outBack} />
        </motion.div>
      )}
    </div>
  )
}

// ── key-value lookup: the incoming key is checked against the stored keys one by one until it matches;
// 'store' slides a new row in; 'push' adds a value to the front of several lists (timeline fan-out)
const STORED: [string, string][] = [
  ['aZ81kL', 'news.example.org/…'],
  ['p0WzR8', 'docs.example.dev/…'],
  ['Xr5sN2', 'blog.example.io/…'],
]
function KeyScene({ inLabel, inBack, outLabel, outBack, view }: { inLabel: string; inBack: boolean; outLabel: string; outBack: boolean; view: KeyView }) {
  const { mode, rows, target, value, more } = view
  const step = 0.38
  const t0 = 0.6
  const endAt = mode === 'store' ? t0 + 0.5 : t0 + rows.length * step + (more ? 0.3 : 0)
  return (
    <div className="sc-stage sc-flow">
      <motion.div className="sc-flow-row" style={{ top: 14 }} initial={{ y: -16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: 'easeOut' }}>
        <span className="sc-flow-tag">in</span>
        <Packet label={short(inLabel)} back={inBack} />
      </motion.div>
      <div className={`sc-keys ${rows.some(([k]) => k.length > 8) ? "is-wide" : ""}`}>
        <div className="sc-keys-head">
          <span>{view.cols?.[0] ?? 'key'}</span>
          <span>{view.cols?.[1] ?? 'value'}</span>
        </div>
        {rows.map(([k, v], i) => {
          const isMatch = mode === 'push' || (mode === 'hit' && k === target)
          const at = t0 + i * step
          return (
            <motion.div
              key={k}
              className="sc-key-row"
              initial={{ backgroundColor: 'rgba(255,255,255,0)' }}
              animate={
                mode === 'store'
                  ? {}
                  : { backgroundColor: isMatch ? ['rgba(255,255,255,0)', '#fef3c7', '#dcfce7'] : ['rgba(255,255,255,0)', '#fef3c7', 'rgba(255,255,255,0)'] }
              }
              transition={{ delay: at, duration: isMatch ? 0.45 : step, times: [0, 0.4, 1] }}
            >
              <span className={`mono ${isMatch ? 'is-match' : ''}`}>{k}</span>
              <span className="mono muted">
                {mode === 'push' && (
                  <motion.b className="sc-push" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: at + 0.1, duration: 0.3 }}>
                    {value},{' '}
                  </motion.b>
                )}
                {v}
              </span>
              {mode !== 'store' && (
                <motion.b className={isMatch ? 'ok' : 'no'} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: at + step * 0.5, type: 'spring', stiffness: 420, damping: 18 }}>
                  {mode === 'push' ? '+' : isMatch ? '✓' : '✕'}
                </motion.b>
              )}
            </motion.div>
          )
        })}
        {mode === 'store' && (
          <motion.div className="sc-key-row is-new" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t0, type: 'spring', stiffness: 220, damping: 20 }}>
            <span className="mono is-match">{target}</span>
            <span className="mono">{value}</span>
            <b className="ok">+</b>
          </motion.div>
        )}
      </div>
      {(mode === 'miss' || (mode === 'push' && more)) && (
        <motion.span className="sc-keys-verdict" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: endAt - 0.2 }}>
          {mode === 'miss' ? `no match for ${target}` : more}
        </motion.span>
      )}
      {outLabel && (
        <motion.div className="sc-flow-row" style={{ top: 149 }} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: endAt + 0.35, type: 'spring', stiffness: 380, damping: 18 }}>
          <span className="sc-flow-tag">out</span>
          <Packet label={short(outLabel)} back={outBack} />
        </motion.div>
      )}
    </div>
  )
}

// ── news feed: Sam writes a post and taps Post
function ComposeScene({ packet }: { packet: string }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor sc-phone">
        <div className="sc-bar"><span className="sc-url">New post</span></div>
        <div className="sc-page">
          <div className="sc-input">
            <motion.span initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.9, ease: 'linear' }}>
              Just ran my first 10k 🏃
            </motion.span>
          </div>
          <motion.span className="sc-btn" animate={{ scale: [1, 1, 0.9, 1] }} transition={{ times: [0, 0.75, 0.85, 1], duration: 1.3 }}>
            Post
          </motion.span>
        </div>
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyOut('right', 1.15)}>
        <Packet label={packet} />
      </motion.div>
    </div>
  )
}

// ── news feed: Alex opens the app, which asks for the timeline
function OpenAppScene({ packet }: { packet: string }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor sc-phone">
        <div className="sc-bar"><span className="sc-url">Home</span></div>
        <div className="sc-page sc-feed">
          {[0, 1, 2].map((i) => (
            <motion.div key={i} className="sc-skel" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.1, repeat: Infinity, delay: i * 0.15 }} />
          ))}
        </div>
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyOut('right', 0.7)}>
        <Packet label={packet} />
      </motion.div>
    </div>
  )
}

// ── news feed: the timeline arrives with Sam's post on top
function FeedScene() {
  return (
    <div className="sc-stage">
      <div className="sc-monitor sc-phone">
        <div className="sc-bar"><span className="sc-url">Home</span></div>
        <div className="sc-page sc-feed">
          <motion.div className="sc-post is-new" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, type: 'spring', stiffness: 260, damping: 20 }}>
            <b>@sam</b> Just ran my first 10k 🏃
          </motion.div>
          <motion.div className="sc-post" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
            <b>@bo</b> coffee first ☕
          </motion.div>
        </div>
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyIn('right')}>
        <Packet label="200" back />
      </motion.div>
    </div>
  )
}

// ── knowledge assistant: Priya types a question
function AskScene({ packet }: { packet: string }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor">
        <div className="sc-bar"><span className="sc-url">Ask HR</span></div>
        <div className="sc-page">
          <div className="sc-input">
            <motion.span initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 1, ease: 'linear' }}>
              How many days of holiday do I get?
            </motion.span>
          </div>
          <motion.span className="sc-btn" animate={{ scale: [1, 1, 0.9, 1] }} transition={{ times: [0, 0.75, 0.85, 1], duration: 1.4 }}>
            Ask
          </motion.span>
        </div>
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyOut('right', 1.25)}>
        <Packet label={packet} />
      </motion.div>
    </div>
  )
}

// ── knowledge assistant: the answer arrives (with a source when retrieval is in place)
function AnswerScene({ grounded }: { grounded: boolean }) {
  return (
    <div className="sc-stage">
      <div className="sc-monitor">
        <div className="sc-bar"><span className="sc-url">Ask HR</span></div>
        <div className="sc-page sc-chat">
          <div className="sc-bubble is-me">How many days of holiday do I get?</div>
          <motion.div className="sc-bubble" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, type: 'spring', stiffness: 260, damping: 20 }}>
            {grounded ? (
              <>25 days plus bank holidays. <span className="sc-cite">UK handbook §6.1</span></>
            ) : (
              <>Typically 20–28 days, depending on your contract. <span className="sc-cite is-none">no source</span></>
            )}
          </motion.div>
        </div>
      </div>
      <motion.div className="sc-fly" style={{ left: 150, top: 92 }} {...flyIn('right')}>
        <Packet label="200" back />
      </motion.div>
    </div>
  )
}

// steps through a list one item at a time (each scene mounts fresh per stop, so this replays)
function useTicker(count: number, ms: number, delay = 0) {
  const [k, setK] = useState(-1)
  useEffect(() => {
    let n = -1
    let iv = 0
    const start = window.setTimeout(() => {
      iv = window.setInterval(() => {
        n += 1
        setK(n)
        if (n >= count) window.clearInterval(iv)
      }, ms)
    }, delay)
    return () => {
      window.clearTimeout(start)
      window.clearInterval(iv)
    }
  }, [count, ms, delay])
  return k
}

// "read code → cache lookup" → readCode(), cacheLookup()
function codeFromVerb(packet: string, verb: string, out: string): string[] {
  const call = (p: string) => {
    const w = p.replace(/[^a-zA-Z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 4)
    return w.length ? w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x.toLowerCase())).join('') + '()' : 'work()'
  }
  const steps = verb.split('→').map((x) => x.trim()).filter(Boolean).slice(0, 3)
  return [`on(${JSON.stringify(short(packet))}, async req => {`, ...steps.map((x) => `  await ${call(x)}`), `  return ${JSON.stringify(short(out))}`, '})']
}

// tint the tokens of one code line
function CodeLine({ text }: { text: string }) {
  const parts = text.split(/("[^"]*"|`[^`]*`?|\/\/.*$|\b(?:on|async|await|return|const|if|else)\b|[a-zA-Z_][a-zA-Z0-9_.]*(?=\())/g).filter((x) => x !== undefined && x !== '')
  return (
    <>
      {parts.map((t, i) => {
        const cls = /^["`]/.test(t) ? 'cs' : t.startsWith('//') ? 'cc' : /^(on|async|await|return|const|if|else)$/.test(t) ? 'ck' : /^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(t) && /[a-zA-Z]/.test(t) && text.includes(t + '(') ? 'cf' : ''
        return cls ? <span key={i} className={cls}>{t}</span> : <span key={i}>{t}</span>
      })}
    </>
  )
}

// ── API server: a tiny editor runs the handler line by line
function CodeScene({ inLabel, inBack, lines, outLabel, outBack }: { inLabel: string; inBack: boolean; lines: string[]; outLabel: string; outBack: boolean }) {
  const k = useTicker(lines.length, 380, 450)
  const done = k >= lines.length - 1
  return (
    <div className="sc-stage sc-flow">
      <motion.div className="sc-flow-row" style={{ top: 10 }} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.4 }}>
        <span className="sc-flow-tag">in</span>
        <Packet label={short(inLabel)} back={inBack} />
      </motion.div>
      <div className="sc-code">
        <div className="sc-code-tab"><i /><i /><i /><span>handler.ts</span></div>
        <div className="sc-code-body">
          {lines.map((l, i) => (
            <div key={i} className={`sc-code-line ${i === k ? 'is-on' : ''} ${i < k ? 'is-ran' : ''}`}>
              <span className="sc-ln">{i === k ? '▸' : i + 1}</span>
              <span className="sc-src"><CodeLine text={l} /></span>
            </div>
          ))}
        </div>
      </div>
      {outLabel && (
        <motion.div className="sc-flow-row" style={{ top: 150 }} initial={{ scale: 0.6, opacity: 0 }} animate={done ? { scale: 1, opacity: 1 } : { scale: 0.6, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 18 }}>
          <span className="sc-flow-tag">out</span>
          <Packet label={short(outLabel)} back={outBack} />
        </motion.div>
      )}
    </div>
  )
}

function streamFrom(out: string): [string, string, string][] {
  return out.replace(/^"|"$/g, '').split(/\s+/).filter(Boolean).slice(0, 7).map((w) => [w, '…', '…'])
}

// ── LLM: tokens light up a network, then the answer is written one word at a time,
// each picked from a few likely candidates
function ModelScene({ inLabel, words, outLabel, small }: { inLabel: string; words: [string, string, string][]; outLabel: string; small: boolean }) {
  const k = useTicker(words.length, small ? 340 : 520, 700)
  const cur = words[Math.min(Math.max(k, 0), words.length - 1)]
  const done = k >= words.length - 1
  const probs = [0.86, 0.09, 0.05]
  const layers = [4, 5, 5, 3]
  const X = (l: number) => 8 + l * 26
  const Y = (l: number, j: number) => 30 - ((layers[l] - 1) * 11) / 2 + j * 11
  return (
    <div className="sc-stage sc-flow">
      <motion.div className="sc-flow-row" style={{ top: 10 }} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.4 }}>
        <span className="sc-flow-tag">in</span>
        <Packet label={short(inLabel)} />
      </motion.div>
      <div className="sc-model">
        <svg className="sc-net" width="96" height="60" viewBox="0 0 96 60">
          {layers.slice(1).map((n, l) =>
            Array.from({ length: layers[l] }, (_, a) =>
              Array.from({ length: n }, (_, b) => <line key={`${l}-${a}-${b}`} x1={X(l)} y1={Y(l, a)} x2={X(l + 1)} y2={Y(l + 1, b)} className="net-edge" style={{ animationDelay: `${l * 0.12}s` }} />),
            ),
          )}
          {layers.map((n, l) =>
            Array.from({ length: n }, (_, j) => <circle key={`${l}-${j}`} cx={X(l)} cy={Y(l, j)} r={2.6} className="net-node" style={{ animationDelay: `${l * 0.12 + j * 0.03}s` }} />),
          )}
        </svg>
        <div className="sc-cands">
          <span className="sc-cands-h">next word</span>
          {k >= 0 &&
            cur.map((w, i) => (
              <motion.div key={`${k}-${i}`} className={`sc-cand ${i === 0 ? 'is-pick' : ''}`} initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}>
                <b>{w}</b>
                <span className="sc-cand-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${probs[i] * 100}%` }} transition={{ duration: 0.25 }} /></span>
                <em>{Math.round(probs[i] * 100)}%</em>
              </motion.div>
            ))}
        </div>
      </div>
      <div className="sc-stream">
        {words.slice(0, k + 1).map((w, i) => (
          <motion.span key={i} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}>{w[0]} </motion.span>
        ))}
        {!done && <span className="sc-caret" />}
      </div>
      {outLabel && (
        <motion.div className="sc-flow-row" style={{ top: 150 }} initial={{ scale: 0.6, opacity: 0 }} animate={done ? { scale: 1, opacity: 1 } : { scale: 0.6, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 18 }}>
          <span className="sc-flow-tag">out</span>
          <Packet label="answer" />
        </motion.div>
      )}
    </div>
  )
}

function serverVerb(packet: string, out: string | undefined, body: string): string {
  if (packet === 'short link request') return out === 'cache lookup' ? 'read code → cache lookup' : 'read code → DB lookup'
  if (packet === 'long URL to shorten') return out === 'code request' ? 'needs a unique code' : 'makes a random code'
  if (packet === 'not found') return 'cache missed → ask the DB'
  if (packet === 'new code') return 'pair code with long URL'
  if (packet === 'saved') return 'build the reply'
  if (body.includes('in the cache')) return 'save to cache → make a redirect'
  return 'turn it into a redirect'
}
