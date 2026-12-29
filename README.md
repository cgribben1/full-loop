# Full Loop

**Hands-on interview prep for AI engineers.** Don't just read about it: practise every round of the loop for AI engineering, forward deployed and solutions roles.

- **System design:** build an AI system on an empty canvas, push traffic through it, watch it break and fix it, with a tutor asking the questions an interviewer would.
- **Client case:** step into a client engagement, find the real problem behind the ask, handle the stakeholders and scope what to build.
- **Socratic tutor:** learn AI engineering by answering, in your own words, to a tutor that only asks questions and never gives the answer away.

No model answers to memorise: you learn by doing.

**[▶ Try it live](https://cgribben1.github.io/full-loop/)** · no install, no sign-up, and the first levels need no API key

![Building a knowledge assistant in Full Loop](docs/demo.gif)

## What's inside

### The system design round
Design a system part by part with a tutor asking the questions an interviewer would, then push traffic through it and defend your choices.

- **Live simulation:** requests flow along every connection, parts fill up and turn red when they're overloaded, and a scorecard tracks requests served, latency and monthly cost.
- **Stages that raise the stakes:** each level starts with the simplest thing that works, then traffic grows, requirements change and something breaks. You fix it.
- **Trace one request:** step through a single request end to end, with the camera following it and a plain-English line for each hop.
- **Levels:**
  - **Warm-up: URL shortener.** No AI yet: the classic first system design question, from one server to global scale. A gentle way to learn the controls.
  - **Level 1: Knowledge assistant.** An AI assistant that answers staff questions from company documents (RAG). Then it makes things up, gets expensive and leaks.

### The client case round
Run a client engagement over a few weeks, the way case interviews for customer-facing AI roles test you. Meet the stakeholders, find the real problem behind the ask, win people over and choose what to build. A board decides at the end, and a debrief shows what you missed.

- **Hartwell & Co:** a retailer that wants "AI in customer service". *Plays without an API key.*
- **Calder Precision:** a manufacturer that wants predictive maintenance on every machine.
- **Ashgrove Therapeutics:** a pre-sales pitch against two competitors, where you can win with a promise you can't keep.

### The Socratic tutor
A tutor that teaches by asking, never by lecturing. It covers all of AI engineering interview prep (AI system design, LLM fundamentals and client case skills) and takes you from where you are to mastery:

- **A diagnostic first:** a few questions, one at a time, to find your starting level.
- **A skill map:** each subskill tracked from 0 (unaware) to 5 (can teach it), updated as you go.
- **Strict marking:** wrong answers get a narrower question, not the answer. Levels are earned across several checks, with surprise reviews of earlier topics.
- **A final assessment** once every subskill reaches the target level.
- **Stuck?** Press *just tell me* for the answer to the current question. Sessions are saved in your browser.

Based on the Socratic tutor skill. *Needs an API key.*

## The tutor

Everything in the system design round works out of the box with a hand-written tutor. Add an API key to switch on the **LLM tutor**, which watches your canvas, reacts to what you actually built and asks follow-up questions. The LLM also brings the client case stakeholders to life and runs the Socratic tutor.

Supported providers: **OpenAI, Anthropic, Google Gemini, OpenRouter and DeepSeek.** Pick one under *LLM settings*.

> **Your key stays in your browser.** Full Loop has no server: the key is stored in your browser's local storage and sent only to the provider you chose.

## Run it locally

```bash
git clone https://github.com/cgribben1/full-loop.git
cd full-loop
npm install
npm run dev
```

Then open http://localhost:5173. It needs Node 20 or later.

Built with React, TypeScript, Vite, React Flow, Motion and React Three Fiber.

## Contributing

New levels and engagements are the most useful contributions, and both are plain data:

- **A system design level** lives in `src/levels/` (see `shortener.ts` and `rag.ts`): its stages, the parts on offer, the tutor's questions and how traffic is simulated. Register it in `src/levels/index.ts`.
- **A client case** lives in `src/engage/scenario.ts`: the client, the people and what each one knows, the hidden facts, what you can build and what goes wrong. To make one playable without a key, add hand-written conversations in `src/engage/scripted.ts`.

Keep clients fictional: no real company names.

Issues and pull requests are welcome.

## Licence

[MIT](LICENSE)
