import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import type { Level } from '../levels/types'
import type { Scenario } from '../engage/scenario'
import { progressOf } from '../progress'
import { hasScript } from '../engage/scripted'
import { LevelArt } from './LevelArt'
import { GlassLogo } from './GlassLogo'
import { TOPIC, saved } from '../interview/topics'

// Start screen: pick a level. Each level starts from an empty canvas.
// the logo shrinks on short windows so the whole start screen fits without scrolling
function useLogoSize(home: boolean) {
  const pick = () => home
    ? Math.round(Math.max(140, Math.min(300, (window.innerHeight - 380) * 0.6)))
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
  { id: 'design', label: 'System design', sub: 'The design round: build an AI system, scale it and explain your choices', go: 'Start practising' },
  { id: 'client', label: 'Client case', sub: 'The case round: find the real problem, handle stakeholders and scope the work', go: 'Start a case' },
  { id: 'mock', label: 'Socratic tutor', sub: 'A tutor that teaches by asking questions, inspired by Jane Street\'s Socratic tutor', go: 'Start a session' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

// the open section survives a trip into a level and back
const SEC_KEY = 'sdg.picker.section'

export function LevelPicker({ levels, scenarios = [], onPick }: { levels: Level[]; scenarios?: Scenario[]; onPick: (id: string) => void }) {
  const [sec, setSec] = useState<SectionId | null>(() => (sessionStorage.getItem(SEC_KEY) as SectionId | null) || null)
  const open = (id: SectionId | null) => {
    setSec(id)
    if (id) sessionStorage.setItem(SEC_KEY, id)
    else sessionStorage.removeItem(SEC_KEY)
  }
  const logo = useLogoSize(!sec)
  const design = levels.filter((l) => (l.section ?? 'design') === 'design')
  const current = SECTIONS.find((x) => x.id === sec)

  return (
    <div className={`picker ${sec ? 'is-section' : 'is-home'}`}>
      <div className="picker-head">
        <GlassLogo key={logo} size={logo} />
        <div className="picker-mark">FULL LOOP</div>
        <h1>Hands-on interview prep for AI engineers</h1>
        <p className="picker-sub">Don't just read about it. Design the system, run the client case and learn by answering.</p>
        <div className="phone-note">Best on a laptop or desktop: building needs a bigger screen.</div>
      </div>

      {!current ? (
        <div className="picker-choices">
          {SECTIONS.map((x, i) => (
            <motion.button
              key={x.id}
              className="picker-choice"
              onClick={() => open(x.id)}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 * i }}
            >
              <b>{x.label}</b>
              <span>{x.sub}</span>
              <em>{x.go} →</em>
            </motion.button>
          ))}
        </div>
      ) : (
        <section key={current.id} className="picker-section">
          <div className="picker-sec-head">
            <button className="picker-back" onClick={() => open(null)}>← Back</button>
            {current.id !== 'mock' && <><b>{current.label}</b> <span>{current.sub}</span></>}
          </div>
          {current.id === 'mock' ? (
            <TutorIntro onStart={() => onPick('tutor')} />
          ) : (
          <div className="picker-grid">
            {current.id === 'design'
              ? design.map((l, i) => (
                  <motion.button
                    key={l.id}
                    className={`level-card ${l.classic ? 'is-warmup' : ''}`}
                    onClick={() => onPick(l.id)}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.06 * i }}
                  >
                    <LevelArt id={l.id} />
                    <div className="level-num">{l.classic ? 'Warm-up' : `Level ${design.filter((d) => !d.classic).indexOf(l) + 1}`}{l.classic ? <span className="level-badge">Classic · no AI</span> : <span className="level-badge is-ai">AI system</span>}{l.independent && <span className="level-badge">Independent</span>}<LevelProgress id={l.id} stages={l.stages.length} /></div>
                    <div className="level-title">{l.title}</div>
                    <div className="level-tag">{l.tagline}</div>
                    <div className="level-foot">
                      <span className="muted">{l.stages.length} stages</span>
                      <span className="level-go">Start →</span>
                    </div>
                  </motion.button>
                ))
              : scenarios.map((s, i) => (
                  <motion.button
                    key={s.id}
                    className="level-card"
                    onClick={() => onPick(`eng:${s.id}`)}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.06 * i }}
                  >
                    <LevelArt id={`eng:${s.id}`} />
                    <div className="level-num">{`Case ${i + 1}`}{hasScript(s) ? <span className="level-badge is-ok">No key needed</span> : <span className="level-badge">Needs an API key</span>}</div>
                    <div className="level-title">{s.client}: {s.title}</div>
                    <div className="level-tag">{s.tagline}</div>
                    <div className="level-foot">
                      <span className="muted">{s.weeks} weeks · {s.people.length} stakeholders</span>
                      <span className="level-go">Start →</span>
                    </div>
                  </motion.button>
                ))}
          </div>
          )}
        </section>
      )}
    </div>
  )
}

function LevelProgress({ id, stages }: { id: string; stages: number }) {
  const p = progressOf(id)
  if (p.done) return <span className="level-badge is-ok">Completed ✓</span>
  if (p.reached > 0) return <span className="level-badge">{`Stage ${Math.min(p.reached + 1, stages)} of ${stages}`}</span>
  return null
}

// Socratic tutor: what it is and how it works, then one button in
const HOW = [
  ['Finds your level', 'A few questions first, one at a time, to see what you already know.'],
  ['Only asks', 'No lectures and no answers. Get something wrong and you get a narrower question.'],
  ['Tracks your skills', 'Each area scored 0 to 5, earned over several checks, with surprise reviews.'],
  ['Ends with a test', 'A final assessment once every area reaches the target.'],
]
function TutorIntro({ onStart }: { onStart: () => void }) {
  const resume = saved(TOPIC).length > 0
  return (
    <motion.div className="tutor-intro" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <span className="tutor-eyebrow">Learn by answering</span>
      <h2>Socratic tutor</h2>
      <p className="tutor-lede">One session across AI engineering: system design, LLM fundamentals and client cases. Inspired by Jane Street's Socratic tutor.</p>
      <dl className="tutor-how">
        {HOW.map(([t, d]) => (
          <div key={t}>
            <dt>{t}</dt>
            <dd>{d}</dd>
          </div>
        ))}
      </dl>
      <div className="tutor-foot">
        <button className="btn-primary tutor-go" onClick={onStart}>
          {resume ? 'Resume session →' : 'Start session →'}
        </button>
        <span className="tutor-note">Needs an API key · saved in this browser</span>
      </div>
    </motion.div>
  )
}
