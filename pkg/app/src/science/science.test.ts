import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { page, place, resume, SCIENCE, science } from '../lib/host'
import { wordmark } from '../where'
import {
  buildResearchSummary,
  buildShootoutLeaderboard,
  cancelWorkflowActivity,
  compareRuns,
  configureHanzodWorker,
  createSchedule,
  deleteSchedule,
  describeSchedule,
  dispatchResearchActivities,
  extractRunMetrics,
  fetchAndVerifyArtifact,
  filePreregistration,
  listExpectedRuns,
  listExperiments,
  listLinkedMachines,
  listOpportunities,
  listRuns,
  listSchedules,
  listSciencePrograms,
  parseScientistBy,
  pauseSchedule,
  probeHanzodState,
  resumeSchedule,
  subscribeWorkflowEvents,
  triggerSchedule,
} from './api'
import { deriveBenchmarkDeltas } from './BenchmarkDeltaPanel'
import { scienceNav } from './nav'
import {
  classifyVerdict,
  inferMachineBackends,
  parseScienceEvolutionAppId,
  parseScienceTab,
  provenanceLinks,
  resolveTaskQueue,
  SCIENCE_TABS,
  sciencePath,
  servingBest,
  servingMatrix,
  servingPoints,
  servingTrend,
  sha256HexBytes,
} from './types'

const state = vi.hoisted(() => ({
  apiBase: 'https://api.hanzo.ai',
  token: [
    btoa(JSON.stringify({ alg: 'RS256' })),
    btoa(JSON.stringify({ sub: 'u-1', project: 'ml-lab' })),
    'sig',
  ].join('.'),
  org: 'hanzo',
}))

vi.mock('../lib/api', () => ({ api: () => state.apiBase }))
vi.mock('../lib/session', () => ({ bearer: () => state.token, org: () => state.org }))
vi.mock('@hanzo/gui', () => ({ XStack: 'div', YStack: 'div', Text: 'span' }))
vi.mock('@hanzo/ui', () => ({ Button: 'button', Input: 'input', Switch: 'input', Spinner: 'span', Text: 'span' }))
vi.mock('@hanzo/i18n/react', () => ({ useI18n: () => ({ t: (s: string) => s }) }))

describe('Hanzo Science routes, epistemic rigor, and full transport', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })


  test('separates equal run IDs in different projects and stops repeated cursors', async () => {
    const runs = [
      { id: 'same', project: 'one', benchmark: 'x', measures: [{ metric: 'success', value: null }] },
      { id: 'same', project: 'two', benchmark: 'x', measures: [{ metric: 'success', value: 0 }] },
    ]
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls++
      return new Response(JSON.stringify({ data: runs, next: 'unchanged' }), { status: 200 })
    }) as typeof fetch
    const rows = await listRuns({ maxPages: 10 })
    expect(calls).toBe(2)
    expect(rows.map((r) => r.project).sort()).toEqual(['one', 'two'])
    expect(rows.find((r) => r.project === 'one')?.measures).toHaveLength(0)
    expect(rows.find((r) => r.project === 'two')?.measures?.[0]?.value).toBe(0)
  })

  test('an incomplete 100% pilot cannot outrank completed work or merge effort settings', () => {
    const actor = { schema: 'scientist/v1', agent_id: 'a', model: 'm', harness: 'tool' }
    const trials = ['low', 'medium', 'high'].map((effort, i) => ({
      id: 'trial-' + i,
      benchmark: 'gpqa_diamond',
      by: JSON.stringify({ ...actor, reasoning_effort: effort }),
      completion: i === 2 ? 'complete' : 'partial',
      measures: [{ category: 'all', metric: 'accuracy', value: i === 2 ? 0.5 : 1 }],
    }))
    const board = buildShootoutLeaderboard(trials)
    expect(board).toHaveLength(3)
    expect(board[0]).toMatchObject({ reasoningEffort: 'high', totalRuns: 1, completeRuns: 1 })
    expect(board[1]?.bestGpqaPct).toBeNull()
    expect(board[2]?.bestGpqaPct).toBeNull()
    expect(parseScientistBy(trials[1]?.by)).toMatchObject({ reasoningEffort: 'medium' })
    expect(parseScientistBy(JSON.stringify({ ...actor, schema: 'other' })).kind).toBe('plain')
  })

  test('registers /science and all sub-routes (including /science/models, /zoo, /models, and /science/evolution/:appId) cleanly across Web & Desktop', () => {
    expect(SCIENCE).toBe('/science')
    expect(SCIENCE_TABS).toEqual(['overview', 'studies', 'models', 'serving', 'autonomy', 'machines', 'schedules', 'evolution'])
    expect(wordmark('research')).toBe('Science')

    expect(science()).toBe('/science')
    expect(science('overview')).toBe('/science')
    expect(science('studies')).toBe('/science/studies')
    expect(science('models')).toBe('/science/models')
    expect(science('serving')).toBe('/science/serving')
    expect(science('autonomy')).toBe('/science/autonomy')
    expect(science('machines')).toBe('/science/machines')
    expect(science('schedules')).toBe('/science/schedules')
    expect(science('evolution')).toBe('/science/evolution')
    expect(sciencePath('evolution', '/science', 'docs')).toBe('/science/evolution/docs')

    expect(place('/science')).toEqual({ mode: 'research' })
    expect(place('/science/studies')).toEqual({ mode: 'research', tab: 'studies' })
    expect(place('/science/models')).toEqual({ mode: 'research', tab: 'models' })
    expect(place('/zoo')).toEqual({ mode: 'research', tab: 'models' })
    expect(place('/models')).toEqual({ mode: 'research', tab: 'models' })
    expect(place('/science/experiments')).toEqual({ mode: 'research', tab: 'studies' })
    expect(place('/research/experiments')).toEqual({ mode: 'research', tab: 'studies' })
    expect(place('/science/serving')).toEqual({ mode: 'research', tab: 'serving' })
    expect(place('/science/autonomy')).toEqual({ mode: 'research', tab: 'autonomy' })
    expect(place('/science/machines')).toEqual({ mode: 'research', tab: 'machines' })
    expect(place('/science/schedules')).toEqual({ mode: 'research', tab: 'schedules' })
    expect(place('/science/evolution')).toEqual({ mode: 'research', tab: 'evolution' })
    expect(place('/science/evolution/docs')).toEqual({ mode: 'research', tab: 'evolution' })
    expect(page('/science/studies')).toBe('/science/studies')
    expect(page('/science/models')).toBe('/science/models')
    expect(page('/zoo')).toBe('/science/models')
    expect(page('/models')).toBe('/science/models')
    expect(page('/science/serving')).toBe('/science/serving')
    expect(page('/science/evolution/docs')).toBe('/science/evolution')

    expect(parseScienceTab('/science')).toBe('overview')
    expect(parseScienceTab('/science/studies')).toBe('studies')
    expect(parseScienceTab('/science/models')).toBe('models')
    expect(parseScienceTab('/zoo')).toBe('models')
    expect(parseScienceTab('/models')).toBe('models')
    expect(parseScienceTab('/science', '?tab=models')).toBe('models')
    expect(parseScienceTab('/science/experiments')).toBe('studies')
    expect(parseScienceTab('/science', '?tab=experiments')).toBe('studies')
    expect(parseScienceTab('/science/serving')).toBe('serving')
    expect(parseScienceTab('/science', '?tab=serving')).toBe('serving')
    expect(parseScienceTab('/science/autonomy')).toBe('autonomy')
    expect(parseScienceTab('/science/machines')).toBe('machines')
    expect(parseScienceTab('/science/schedules')).toBe('schedules')
    expect(parseScienceTab('/science/evolution')).toBe('evolution')
    expect(parseScienceTab('/science/evolution/docs')).toBe('evolution')
    expect(parseScienceEvolutionAppId('/science/evolution')).toBeNull()
    expect(parseScienceEvolutionAppId('/science/evolution/docs')).toBe('docs')
    expect(parseScienceTab('/science', '?tab=machines')).toBe('machines')

    const nav = scienceNav('studies', () => {})
    expect(nav[0]?.links.slice(1).map((l) => l.label)).toEqual([
      'Overview',
      'Studies',
      'Models',
      'Serving',
      'Autonomy',
      'Machines',
      'Schedules',
      'Evolution',
    ])
    expect(nav[0]?.links.find((l) => l.id === 'studies')?.active).toBe(true)

    vi.stubGlobal('window', {
      location: { hostname: 'hanzo.app' },
      localStorage: { getItem: () => 'science' },
    })
    expect(resume()).toBe('/science')
    vi.unstubAllGlobals()
  })

  test('strictly separates proven wins vs promising_inconclusive screening lifts vs refuted findings', async () => {
    expect(classifyVerdict('proven')).toBe('proven')
    expect(classifyVerdict('promising_inconclusive')).toBe('promising_inconclusive')
    expect(classifyVerdict('refuted')).toBe('refuted')
    expect(classifyVerdict('inconclusive')).toBe('inconclusive')

    // A screening-stage or unqualified run claiming "proven"/"win" MUST be demoted to promising_inconclusive!
    expect(
      classifyVerdict({
        status: 'complete',
        meta: { verdict: 'proven', stage: 'screening' },
      }),
    ).toBe('promising_inconclusive')
    expect(
      classifyVerdict({
        status: 'complete',
        meta: { verdict: 'win', qualification: 'unqualified' },
      }),
    ).toBe('promising_inconclusive')
    expect(
      classifyVerdict({
        status: 'complete',
        meta: { verdict: 'inconclusive', delta: 0.08 },
      }),
    ).toBe('promising_inconclusive')
    expect(
      classifyVerdict({
        status: 'complete',
        meta: { verdict: 'proven', qualification: 'qualified' },
      }),
    ).toBe('proven')

    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({}), { status: 404 })) as typeof fetch
    const summary = await buildResearchSummary({
      studies: [],
      benchmarks: [],
      runs: [],
      machines: [],
      activities: [],
      experiments: [
        {
          project: 'ml-lab',
          id: 'exp-proven-1',
          revision: 'original',
          status: 'complete',
          canonical: true,
          visibility: 'org',
          trainable: false,
          publishable: false,
          kind: 'kernel-perf',
          subject: 'hanzo-engine/CUDA',
          task: 'decode',
          metric: 'tok_s',
          value: 245,
          n: 128,
          n_total: 128,
          cost_usd: 4.5,
          meta: { verdict: 'proven', gpu_time_sec: 1800 },
          git_sha: 'a1b2c3d4',
          git_branch: 'main',
          git_dirty: false,
          lib_versions: {},
          ts: 1700000000,
        },
        {
          project: 'ml-lab',
          id: 'exp-promising-1',
          revision: 'original',
          status: 'complete',
          canonical: true,
          visibility: 'org',
          trainable: false,
          publishable: false,
          kind: 'kernel-perf',
          subject: 'hanzo-engine/ROCM',
          task: 'decode',
          metric: 'tok_s',
          value: 198,
          n: 16,
          n_total: 128,
          cost_usd: 0.75,
          meta: { verdict: 'proven', stage: 'screening', gpu_time_sec: 1800 },
          git_sha: 'b2c3d4e5',
          git_branch: 'main',
          git_dirty: false,
          lib_versions: {},
          ts: 1700000100,
        },
        {
          project: 'ml-lab',
          id: 'exp-refuted-1',
          revision: 'original',
          status: 'complete',
          canonical: true,
          visibility: 'org',
          trainable: false,
          publishable: false,
          kind: 'ablation',
          subject: 'hanzo-ml/CUDA',
          task: 'prefill',
          metric: 'tok_s',
          value: 90,
          n: 64,
          n_total: 64,
          cost_usd: 2.25,
          meta: { verdict: 'refuted', failure_diagnosis: 'Register spill > 64 regs/thread' },
          git_sha: 'c3d4e5f6',
          git_branch: 'main',
          git_dirty: false,
          lib_versions: {},
          ts: 1700000200,
        },
      ],
    })

    expect(summary.qualifiedWins).toBe(1)
    expect(summary.promisingLeads).toBe(1)
    expect(summary.refutedCount).toBe(1)
    expect(summary.totalCostUsd).toBe(7.5)
    expect(summary.totalGpuHours).toBe(1)
  })

  test('reads the serving benchmark into a host × format matrix, best c1 per host, and a per-id trend', async () => {
    const row = (
      subject: string,
      c: number,
      value: number,
      meta: Record<string, unknown> = {},
      extra: Record<string, unknown> = {},
    ) => {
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
        meta: { host, format, model, backend: host === 'dgx' ? 'cuda' : 'rocm', concurrency: c, ...meta },
        ...extra,
      }
    }
    const quiet = { gpu_busy_pct: 2, gpu_mem_used_gb: 18.5, mem_avail_gb: 96, load1: 0.4 }
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [
            row('zen7/evo/q4_k_m', 1, 43.2, { aggregate_tok_s: 43.2, ttft_s: 0.21, prefill_tok_s: 812, ci95: [42.8, 43.6], quiet }),
            row('zen7/evo/q4_k_m', 4, 31.0, { aggregate_tok_s: 124, ttft_s: 0.3, quiet }),
            // concurrency read from the task when meta does not carry it; meta may arrive as a JSON string
            { ...row('zen7/evo/q4_k_m', 8, 22.5), meta: JSON.stringify({ host: 'evo', format: 'q4_k_m', model: 'zen7', quiet: { gpu_busy_pct: null, load1: null } }) },
            row('zen7/evo/q8_0', 1, 38.1, { quiet }),
            row('zen7/dgx/q4_k_m', 1, 30.6, { quiet: { ...quiet, gpu_busy_pct: 42 } }),
            row('zen7/dgx/nvfp4', 1, 31.4, { quiet: { ...quiet, load1: 9.5 } }),
            row('zen5/evo/q4_k_m', 1, 99, { quiet }),
            row('zen7/van/q4_k_m', 1, 77, { quiet }, { revision: 'retracted' }),
            { ...row('zen7/evo/q4_k_m', 1, 12), id: 'benchmark:zen7/evo/q4_k_m:decode', tags: ['zen7', 'decode'] },
            { ...row('zen7/evo/q4_k_m', 1, 12), kind: 'kernel-perf' },
          ],
        }),
        { status: 200 },
      ),
    ) as typeof fetch

    const points = servingPoints(await listExperiments({ includeHistoricalRetracted: true }))
    expect(points).toHaveLength(7)

    const m = servingMatrix(points)
    expect(m.models).toEqual(['zen7', 'zen5'])
    expect(m.model).toBe('zen7')
    expect(m.hosts).toEqual(['dgx', 'evo'])
    expect(m.formats).toEqual(['nvfp4', 'q4_k_m', 'q8_0'])
    expect(m.cells['evo/q4_k_m']?.map((p) => p.concurrency)).toEqual([1, 4, 8])
    expect(m.cells['dgx/q8_0']).toBeUndefined()

    const c1 = m.cells['evo/q4_k_m']![0]!
    expect(c1).toMatchObject({
      id: 'benchmark:zen7/evo/q4_k_m:serve-c1',
      backend: 'rocm',
      decode: 43.2,
      aggregate: 43.2,
      ttft: 0.21,
      prefill: 812,
      ci95: [42.8, 43.6],
      n: 5,
      noisy: false,
    })
    expect(m.cells['evo/q4_k_m']![2]).toMatchObject({ decode: 22.5, aggregate: null, ttft: null, ci95: null, noisy: false })
    expect(m.cells['dgx/q4_k_m']![0]!.noisy).toBe(true)
    expect(m.cells['dgx/nvfp4']![0]!.noisy).toBe(true)

    expect(servingBest(m)).toEqual([
      { host: 'evo', decode: 43.2 },
      { host: 'dgx', decode: 31.4 },
    ])
    expect(servingMatrix(points, 'zen5').hosts).toEqual(['evo'])
    expect(servingBest(servingMatrix([]))).toEqual([])

    const version = (seq: number, ts: number, value: number, extra: Record<string, unknown> = {}) => ({
      seq,
      received_at: ts,
      ts,
      content_hash: `h${seq}`,
      revision: 'original',
      status: 'complete',
      canonical: true,
      value,
      n: 5,
      git_sha: 'feedfacecafe',
      meta: { quiet, harness_sha: `harness${seq}` },
      ...extra,
    })
    const nights = servingTrend([
      version(3, 1797086400, 43.2),
      version(1, 1796913600, 40),
      version(2, 1797000000, 41.5, { meta: { quiet: { gpu_busy_pct: 55 } } }),
      version(4, 1797086500, 0, { status: 'planning' }),
      version(5, 1797086600, 50, { revision: 'retracted' }),
    ])
    expect(nights.map((n) => n.seq)).toEqual([1, 2, 3])
    expect(nights.map((n) => n.delta === null ? null : Number(n.delta.toFixed(1)))).toEqual([null, 1.5, 1.7])
    expect(nights.map((n) => n.noisy)).toEqual([false, true, false])
    expect(nights.map((n) => n.sha)).toEqual(['harness1', 'feedfacecafe', 'harness3'])
  })

  test('pages GET /v1/research/runs at limit=200 by its next cursor, and stops after 5 pages', async () => {
    const urls: string[] = []
    let pages = 3
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      urls.push(url)
      const at = urls.length
      return new Response(
        JSON.stringify({
          data: [{ id: `run-${at}a`, benchmark: 'serve' }, { id: `run-${at}b`, benchmark: 'serve' }],
          ...(at < pages ? { next: `cur${at}` } : {}),
        }),
        { status: 200 },
      )
    }) as typeof fetch

    const runs = await listRuns({ benchmark: 'serve' })
    expect(runs.map((r) => r.id)).toEqual(['run-1a', 'run-1b', 'run-2a', 'run-2b', 'run-3a', 'run-3b'])
    expect(urls).toEqual([
      'https://api.hanzo.ai/v1/research/runs?benchmark=serve&limit=200',
      'https://api.hanzo.ai/v1/research/runs?benchmark=serve&limit=200&cursor=cur1',
      'https://api.hanzo.ai/v1/research/runs?benchmark=serve&limit=200&cursor=cur2',
    ])

    urls.length = 0
    pages = Infinity
    expect(await listRuns()).toHaveLength(10)
    expect(urls).toHaveLength(5)
  })

  test('generates separate ci.hanzo.ai and cd.hanzo.ai provenance links (never cicd.hanzo.ai)', () => {
    const links = provenanceLinks({ repo: 'hanzoai/engine', commit: 'deadbeef1234' })
    expect(links.ciUrl).toBe('https://ci.hanzo.ai/hanzoai/engine?commit=deadbeef1234')
    expect(links.cdUrl).toBe('https://cd.hanzo.ai/applications?search=engine')
    expect(links.ciUrl).not.toContain('cicd.hanzo.ai')
    expect(links.cdUrl).not.toContain('cicd.hanzo.ai')
  })

  test('sends org-scoped headers, compares runs, verifies SHA-256 artifacts client-side, and files pre-registrations', async () => {
    const artifactPayload = JSON.stringify({ benchmark: 'swe-bench', pass_at_1: 0.84 })
    const artifactBytes = new TextEncoder().encode(artifactPayload)
    const realHash = await sha256HexBytes(artifactBytes)

    const seen: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const headers = (init?.headers ?? {}) as Record<string, string>
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
      seen.push({ url, method, headers, body })

      if (url.startsWith('https://api.hanzo.ai/v1/research/compare')) {
        return new Response(
          JSON.stringify({
            comparable: true,
            blocks: [],
            config: [{ field: 'version', a: 'v1', b: 'v2' }],
            deltas: [{ category: 'all', metric: 'pass@1', a: 0.78, b: 0.84, change: 0.06, overlap: false }],
          }),
          { status: 200 },
        )
      }
      if (url.startsWith(`https://api.hanzo.ai/v1/research/artifacts/${realHash}`)) {
        return new Response(artifactBytes, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url.startsWith('https://api.hanzo.ai/v1/research/artifacts/00000000')) {
        return new Response(artifactBytes, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      if (url === 'https://api.hanzo.ai/v1/research/evidence' && method === 'POST') {
        const b = body as Record<string, unknown>
        return new Response(
          JSON.stringify({
            id: 'ev-101',
            uri: b.uri,
            hash: b.hash,
            kind: b.kind,
            source: b.source,
            links: b.links,
            content: b.content,
            version: 1,
          }),
          { status: 200 },
        )
      }
      if (url.startsWith('https://api.hanzo.ai/v1/research/experiments')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'exp-1',
                kind: 'kernel-perf',
                subject: 'engine/CUDA',
                task: 'attention',
                metric: 'tok_s',
                value: 310,
                n: 64,
                meta: { verdict: 'proven', backend: 'CUDA', next_hypothesis: 'Test FP8 KV cache on GB10' },
                git_sha: '11223344',
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.startsWith('https://api.hanzo.ai/v1/research/evidence?uri=')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 })
      }
      return new Response(JSON.stringify({}), { status: 404 })
    }) as typeof fetch

    const cmp = await compareRuns('run-base', 'run-cand')
    expect(cmp.comparable).toBe(true)
    expect(cmp.deltas[0]).toMatchObject({ metric: 'pass@1', change: 0.06, overlap: false })
    expect(seen[0]?.headers).toMatchObject({
      Authorization: `Bearer ${state.token}`,
      'X-Org-Id': 'hanzo',
      'X-Project-Id': 'ml-lab',
    })

    const verified = await fetchAndVerifyArtifact(realHash)
    expect(verified.verified).toBe(true)
    expect(verified.computedSha256).toBe(realHash)
    expect(verified.previewText).toContain('"swe-bench"')

    const tampered = await fetchAndVerifyArtifact('0000000000000000000000000000000000000000000000000000000000000000')
    expect(tampered.verified).toBe(false)

    const prereg = await filePreregistration({
      study: 'kernel-attention',
      hypothesis: 'FP8 KV cache improves GB10 decode throughput >= 15%',
      nullHypothesis: 'Throughput delta < 15%',
      metric: 'tok_s',
      targetDelta: 0.15,
      higherIsBetter: true,
      manifestSha256: realHash,
      evidenceKind: 'requirement',
      screeningSamples: 16,
      qualificationSamples: 128,
      maxComputeSeconds: 600,
      maxCostUsd: 20,
      anytimeValid: true,
    })
    expect(prereg.uri).toMatch(/^research:\/\/hypotheses\/kernel-attention\//)
    expect(prereg.kind).toBe('requirement')
    expect(prereg.version).toBe(1)

    const exps = await listExperiments({ verdict: 'proven', backend: 'CUDA' })
    expect(exps).toHaveLength(1)
    const ops = await listOpportunities({ experiments: exps })
    expect(ops[0]?.proposed_approach).toBe('Test FP8 KV cache on GB10')
    expect(ops[0]?.axis).toBe('context_len')
  })

  test('merges fleet machines (dgx GB10 + evo gfx1151), configures local hanzod (PATCH -> PUT fallback), dispatches fan-out, and runs full schedule CRUD', async () => {
    expect(resolveTaskQueue('any')).toBe('gpu-jobs')
    expect(resolveTaskQueue('dgx')).toBe('gpu:dgx')
    expect(
      inferMachineBackends({
        os: 'linux',
        gpus: [{ name: 'NVIDIA GB10', arch: 'sm_121' }],
      }),
    ).toContain('CUDA')
    expect(
      inferMachineBackends({
        os: 'linux',
        gpus: [{ name: 'AMD Ryzen AI Max+ 395', arch: 'gfx1151' }],
      }),
    ).toEqual(expect.arrayContaining(['ROCM', 'VULKAN']))

    const calls: { method: string; url: string; body?: unknown }[] = []
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : undefined
      calls.push({ method, url, body })

      if (url === 'http://127.0.0.1:3690/v1/node') {
        return new Response(JSON.stringify({ name: 'hanzod', version: '0.9.0' }), { status: 200 })
      }
      if (url === 'http://127.0.0.1:3690/v1/node/worker' && method === 'GET') {
        return new Response(
          JSON.stringify({
            ok: true,
            enabled: true,
            linked: true,
            sse_connected: true,
            worker_id: 'dgx-hanzod',
            hostname: 'dgx',
            queues: ['gpu:dgx-hanzod', 'gpu-jobs'],
            capabilities: ['research.bench', 'research.tick', 'hanzod.run'],
            os: 'linux',
            arch: 'aarch64',
            cpus: 20,
            memory: 128 * 1024 ** 3,
            gpus: [{ name: 'NVIDIA GB10', arch: 'sm_121', memoryTotal: '128 GiB' }],
            backends: ['CUDA', 'CPU'],
            busy: false,
            when_idle_only: true,
            targeted_only: false,
            max_gpu_util_pct: 25,
          }),
          { status: 200 },
        )
      }
      if (url === 'http://127.0.0.1:3690/v1/research/health') {
        return new Response(JSON.stringify({ ok: true, sandbox: 'hanzo-vm', hanzo_vm_available: true }), {
          status: 200,
        })
      }
      if (url === 'http://127.0.0.1:3690/v1/node/worker' && method === 'PATCH') {
        // Real Rust hanzod answers 405 on PATCH and expects PUT — verify seamless fallback!
        return new Response(JSON.stringify({ error: 'GET or PUT /v1/node/worker' }), { status: 405 })
      }
      if (url === 'http://127.0.0.1:3690/v1/node/worker' && method === 'PUT') {
        const b = body as Record<string, unknown>
        return new Response(
          JSON.stringify({
            ok: true,
            enabled: true,
            linked: true,
            sse_connected: true,
            worker_id: 'dgx-hanzod',
            hostname: 'dgx',
            when_idle_only: b.when_idle_only,
            max_gpu_util_pct: b.max_gpu_util_pct,
          }),
          { status: 200 },
        )
      }
      if (url === 'https://api.hanzo.ai/v1/fleet/workers') {
        return new Response(
          JSON.stringify({
            workers: [
              {
                id: 'evo',
                hostname: 'evo',
                status: 'online',
                os: 'linux',
                arch: 'x86_64',
                cpus: 32,
                memory: '128 GiB',
                gpus: [{ name: 'AMD Ryzen AI Max+ 395', arch: 'gfx1151', memoryTotal: '96 GiB' }],
                capabilities: ['research.bench', 'research.tick'],
                busy: true,
                busy_reason: 'gpu_utilization_high',
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url === 'https://api.hanzo.ai/v1/agent/targets') {
        return new Response(JSON.stringify({ targets: [] }), { status: 200 })
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces' && method === 'POST') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/activities' && method === 'POST') {
        const b = body as Record<string, unknown>
        return new Response(
          JSON.stringify({
            activityId: b.activityId,
            runId: b.runId,
            type: b.activityType,
            taskQueue: b.taskQueue,
            status: 'ACTIVITY_TASK_STATE_SCHEDULED',
            attempt: 1,
            input: b.input,
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/cancel') && method === 'POST') {
        return new Response(
          JSON.stringify({
            activityId: 'job-1',
            runId: 'job-1',
            status: 'ACTIVITY_TASK_STATE_CANCELED',
          }),
          { status: 200 },
        )
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/schedules' && method === 'POST') {
        return new Response(JSON.stringify(body), { status: 200 })
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/schedules' && method === 'GET') {
        return new Response(
          JSON.stringify({
            schedules: [
              {
                scheduleId: 'sweep-evo',
                namespace: 'gpu-jobs',
                spec: { interval: [{ interval: '2h' }] },
                action: {
                  taskQueue: 'gpu:evo',
                  activityType: { name: 'research.tick' },
                  input: { when_idle_only: true, max_compute_seconds: 900 },
                },
                state: { paused: false, note: '' },
                info: { nextActionTimes: ['2026-11-23T04:00:00Z'], recentActions: [] },
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/schedules/sweep-evo' && method === 'GET') {
        return new Response(
          JSON.stringify({
            scheduleId: 'sweep-evo',
            namespace: 'gpu-jobs',
            spec: { interval: [{ interval: '2h' }] },
            action: { taskQueue: 'gpu:evo', activityType: { name: 'research.tick' }, input: { when_idle_only: true } },
            state: { paused: true, note: 'maintenance' },
            info: { nextActionTimes: ['2026-11-23T06:00:00Z'], recentActions: [] },
          }),
          { status: 200 },
        )
      }
      if (url.endsWith('/pause') || url.endsWith('/unpause') || url.endsWith('/trigger')) {
        return new Response(JSON.stringify({ status: 'ok' }), { status: 200 })
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/namespaces/gpu-jobs/schedules/sweep-evo' && method === 'DELETE') {
        return new Response(JSON.stringify({ status: 'deleted' }), { status: 200 })
      }
      if (url === 'https://api.hanzo.ai/v1/workflow/events') {
        const ssePayload = [
          'event: activity.completed',
          'data: {"kind":"activity.completed","namespace":"gpu-jobs","activityId":"job-sse-1","runId":"job-sse-1"}',
          '',
          '',
        ].join('\n')
        return new Response(new TextEncoder().encode(ssePayload), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        })
      }
      return new Response(JSON.stringify({}), { status: 404 })
    }) as typeof fetch

    const probe = await probeHanzodState()
    expect(probe.connected).toBe(true)
    expect(probe.worker?.worker_id).toBe('dgx-hanzod')

    const updatedWorker = await configureHanzodWorker({ when_idle_only: false, max_gpu_util_pct: 40 })
    expect(updatedWorker.when_idle_only).toBe(false)
    expect(updatedWorker.max_gpu_util_pct).toBe(40)
    expect(calls.some((c) => c.method === 'PATCH' && c.url.endsWith('/v1/node/worker'))).toBe(true)
    expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/v1/node/worker'))).toBe(true)

    const machines = await listLinkedMachines({ localWorker: probe.worker })
    expect(machines.map((m) => m.id)).toEqual(['dgx-hanzod', 'evo'])
    expect(machines.find((m) => m.id === 'evo')?.busy_reason).toBe('gpu_utilization_high')
    expect(calls.some((c) => c.url === 'https://api.hanzo.ai/v1/fleet/workers')).toBe(true)
    expect(calls.some((c) => c.url.includes('/v1/compute/fleet'))).toBe(false)

    // Multi-machine fan-out (`evo,dgx`)
    const fanout = await dispatchResearchActivities({
      targets: 'evo,dgx',
      activityType: 'research.bench',
      command: 'hanzo-research bench',
      whenIdleOnly: true,
    })
    expect(fanout).toHaveLength(2)
    expect(fanout.map((f) => f.taskQueue)).toEqual(['gpu:evo', 'gpu:dgx'])

    const device = {
      targets: 'dgx', activityType: 'hanzod.run', command: 'hostname',
      deviceResources: { memoryGiB: 4, diskGiB: 8 },
    }
    const [queued] = await dispatchResearchActivities(device)
    expect(queued).toMatchObject({
      taskQueue: 'queue:dgx.p3', activityType: 'hanzod.run',
      input: { target_machine: 'dgx', memory_gb: 4, disk_gb: 8, sync_cloud: false },
    })
    for (const targets of ['any', '', 'gpu-jobs', 'runs', 'dgx,evo', 'gpu:dgx']) {
      await expect(dispatchResearchActivities({ ...device, targets })).rejects.toThrow('one linked host')
    }
    await expect(dispatchResearchActivities({
      ...device, deviceResources: { memoryGiB: 0, diskGiB: 1 },
    })).rejects.toThrow('whole GiB')

    const canceled = await cancelWorkflowActivity(fanout[0]!.activityId, fanout[0]!.runId)
    expect(canceled.status).toBe('ACTIVITY_TASK_STATE_CANCELED')

    // Schedules CRUD
    const created = await createSchedule({
      scheduleId: 'sweep',
      interval: '2h',
      target: 'evo,dgx',
      activityType: 'research.tick',
      whenIdleOnly: true,
      maxComputeSeconds: 900,
      command: 'hanzo-research tick',
    })
    expect(created.map((c) => c.scheduleId)).toEqual(['sweep-evo', 'sweep-dgx'])

    const listed = await listSchedules()
    expect(listed[0]?.nextActionTime).toBe('2026-11-23T04:00:00Z')

    await pauseSchedule('sweep-evo', 'maintenance')
    const desc = await describeSchedule('sweep-evo')
    expect(desc.paused).toBe(true)
    await resumeSchedule('sweep-evo')
    await triggerSchedule('sweep-evo')
    await deleteSchedule('sweep-evo')

    // Live SSE stream consumption
    const receivedEvents: string[] = []
    const ctl = new AbortController()
    await subscribeWorkflowEvents({
      signal: ctl.signal,
      onEvent: (ev) => {
        receivedEvents.push(`${ev.kind}:${ev.activityId}`)
        ctl.abort()
      },
    })
    expect(receivedEvents).toEqual(['activity.completed:job-sse-1'])
  })

  test('parses scientist/v1 attribution, separates completed and partial work, loads expected-runs and degrades gracefully on 503 /v1/science/programs', async () => {
    const agentABy = JSON.stringify({
      schema: 'scientist/v1',
      agent_id: 'agent-alpha',
      model: 'model-a',
      harness: 'cli',
      protocol: 'attribution-v1',
    })
    const agentBBy = JSON.stringify({
      schema: 'scientist/v1',
      agent_id: 'agent-beta',
      model: 'model-b',
      harness: 'ide',
      protocol: 'attribution-v1',
    })

    expect(parseScientistBy(agentABy)).toMatchObject({
      kind: 'scientist/v1',
      key: 'agent-alpha/model-a',
      harness: 'cli',
      protocol: 'attribution-v1',
    })
    expect(parseScientistBy('plain-runner')).toMatchObject({
      kind: 'plain',
      label: 'plain-runner',
    })
    expect(parseScientistBy('')).toMatchObject({
      kind: 'unattributed',
      label: 'Unattributed',
    })

    const leaderboard = buildShootoutLeaderboard([
      {
        id: 'run-alpha-1',
        benchmark: 'bench.aime_2025',
        by: agentABy,
        completion: 'complete',
        when: '2026-12-18T22:00:00Z',
        ended: '2026-12-18T22:10:00Z',
        measures: [
          { category: 'aime_2025', metric: 'best_pass1_pct', value: 88.5, n: 26, of: 30 },
          { category: 'all', metric: 'delta_vs_baseline_pp', value: 12.4 },
          { category: 'all', metric: 'rss_gb', value: 16.2 },
          { category: 'all', metric: 'kv_cache_gb', value: 2.1 },
          { category: 'all', metric: 'ttft_ms', value: 95 },
          { category: 'all', metric: 'tok_per_sec', value: 84.5 },
          { category: 'safety', metric: 'calign_leak', value: 0 },
        ],
      },
      {
        id: 'run-beta-1',
        benchmark: 'bench.gpqa_diamond',
        by: agentBBy,
        completion: 'partial',
        when: '2026-12-18T23:00:00Z',
        measures: [{ category: 'all', metric: 'accuracy', value: 0.78 }],
      },
      { id: 'run-plain', benchmark: 'bench.misc', by: 'host-1', completion: 'complete' },
    ])

    expect(leaderboard).toHaveLength(2)
    expect(leaderboard[0]).toMatchObject({
      key: 'agent-alpha/model-a',
      totalRuns: 1,
      completeRuns: 1,
      bestAimePct: 88.5,
      bestDeltaPp: 12.4,
    })
    expect(leaderboard[1]).toMatchObject({
      key: 'agent-beta/model-b',
      partialRuns: 1,
      bestGpqaPct: null,
    })

    const extracted = extractRunMetrics({
      id: 'run-m',
      benchmark: 'bench.aime_2025',
      measures: [
        { category: 'all', metric: 'host_sum_rss_mib', value: 2048 },
        { category: 'all', metric: 'calign_leak', value: 0 },
      ],
    })
    expect(extracted.rssGb).toBeCloseTo(2, 2)
    expect(extracted.calignLeak).toBe(0)

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('/v1/research/expected-runs')) {
        return new Response(
          JSON.stringify({
            total: 1,
            complete: 0,
            missing: 1,
            unresolved: 0,
            data: [
              {
                project: 'default',
                run_id: 'exp-run-1',
                study: 'study-1',
                benchmark: 'bench.aime_2025',
                candidate: 'sha256:1234',
                revision: 'original',
                planned_by: 'user-1',
                planned_at: '2026-12-18T22:00:00Z',
                status: 'missing',
                detail: 'pending execution',
              },
            ],
          }),
          { status: 200 },
        )
      }
      if (url.includes('/v1/science/programs')) {
        return new Response(JSON.stringify({ detail: 'service unavailable' }), { status: 503 })
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 })
    }) as typeof fetch

    const expected = await listExpectedRuns()
    expect(expected.missing).toBe(1)
    expect(expected.data[0]?.run_id).toBe('exp-run-1')

    const programs = await listSciencePrograms()
    expect(programs).toEqual({ available: false, programs: [] })
  })

  test('deriveBenchmarkDeltas computes baseline vs latest gains and regressions', () => {
    const rows = deriveBenchmarkDeltas([
      {
        id: 'ifbench-r0',
        benchmark: 'ifbench-official-100',
        study: 'methods-cross-agent-science-v1',
        system: 'zen7-r0',
        baseline: true,
        when: '2026-12-19T20:00:00Z',
        measures: [{ category: 'strict', metric: 'pass_rate', value: 0.37, n: 37, of: 100 }],
      },
      {
        id: 'ifbench-r1',
        benchmark: 'ifbench-official-100',
        study: 'methods-cross-agent-science-v1',
        system: 'zen7-r1',
        baseline: false,
        when: '2026-12-19T22:10:00Z',
        measures: [{ category: 'strict', metric: 'pass_rate', value: 0.51, n: 51, of: 100 }],
      },
      {
        id: 'ablation-r0',
        benchmark: 'ifbench-ablation-30',
        study: 'methods-cross-agent-science-v1',
        system: 'zen7-r1',
        baseline: true,
        when: '2026-12-19T20:49:00Z',
        measures: [{ category: 'strict', metric: 'pass_rate', value: 0.467, n: 14, of: 30 }],
      },
      {
        id: 'ablation-r2',
        benchmark: 'ifbench-ablation-30',
        study: 'methods-cross-agent-science-v1',
        system: 'zen7-r2-wrapper',
        baseline: false,
        when: '2026-12-19T21:01:00Z',
        measures: [{ category: 'strict', metric: 'pass_rate', value: 0.333, n: 10, of: 30 }],
      },
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      benchmark: 'ifbench-official-100',
      baselineScore: 37,
      latestScore: 51,
      delta: 14,
      direction: 'gain',
      n: 51,
      of: 100,
    })
    expect(rows[1]).toMatchObject({
      benchmark: 'ifbench-ablation-30',
      baselineScore: 46.7,
      latestScore: 33.3,
      delta: -13.4,
      direction: 'loss',
      n: 10,
      of: 30,
    })
  })
})
