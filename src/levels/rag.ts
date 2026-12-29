import { RAG_BEATS } from './beats'
import { RAG_REACTIONS, RAG_STAGES } from '../data/ragStages'
import { simulateRag } from '../simRag'
import { buildRagIngestTrace, buildRagTrace, canTraceRag } from '../traceRag'
import type { Level } from './types'

export const RAG: Level = {
  id: 'rag',
  title: 'Knowledge assistant',
  tagline: 'An AI assistant that answers staff questions from company documents. Then it makes things up, gets expensive and leaks.',
  topics: ['Retrieval (RAG)', 'Embeddings and vector search', 'Model routing', 'Permissions'],
  stages: RAG_STAGES,
  reactions: RAG_REACTIONS,
  parts: ['browser', 'lb', 'api', 'auth', 'cache', 'llm', 'llmSmall', 'embed', 'vector', 'objstore', 'queue', 'worker', 'sql', 'kv', 'cdn'],
  simulate: simulateRag,
  canTrace: canTraceRag,
  animatedIo: true,
  loopTrace: true,
  altTrace: { mainLabel: 'A question', label: 'A new document', why: 'Connect the document store through a worker to the embedding model and vector database first.', build: buildRagIngestTrace },
  buildTrace: (nodes, edges, sim, _stage, flags) => buildRagTrace(nodes, edges, sim, flags),
  traceLabel: 'Trace a question',
  overrides: {
    browser: {
      name: 'Chat app',
      blurb: 'Where staff type questions, in a browser or inside Teams or Slack.',
      io: {
        input: { cols: ['user action'], rows: [['Priya asks "How many days of holiday do I get?"'], ['Tom asks "Can I expense a taxi after 9pm?"']] },
        output: { cols: ['sends'], rows: [['POST /ask  { "q": "How many days of holiday…" }'], ['POST /ask  { "q": "Can I expense a taxi…" }']] },
      },
    },
    api: {
      blurb: 'Runs your code: gathers context, builds the prompt, calls the model.',
      io: {
        input: { cols: ['request', 'from'], rows: [['POST /ask  "How many days of holiday…"', 'priya'], ['POST /ask  "Can I expense a taxi…"', 'tom']] },
        output: { cols: ['response'], rows: [['200 "25 days plus bank holidays [UK handbook §6.1]"'], ['200 "Yes, after 9pm, up to £50 [Expenses policy §3]"']] },
      },
    },
    cache: {
      name: 'Semantic cache',
      blurb: 'Remembers recent answers and matches new questions by meaning, not exact text.',
      io: {
        input: { cols: ['question'], rows: [['"How much annual leave do I get?"'], ['"What\'s the office wifi password?"']] },
        output: { cols: ['result', 'time'], rows: [['HIT: same meaning as a cached question', '3 ms'], ['MISS → ask the model', '2 ms']] },
      },
    },
    objstore: {
      name: 'Document store',
      blurb: 'Where the source documents live: SharePoint, Google Drive, Confluence, S3.',
      io: {
        input: { cols: ['request'], rows: [['LIST /hr/policies'], ['GET /hr/policies/uk-handbook.pdf']] },
        output: { cols: ['response'], rows: [['412 documents'], ['200 application/pdf (1.8 MB)']] },
      },
    },
    worker: {
      name: 'Indexing worker',
      blurb: 'Reads documents, splits them into chunks, embeds each chunk and loads it into the vector database.',
      io: {
        input: { cols: ['job'], rows: [['index uk-handbook.pdf'], ['re-index expenses-policy.docx (edited)']] },
        output: { cols: ['result'], rows: [['64 chunks embedded and stored'], ['3 changed chunks replaced']] },
      },
    },
    queue: {
      blurb: 'Holds "document changed" events so the worker only re-indexes what changed.',
      io: {
        input: { cols: ['topic', 'event'], rows: [['doc-changes', '{ doc: "expenses-policy.docx", action: "edited" }'], ['doc-changes', '{ doc: "old-travel.pdf", action: "deleted" }']] },
        output: { cols: ['read by', 'lag'], rows: [['indexing worker', '2 s'], ['indexing worker', '2 s']] },
      },
    },
  },
  beats: RAG_BEATS,
  choiceFlags: [{ id: 'cacheByGroup', meaning: 'They chose to keep cached answers separate per permission group.' }],
  quiz: [
    {
      q: 'Why does a plain LLM give wrong answers about company policy?',
      options: ['It has never seen the company\'s documents, so it fills the gap with plausible guesses', 'Its servers are too slow', 'It can only answer yes/no questions'],
      answer: 0, why: 'Models only know their training data; private documents have to be supplied in the prompt.',
    },
    {
      q: 'What do the embedding model and vector database do together?',
      options: ['Find the document chunks closest in meaning to the question', 'Store the chat history', 'Make the model answer faster'],
      answer: 0, why: 'Embeddings turn text into vectors; similar meanings land near each other, so a nearest-neighbour search finds relevant passages.',
    },
    {
      q: 'What makes a semantic cache different from a normal cache?',
      options: ['It matches questions by meaning, so "annual leave" can hit a cached "holiday" answer', 'It never expires', 'It stores whole documents'],
      answer: 0, why: 'Exact-text caching rarely hits on natural language; matching by meaning does.',
    },
    {
      q: 'What is model routing?',
      options: ['Sending easy questions to a small, cheap model and hard ones to a large model', 'Spreading requests across several copies of the same model', 'Switching provider when one is down'],
      answer: 0, why: 'Most questions are easy; paying large-model prices for all of them wastes money and rate limit.',
    },
    {
      q: 'Where should document permissions be enforced?',
      options: ['When searching: only retrieve chunks the user may read, and keep cached answers per permission group', 'In the prompt: tell the model not to reveal secrets', 'In the chat app, by hiding answers'],
      answer: 0, why: 'A model can be talked into anything; if it never sees the restricted text, it cannot leak it.',
    },
  ],
}
