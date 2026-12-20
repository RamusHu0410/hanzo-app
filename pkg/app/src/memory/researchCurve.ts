/**
 * Open Network Research & 6-Checkpoint SOTA Improvement Curve domain module.
 * Pure Node/Web/Desktop-safe TS: zero UI imports, zero hardcoded metrics, zero polling timers.
 */

import { DEFAULT_LOCAL_MEMORY_ENGINE_URL, GPU_JOBS_NAMESPACE } from './api'

export const QWEN4_PINNED_REVISION = 'c93e56b88723044caa5fb44d752795e41f7a0cc8'
export const QWEN4_PINNED_REF = `Qwen/Qwen4-35B-A3B@${QWEN4_PINNED_REVISION}`

export const RESEARCH_CURVE_CHECKPOINTS = [
  { id: 'qwen4-35b', label: 'Qwen4 35B', shortLabel: 'Qwen4', order: 0, pinnedRef: QWEN4_PINNED_REF },
  { id: 'zen7-current', label: 'Zen 7 current', shortLabel: 'Zen 7', order: 1, pinnedRef: null },
  { id: 'zen7-10k', label: 'Zen 7 + 10K', shortLabel: '+10K', order: 2, pinnedRef: null },
  { id: 'zen7-100k', label: 'Zen 7 + 100K', shortLabel: '+100K', order: 3, pinnedRef: null },
  { id: 'zen7-1m', label: 'Zen 7 + 1M', shortLabel: '+1M', order: 4, pinnedRef: null },
  { id: 'zen8-adaptive', label: 'Zen 8 adaptive', shortLabel: 'Zen 8', order: 5, pinnedRef: null },
] as const

export type CurveCheckpointId = (typeof RESEARCH_CURVE_CHECKPOINTS)[number]['id']

export const RESEARCH_CURVE_SUITES = [
  { id: 'aime2025', label: 'AIME 2025', shortLabel: 'AIME 25' },
  { id: 'ifbench', label: 'IFBench', shortLabel: 'IFBench' },
  { id: 'gpqa-diamond', label: 'GPQA Diamond', shortLabel: 'GPQA-D' },
  { id: 'oss40', label: 'OSS-40 Replication', shortLabel: 'OSS-40' },
] as const

export type CurveSuiteId = (typeof RESEARCH_CURVE_SUITES)[number]['id']

export interface WilsonInterval { lo: number; hi: number; center: number; k: number; n: number }
export interface ScienceRunMeasure { category?: string; metric: string; value: number; lo?: number | null; hi?: number | null; n?: number | null; of?: number | null }
export interface ScienceRunInput {
  id?: string; run_id?: string; benchmark?: string; suite?: string; task?: string; dataset?: string
  checkpoint?: string; checkpoint_id?: string; system?: string; model?: string; model_id?: string; candidate?: string; arm?: string
  base_model_ref?: string; base_model_sha256?: string; checkpoint_sha256?: string; model_sha256?: string; weights_sha256?: string
  revision?: string; status?: string; retracted?: boolean; canonical?: boolean; historical?: boolean
  verified?: boolean; identity_verified?: boolean; checkpoint_verified?: boolean
  gateway_alias?: boolean; via_gateway?: boolean; is_gateway_alias?: boolean; serving_mode?: string; served_via?: string; endpoint?: string; base_url?: string
  accuracy?: number | null; pass_rate?: number | null; score?: number | null; correct?: number | null; passed?: number | null; total?: number | null; questions?: number | null
  ci_lo?: number | null; ci_hi?: number | null; mcnemar_p?: number | null; p_value?: number | null; discordant_b?: number | null; discordant_c?: number | null
  ttft_p50_ms?: number | null; p50_ttft_ms?: number | null; throughput_tok_s?: number | null; tok_per_s?: number | null; tokens_per_second?: number | null
  wall_time_ms?: number | null; duration_ms?: number | null; wall_time_s?: number | null; when?: string; ended?: string; recorded_at?: string; notes?: string
  tags?: string[]; measures?: ScienceRunMeasure[]; identity?: Record<string, unknown>; provenance?: Record<string, unknown>; meta?: Record<string, unknown>; [key: string]: unknown
}
export interface SuiteMetricCell {
  suiteId: CurveSuiteId; status: 'measured' | 'PENDING'; runId: string | null
  accuracy: number | null; correct: number | null; total: number | null
  wilson95: WilsonInterval | null; mcnemarP: number | null; discordantB: number | null; discordantC: number | null
  ttftP50Ms: number | null; throughputTokS: number | null; wallTimeMs: number | null
  baseModelSha256: string | null; recordedAt: string | null
}
export interface CurveCheckpointRow {
  id: CurveCheckpointId; label: string; shortLabel: string; order: number; pinnedRef: string | null
  status: 'measured' | 'partial' | 'PENDING'; measuredSuites: number; totalSuites: number
  accuracy: number | null; wilson95: WilsonInterval | null; mcnemarP: number | null
  ttftP50Ms: number | null; throughputTokS: number | null; wallTimeMs: number | null
  baseModelSha256: string | null; suites: Record<CurveSuiteId, SuiteMetricCell>
}
export interface PromotionGateState {
  fromCheckpoint: 'zen7-10k'; toCheckpoint: 'zen7-100k'; baselineCheckpoint: 'zen7-current'
  status: 'ready' | 'locked'; matchedSuites: number; requiredSuites: number
  deltaAccuracy: number | null; mcnemarP: number | null; reasons: string[]
}
export interface CurveExclusionCounts { retracted: number; gatewayAlias: number; unverified: number; unmatched: number }
export interface ResearchCurveSnapshot {
  checkpoints: CurveCheckpointRow[]; measuredCheckpointCount: number
  verifiedRunCount: number; excludedCount: number; excluded: CurveExclusionCounts
  promotionGate: PromotionGateState
}
export interface WorkflowStreamEvent {
  event: string; id: string | null; kind: string; namespace: string
  activityId: string; runId: string; timestamp: string; summary: string; raw: unknown
}
export interface LocalEngineIdentity {
  online: boolean; engineUrl: string; modelId: string | null; baseModelSha256: string | null
  weightsSha256: string | null; tokenizerSha256: string | null; quantization: string | null
  engineBuild: string | null; overlayRev: number | null; mvccRev: number | null; error: string | null
}
export type OpenResearchAction = 'resume_rung1_10k' | 'run_matched_4suite_bench'
export interface OpenResearchDispatchResult {
  ok: boolean; action: OpenResearchAction; namespace: string
  activityId: string | null; runId: string | null; status: string; error: string | null
}
export interface SseFrame { event: string; id: string | null; data: string }

const GATEWAY_ALIAS_RE = /api\.hanzo\.ai|gateway[-_]?alias|alias[-_]?fallback|openrouter|model[-_]?alias/i
const WILSON_Z = 1.959963984540054

const asRec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const asStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const asNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const digest = (v: unknown) => /^[a-f0-9]{64}$/i.test(asStr(v)) ? asStr(v).toLowerCase() : null
const rate = (n: number | null) => n !== null && n >= 0 && n <= 1 ? n : null
const findMeasure = (ms: readonly ScienceRunMeasure[] | undefined, re: RegExp) =>
  Array.isArray(ms) ? ms.find((m) => (!m?.category || m.category === 'all') && typeof m?.metric === 'string' && re.test(m.metric) && Number.isFinite(m.value)) ?? null : null
const meanOrNull = (xs: Array<number | null>): number | null => {
  const valid = xs.filter((v): v is number => v !== null && Number.isFinite(v))
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null
}
const iamHeaders = (token: string | null, orgId: string | null | undefined, extra: Record<string, string>) => ({
  ...extra, ...(token?.trim() ? { Authorization: `Bearer ${token.trim()}` } : {}), ...(orgId?.trim() ? { 'X-Org-Id': orgId.trim() } : {}),
})

export function wilson95(correct: number, total: number): WilsonInterval | null {
  if (!Number.isSafeInteger(correct) || !Number.isSafeInteger(total) || total <= 0 || correct < 0 || correct > total) return null
  const p = correct / total, z2 = WILSON_Z * WILSON_Z, denom = 1 + z2 / total
  const center = (p + z2 / (2 * total)) / denom
  const half = (WILSON_Z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denom
  return { lo: Math.max(0, center - half), hi: Math.min(1, center + half), center, k: correct, n: total }
}

/** Two-sided exact binomial tail. Accumulate in log space for large discordant sets. */
export function exactMcNemarP(b: number, c: number): number | null {
  const n = b + c
  if (!Number.isSafeInteger(b) || !Number.isSafeInteger(c) || b < 0 || c < 0 || n > 1_000_000) return null
  if (Math.abs(b - c) <= 1) return 1
  let logTerm = -n * Math.LN2, tail = Math.exp(logTerm)
  for (let i = 1; i <= Math.min(b, c); i++) {
    logTerm += Math.log((n - i + 1) / i)
    tail += Math.exp(logTerm)
  }
  return Math.min(1, 2 * tail)
}

function extractDigest(run: ScienceRunInput): string | null {
  return digest(run.checkpoint_sha256 ?? run.base_model_sha256)
}

const requiredChecks = [
  'server_registration_order', 'receipt_artifact_verified', 'checkpoint_measured_engine_identity',
  'achain_receipt_settlement', 'deterministic_regrade',
]
const unresolved = (v: unknown) => v !== undefined && (!Array.isArray(v) || v.length > 0)

function classifyExclusion(run: ScienceRunInput): keyof CurveExclusionCounts | null {
  const meta = asRec(run.meta), prov = asRec(run.provenance)
  const rev = asStr(run.revision).toLowerCase(), status = asStr(run.status).toLowerCase()
  if (rev === 'retracted' || status === 'retracted' || run.retracted === true || run.canonical === false || run.historical === true || meta.historical === true) return 'retracted'
  const mode = asStr(run.serving_mode || meta.serving_mode).toLowerCase()
  const aliasHay = [
    run.endpoint, run.endpoint_url, run.url_class, run.base_url, run.served_via, run.notes, meta.endpoint, meta.served_via,
    prov.endpoint, prov.served_via, ...(Array.isArray(run.tags) ? run.tags : []),
  ].map(asStr).join(' ')
  if (
    run.gateway_alias === true || run.via_gateway === true || run.is_gateway_alias === true ||
    meta.gateway_alias === true || prov.gateway_alias === true ||
    mode === 'alias' || mode === 'gateway' || GATEWAY_ALIAS_RE.test(aliasHay)
  ) return 'gatewayAlias'
  if (run.verified === false || run.identity_verified === false || run.checkpoint_verified === false || meta.verified === false || prov.verified === false) return 'unverified'
  if (!asStr(run.id) || !extractDigest(run) || run.kind !== 'eval' ||
      run.qualification_status !== 'qualified_verified' || unresolved(run.unchecked_claims) ||
      unresolved(run.anti_forgery_reasons) || run.confined === false || run.synthetic === true ||
      run.synthetic_unit_test === true || (run.completion && run.completion !== 'complete')) return 'unverified'
  const checks = run.verified_checks
  if (!Array.isArray(checks) || !requiredChecks.every((check) => checks.includes(check))) return 'unverified'
  return null
}

export function matchCheckpointId(run: ScienceRunInput): CurveCheckpointId | null {
  const meta = asRec(run.meta)
  const hay = [
    run.checkpoint, run.checkpoint_id, run.system, run.model, run.model_id, run.candidate,
    run.arm, run.base_model_ref, meta.checkpoint, meta.checkpoint_id,
    ...(Array.isArray(run.tags) ? run.tags : []),
  ].map(asStr).join(' ').toLowerCase()
  if (!hay) return null
  if (/zen[\s._-]*8|zen8[\s._-]*adaptive/.test(hay)) return 'zen8-adaptive'
  if (/zen[\s._-]*7[\s+._-]*1m|rung1[\s._-]*1m|\b1m[\s._-]*(pairs|rung|ckpt)/.test(hay)) return 'zen7-1m'
  if (/zen[\s._-]*7[\s+._-]*100k|rung1[\s._-]*100k|\b100k\b/.test(hay)) return 'zen7-100k'
  if (/zen[\s._-]*7[\s+._-]*10k|rung1[\s._-]*10k|\b10k\b/.test(hay)) return 'zen7-10k'
  if (hay.includes(QWEN4_PINNED_REVISION) || /qwen\/?qwen4[\s._-]*35b|\bqwen4\b/.test(hay)) return 'qwen4-35b'
  if (/zen[\s._-]*7/.test(hay)) return 'zen7-current'
  return null
}

export function matchSuiteId(run: ScienceRunInput): CurveSuiteId | null {
  const meta = asRec(run.meta)
  const hay = [run.suite, run.benchmark, run.task, run.dataset, meta.suite, meta.benchmark].map(asStr).join(' ').toLowerCase()
  if (/aime[\s._-]*2025|aime25/.test(hay)) return 'aime2025'
  if (/if[\s._-]*bench/.test(hay)) return 'ifbench'
  if (/gpqa[\s._-]*diamond|\bgpqa\b/.test(hay)) return 'gpqa-diamond'
  if (/oss[\s._-]*40|oss40/.test(hay)) return 'oss40'
  return null
}

const emptyCell = (suiteId: CurveSuiteId): SuiteMetricCell => ({
  suiteId, status: 'PENDING', runId: null, accuracy: null, correct: null, total: null,
  wilson95: null, mcnemarP: null, discordantB: null, discordantC: null,
  ttftP50Ms: null, throughputTokS: null, wallTimeMs: null, baseModelSha256: null, recordedAt: null,
})

export function aggregateCurveFromRuns(runs: readonly ScienceRunInput[]): ResearchCurveSnapshot {
  const excluded: CurveExclusionCounts = { retracted: 0, gatewayAlias: 0, unverified: 0, unmatched: 0 }
  const cells = new Map<string, { ts: number; cell: SuiteMetricCell; source: ScienceRunInput }>()
  const versions = new Map<string, Set<string>>()
  let verifiedRunCount = 0

  for (const run of runs) {
    const reason = classifyExclusion(run)
    if (reason) { excluded[reason]++; continue }
    const ckpt = matchCheckpointId(run), suite = matchSuiteId(run)
    if (!ckpt || !suite) { excluded.unmatched++; continue }

    if (ckpt === 'qwen4-35b' && ![run.version, run.system, run.base_model_ref].some((v) =>
      v === QWEN4_PINNED_REF || v === QWEN4_PINNED_REVISION)) { excluded.unverified++; continue }
    const accM = findMeasure(run.measures, /^(accuracy_pct|accuracy|pass_rate|strict_prompt_acc)$/i)
    // Measure.n counts observations, never successes. A rounded percentage cannot recover k.
    const correct = asNum(run.correct) ?? asNum(run.passed) ?? asNum(findMeasure(run.measures, /^correct$/i)?.value)
    const total = asNum(run.total) ?? asNum(run.questions) ?? asNum(accM?.of) ?? asNum(accM?.n)
    const reported = asNum(run.accuracy) ?? asNum(run.pass_rate) ??
      (accM ? accM.value / (accM.metric.toLowerCase().endsWith('_pct') ? 100 : 1) : null)
    const ci = correct !== null && total !== null ? wilson95(correct, total) : null
    const accuracy = ci ? ci.k / ci.n : rate(reported)
    if (accuracy === null || (correct !== null && !ci) ||
        (reported !== null && (rate(reported) === null || Math.abs(reported - accuracy) > 0.00005)) ||
        (total !== null && (!Number.isSafeInteger(total) || total <= 0 ||
          [run.questions, run.answered, accM?.of, accM?.n].some((n) => n != null && n !== total)))) {
      excluded.unmatched++
      continue
    }
    const discB = asNum(run.discordant_b), discC = asNum(run.discordant_c)
    const mcnemarP = discB !== null && discC !== null && total !== null && discB + discC <= total
      ? exactMcNemarP(discB, discC) : null
    const shas = versions.get(ckpt) ?? new Set<string>()
    versions.set(ckpt, shas.add(extractDigest(run)!))
    verifiedRunCount++
    const wallS = asNum(run.wall_time_s), recordedAt = asStr(run.ended || run.recorded_at || run.when) || null
    const ts = recordedAt ? (Date.parse(recordedAt) || 0) : 0
    const key = `${ckpt}:${suite}`, prev = cells.get(key)
    if (prev && prev.ts > ts) continue

    cells.set(key, {
      ts, source: run,
      cell: {
        suiteId: suite, status: 'measured', runId: asStr(run.id || run.run_id) || null,
        accuracy, correct, total, wilson95: ci, mcnemarP, discordantB: discB, discordantC: discC,
        ttftP50Ms: asNum(run.ttft_p50_ms) ?? asNum(run.p50_ttft_ms) ?? asNum(findMeasure(run.measures, /ttft/i)?.value),
        throughputTokS: asNum(run.throughput_tok_s) ?? asNum(run.tok_per_s) ?? asNum(run.tokens_per_second) ?? asNum(findMeasure(run.measures, /tok_?s|tok_per_s|throughput/i)?.value),
        wallTimeMs: asNum(run.wall_time_ms) ?? asNum(run.duration_ms) ?? (wallS !== null ? wallS * 1000 : null) ?? asNum(findMeasure(run.measures, /wall_time|duration/i)?.value),
        baseModelSha256: extractDigest(run), recordedAt,
      },
    })
  }

  const checkpoints: CurveCheckpointRow[] = RESEARCH_CURVE_CHECKPOINTS.map((def) => {
    const entries = RESEARCH_CURVE_SUITES.map((s) => [s.id, cells.get(`${def.id}:${s.id}`)?.cell ?? emptyCell(s.id)] as const)
    const suites = Object.fromEntries(entries) as Record<CurveSuiteId, SuiteMetricCell>
    const measured = entries.map(([, c]) => c).filter((c) => c.status === 'measured')
    const status = measured.length === 0 ? 'PENDING' : measured.length === RESEARCH_CURVE_SUITES.length ? 'measured' : 'partial'
    const consistent = versions.get(def.id)?.size === 1
    const allCounts = consistent && measured.length === RESEARCH_CURVE_SUITES.length && measured.every((c) => c.correct !== null && c.total !== null && c.total > 0)
    const pooledWilson = allCounts
      ? wilson95(measured.reduce((a, c) => a + (c.correct ?? 0), 0), measured.reduce((a, c) => a + (c.total ?? 0), 0))
      : null
    const paired = allCounts && measured.every((c) => {
      const a = cells.get(`zen7-current:${c.suiteId}`), b = cells.get(`${def.id}:${c.suiteId}`)
      if (!a || !b || a.cell.correct === null || a.cell.total !== c.total ||
          c.correct === null || c.total === null || c.mcnemarP === null ||
          c.discordantB === null || c.discordantC === null) return false
      return versions.get('zen7-current')?.size === 1 && b.source.baseline_run_id === a.cell.runId &&
        a.cell.runId !== c.runId && asStr(a.source.study) !== '' && a.source.study === b.source.study &&
        asStr(a.source.split) !== '' && a.source.split === b.source.split && digest(a.source.dataset_digest) !== null &&
        a.source.dataset_digest === b.source.dataset_digest && digest(a.source.prompt_digest) !== null &&
        a.source.prompt_digest === b.source.prompt_digest && asNum(a.source.max_tokens) !== null &&
        asNum(a.source.temperature) !== null && a.source.max_tokens === b.source.max_tokens &&
        a.source.temperature === b.source.temperature && c.discordantB <= c.total - a.cell.correct &&
        c.discordantC <= a.cell.correct && c.discordantB - c.discordantC === c.correct - a.cell.correct
    })
    const mcnemarP = paired
      ? exactMcNemarP(measured.reduce((n, c) => n + c.discordantB!, 0), measured.reduce((n, c) => n + c.discordantC!, 0))
      : null
    return {
      ...def, status, measuredSuites: measured.length, totalSuites: RESEARCH_CURVE_SUITES.length,
      accuracy: pooledWilson ? pooledWilson.k / pooledWilson.n : null, wilson95: pooledWilson, mcnemarP,
      ttftP50Ms: meanOrNull(measured.map((c) => c.ttftP50Ms)), throughputTokS: meanOrNull(measured.map((c) => c.throughputTokS)),
      wallTimeMs: meanOrNull(measured.map((c) => c.wallTimeMs)), baseModelSha256: consistent ? measured[0].baseModelSha256 : null, suites,
    }
  })

  const cur = checkpoints.find((c) => c.id === 'zen7-current')!, tenK = checkpoints.find((c) => c.id === 'zen7-10k')!
  const reasons: string[] = []
  let matchedSuites = 0, regressedSuite: string | null = null
  for (const s of RESEARCH_CURVE_SUITES) {
    const a = cur.suites[s.id], b = tenK.suites[s.id]
    if (a.status === 'measured' && b.status === 'measured') {
      const source = cells.get(`zen7-10k:${s.id}`)?.source
      if (source?.baseline_run_id === a.runId && a.total === b.total) matchedSuites++
      if ((b.accuracy ?? 0) + 1e-9 < (a.accuracy ?? 0)) regressedSuite = s.label
    }
  }
  const deltaAccuracy = cur.accuracy !== null && tenK.accuracy !== null ? tenK.accuracy - cur.accuracy : null
  if (matchedSuites < RESEARCH_CURVE_SUITES.length) reasons.push(`Matched 4-suite verification incomplete (${matchedSuites}/${RESEARCH_CURVE_SUITES.length})`)
  if (deltaAccuracy === null || deltaAccuracy <= 0) reasons.push('Zen 7 + 10K requires positive pooled accuracy lift over Zen 7 current')
  if (regressedSuite) reasons.push(`Suite regression detected on ${regressedSuite}`)
  if (tenK.mcnemarP === null || tenK.mcnemarP >= 0.05) reasons.push('Paired exact McNemar p < 0.05 required before unlocking 100K')

  return {
    checkpoints, measuredCheckpointCount: checkpoints.filter((c) => c.status !== 'PENDING').length,
    verifiedRunCount, excludedCount: excluded.retracted + excluded.gatewayAlias + excluded.unverified + excluded.unmatched, excluded,
    promotionGate: {
      fromCheckpoint: 'zen7-10k', toCheckpoint: 'zen7-100k', baselineCheckpoint: 'zen7-current',
      status: reasons.length === 0 ? 'ready' : 'locked', matchedSuites, requiredSuites: RESEARCH_CURVE_SUITES.length,
      deltaAccuracy, mcnemarP: tenK.mcnemarP,
      reasons: reasons.length ? reasons : ['All 4 matched suites verified with significant lift (p < 0.05)'],
    },
  }
}

export function createSseParser(onFrame: (frame: SseFrame) => void): { push: (chunk: string) => void; flush: () => void } {
  let buf = '', event = 'message', id: string | null = null, dataLines: string[] = []
  const emit = () => { if (dataLines.length > 0) { onFrame({ event: event || 'message', id, data: dataLines.join('\n') }); dataLines = [] } event = 'message'; id = null }
  const handleLine = (line: string) => {
    if (line === '') { emit(); return }
    if (line.startsWith(':')) return
    const idx = line.indexOf(':'), field = idx < 0 ? line : line.slice(0, idx), rawVal = idx < 0 ? '' : line.slice(idx + 1)
    const val = rawVal.startsWith(' ') ? rawVal.slice(1) : rawVal
    if (field === 'event') event = val
    else if (field === 'data') dataLines.push(val)
    else if (field === 'id') id = val
  }
  return {
    push(chunk: string) { buf += chunk; const lines = buf.split(/\r?\n/); buf = lines.pop() ?? ''; for (const line of lines) handleLine(line) },
    flush() { if (buf.length > 0) { handleLine(buf); buf = '' } emit() },
  }
}

function decodeWorkflowFrame(frame: SseFrame, defaultNs: string): WorkflowStreamEvent {
  let raw: unknown = frame.data
  try { raw = JSON.parse(frame.data) } catch { /* plain text frame */ }
  const obj = asRec(raw), data = asRec(obj.data)
  const kind = asStr(obj.kind || obj.type || frame.event) || 'workflow.event'
  const activityId = asStr(obj.activityId || obj.activity_id || obj.workflow_id || obj.id || data.activityId)
  return {
    event: frame.event, id: frame.id, kind, namespace: asStr(obj.namespace) || defaultNs,
    activityId, runId: asStr(obj.runId || obj.run_id || data.runId) || activityId,
    timestamp: asStr(obj.timestamp || obj.time) || new Date().toISOString(),
    summary: asStr(obj.message || obj.summary || data.status || obj.status) || (typeof raw === 'string' ? raw : kind), raw,
  }
}

/** Pure event-driven SSE stream over `GET {apiBase}/v1/workflow/events` (zero polling). */
export async function subscribeWorkflowEvents(
  apiBase: string, token: string | null, onEvent: (event: WorkflowStreamEvent) => void, signal: AbortSignal,
  options: { fetchImpl?: typeof fetch; namespace?: string; org?: string | null; onOpen?: () => void } = {},
): Promise<void> {
  const fetchFn = options.fetchImpl ?? fetch, ns = (options.namespace ?? GPU_JOBS_NAMESPACE).trim()
  const headers = iamHeaders(token, options.org, { Accept: 'text/event-stream', 'Cache-Control': 'no-cache' })
  const res = await fetchFn(`${apiBase.replace(/\/+$/, '')}/v1/workflow/events`, { method: 'GET', headers, signal })
  if (!res.ok) throw new Error(`SSE stream HTTP ${res.status}`)
  if (!res.body) throw new Error('SSE response has no readable body')
  options.onOpen?.()
  const reader = res.body.getReader(), decoder = new TextDecoder()
  const parser = createSseParser((frame) => { const ev = decodeWorkflowFrame(frame, ns); if (!ns || !ev.namespace || ev.namespace === ns) onEvent(ev) })
  try {
    while (!signal.aborted) { const { value, done } = await reader.read(); if (done) break; if (value) parser.push(decoder.decode(value, { stream: true })) }
    parser.push(decoder.decode()); parser.flush()
  } finally { await reader.cancel().catch(() => {}) }
}

export async function fetchScienceRuns(
  apiBase: string, token: string | null,
  options: { fetchImpl?: typeof fetch; signal?: AbortSignal; org?: string | null } = {},
): Promise<ScienceRunInput[]> {
  const res = await (options.fetchImpl ?? fetch)(`${apiBase.replace(/\/+$/, '')}/v1/science/runs`, {
    method: 'GET', headers: iamHeaders(token, options.org, { Accept: 'application/json' }), signal: options.signal,
  })
  if (!res.ok) throw new Error(`Science runs HTTP ${res.status}`)
  const body = (await res.json()) as unknown
  const obj = asRec(body), data = asRec(obj.upstream).data, summaries = asRec(obj.run_meta)
  if (!Array.isArray(data)) throw new Error('Missing Science run ledger')
  return data.map((raw) => {
    const row = asRec(raw), id = asStr(row.id), summary = asRec(summaries[id])
    // Bind the private Science service's independent review by ID. Never trust an upstream self-label.
    const consistent = id && summary.run_id === id && (!row.kind || row.kind === summary.kind) &&
      (!row.qualification_status || row.qualification_status === summary.qualification_status) &&
      !unresolved(row.unchecked_claims) && !unresolved(row.anti_forgery_reasons)
    return { ...row, kind: summary.kind, qualification_status: consistent ? summary.qualification_status : null,
      verified_checks: summary.verified_checks, unchecked_claims: summary.unchecked_claims,
      anti_forgery_reasons: summary.anti_forgery_reasons }
  })
}

const offlineIdentity = (engineUrl: string, error: string): LocalEngineIdentity => ({
  online: false, engineUrl, modelId: null, baseModelSha256: null, weightsSha256: null,
  tokenizerSha256: null, quantization: null, engineBuild: null, overlayRev: null, mvccRev: null, error,
})

export async function probeLocalEngineIdentity(
  engineUrl = DEFAULT_LOCAL_MEMORY_ENGINE_URL,
  options: { fetchImpl?: typeof fetch; signal?: AbortSignal } = {},
): Promise<LocalEngineIdentity> {
  const cleanUrl = (engineUrl || DEFAULT_LOCAL_MEMORY_ENGINE_URL).replace(/\/+$/, '')
  try {
    const res = await (options.fetchImpl ?? fetch)(`${cleanUrl}/v1/learning/identity`, { method: 'GET', headers: { Accept: 'application/json' }, signal: options.signal })
    if (!res.ok) return offlineIdentity(cleanUrl, `HTTP ${res.status}`)
    const obj = asRec(await res.json()), overlayRev = asNum(obj.overlay_rev) ?? asNum(obj.mvcc_rev)
    return {
      online: true, engineUrl: cleanUrl, modelId: asStr(obj.model_id || obj.model) || null,
      baseModelSha256: asStr(obj.base_model_sha256 || obj.checkpoint_sha256) || null,
      weightsSha256: asStr(obj.weights_sha256) || null, tokenizerSha256: asStr(obj.tokenizer_sha256) || null,
      quantization: asStr(obj.quantization) || null, engineBuild: asStr(obj.engine_build || obj.engine_version || obj.build || obj.version) || null,
      overlayRev, mvccRev: asNum(obj.mvcc_rev) ?? overlayRev, error: null,
    }
  } catch (err) { return offlineIdentity(cleanUrl, err instanceof Error ? err.message : 'Local engine unreachable') }
}

export async function dispatchOpenResearchActivity(
  apiBase: string, token: string | null, action: OpenResearchAction,
  options: { fetchImpl?: typeof fetch; signal?: AbortSignal; org?: string | null } = {},
): Promise<OpenResearchDispatchResult> {
  const fail = (status: string, error: string): OpenResearchDispatchResult =>
    ({ ok: false, action, namespace: GPU_JOBS_NAMESPACE, activityId: null, runId: null, status, error })
  if (!token?.trim()) return fail('auth_required', 'Sign in with Hanzo IAM to dispatch gpu-jobs activities.')
  const payload = {
    activityType: action === 'resume_rung1_10k' ? 'research.rung1.10k.resume' : 'research.benchmark.matched4.run',
    taskQueue: GPU_JOBS_NAMESPACE,
    input: {
      action, baseline_ref: QWEN4_PINNED_REF, checkpoints: RESEARCH_CURVE_CHECKPOINTS.map((c) => c.id),
      suites: RESEARCH_CURVE_SUITES.map((s) => s.id), require_direct_engine_identity: true,
    },
  }
  try {
    const res = await (options.fetchImpl ?? fetch)(`${apiBase.replace(/\/+$/, '')}/v1/workflow/namespaces/${GPU_JOBS_NAMESPACE}/activities`, {
      method: 'POST', headers: iamHeaders(token, options.org, { Accept: 'application/json', 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload), signal: options.signal,
    })
    if (!res.ok) return fail('error', `Dispatch failed (HTTP ${res.status})`)
    const obj = asRec(await res.json()), activityId = asStr(obj.activityId || obj.activity_id || obj.id || obj.workflow_id) || null
    if (!activityId) return fail('error', 'Cloud did not return a queue receipt.')
    return {
      ok: true, action, namespace: GPU_JOBS_NAMESPACE, activityId,
      runId: asStr(obj.runId || obj.run_id) || activityId, status: asStr(obj.status || obj.state) || 'queued', error: null,
    }
  } catch (err) { return fail('offline', err instanceof Error ? err.message : 'Cloud workflow API unreachable') }
}
