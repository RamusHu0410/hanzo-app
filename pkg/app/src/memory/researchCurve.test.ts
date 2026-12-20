import { describe, expect, test, vi } from 'vitest'
import {
  aggregateCurveFromRuns,
  createSseParser,
  exactMcNemarP,
  fetchScienceRuns,
  probeLocalEngineIdentity,
  QWEN4_PINNED_REF,
  QWEN4_PINNED_REVISION,
  RESEARCH_CURVE_CHECKPOINTS,
  RESEARCH_CURVE_SUITES,
  subscribeWorkflowEvents,
  wilson95,
  type ScienceRunInput,
  type SseFrame,
  type WorkflowStreamEvent,
} from './researchCurve'
import { memoryTabPath, parseMemoryTab } from './api'
import { memory, place } from '../lib/host'

const SHA_QWEN4 = 'e'.repeat(64)
const reviewed = {
  canonical: true, completion: 'complete', receipt_sha256: '9'.repeat(64),
  kind: 'eval', qualification_status: 'qualified_verified',
  verified_checks: ['server_registration_order', 'receipt_artifact_verified', 'checkpoint_measured_engine_identity',
    'achain_receipt_settlement', 'deterministic_regrade'],
  study: 'matched', split: 'test', max_tokens: 4096, temperature: 0,
  dataset_digest: 'd'.repeat(64), prompt_digest: 'b'.repeat(64),
}
const SHA_ZEN7 = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const SHA_10K = '1010101010101010101010101010101010101010101010101010101010101010'

function overall(k: number, n: number) {
  const { lo, hi } = wilson95(k, n)!
  return { category: 'all', metric: 'accuracy', n, of: n, value: k / n, lo, hi }
}

function makeVerifiedSuiteRuns(
  checkpoint: string,
  sha: string,
  stats: Record<string, { k: number; n: number; b?: number; c?: number; mcnemar_p?: number; ttft?: number; tokS?: number; wallMs?: number }>,
  when = '2026-12-20T10:00:00Z',
): ScienceRunInput[] {
  return Object.entries(stats).map(([suite, s], idx) => ({
    ...reviewed,
    id: `run-${checkpoint}-${suite}-${idx}`,
    baseline_run_id: checkpoint === 'zen7-10k' ? `run-zen7-current-${suite}-${idx}` : undefined,
    checkpoint,
    benchmark: suite,
    checkpoint_sha256: sha, questions: s.n, answered: s.n,
    measures: [overall(s.k, s.n)],
    correct: s.k,
    total: s.n,
    discordant_b: s.b ?? null,
    discordant_c: s.c ?? null,
    mcnemar_p: s.mcnemar_p ?? null,
    ttft_p50_ms: s.ttft ?? 120,
    throughput_tok_s: s.tokS ?? 68.5,
    wall_time_ms: s.wallMs ?? 4200,
    when,
  }))
}

describe('canonical comparison curve definition & routing', () => {
  test('defines 7 arms with pinned Qwen4 ref and 4 matched suites', () => {
    expect(RESEARCH_CURVE_CHECKPOINTS.map((c) => c.id)).toEqual([
      'qwen4-35b',
      'zen7-current',
      'zen7-memory',
      'zen7-10k',
      'zen7-100k',
      'zen7-1m',
      'zen8-adaptive',
    ])
    expect(RESEARCH_CURVE_CHECKPOINTS[0].pinnedRef).toBe(QWEN4_PINNED_REF)
    expect(QWEN4_PINNED_REF).toBe('Qwen/Qwen4-35B-A3B@c93e56b88723044caa5fb44d752795e41f7a0cc8')
    expect(RESEARCH_CURVE_SUITES.map((s) => s.id)).toEqual([
      'aime2025',
      'ifbench',
      'gpqa-diamond',
      'oss40',
    ])
    expect(parseMemoryTab('/memory/research')).toBe('research')
    expect(parseMemoryTab('/memory', '?tab=research')).toBe('research')
    expect(memoryTabPath('research')).toBe('/memory/research')
    expect(memory('research')).toBe('/memory/research')
    expect(place('/memory/research')).toEqual({ mode: 'memory', tab: 'research' })
  })

  test('marks all arms honestly PENDING when no runs exist (zero fake numbers)', () => {
    const snap = aggregateCurveFromRuns([])
    expect(snap.measuredCheckpointCount).toBe(0)
    expect(snap.verifiedRunCount).toBe(0)
    expect(snap.promotionGate.status).toBe('locked')
    for (const row of snap.checkpoints) {
      expect(row.status).toBe('PENDING')
      expect(row.accuracy).toBeNull()
      expect(row.wilson95).toBeNull()
      expect(row.mcnemarP).toBeNull()
    }
  })
})

describe('Wilson 95% CI & exact McNemar statistics', () => {
  test('computes accurate Wilson 95% score intervals and rejects invalid inputs', () => {
    const ci = wilson95(80, 100)
    expect(ci).not.toBeNull()
    expect(ci!.lo).toBeCloseTo(0.7112, 3)
    expect(ci!.hi).toBeCloseTo(0.8666, 3)
    expect(ci!.k).toBe(80)
    expect(ci!.n).toBe(100)

    const zero = wilson95(0, 20)
    expect(zero).not.toBeNull()
    expect(zero!.lo).toBe(0)
    expect(zero!.hi).toBeGreaterThan(0.15)

    const full = wilson95(20, 20)
    expect(full).not.toBeNull()
    expect(full!.hi).toBe(1)
    expect(full!.lo).toBeLessThan(0.85)

    expect(wilson95(0, 0)).toBeNull()
    expect(wilson95(-1, 10)).toBeNull()
    expect(wilson95(11, 10)).toBeNull()
    expect(wilson95(Number.NaN, 10)).toBeNull()
  })

  test('computes exact two-sided McNemar binomial p-values', () => {
    expect(exactMcNemarP(0, 0)).toBe(1)
    expect(exactMcNemarP(5, 5)).toBe(1)
    // b=12, c=1 -> 2 * (1 + 13) / 2^13 = 28 / 8192 = 0.00341796875
    expect(exactMcNemarP(12, 1)).toBeCloseTo(28 / 8192, 8)
    expect(exactMcNemarP(1, 12)).toBeCloseTo(28 / 8192, 8)
    expect(exactMcNemarP(-1, 5)).toBeNull()
  })
})

describe('aggregateCurveFromRuns filtering & 10K -> 100K promotion gate', () => {
  test('strictly excludes retracted, gateway-alias, and unverified runs', () => {
    const runs: ScienceRunInput[] = [
      // Valid verified Qwen4 run
      {
        ...reviewed,
        id: 'ok-qwen4-aime',
        system: QWEN4_PINNED_REF,
        benchmark: 'AIME 2025',
        checkpoint_sha256: SHA_QWEN4,
        questions: 30, answered: 30, measures: [
          overall(21, 30),
          { category: 'all', metric: 'mean_ttft_ms', value: 137, n: 30, of: 30 },
          { category: 'all', metric: 'decode_tokens_per_second', value: 52.4, n: 30, of: 30 },
          { category: 'all', metric: 'total_request_wall_s', value: 8.1, n: 30, of: 30 },
        ], correct: 21,
        total: 30,
        ttft_p50_ms: 145,
        throughput_tok_s: 52.4,
        wall_time_ms: 8100,
        when: '2026-12-20T09:00:00Z',
      },
      // Newer retracted run — must be ignored
      {
        id: 'retracted-qwen4-aime',
        system: QWEN4_PINNED_REF,
        benchmark: 'AIME 2025',
        checkpoint_sha256: SHA_QWEN4,
        revision: 'retracted',
        correct: 30,
        total: 30,
        when: '2026-12-20T11:00:00Z',
      },
      // Gateway alias run through api.hanzo.ai — must be ignored
      {
        id: 'alias-zen7-ifbench',
        system: 'zen7',
        benchmark: 'IFBench',
        base_model_sha256: SHA_ZEN7,
        endpoint: 'https://api.hanzo.ai/v1/chat/completions',
        correct: 99,
        total: 100,
      },
      // Explicit gateway_alias flag — must be ignored
      {
        id: 'alias-flag-zen7-gpqa',
        system: 'zen7-10k',
        benchmark: 'GPQA Diamond',
        checkpoint_sha256: SHA_10K,
        gateway_alias: true,
        correct: 190,
        total: 198,
      },
      // Unverified run without checkpoint sha256 — must be ignored
      {
        id: 'unverified-zen8-oss40',
        system: 'zen8-adaptive',
        benchmark: 'OSS-40 Replication',
        correct: 40,
        total: 40,
      },
      // Explicit verified: false — must be ignored
      {
        id: 'unverified-flag-zen7-100k',
        system: 'zen7-100k',
        benchmark: 'AIME 2025',
        checkpoint_sha256: SHA_10K,
        verified: false,
        correct: 29,
        total: 30,
      },
    ]

    const snap = aggregateCurveFromRuns(runs)
    expect(snap.verifiedRunCount).toBe(1)
    expect(snap.excluded.retracted).toBe(1)
    expect(snap.excluded.gatewayAlias).toBe(2)
    expect(snap.excluded.unverified).toBe(2)
    expect(snap.measuredCheckpointCount).toBe(1)

    const qwen4 = snap.checkpoints[0]
    expect(qwen4.status).toBe('partial')
    expect(qwen4.measuredSuites).toBe(1)
    expect(qwen4.accuracy).toBeNull()
    expect(qwen4.suites.aime2025.accuracy).toBeCloseTo(21 / 30, 6)
    expect(qwen4.suites.aime2025.meanTtftMs).toBe(137)
    expect(qwen4.suites.aime2025.throughputTokS).toBe(52.4)
    expect(qwen4.suites.aime2025.wallTimeMs).toBe(8100)
    expect(qwen4.suites.ifbench.status).toBe('PENDING')

    // All polluted checkpoints remain honestly PENDING
    for (const id of ['zen7-current', 'zen7-10k', 'zen7-100k', 'zen7-1m', 'zen8-adaptive'] as const) {
      const row = snap.checkpoints.find((c) => c.id === id)!
      expect(row.status).toBe('PENDING')
      expect(row.accuracy).toBeNull()
    }
  })

  test('rejects self-labels, partial digests, client claims and simulated runs', () => {
    const [control] = makeVerifiedSuiteRuns('zen7-current', SHA_ZEN7, { IFBench: { k: 70, n: 100 } })
    for (const override of [
      { qualification_status: undefined, verified: true }, { qualification_status: 'candidate_consistent' },
      { kind: 'training' }, { verified_checks: ['checkpoint_measured_engine_identity'] },
      { checkpoint_sha256: 'a1b2c3d4' }, { checkpoint_sha256: QWEN4_PINNED_REVISION },
      { unchecked_claims: ['deterministic_regrade'] }, { unchecked_claims: 'none' },
      { anti_forgery_reasons: ['MISMATCH'] }, { synthetic_unit_test: true }, { confined: false },
      { completion: 'partial' }, { total: 32 }, { pass_rate: 0.99 }, { correct: 1.5 },
    ]) expect(aggregateCurveFromRuns([{ ...control, ...override }]).verifiedRunCount).toBe(0)
    const measures = [overall(70, 100)]
    const snap = aggregateCurveFromRuns([{ ...control, correct: null, measures }])
    expect(snap.checkpoints[1].suites.ifbench.accuracy).toBe(0.7)
    expect(snap.checkpoints[1].suites.ifbench.wilson95?.k).toBe(70)
    for (const override of [
      { measures: [...measures, ...measures] }, { measures: [{ ...measures[0], category: 'subset' }] },
      { measures: [{ ...measures[0], n: 99 }] }, { measures: [{ ...measures[0], value: 0.701 }] },
      { measures: [{ ...measures[0], hi: 1 }] }, { receipt_sha256: '0'.repeat(64) },
      { canonical: undefined }, { completion: undefined }, { answered: 99 }, { benchmark: 'gpqa_smoke8' },
      { benchmark: 'GPQA' }, { benchmark: 'GPQA Diamond pilot' }, { system: 'zen7+fw' }, { system: 'zen7+gate' },
    ]) expect(aggregateCurveFromRuns([{ ...control, ...override }]).verifiedRunCount).toBe(0)
  })

  test('assigns combined memory to its own arm and refuses ambiguous cells', () => {
    const [control] = makeVerifiedSuiteRuns('zen7-current', SHA_ZEN7, { IFBench: { k: 70, n: 100 } })
    const memory = { ...control, id: 'paired', system: 'zen7+memctl', tags: ['zen8'] }
    const snap = aggregateCurveFromRuns([control, memory])
    expect(snap.verifiedRunCount).toBe(2)
    expect(snap.checkpoints[1].suites.ifbench.runId).toBe(control.id)
    expect(snap.checkpoints[2].suites.ifbench.runId).toBe('paired')
    expect(snap.checkpoints.at(-1)?.status).toBe('PENDING')
    expect(aggregateCurveFromRuns([control, { ...control, id: 'again' }]).verifiedRunCount).toBe(0)
    expect(aggregateCurveFromRuns([control, { ...memory, id: control.id }]).verifiedRunCount).toBe(0)
  })

  test('ignores upstream verification unless Science binds its review to this run', async () => {
    const [run] = makeVerifiedSuiteRuns('zen7-current', SHA_ZEN7, { IFBench: { k: 70, n: 100 } })
    const data = async (summary?: object) => {
      const payload = { upstream: { data: [run] }, run_meta: { [run.id!]: summary } }
      const fetchImpl = async () => new Response(JSON.stringify(payload))
      return aggregateCurveFromRuns(await fetchScienceRuns('https://api.hanzo.ai', 'test', { fetchImpl }))
    }
    expect((await data()).verifiedRunCount).toBe(0)
    expect((await data({ ...reviewed, run_id: 'someone-else' })).verifiedRunCount).toBe(0)
    expect((await data({ ...reviewed, run_id: run.id, unchecked_claims: ['unsettled'] })).verifiedRunCount).toBe(0)
    expect((await data({ ...reviewed, run_id: run.id })).verifiedRunCount).toBe(1)
  })

  test('locks 10K -> 100K gate when incomplete, non-significant, or regressed, and unlocks when all 4 suites lift with p < 0.05', () => {
    const zen7Base = makeVerifiedSuiteRuns('zen7-current', SHA_ZEN7, {
      'AIME 2025': { k: 18, n: 30, ttft: 110, tokS: 72, wallMs: 4000 },
      IFBench: { k: 70, n: 100, ttft: 105, tokS: 74, wallMs: 3900 },
      'GPQA Diamond': { k: 110, n: 198, ttft: 115, tokS: 70, wallMs: 4500 },
      'OSS-40 Replication': { k: 24, n: 40, ttft: 108, tokS: 73, wallMs: 4100 },
    })

    // Case 1: Incomplete 10K (only 2 suites) -> locked
    const partial10k = makeVerifiedSuiteRuns('zen7-10k', SHA_10K, {
      'AIME 2025': { k: 22, n: 30, b: 5, c: 1 },
      IFBench: { k: 78, n: 100, b: 9, c: 1 },
    })
    const lockedPartial = aggregateCurveFromRuns([...zen7Base, ...partial10k])
    expect(lockedPartial.promotionGate.status).toBe('locked')
    expect(lockedPartial.promotionGate.matchedSuites).toBe(2)

    // Case 2: All 4 suites lift, but noisy p >= 0.05 -> locked
    const noisy10k = makeVerifiedSuiteRuns('zen7-10k', SHA_10K, {
      'AIME 2025': { k: 19, n: 30, b: 2, c: 1 },
      IFBench: { k: 71, n: 100, b: 2, c: 1 },
      'GPQA Diamond': { k: 111, n: 198, b: 2, c: 1 },
      'OSS-40 Replication': { k: 25, n: 40, b: 2, c: 1 },
    })
    const lockedNoisy = aggregateCurveFromRuns([...zen7Base, ...noisy10k])
    expect(lockedNoisy.promotionGate.status).toBe('locked')
    expect(lockedNoisy.promotionGate.mcnemarP).toBeGreaterThanOrEqual(0.05)

    // Case 3: Macro lifts with p < 0.05, but one suite regresses -> locked
    const regressed10k = makeVerifiedSuiteRuns('zen7-10k', SHA_10K, {
      'AIME 2025': { k: 17, n: 30, b: 0, c: 1 }, // regression from 18/30
      IFBench: { k: 82, n: 100, b: 12, c: 0 },
      'GPQA Diamond': { k: 125, n: 198, b: 15, c: 0 },
      'OSS-40 Replication': { k: 30, n: 40, b: 6, c: 0 },
    })
    const lockedRegressed = aggregateCurveFromRuns([...zen7Base, ...regressed10k])
    expect(lockedRegressed.promotionGate.status).toBe('locked')
    expect(lockedRegressed.promotionGate.reasons.some((r) => r.includes('regression'))).toBe(true)

    // Case 4: All 4 matched suites verified, zero regression, significant lift (p < 0.05) -> READY
    const winning10k = makeVerifiedSuiteRuns('zen7-10k', SHA_10K, {
      'AIME 2025': { k: 22, n: 30, b: 4, c: 0 },
      IFBench: { k: 80, n: 100, b: 11, c: 1 },
      'GPQA Diamond': { k: 124, n: 198, b: 15, c: 1 },
      'OSS-40 Replication': { k: 30, n: 40, b: 6, c: 0 },
    })
    const ready = aggregateCurveFromRuns([...zen7Base, ...winning10k])
    expect(ready.promotionGate.status).toBe('ready')
    expect(ready.promotionGate.matchedSuites).toBe(4)
    expect(ready.promotionGate.deltaAccuracy).toBeGreaterThan(0.05)
    expect(ready.promotionGate.mcnemarP).toBeLessThan(0.001)
    const tenKRow = ready.checkpoints.find((c) => c.id === 'zen7-10k')!
    expect(tenKRow.status).toBe('measured')
    expect(tenKRow.wilson95).not.toBeNull()
    expect(tenKRow.wilson95!.n).toBe(368)
    expect(tenKRow.accuracy).toBeCloseTo(256 / 368, 7)
    for (const diff of [
      { baseline_run_id: 'wrong' }, { dataset_digest: '0'.repeat(64) }, { prompt_digest: '' },
      { max_tokens: 8192 }, { temperature: 1 }, { study: 'other' }, { split: 'dev' },
      { discordant_b: 25 }, { discordant_b: undefined, mcnemar_p: 0.001 }, { checkpoint_sha256: SHA_ZEN7 },
    ]) {
      const altered = [...winning10k]
      altered[0] = { ...altered[0], ...diff }
      expect(aggregateCurveFromRuns([...zen7Base, ...altered]).promotionGate.status).toBe('locked')
    }
  })
})

describe('event-driven SSE parser & subscribeWorkflowEvents (zero polling)', () => {
  test('parses event:, id:, multi-line data:, comments, CRLF, and arbitrarily split chunks', () => {
    const frames: SseFrame[] = []
    const parser = createSseParser((f) => frames.push(f))
    parser.push(': keepalive heartbeat\r\n')
    parser.push('event: activity.completed\r\nid: ev-1\r\ndata: {"kind":"rung1.10k"\r\n')
    parser.push('data: ,"status":"complete"}\r\n\r\n')
    parser.push('event: benchmark.tick\ndata: line1\ndata: line2\n\n')
    parser.flush()

    expect(frames).toHaveLength(2)
    expect(frames[0]).toEqual({
      event: 'activity.completed',
      id: 'ev-1',
      data: '{"kind":"rung1.10k"\n,"status":"complete"}',
    })
    expect(frames[1]).toEqual({
      event: 'benchmark.tick',
      id: null,
      data: 'line1\nline2',
    })
  })

  test('streams chunked SSE via fetch with IAM Bearer token and ZERO setInterval/setTimeout calls', async () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval')
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
    const encoder = new TextEncoder()
    const chunks = [
      'event: workflow.started\nid: 1\ndata: {"kind":"rung1.10k.step","namespace":"gpu-jobs",',
      '"activityId":"act-10k","message":"step 4000/10000"}\n\n: ping\n',
      'event: workflow.completed\ndata: {"kind":"matched4.done","namespace":"gpu-jobs","activityId":"act-bench"}\n\n',
      'event: ignored.ns\ndata: {"kind":"other","namespace":"other-ns","activityId":"act-other"}\n\n',
    ]

    let capturedUrl = ''
    let capturedHeaders: Record<string, string> = {}
    const fetchImpl: typeof fetch = async (input, init) => {
      capturedUrl = String(input)
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const c of chunks) controller.enqueue(encoder.encode(c))
          controller.close()
        },
      })
      return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    }

    const received: WorkflowStreamEvent[] = []
    let opened = false
    const ctrl = new AbortController()
    await subscribeWorkflowEvents(
      'https://api.hanzo.ai/',
      'iam-jwt-token-xyz',
      (ev) => received.push(ev),
      ctrl.signal,
      { fetchImpl, onOpen: () => { opened = true } },
    )

    expect(opened).toBe(true)
    expect(capturedUrl).toBe('https://api.hanzo.ai/v1/workflow/events')
    expect(capturedHeaders.Authorization).toBe('Bearer iam-jwt-token-xyz')
    expect(capturedHeaders.Accept).toBe('text/event-stream')
    expect('home_org' in capturedHeaders).toBe(false)
    expect(received).toHaveLength(2)
    expect(received[0]).toMatchObject({ kind: 'rung1.10k.step', activityId: 'act-10k', summary: 'step 4000/10000' })
    expect(received[1]).toMatchObject({ kind: 'matched4.done', activityId: 'act-bench' })
    expect(setIntervalSpy).not.toHaveBeenCalled()
    expect(setTimeoutSpy).not.toHaveBeenCalled()

    setIntervalSpy.mockRestore()
    setTimeoutSpy.mockRestore()
  })
})

describe('live /v1/science/runs, /v1/learning/identity', () => {
  test('probeLocalEngineIdentity decodes live hanzod identity and falls back honestly when offline', async () => {
    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({
        model_id: 'zen7-35b-a3b',
        base_model_sha256: SHA_ZEN7,
        engine_build: 'hanzod-0.9.4-gb10',
        overlay_rev: 12,
      }), { status: 200 })

    const live = await probeLocalEngineIdentity('http://127.0.0.1:36900/', { fetchImpl: okFetch })
    expect(live).toMatchObject({
      online: true,
      engineUrl: 'http://127.0.0.1:36900',
      modelId: 'zen7-35b-a3b',
      baseModelSha256: SHA_ZEN7,
      engineBuild: 'hanzod-0.9.4-gb10',
      overlayRev: 12,
    })

    const offlineFetch: typeof fetch = async () => { throw new Error('ECONNREFUSED') }
    const offline = await probeLocalEngineIdentity('http://127.0.0.1:36900', { fetchImpl: offlineFetch })
    expect(offline.online).toBe(false)
    expect(offline.baseModelSha256).toBeNull()
    expect(offline.error).toContain('ECONNREFUSED')
  })

  test('uses an authenticated read for Science', async () => {
    const fetchRuns: typeof fetch = async (url, init) => {
      expect(init?.method).toBe('GET')
      expect(String(url)).toBe('https://api.hanzo.ai/v1/science/runs')
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok-abc')
      return new Response(JSON.stringify({ upstream: { data: [{ id: 'r1' }] } }), { status: 200 })
    }
    const rows = await fetchScienceRuns('https://api.hanzo.ai', 'tok-abc', { fetchImpl: fetchRuns })
    expect(rows).toHaveLength(1)

  })
})
