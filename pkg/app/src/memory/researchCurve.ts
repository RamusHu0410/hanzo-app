/** Read-only projection of independently reviewed Cloud Eval results. */
import { DEFAULT_LOCAL_MEMORY_ENGINE_URL, GPU_JOBS_NAMESPACE } from './api'

export const QWEN4_PINNED_REVISION = 'c93e56b88723044caa5fb44d752795e41f7a0cc8'
export const QWEN4_PINNED_REF = `Qwen/Qwen4-35B-A3B@${QWEN4_PINNED_REVISION}`

export const RESEARCH_CURVE_CHECKPOINTS = [
  { id: 'qwen4-35b', label: 'Qwen4 35B', shortLabel: 'Qwen4', order: 0, pinnedRef: QWEN4_PINNED_REF },
  { id: 'zen7-current', label: 'Zen 7 current', shortLabel: 'Zen 7', order: 1, pinnedRef: null },
  { id: 'zen7-memory', label: 'Zen 7 + memory', shortLabel: '+Memory', order: 2, pinnedRef: null },
  { id: 'zen7-10k', label: 'Zen 7 + 10K', shortLabel: '+10K', order: 3, pinnedRef: null },
  { id: 'zen7-100k', label: 'Zen 7 + 100K', shortLabel: '+100K', order: 4, pinnedRef: null },
  { id: 'zen7-1m', label: 'Zen 7 + 1M', shortLabel: '+1M', order: 5, pinnedRef: null },
  { id: 'zen8-adaptive', label: 'Zen 8 adaptive', shortLabel: 'Zen 8', order: 6, pinnedRef: null },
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
  meanTtftMs: number | null; receiptSha256: string | null; throughputTokS: number | null; wallTimeMs: number | null
  baseModelSha256: string | null; recordedAt: string | null
}
export interface CurveCheckpointRow {
  id: CurveCheckpointId; label: string; shortLabel: string; order: number; pinnedRef: string | null
  status: 'measured' | 'partial' | 'PENDING'; measuredSuites: number; totalSuites: number
  accuracy: number | null; wilson95: WilsonInterval | null; mcnemarP: number | null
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
export interface SseFrame { event: string; id: string | null; data: string }

const GATEWAY_ALIAS_RE = /api\.hanzo\.ai|gateway[-_]?alias|alias[-_]?fallback|openrouter|model[-_]?alias/i
const WILSON_Z = 1.959963984540054

const asRec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const asStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const asNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const digest = (v: unknown) => {
  const hex = asStr(v).toLowerCase().replace(/^sha256:/, '')
  return /^[a-f0-9]{64}$/.test(hex) && !/^0+$/.test(hex) ? hex : null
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
  return digest(run.checkpoint_sha256)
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
  if (!asStr(run.id) || !extractDigest(run) || run.kind !== 'eval' || run.canonical !== true ||
      !digest(run.receipt_sha256) || !digest(run.dataset_digest) || !asStr(run.study) || !asStr(run.split) ||
      run.qualification_status !== 'qualified_verified' || unresolved(run.unchecked_claims) ||
      unresolved(run.anti_forgery_reasons) || run.confined === false || run.synthetic === true ||
      run.synthetic_unit_test === true || run.completion !== 'complete') return 'unverified'
  const checks = run.verified_checks
  if (!Array.isArray(checks) || !requiredChecks.every((check) => checks.includes(check))) return 'unverified'
  return null
}

// Identify only the arm and suite named by the evaluator. A model in the notes,
// training tags, or a parent revision never identifies a result.
export function matchCheckpointId(run: ScienceRunInput): CurveCheckpointId | null {
  const system = asStr(run.system || run.checkpoint || run.checkpoint_id)
  if (system === QWEN4_PINNED_REF) return 'qwen4-35b'
  const arms: Record<string, CurveCheckpointId> = {
    'qwen4': 'qwen4-35b', 'qwen4-35b': 'qwen4-35b', 'qwen4-35b-a3b': 'qwen4-35b',
    zen7: 'zen7-current', 'zen7-current': 'zen7-current', 'zen7+memctl': 'zen7-memory',
    'zen7-10k': 'zen7-10k', 'zen7-100k': 'zen7-100k', 'zen7-1m': 'zen7-1m',
    zen8: 'zen8-adaptive', 'zen8-adaptive': 'zen8-adaptive',
  }
  const key = system.toLowerCase()
  return Object.hasOwn(arms, key) ? arms[key] : null
}

export function matchSuiteId(run: ScienceRunInput): CurveSuiteId | null {
  const name = asStr(run.benchmark).toLowerCase().replace(/[ ._-]/g, '')
  switch (name) {
    case 'aime2025': return 'aime2025'
    case 'ifbench': return 'ifbench'
    case 'gpqadiamond': return 'gpqa-diamond'
    case 'oss40':
    case 'oss40replication': return 'oss40'
    default: return null
  }
}

const emptyCell = (suiteId: CurveSuiteId): SuiteMetricCell => ({
  suiteId, status: 'PENDING', runId: null, accuracy: null, correct: null, total: null,
  wilson95: null, mcnemarP: null, discordantB: null, discordantC: null,
  receiptSha256: null, meanTtftMs: null, throughputTokS: null, wallTimeMs: null, baseModelSha256: null, recordedAt: null,
})

function readCell(run: ScienceRunInput, suiteId: CurveSuiteId): SuiteMetricCell | null {
  const n = asNum(run.questions)
  if (n === null || !Number.isSafeInteger(n) || n < 1 || run.answered !== n ||
    (run.total != null && run.total !== n) || !Array.isArray(run.measures)) return null
  const measures = run.measures.filter((m) => m?.category === 'all')
  const accuracy = measures.filter((m) => m.metric === 'accuracy')
  const a = accuracy[0]
  if (accuracy.length !== 1 || a.n !== n || a.of !== n || !Number.isFinite(a.value) || a.value < 0 || a.value > 1) return null
  const k = Math.round(a.value * n)
  if (Math.abs(a.value * n - k) > 1e-9 || (run.correct != null && run.correct !== k) ||
    [run.accuracy, run.pass_rate].some((v) => v != null && v !== a.value)) return null
  const ci = wilson95(k, n)
  if (!ci || asNum(a.lo) === null || asNum(a.hi) === null ||
      Math.abs(a.lo! - ci.lo) > 1e-6 || Math.abs(a.hi! - ci.hi) > 1e-6) return null
  const values = new Map<string, number>()
  for (const m of measures) {
    if (!['mean_ttft_ms', 'decode_tokens_per_second', 'total_request_wall_s'].includes(m.metric)) continue
    if (values.has(m.metric) || m.n !== n || m.of !== n || !Number.isFinite(m.value) || m.value <= 0) return null
    values.set(m.metric, m.value)
  }
  const meanTtftMs = values.get('mean_ttft_ms') ?? null
  const seconds = values.get('total_request_wall_s')
  const wallTimeMs = seconds === undefined ? null : seconds * 1000
  if (meanTtftMs !== null && wallTimeMs !== null && meanTtftMs * n > wallTimeMs + 1e-6) return null
  return {
    ...emptyCell(suiteId), status: 'measured', runId: asStr(run.id), accuracy: k / n, correct: k, total: n,
    wilson95: ci, meanTtftMs, wallTimeMs, throughputTokS: values.get('decode_tokens_per_second') ?? null,
    discordantB: asNum(run.discordant_b), discordantC: asNum(run.discordant_c),
    baseModelSha256: extractDigest(run), receiptSha256: digest(run.receipt_sha256),
    recordedAt: asStr(run.ended || run.when) || null,
  }
}

type Observation = { cell: SuiteMetricCell; source: ScienceRunInput }

function pairedWith(a: Observation | undefined, b: Observation): boolean {
  if (!a || a.cell.runId === b.cell.runId || b.source.baseline_run_id !== a.cell.runId ||
    a.source.study !== b.source.study || a.source.split !== b.source.split ||
    !digest(a.source.dataset_digest) || a.source.dataset_digest !== b.source.dataset_digest ||
    !digest(a.source.prompt_digest) || a.source.prompt_digest !== b.source.prompt_digest ||
    !Number.isSafeInteger(a.source.max_tokens) || Number(a.source.max_tokens) <= 0 ||
    a.source.max_tokens !== b.source.max_tokens || asNum(a.source.temperature) === null ||
    a.source.temperature !== b.source.temperature) return false
  const { total: n, correct: k, discordantB: won, discordantC: lost } = b.cell
  const prior = a.cell.correct
  if (n === null || n !== a.cell.total || k === null || prior === null || won === null || lost === null ||
    won > n - prior || lost > prior || won - lost !== k - prior) return false
  b.cell.mcnemarP = exactMcNemarP(won, lost)
  return b.cell.mcnemarP !== null
}

export function aggregateCurveFromRuns(runs: readonly ScienceRunInput[]): ResearchCurveSnapshot {
  const excluded: CurveExclusionCounts = { retracted: 0, gatewayAlias: 0, unverified: 0, unmatched: 0 }
  const cells = new Map<string, Observation>()
  const duplicates = new Set<string>()
  const ids = new Map<string, number>()
  for (const run of runs) {
    const id = asStr(run.id)
    ids.set(id, (ids.get(id) ?? 0) + 1)
  }
  for (const run of runs) {
    const reason = classifyExclusion(run)
    if (reason) { excluded[reason]++; continue }
    const ckpt = matchCheckpointId(run), suite = matchSuiteId(run)
    if (!ckpt || !suite) { excluded.unmatched++; continue }
    if (ids.get(asStr(run.id)) !== 1 || (ckpt === 'qwen4-35b' && ![run.version, run.system, run.base_model_ref].some((v) =>
      v === QWEN4_PINNED_REF || v === QWEN4_PINNED_REVISION))) { excluded.unverified++; continue }
    const cell = readCell(run, suite)
    if (!cell) { excluded.unmatched++; continue }
    const key = ckpt + ':' + suite
    // Never select the newest or best score when the registered cell is ambiguous.
    if (cells.has(key) || duplicates.has(key)) {
      excluded.unmatched += cells.delete(key) ? 2 : 1
      duplicates.add(key)
      continue
    }
    cells.set(key, { cell, source: run })
  }

  const checkpoints: CurveCheckpointRow[] = RESEARCH_CURVE_CHECKPOINTS.map((def) => {
    const observations = RESEARCH_CURVE_SUITES.flatMap((s) => cells.get(def.id + ':' + s.id) ?? [])
    const measured = observations.map((o) => o.cell)
    const suites = Object.fromEntries(RESEARCH_CURVE_SUITES.map((s) => [
      s.id, cells.get(def.id + ':' + s.id)?.cell ?? emptyCell(s.id),
    ])) as Record<CurveSuiteId, SuiteMetricCell>
    const consistent = new Set(measured.map((c) => c.baseModelSha256)).size === 1 &&
      new Set(observations.map((o) => o.source.study)).size === 1
    const complete = consistent && measured.length === RESEARCH_CURVE_SUITES.length
    const pooledWilson = complete
      ? wilson95(measured.reduce((sum, c) => sum + c.correct!, 0), measured.reduce((sum, c) => sum + c.total!, 0))
      : null
    const matched = observations.filter((o) => pairedWith(cells.get('zen7-current:' + o.cell.suiteId), o))
    const controls = matched.map((o) => cells.get('zen7-current:' + o.cell.suiteId)!)
    const paired = complete && matched.length === measured.length &&
      new Set(controls.map((o) => o.cell.baseModelSha256)).size === 1
    const mcnemarP = paired
      ? exactMcNemarP(measured.reduce((n, c) => n + c.discordantB!, 0), measured.reduce((n, c) => n + c.discordantC!, 0))
      : null
    const status = measured.length === 0 ? 'PENDING' : complete ? 'measured' : 'partial'
    return {
      ...def, status, measuredSuites: measured.length, totalSuites: RESEARCH_CURVE_SUITES.length,
      accuracy: pooledWilson ? pooledWilson.k / pooledWilson.n : null, wilson95: pooledWilson, mcnemarP,
      baseModelSha256: consistent ? measured[0].baseModelSha256 : null, suites,
    }
  })

  const cur = checkpoints.find((c) => c.id === 'zen7-current')!, tenK = checkpoints.find((c) => c.id === 'zen7-10k')!
  const reasons: string[] = []
  let matchedSuites = 0, regressedSuite: string | null = null
  for (const s of RESEARCH_CURVE_SUITES) {
    const a = cur.suites[s.id], b = tenK.suites[s.id]
    if (a.status === 'measured' && b.status === 'measured') {
      if (b.mcnemarP !== null) {
        matchedSuites++
        if (b.accuracy! < a.accuracy!) regressedSuite = s.label
      }
    }
  }
  const deltaAccuracy = tenK.mcnemarP !== null && cur.accuracy !== null && tenK.accuracy !== null ? tenK.accuracy - cur.accuracy : null
  if (matchedSuites < RESEARCH_CURVE_SUITES.length) reasons.push(`Matched 4-suite verification incomplete (${matchedSuites}/${RESEARCH_CURVE_SUITES.length})`)
  if (!tenK.baseModelSha256 || tenK.baseModelSha256 === cur.baseModelSha256) reasons.push('A distinct measured checkpoint is required')
  if (deltaAccuracy === null || deltaAccuracy <= 0) reasons.push('Zen 7 + 10K requires positive pooled accuracy lift over Zen 7 current')
  if (regressedSuite) reasons.push(`Suite regression detected on ${regressedSuite}`)
  if (tenK.mcnemarP === null || tenK.mcnemarP >= 0.05) reasons.push('Paired exact McNemar p < 0.05 required before unlocking 100K')

  return {
    checkpoints, measuredCheckpointCount: checkpoints.filter((c) => c.status !== 'PENDING').length,
    verifiedRunCount: cells.size, excludedCount: excluded.retracted + excluded.gatewayAlias + excluded.unverified + excluded.unmatched, excluded,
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
    const consistent = id && summary.run_id === id && row.kind === summary.kind &&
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
