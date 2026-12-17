import { classifyVerdict, type ExperimentRecord } from './types'

/** Domain-neutral velocity of loaded canonical evidence. Never counts revisions as new work. */
export function researchVelocity(records: readonly ExperimentRecord[]) {
  const current = new Map<string, ExperimentRecord>()
  for (const row of records) {
    if (!row.id || !row.canonical || row.meta?.historical || row.revision === 'retracted') continue
    const key = JSON.stringify([row.project, row.id])
    const prev = current.get(key)
    if (!prev || (row.seq ?? row.ts) >= (prev.seq ?? prev.ts)) current.set(key, row)
  }
  const outcomes = { supported: 0, refuted: 0, promising: 0, unresolved: 0, unfinished: 0 }
  const dates = new Map<string, number>()
  for (const row of current.values()) {
    if (['complete', 'completed', 'succeeded', 'finished'].includes(row.status.toLowerCase())) {
      const verdict = classifyVerdict(row)
      if (verdict === 'proven') outcomes.supported++
      else if (verdict === 'refuted') outcomes.refuted++
      else if (verdict === 'promising_inconclusive') outcomes.promising++
      else outcomes.unresolved++
    } else outcomes.unfinished++
    if (Number.isFinite(row.ts) && row.ts > 0) {
      const date = new Date(row.ts * 1000)
      if (Number.isFinite(date.getTime())) {
        const day = date.toISOString().slice(0, 10)
        dates.set(day, (dates.get(day) ?? 0) + 1)
      }
    }
  }
  const days = Array.from(dates, ([day, count]) => ({ day, count })).sort((a,b) => a.day.localeCompare(b.day))
  return { total: current.size, outcomes, resolved: outcomes.supported + outcomes.refuted, days }
}
