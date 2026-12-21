import { expect, test } from 'vitest'
import { backendOf, fleetRows, fleetWorker } from './fleet'
import { lanesOf, span } from './queue'
import type { WorkflowActivity } from './types'

const NOW = Date.parse('2026-12-19T08:45:00Z')
const iso = (secondsAgo: number) => new Date(NOW - secondsAgo * 1000).toISOString()

const worker = (hostname: string, beatAgo: number | null, arch?: string): WorkflowActivity => ({
  id: hostname, activityId: hostname, runId: hostname, activityType: 'fleet.worker', taskQueue: 'fleet',
  status: 'ACTIVITY_TASK_STATE_STARTED', attempt: 1, deferCount: 0, lastBusyReason: '', workerIdentity: '',
  heartbeat: beatAgo === null ? undefined : iso(beatAgo),
  input: { hostname, memory: 130660753408, gpus: arch ? [{ arch, name: 'GPU', memoryTotal: '124607 MiB' }] : [] },
})

const job = (o: Partial<WorkflowActivity>): WorkflowActivity => ({
  id: 'j', activityId: 'j', runId: 'j', activityType: 'hanzod.run', taskQueue: 'queue:dgx.p2',
  status: 'ACTIVITY_TASK_STATE_SCHEDULED', attempt: 1, deferCount: 0, lastBusyReason: '', workerIdentity: '', ...o,
})

test('backend names the first accelerator; Blackwell CUDA carries NVFP4', () => {
  expect(backendOf([{ arch: 'sm_121' }])).toMatchObject({ backend: 'CUDA', nvfp4: true })
  expect(backendOf([{ arch: 'sm_90' }])).toMatchObject({ backend: 'CUDA', nvfp4: false })
  expect(backendOf([{ arch: 'gfx1151' }]).backend).toBe('ROCm')
  expect(backendOf([{ arch: 'metal' }]).backend).toBe('Metal')
  expect(backendOf([{ arch: 'metal3', name: 'Apple M3 Ultra 76-Core GPU' }]).backend).toBe('Metal')
  expect(backendOf([]).backend).toBe('CPU')
})

test('only workers heard from within two minutes are live; the rest are offline, newest first', () => {
  const workers = [worker('old', 86_400 * 20, 'metal'), worker('dgx', 20, 'sm_121'), worker('late', 130), worker('quiet', null)].map(fleetWorker)
  const { live, offline } = fleetRows(workers, [], NOW)
  expect(live.map((r) => r.worker.hostname)).toEqual(['dgx'])
  expect(offline.map((r) => r.worker.hostname)).toEqual(['late', 'old', 'quiet'])
  expect(live[0].worker.memoryBytes).toBe(130660753408)
})

test('a worker holds the running job whose identity is its host', () => {
  const running = job({ status: 'ACTIVITY_TASK_STATE_STARTED', workerIdentity: 'dgx', activityId: 'train' })
  const { live } = fleetRows([fleetWorker(worker('dgx', 5, 'sm_121')), fleetWorker(worker('evo', 5, 'gfx1151'))], [running], NOW)
  expect(live.find((r) => r.worker.hostname === 'dgx')?.job?.activityId).toBe('train')
  expect(live.find((r) => r.worker.hostname === 'evo')?.job).toBeNull()
})

test('a held-back job is Deferred with its reason and next offer, never Running', () => {
  const v = lanesOf([
    job({ id: 'a', lastBusyReason: 'gpu busy: production', notBefore: iso(-600), startedTime: iso(900) }),
    job({ id: 'b', lastBusyReason: 'gpu busy', startedTime: iso(900) }),
    job({ id: 'c', deferCount: 2, notBefore: iso(30), startedTime: iso(900) }),
    job({ id: 'd', startedTime: iso(120) }),
  ], NOW)
  expect(v.running.total).toBe(0)
  expect(v.queued.rows.map((r) => r.id)).toEqual(['d'])
  expect(v.deferred.rows.find((r) => r.id === 'a')?.detail).toBe('gpu busy: production. Offered again in 10m')
  expect(v.deferred.rows.find((r) => r.id === 'b')?.detail).toBe('gpu busy. Next offer not reported')
  expect(v.deferred.rows.find((r) => r.id === 'c')?.detail).toBe('Reason not reported. Due to be offered now')
})

test('Done without a result, or with a non-zero exit, is flagged; old closures are counted apart', () => {
  const done = (id: string, result: unknown, closedAgo = 60) =>
    job({ id, status: 'ACTIVITY_TASK_STATE_COMPLETED', closedTime: iso(closedAgo), result })
  const v = lanesOf([
    done('ok', { completion: 'complete', exit_code: 0 }),
    done('empty', undefined),
    done('bad', { completion: 'complete', exit_code: 2 }),
    done('old', { completion: 'complete' }, 3 * 86_400),
    job({ id: 'f', status: 'ACTIVITY_TASK_STATE_FAILED', closedTime: iso(60) }),
    job({ id: 'x', status: 'ACTIVITY_TASK_STATE_CANCELED', closedTime: iso(60) }),
  ], NOW)
  const flag = Object.fromEntries(v.done.rows.map((r) => [r.id, r.flag]))
  expect(flag).toEqual({ ok: null, empty: 'no-result', bad: 'exit' })
  expect(v.done.older).toBe(1)
  expect(v.failed.rows[0].detail).toBe('Cause not reported')
  expect(v.failed.total + v.done.total + v.queued.total + v.running.total + v.deferred.total).toBe(4)
})

test('span picks the largest whole unit', () => {
  expect([5_000, 200_000, 7_200_000, 3 * 86_400_000].map(span)).toEqual(['5s', '3m', '2h', '3d'])
})
