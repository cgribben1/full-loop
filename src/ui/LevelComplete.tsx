import { motion } from 'motion/react'
import { useState } from 'react'
import type { SimResult } from '../sim'

// Shown when a level is finished: what you built, and a way to share it.
export function LevelComplete({ title, sim, next, onNext, onExit, onClose }: { title: string; sim: SimResult; next?: string; onNext?: () => void; onExit: () => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const url = location.origin + import.meta.env.BASE_URL
  const text = `I just practised the ${title.toLowerCase()} system design question in Full Loop, hands-on interview prep for AI engineers.`
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Full Loop', text, url })
        return
      } catch {
        /* closed, or not allowed: fall back to copying */
      }
    }
    await navigator.clipboard.writeText(`${text} ${url}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="modal-scrim" onClick={onClose}>
      <motion.div className="modal level-complete" onClick={(e) => e.stopPropagation()} initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
        <div className="lc-badge">✓</div>
        <div className="lc-kicker">Level complete</div>
        <h2>{title}</h2>
        <p className="muted">You built it from an empty canvas and scaled it through every stage.</p>
        <div className="lc-metrics">
          {sim.checks.map((c) => (
            <div key={c.key} className={c.pass ? 'is-pass' : 'is-fail'}>
              <span>{c.label}</span>
              <b>{c.value}</b>
            </div>
          ))}
        </div>
        <div className="lc-share">
          <button className="btn-primary" onClick={share}>{copied ? 'Copied to clipboard' : 'Share'}</button>
          <a className="btn-ghost" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">Post on X</a>
          <a className="btn-ghost" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">LinkedIn</a>
        </div>
        <div className="modal-foot">
          <button className="btn-ghost" onClick={onExit}>Back to levels</button>
          <span className="grow" />
          {next && onNext && <button className="btn-primary" onClick={onNext}>Next: {next} →</button>}
        </div>
      </motion.div>
    </div>
  )
}

// First time in a level: how to play, in three lines.
export function FirstRunHint({ onClose }: { onClose: () => void }) {
  return (
    <motion.div className="first-hint" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }}>
      <b>How to play</b>
      <ol>
        <li>Answer the tutor's questions on the left.</li>
        <li>Click or drag parts from the <b>Parts</b> list, then drag from one part to another to connect them.</li>
        <li>Turn on <b>traffic</b> (top right) to test your design against the scorecard, then fix what breaks.</li>
      </ol>
      <button className="btn-primary" onClick={onClose}>Got it</button>
    </motion.div>
  )
}
