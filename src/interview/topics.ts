// The Socratic tutor covers all of AI engineering interview prep in one session, saved in the browser.
export const TOPIC = 'AI engineering interview prep: AI system design (RAG, scaling, cost, latency, security), LLM fundamentals (fine-tuning vs RAG, evals, hallucinations, context windows, LLM judges) and client case skills (discovery, scoping, stakeholders)'

const KEY = 'fullloop.tutor.'
export const saved = (topic: string) => {
  try {
    return JSON.parse(localStorage.getItem(KEY + topic) || '[]') as { role: 'user' | 'assistant'; content: string }[]
  } catch {
    return []
  }
}
export const save = (topic: string, msgs: { role: 'user' | 'assistant'; content: string }[]) => localStorage.setItem(KEY + topic, JSON.stringify(msgs))
export const forget = (topic: string) => localStorage.removeItem(KEY + topic)
