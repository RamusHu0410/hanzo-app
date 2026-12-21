// @vitest-environment happy-dom
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { mount, tap, type Mounted } from '../../vitest.real'
import { sha256HexBytes } from './types'

const state = vi.hoisted(() => ({
  path: '/science',
  hanzodOnline: false,
  pushed: [] as string[],
}))

vi.mock('../host', () => ({
  useHost: () => ({
    path: state.path,
    router: {
      push: (to: string) => {
        state.path = to
        state.pushed.push(to)
      },
      replace: (to: string) => {
        state.path = to
      },
      back: () => {},
      forward: () => {},
    },
  }),
}))

vi.mock('../lib/api', () => ({ api: () => 'https://api.hanzo.ai' }))
vi.mock('../lib/session', () => ({ bearer: () => 'tok-gui-test', org: () => 'hanzo' }))

import { Science } from './Science'

let at: Mounted
afterEach(async () => {
  await at?.done()
})

describe('Hanzo Science native @hanzo/gui experience', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    state.path = '/science'
    state.hanzodOnline = false
    state.pushed = []
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  test('renders exact header, 8 tabs, strict proven vs promising vs refuted separation, run compare, SHA-256 verification, and Desktop hanzod reconnect recovery', async () => {
    const reportBytes = new TextEncoder().encode(JSON.stringify({ tok_s: 312.4, kernel: 'flash_decode_v3' }))
    const reportSha = await sha256HexBytes(reportBytes)

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()

      if (url.startsWith('http://127.0.0.1:3690/')) {
        if (!state.hanzodOnline) {
          throw new Error('ECONNREFUSED')
        }
        if (url.endsWith('/v1/node')) {
          return new Response(JSON.stringify({ name: 'hanzod', version: '0.9.1' }), { status: 200 })
        }
        if (url.endsWith('/v1/node/worker')) {
          return new Response(
            JSON.stringify({
              ok: true,
              enabled: true,
              linked: true,
              sse_connected: true,
              worker_id: 'dgx-hanzod',
              hostname: 'dgx',
              queues: ['gpu:dgx-hanzod', 'gpu-jobs'],
              capabilities: ['research.bench', 'research.tick'],
              os: 'linux',
              arch: 'aarch64',
              cpus: 20,
              memory: 137438953472,
              gpus: [{ name: 'NVIDIA GB10', arch: 'sm_121', memoryTotal: '128 GiB' }],
              backends: ['CUDA'],
              busy: false,
              when_idle_only: true,
              targeted_only: false,
              max_gpu_util_pct: 25,
            }),
            { status: 200 },
          )
        }
        if (url.endsWith('/v1/research/health')) {
          return new Response(JSON.stringify({ ok: true, sandbox: 'hanzo-vm', hanzo_vm_available: true }), {
            status: 200,
          })
        }
        if (url.endsWith('/v1/research/runs')) {
          return new Response(JSON.stringify({ data: [] }), { status: 200 })
        }
      }

      if (url.includes('/v1/research/studies')) {
        return new Response(
          JSON.stringify({
            data: [{ id: 'decode-throughput', title: 'Decode Throughput Scaling', runs: ['run-a', 'run-b'] }],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/benchmarks')) {
        return new Response(
          JSON.stringify({
            data: [{ id: 'enso-decode-32k', title: 'Enso 32k Decode', metric: 'tok_s', splits: [] }],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/runs')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 'run-a', benchmark: 'enso-decode-32k', system: 'engine-v1', completion: 'complete', measures: [{ category: 'all', metric: 'tok_s', value: 250 }] },
              { id: 'run-b', benchmark: 'enso-decode-32k', system: 'engine-v2', completion: 'complete', measures: [{ category: 'all', metric: 'tok_s', value: 312.4 }] },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/experiments') && !url.includes('/versions')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'exp-qualified-1',
                kind: 'kernel-perf',
                subject: 'hanzoai/engine',
                task: 'decode-throughput',
                metric: 'tok_s',
                value: 312.4,
                n: 128,
                cost_usd: 3.2,
                git_sha: 'abcdef0123456789',
                meta: {
                  repo: 'hanzoai/engine',
                  verdict: 'proven',
                  backend: 'CUDA',
                  gpu: 'NVIDIA GB10',
                  conclusion: '24.9% faster decode at 32k context',
                  next_hypothesis: 'Port split-K kernel to gfx1151 ROCm',
                  artifact_hashes: { benchmark_report: reportSha },
                },
              },
              {
                id: 'exp-screening-lead-1',
                kind: 'kernel-perf',
                subject: 'hanzoai/engine',
                task: 'decode-throughput',
                metric: 'tok_s',
                value: 295.0,
                n: 16,
                cost_usd: 0.4,
                git_sha: '1122334455667788',
                meta: {
                  repo: 'hanzoai/engine',
                  verdict: 'promising_inconclusive',
                  backend: 'ROCM',
                  conclusion: 'Screening lift on n=16; awaiting full 128-sample qualification',
                },
              },
              {
                id: 'exp-dead-end-1',
                kind: 'ablation',
                subject: 'hanzoai/engine',
                task: 'decode-throughput',
                metric: 'tok_s',
                value: 190.0,
                n: 64,
                cost_usd: 1.5,
                git_sha: '9988776655443322',
                meta: {
                  repo: 'hanzoai/engine',
                  verdict: 'refuted',
                  failure_diagnosis: 'Shared memory bank conflict on 8-wave tile',
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/experiments') && url.includes('versions')) {
        return new Response(
          JSON.stringify({
            versions: [{ seq: 1, status: 'complete', revision: 'original', value: 312.4, n: 128, content_hash: reportSha }],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/compare')) {
        return new Response(
          JSON.stringify({
            comparable: true,
            blocks: [],
            config: [{ field: 'system', a: 'engine-v1', b: 'engine-v2' }],
            deltas: [{ category: 'all', metric: 'tok_s', a: 250, b: 312.4, change: 62.4, overlap: false }],
          }),
          { status: 200 },
        )
      }
      if (url.includes(`/v1/research/artifacts/${reportSha}`)) {
        return new Response(reportBytes, { status: 200, headers: { 'content-type': 'application/json' } })
      }
      if (url.includes('/v1/research/artifacts')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 })
      }
      if (url.includes('/v1/research/evidence')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 })
      }
      if (url.includes('/v1/compute/fleet/workers')) {
        return new Response(
          JSON.stringify({
            workers: [
              {
                id: 'evo',
                hostname: 'evo',
                status: 'online',
                os: 'linux',
                arch: 'x86_64',
                gpus: [{ name: 'AMD Ryzen AI Max+ 395', arch: 'gfx1151' }],
                capabilities: ['research.bench', 'research.tick'],
                busy: true,
                busy_reason: 'local_gpu_lock_held',
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/workflow/namespaces/gpu-jobs/schedules') && method === 'GET') {
        return new Response(
          JSON.stringify({
            schedules: [
              {
                scheduleId: 'nightly-bench',
                namespace: 'gpu-jobs',
                spec: { interval: [{ interval: '6h' }] },
                action: { taskQueue: 'gpu-jobs', activityType: { name: 'research.tick' }, input: { when_idle_only: true } },
                state: { paused: false, note: '' },
                info: { nextActionTimes: ['2026-11-23T08:00:00Z'], recentActions: [] },
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/workflow/events')) {
        return new Response(null, { status: 404 })
      }
      return new Response(JSON.stringify({ data: [], activities: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    const onNavigate = (to: string) => {
      state.path = to
      state.pushed.push(to)
    }

    // 1. Mount on Desktop while local hanzod is offline/restarting -> shows reconnect banner without blocking UI
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    await new Promise((r) => setTimeout(r, 150))

    expect(document.querySelector('[data-slot="science-title"]')?.textContent).toBe('Science')
    expect(document.querySelector('[data-slot="science-workspace-strip"]')).toBeNull()
    expect(document.querySelector('[data-slot="research-labs-banner"]')).toBeNull()
    expect(document.querySelector('[data-slot="science-benchmark-deltas"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="hanzod-reconnect-banner"]')).not.toBeNull()

    const tabLabels = [...document.querySelectorAll('[role="tab"]')].map((el) =>
      el.textContent?.replace(/[0-9]+$/, '').trim(),
    )
    expect(tabLabels).toEqual(['Overview', 'Studies', 'Models', 'Serving', 'Autonomy', 'Machines', 'Schedules', 'Evolution'])

    // Verify strict epistemic counts on Overview
    expect(document.querySelector('[data-slot="metric-qualified-wins"]')?.textContent).toContain('1')
    expect(document.querySelector('[data-slot="metric-promising-leads"]')?.textContent).toContain('1')
    expect(document.querySelector('[data-slot="metric-refutations"]')?.textContent).toContain('1')

    // 2. Navigate to Studies -> run live comparison + inspect reproducibility & client-side SHA-256 verification
    await tap(document.querySelector('[data-slot="science-tab-studies"]')!)
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    expect(state.path).toBe('/science/studies')

    await tap(document.querySelector('[data-slot="compare-submit"]')!)
    await new Promise((r) => setTimeout(r, 120))
    expect(document.querySelector('[data-slot="compare-results"]')?.textContent).toContain('Non-overlapping CI')

    await tap(document.querySelector('[data-slot="experiment-item-exp-qualified-1"]')!)
    await new Promise((r) => setTimeout(r, 120))
    const drawerText = document.querySelector('[data-slot="reproducibility-drawer"]')?.textContent ?? ''
    expect(drawerText).toContain('ci.hanzo.ai')
    expect(drawerText).toContain('cd.hanzo.ai')

    await tap(document.querySelector(`[data-slot="verify-artifact-${reportSha.slice(0, 12)}"]`)!)
    await new Promise((r) => setTimeout(r, 120))
    expect(document.querySelector('[data-slot="sha256-badge"]')?.textContent).toContain('SHA-256 Verified')

    // 3. Recover local `hanzod` while standing in Studies -> banner clears without losing `/science/studies`!
    state.hanzodOnline = true
    await tap(document.querySelector('[data-slot="hanzod-reconnect-now"]')!)
    await new Promise((r) => setTimeout(r, 150))
    expect(document.querySelector('[data-slot="hanzod-reconnect-banner"]')).toBeNull()
    expect(document.querySelector('[data-slot="hanzod-transport-pill"]')?.textContent).toContain('dgx-hanzod')
    expect(state.path).toBe('/science/studies')

    // 4. Navigate to Machines -> verify both `dgx-hanzod` (NVIDIA GB10) and `evo` (gfx1151, busy_reason) render
    await tap(document.querySelector('[data-slot="science-tab-machines"]')!)
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    expect(state.path).toBe('/science/machines')
    expect(document.querySelector('[data-slot="local-hanzod-worker-controls"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="machine-card-evo"]')?.textContent).toContain('local_gpu_lock_held')

    // 5. Navigate to Schedules -> verify `nightly-bench` schedule renders with nextActionTime
    await tap(document.querySelector('[data-slot="science-tab-schedules"]')!)
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    expect(state.path).toBe('/science/schedules')
    expect(document.querySelector('[data-slot="schedule-item-nightly-bench"]')?.textContent).toContain(
      '2026-11-23T08:00:00Z',
    )

    // 6. Navigate to Evolution -> verify 99 catalog rows, honest unverified empty state on /science/evolution/docs, and opt-in policy default OFF
    await tap(document.querySelector('[data-slot="science-tab-evolution"]')!)
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    expect(state.path).toBe('/science/evolution')
    const evoRows = [...document.querySelectorAll('[data-evolution-row]')]
    expect(evoRows.length).toBe(99)
    const evoIconSigs = new Set(
      evoRows.map((row) => {
        const id = row.getAttribute('data-evolution-row')!
        return row.querySelector(`svg[data-hanzo-app-icon="${id}"] g`)?.innerHTML ?? ''
      }),
    )
    expect(evoIconSigs.has('')).toBe(false)
    expect(evoIconSigs.size).toBe(99)
    expect(
      document.querySelector('[data-slot="evolution-contribution-policy"]')?.getAttribute('data-policy-enabled'),
    ).toBe('false')
    expect(document.querySelector('[data-slot="evolution-policy-state"]')?.textContent).toContain('OFF (DEFAULT)')

    await tap(document.querySelector('[data-slot="evolution-inspect-docs"]')!)
    await at.draw(createElement(Science, { desktopHint: true, onNavigate }))
    expect(state.path).toBe('/science/evolution/docs')
    expect(document.querySelector('[data-slot="evolution-app-detail"]')?.textContent).toContain('HIP-1421')
    expect(document.querySelector('[data-slot="evolution-app-detail"] svg[data-hanzo-app-icon="docs"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="evolution-empty-evidence"]')?.textContent).toContain(
      'No recorded evolution runs yet',
    )
  })

  test('serving tab draws host × format from the serve benchmark, marks noisy readings, and reads a trend only when a reading is picked', async () => {
    const quiet = { gpu_busy_pct: 2, gpu_mem_used_gb: 18.5, mem_avail_gb: 96, load1: 0.4 }
    const row = (subject: string, c: number, value: number, meta: Record<string, unknown> = {}) => {
      const [model, host, format] = subject.split('/')
      return {
        id: `benchmark:${subject}:serve-c${c}`,
        kind: 'benchmark',
        subject,
        task: `serve-c${c}`,
        metric: 'tok/s',
        value,
        n: 5,
        ts: 1797000000,
        tags: [model, 'serve', format, host],
        meta: { host, format, model, backend: host === 'dgx' ? 'cuda' : 'rocm', concurrency: c, quiet, ...meta },
      }
    }
    const versionReads: string[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/research/experiments') && url.includes('versions')) {
        versionReads.push(url)
        return new Response(
          JSON.stringify({
            versions: [
              { seq: 1, ts: 1796913600, status: 'complete', revision: 'original', value: 29.8, n: 5, meta: { quiet } },
              { seq: 2, ts: 1797000000, status: 'complete', revision: 'original', value: 30.6, n: 5, meta: { quiet: { ...quiet, gpu_busy_pct: 42 } } },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/experiments')) {
        return new Response(
          JSON.stringify({
            data: [
              row('zen7/evo/q4_k_m', 1, 43.2, { aggregate_tok_s: 43.2, ttft_s: 0.21 }),
              row('zen7/evo/q4_k_m', 4, 31.0, { aggregate_tok_s: 124, ttft_s: 0.3 }),
              row('zen7/evo/q8_0', 1, 38.1),
              row('zen7/dgx/q4_k_m', 1, 30.6, { quiet: { ...quiet, gpu_busy_pct: 42 } }),
              row('zen7/dgx/nvfp4', 1, 31.4),
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    const onNavigate = (to: string) => {
      state.path = to
      state.pushed.push(to)
    }

    // Overview: one tile, best single-stream decode per host, opens the serving tab
    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false, onNavigate }))
    await new Promise((r) => setTimeout(r, 120))
    const tile = document.querySelector('[data-slot="metric-serving"]')
    expect(tile?.textContent).toContain('evo 43 · dgx 31')
    expect(tile?.textContent).toContain('zen7')
    await tap(tile!)
    expect(state.path).toBe('/science/serving')
    await at.draw(createElement(Science, { desktopHint: false, onNavigate }))

    expect(document.querySelector('[data-slot="science-tab-serving"]')?.textContent).toContain('5')
    const matrix = document.querySelector('[data-slot="serving-matrix"]')
    expect(matrix).not.toBeNull()
    expect(matrix?.textContent).toContain('nvfp4')
    expect(matrix?.textContent).toContain('q4_k_m')
    expect(matrix?.textContent).toContain('q8_0')
    expect([...document.querySelectorAll('[data-slot^="serving-row-"]')].map((el) => el.getAttribute('data-slot'))).toEqual([
      'serving-row-dgx',
      'serving-row-evo',
    ])

    const evoQ4 = document.querySelector('[data-slot="serving-cell-evo/q4_k_m"]')?.textContent ?? ''
    expect(evoQ4).toContain('c1')
    expect(evoQ4).toContain('43.2')
    expect(evoQ4).toContain('c4')
    expect(evoQ4).toContain('31.0')
    expect(evoQ4).toContain('agg 124.0')
    expect(evoQ4).toContain('ttft 0.30s')
    expect(evoQ4).not.toContain('noisy')
    expect(document.querySelector('[data-slot="serving-cell-dgx/q8_0"]')?.textContent).toBe('—')

    const noisy = document.querySelector('[data-slot="serving-point-benchmark:zen7/dgx/q4_k_m:serve-c1"]')
    expect(noisy?.textContent).toContain('noisy')

    // No trend is read until a reading is picked
    expect(versionReads).toEqual([])
    expect(document.querySelector('[data-slot="serving-trend"]')?.textContent).toContain('Select a reading')

    await tap(noisy!)
    await new Promise((r) => setTimeout(r, 120))
    expect(versionReads).toHaveLength(1)
    expect(versionReads[0]).toContain(encodeURIComponent('benchmark:zen7/dgx/q4_k_m:serve-c1'))
    expect(document.querySelector('[data-slot="serving-quiet"]')?.textContent).toContain('gpu_busy_pct 42')
    expect(document.querySelector('[data-slot="serving-night-1"]')?.textContent).toContain('29.8')
    const second = document.querySelector('[data-slot="serving-night-2"]')?.textContent ?? ''
    expect(second).toContain('30.6')
    expect(second).toContain('+0.8')
    expect(second).toContain('noisy')
  })

  test('renders executive 2x2 KPI briefing, before/after comparison bars, canonical ledger table, and release gates from live /v1/research records', async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/research/experiments') && !url.includes('/versions')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'ablation:router-exp:routing-intervention',
                kind: 'ablation',
                subject: 'router-exp',
                task: 'routing-intervention',
                metric: 'recall_pct',
                value: 80,
                n: 20,
                visibility: 'private',
                publishable: false,
                trainable: false,
                ts: 1796720000,
                meta: {
                  verdict: 'proven',
                  evidence_tier: 'exploratory',
                  conclusion: 'Pass-specific routing lifted autonomous retrieval',
                  before_after: [
                    { label: 'Single-fact recall', before: 70, after: 80, unit: '%' },
                    { label: 'Two-hop composition', before: 20, after: 40, unit: '%' },
                  ],
                },
              },
              {
                id: 'policy-eval:release-gates:confirmatory-scope',
                kind: 'policy-eval',
                subject: 'release-gates',
                task: 'confirmatory-scope',
                metric: 'gates_passed',
                value: 0,
                n: 0,
                n_total: 2,
                visibility: 'private',
                publishable: false,
                trainable: false,
                ts: 1796720100,
                meta: {
                  verdict: 'inconclusive',
                  evidence_tier: 'exploratory_feasibility_audit',
                  note: 'Exploratory feasibility only; confirmatory gates pending',
                  confirmatory_gates_required: [
                    'Held-out factual recall >= 95%',
                    'Autonomous multi-hop reasoning >= 90%',
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    await new Promise((r) => setTimeout(r, 120))

    expect(document.querySelector('[data-slot="science-briefing"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="briefing-kpi-grid"]')).not.toBeNull()
    const bars = document.querySelector('[data-slot="briefing-comparison-bars"]')
    expect(bars?.textContent).toContain('Single-fact recall')
    expect(bars?.textContent).toContain('70%')
    expect(bars?.textContent).toContain('80%')
    const table = document.querySelector('[data-slot="briefing-ledger-table"]')
    expect(table?.textContent).toContain('router-exp')
    const gates = document.querySelector('[data-slot="briefing-release-gates"]')
    expect(gates?.textContent).toContain('0/2 qualified')
    expect(gates?.textContent).toContain('Held-out factual recall')
  })

  test.each([
    ['/science', '/v1/research/runs', 'science-overview', 'Runs'],
    ['/science/serving', '/v1/research/experiments', 'science-serving', 'Experiments'],
  ])('shows a retryable failure instead of an empty %s dashboard', async (path, source, panel, label) => {
    state.path = path
    let available = false
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      if (!available && String(input).includes(source)) {
        return new Response('{}', { status: 401 })
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    const notice = () => document.querySelector('[data-slot="science-read-error"]')
    const content = () => document.querySelector(`[data-slot="${panel}"]`)
    await vi.waitFor(() => expect(notice()?.textContent).toContain(label))
    expect(content()).toBeNull()

    available = true
    await tap(notice()!.querySelector('button')!)
    await vi.waitFor(() => {
      expect(notice()).toBeNull()
      expect(content()).not.toBeNull()
    })
  })

  test('keeps successful runs visible when a different Studies source fails', async () => {
    state.path = '/science/studies'
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/research/experiments')) return new Response('{}', { status: 403 })
      return new Response(JSON.stringify({
        data: url.includes('/v1/research/runs') ? [{ id: 'available-run', completion: 'complete' }] : [],
      }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    await vi.waitFor(() => expect(document.querySelector('[data-slot="studies-source-unavailable"]')).not.toBeNull())
    await tap(document.querySelector('[data-slot="studies-sub-runs"]')!)
    expect(document.querySelector('[data-slot="run-item-available-run"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="studies-source-unavailable"]')).toBeNull()
  })

  test.each([
    ['/v1/research/artifacts', 'Artifacts', ['science-scoreboard', 'science-benchmarks', 'science-latest-runs']],
    ['/v1/research/claims', 'Claims', ['science-scoreboard']],
    ['/v1/research/hypotheses', 'Hypotheses', ['science-scoreboard', 'science-hypotheses']],
  ])('names a failed %s read and hides the evidence panels that would read it as empty', async (source, label, hidden) => {
    state.path = '/science'
    let available = false
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/workflow/events')) return new Response(null, { status: 404 })
      if (!available && url.includes(source)) return new Response('{}', { status: 401 })
      if (url.includes('/v1/research/runs')) {
        return new Response(JSON.stringify({ data: [{ id: 'ledger-run', benchmark: 'gpqa', system: 'zen', when: '2026-12-19T00:00:00Z', completion: 'complete' }] }), { status: 200 })
      }
      return new Response(JSON.stringify({ data: [], activities: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    const notice = () => document.querySelector('[data-slot="science-read-error"]')
    const panel = (slot: string) => document.querySelector(`[data-slot="${slot}"]`)
    await vi.waitFor(() => expect(notice()?.textContent).toContain(label))
    expect(panel('science-overview')).not.toBeNull()
    for (const slot of hidden) expect(panel(slot)).toBeNull()

    available = true
    await tap(notice()!.querySelector('button')!)
    await vi.waitFor(() => {
      expect(notice()).toBeNull()
      for (const slot of hidden) expect(panel(slot)).not.toBeNull()
    })
  })

  test('a failed queue read is named, marks the queue stale and draws no empty lanes', async () => {
    state.path = '/science'
    let available = false
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/workflow/events')) return new Response(null, { status: 404 })
      if (!available && url.includes('/v1/workflow/namespaces/gpu-jobs/activities')) return new Response('{}', { status: 401 })
      return new Response(JSON.stringify({ data: [], activities: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    const notice = () => document.querySelector('[data-slot="science-read-error"]')
    const queue = () => document.querySelector('[data-slot="science-queue-watch"]')
    await vi.waitFor(() => expect(notice()?.textContent).toContain('Activity'))
    expect(queue()?.textContent).toContain('Refresh failed')
    expect(queue()?.textContent).toContain('The queue has not answered yet.')
    expect(document.querySelector('[data-slot="science-job-lanes"]')).toBeNull()

    available = true
    await tap(notice()!.querySelector('button')!)
    await vi.waitFor(() => {
      expect(notice()).toBeNull()
      expect(document.querySelector('[data-slot="science-job-lanes"]')).not.toBeNull()
    })
  })

  test('a workflow event refreshes the job lanes without a polling timer', async () => {
    state.path = '/science'
    let released = false
    // The stream is the only thing the client reads from the response: a status and a reader.
    const frames: string[] = []
    let wake: (() => void) | null = null
    const push = (frame: string) => {
      frames.push(frame)
      wake?.()
    }
    const stream = {
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => {
            while (frames.length === 0) await new Promise<void>((resolve) => { wake = resolve })
            return { done: false, value: new TextEncoder().encode(frames.shift()!) }
          },
        }),
      },
    } as unknown as Response
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/workflow/events')) return stream
      if (url.includes('/activities/job-sse-1/')) return new Response('{}', { status: 404 })
      if (url.includes('/v1/workflow/namespaces/gpu-jobs/activities')) {
        const activities = released
          ? [{ execution: { workflowId: 'job-sse-1', runId: 'job-sse-1' }, status: 'ACTIVITY_TASK_STATE_STARTED', type: { name: 'research.bench' }, taskQueue: 'queue:dgx.p2' }]
          : []
        return new Response(JSON.stringify({ activities }), { status: 200 })
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    const running = () => document.querySelector('[data-slot="science-lane-running"]')
    await vi.waitFor(() => expect(running()?.getAttribute('aria-label')).toBe('Running 0'))
    expect(document.querySelector('[data-slot="science-live-watch-toggle"]')?.textContent).toContain('Live SSE')

    released = true
    push('data: {"kind":"activity.started","namespace":"gpu-jobs","workflow_id":"job-sse-1"}\n\n')
    await vi.waitFor(() => expect(running()?.getAttribute('aria-label')).toBe('Running 1'), { timeout: 8000 })
  })

  test('renders the Live SSE toggle, /v1/science/programs, agent activity, Expected Runs, and Live Runs Explorer', async () => {
    let offline = false
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/science/programs')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 'prog-core', name: 'Core Research Program', charter: 'Verification & routing quality.' },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/expected-runs')) {
        if (offline) return new Response('Unavailable', { status: 503 })
        return new Response(
          JSON.stringify({
            total: 1,
            complete: 0,
            missing: 1,
            unresolved: 0,
            data: [
              {
                project: 'default',
                run_id: 'expected-gate-run-01',
                study: 'study-alpha',
                benchmark: 'bench.aime_2025',
                candidate: 'sha256:abcdef0123456789',
                revision: 'original',
                planned_by: 'operator-1',
                planned_at: '2026-12-18T22:00:00Z',
                status: 'missing',
                detail: 'awaiting completion',
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/research/runs')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                project: 'default',
                id: 'live-shootout-run-01',
                study: 'study-alpha',
                benchmark: 'bench.aime_2025',
                system: 'candidate-a',
                completion: 'complete',
                visibility: 'private',
                when: '2026-12-18T23:55:00Z',
                ended: '2026-12-18T23:59:00Z',
                by: JSON.stringify({
                  schema: 'scientist/v1',
                  agent_id: 'scientist-a',
                  model: 'model-v1',
                  reasoning_effort: 'medium',
                  harness: 'cli',
                  protocol: 'attribution-v1',
                }),
                measures: [
                  { category: 'aime_2025', metric: 'best_pass1_pct', value: 90, n: 27, of: 30 },
                  { category: 'all', metric: 'delta_vs_baseline_pp', value: 14.2 },
                ],
                notes: 'Verified full-split run with zero regressions.',
              },
            ],
          }),
          { status: 200 },
        )
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    at = await mount()
    await at.draw(createElement(Science, { desktopHint: false }))
    await new Promise((r) => setTimeout(r, 150))

    expect(document.querySelector('[data-slot="science-live-watch-toggle"]')?.textContent).toContain('Live SSE')
    expect(document.querySelector('[data-slot="science-programs-panel"]')?.textContent).toContain('Core Research Program')
    expect(document.querySelector('[data-slot="science-shootout-leaderboard"]')?.textContent).toContain('scientist-a/model-v1')
    expect(document.querySelector('[data-slot="science-expected-runs"]')?.textContent).toContain('expected-gate-run-01')
    const agents = document.querySelector('[data-slot="science-shootout-leaderboard"]')!
    expect(agents.textContent).toContain('medium')
    expect(agents.textContent).not.toContain('90%')
    expect(agents.textContent).not.toContain('14.2')
    const activity = agents.querySelector<HTMLElement>('[data-slot^="shootout-row-"]')!
    activity.click()
    await new Promise((r) => setTimeout(r, 50))
    expect(activity.getAttribute('aria-pressed')).toBe('true')
    const runRow = document.querySelector('[data-slot="live-run-row-live-shootout-run-01"]') as HTMLElement | null
    expect(runRow).not.toBeNull()
    runRow?.click()
    await new Promise((r) => setTimeout(r, 50))
    expect(document.querySelector('[data-slot="live-run-detail-drawer"]')?.textContent).toContain(
      'Verified full-split run with zero regressions.',
    )
    const refresh = document.querySelector<HTMLElement>('[data-slot="science-refresh"]')!
    offline = true
    refresh.click()
    // The transport retries a 503 twice before marking the data stale.
    await vi.waitFor(() => {
      const gate = document.querySelector('[data-slot="science-expected-runs"]')!
      expect(gate.textContent).toContain('Unable to refresh expected runs')
      expect(gate.textContent).toContain('expected-gate-run-01')
    }, { timeout: 3600 })
    ;(document.querySelector('[data-slot="science-live-watch-toggle"]') as HTMLElement).click()
    await new Promise((r) => setTimeout(r, 60))
    expect(document.querySelector('[data-slot="science-live-watch-toggle"]')?.textContent).toContain('Off')
  })
})
