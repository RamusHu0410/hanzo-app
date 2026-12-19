// @vitest-environment happy-dom
import { createElement } from 'react'
import { expect, test, vi } from 'vitest'
import { mount, tap } from '../../vitest.real'
import { BenchmarkPanel } from './BenchmarkPanel'
import type { ArtifactRecord, RunRecord } from './types'

test('protocol labels and counts stay visible, and details reveal all result IDs', async () => {
  const app = await mount()
  try {
    const runs = ['first', 'repair', 'repeat'].map((protocol, i): RunRecord => ({
      id: 'record-' + protocol, benchmark: 'coding', split: 'blind', by: JSON.stringify({ protocol }),
      commit: 'c'.repeat(40), completion: 'complete', answered: 100, questions: 100,
      dataset_digest: 'sha256:' + 'd'.repeat(64), max_tokens: 4096,
      measures: [{ category: 'all', metric: 'accuracy', value: [0.61, 0.89, 0.62][i] }],
    }))
    const artifacts = new Map(runs.map((r) => [r.id, [
      { run_id: r.id, kind: 'evidence', sha256: 'a'.repeat(64) } as ArtifactRecord,
    ]]))
    const openAll = vi.fn()
    const render = (records: RunRecord[]) =>
      app.draw(createElement(BenchmarkPanel, { benchmarks: [], runs: records, artifacts, openAll }))
    const button = (prefix: string) => {
      const el = [...app.box.querySelectorAll('button,[role="button"]')].find((e) => e.textContent?.includes(prefix))
      if (!el) throw Error('Missing button ' + prefix)
      return el
    }
    await render([])
    expect(app.box.textContent).toContain('No benchmark has a run yet.')
    await render(runs)
    for (const label of ['first', 'repair', 'blind', '61.0%', '89.0%', 'n=100']) expect(app.box.textContent).toContain(label)
    expect(app.box.textContent).not.toContain('record-first')
    await tap(button('Show details'))
    for (const run of runs) expect(app.box.textContent).toContain(run.id)
    expect(app.box.textContent).toContain('4096')
    expect(app.box.textContent).toContain('d'.repeat(12))
    await tap(button('Hide details'))
    expect(app.box.textContent).not.toContain('record-repeat')
    await tap(button('All benchmarks'))
    expect(openAll).toHaveBeenCalledTimes(1)
  } finally {
    await app.done()
  }
})
