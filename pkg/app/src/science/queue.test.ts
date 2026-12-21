import { expect, test } from 'vitest'
import {
  activeCount,
  deriveMachineLanes,
  filterJobs,
  formatDiagnosticReason,
  formatQueueLabel,
  isCancelablePhase,
  jobDiagnostics,
  phase,
  queueSnapshot,
  runStats,
  validateDispatchTargets,
  workerThreshold,
} from './queue'
import type { FleetWorker, LinkedMachine, RunRecord, ScheduleRecord, WorkflowActivity } from './types'

const NOW = Date.parse('2026-12-20T12:00:00Z')
const isoAgo = (sec: number) => new Date(NOW - sec * 1000).toISOString()

function makeJob(overrides: Partial<WorkflowActivity> = {}): WorkflowActivity {
  return {
    id: 'job-1',
    activityId: 'job-1',
    runId: 'run-1',
    activityType: 'research.bench',
    taskQueue: 'gpu-jobs',
    status: 'ACTIVITY_TASK_STATE_SCHEDULED',
    attempt: 1,
    deferCount: 0,
    lastBusyReason: '',
    workerIdentity: '',
    ...overrides,
  }
}

test('queue distinguishes blocked jobs from running work', () => {
  const jobs = ['STARTED', 'SCHEDULED', 'PENDING', 'UNKNOWN', 'FAILED', 'COMPLETED'].map(
    (status, i) => ({ status, deferCount: i === 2 ? 1 : 0 }) as WorkflowActivity,
  )
  expect(phase({ ...jobs[1], lastBusyReason: 'production' })).toBe('deferred')
  const entries = [1, 3, 2].map(
    (i) => ({ paused: i === 1, nextActionTime: new Date(i * 1000).toISOString() }) as ScheduleRecord,
  )
  expect(queueSnapshot(jobs, entries)).toEqual({
    enabled: 2,
    next: entries[2],
    counts: { running: 1, queued: 1, deferred: 1, failed: 1, other: 1, completed: 1 },
  })
  expect(activeCount(0, [1, 3])).toBe(0)
  expect(activeCount(undefined, [1, 3])).toBe(3)
  expect(isCancelablePhase('running')).toBe(true)
  expect(isCancelablePhase('queued')).toBe(true)
  expect(isCancelablePhase('deferred')).toBe(true)
  expect(isCancelablePhase('failed')).toBe(false)
  expect(isCancelablePhase('completed')).toBe(false)
})

test('invalid thresholds never increase idle limit', () => {
  expect(['', '0', '5', '101', 'NaN'].map(workerThreshold)).toEqual([null, null, 5, null, null])
})

test('hide incomplete scores, retain measured zero', () => {
  const r = {
    completion: 'complete',
    questions: 30,
    answered: 29,
    measures: [
      { metric: 'pass_at_1_pct', value: 100 },
      { metric: 'mean_tool_calls', value: 0 },
    ],
  } as RunRecord
  expect(runStats(r).score).toBeUndefined()
  expect(runStats(r).steps).toBe(0)
  expect(runStats({ ...r, answered: 30 }).score).toBe(100)
})

test('formatDiagnosticReason cleans JSON, snake_case, and multiline errors without mid-sentence truncation', () => {
  expect(formatDiagnosticReason('local_gpu_lock_held')).toEqual({
    summary: 'Local gpu lock held',
    rawDetail: 'local_gpu_lock_held',
  })

  const jsonErr = JSON.stringify({ error: 'CUDA out of memory', code: 2, device: 0 })
  const parsed = formatDiagnosticReason(jsonErr)
  expect(parsed.summary).toBe('CUDA out of memory')
  expect(parsed.rawDetail).toContain('"device": 0')

  const multiline = 'Process exited with status 137. Memory cgroup limit exceeded.\nTraceback (most recent call last):\n  line 42'
  const multi = formatDiagnosticReason(multiline)
  expect(multi.summary).toBe('Process exited with status 137.')
  expect(multi.rawDetail).toBe(multiline)
})

test('jobDiagnostics extracts inspection fields, backend badge, heartbeat age, and banners cleanly', () => {
  const act = makeJob({
    id: 'job-inspect-1',
    activityId: 'job-inspect-1',
    status: 'ACTIVITY_TASK_STATE_STARTED',
    taskQueue: 'queue:node-a.p2',
    workerIdentity: 'node-a',
    attempt: 2,
    startedTime: isoAgo(180),
    heartbeat: isoAgo(12),
    input: {
      study_id: 'study-decode',
      hypothesis_id: 'hyp-04',
      required_backend: 'cuda',
      min_memory_gb: 64,
      max_compute_seconds: 1200,
      command: 'python3 eval.py --split test',
    },
  })
  const diag = jobDiagnostics(act, NOW)
  expect(diag.backend).toBe('CUDA')
  expect(diag.studyId).toBe('study-decode')
  expect(diag.hypothesisId).toBe('hyp-04')
  expect(diag.minMemoryGb).toBe(64)
  expect(diag.maxComputeSeconds).toBe(1200)
  expect(diag.command).toBe('python3 eval.py --split test')
  expect(diag.ageMs).toBe(180_000)
  expect(diag.heartbeatAgeMs).toBe(12_000)
  expect(diag.banner).toBeNull()

  const blocked = makeJob({
    id: 'job-blocked',
    activityId: 'job-blocked',
    status: 'ACTIVITY_TASK_STATE_SCHEDULED',
    deferCount: 3,
    lastBusyReason: 'gpu_utilization_high',
    notBefore: isoAgo(-120),
  })
  const bDiag = jobDiagnostics(blocked, NOW)
  expect(bDiag.phase).toBe('deferred')
  expect(bDiag.banner?.tone).toBe('warn')
  expect(bDiag.banner?.summary).toBe('Gpu utilization high · Offered again in 2m')
  expect(bDiag.banner?.rawDetail).toBe('gpu_utilization_high')
})

test('filterJobs and deriveMachineLanes operate purely on live jobs and workers', () => {
  const workers: FleetWorker[] = [
    { id: 'w1', hostname: 'node-alpha', backend: 'CUDA', nvfp4: true, accelerator: 'GPU A', memoryBytes: 128 * 1024 ** 3, heartbeatMs: NOW - 5000, version: '1.0' },
    { id: 'w2', hostname: 'node-beta', backend: 'ROCm', nvfp4: false, accelerator: 'GPU B', memoryBytes: 96 * 1024 ** 3, heartbeatMs: NOW - 5000, version: '1.0' },
  ]
  const jobs = [
    makeJob({ id: 'j-run', activityId: 'j-run', status: 'ACTIVITY_TASK_STATE_STARTED', workerIdentity: 'node-alpha', taskQueue: 'gpu:node-alpha', startedTime: isoAgo(30), input: { study_id: 's-alpha', required_backend: 'CUDA', command: 'run-alpha' } }),
    makeJob({ id: 'j-fail', activityId: 'j-fail', status: 'ACTIVITY_TASK_STATE_FAILED', taskQueue: 'gpu:node-beta', closedTime: isoAgo(10), failure: 'exit 1', input: { required_backend: 'ROCM', command: 'run-beta' } }),
    makeJob({ id: 'j-q', activityId: 'j-q', status: 'ACTIVITY_TASK_STATE_SCHEDULED', taskQueue: 'gpu-jobs', scheduledTime: isoAgo(5), input: { command: 'run-shared' } }),
  ]

  const machineLanes = deriveMachineLanes(jobs, workers)
  expect(machineLanes.map((l) => l.key)).toEqual(['node-alpha', 'gpu-jobs', 'node-beta'])
  expect(machineLanes.map((l) => l.label)).toEqual(['node-alpha', 'runs', 'node-beta'])
  expect(formatQueueLabel('gpu-jobs')).toBe('runs')
  expect(formatQueueLabel('gpu:node-alpha')).toBe('gpu:node-alpha')
  expect(filterJobs(jobs, { status: 'running', now: NOW }).map((j) => j.activityId)).toEqual(['j-run'])
  expect(filterJobs(jobs, { machine: 'node-beta', now: NOW }).map((j) => j.activityId)).toEqual(['j-fail'])
  expect(filterJobs(jobs, { query: 's-alpha', now: NOW }).map((j) => j.activityId)).toEqual(['j-run'])
  expect(filterJobs(jobs, { query: 'rocm', now: NOW }).map((j) => j.activityId)).toEqual(['j-fail'])
})

test('validateDispatchTargets rejects dead or offline host queues and enforces hanzod.run rules', () => {
  const machines: LinkedMachine[] = [
    {
      id: 'node-live',
      hostname: 'node-live',
      status: 'online',
      online: true,
      os: 'linux',
      arch: 'aarch64',
      cpus: 20,
      memory_bytes: 0,
      memory_gb: 128,
      capacity: '',
      gpus: [],
      capabilities: ['research.bench', 'hanzod.run'],
      backends: ['CUDA'],
      task_queue: 'gpu:node-live',
      busy: false,
      busy_reason: '',
    },
    {
      id: 'node-down',
      hostname: 'node-down',
      status: 'offline',
      online: false,
      os: 'linux',
      arch: 'x86_64',
      cpus: 16,
      memory_bytes: 0,
      memory_gb: 64,
      capacity: '',
      gpus: [],
      capabilities: ['research.bench'],
      backends: ['ROCM'],
      task_queue: 'gpu:node-down',
      busy: false,
      busy_reason: '',
    },
  ]

  expect(validateDispatchTargets(['any'], machines, false)).toEqual({ ok: true, targets: ['any'] })
  expect(validateDispatchTargets(['runs'], machines, false)).toEqual({ ok: true, targets: ['runs'] })
  expect(validateDispatchTargets(['node-live'], machines, false)).toEqual({ ok: true, targets: ['node-live'] })
  const ghostRes = validateDispatchTargets(['ghost-host'], machines, false)
  expect(ghostRes.ok).toBe(false)
  expect(ghostRes.ok === false ? ghostRes.error : '').toContain('runs')
  expect(ghostRes.ok === false ? ghostRes.error : '').not.toContain('gpu-jobs')
  const downRes = validateDispatchTargets(['node-down'], machines, false)
  expect(downRes.ok).toBe(false)
  expect(downRes.ok === false ? downRes.error : '').toContain('runs')
  expect(downRes.ok === false ? downRes.error : '').not.toContain('gpu-jobs')
  expect(validateDispatchTargets(['node-live'], machines, true)).toEqual({ ok: true, targets: ['node-live'] })
  expect(validateDispatchTargets(['any'], machines, true).ok).toBe(false)
})
