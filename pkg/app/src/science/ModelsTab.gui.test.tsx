// @vitest-environment happy-dom
import { createElement } from 'react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../../vitest.real'
import { ModelsTab } from './ModelsTab'
import type { LinkedMachine, RunRecord, ServedModelInventoryItem } from './types'

vi.mock('../lib/api', () => ({ api: () => 'https://api.hanzo.ai' }))
vi.mock('../lib/session', () => ({ bearer: () => 'tok-models-gui', org: () => 'hanzo' }))

const SHA_PARENT = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2'
const SHA_STALE = '9988776655443322110099887766554433221100998877665544332211009988'
const DECONTAM_SHA = '11223344556677889900aabbccddeeff11223344556677889900aabbccddeeff'
const DATASET_SHA = 'ffeeddccbbaa00998877665544332211ffeeddccbbaa00998877665544332211'

function makeEvalRun(overrides: Partial<RunRecord> & { id: string }): RunRecord {
  return {
    project: 'zen',
    benchmark: '',
    split: 'test',
    system: 'zen7',
    version: 'v2l-evo-bf16',
    checkpoint_sha256: SHA_PARENT,
    completion: 'complete',
    canonical: true,
    revision: 'original',
    source_plane: 'cloud',
    qualification_status: 'qualified_verified',
    when: '2026-12-20T09:00:00Z',
    ended: '2026-12-20T09:20:00Z',
    questions: 198,
    answered: 198,
    ...overrides,
  }
}

let at: Mounted
afterEach(async () => {
  await at?.done()
  vi.restoreAllMocks()
})

describe('ModelsTab native @hanzo/gui experience (all 5 UI states)', () => {
  test('state 1: loading renders spinner cleanly', async () => {
    at = await mount()
    await at.draw(createElement(ModelsTab, { runs: [], loading: true }))
    expect(document.querySelector('[data-slot="models-loading"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="science-models"]')).toBeNull()
  })

  test('state 2: failure renders honest error panel and wires Retry to onRefresh', async () => {
    const onRefresh = vi.fn()
    at = await mount()
    await at.draw(createElement(ModelsTab, { runs: [], error: true, onRefresh }))
    expect(document.querySelector('[data-slot="models-error"]')).not.toBeNull()
    await tap(document.querySelector('[data-slot="models-retry"]')!)
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  test('state 3: empty renders honest empty state without fake sample models', async () => {
    const onRefresh = vi.fn()
    at = await mount()
    await at.draw(createElement(ModelsTab, { runs: [], servedModels: [], onRefresh }))
    expect(document.querySelector('[data-slot="models-empty"]')).not.toBeNull()
    await tap(document.querySelector('[data-slot="models-empty-refresh"]')!)
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  test('state 4: populated-minimal (single checkpoint, 2 axes) avoids broken radar polygon and renders comparison bars', async () => {
    const minimalRuns: RunRecord[] = [
      makeEvalRun({
        id: 'min-1',
        benchmark: 'gpqa_diamond',
        measures: [{ category: 'all', metric: 'accuracy', value: 0.78, n: 154, of: 198 }],
      }),
      makeEvalRun({
        id: 'min-2',
        benchmark: 'livecodebench',
        measures: [{ category: 'all', metric: 'pass_rate', value: 0.65, n: 130, of: 200 }],
      }),
    ]
    at = await mount()
    await at.draw(createElement(ModelsTab, { runs: minimalRuns }))
    expect(document.querySelector('[data-slot="science-models"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="models-radar-few-axes"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="models-radar-svg"]')).toBeNull()
    expect(document.querySelector('[data-slot="models-results-chart"]')?.textContent).toContain('78%')
    expect(document.querySelector('[data-slot="wilson-ci"]')).not.toBeNull()
  })

  test('state 5: populated-realistic renders radar, 4-series overlay pinning, pagination >8 axes, dataset coverage, protocol mismatch guard, truth filter, and live Weight Sync Matrix dispatch', async () => {
    const originalFetch = globalThis.fetch
    const dispatchedCalls: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('/v1/workflow/namespaces/gpu-jobs/activities') && init?.method === 'POST') {
        dispatchedCalls.push(String(init.body ?? ''))
        return new Response(
          JSON.stringify({
            activityId: 'job-sync-eval-1',
            runId: 'run-sync-1',
            status: 'SCHEDULED',
            taskQueue: 'gpu:node-gpu-1',
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    try {
      const bf16Dims = {
        gpqa_diamond: 76.2,
        'science.physics': 61.5,
        math: 88.0,
        coding: 79.0,
        biology: 73.0,
        chemistry: 69.5,
        medicine: 74.0,
        economics: 65.0,
        law: 71.0,
        harness: 82.0,
      }
      const nvfp4Dims = {
        gpqa_diamond: 75.4,
        'science.physics': 60.8,
        math: 87.5,
        coding: 78.2,
        biology: 72.5,
        chemistry: 68.8,
        medicine: 73.1,
        economics: 64.2,
        law: 70.4,
        harness: 81.5,
      }
      const runs: RunRecord[] = [
        makeEvalRun({
          id: 'z7-bf16',
          system: 'zen7',
          version: 'v2l-evo-bf16',
          checkpoint_sha256: SHA_PARENT,
          dimension_scores: bf16Dims,
          measures: [],
        }),
        makeEvalRun({
          id: 'z7-nvfp4',
          system: 'zen7',
          version: 'v2l-evo-nvfp4',
          checkpoint_sha256: SHA_STALE,
          qualification_status: 'candidate_consistent',
          dimension_scores: nvfp4Dims,
          measures: [],
        }),
        makeEvalRun({
          id: 'z8-mismatch',
          system: 'zen8',
          version: 'zen8-neural-moe-bf16',
          split: 'dev',
          questions: 50,
          answered: 50,
          dimension_scores: { gpqa_diamond: 84.0, 'science.physics': 72.0, math: 92.0 },
          measures: [],
        }),
        makeEvalRun({
          id: 'satori-exp',
          system: 'satori-1',
          version: 'satori-m0-bf16',
          qualification_status: 'unverified_exploratory',
          dimension_scores: { gpqa_diamond: 60.0, 'science.physics': 55.0, math: 70.0 },
          measures: [],
        }),
        makeEvalRun({
          id: 'ds-physics',
          kind: 'dataset',
          dimension: 'science.physics',
          training_rows: 93700,
          license_partition: 'permissive',
          dataset_sha256: DATASET_SHA,
          decontam_proof_sha256: DECONTAM_SHA,
          trainable: true,
          measures: [],
        }),
      ]
      const servedModels: ServedModelInventoryItem[] = [
        { model: 'zen7-v2l-evo-mlx-8bit', node: 'node-mac-1', format: 'MLX-8bit', online: true, source: 'device' },
      ]
      const machines: LinkedMachine[] = [
        {
          id: 'node-gpu-1',
          hostname: 'node-gpu-1',
          status: 'online',
          online: true,
          os: 'linux',
          arch: 'aarch64',
          cpus: 20,
          memory_bytes: 128 * 1024 ** 3,
          memory_gb: 128,
          capacity: '20 CPU · 128 GB',
          gpus: [{ name: 'Blackwell GPU', arch: 'sm_121' }],
          capabilities: ['research.bench'],
          backends: ['CUDA', 'CPU'],
          task_queue: 'gpu:node-gpu-1',
          busy: false,
          busy_reason: '',
        },
      ]

      at = await mount()
      await at.draw(createElement(ModelsTab, { runs, servedModels, machines }))

      // 1. Default truth filter hides exploratory satori-m0
      expect(document.querySelector('[data-slot="model-card-satori-m0-bf16"]')).toBeNull()
      expect(document.querySelector('[data-slot="models-radar-svg"]')).not.toBeNull()
      // 10 axes auto-paginate into 2 pages (8 + 2)
      expect(document.querySelector('[data-slot="axis-page-2"]')).not.toBeNull()

      // 2. Per-axis dataset coverage badge appears on science.physics
      await tap(document.querySelector('[data-slot="domain-group-science_math"]')!)
      const covText = document.querySelector('[data-slot="axis-dataset-coverage"]')?.textContent ?? ''
      expect(covText).toContain('93.7K rows')
      expect(covText).toContain('decontam')

      // 3. Pin zen8 (which uses split=dev, n=50) -> cross-protocol mismatch refusal badge appears
      await tap(document.querySelector('[data-slot="model-card-zen8-neural-moe-bf16"]')!)
      expect(document.querySelector('[data-slot="protocol-mismatch-badge"]')).not.toBeNull()

      // 4. Switch truth filter to All incl. Exploratory -> satori-m0 appears
      await tap(document.querySelector('[data-slot="truth-filter-all"]')!)
      expect(document.querySelector('[data-slot="model-card-satori-m0-bf16"]')).not.toBeNull()

      // 5. Weight Sync Matrix shows stale NVFP4 cell -> click opens drawer -> Dispatch Eval posts to real backend
      await tap(document.querySelector('[data-slot="sync-cell-v2l-evo-nvfp4"]')!)
      expect(document.querySelector('[data-slot="models-sync-drawer"]')?.textContent).toContain('Quant Pending / Stale')
      await tap(document.querySelector('[data-slot="sync-drawer-dispatch"]')!)
      await new Promise((r) => setTimeout(r, 40))
      expect(dispatchedCalls).toHaveLength(1)
      expect(document.querySelector('[data-slot="sync-drawer-notice"]')?.textContent).toContain('job-sync-eval-1')

      // 6. With no tooling-ablation runs, Tooling Efficiency Pareto renders an honest empty state (zero fake points)
      expect(document.querySelector('[data-slot="tooling-pareto-empty"]')).not.toBeNull()
      expect(document.querySelector('[data-slot="tooling-pareto-svg"]')).toBeNull()
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  test('renders live Tooling Efficiency Pareto scatter, frontier toggle (tokens/solved <-> wall_s/solved), and summary table without retracted runs', async () => {
    const runs: RunRecord[] = [
      makeEvalRun({
        id: 'pareto-lean',
        benchmark: 'terminal_bench',
        toolkit: 'hanzo-min',
        arm: 'shell-only',
        tool_schema_bytes: 1200,
        questions: 50,
        answered: 50,
        measures: [
          { category: 'all', metric: 'pass_at_1', value: 0.62, n: 31, of: 50 },
          { category: 'all', metric: 'tokens_per_solved', value: 10_000 },
          { category: 'all', metric: 'wall_s_per_solved', value: 18 },
        ],
      }),
      makeEvalRun({
        id: 'pareto-rich',
        benchmark: 'terminal_bench',
        toolkit: 'hanzo-mcp',
        arm: 'curated-12',
        tool_schema_bytes: 6400,
        questions: 50,
        answered: 50,
        measures: [
          { category: 'all', metric: 'pass_at_1', value: 0.78, n: 39, of: 50 },
          { category: 'all', metric: 'tokens_per_solved', value: 24_000 },
          { category: 'all', metric: 'wall_s_per_solved', value: 42 },
        ],
      }),
      makeEvalRun({
        id: 'pareto-dominated',
        benchmark: 'terminal_bench',
        toolkit: 'hanzo-mcp',
        arm: 'all-88-tools',
        tool_schema_bytes: 48_000,
        questions: 50,
        answered: 50,
        measures: [
          { category: 'all', metric: 'pass_at_1', value: 0.70, n: 35, of: 50 },
          { category: 'all', metric: 'tokens_per_solved', value: 35_000 },
          { category: 'all', metric: 'wall_s_per_solved', value: 55 },
        ],
      }),
      makeEvalRun({
        id: 'pareto-fast',
        benchmark: 'terminal_bench',
        toolkit: 'hanzo-fast',
        arm: 'parallel-exec',
        tool_schema_bytes: 2800,
        questions: 50,
        answered: 50,
        measures: [
          { category: 'all', metric: 'pass_at_1', value: 0.62, n: 31, of: 50 },
          { category: 'all', metric: 'tokens_per_solved', value: 14_000 },
          { category: 'all', metric: 'wall_s_per_solved', value: 11 },
        ],
      }),
      makeEvalRun({
        id: 'pareto-retracted',
        benchmark: 'terminal_bench',
        toolkit: 'ghost',
        arm: 'retracted',
        retracted: true,
        measures: [
          { category: 'all', metric: 'pass_at_1', value: 0.99, n: 50, of: 50 },
          { category: 'all', metric: 'tokens_per_solved', value: 100 },
          { category: 'all', metric: 'wall_s_per_solved', value: 1 },
        ],
      }),
    ]

    at = await mount()
    await at.draw(createElement(ModelsTab, { runs }))

    expect(document.querySelector('[data-slot="tooling-pareto-empty"]')).toBeNull()
    expect(document.querySelector('[data-slot="tooling-pareto-svg"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="pareto-frontier-line"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="pareto-row-pareto-retracted"]')).toBeNull()

    // On tokens/solved: pareto-lean and pareto-rich are Pareto-optimal (2 optimal, 2 dominated)
    expect(document.querySelectorAll('[data-slot="pareto-point-optimal"]')).toHaveLength(2)
    expect(document.querySelectorAll('[data-slot="pareto-point-dominated"]')).toHaveLength(2)
    expect(
      document.querySelector('[data-slot="pareto-row-pareto-lean"] [data-slot="pareto-optimal-badge"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('[data-slot="pareto-row-pareto-fast"] [data-slot="pareto-optimal-badge"]'),
    ).toBeNull()

    const tableText = document.querySelector('[data-slot="tooling-pareto-table"]')?.textContent ?? ''
    expect(tableText).toContain('6.3 KB')
    expect(tableText).toContain('24K')

    // Switch X-axis to wall_s/solved -> pareto-fast becomes Pareto-optimal and pareto-lean becomes dominated
    await tap(document.querySelector('[data-slot="pareto-axis-wall"]')!)
    expect(
      document.querySelector('[data-slot="pareto-row-pareto-fast"] [data-slot="pareto-optimal-badge"]'),
    ).not.toBeNull()
    expect(
      document.querySelector('[data-slot="pareto-row-pareto-lean"] [data-slot="pareto-optimal-badge"]'),
    ).toBeNull()
  })
})
