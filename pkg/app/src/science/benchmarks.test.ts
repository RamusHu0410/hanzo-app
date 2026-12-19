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
