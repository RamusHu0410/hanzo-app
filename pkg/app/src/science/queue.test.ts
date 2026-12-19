import { expect, test } from 'vitest'
import { phase, queueSnapshot, workerThreshold, activeCount, runStats } from './queue'
import type { ScheduleRecord, WorkflowActivity, RunRecord } from './types'

test('queue distinguishes blocked jobs from running work', () => {
  const jobs = ['STARTED','SCHEDULED','PENDING','UNKNOWN','FAILED','COMPLETED']
    .map((status,i) => ({status,deferCount:i===2 ? 1 : 0} as WorkflowActivity))
  expect(phase({...jobs[1],lastBusyReason:'production'})).toBe('deferred')
  const entries = [1,3,2].map(i => ({paused:i===1,nextActionTime:new Date(i*1000).toISOString()} as ScheduleRecord))
  expect(queueSnapshot(jobs,entries)).toEqual({enabled:2,next:entries[2],
    counts:{running:1,queued:1,deferred:1,failed:1,other:1,completed:1}})
  expect(activeCount(0,[1,3])).toBe(0)
  expect(activeCount(undefined,[1,3])).toBe(3)
})
test('invalid thresholds never increase idle limit', () => {
  expect(['', '0','5','101','NaN'].map(workerThreshold)).toEqual([null,null,5,null,null])
})
test('hide incomplete scores, retain measured zero', () => {
  const r = {completion:'complete',questions:30,answered:29,measures:[
    {metric:'pass_at_1_pct',value:100},{metric:'mean_tool_calls',value:0}]} as RunRecord
  expect(runStats(r).score).toBeUndefined()
  expect(runStats(r).steps).toBe(0)
  expect(runStats({...r,answered:30}).score).toBe(100)
})
