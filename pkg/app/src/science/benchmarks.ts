import { evidenceOf } from './scientists'
import type { ArtifactRecord, BenchmarkRecord, MeasurePoint, RunRecord } from './types'

const SCORE_METRICS = ['accuracy', 'pass@1', 'pass_at_1', 'pass_at_1_pct', 'pass_rate_pct', 'accuracy_pct']
const CONTROL = new Set(['stderr', 'unknown_excluded', 'ranking_disabled'])
const OVERALL = new Set(['', 'all', 'overall', 'global', 'total', 'aggregate'])

/** Only recognized proportions get percent formatting or a probability bar. */
export function scale(metric: string): 1 | 100 | null {
  if (metric.endsWith('_pct')) return 100
  return /^(?:(?:[a-z0-9]+_)*accuracy|pass@\d+|pass_at_\d+|pass_rate|recall|precision|f1|auc|success_rate)$/.test(metric) ? 1 : null
}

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
  const ms = run.measures ?? []
  if (ms.some((m) => (m.metric === 'ranking_disabled' || m.metric === 'unknown_excluded') && m.value !== 0)) return
  const primary = bm?.metric?.trim()
  for (const name of primary ? [primary] : SCORE_METRICS) {
    if (CONTROL.has(name)) continue
    const hits = ms.filter((m) => m.metric === name)
    if (!hits.length) continue
    const totals = hits.filter((m) => OVERALL.has((m.category ?? '').toLowerCase()))
    if (totals.length !== 1) return
    const m = totals[0]
    const end = scale(name)
    if (!Number.isFinite(m.value) || (end && (m.value < 0 || m.value > end))) return
    return m
  }
}

export interface Interval {
  lo: number
  hi: number
  /** `reported` by the run, `stderr` (value ± 1.96 se) or `wilson` (k of n) when the run gave none. */
  source: 'reported' | 'stderr' | 'wilson'
}

export function interval(run: RunRecord, m: MeasurePoint): Interval | null {
  const end = scale(m.metric)
  if (m.lo != null && m.hi != null && Number.isFinite(m.lo) && Number.isFinite(m.hi) && m.lo <= m.hi) {
    return { lo: m.lo, hi: m.hi, source: 'reported' }
  }
  const se = (run.measures ?? []).find((x) => x.metric === 'stderr' && x.category === m.category)
  if (se && Number.isFinite(se.value) && se.value > 0) {
    const lo = m.value - 1.96 * se.value
    const hi = m.value + 1.96 * se.value
    return { lo: end ? Math.max(0, lo) : lo, hi: end ? Math.min(end, hi) : hi, source: 'stderr' }
  }
  const k = m.n
  const n = m.of
  if (!end || k == null || n == null || !Number.isInteger(n) || !Number.isInteger(k) ||
      n <= 0 || k < 0 || k > n || Math.abs(m.value / end - k / n) > 1e-3) return null
  const p = k / n
  const z = 1.96
  const d = 1 + (z * z) / n
  const c = (p + (z * z) / (2 * n)) / d
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d
  return { lo: end * Math.max(0, c - h), hi: end * Math.min(1, c + h), source: 'wilson' }
}

export function format(metric: string, v: number) {
  const end = scale(metric)
  return end ? `${((v / end) * 100).toFixed(1)}%` : String(Number(v.toPrecision(4)))
}

export interface BenchmarkGroup {
  run: RunRecord
  metric: string
  value: number
  n: number
  interval: Interval | null
  lower: boolean
  protocol: string
}

export interface BenchmarkRow {
  project: string
  id: string
  twin: string | null
  runs: number
  /** Only meaningful when there is a single comparison group. */
  best: BenchmarkGroup | null
  groups: BenchmarkGroup[]
}

function protocolOf(run: RunRecord): string {
  if (!run.by?.trim().startsWith('{')) return ''
  try {
    const p = JSON.parse(run.by)?.protocol
    return typeof p === 'string' ? p.trim() : ''
  } catch {
    return ''
  }
}

const projectOf = (r: RunRecord | BenchmarkRecord) => r.project || 'default'
const keyOf = (x: RunRecord | BenchmarkRecord, id: string) => JSON.stringify([projectOf(x), id])

/** Keep panel sizes, protocol variants and grading budgets independent within a benchmark. */
export function benchmarkRows(
  benchmarks: readonly BenchmarkRecord[],
  runs: readonly RunRecord[],
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>,
): BenchmarkRow[] {
  const defs = new Map(benchmarks.map((b) => [keyOf(b, b.id), b]))
  const byId = new Map<string, RunRecord[]>()
  const ids = new Map<string, Set<string>>()
  for (const run of runs) {
    if (!run.benchmark || run.revision === 'retracted') continue
    const key = keyOf(run, run.benchmark)
    const list = byId.get(key) ?? []
    list.push(run)
    byId.set(key, list)
    const project = projectOf(run)
    const names = ids.get(project) ?? new Set<string>()
    ids.set(project, names.add(run.benchmark))
  }
  const twins = new Map([...ids].map(([project, names]) => [project, duplicates(names)]))
  return [...byId.entries()].map(([key, rs]): BenchmarkRow => {
    const { benchmark: id } = rs[0]
    const project = projectOf(rs[0])
    const bm = defs.get(key)
    const bestByScope = new Map<string, BenchmarkGroup>()
    for (const run of rs) {
      const files = (artifacts.get(run.id) ?? []).filter((a) => a.run_id === run.id && (a.project || 'default') === project)
      if (!evidenceOf(run, files).full) continue
      const m = scoreOf(run, bm)
      if (!m) continue
      const n = m.of ?? run.answered ?? run.questions ?? m.n
      if (n == null || !Number.isSafeInteger(n) || n <= 0) continue
      const lower = lowerIsBetter(bm, m.metric)
      const protocol = protocolOf(run)
      const scope = JSON.stringify([protocol, run.split, run.dataset_digest, run.prompt_digest,
        run.max_tokens, run.k, run.temperature, m.metric, n, run.questions])
      const prior = bestByScope.get(scope)
      if (prior && (lower ? m.value >= prior.value : m.value <= prior.value)) continue
      bestByScope.set(scope, { run, metric: m.metric, value: m.value, n, interval: interval(run, m), lower, protocol })
    }
    const groups = [...bestByScope.values()].sort((a, b) =>
      b.n - a.n || a.protocol.localeCompare(b.protocol) || a.run.id.localeCompare(b.run.id))
    return { id, project, twin: twins.get(project)?.get(id) ?? null, runs: rs.length, groups,
      best: groups.length === 1 ? groups[0] : null }
  }).sort((a, b) => Number(b.groups.length > 0) - Number(a.groups.length > 0)
    || Number(Boolean(b.twin)) - Number(Boolean(a.twin)) || b.runs - a.runs || a.id.localeCompare(b.id))
}
