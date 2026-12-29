import { words, type Outcome, type State } from './engine'
import type { Person, Scenario } from './scenario'
import { partialSay } from '../llm/lesson'

// Role-play prompts: each stakeholder is played from their brief, and only reveals what they know
// when the learner earns it. The debrief is a Socratic coach looking back at the whole engagement.

export const ROLE_MARK = 'You are role-playing a person in a training simulation'
export const DEBRIEF_MARK = 'You are an experienced engagement lead debriefing'

export type RoleTurn = { say: string; revealed: string[]; trust: number; promise: string; options: string[] }

export function rolePrompt(sc: Scenario, p: Person, st: State, past: string[]): string {
  const fact = (id: string) => sc.facts.find((f) => f.id === id)?.text ?? id
  const w = words(sc)
  const built = sc.projects.filter((x) => (st.builds[x.id]?.done ?? 0) > 0).map((x) => `${x.name}${st.builds[x.id].piloted ? ` (${w.liveLog})` : ` (${w.verbing})`}`)
  return `${ROLE_MARK} for AI engineers. Stay fully in character as ${p.name}, ${p.role} at ${sc.client}.

THE COMPANY: ${sc.setting}

WHO YOU ARE: ${p.persona}
WHAT YOU WANT: ${p.wants}

WHAT YOU KNOW. Reveal each fact only when its condition is met, in your own words, as part of natural conversation. When you reveal one, put its id in "revealed". Never reveal facts not on this list; if asked about something else, say it isn't your area and, if natural, who might know.
${p.knows.map((k) => `- [${k.fact}] ${fact(k.fact)} | reveal when: ${k.when}`).join('\n')}

HOW YOU REACT: ${p.reacts}
Your trust in the learner right now: ${st.trust[p.id] ?? 0} on a scale of −5 to 5. Low trust: short, guarded, only what you must. High trust: open, and you may volunteer a fact if it's relevant.

CONTEXT: it is week ${st.week} of ${sc.weeks}. Work so far: ${built.join('; ') || `nothing ${w.built.toLowerCase()} yet`}. ${sc.waits.map((w) => `${w.label}: ${st.waits[w.id]?.state === 'done' ? w.word : st.waits[w.id]?.state === 'pending' ? 'in progress' : 'not started'}`).join('. ')}.
${past.length ? `Earlier meetings with you: ${past.join(' | ')}` : 'This is your first meeting with them.'}

RULES
- Vague, leading or pitch-like questions ("would AI help you?") get vague answers. Specific, curious questions about your work get real answers.
- "trust" for this reply: +1 when they listen or ask good questions about your world; +2 when they clearly address what you care about; −1 for jargon, pitching or ignoring your concerns; −2 for something that threatens your interests or crosses your red lines. 0 otherwise.
- "promise": if the learner just committed to an outcome, number or date that is unrealistic or that they can't control (e.g. "we'll deflect 50%", "live in two weeks"), quote it briefly; otherwise "".
- Never mention fact ids, trust scores, the simulation, or that you are an AI. Plain British English, 1–4 sentences, as people actually talk in a meeting.
- "options": 3 or 4 things the learner (the consultant) could say to you next, written in THEIR voice, 5–16 words each. Mix the quality the way real choices are mixed: one or two genuinely good moves (specific, curious about your work, following up on what you just said, or addressing what you care about), one so-so (broad, generic, or slightly off-topic), and usually one weak move (pitching AI, jargon, rushing to a solution, or an unrealistic promise). A good option opens the door to something you know; it must never state the hidden fact itself. Don't always put the best one first, and vary the mix from turn to turn. On the opening turn, they're ways to start the meeting.

Reply ONLY with JSON: {"say": "...", "revealed": ["id", ...], "trust": -2..2, "promise": "", "options": ["...", "...", "..."]}`
}

export const OPENING = '[The learner has just walked into your office for a meeting. Greet them in character in one or two sentences, the way you would at the start of a meeting with a consultant you know little about. Reveal nothing yet.]'

export function parseRole(text: string, allowed: string[]): RoleTurn {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  try {
    const j = JSON.parse(text.slice(a, b + 1))
    return {
      say: [j.say, j.message, j.text].find((x) => typeof x === 'string') ?? '',
      revealed: Array.isArray(j.revealed) ? j.revealed.map(String).filter((f: string) => allowed.includes(f)) : [],
      trust: Math.max(-2, Math.min(2, Math.round(Number(j.trust) || 0))),
      promise: typeof j.promise === 'string' ? j.promise.trim() : '',
      options: Array.isArray(j.options) ? j.options.filter((o: unknown) => typeof o === 'string' && o.trim()).map((o: string) => o.trim()).slice(0, 4) : [],
    }
  } catch {
    return { say: partialSay(text) || text.trim(), revealed: [], trust: 0, promise: '', options: [] }
  }
}

export function debriefPrompt(sc: Scenario, st: State, out: Outcome): string {
  const fact = (id: string) => sc.facts.find((f) => f.id === id)?.text ?? id
  const missed = sc.facts.filter((f) => !st.facts.includes(f.id)).map((f) => f.text)
  return `${DEBRIEF_MARK} an AI engineer after a ${sc.weeks}-week client ${sc.pitch ? 'bid (pre-sales)' : 'engagement'} simulation. You are warm, direct and Socratic: you help them see what they'd do differently by asking, not lecturing.

THE SCENARIO: ${sc.setting} ${sc.brief.join(' ').replace(/\*\*/g, '')}
WHAT WAS REALLY GOING ON (they may not know all of it): ${sc.truth}

WHAT HAPPENED, WEEK BY WEEK:
${st.log.map((l) => `- [week ${l.week}] ${l.text}`).join('\n')}

WHAT THEY FOUND OUT: ${st.facts.map(fact).join(' / ')}
WHAT THEY NEVER FOUND OUT: ${missed.join(' / ') || 'nothing: they found everything'}
UNREALISTIC PROMISES THEY MADE: ${st.promises.join(' / ') || 'none'}
FINAL TRUST (−5..5): ${sc.people.map((p) => `${p.name} ${st.trust[p.id]}`).join(', ')}
OUTCOME: ${out.summary}

YOUR FIRST MESSAGE: in 4–6 short sentences, name the result plainly, point to the one or two decisions that most shaped it (with the week), and end with ONE question that makes them reflect on the most important thing they missed or did well. Don't list everything, and don't give the ideal plan away; let them work towards it.
AFTER THAT: reply to their answers in 2–4 sentences, push their thinking with one question at a time, and only confirm the better approach once they've articulated most of it.

Plain British English, **bold** one key phrase. Reply as plain text, not JSON.

END EVERY MESSAGE with one final line listing 3 short replies the learner could give to your question, in their voice, separated by " | ", like this:
OPTIONS: first reply | second reply | third reply
Make them differ in insight: one that gets close to the real lesson, one partly right, one that misses it (e.g. blames luck or the client). Don't make the best one obvious from its length or wording, and vary its position.`
}

// the debrief ends each message with an OPTIONS line: split it off
export function splitOptions(text: string): { say: string; options: string[] } {
  const m = text.match(/(?:^|\n)[ \t*]*OPTIONS[ \t*]*:[ \t*]*([^\n]*)\s*$/)
  if (!m || m.index === undefined) return { say: text.trim(), options: [] }
  const options = m[1].split('|').map((o) => o.trim().replace(/^[-*\d.)\s]+/, '')).filter(Boolean).slice(0, 4)
  return { say: text.slice(0, m.index).trim(), options }
}
