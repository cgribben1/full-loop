// A small client for the LLM providers the tutor and engagements can use. The player brings their own key;
// calls go straight from the browser to the provider (all of these allow it), so a static host works.

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string }

export type ProviderId = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'deepseek'
type Provider = { id: ProviderId; name: string; base: string; style: 'openai' | 'anthropic'; keyHint: string; keyUrl: string; prefer: RegExp; filter?: RegExp }
export const PROVIDERS: Provider[] = [
  { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', style: 'openai', keyHint: 'sk-…', keyUrl: 'platform.openai.com/api-keys', prefer: /^gpt-[\d.]+-mini$/, filter: /^(gpt|o\d)/ },
  { id: 'anthropic', name: 'Anthropic', base: 'https://api.anthropic.com/v1', style: 'anthropic', keyHint: 'sk-ant-…', keyUrl: 'console.anthropic.com', prefer: /sonnet/ },
  { id: 'gemini', name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', style: 'openai', keyHint: 'AIza…', keyUrl: 'aistudio.google.com/apikey', prefer: /flash(?!.*(lite|image|tts|live))/, filter: /gemini/ },
  { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', style: 'openai', keyHint: 'sk-or-…', keyUrl: 'openrouter.ai/keys', prefer: /^deepseek\/deepseek-chat|gemini-.*flash/ },
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com', style: 'openai', keyHint: 'sk-…', keyUrl: 'platform.deepseek.com', prefer: /flash|chat/, filter: /deepseek/ },
]
export const providerOf = (id: string) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]

const KEY = 'sdg.llm.key'
const MODEL = 'sdg.llm.model'
const MODE = 'sdg.tutor.mode'
const PROVIDER = 'sdg.llm.provider'

export type TutorMode = 'scripted' | 'llm'
export const settings = {
  key: () => localStorage.getItem(KEY) ?? '',
  model: () => localStorage.getItem(MODEL) ?? '',
  // keys saved before there was a choice of provider were DeepSeek keys
  provider: (): ProviderId => (localStorage.getItem(PROVIDER) as ProviderId) || 'deepseek',
  mode: (): TutorMode => (localStorage.getItem(MODE) === 'llm' && localStorage.getItem(KEY) ? 'llm' : 'scripted'),
  save: (s: { key?: string; model?: string; mode?: TutorMode; provider?: ProviderId }) => {
    if (s.key !== undefined) (s.key ? localStorage.setItem(KEY, s.key) : localStorage.removeItem(KEY))
    if (s.model !== undefined) localStorage.setItem(MODEL, s.model)
    if (s.mode !== undefined) localStorage.setItem(MODE, s.mode)
    if (s.provider !== undefined) localStorage.setItem(PROVIDER, s.provider)
  },
}

export class LlmError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// plain-English errors for the things that actually go wrong
async function fail(p: Provider, res: Response): Promise<never> {
  let detail = ''
  try {
    const j = await res.json()
    detail = j?.error?.message ?? j?.[0]?.error?.message ?? ''
  } catch {
    /* not JSON */
  }
  const msg =
    res.status === 401 || res.status === 403
      ? `${p.name} rejected the API key. Check it in LLM settings.`
      : res.status === 402
        ? `Your ${p.name} account is out of credit.`
        : res.status === 429
          ? `${p.name} is rate-limiting this key, or it's out of credit. Wait a moment and try again.`
          : res.status === 404
            ? `${p.name} doesn't recognise that model. Pick another in LLM settings.`
            : res.status >= 500
              ? `${p.name} is having problems right now (${res.status}). Try again shortly.`
              : detail || `${p.name} returned an error (${res.status}).`
  throw new LlmError(res.status, msg)
}

async function call(p: Provider, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new LlmError(0, `Couldn't reach ${p.name}. Check your internet connection.`)
  }
}

const headers = (p: Provider, key: string): Record<string, string> =>
  p.style === 'anthropic'
    ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'Content-Type': 'application/json' }
    : { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

// Chat models on the account, best default first.
export async function listModels(provider: ProviderId, key: string): Promise<string[]> {
  if (import.meta.env.DEV && key === 'mock') return ['mock-model']
  const p = providerOf(provider)
  const res = await call(p, `${p.base}/models${p.style === 'anthropic' ? '?limit=100' : ''}`, { headers: headers(p, key) })
  if (!res.ok) await fail(p, res)
  const j = await res.json()
  let ids: string[] = (j?.data ?? []).map((m: { id: string }) => m.id.replace(/^models\//, ''))
  if (p.filter) ids = ids.filter((id) => p.filter!.test(id))
  ids = ids.filter((id) => !/embed|whisper|tts|dall-e|image|audio|realtime|moderation|transcribe|search/i.test(id))
  const rank = (id: string) => (p.prefer.test(id) ? 0 : 1)
  return ids.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

// Streams the reply; onText gets the full text so far. Resolves with the final text.
// json: ask for a JSON object back where the provider supports it (the prompt always describes the shape too).
export async function chat(key: string, model: string, messages: ChatMsg[], onText: (t: string) => void, signal?: AbortSignal, json = false, maxTokens = 2000): Promise<string> {
  if (import.meta.env.DEV && key === 'mock') return mockChat(messages, onText, signal)
  const p = providerOf(settings.provider())
  const anthropic = p.style === 'anthropic'
  const body = anthropic
    ? { model, max_tokens: maxTokens, stream: true, system: messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n'), messages: messages.filter((m) => m.role !== 'system') }
    : { model, messages, stream: true, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }
  const res = await call(p, `${p.base}/${anthropic ? 'messages' : 'chat/completions'}`, { method: 'POST', headers: headers(p, key), body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) await fail(p, res)
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      const l = line.trim()
      if (!l.startsWith('data:')) continue
      const data = l.slice(5).trim()
      if (data === '[DONE]') return text
      try {
        const j = JSON.parse(data)
        const delta = anthropic ? (j?.type === 'content_block_delta' ? j.delta?.text : undefined) : j?.choices?.[0]?.delta?.content
        if (delta) {
          text += delta
          onText(text)
        }
      } catch {
        /* partial line */
      }
    }
  }
  return text
}

// Dev-only stand-in for the real API (key "mock"): lets the game flow be tested without a DeepSeek account.
async function mockChat(messages: ChatMsg[], onText: (t: string) => void, signal?: AbortSignal): Promise<string> {
  const last = messages[messages.length - 1].content
  if (messages[0].content.startsWith('You are role-playing a person')) {
    const allowed = [...messages[0].content.matchAll(/^- \[(\w+)\]/gm)].map((m) => m[1])
    const keys: Record<string, RegExp> = { wismo: /contact|volume|most|calls/i, gap: /slow|typical|tracking|reach/i, time: /long|time/i, api: /courier|api|feed/i, pii: /data|security|ai/i, route: /safe|approved|process/i, board: /board|success|measure/i, failed: /chatbot|before|tried/i, jobs: /team|feel/i, returns: /hard|human|return/i, sensors: /sensor|which machines/i, pareto: /by machine|split/i, cards: /record|history/i, labels: /train|failure data/i, ray: /diagnose|retire/i, parts: /parts|downtime go/i, ot: /connect|network/i, gateway: /without touching|fastest safe/i, cost: /cost|business case/i, blackbox: /previous system|alerts/i, rivals: /competit|other bid|rival/i, decider: /who decides|who signs|decision/i, budget: /budget|weight/i, contract: /pricing model|commercial|share.*risk/i, volume: /workload|backlog|changed/i, intake: /time go|typical day/i, data: /sample|real cases|examples/i, gxp: /validat|audit/i, human: /on its own|regulators expect/i, cfo: /need to see|approve/i }
    const opening = last.startsWith('[The learner has just walked in')
    const revealed = opening ? [] : allowed.filter((f) => keys[f]?.test(last))
    const turn = { say: opening ? '(mock) Come in, sit down. What can I do for you?' : revealed.length ? `(mock) Good question. ${revealed.map((f) => `[${f}]`).join(' ')}` : '(mock) Hmm, I\'m not sure what you\'re after.', revealed, trust: opening ? 0 : revealed.length ? 1 : /cut|replace|headcount/i.test(last) ? -2 : 0, promise: /50%|guarantee/i.test(last) ? 'deflect 50%' : '', options: opening ? ['Thanks for making time. What does a typical day look like for your team?', 'I would love to show you what our AI can do.', 'What have you tried before?'] : ['Where does most of the volume actually come from?', 'How long does a typical case take today?', 'We can guarantee a 50% cut in workload.', 'How will the board measure success?'] }
    return streamMock(JSON.stringify(turn), onText, signal)
  }
  if (messages[0].content.startsWith('You are an experienced engagement lead')) {
    return streamMock(last.startsWith('[') ? '(mock) The board gave you another quarter. **What made week 2 matter so much?**\nOPTIONS: I found out the real cause early | The client just got lucky | The pilot was cheap' : '(mock) Good thinking. And who could have told you that sooner?\nOPTIONS: The team doing the work | The sponsor | Nobody, it was hidden', onText, signal)
  }
  if (messages[0].content.startsWith('You are running inside Full Loop')) {
    const first = messages.length === 2
    const text = first
      ? "(mock) I'll start by asking a few questions, one at a time, to see what you already know.\n\n**What does a vector database store, and why can't a normal SQL index do the same job?**"
      : "(mock) Not quite: you described *what* it does, not *why*.\n\n```\nTopic: AI system design                 overall: ███░░░░░░░ 30%\n-----------------------------------------------------------------\nretrieval (RAG)       [████░░░░░░]  2/5  <- current focus\ncaching               [██░░░░░░░░]  1/5\n-----------------------------------------------------------------\n```\n\n**What would go wrong if two very different questions mapped to nearly the same vector?**"
    return streamMock(text, onText, signal)
  }
  const opt = (label: string, correct: boolean) => ({ label, correct, feedback: correct ? '(mock) Right: that is where it starts.' : `(mock) Not quite: "${label}" only answers requests, it never starts one.` })
  let turn: object
  if (/just started|New stage/.test(last)) turn = { say: "(mock) Let's build a URL shortener. **Where does a request begin?**", options: [opt("In the user's browser", true), opt('In the database', false), opt('At a load balancer', false)] }
  else if (last.includes('picked the correct option')) turn = { say: '(mock) Good. **Put that on the canvas.**', options: [], beatsDone: ['client'] }
  else if (last.includes('changed the canvas')) turn = /Document database|Key-value|SQL/.test(last) && !/Web browser/.test(last) ? { say: "(mock) A database is a fine choice later, but nothing is sending it requests yet. What starts a request?" } : { say: '' }
  else if (last.includes('Traffic finished')) turn = last.includes('all passing') ? { say: '(mock) All passing: nice work.', beatsDone: ['run'], stageComplete: true } : { say: '(mock) Something is failing: which part is under strain?' }
  else if (last.includes('asked for a hint')) turn = { say: '(mock) Think about who clicks the link.' }
  else if (last.includes('asked a question but had no options')) turn = { say: '(mock) **Which part is doing the most work?**', options: [opt('The database', true), opt('The browser', false)] }
  else turn = { say: '(mock) Good question. **Which part is doing the most work?**' }
  return streamMock(JSON.stringify(turn), onText, signal)
}

async function streamMock(reply: string, onText: (t: string) => void, signal?: AbortSignal): Promise<string> {
  let text = ''
  // about 40 pieces whatever the length, so long scenes don't take ages to arrive
  const size = Math.max(4, Math.ceil(reply.length / 40))
  const pieces = reply.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) ?? [reply]
  for (const w of pieces) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    text += w
    onText(text)
    await new Promise((r) => setTimeout(r, 15))
  }
  return text
}

