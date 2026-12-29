import { motion } from 'motion/react'
import { useState } from 'react'
import { listModels, PROVIDERS, providerOf, settings, type ProviderId, type TutorMode } from '../llm/client'

// Choose the tutor: the offline script, or an LLM tutor (player's own key) that follows a lesson plan and writes its own questions.
export function TutorSettings({ onClose, onSaved, title = 'Tutor', action = 'Save' }: { onClose: () => void; onSaved: (mode: TutorMode) => void; title?: string; action?: string }) {
  const [mode, setMode] = useState<TutorMode>(settings.mode())
  const [provider, setProvider] = useState<ProviderId>(settings.provider())
  const [key, setKey] = useState(settings.key())
  const [models, setModels] = useState<string[]>(settings.model() ? [settings.model()] : [])
  const [model, setModel] = useState(settings.model())
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; text?: string }>({ kind: 'idle' })

  const connect = async () => {
    setStatus({ kind: 'busy' })
    try {
      const ms = await listModels(provider, key.trim())
      if (!ms.length) throw new Error(`Connected, but ${providerOf(provider).name} listed no chat models for this key.`)
      setModels(ms)
      setModel((m) => (m && ms.includes(m) ? m : ms[0]))
      setStatus({ kind: 'ok', text: `Connected · ${ms.length} models` })
    } catch (e) {
      setStatus({ kind: 'err', text: e instanceof Error ? e.message : String(e) })
    }
  }

  const canSave = mode === 'scripted' || (key.trim() && model.trim())
  const save = () => {
    settings.save({ key: key.trim(), model: model.trim(), mode, provider })
    onSaved(mode)
  }

  return (
    <div className="modal-scrim" onClick={onClose}>
      <motion.div className="modal" onClick={(e) => e.stopPropagation()} initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}>
        <div className="modal-title">{title}</div>
        <div className="mode-pick">
          <button className={mode === 'scripted' ? 'is-on' : ''} onClick={() => setMode('scripted')}>
            <b>Scripted</b>
            <span>Offline. A fixed script with set questions.</span>
          </button>
          <button className={mode === 'llm' ? 'is-on' : ''} onClick={() => setMode('llm')}>
            <b>LLM tutor</b>
            <span>Follows a lesson plan, reacts to what you build and writes its own questions.</span>
          </button>
        </div>

        {mode === 'llm' && (
          <div className="modal-fields">
            <label className="field">
              <span>Provider</span>
              <select
                value={provider}
                onChange={(e) => {
                  setProvider(e.target.value as ProviderId)
                  setModels([])
                  setModel('')
                  setStatus({ kind: 'idle' })
                }}
              >
                {PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{providerOf(provider).name} API key</span>
              <div className="field-row">
                <input
                  type="password"
                  placeholder={providerOf(provider).keyHint}
                  value={key}
                  onChange={(e) => {
                    setKey(e.target.value)
                    setStatus({ kind: 'idle' })
                  }}
                />
                <button className="btn-ghost" disabled={!key.trim() || status.kind === 'busy'} onClick={connect}>
                  {status.kind === 'busy' ? 'Checking…' : 'Connect'}
                </button>
              </div>
              <span className="muted small">
                Get one at{' '}
                <a href={`https://${providerOf(provider).keyUrl}`} target="_blank" rel="noreferrer">
                  {providerOf(provider).keyUrl}
                </a>
                .
              </span>
            </label>
            <label className="field">
              <span>Model</span>
              <input list="llm-models" placeholder={models.length ? 'Pick or type a model' : 'Connect to load models, or type one'} value={model} onChange={(e) => setModel(e.target.value)} />
              <datalist id="llm-models">
                {models.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </label>
            <div className="privacy-note">Your key is stored only in this browser and sent only to {providerOf(provider).name}. Full Loop has no server.</div>
            {status.text && <div className={`modal-status ${status.kind}`}>{status.text}</div>}
          </div>
        )}

        <div className="modal-foot">
          {settings.key() && (
            <button
              className="link-danger"
              onClick={() => {
                settings.save({ key: '', mode: 'scripted' })
                onSaved('scripted')
              }}
            >
              Forget key
            </button>
          )}
          <span className="grow" />
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={!canSave} onClick={save}>
            {action}
          </button>
        </div>
      </motion.div>
    </div>
  )
}
