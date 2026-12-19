import type { WorkflowActivity, ScheduleRecord, RunRecord } from './types'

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

export function queueSnapshot(jobs: readonly WorkflowActivity[], schedules: readonly ScheduleRecord[]) {
  const counts: Record<Phase, number> = {running:0,queued:0,deferred:0,failed:0,completed:0,other:0}
  for (const job of jobs) counts[phase(job)]++
  const active = schedules.filter(s => !s.paused)
  const next = active.filter(s => s.nextActionTime && Number.isFinite(Date.parse(s.nextActionTime)))
    .sort((a,b) => Date.parse(a.nextActionTime!) - Date.parse(b.nextActionTime!))[0]
  return {counts, next, enabled:active.length}
}

export function activeCount(reported: unknown, observed: number[]) {
  // These counters can describe the same run. Use a lower bound if the
  // authoritative counter is absent, and preserve an explicit server zero.
  return typeof reported === 'number' && Number.isFinite(reported) && reported >= 0
    ? reported : Math.max(0,...observed)
}

export function workerThreshold(input: string) {
  const pct = Number(input)
  return Number.isFinite(pct) && pct >= 1 && pct <= 100 ? pct : null
}

export function runStats(run: RunRecord) {
  const get = (...keys: string[]) => run.measures?.find(m => keys.includes(m.metric) && Number.isFinite(m.value))
  const score = get('pass_at_1_pct','pass_rate_pct','accuracy_pct')
  const steps = get('mean_shell_turns','mean_tool_calls','avg_steps')
  const peak = get('peak_mem_gb','peak_memory_gb','peak_vram_gb')
  const complete = run.completion === 'complete' && (!run.questions || run.answered === run.questions)
  return {score:complete ? score?.value : undefined, steps:steps?.value, peak:peak?.value, complete}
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
  return typeof v === 'string' ? v : ''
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
    const when = again === null ? t('Next offer not reported') : again > now ? `${t('Offered again in')} ${span(again - now)}` : t('Due to be offered now')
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
    queued: { total: 0, older: 0, rows: [] }, running: { total: 0, older: 0, rows: [] },
    deferred: { total: 0, older: 0, rows: [] }, failed: { total: 0, older: 0, rows: [] }, done: { total: 0, older: 0, rows: [] },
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
