import { ENGAGE_WORDS, SCENARIOS } from '../engage/scenario'
// Small looping illustration of what each level builds, shown at the top of its card on the start screen.

function ShortenerArt() {
  return (
    <div className="art art-short">
      <div className="art-url art-long">
        <span className="art-lock" />
        <span className="art-url-text">example-shop.com/products/shoes/running/mens?colour=blue&amp;size=10&amp;ref=newsletter</span>
      </div>
      <div className="art-squeeze">
        <span className="art-arrow" />
        <span className="art-chip">shorten</span>
        <span className="art-arrow" />
      </div>
      <div className="art-url art-tiny">
        <b>sho.rt/3xK9pQ</b>
        <span className="art-copied">Copied ✓</span>
        <span className="art-cursor" />
      </div>
    </div>
  )
}

function RagArt() {
  const doc = (i: number, title: string) => (
    <div className="art-doc" style={{ ['--i' as string]: i }}>
      <b>{title}</b>
      <i /><i className={i === 1 ? 'art-hit' : ''} /><i />
    </div>
  )
  return (
    <div className="art art-rag">
      <div className="art-docs">
        {doc(0, 'Expenses')}
        {doc(1, 'UK handbook')}
        {doc(2, 'IT policy')}
        <span className="art-chunk" />
      </div>
      <div className="art-chatwin">
        <div className="art-q">How many days of holiday do I get?</div>
        <div className="art-a">
          <span className="art-typing"><i /><i /><i /></span>
          <span className="art-answer">25 days + bank holidays <em>§6.1</em></span>
        </div>
      </div>
    </div>
  )
}

// each engagement gets its own industry scene and colour
const ENGAGE_SCENE: Record<string, { tint: string; ink: string; icon: React.ReactNode; tag: string }> = {
  retail: {
    tint: '#f4f3f0',
    ink: '#c2410c',
    tag: 'Retail',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 18h32l-3-8H11z" />
        <path d="M8 18c0 3 2 5 5.3 5s5.4-2 5.4-5c0 3 2 5 5.3 5s5.3-2 5.3-5c0 3 2.1 5 5.4 5S40 21 40 18" />
        <path d="M11 23v15h26V23" />
        <rect x="20" y="29" width="8" height="9" />
      </svg>
    ),
  },
  factory: {
    tint: '#f4f3f0',
    ink: '#0f766e',
    tag: 'Factory',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 40V22l10 6v-6l10 6v-6l10 6V10h6v30z" />
        <path d="M12 34h4M22 34h4M32 34h4" />
      </svg>
    ),
  },
  pharma: {
    tint: '#f4f3f0',
    ink: '#9d174d',
    tag: 'Pharma',
    icon: (
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="9" y="17" width="30" height="14" rx="7" transform="rotate(-35 24 24)" />
        <path d="M19.5 16.5l8 11.5" />
      </svg>
    ),
  },
}

function EngageArt({ id }: { id: string }) {
  const sc = SCENARIOS.find((s) => `eng:${s.id}` === id) ?? SCENARIOS[0]
  const scene = ENGAGE_SCENE[sc.id] ?? ENGAGE_SCENE.retail
  const lead = sc.people[0]
  return (
    <div className="art art-eng2" style={{ background: scene.tint, ['--ink' as string]: scene.ink }}>
      <div className="eng2-tile">
        <span className="eng2-icon">{scene.icon}</span>
        <span className="eng2-tag">{scene.tag}</span>
      </div>
      <div className="eng2-right">
        <div className="eng2-say">
          <span className="art-face eng2-lead" style={{ background: lead.tone }}>{lead.initials}</span>
          <div className="eng2-bubble" dangerouslySetInnerHTML={{ __html: sc.quote }} />
        </div>
        <div className="eng2-row">
          <div className="eng2-people">
            {sc.people.slice(1).map((p, k) => (
              <span key={p.id} className="art-face" style={{ background: p.tone, ['--i' as string]: k }}>{p.initials}</span>
            ))}
          </div>
          <div className="eng2-weeks" style={{ ['--n' as string]: sc.weeks }}>
            {Array.from({ length: sc.weeks }, (_, w) => <i key={w} style={{ ['--i' as string]: w }} />)}
            <b>{(sc.words ?? ENGAGE_WORDS).board}</b>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LevelArt({ id }: { id: string }) {
  if (id.startsWith('eng:')) return <EngageArt id={id} />
  if (id === 'shortener') return <ShortenerArt />
  if (id === 'rag') return <RagArt />
  return null
}
