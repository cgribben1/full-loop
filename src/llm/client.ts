// The LLM client. Every call goes to Full Loop's own proxy (a Cloudflare Worker, see worker/), which holds the
// DeepSeek key and picks the model, so players never need a key of their own.

export type ChatMsg = { role: 'system' | 'user' | 'assistant'; content: string }

const PROXY = ((import.meta.env.VITE_LLM_PROXY as string | undefined) ?? '').replace(/\/$/, '')

export type TutorMode = 'scripted' | 'llm'
// the LLM is always on; in development, the key "mock" (set in localStorage) swaps in the canned replies below
export const settings = {
  key: () => (import.meta.env.DEV && localStorage.getItem('sdg.llm.key') === 'mock' ? 'mock' : 'hosted'),
  model: () => '',
  mode: (): TutorMode => 'llm',
}

export class LlmError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// plain-English errors for the things that actually go wrong
async function fail(res: Response): Promise<never> {
  let detail = ''
  try {
    const j = await res.json()
    detail = j?.error?.message ?? ''
  } catch {
    /* not JSON */
  }
  const msg =
    res.status === 402
      ? "The tutor is out of credit for now. It'll be topped up soon: try again later."
      : res.status === 429
        ? 'Lots of requests right now. Wait a minute and try again.'
        : res.status === 413
          ? detail || 'This conversation is too long. Start over to continue.'
          : res.status >= 500
            ? `The tutor is having problems right now (${res.status}). Try again shortly.`
            : detail || `The tutor returned an error (${res.status}).`
  throw new LlmError(res.status, msg)
}

async function call(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new LlmError(0, "Couldn't reach the tutor. Check your internet connection and try again.")
  }
}

// Streams the reply; onText gets the full text so far. Resolves with the final text.
// json: ask for a JSON object back where the provider supports it (the prompt always describes the shape too).
export async function chat(key: string, model: string, messages: ChatMsg[], onText: (t: string) => void, signal?: AbortSignal, json = false, maxTokens = 2000): Promise<string> {
  if (import.meta.env.DEV && key === 'mock') return mockChat(messages, onText, signal)
  void model // the proxy picks the model
  const body = { messages, stream: true, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }
  const res = await call(`${PROXY}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  if (!res.ok || !res.body) await fail(res)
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
        const delta = j?.choices?.[0]?.delta?.content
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

