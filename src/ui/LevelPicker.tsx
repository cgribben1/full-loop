import { useEffect, useState } from 'react'
import type { Level } from '../levels/types'
import type { Scenario } from '../engage/scenario'
import { progressOf } from '../progress'
import { GlassLogo } from './GlassLogo'
import { LevelArt } from './LevelArt'
import { TOPIC, saved } from '../interview/topics'

// Start screen: the three sections as a plain list, then each section's levels or cases.
// the logo shrinks on short windows so the whole start screen fits without scrolling
function useLogoSize(home: boolean) {
  const pick = () => home
    ? Math.round(Math.max(100, Math.min(180, (window.innerHeight - 420) * 0.4)))
    : Math.round(Math.max(72, Math.min(140, (window.innerHeight - 700) * 0.6)))
  const [size, setSize] = useState(pick)
  useEffect(() => {
    const on = () => setSize(pick())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [home])
  useEffect(() => setSize(pick()), [home])
  return size
}

const SECTIONS = [
  { id: 'design', label: 'System design', sub: 'Build an AI system on a canvas, push traffic through it and fix what breaks.' },
  { id: 'client', label: 'Client case', sub: 'Find the real problem, handle stakeholders and scope the work.' },
  { id: 'mock', label: 'Socratic tutor', sub: "A tutor that only asks questions, inspired by Jane Street's Socratic tutor." },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

// the open section survives a trip into a level and back
const SEC_KEY = 'sdg.picker.section'

type Row = { id: string; label: string; title: string; sub: string; meta: React.ReactNode; art?: boolean; icon?: React.ReactNode }

export function LevelPicker({ levels, scenarios = [], onPick }: { levels: Level[]; scenarios?: Scenario[]; onPick: (id: string) => void }) {
  const [sec, setSec] = useState<SectionId | null>(() => (sessionStorage.getItem(SEC_KEY) as SectionId | null) || null)
  const open = (id: SectionId | null) => {
    setSec(id)
    if (id) sessionStorage.setItem(SEC_KEY, id)
    else sessionStorage.removeItem(SEC_KEY)
  }
  const logo = useLogoSize(true)
  const design = levels.filter((l) => (l.section ?? 'design') === 'design')
  const current = SECTIONS.find((x) => x.id === sec)

  if (!current)
    return (
      <div className="picker is-home">
        <div className="picker-head">
          <GlassLogo size={logo} />
          <div className="picker-mark">FULL LOOP</div>
          <h1>Hands-on interview prep for AI engineers</h1>
          <div className="phone-note">Best on a laptop or desktop: building needs a bigger screen.</div>
        </div>
        <div className="menu">
          <ul className="menu-list">
            {SECTIONS.map((x) => (
              <li key={x.id}>
                <button className="menu-row is-home" onClick={() => open(x.id)}>
                  <SectionIcon id={x.id} />
                  <span className="menu-main">
                    <b>{x.label}</b>
                    <span>{x.sub}</span>
                  </span>
                  <span className="menu-arrow" aria-hidden>→</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    )

  const rows: Row[] =
    current.id === 'design'
      ? design.map((l) => ({
          id: l.id,
          label: l.classic ? 'Warm-up' : 'AI system',
          title: l.title,
          sub: l.tagline,
          meta: <LevelProgress id={l.id} stages={l.stages.length} />,
          art: true,
        }))
      : scenarios.map((s, i) => ({
          id: `eng:${s.id}`,
          label: `Case ${i + 1}`,
          title: s.client,
          sub: s.tagline,
          meta: `${s.weeks} weeks`,
          icon: <CaseIcon id={s.id} />,
        }))

  return (
    <div className="picker is-section">
      <div className="menu">
        <button className="menu-back" onClick={() => open(null)}>← Full Loop</button>
        {current.id === 'mock' ? (
          <TutorIntro onStart={() => onPick('tutor')} />
        ) : (
          <>
            <h2 className="menu-title">{current.label}</h2>
            <p className="menu-sub">{current.sub}</p>
            <ul className="menu-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <button className={`menu-row ${r.art ? 'has-art' : r.icon ? 'has-icon' : ''}`} onClick={() => onPick(r.id)}>
                    {r.art ? <LevelArt id={r.id} /> : r.icon ?? <span className="menu-label">{r.label}</span>}
                    <span className="menu-main">
                      {(r.art || r.icon) && <span className="menu-label">{r.label}</span>}
                      <b>{r.title}</b>
                      <span>{r.sub}</span>
                    </span>
                    <span className="menu-meta">{r.meta}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

// a line drawing per client case, in the same style as the section icons
function CaseIcon({ id }: { id: string }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <span className={`menu-icon case-${id}`} aria-hidden>
      {id === 'retail' ? (
        // a chat bubble with a typing indicator: a retailer that wants a chatbot
        <svg {...common}>
          <path d="M5 4.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5L7 20.5v-4H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z" />
          <path className="icon-wire" d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" strokeWidth={2.6} />
        </svg>
      ) : (
        // a pitch: a presentation board with a rising line
        <svg {...common}>
          <rect x="3" y="4" width="18" height="12" rx="1.5" />
          <path className="icon-wire" d="m6.5 13 3.5-3.5 2.5 2.5 5-5" />
          <path d="M12 16v4M8.5 20.5h7" />
        </svg>
      )}
    </span>
  )
}

// one line drawing per section, same stroke and grid, drawn in ink
function SectionIcon({ id }: { id: SectionId }) {
  const common = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <span className={`menu-icon icon-${id}`} aria-hidden>
      {id === 'design' ? (
        // three parts wired left to right
        <svg {...common}>
          <rect x="2.5" y="9" width="5" height="6" rx="1.5" />
          <rect x="16.5" y="3.5" width="5" height="6" rx="1.5" />
          <rect x="16.5" y="14.5" width="5" height="6" rx="1.5" />
          <path className="icon-wire" d="M7.5 12h4M11.5 12V6.5h5M11.5 12v5.5h5" />
        </svg>
      ) : id === 'client' ? (
        // two people talking
        <svg {...common}>
          <circle cx="8" cy="8" r="3" />
          <path d="M3 19c.6-3 2.6-4.5 5-4.5s4.4 1.5 5 4.5" />
          <path className="icon-wire" d="M15 4.5h5.5a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1H18l-2 1.8V10h-1a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1z" />
        </svg>
      ) : (
        // a mortarboard
        <svg {...common}>
          <path d="M12 4.5 2.5 9 12 13.5 21.5 9z" />
          <path className="icon-wire" d="M6.5 11v4.2c1.4 1.5 3.3 2.3 5.5 2.3s4.1-.8 5.5-2.3V11" />
          <path d="M21.5 9v5" />
        </svg>
      )}
    </span>
  )
}

function LevelProgress({ id, stages }: { id: string; stages: number }) {
  const p = progressOf(id)
  if (p.done) return <span className="is-done">Completed</span>
  if (p.reached > 0) return `Stage ${Math.min(p.reached + 1, stages)} of ${stages}`
  return `${stages} stages`
}

// the teaching loop: one circle, whatever the answer
const LX = 120, LY = 92, LR = 62
const loopAt = (deg: number) => [LX + LR * Math.cos((deg * Math.PI) / 180), LY + LR * Math.sin((deg * Math.PI) / 180)] as const
const LOOP = [
  { deg: -90, label: 'Asks a question', sub: 'one at a time', ink: true },
  { deg: 30, label: 'You answer', sub: 'in your own words', ink: false },
  { deg: 150, label: 'Follows up', sub: 'never the answer', ink: false },
]
function loopArc(from: number, to: number) {
  const [x1, y1] = loopAt(from + 30)
  const [x2, y2] = loopAt(to - 30)
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} A${LR} ${LR} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

// Socratic tutor, as the skill runs it: placement, a teaching loop per subskill, then mastery
const MAP = [['Subskill A', 4], ['Subskill B', 2], ['Subskill C', 1]] as const
function TutorFlow() {
  return (
    <div className="tflow">
      <section className="tflow-phase">
        <h3><i>1</i>Placement</h3>
        <ol className="tflow-steps">
          <li>Splits the topic into 4–10 subskills</li>
          <li>Asks 3–5 diagnostic questions, teaching nothing yet</li>
          <li>Scores each subskill 0–5
            <span className="tflow-map" aria-hidden>
              {MAP.map(([n, v]) => (
                <span key={n}><em>{n}</em><span className="tflow-bar"><span style={{ width: `${v * 20}%` }} /></span></span>
              ))}
            </span>
          </li>
        </ol>
      </section>
      <span className="tflow-arrow" aria-hidden />
      <section className="tflow-phase is-loop">
        <h3><i>2</i>Teaching loop</h3>
        <svg className="tflow-cycle" viewBox="0 0 240 180" role="img" aria-label="Ask a question, you answer, the tutor follows up, and round again">
          <defs>
            <marker id="tf-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M1 1 8 5 1 9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </marker>
          </defs>
          {LOOP.map((n, i) => (
            <path key={n.label} className="tflow-line" d={loopArc(n.deg, LOOP[(i + 1) % LOOP.length].deg + (i === LOOP.length - 1 ? 360 : 0))} markerEnd="url(#tf-head)" />
          ))}
          {LOOP.map((n, i) => {
            const [x, y] = loopAt(n.deg)
            return (
              <g key={n.label} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                <rect x="-46" y="-16" width="92" height="32" rx="8" className={`tflow-node ${n.ink ? 'is-ink' : ''}`} style={{ animationDelay: `${i * 2}s` }} />
                <text y="-2" className={`tflow-node-t ${n.ink ? 'is-ink' : ''}`}>{n.label}</text>
                <text y="10" className={`tflow-node-s ${n.ink ? 'is-ink' : ''}`}>{n.sub}</text>
              </g>
            )
          })}
          <text x={LX} y={LY + 4} className="tflow-mid">repeat</text>
        </svg>
      </section>
      <span className="tflow-arrow" aria-hidden />
      <section className="tflow-phase">
        <h3><i>3</i>Mastery</h3>
        <ol className="tflow-steps">
          <li>Every subskill reaches 4/5</li>
          <li>A final mixed test: one question per subskill, plus a problem that ties them together</li>
          <li>Pass: your final map and weakest areas</li>
        </ol>
      </section>
    </div>
  )
}

function TutorIntro({ onStart }: { onStart: () => void }) {
  const resume = saved(TOPIC).length > 0
  return (
    <div className="tutor-intro">
      <h2 className="menu-title">Socratic tutor - how it works</h2>
      <p className="menu-sub">Socrates rarely gave his students answers. He asked question after question until they found the gaps in their own thinking and reasoned their way to the truth. That's the Socratic method, and this tutor follows it, built on Jane Street's Socratic tutor skill.</p>
      <p className="menu-sub tutor-why">Here it's used to teach AI engineering. Working an idea out yourself makes it stick far better than reading about it, so when an interviewer pushes on it, you can explain it in your own words.</p>
      <TutorFlow />
      <div className="tutor-foot">
        <button className="btn-primary tutor-go" onClick={onStart}>
          {resume ? 'Resume session' : 'Start session'}
        </button>
        <span className="tutor-note">Progress is saved in this browser</span>
      </div>
    </div>
  )
}
