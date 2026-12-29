// Why a part on the canvas plays no part in the traced request, per level (shown on the trace's verdict card).
export const MISFITS: Record<string, Record<string, string>> = {
  shortener: {
    queue: 'A redirect needs an answer right now; a queue is for work that can wait.',
    worker: 'Background jobs don\'t help a click that needs an instant redirect.',
    objstore: 'Built for big files, not millions of tiny lookups.',
    idgen: 'Only needed when creating a new link, not when following one.',
    sql: 'A second database: the request only reads from one.',
    kv: 'A second database: the request only reads from one.',
    docdb: 'A second database: the request only reads from one.',
    cdn: 'Not on this request\'s path.',
  },
  rag: {
    sql: 'An exact-match database: it can\'t search by meaning, so it can\'t find relevant passages.',
    kv: 'An exact-match database: it can\'t search by meaning, so it can\'t find relevant passages.',
    docdb: 'An exact-match database: it can\'t search by meaning, so it can\'t find relevant passages.',
    cdn: 'Answers are personal and change, so there\'s nothing useful to keep at the edge.',
    worker: 'Indexing runs in the background, not while a question is answered.',
    objstore: 'Read by the indexing worker in the background, not during a question.',
    queue: 'Carries document changes to the indexer, not questions.',
    llm: 'Not needed: this easy question went to the small model.',
    idgen: 'Questions don\'t need unique IDs here.',
  },
}
