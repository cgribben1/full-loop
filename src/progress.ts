// Progress kept in this browser: how far each level got, and whether it was finished.

const KEY = 'fullloop.progress'
type Progress = Record<string, { reached: number; done?: boolean }> // reached: stages completed

const read = (): Progress => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
}
const write = (p: Progress) => localStorage.setItem(KEY, JSON.stringify(p))

export const progressOf = (levelId: string) => read()[levelId] ?? { reached: 0 }

export function markReached(levelId: string, stagesDone: number) {
  const p = read()
  const cur = p[levelId] ?? { reached: 0 }
  if (stagesDone > cur.reached) write({ ...p, [levelId]: { ...cur, reached: stagesDone } })
}

export function markDone(levelId: string, stages: number) {
  const p = read()
  write({ ...p, [levelId]: { reached: stages, done: true } })
}

// one-off hints, shown once per browser
export const seen = (id: string) => localStorage.getItem(`fullloop.seen.${id}`) === '1'
export const markSeen = (id: string) => localStorage.setItem(`fullloop.seen.${id}`, '1')
