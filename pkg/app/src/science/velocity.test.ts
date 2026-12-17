import { describe, expect, test } from 'vitest'
import { researchVelocity } from './velocity'
import type { ExperimentRecord } from './types'
const row = (id: string, patch: Partial<ExperimentRecord> = {}): ExperimentRecord => ({
  id, project:'example', canonical:true, revision:'original', status:'complete', visibility:'private', trainable:false,
  publishable:false, kind:'experiment', subject:'example', task:'test', metric:'accuracy', value:0, n:10, n_total:10,
  cost_usd:0, meta:{verdict:'inconclusive'}, git_sha:'', git_branch:'', git_dirty:false, lib_versions:{}, ts:1700000000, ...patch,
})
describe('researchVelocity', () => {
  test('counts supported and refuted records equally; separates screening and unfinished records', () => {
    const result = researchVelocity([
      row('a', {meta:{verdict:'proven'}}), row('b',{meta:{verdict:'refuted'}}),
      row('c',{meta:{verdict:'proven',stage:'screening'}}), row('d'), row('e',{status:'running'}),
    ])
    expect(result.outcomes).toEqual({supported:1,refuted:1,promising:1,unresolved:1,unfinished:1})
    expect(result.resolved).toBe(2)
    expect(result.days).toEqual([{day:'2023-11-14',count:5}])
  })
  test('excludes retracted, historical and noncanonical rows; deduplicates by project and id', () => {
    const result = researchVelocity([row('a',{seq:1}),row('a',{seq:2,meta:{verdict:'refuted'}}),row('a',{project:'other'}),
      row('b',{revision:'retracted'}),row('c',{meta:{historical:true}}),row('d',{canonical:false}),row('e',{ts:0})])
    expect(result.total).toBe(3)
    expect(result.outcomes.refuted).toBe(1)
    expect(result.days[0]?.count).toBe(2)
  })
  test('empty records do not invent a trend', () => {
    expect(researchVelocity([])).toMatchObject({total:0,resolved:0,days:[]})
  })
})
