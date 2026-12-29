import { useState } from 'react'
import { CATEGORY_META, type Category, type PartDef } from '../data/components'
import { PartIcon } from './PartIcon'

const ORDER: Category[] = ['client', 'cdn', 'lb', 'compute', 'auth', 'cache', 'llm', 'vector', 'database', 'idgen', 'stream', 'worker', 'storage', 'human', 'erp']

export function Palette({ parts, onAdd }: { parts: PartDef[]; onAdd: (partId: string) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({ client: true, compute: true, database: true })
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()

  return (
    <aside className="palette">
      <div className="palette-head">
        <span>Parts</span>
        <span className="muted small">drag or click</span>
      </div>
      <input className="search" placeholder="Search parts…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="palette-body">
        {ORDER.map((cat) => {
          const items = parts.filter(
            (p) => p.category === cat && (!query || `${p.name} ${p.vendor}`.toLowerCase().includes(query)),
          )
          if (!items.length) return null
          const isOpen = query ? true : open[cat]
          return (
            <div key={cat} className="pgroup">
              <button className="pgroup-head" onClick={() => setOpen((o) => ({ ...o, [cat]: !o[cat] }))}>
                <span className={`chev ${isOpen ? 'is-open' : ''}`}>›</span>
                {CATEGORY_META[cat].label}
                <span className="count">{items.length}</span>
              </button>
              {isOpen &&
                items.map((p) => (
                  <div
                    key={p.id}
                    className="pitem"
                    draggable
                    title={p.blurb}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-part', p.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={() => onAdd(p.id)}
                  >
                    <PartIcon icon={p.icon} tone={CATEGORY_META[p.category].tone} size={14} />
                    <span className="pitem-name">{p.name}</span>
                    <span className="pitem-vendor">{p.vendor.split(' · ')[0]}</span>
                  </div>
                ))}
            </div>
          )
        })}
      </div>
    </aside>
  )
}
