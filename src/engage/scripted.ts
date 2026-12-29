import type { Scenario } from './scenario'

// Hand-written conversations, so a scenario can be played without an LLM key.
// Each line is something you can say and the reply you get. A line with a fact reveals it,
// but only if the person trusts you enough (minTrust); otherwise you get the guarded reply (low).
// Lines with negative trust are the weak moves: pitching, jargon, promises you can't keep.

export type ScriptLine = { q: string; a: string; fact?: string; trust?: number; minTrust?: number; low?: string; promise?: string }
export type PersonScript = { open: string; lines: ScriptLine[]; done: string }

const SCRIPTS: Record<string, Record<string, PersonScript>> = {
  retail: {
    diane: {
      open: 'Good to meet you. I\'ll be quick: I want an AI chatbot handling **half our customer contacts**, and I want to show it to the board in week six. What do you need from me?',
      lines: [
        { q: 'What will the board actually judge this on?', fact: 'board', trust: 1, a: 'Honestly? **Cost per contact.** It\'s gone up three years running. If I can show them a real saving, they\'ll be happy, chatbot or not.' },
        { q: 'Why half of contacts? Where did that number come from?', fact: 'board', trust: 1, a: 'I read that\'s what the leaders get. What I really need is to bring **cost per contact** down in front of the board. Half sounded like the number that would do it.' },
        { q: 'Could I spend a day with the contact centre before we decide what to build?', trust: 1, a: 'Fine, but don\'t take too long. Speak to Mark first though, it\'s his floor.' },
        { q: 'Who else should I talk to early on?', trust: 0, a: 'Mark runs customer service. Sunita in security will want a say on anything touching customer data. And Tom owns logistics systems, if you need data about orders.' },
        { q: 'We can definitely get the chatbot handling 50% of contacts by week six.', trust: -1, promise: 'chatbot deflects 50% by week 6', a: 'Good. That\'s what I wanted to hear. I\'ll hold you to it.' },
        { q: 'We\'ll leverage a multi-agent RAG architecture with agentic orchestration.', trust: -2, a: 'I have no idea what that means, and I doubt the board will either. What will it actually do?' },
      ],
      done: 'I\'ve got another meeting. Send me something I can show people.',
    },
    mark: {
      open: 'So you\'re the AI person. I\'ll be honest, we\'ve had consultants through here before. What is it you want from my team?',
      lines: [
        { q: 'What do customers contact you about most?', fact: 'wismo', minTrust: 0, trust: 1, a: 'Where is my order. **About four in ten contacts.** Always has been. Everything else is a long tail.', low: 'All sorts. You\'d be better off looking at the reports.' },
        { q: 'Have you tried a chatbot before?', fact: 'failed', trust: 0, a: 'In 2023. **Customers got stuck in loops**, complaints went up, and we pulled it after three months. My team took the flak.' },
        { q: 'How does your team feel about an AI project?', fact: 'jobs', trust: 1, a: 'Worried, if I\'m honest. They think this is a way to **cut the team**. I\'d back something that takes the grind off them. I won\'t back something that replaces them.' },
        { q: 'Which contacts are hard, and should stay with people?', fact: 'returns', trust: 1, a: '**Returns and complaints.** Every one is different and needs judgement. You don\'t want a machine making exceptions.' },
        { q: 'I\'d like to understand your team\'s work before suggesting anything.', trust: 1, a: 'That makes a change. Come and sit with them. Ask Jamie, they run the busiest team.' },
        { q: 'AI could deflect a lot of this volume and cut your headcount costs.', trust: -2, a: 'Right. So it is about my team\'s jobs. I think we\'re done here.' },
        { q: 'I\'ll go straight to the agents and figure out what they do.', trust: -2, a: 'Not without talking to me first, you won\'t.' },
      ],
      done: 'I need to get back to the floor.',
    },
    sunita: {
      open: 'Thanks for coming to see me. Most teams turn up the week before launch. What are you planning?',
      lines: [
        { q: 'Are there rules about customer data and AI services?', fact: 'pii', trust: 1, a: 'Yes. **No customer data goes to an external AI service** without a security sign-off. No exceptions.' },
        { q: 'Is there an approved way to use AI safely here?', fact: 'route', minTrust: 0, trust: 1, a: 'There is. We have an **Azure OpenAI tenant in UK South** that\'s already approved. A data protection review on it takes about **two weeks**.', low: 'There are processes. Send me a written request and I\'ll look at it.' },
        { q: 'What does your review process look like, so I can plan for it?', fact: 'route', minTrust: 0, trust: 1, a: 'If you use our **approved Azure OpenAI tenant**, it\'s a data protection review: **about two weeks**. Anything new, much longer.', low: 'It depends. Put it in writing.' },
        { q: 'Here\'s exactly what data we\'d use and where it would go.', trust: 1, a: 'That\'s helpful. Order numbers and tracking status are low risk. Free-text messages are where it gets sensitive.' },
        { q: 'We could just prototype on ChatGPT with some real transcripts.', trust: -3, a: 'Absolutely not. That would be a data breach. Please don\'t do that.' },
        { q: 'Security sign-off is just a box to tick, right?', trust: -2, a: 'No. It\'s the thing that keeps us out of the newspapers.' },
      ],
      done: 'Let me know when you have a design. Early, please.',
    },
    jamie: {
      open: 'Hiya. Mark said you\'d be coming. Not another chatbot, is it?',
      lines: [
        { q: 'What calls does your team get most?', fact: 'wismo', trust: 1, a: '"Where\'s my order?" **Four in ten**, easily. Some days it feels like all of them.' },
        { q: 'What does a typical tracking call involve?', fact: 'gap', trust: 1, a: 'The courier\'s updates **never reach our systems**. So I\'ve got the order screen open, then the courier portal, copying the order number across, reading the status back to them.' },
        { q: 'How long does one of those take?', fact: 'time', trust: 1, a: '**About six minutes.** Most of it is looking things up, not talking.' },
        { q: 'Which calls really need a person?', fact: 'returns', trust: 1, a: '**Returns and complaints.** People are upset, every case is different. That\'s the actual job.' },
        { q: 'What happened with the last chatbot?', fact: 'failed', trust: 0, a: 'It sent people round in **loops** and then they rang us, furious. We got the blame. Never again.' },
        { q: 'Our AI will handle all of this so you won\'t need to.', trust: -2, a: 'Heard that one before. Good luck.' },
      ],
      done: 'Queue\'s building up, I need to jump back on.',
    },
    tom: {
      open: 'I\'ve got ten minutes. What\'s the ask?',
      lines: [
        { q: 'Does courier tracking data reach the website or customer service?', fact: 'gap', trust: 1, a: 'No. **It sits in the courier\'s system.** Nobody\'s ever asked for it to go anywhere else.' },
        { q: 'Does the courier have an API or feed for tracking we could use?', fact: 'api', trust: 1, a: 'They do. **A tracking API.** I could expose it to other systems in **about two weeks**, if someone made it a priority.' },
        { q: 'Here\'s a specific request: tracking events, for customer service, in two weeks.', trust: 1, a: 'Now that\'s a request I can work with. Clear and useful.' },
        { q: 'We want to talk about your AI strategy.', trust: -1, a: 'I don\'t have one. I have a warehouse. Do you have a question?' },
        { q: 'Can you send us all your data so we can see what\'s useful?', trust: -2, a: 'No. Tell me what you need and why.' },
      ],
      done: 'That\'s my time. Email me if you need something concrete.',
    },
  },
}

export const hasScript = (sc: Scenario) => !!SCRIPTS[sc.id]
export const scriptFor = (sc: Scenario, personId: string): PersonScript | undefined => SCRIPTS[sc.id]?.[personId]

export type ScriptTurn = { say: string; revealed: string[]; trust: number; promise: string; options: string[] }

// The reply to one line (or the opening when line is null), plus what you could say next.
// known: facts already known, including any learned earlier in this meeting. asked: lines already used.
export function scriptedTurn(ps: PersonScript, line: string | null, trustNow: number, known: Set<string>, asked: Set<string>): ScriptTurn {
  let say = ps.open, revealed: string[] = [], trust = 0, promise = ''
  if (line !== null) {
    const l = ps.lines.find((x) => x.q === line)
    if (l) {
      trust = l.trust ?? 0
      promise = l.promise ?? ''
      const open = l.minTrust === undefined || trustNow >= l.minTrust
      say = open || !l.low ? l.a : l.low
      if (l.fact && open) revealed = [l.fact]
    }
  }
  const nowKnown = new Set([...known, ...revealed])
  const left = ps.lines.filter((l) => !asked.has(l.q) && l.q !== line)
  const useful = left.filter((l) => l.fact && !nowKnown.has(l.fact))
  const weak = left.filter((l) => (l.trust ?? 0) < 0)
  const rest = left.filter((l) => !useful.includes(l) && !weak.includes(l))
  const options = [...useful.slice(0, 2), ...rest.slice(0, 1), ...weak.slice(0, 1)]
  for (const l of [...useful.slice(2), ...rest.slice(1)]) if (options.length < 3) options.push(l)
  if (!options.length && line !== null) say += `\n\n${ps.done}`
  return { say, revealed, trust, promise, options: options.map((l) => l.q) }
}
