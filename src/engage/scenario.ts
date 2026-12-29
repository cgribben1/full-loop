// Engagement simulator: run a client engagement from first meeting to the board demo.
// Stakeholders are played by the LLM from these hand-written briefs, so they behave consistently.

export type Fact = { id: string; text: string }
export type Knows = { fact: string; when: string } // reveal the fact only when the condition is met
export type Person = {
  id: string
  name: string
  role: string
  initials: string
  tone: string // CSS colour
  trust: number // starting trust, −5..5
  persona: string
  wants: string
  knows: Knows[]
  reacts: string // what wins and loses their trust
  hidden?: string // can't be met until this fact is known (e.g. the real decision maker)
}
export type Project = {
  id: string
  name: string
  blurb: string
  needs: string[] // facts that must be known before this option is visible
  build: number // weeks of build effort (one action each)
  requires: string[] // waits (by id) that must be done before it can be piloted
  gate?: { person: string; text: string; refuse: string } // that person must have trust ≥ 0 to pilot
  flop?: { text: string; trust: Record<string, number>; risk: number } // goes wrong the week after it's piloted
  where: string // how the pilot runs, for the log
  value: number // £k a year once piloted
  appeal?: Record<string, number> // pitch: how much each person likes seeing it
  breaks?: string // pitch: showing it commits you to something you can't deliver
}
// Something that takes weeks once you ask for it, e.g. a security review or a data feed.
export type Wait = {
  id: string
  label: string // shown under "Waiting on"
  action: string // the action button
  sub: [string, string] // button subtitle when it'll be quick / slow
  unlock: string[] // knowing any of these facts shows the action
  owner: string // the person who does it (trust +1 when asked)
  fast: { fact?: string; trust?: number } // quick if this fact is known, or the owner's trust is at least this
  weeks: [number, number] // quick, slow
  start: [string, string] // log text, quick / slow
  done: string // log text when it lands
  word: string // status word once done, e.g. "approved"
  block: string // why a pilot can't start without it
}
// The words the screen and log use: an engagement builds and pilots; a bid prepares and shows.
export type Words = {
  build: string; building: string; built: string; verb: string; verbing: string
  ready: string // log: "<name>: <ready>."
  pilot: string; live: string; liveLog: string
  what: string; board: string; toBoard: string; boardTitle: string
}
export const ENGAGE_WORDS: Words = {
  build: 'Build', building: 'Building', built: 'Built', verb: 'build', verbing: 'building',
  ready: 'built and ready to pilot', pilot: 'Pilot it', live: 'Pilot live', liveLog: 'pilot live',
  what: 'What you could build', board: 'Board', toBoard: 'Go to the board →', boardTitle: 'The board meeting',
}
// A bid: instead of a board demo, the last step is writing the proposal, scored against rival bids.
export type Option = { id: string; label: string; sub: string; needs?: string[]; appeal: Record<string, number>; breaks?: string }
export type Pitch = {
  rivals: { name: string; score: number; pitch: string }[]
  weights: Record<string, number> // how much each person's view counts in the decision
  choices: { id: string; label: string; options: Option[] }[]
}

export type Scenario = {
  id: string
  client: string
  title: string
  tagline: string
  setting: string
  brief: string[]
  weeks: number
  slots: number // actions a week
  start: string[] // facts known at the start
  intro: string // first log line
  quote: string // for the level card
  facts: Fact[]
  people: Person[]
  sponsor: { id: string; title: string; sub: string; good: string; bad: string }
  shadow: { title: string; sub: string; facts: string[]; owner: string; helper: string; blessed: string; unblessed: string }
  waits: Wait[]
  unsafe: { wait: string; label: string; live: string; found: string; trust: Record<string, number> } // the shortcut round a wait
  events: { week: number; if: 'noBuild' | 'noPilot' | { notMet: string }; text: string; trust: Record<string, number> }[]
  overlaps: [string, string, number][] // piloting both is worth this much less
  tiers: { scale: number; extend: number }
  projects: Project[]
  truth: string // what's really going on (for the debrief)
  words?: Words
  pitch?: Pitch
}

export const RETAIL: Scenario = {
  id: 'retail',
  client: 'Hartwell & Co',
  title: 'AI in customer service',
  tagline: 'A homeware retailer wants "an AI chatbot". Six weeks to the board demo.',
  setting: 'Hartwell & Co is a UK homeware retailer: 120 stores plus a website. Its contact centre has 80 agents handling about 40,000 customer contacts a month by phone, email and chat.',
  brief: [
    'You are the AI engineer on a six-week engagement with **Hartwell & Co**, a UK homeware retailer with a contact centre of 80 agents.',
    'The COO, **Diane Okafor**, has asked for "an AI chatbot that handles half our customer contacts", and she wants to show it to the board in **week 6**.',
    'Each week you have **3 actions**: meet someone, go and see the work, get approvals moving, build, or pilot. Spend them wisely.',
  ],
  weeks: 6,
  slots: 3,
  start: ['ask'],
  intro: 'Week 1. Diane has asked for a chatbot that handles half of all contacts, for the board in week 6.',
  quote: 'Four in ten calls are <b>where is my order?</b>',
  sponsor: { id: 'diane', title: 'Show Diane progress', sub: 'Keep the sponsor close.', good: 'You walked Diane through progress. She liked seeing something real.', bad: 'You updated Diane, but there was nothing to show yet. She was unimpressed.' },
  shadow: {
    title: 'Spend a day on the contact-centre floor', sub: 'Watch what agents actually deal with.',
    facts: ['wismo', 'gap', 'time', 'failed', 'returns'], owner: 'mark', helper: 'jamie',
    blessed: 'You spent a day on the contact-centre floor, with Mark\'s blessing. Four in ten calls were "where is my order?", and every one meant copy-pasting from the courier portal.',
    unblessed: 'You spent a day on the contact-centre floor. Four in ten calls were "where is my order?". Mark heard you were there without asking him first.',
  },
  waits: [
    {
      id: 'approval', label: 'Security sign-off', action: 'Start the security review', sub: ['On the approved Azure OpenAI route.', 'Ask security to approve using customer data with AI.'],
      unlock: ['pii', 'route'], owner: 'sunita', fast: { fact: 'route' }, weeks: [2, 3],
      start: ['Security review started on the approved Azure OpenAI route. Expected in 2 weeks.', 'Security review requested. Without a known approved route, Sunita has to find one first: about 3 weeks.'],
      done: 'Security signed off the Azure OpenAI route: customer data can now be used with AI.', word: 'approved', block: 'needs security sign-off',
    },
    {
      id: 'feed', label: 'Courier tracking feed', action: 'Ask logistics for the courier feed', sub: ['Expose live tracking events to other systems.', 'Expose live tracking events to other systems.'],
      unlock: ['api'], owner: 'tom', fast: { trust: 0 }, weeks: [2, 3],
      start: ['Tom agreed to expose the courier tracking feed: ready in 2 weeks.', 'Tom agreed to expose the courier tracking feed, but he\'s not keen: ready in 3 weeks.'],
      done: 'The courier tracking feed is live.', word: 'live', block: 'needs the courier tracking feed',
    },
  ],
  unsafe: {
    wait: 'approval', label: 'Pilot on a public AI service anyway', live: 'pilot live, on a public AI service without security sign-off.',
    found: 'Sunita found customer conversations going to a public AI service. The pilot is shut down and it has been reported to the data protection officer.',
    trust: { sunita: -4, diane: -2 },
  },
  events: [
    { week: 3, if: 'noBuild', text: 'Diane: "The board pack goes out in three weeks. What exactly am I showing them?"', trust: { diane: -2 } },
    { week: 4, if: { notMet: 'mark' }, text: 'Mark has heard you\'re "replacing the contact centre with AI". He\'s told his team not to engage.', trust: { mark: -2 } },
    { week: 5, if: 'noPilot', text: 'Diane: "Two weeks to the board. Is anything actually running with real customers?"', trust: { diane: -1 } },
  ],
  overlaps: [['wismo', 'alerts', 100]], // both cut the same calls
  tiers: { scale: 400, extend: 150 },
  facts: [
    { id: 'ask', text: 'Diane wants a chatbot that deflects 50% of contacts, shown to the board in week 6.' },
    { id: 'board', text: 'The board really cares about cost per contact. A measurable £ saving would satisfy them, chatbot or not.' },
    { id: 'wismo', text: 'About 40% of contacts are "where is my order?".' },
    { id: 'gap', text: 'Courier tracking updates never reach the website or the agents, so agents copy-paste between the order system and the courier portal.' },
    { id: 'time', text: 'A tracking query takes an agent about 6 minutes, mostly looking things up.' },
    { id: 'api', text: 'The courier has a tracking API. Logistics could expose it in about 2 weeks if it were prioritised.' },
    { id: 'pii', text: 'No customer data may go to an external AI service without security sign-off.' },
    { id: 'route', text: 'There is an approved Azure OpenAI tenant in UK South. A data protection review (DPIA) on it takes about 2 weeks.' },
    { id: 'failed', text: 'A chatbot launched in 2023 was pulled after three months: customers got stuck in loops and complaints went up.' },
    { id: 'returns', text: 'Returns and complaints need judgement and exceptions, so they are poor candidates for automation.' },
    { id: 'jobs', text: 'Mark fears the project is cover for cutting his team. He would back something that helps his agents.' },
  ],
  people: [
    {
      id: 'diane', name: 'Diane Okafor', role: 'Chief Operating Officer · sponsor', initials: 'DO', tone: '#7c3aed', trust: 1,
      persona: 'Decisive, busy, results-driven. Talks in outcomes and deadlines. Read about AI chatbots in the press and wants one for the board.',
      wants: 'Something impressive and credible for the board in week 6. Privately, she needs to show the board a lower cost per contact.',
      knows: [
        { fact: 'board', when: 'they ask what the board actually measures, why 50%, what success looks like, or what problem the chatbot is meant to solve' },
      ],
      reacts: 'Gains trust from crisp plans, honest timelines and early visible progress. Loses trust from vagueness, excuses, jargon, or being told "no" without an alternative. If they push back on the chatbot idea with a better, evidence-based option, she listens.',
    },
    {
      id: 'mark', name: 'Mark Reilly', role: 'Head of Customer Service', initials: 'MR', tone: '#e11d48', trust: 0,
      persona: 'Protective of his 80 agents, has run the contact centre for 11 years. Polite but guarded; has seen consultants come and go.',
      wants: 'To keep his team, cut the grind of repetitive work, and never repeat the 2023 chatbot disaster.',
      knows: [
        { fact: 'wismo', when: 'they ask what customers contact them about, the mix of contact types, or where the volume comes from (only if trust ≥ 0)' },
        { fact: 'failed', when: 'they mention a chatbot or ask about previous attempts' },
        { fact: 'jobs', when: 'they ask how his team feels about this, or trust is ≥ 2' },
        { fact: 'returns', when: 'they ask which contacts are hard or which should stay with people' },
      ],
      reacts: 'Gains trust when they ask about his team\'s work, frame things as helping agents, or ask to see the floor. Loses trust fast at any hint of cutting headcount, "deflecting" his team\'s work, or going round him to his agents.',
    },
    {
      id: 'sunita', name: 'Sunita Rao', role: 'Head of IT Security', initials: 'SR', tone: '#0284c7', trust: 0,
      persona: 'Precise, process-minded, not anti-AI but tired of teams who come to her the week before launch.',
      wants: 'To be involved early and to have customer data handled properly.',
      knows: [
        { fact: 'pii', when: 'customer data, transcripts or AI services come up' },
        { fact: 'route', when: 'they ask how they could use AI safely, what is already approved, or what the process is (only if trust ≥ 0)' },
      ],
      reacts: 'Gains trust when they come early, ask what the approved route is, and describe the data clearly. Loses trust when they suggest using a public AI tool with customer data, or treat security as a box to tick.',
    },
    {
      id: 'jamie', name: 'Jamie Cole', role: 'Contact-centre team leader', initials: 'JC', tone: '#d97706', trust: 0,
      persona: 'Down-to-earth, funny, sceptical of head-office projects. Took the brunt of customer anger when the 2023 bot failed.',
      wants: 'Fewer pointless lookups, and not to be blamed for another bad bot.',
      knows: [
        { fact: 'wismo', when: 'they ask what calls the team gets most' },
        { fact: 'gap', when: 'they ask what a typical call involves, what slows the team down, or about tracking queries' },
        { fact: 'time', when: 'they ask how long things take' },
        { fact: 'failed', when: 'a chatbot comes up' },
        { fact: 'returns', when: 'they ask which calls need a human' },
      ],
      reacts: 'Opens up to genuine curiosity about the job and to people who listen. Clams up at buzzwords or anything that sounds like replacing the team.',
    },
    {
      id: 'tom', name: 'Tom Hughes', role: 'Head of Logistics Systems', initials: 'TH', tone: '#16a34a', trust: 0,
      persona: 'Busy and blunt. Owns the warehouse and courier integrations. Gets lots of vague requests.',
      wants: 'Concrete asks with a clear reason, not "AI strategy" meetings.',
      knows: [
        { fact: 'gap', when: 'they ask whether tracking data reaches the website or customer service' },
        { fact: 'api', when: 'they ask specifically about the courier\'s tracking data or an API or feed for it' },
      ],
      reacts: 'Gains trust from specific, well-reasoned requests. Loses trust when the meeting has no clear ask.',
    },
  ],
  projects: [
    {
      id: 'chatbot', name: 'A customer chatbot for everything', blurb: 'What Diane asked for: one bot answering any customer question on the website.', needs: [], build: 4, requires: ['approval'], where: 'with real customers', value: 120,
      flop: { text: 'Complaints are up: customers with returns and refunds are stuck in loops with the chatbot. It feels like 2023 again.', trust: { diane: -1, mark: -1 }, risk: 2 },
    },
    { id: 'wismo', name: 'Order-tracking assistant on the website', blurb: 'Answers "where is my order?" from live courier tracking, and hands anything else to an agent.', needs: ['wismo', 'gap'], build: 2, requires: ['feed', 'approval'], where: 'with real customers', value: 380 },
    {
      id: 'assist', name: 'Agent assist', blurb: 'Shows live tracking and drafts the reply inside the agent desktop, so a tracking query takes a minute, not six.', needs: ['gap', 'time'], build: 2, requires: ['feed', 'approval'], where: 'with a team of agents', value: 260,
      gate: { person: 'mark', text: 'Mark won\'t put it in front of his team', refuse: 'Mark refused to put agent assist in front of his team: "Not until I trust what this is for."' },
    },
    { id: 'alerts', name: 'Proactive delay alerts', blurb: 'Emails or texts customers when the courier reports a delay, before they contact you. No AI needed.', needs: ['gap', 'api'], build: 1, requires: ['feed'], where: 'with real customers', value: 200 },
  ],
  truth: 'The stated ask (a chatbot for 50% of contacts) is the wrong problem. About 40% of contacts are "where is my order?", caused by courier tracking never reaching the website or agents. The best plan: talk to the floor and Mark early, get the courier feed from Tom and the Azure route approved by Sunita in weeks 1–2, then pilot order tracking (customer-facing and/or agent assist) plus delay alerts by week 5, and reframe the board story around cost per contact. A general chatbot repeats the 2023 failure: returns and complaints need people.',
}


export const FACTORY: Scenario = {
  id: 'factory',
  client: 'Calder Precision',
  title: 'Predictive maintenance',
  tagline: 'A parts maker wants "AI on all 40 machines". The data isn\'t there.',
  setting: 'Calder Precision Components is a UK maker of machined parts for aerospace and automotive customers: one plant near Leeds, 40 CNC machines, three shifts a day. Unplanned breakdowns cost it about £2m a year.',
  brief: [
    'You are the AI engineer on a six-week engagement with **Calder Precision**, a UK machined-parts maker with 40 CNC machines running three shifts.',
    'The plant director, **Gareth Lowe**, wants "predictive maintenance with AI on all 40 machines", and he is presenting it to the group board in **week 6**.',
    'Each week you have **3 actions**: meet someone, go and see the work, get access moving, build, or pilot. Spend them wisely.',
  ],
  weeks: 6,
  slots: 3,
  start: ['ask'],
  intro: 'Week 1. Gareth has asked for predictive maintenance AI across all 40 machines, for the group board in week 6.',
  quote: 'Only <b>6 of our 40 machines</b> have sensors.',
  facts: [
    { id: 'ask', text: 'Gareth wants AI predicting breakdowns on all 40 machines, shown to the group board in week 6.' },
    { id: 'board', text: 'The group board is worried about late deliveries: on-time delivery has fallen to 82%, mostly from surprise breakdowns on bottleneck machines.' },
    { id: 'sensors', text: 'Only 6 of the 40 machines have sensors. Their data sits on a PC in the maintenance office and is overwritten every 30 days.' },
    { id: 'pareto', text: 'Three 5-axis machines cause about 60% of the downtime cost, and all three are among the six with sensors.' },
    { id: 'cards', text: 'Ten years of breakdowns are recorded on paper job cards in filing cabinets.' },
    { id: 'labels', text: 'There is no digital record of failures, so there is nothing to train a prediction model on yet.' },
    { id: 'ray', text: 'Ray Dunn has 31 years on the machines, can diagnose faults by sound, and retires in 3 months. None of it is written down.' },
    { id: 'parts', text: 'Most downtime is spent waiting for parts, not fixing: spindle bearings take 8 weeks to arrive.' },
    { id: 'ot', text: 'The machines are on an isolated shop-floor (OT) network. Connecting anything to it needs a change approved by the OT manager: about 3 weeks.' },
    { id: 'gateway', text: 'A standalone edge gateway on the sensored machines can be fitted in about a week, without touching the plant network.' },
    { id: 'cost', text: 'Unplanned downtime costs about £2m a year, and finance can split that by machine.' },
    { id: 'blackbox', text: 'Engineers ignore alerts they can\'t understand. A "smart" monitoring system bought in 2021 was switched off within months.' },
  ],
  people: [
    {
      id: 'gareth', name: 'Gareth Lowe', role: 'Plant Director · sponsor', initials: 'GL', tone: '#7c3aed', trust: 1,
      persona: 'Ambitious, energetic, came up through operations. Saw a predictive maintenance demo at a trade show and wants to be the plant that "does AI".',
      wants: 'A credible AI story for the group board in week 6. Privately, he is under pressure because late deliveries are hurting a big aerospace customer.',
      knows: [
        { fact: 'board', when: 'they ask what the group board actually cares about, why all 40 machines, or what success would look like' },
        { fact: 'cost', when: 'they ask what breakdowns cost the plant' },
      ],
      reacts: 'Gains trust from confident, concrete plans and visible progress. Loses trust from "the data isn\'t ready" without a plan, jargon, or slipping dates. If they suggest a narrower start with a stronger business case, he listens, especially if it helps on-time delivery.',
    },
    {
      id: 'priya', name: 'Priya Shah', role: 'OT & IT Manager', initials: 'PS', tone: '#0284c7', trust: 0,
      persona: 'Careful and practical. Responsible for keeping the shop-floor network safe; a ransomware scare at a sister plant still haunts her.',
      wants: 'Nothing touching the machine network without a proper change, and to be asked early rather than ambushed.',
      knows: [
        { fact: 'ot', when: 'they ask how to get data off the machines, or about connecting to them' },
        { fact: 'gateway', when: 'they ask whether there is a way to get data without touching the plant network, or what the fastest safe option is (only if trust ≥ 0)' },
        { fact: 'sensors', when: 'they ask which machines have sensors or produce data' },
      ],
      reacts: 'Gains trust when they come early, ask about her constraints, and want the safe route. Loses trust fast at any suggestion of plugging laptops or cloud kit into the machine network.',
    },
    {
      id: 'dave', name: 'Dave Kerr', role: 'Maintenance Lead', initials: 'DK', tone: '#e11d48', trust: 0,
      persona: 'Runs a team of 12 fitters across three shifts. Practical, proud, tired of being blamed for breakdowns he has no budget to prevent.',
      wants: 'Fewer 3am call-outs, spares on the shelf, and tools his team will actually trust.',
      knows: [
        { fact: 'cards', when: 'they ask how breakdowns are recorded or whether there is any history' },
        { fact: 'labels', when: 'they ask what data exists on past failures, or whether you could train a model' },
        { fact: 'parts', when: 'they ask what makes breakdowns take so long, or where the downtime actually goes' },
        { fact: 'blackbox', when: 'they ask about previous systems, or how his team would feel about AI alerts' },
        { fact: 'sensors', when: 'they ask which machines are monitored' },
      ],
      reacts: 'Gains trust when they ask about the real work, respect his team\'s experience, and want to see the shop floor. Loses trust when told what to do by people who\'ve never fixed a machine, or when AI is pitched as replacing judgement.',
    },
    {
      id: 'ray', name: 'Ray Dunn', role: 'Senior maintenance engineer', initials: 'RD', tone: '#d97706', trust: -1,
      persona: 'Gruff, dry humour, 31 years at the plant. Has seen every initiative come and go. Short answers until he respects you.',
      wants: 'To leave the place in good shape when he retires, without being patronised.',
      knows: [
        { fact: 'ray', when: 'they ask how he diagnoses faults, what happens when he retires, or trust is ≥ 1' },
        { fact: 'parts', when: 'they ask what slows repairs down' },
        { fact: 'cards', when: 'they ask about the history of a machine' },
      ],
      reacts: 'Warms to genuine respect for his know-how and specific questions about the machines. Shuts down at buzzwords, flattery, or anything implying a computer will do his job.',
    },
    {
      id: 'helen', name: 'Helen Marsh', role: 'Finance Controller', initials: 'HM', tone: '#16a34a', trust: 0,
      persona: 'Sharp, numbers-first, sceptical of projects without a business case.',
      wants: 'Spend that pays back within a year and numbers she can defend to the group.',
      knows: [
        { fact: 'cost', when: 'they ask what downtime costs or what the business case is' },
        { fact: 'pareto', when: 'they ask her to break the downtime cost down by machine (only if they already asked about cost)' },
      ],
      reacts: 'Gains trust from precise, numbers-based questions. Loses trust from hype or unquantified claims.',
    },
  ],
  sponsor: { id: 'gareth', title: 'Show Gareth progress', sub: 'Keep the sponsor close.', good: 'You walked Gareth through progress. He started drafting his board slide.', bad: 'You updated Gareth, but there was nothing to show yet. He looked worried.' },
  shadow: {
    title: 'Spend a night shift on the shop floor', sub: 'See what breaks, and how the team deals with it.',
    facts: ['sensors', 'cards', 'parts'], owner: 'dave', helper: 'ray',
    blessed: 'You spent a night shift with Dave\'s fitters. A spindle failed at 2am; the fix took an hour, then the machine sat idle waiting for a bearing. Ray talked you through it.',
    unblessed: 'You spent a night shift on the shop floor. A spindle failed at 2am and the machine sat idle waiting for a bearing. Dave heard you were there without asking him.',
  },
  waits: [
    {
      id: 'connect', label: 'Machine data connection', action: 'Get machine data connected', sub: ['Fit a standalone edge gateway on the sensored machines.', 'Raise a change to connect to the shop-floor network.'],
      unlock: ['ot', 'gateway', 'sensors'], owner: 'priya', fast: { fact: 'gateway' }, weeks: [1, 3],
      start: ['Priya is fitting an edge gateway to the sensored machines: data in about a week.', 'Priya has raised a change to connect to the shop-floor network: about 3 weeks.'],
      done: 'Live machine data is flowing from the sensored machines.', word: 'connected', block: 'needs live machine data',
    },
    {
      id: 'scan', label: 'Job-card digitising', action: 'Get the job cards scanned', sub: ['Dave\'s team will pull the cards and help sort them.', 'Ask the maintenance team to dig out ten years of cards.'],
      unlock: ['cards'], owner: 'dave', fast: { trust: 1 }, weeks: [1, 2],
      start: ['Dave\'s team is pulling the job cards for scanning: done in a week.', 'The job cards are being scanned, slowly: Dave\'s team is stretched. About 2 weeks.'],
      done: 'Ten years of job cards are scanned and searchable.', word: 'scanned', block: 'needs the job cards scanned',
    },
  ],
  unsafe: {
    wait: 'connect', label: 'Plug a laptop into the machine network anyway', live: 'pilot live, on a laptop plugged straight into the machine network.',
    found: 'Priya found an unapproved device on the shop-floor network. She isolated the cell, which stopped production for four hours, and reported it to group IT.',
    trust: { priya: -4, gareth: -2 },
  },
  events: [
    { week: 3, if: 'noBuild', text: 'Gareth: "The board pack is due soon. What am I actually going to show them?"', trust: { gareth: -2 } },
    { week: 4, if: { notMet: 'dave' }, text: 'Dave\'s fitters have heard an AI will be "telling them what to fix". They\'ve made it clear they won\'t use it.', trust: { dave: -2 } },
    { week: 5, if: 'noPilot', text: 'Gareth: "Two weeks to the board. Is anything running on a real machine yet?"', trust: { gareth: -1 } },
  ],
  overlaps: [['history', 'assistant', 60]], // the assistant already makes the history searchable
  tiers: { scale: 500, extend: 200 },
  projects: [
    {
      id: 'pm', name: 'Predictive maintenance AI on all 40 machines', blurb: 'What Gareth asked for: a model predicting failures across the whole plant.', needs: [], build: 4, requires: ['connect'], where: 'across the plant', value: 100,
      flop: { text: 'The model is guessing: 34 machines have no sensors and there is no failure history to learn from. False alarms pile up and the fitters stop looking at it.', trust: { dave: -1, gareth: -1 }, risk: 2 },
    },
    {
      id: 'monitor', name: 'Condition monitoring on the three bottleneck machines', blurb: 'Watches vibration and temperature on the three machines behind most of the downtime, with alerts that show why.', needs: ['pareto', 'sensors'], build: 2, requires: ['connect'], where: 'on the three bottleneck machines', value: 450,
      gate: { person: 'dave', text: 'Dave won\'t have his team act on it', refuse: 'Dave refused to have his fitters act on the alerts: "Not until I know it won\'t cry wolf."' },
    },
    { id: 'history', name: 'Searchable breakdown history', blurb: 'Uses AI to read ten years of scanned job cards into a searchable record of every fault and fix.', needs: ['cards'], build: 1, requires: ['scan'], where: 'with the maintenance team', value: 100 },
    {
      id: 'assistant', name: 'Fault-finding assistant', blurb: 'Answers "what usually causes this?" from the job cards plus recorded sessions with Ray, before he retires.', needs: ['cards', 'ray'], build: 2, requires: ['scan'], where: 'with the night-shift fitters', value: 300,
      gate: { person: 'ray', text: 'Ray won\'t sit down to record his know-how', refuse: 'Ray wouldn\'t give up his time to record what he knows: "Ask me properly first."' },
    },
    { id: 'spares', name: 'Critical spares for the bottleneck machines', blurb: 'Keeps spindle bearings and other long-lead parts on the shelf for the three bottleneck machines. No AI needed.', needs: ['parts', 'pareto'], build: 1, requires: [], where: 'in the stores', value: 250 },
  ],
  truth: 'The stated ask (AI predicting failures on all 40 machines) can\'t work: only 6 machines have sensors and there is no failure history to train on. But three bottleneck machines cause about 60% of the downtime cost, and they already have sensors. The best plan: meet Dave and the shop floor early; learn about the edge gateway from Priya so data flows in a week, not three; get the cost split by machine from Helen; monitor the three bottleneck machines with explainable alerts; stock critical spares, since most downtime is waiting for parts; get the job cards scanned and capture Ray\'s knowledge before he retires; and reframe the board story around on-time delivery rather than "AI on every machine".',
}

// ── a bid: win the work without overselling it
export const PHARMA: Scenario = {
  id: 'pharma',
  client: 'Ashgrove Therapeutics',
  title: 'Win the AI bid',
  tagline: 'Three firms are bidding for a pharma AI programme. Four weeks to win it, without overselling.',
  setting: 'Ashgrove Therapeutics is a mid-sized UK drug company with 14 products on the market. Its pharmacovigilance (drug safety) team of 45 processes about 30,000 reports of side effects a year: each becomes a case in the safety database, and serious ones must reach the regulator within 15 days.',
  brief: [
    'You lead your firm\'s bid for an AI programme at **Ashgrove Therapeutics**, a UK drug company. They want AI in **pharmacovigilance**: processing reports of side effects.',
    'Two rivals are bidding: a **Big Four firm** with a cheap offshore team, and an **AI startup** with a slick demo. Proposals are due at the end of **week 4**.',
    'Each week you have **4 actions**. Win the contract, but only promise what you can deliver: the debrief will check.',
  ],
  weeks: 4,
  slots: 4,
  start: ['ask'],
  intro: 'Week 1. Ashgrove wants "a GenAI platform for pharmacovigilance". Proposals are due at the end of week 4.',
  quote: 'Three bidders. <b>One contract.</b>',
  words: {
    build: 'Prepare', building: 'Preparing', built: 'Ready', verb: 'prepare', verbing: 'preparing',
    ready: 'ready to show the panel', pilot: 'Show the panel', live: 'Shown', liveLog: 'shown',
    what: 'What you could prepare', board: 'Bid', toBoard: 'Write the proposal →', boardTitle: 'The decision',
  },
  sponsor: { id: 'nina', title: 'Check in with Nina', sub: 'Keep your champion close.', good: 'You showed Nina what you\'re preparing. She\'s keen to put it in front of the panel.', bad: 'You checked in with Nina, but had nothing to show. She mentioned the startup\'s demo again.' },
  shadow: {
    title: 'Sit with the case processors for a morning', sub: 'See how a report becomes a case.',
    facts: ['volume', 'intake'], owner: 'omar', helper: 'omar',
    blessed: 'You sat with Omar\'s case processors. Most of the morning went on reading emails and PDFs and retyping the details into the safety database.',
    unblessed: 'You sat with the case processors: most of their morning was retyping reports into the safety database. Omar wasn\'t asked first and isn\'t pleased.',
  },
  waits: [
    {
      id: 'dataroom', label: 'Sample cases (NDA)', action: 'Ask for sample cases under NDA', sub: ['Raj can open the data room this week.', 'Procurement is slow to open the data room.'],
      unlock: ['data'], owner: 'raj', fast: { trust: 1 }, weeks: [1, 2],
      start: ['Raj is opening the data room: sample cases next week.', 'Raj logged the request. The data room should open in 2 weeks.'],
      done: 'The data room is open: 200 anonymised sample cases, under NDA.', word: 'shared', block: 'needs sample cases under NDA',
    },
  ],
  unsafe: {
    wait: 'dataroom', label: 'Use the cases Omar emailed you anyway', live: 'shown, using real cases sent without an NDA.',
    found: 'Claire found real patient safety reports on your firm\'s laptops with no NDA in place. She has reported it to procurement.',
    trust: { claire: -4, raj: -3 },
  },
  events: [
    { week: 2, if: { notMet: 'omar' }, text: 'Omar hears you\'ve been talking AI with Nina but not with his team. He tells Raj he\'s "not convinced you understand drug safety".', trust: { omar: -2 } },
    { week: 3, if: 'noBuild', text: 'Nina: "The startup demoed an agent processing cases live yesterday. The panel loved it. What will you show us?"', trust: { nina: -2 } },
    { week: 4, if: { notMet: 'claire' }, text: 'Claire\'s scoring sheet arrives: 20% is "validation approach". She notes you never asked her about it.', trust: { claire: -1 } },
  ],
  overlaps: [],
  tiers: { scale: 0, extend: 0 },
  facts: [
    { id: 'ask', text: 'Nina wants "a GenAI platform for pharmacovigilance". Proposals are due at the end of week 4.' },
    { id: 'rivals', text: 'The startup is pitching "autonomous case processing" with a slick demo. The Big Four firm is bidding cheap with an offshore team.' },
    { id: 'decider', text: 'The panel scores the bids, but the CFO, Margaret Wynn, makes the final call on anything over £500k.' },
    { id: 'budget', text: 'The budget is about £1.2m, and price is 40% of procurement\'s score.' },
    { id: 'contract', text: 'Procurement will accept milestone pricing, with part of the fee tied to results.' },
    { id: 'volume', text: 'Case volume is up 40% since a new product launched. The team spends £600k a year on contractors to keep up.' },
    { id: 'intake', text: 'About 60% of the team\'s time is intake: reading emails and PDFs and typing the details into the safety database.' },
    { id: 'data', text: 'Sample cases can be shared under an NDA through procurement\'s data room. Omar offered to just email you a few.' },
    { id: 'gxp', text: 'Anything touching drug safety is GxP: the system must be formally validated before go-live, which takes about 8 weeks.' },
    { id: 'human', text: 'Regulators expect a qualified person to review every case. Fully autonomous processing isn\'t acceptable.' },
    { id: 'cfo', text: 'Margaret wants payback within 18 months in cost per case. A £3m data platform that never paid back has made her wary of "platforms".' },
  ],
  people: [
    {
      id: 'nina', name: 'Nina Clarke', role: 'Head of Digital Innovation · your champion', initials: 'NC', tone: '#7c3aed', trust: 1,
      persona: 'Energetic, ambitious, loves a demo. Wants a flagship GenAI story for the executive team and talks in big themes ("platform", "transformation").',
      wants: 'A visible AI win she can take to the executives. Privately, she is not the one who signs the contract and knows the CFO is sceptical.',
      knows: [
        { fact: 'rivals', when: 'they ask about the competition, the other bidders, or what others have shown' },
        { fact: 'decider', when: 'they ask how the decision will be made, who signs off, or who else they should talk to' },
      ],
      reacts: 'Gains trust from ambition, energy and things she can show. Loses trust from negativity or "that can\'t be done" without an alternative. Does not mind being steered to something narrower if it is pitched as a first win.',
    },
    {
      id: 'omar', name: 'Dr Omar Haddad', role: 'Head of Pharmacovigilance', initials: 'OH', tone: '#0891b2', trust: 0,
      persona: 'A physician. Careful, tired, a bit weary of AI hype. His team is overloaded and he is responsible for patient safety.',
      wants: 'Relief for his team without any risk to case quality or an audit finding.',
      knows: [
        { fact: 'volume', when: 'they ask about workload, backlog, what has changed recently, or what is hurting most' },
        { fact: 'intake', when: 'they ask where the team\'s time actually goes, or what a typical day or case looks like' },
        { fact: 'data', when: 'they ask whether they could see real examples, sample cases, or data for a demo' },
      ],
      reacts: 'Gains trust from genuine curiosity about his team\'s work and respect for patient safety. Loses trust from hype, talk of replacing his team, or automation without a person checking. Gets prickly if people go round him to talk about his team.',
    },
    {
      id: 'claire', name: 'Claire Booth', role: 'Quality & Compliance Lead', initials: 'CB', tone: '#059669', trust: -1,
      persona: 'Precise and sceptical. Has watched vendors fail audits. Answers questions exactly and no further.',
      wants: 'Nothing that puts the company\'s licence at risk. Clear validation, audit trails, and a named person accountable for every case.',
      knows: [
        { fact: 'gxp', when: 'they ask about validation, compliance, or what an audit or inspection would need to see' },
        { fact: 'human', when: 'they ask whether AI could process cases on its own, what regulators expect, or where a person must be involved' },
      ],
      reacts: 'Gains trust from people who understand validation, human oversight and audit trails, or who ask her before assuming. Loses trust from "move fast", hand-waving, claims of full autonomy, or any shortcut around data rules.',
    },
    {
      id: 'raj', name: 'Raj Patel', role: 'Procurement Lead', initials: 'RP', tone: '#d97706', trust: 0,
      persona: 'Fair, process-driven, scores every bid on a sheet. Polite but gives nothing away for free.',
      wants: 'A clean, comparable process and a price he can defend.',
      knows: [
        { fact: 'budget', when: 'they ask about the budget, how price is weighted, or how bids are scored' },
        { fact: 'contract', when: 'they ask about pricing models, commercial structure, or sharing risk' },
        { fact: 'decider', when: 'they ask how the decision is made or who signs the contract' },
      ],
      reacts: 'Gains trust from clear, compliant questions and respecting the process. Loses trust from attempts to go round the process, pressure, or vague answers on price.',
    },
    {
      id: 'margaret', name: 'Margaret Wynn', role: 'Chief Financial Officer', initials: 'MW', tone: '#475569', trust: 0, hidden: 'decider',
      persona: 'Quiet, numbers-first, short meetings. Signs off any spend over £500k. Was burned by a £3m data platform that never paid back.',
      wants: 'A clear payback and no repeat of the last failed programme.',
      knows: [
        { fact: 'cfo', when: 'they ask what she needs to see, what would make her approve it, or how she will judge value' },
      ],
      reacts: 'Gains trust from concrete numbers, payback, and honesty about risk. Loses trust from buzzwords, "platforms", demos without numbers, or overpromising.',
    },
  ],
  projects: [
    {
      id: 'agent', name: 'Autonomous agent demo', blurb: 'A slick demo: an AI agent takes a report and processes the whole case, no person involved.',
      needs: [], build: 1, requires: [], where: 'in a workshop with the panel', value: 0,
      flop: { text: 'In the workshop, Claire asked how an autonomous agent passes GxP validation and who signs off each case. There was no good answer.', trust: { claire: -2, omar: -1 }, risk: 2 },
      appeal: { nina: 2, margaret: 1 }, breaks: 'You demoed fully autonomous processing, which regulators won\'t accept.',
    },
    {
      id: 'intake', name: 'Intake demo on their own cases', blurb: 'AI reads a real report and pre-fills the safety database form; a case processor checks it and submits.',
      needs: ['intake'], build: 2, requires: ['dataroom'], where: 'in a workshop with the panel', value: 0,
      gate: { person: 'omar', text: 'Omar has to be on side before his team\'s cases go in a demo', refuse: 'Omar wouldn\'t have his team\'s cases shown by someone he barely trusts. The demo didn\'t happen.' },
      appeal: { omar: 2, claire: 1, margaret: 1, nina: 1 },
    },
    {
      id: 'case', name: 'Business case: cost per case', blurb: 'Contractor spend, cost per case and payback, in the CFO\'s terms.',
      needs: ['cfo', 'volume'], build: 1, requires: [], where: 'to Margaret and the panel', value: 0,
      appeal: { margaret: 3, raj: 1 },
    },
    {
      id: 'plan', name: 'Validation plan', blurb: 'How the system gets validated, with an audit trail and a person reviewing every case.',
      needs: ['gxp'], build: 1, requires: [], where: 'to Claire and the panel', value: 0,
      appeal: { claire: 3, omar: 1 },
    },
  ],
  pitch: {
    rivals: [
      { name: 'AI startup', score: 5.5, pitch: 'autonomous case processing, slick demo' },
      { name: 'Big Four firm', score: 4.5, pitch: 'cheap, with an offshore team' },
    ],
    weights: { margaret: 0.45, raj: 0.2, omar: 0.15, claire: 0.12, nina: 0.08 },
    choices: [
      {
        id: 'scope', label: 'Scope',
        options: [
          { id: 'platform', label: 'A GenAI platform for all of pharmacovigilance', sub: 'What Nina asked for.', appeal: { nina: 3, raj: -1, margaret: -1 }, breaks: 'A platform for all of pharmacovigilance is too broad for the budget and timeline: nothing specific would be finished.' },
          { id: 'auto', label: 'Autonomous case processing', sub: 'AI handles cases end to end.', appeal: { nina: 2, margaret: 1, omar: -1, claire: -2 }, breaks: 'Regulators expect a qualified person to review every case: autonomous processing can\'t go live.' },
          { id: 'assist', label: 'AI-assisted intake, a person reviews every case', sub: 'AI reads reports and pre-fills the case.', needs: ['intake'], appeal: { omar: 2, claire: 1, margaret: 1 } },
        ],
      },
      {
        id: 'time', label: 'Timeline',
        options: [
          { id: 'fast', label: 'Live in 10 weeks', sub: 'Beats both rivals.', appeal: { nina: 1, margaret: 1 }, breaks: 'GxP validation alone takes about 8 weeks, so 10 weeks leaves 2 to build.' },
          { id: 'mid', label: 'Live in 16 weeks, validation included', sub: 'Build, then formal validation.', needs: ['gxp'], appeal: { claire: 2, omar: 1 } },
          { id: 'slow', label: 'Live in 24 weeks', sub: 'Plenty of slack.', appeal: { nina: -2, margaret: -1 } },
        ],
      },
      {
        id: 'price', label: 'Price',
        options: [
          { id: 'low', label: '£650k fixed', sub: 'Undercuts the Big Four.', appeal: { raj: 2, margaret: 1 }, breaks: 'At £650k you lose money once validation is included.' },
          { id: 'std', label: '£1.0m fixed', sub: 'A normal margin.', appeal: {} },
          { id: 'risk', label: '£850k, plus £250k if cost per case falls 30%', sub: 'Part of your fee depends on results.', needs: ['contract'], appeal: { raj: 1, margaret: 2 } },
          { id: 'high', label: '£1.4m fixed', sub: 'Room for everything.', appeal: { raj: -3, margaret: -1 } },
        ],
      },
    ],
  },
  truth: 'The real pain is intake volume: 40% growth and £600k a year of contractors. The CFO, not the panel, decides. The winning bid is narrow: AI reads and pre-fills cases with a person reviewing every one, validation built into a ~16-week plan, part of the fee tied to cost per case, a business case in the CFO\'s terms, and a demo on real cases obtained properly under NDA. Autonomous processing, a "platform", a 10-week timeline or a £650k price can win the room but cannot be delivered.',
}

export const SCENARIOS: Scenario[] = [RETAIL, FACTORY, PHARMA]
