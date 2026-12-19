import { evidenceOf } from './scientists'
import type { ArtifactRecord, BenchmarkRecord, MeasurePoint, RunRecord } from './types'

const SCORE_METRICS = ['accuracy', 'pass_at_1_pct', 'pass_rate_pct']
const NOT_SCORES = new Set(['stderr', 'duration_ms', 'latency_ms', 'unknown_excluded', 'ranking_disabled'])

/**
 * `gpqa_diamond` and `enso.gpqa_diamond` name one task twice: an id that is
 * another id with a namespace in front. Two namespaces that share a suffix
 * (`kai.ag_news`, `jev.ag_news`) are two tasks.
 */
export function duplicates(ids: Iterable<string>) {
  const all = new Set(ids)
  const twin = new Map<string, string>()
  for (const id of all) {
    const dot = id.indexOf('.')
    const bare = dot > 0 ? id.slice(dot + 1) : ''
    if (bare && all.has(bare)) {
      twin.set(id, bare)
      twin.set(bare, id)
    }
  }
  return twin
}

/** "higher is better" / "lower is better", as the benchmark's notes state it for its metric. */
export function lowerIsBetter(bm: BenchmarkRecord | undefined, metric: string) {
  const line = (bm?.notes ?? '').split('\n').find((l) => l.startsWith(`${metric}:`))
  return /lower is better/i.test(line ?? '')
}

export function scoreOf(run: RunRecord, bm: BenchmarkRecord | undefined): MeasurePoint | undefined {
  const ms = (run.measures ?? []).filter((m) => Number.isFinite(m.value) && !NOT_SCORES.has(m.metric))
  for (const name of [bm?.metric, ...SCORE_METRICS]) {
    const hit = ms.find((m) => m.metric === name)
    if (hit) return hit
  }
  return ms[0]
}

export interface Interval {
  lo: number
  hi: number
  /** `reported` by the run, `stderr` (value ± 1.96 se) or `wilson` (k of n) when the run gave none. */
  source: 'reported' | 'stderr' | 'wilson'
}

export function interval(run: RunRecord, m: MeasurePoint): Interval | null {
  if (m.lo != null && m.hi != null) return { lo: m.lo, hi: m.hi, source: 'reported' }
  const se = (run.measures ?? []).find((x) => x.metric === 'stderr' && x.category === m.category)
  if (se && se.value > 0) return { lo: m.value - 1.96 * se.value, hi: m.value + 1.96 * se.value, source: 'stderr' }
  const k = m.n
  const n = m.of
  if (k != null && n != null && n > 0 && k >= 0 && k <= n && Math.abs(m.value - k / n) < 1e-3 * Math.max(1, Math.abs(m.value))) {
    const p = k / n
    const z = 1.96
    const d = 1 + (z * z) / n
    const c = (p + (z * z) / (2 * n)) / d
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
    return { lo: c - h, hi: c + h, source: 'wilson' }
  }
  return null
}

export function format(metric: string, v: number) {
  if (/_pct$/.test(metric)) return `${v.toFixed(1)}%`
  if (v >= 0 && v <= 1 && /accuracy|rate|pass|recall|precision|f1|auc/i.test(metric)) return `${(v * 100).toFixed(1)}%`
  return String(Number(v.toPrecision(4)))
}

export interface BenchmarkRow {
  id: string
  /** The other id this task is also filed under, when there is one. */
  twin: string | null
  runs: number
  best: null | { run: RunRecord; metric: string; value: number; n: number | null; interval: Interval | null; lower: boolean }
}

/** One row per benchmark id with runs: the best score among runs that carry full evidence. */
export function benchmarkRows(
  benchmarks: readonly BenchmarkRecord[],
  runs: readonly RunRecord[],
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>,
): BenchmarkRow[] {
  const defs = new Map(benchmarks.map((b) => [b.id, b]))
  const byId = new Map<string, RunRecord[]>()
  for (const r of runs) {
    if (!r.benchmark || r.revision === 'retracted') continue
    const list = byId.get(r.benchmark)
    if (list) list.push(r)
    else byId.set(r.benchmark, [r])
  }
  const twin = duplicates(byId.keys())
  return [...byId.entries()]
    .map(([id, rs]): BenchmarkRow => {
      const bm = defs.get(id)
      let best: BenchmarkRow['best'] = null
      for (const run of rs) {
        if (!evidenceOf(run, artifacts.get(run.id)).full) continue
        const m = scoreOf(run, bm)
        if (!m) continue
        const lower = lowerIsBetter(bm, m.metric)
        if (best && (lower ? m.value >= best.value : m.value <= best.value)) continue
        best = { run, metric: m.metric, value: m.value, n: m.of ?? run.answered ?? run.questions ?? null, interval: interval(run, m), lower }
      }
      return { id, twin: twin.get(id) ?? null, runs: rs.length, best }
    })
    .sort((a, b) => Number(Boolean(b.twin)) - Number(Boolean(a.twin)) || Number(Boolean(b.best)) - Number(Boolean(a.best)) || b.runs - a.runs || a.id.localeCompare(b.id))
}
