import type { FleetWorker, LinkedMachine, RunRecord, ScheduleRecord, WorkflowActivity } from './types'

export const phases = ['running', 'queued', 'deferred', 'failed', 'completed', 'other'] as const
export type Phase = (typeof phases)[number]

export function phase(job: WorkflowActivity): Phase {
  const status = job.status.toUpperCase().replace(/^ACTIVITY_TASK_STATE_/, '')
  switch (status) {
    case 'RUNNING':
    case 'STARTED': return 'running'
    case 'DEFERRED': return 'deferred'
    case 'PENDING':
    case 'QUEUED':
    case 'SCHEDULED': return job.deferCount > 0 || job.lastBusyReason ? 'deferred' : 'queued'
    case 'FAILED':
    case 'TIMED_OUT': return 'failed'
    case 'COMPLETED': return 'completed'
    default: return 'other'
  }
}

export function isCancelablePhase(p: Phase): boolean {
  return p === 'running' || p === 'queued' || p === 'deferred'
}

export function queueSnapshot(jobs: readonly WorkflowActivity[], schedules: readonly ScheduleRecord[]) {
  const counts: Record<Phase, number> = { running: 0, queued: 0, deferred: 0, failed: 0, completed: 0, other: 0 }
  for (const job of jobs) counts[phase(job)]++
  const active = schedules.filter((s) => !s.paused)
  const next = active
    .filter((s) => s.nextActionTime && Number.isFinite(Date.parse(s.nextActionTime)))
    .sort((a, b) => Date.parse(a.nextActionTime!) - Date.parse(b.nextActionTime!))[0]
  return { counts, next, enabled: active.length }
}

export function activeCount(reported: unknown, observed: number[]) {
  // These counters can describe the same run. Use a lower bound if the
  // authoritative counter is absent, and preserve an explicit server zero.
  return typeof reported === 'number' && Number.isFinite(reported) && reported >= 0
    ? reported
    : Math.max(0, ...observed)
}

export function workerThreshold(input: string) {
  const pct = Number(input)
  return Number.isFinite(pct) && pct >= 1 && pct <= 100 ? pct : null
}

export function runStats(run: RunRecord) {
  const get = (...keys: string[]) => run.measures?.find((m) => keys.includes(m.metric) && Number.isFinite(m.value))
  const score = get('pass_at_1_pct', 'pass_rate_pct', 'accuracy_pct')
  const steps = get('mean_shell_turns', 'mean_tool_calls', 'avg_steps')
  const peak = get('peak_mem_gb', 'peak_memory_gb', 'peak_vram_gb')
  const complete = run.completion === 'complete' && (!run.questions || run.answered === run.questions)
  return { score: complete ? score?.value : undefined, steps: steps?.value, peak: peak?.value, complete }
}

/** `4m`, `3h`, `2d`: the largest unit that is at least one. */
export function span(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 90) return `${s}s`
  const m = Math.round(s / 60)
  if (m < 90) return `${m}m`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
}

export const lanes = ['queued', 'running', 'deferred', 'failed', 'done'] as const
export type Lane = (typeof lanes)[number]

/** Failed and Done lanes count what closed inside this window; older ones are counted apart. */
export const RECENT_MS = 24 * 60 * 60_000

export function laneOf(job: WorkflowActivity): Lane | null {
  const p = phase(job)
  return p === 'completed' ? 'done' : p === 'other' ? null : p
}

export interface JobView {
  id: string
  title: string
  host: string
  klass: string
  /** Plain-words state line: why it waits, how long it has run, what it failed on. */
  detail: string
  /** A Done job that left no result, or exited non-zero: never drawn as a win. */
  flag: 'no-result' | 'exit' | null
  at: number
}

function str(v: unknown) {
  return typeof v === 'string' ? v.trim() : ''
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return null
}

function ms(iso: string | undefined) {
  const t = Date.parse(iso ?? '')
  return Number.isFinite(t) ? t : null
}

/** `queue:<host|any>.<p1..p4>`, or the older `gpu:<host>`. */
export function queueOf(taskQueue: string) {
  const m = /^queue:([^.]+)\.(p[1-4])$/.exec(taskQueue)
  if (m) return { host: m[1], klass: m[2] }
  const g = /^gpu:(.+)$/.exec(taskQueue)
  return { host: g ? g[1] : taskQueue, klass: '' }
}

function recorded(job: WorkflowActivity) {
  const r = job.result
  if (!r || typeof r !== 'object') return false
  const o = r as Record<string, unknown>
  return o.completion === 'complete' || o.status === 'complete'
}

export function jobView(job: WorkflowActivity, lane: Lane, now: number, t: (s: string) => string = (s) => s): JobView {
  const input = job.input ?? {}
  const { host, klass } = queueOf(job.taskQueue)
  const started = ms(job.startedTime)
  const closed = ms(job.closedTime)
  const ago = (from: number | null) => (from === null ? '' : span(now - from))
  let detail = ''
  let flag: JobView['flag'] = null
  let at = closed ?? started ?? 0
  if (lane === 'queued') detail = started === null ? t('Waiting') : `${t('Waiting')} ${ago(started)}`
  else if (lane === 'running') detail = started === null ? t('Running') : `${t('Running')} ${ago(started)}`
  else if (lane === 'deferred') {
    const again = ms(job.notBefore)
    const why = job.lastBusyReason || t('Reason not reported')
    const when =
      again === null
        ? t('Next offer not reported')
        : again > now
          ? `${t('Offered again in')} ${span(again - now)}`
          : t('Due to be offered now')
    detail = `${why}. ${when}`
    at = again ?? started ?? 0
  } else if (lane === 'failed') detail = job.failure || t('Cause not reported')
  else {
    const code = (job.result as { exit_code?: unknown } | undefined)?.exit_code
    if (typeof code === 'number' && code !== 0) {
      flag = 'exit'
      detail = `${t('Exited with')} ${code}`
    } else if (!recorded(job)) {
      flag = 'no-result'
      detail = t('Finished with no result recorded')
    } else detail = t('Result recorded')
  }
  return { id: job.id, title: str(input.name) || str(input.benchmark) || job.activityId, host, klass, detail, flag, at }
}

export interface LaneView {
  total: number
  older: number
  rows: JobView[]
}

/** Jobs sorted into lanes: the ones to act on first at the top. */
export function lanesOf(jobs: readonly WorkflowActivity[], now: number, t?: (s: string) => string) {
  const out: Record<Lane, LaneView> = {
    queued: { total: 0, older: 0, rows: [] },
    running: { total: 0, older: 0, rows: [] },
    deferred: { total: 0, older: 0, rows: [] },
    failed: { total: 0, older: 0, rows: [] },
    done: { total: 0, older: 0, rows: [] },
  }
  for (const job of jobs) {
    const lane = laneOf(job)
    if (!lane) continue
    const row = jobView(job, lane, now, t)
    if ((lane === 'failed' || lane === 'done') && now - row.at > RECENT_MS) out[lane].older++
    else {
      out[lane].total++
      out[lane].rows.push(row)
    }
  }
  const oldest = (a: JobView, b: JobView) => a.at - b.at
  const newest = (a: JobView, b: JobView) => b.at - a.at
  out.queued.rows.sort(oldest)
  out.deferred.rows.sort(oldest)
  out.running.rows.sort(newest)
  out.failed.rows.sort(newest)
  out.done.rows.sort(newest)
  return out
}

// ── Scannable Queue Diagnostics, Filtering & Dynamic Machine Lanes ───────────

export const JOB_STATUS_FILTERS = ['all', 'running', 'queued', 'deferred', 'failed', 'completed'] as const
export type JobStatusFilter = (typeof JOB_STATUS_FILTERS)[number]

export type BackendBadge = 'CUDA' | 'METAL' | 'ROCM' | 'VULKAN' | 'CPU'

export function normalizeBackendBadge(raw: unknown): BackendBadge | null {
  const v = str(raw).toUpperCase()
  if (!v || v === 'ANY') return null
  if (v === 'CUDA' || v.startsWith('CUDA')) return 'CUDA'
  if (v === 'METAL' || v.startsWith('METAL')) return 'METAL'
  if (v === 'ROCM' || v === 'HIP') return 'ROCM'
  if (v === 'VULKAN') return 'VULKAN'
  if (v === 'CPU') return 'CPU'
  return null
}

function humanizeToken(raw: string): string {
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/i.test(raw)) {
    const words = raw.replace(/_/g, ' ').toLowerCase()
    return words.charAt(0).toUpperCase() + words.slice(1)
  }
  return raw
}

/**
 * Turns a raw `waiting_on`, `lastBusyReason`, or `failureCause` into a clean,
 * complete human-readable headline plus an optional raw diagnostic payload.
 * Never truncates mid-sentence and never dumps ugly raw JSON into the headline.
 */
export function formatDiagnosticReason(raw: string): { summary: string; rawDetail: string | null } {
  const trimmed = raw.trim()
  if (!trimmed) return { summary: '', rawDetail: null }

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>
        const headline =
          str(obj.summary) ||
          str(obj.message) ||
          str(obj.error) ||
          str(obj.cause) ||
          str(obj.reason) ||
          str(obj.detail)
        if (headline) {
          const cleanHeadline = humanizeToken(headline.split(/\r?\n/)[0]?.trim() ?? headline)
          const formattedJson = JSON.stringify(parsed, null, 2)
          return { summary: cleanHeadline, rawDetail: formattedJson }
        }
      }
      return { summary: 'Structured diagnostic payload reported', rawDetail: JSON.stringify(parsed, null, 2) }
    } catch {
      // Fall through to plain-text parsing if malformed JSON.
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const firstLine = lines[0] ?? trimmed
  const sentenceMatch = /^(.+?[.!?])(?:\s+|$)/.exec(firstLine)
  const firstSentence = sentenceMatch ? sentenceMatch[1]! : firstLine
  const summary = humanizeToken(firstSentence)
  const hasMore = lines.length > 1 || firstSentence.length < firstLine.length || summary !== trimmed
  return { summary, rawDetail: hasMore ? trimmed : null }
}

export interface DiagnosticBanner {
  tone: 'warn' | 'bad'
  summary: string
  rawDetail: string | null
}

export interface JobDiagnostics {
  id: string
  activityId: string
  runId: string
  title: string
  phase: Phase
  lane: Lane | null
  statusLabel: string
  host: string
  klass: string
  taskQueue: string
  workerIdentity: string
  backend: BackendBadge | null
  studyId: string
  hypothesisId: string
  benchmark: string
  minMemoryGb: number | null
  maxComputeSeconds: number | null
  command: string
  attempt: number
  deferCount: number
  waitingOn: string
  ageMs: number | null
  heartbeatAgeMs: number | null
  notBeforeMs: number | null
  flag: JobView['flag']
  banner: DiagnosticBanner | null
  sortAt: number
}

export function jobDiagnostics(
  job: WorkflowActivity,
  now: number,
  t: (s: string) => string = (s) => s,
): JobDiagnostics {
  const input = job.input ?? {}
  const p = phase(job)
  const lane = laneOf(job)
  const { host, klass } = queueOf(job.taskQueue)
  const scheduled = ms(job.scheduledTime)
  const started = ms(job.startedTime)
  const closed = ms(job.closedTime)
  const heartbeat = ms(job.heartbeat)
  const notBefore = ms(job.notBefore)

  const ageMs =
    p === 'running' || p === 'queued' || p === 'deferred'
      ? started !== null
        ? Math.max(0, now - started)
        : scheduled !== null
          ? Math.max(0, now - scheduled)
          : null
      : job.durationMs != null && Number.isFinite(job.durationMs)
        ? Math.max(0, job.durationMs)
        : closed !== null
          ? Math.max(0, now - closed)
          : null

  const heartbeatAgeMs = heartbeat !== null ? Math.max(0, now - heartbeat) : null
  const waitingOn = str(input.waiting_on) || str(job.lastBusyReason)
  const backend = normalizeBackendBadge(input.required_backend ?? input.backend)

  let flag: JobView['flag'] = null
  if (p === 'completed') {
    const code = (job.result as { exit_code?: unknown } | undefined)?.exit_code
    if (typeof code === 'number' && code !== 0) flag = 'exit'
    else if (!recorded(job)) flag = 'no-result'
  }

  let banner: DiagnosticBanner | null = null
  if (job.failure) {
    const formatted = formatDiagnosticReason(job.failure)
    banner = {
      tone: 'bad',
      summary: formatted.summary || t('Cause not reported'),
      rawDetail: formatted.rawDetail,
    }
  } else if (waitingOn || p === 'deferred') {
    const rawReason = waitingOn || t('Reason not reported')
    const formatted = formatDiagnosticReason(rawReason)
    const offerNote =
      notBefore === null
        ? ''
        : notBefore > now
          ? ` · ${t('Offered again in')} ${span(notBefore - now)}`
          : ` · ${t('Due to be offered now')}`
    banner = {
      tone: 'warn',
      summary: `${formatted.summary}${offerNote}`,
      rawDetail: formatted.rawDetail,
    }
  } else if (flag === 'exit') {
    const code = (job.result as { exit_code?: unknown } | undefined)?.exit_code
    banner = { tone: 'bad', summary: `${t('Exited with')} ${String(code)}`, rawDetail: null }
  } else if (flag === 'no-result') {
    banner = { tone: 'warn', summary: t('Finished with no result recorded'), rawDetail: null }
  }

  const rawStatus = job.status.toUpperCase().replace(/^ACTIVITY_TASK_STATE_/, '') || 'UNKNOWN'
  const statusLabel =
    p === 'running'
      ? t('Running')
      : p === 'queued'
        ? t('Queued')
        : p === 'deferred'
          ? t('Waiting / Blocked')
          : p === 'failed'
            ? t('Failed')
            : p === 'completed'
              ? t('Completed')
              : rawStatus

  return {
    id: job.id,
    activityId: job.activityId,
    runId: job.runId,
    title: str(input.name) || str(input.benchmark) || str(input.study_id) || str(input.study) || job.activityId,
    phase: p,
    lane,
    statusLabel,
    host,
    klass,
    taskQueue: job.taskQueue,
    workerIdentity: str(job.workerIdentity),
    backend,
    studyId: str(input.study_id) || str(input.study),
    hypothesisId: str(input.hypothesis_id),
    benchmark: str(input.benchmark),
    minMemoryGb: num(input.min_memory_gb ?? input.memory_gb),
    maxComputeSeconds: num(input.max_compute_seconds),
    command: str(input.command),
    attempt: job.attempt,
    deferCount: job.deferCount,
    waitingOn,
    ageMs,
    heartbeatAgeMs,
    notBeforeMs: notBefore,
    flag,
    banner,
    sortAt: closed ?? started ?? scheduled ?? 0,
  }
}

/** Present the shared runs queue cleanly in UI copy while keeping the wire namespace intact. */
export function formatQueueLabel(queue: string): string {
  const clean = queue.trim()
  return !clean || clean.toLowerCase() === 'gpu-jobs' ? 'runs' : clean
}

export function machineKeyOfJob(job: WorkflowActivity): string {
  if (job.workerIdentity?.trim()) return job.workerIdentity.trim()
  const { host } = queueOf(job.taskQueue)
  return host || job.taskQueue || 'unassigned'
}

export interface MachineLaneSummary {
  key: string
  label: string
  running: number
  queued: number
  deferred: number
  failed: number
  completed: number
  total: number
}

/**
 * Dynamically derives machine / queue lanes strictly from live jobs and live
 * workers. Never hardcodes hostnames.
 */
export function deriveMachineLanes(
  jobs: readonly WorkflowActivity[],
  workers: readonly FleetWorker[] = [],
): MachineLaneSummary[] {
  const byKey = new Map<string, MachineLaneSummary>()
  const ensure = (key: string): MachineLaneSummary => {
    const clean = key.trim()
    let entry = byKey.get(clean)
    if (!entry) {
      entry = { key: clean, label: formatQueueLabel(clean), running: 0, queued: 0, deferred: 0, failed: 0, completed: 0, total: 0 }
      byKey.set(clean, entry)
    }
    return entry
  }

  for (const w of workers) {
    if (w.hostname?.trim()) ensure(w.hostname)
  }

  for (const job of jobs) {
    const key = machineKeyOfJob(job)
    const entry = ensure(key)
    const p = phase(job)
    entry.total++
    if (p === 'running') entry.running++
    else if (p === 'queued') entry.queued++
    else if (p === 'deferred') entry.deferred++
    else if (p === 'failed') entry.failed++
    else if (p === 'completed') entry.completed++
  }

  return [...byKey.values()].sort((a, b) => {
    const activeA = a.running + a.queued + a.deferred
    const activeB = b.running + b.queued + b.deferred
    if (activeB !== activeA) return activeB - activeA
    if (b.total !== a.total) return b.total - a.total
    return a.label.localeCompare(b.label)
  })
}

export function filterJobs(
  jobs: readonly WorkflowActivity[],
  opts: {
    status?: JobStatusFilter
    query?: string
    machine?: string
    now: number
  },
): JobDiagnostics[] {
  const status = opts.status ?? 'all'
  const machine = (opts.machine ?? 'all').trim()
  const needle = (opts.query ?? '').trim().toLowerCase()

  const rows: JobDiagnostics[] = []
  for (const job of jobs) {
    const diag = jobDiagnostics(job, opts.now)
    if (status !== 'all' && diag.phase !== status) continue
    if (machine && machine !== 'all') {
      const mKey = machineKeyOfJob(job)
      if (mKey !== machine && diag.host !== machine && diag.taskQueue !== machine) continue
    }
    if (needle) {
      const haystack = [
        diag.activityId,
        diag.id,
        diag.title,
        diag.studyId,
        diag.hypothesisId,
        diag.benchmark,
        diag.command,
        diag.taskQueue,
        diag.host,
        diag.workerIdentity,
        diag.backend ?? '',
        diag.waitingOn,
        job.failure ?? '',
        job.activityType,
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(needle)) continue
    }
    rows.push(diag)
  }

  const rank: Record<Phase, number> = { running: 0, deferred: 1, queued: 2, failed: 3, completed: 4, other: 5 }
  return rows.sort((a, b) => {
    if (rank[a.phase] !== rank[b.phase]) return rank[a.phase] - rank[b.phase]
    return b.sortAt - a.sortAt
  })
}

export type TargetValidationResult =
  | { ok: true; targets: string[] }
  | { ok: false; error: string }

/**
 * Validates dispatch targets strictly against live linked machines so jobs are
 * never routed to dead or unregistered host queues.
 */
export function validateDispatchTargets(
  rawTargets: readonly string[],
  machines: readonly LinkedMachine[],
  deviceJob: boolean,
): TargetValidationResult {
  const cleaned = rawTargets.map((s) => s.trim()).filter(Boolean)
  if (cleaned.length === 0) {
    return { ok: false, error: 'Select a live target worker or the shared runs queue.' }
  }

  if (deviceJob) {
    if (cleaned.length !== 1) {
      return { ok: false, error: 'Select one online hanzod.run worker with a unique hostname matching its ID.' }
    }
    const target = cleaned[0]!
    const matches = machines.filter((m) => m.id === target && m.online && m.capabilities.includes('hanzod.run'))
    const node = matches[0]
    if (
      !node ||
      !node.hostname ||
      matches.length !== 1 ||
      node.hostname !== node.id ||
      machines.some((m) => m !== node && m.online && m.hostname === node.hostname)
    ) {
      return { ok: false, error: 'Select one online hanzod.run worker with a unique hostname matching its ID.' }
    }
    return { ok: true, targets: [node.id] }
  }

  const dead: string[] = []
  const offline: string[] = []
  for (const raw of cleaned) {
    const lower = raw.toLowerCase()
    if (lower === 'any' || lower === 'gpu-jobs' || lower === 'runs') continue
    const host = raw.replace(/^gpu:/, '')
    const match = machines.find((m) => m.id === host || m.hostname === host || m.task_queue === raw)
    if (!match) dead.push(raw)
    else if (!match.online) offline.push(match.id)
  }

  if (dead.length > 0) {
    return {
      ok: false,
      error: `Unknown target queue (${dead.join(', ')}). Pick an active worker from the live fleet or use the shared runs queue.`,
    }
  }
  if (offline.length > 0) {
    return {
      ok: false,
      error: `Selected worker is offline (${offline.join(', ')}). Choose an online worker or route to any (runs).`,
    }
  }
  return { ok: true, targets: cleaned }
}
