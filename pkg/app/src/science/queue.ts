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
