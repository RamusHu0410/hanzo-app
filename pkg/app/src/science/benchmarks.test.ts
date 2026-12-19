import { expect, test } from 'vitest'
import { benchmarkRows, duplicates, format, interval, lowerIsBetter } from './benchmarks'
import type { ArtifactRecord, BenchmarkRecord, RunRecord } from './types'

const m = (metric: string, value: number, o: object = {}) => ({ category: 'all', metric, value, lo: null, hi: null, n: null, of: null, ...o })
const run = (id: string, benchmark: string, measures: ReturnType<typeof m>[], o: Partial<RunRecord> = {}): RunRecord => ({
  id, benchmark, completion: 'complete', questions: 159, answered: 159, commit: 'abc', measures, ...o,
})
const items = (...ids: string[]) => new Map(ids.map((id) => [id, [{ sha256: id, kind: 'evidence', run_id: id } as ArtifactRecord]]))

test('an id that is another id with a namespace in front is a duplicate; two namespaces are two tasks', () => {
  const twin = duplicates(['enso.gpqa_diamond', 'gpqa_diamond', 'zen.aime_2025', 'aime_2025', 'kai.ag_news', 'jev.ag_news', 'solo'])
  expect([...twin.keys()].sort()).toEqual(['aime_2025', 'enso.gpqa_diamond', 'gpqa_diamond', 'zen.aime_2025'])
  expect(twin.get('gpqa_diamond')).toBe('enso.gpqa_diamond')
})

test('the interval is the run\'s own, else value ± 1.96 stderr, else Wilson from k of n, else none', () => {
  const r = (ms: ReturnType<typeof m>[]) => run('r', 'b', ms)
  expect(interval(r([]), m('accuracy', 0.9, { lo: 0.8, hi: 0.95 }))).toEqual({ lo: 0.8, hi: 0.95, source: 'reported' })
  const se = interval(r([m('accuracy', 0.9), m('stderr', 0.02)]), m('accuracy', 0.9))!
  expect(se.source).toBe('stderr')
  expect(se.lo).toBeCloseTo(0.8608, 4)
  const w = interval(r([]), m('accuracy', 148 / 159, { n: 148, of: 159 }))!
  expect(w.source).toBe('wilson')
  expect(w.lo).toBeGreaterThan(0.87)
  expect(w.hi).toBeLessThan(0.97)
  expect(interval(r([]), m('accuracy', 0.5, { n: 148, of: 159 }))).toBeNull()
  expect(interval(r([]), m('accuracy', 0.5))).toBeNull()
})

test('best score counts only runs with full evidence, and honours lower-is-better', () => {
  const bms = [{ id: 'enso.gpqa_diamond', metric: 'accuracy', notes: 'accuracy: higher is better' }, { id: 'lat', metric: 'p50', notes: 'p50: lower is better' }] as BenchmarkRecord[]
  expect(lowerIsBetter(bms[1], 'p50')).toBe(true)
  const runs = [
    run('a', 'enso.gpqa_diamond', [m('accuracy', 0.93)]),
    run('b', 'enso.gpqa_diamond', [m('accuracy', 0.99)], { commit: '' }),
    run('c', 'gpqa_diamond', [m('accuracy', 0.8)]),
    run('d', 'lat', [m('p50', 12)]),
    run('e', 'lat', [m('p50', 9)]),
  ]
  const rows = benchmarkRows(bms, runs, items('a', 'd', 'e'))
  const by = Object.fromEntries(rows.map((r) => [r.id, r]))
  expect(by['enso.gpqa_diamond'].best?.run.id).toBe('a')
  expect(by['enso.gpqa_diamond'].twin).toBe('gpqa_diamond')
  expect(by['gpqa_diamond'].best).toBeNull()
  expect(by['lat'].best?.value).toBe(9)
  expect(rows[0].twin).not.toBeNull()
})

test('scores print as the metric names them', () => {
  expect([format('accuracy', 0.9308), format('pass_at_1_pct', 93.8), format('p50', 12.3456)]).toEqual(['93.1%', '93.8%', '12.35'])
})

const by = (protocol: string) => JSON.stringify({ schema: 'scientist/v1', agent_id: 'runner', protocol })
const full = (id: string, protocol: string, score: number, extra: Partial<RunRecord> = {}) =>
  run(id, 'coding', [m('accuracy', score)], { split: 'blind', questions: 100, answered: 100, by: by(protocol), ...extra })

test('never pool repair, single attempts, slices, budgets, dataset revisions or projects', () => {
  const candidates = [
    full('r1', 'first-attempt', 0.61), full('r2', 'first-attempt', 0.63), full('r3', 'repair', 0.89),
    full('r4', 'first-attempt', 0.97, { questions: 5, answered: 5 }),
    full('r5', 'first-attempt', 0.91, { dataset_digest: 'sha256:abc' }),
    full('r6', 'first-attempt', 0.8, { max_tokens: 32768 }),
    full('r7', 'first-attempt', 0.44, { split: 'pilot' }),
    full('r8', 'first-attempt', 0.94, { project: 'other' }),
  ]
  const list = benchmarkRows([], candidates, items(...candidates.map((r) => r.id)))
  expect(list).toHaveLength(2)
  const row = list.find((x) => x.runs === 7)!
  expect(row.best).toBeNull()
  expect(row.groups.map((g) => g.run.id).sort()).toEqual(['r2', 'r3', 'r4', 'r5', 'r6', 'r7'])
  expect(row.groups.find((g) => g.run.id === 'r3')?.protocol).toBe('repair')
})

test('an elapsed duration, hardware flag, failed gate or subcategory cannot stand in for accuracy', () => {
  const candidates = [
    run('x', 'coding', [m('eligible', 1), m('measured_ms', 77)]),
    run('y', 'coding', [m('accuracy', 0.58), m('ranking_disabled', 1)]),
    run('z', 'coding', [m('accuracy', 0.9, { category: 'easy' }), m('accuracy', 0.1, { category: 'hard' })]),
    run('w', 'coding', [m('pass_at_1_pct', 80)]),
    run('v', 'coding', [m('accuracy', 76)]),
  ]
  const artifacts = items(...candidates.map((r) => r.id))
  const pinned = [{ id: 'coding', metric: 'accuracy' } as BenchmarkRecord]
  expect(benchmarkRows(pinned, candidates, artifacts)[0].best).toBeNull()
  expect(benchmarkRows([], candidates.slice(0, 3), artifacts)[0].best).toBeNull()
  expect(benchmarkRows([], [candidates[3]], artifacts)[0].best?.value).toBe(80)
})

test('scores keep their units, including percentage intervals from exact counts', () => {
  const ms = [m('pass_at_1_pct', 63, { n: 63, of: 100 })]
  const ci = interval(run('x', 'coding', ms), ms[0])
  expect(ci?.lo).toBeCloseTo(53.22, 1)
  expect(ci?.hi).toBeCloseTo(71.82, 1)
  expect(interval(run('a', 'lat', []), m('p50', 0.6, { n: 6, of: 10 }))).toBeNull()
  expect(interval(run('a', 'lat', []), m('p50', 4, { lo: 5, hi: 2 }))).toBeNull()
})

test('a same-ID artifact from a different project cannot qualify a result', () => {
  const a = full('collision', 'single', 0.8, { project: 'A' })
  const b = full('collision', 'single', 0.5, { project: 'B' })
  const artifacts = new Map([['collision', [{ run_id: 'collision', kind: 'evidence', project: 'B', sha256: '9'.repeat(64) }]]])
  const rows = benchmarkRows([], [a, b], artifacts)
  expect(rows.find((r) => r.project === 'A')?.best).toBeNull()
  expect(rows.find((r) => r.project === 'B')?.best?.value).toBe(0.5)
})

test('missing metadata cannot merge an observation into a known protocol', () => {
  const a = full('flag', 'repair', 0.9)
  const b = full('orphan', 'repair', 0.7, { by: '{malformed' })
  const c = full('cut', 'single', 0.8, { answered: 99 })
  const [row] = benchmarkRows([], [a, b, c], items('flag', 'orphan', 'cut'))
  expect(row.groups.map((g) => g.protocol).sort()).toEqual(['', 'repair'])
  expect(row.best).toBeNull()
})
