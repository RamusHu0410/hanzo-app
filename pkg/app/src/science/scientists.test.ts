import { expect, test } from 'vitest'
import { board, studyOf } from './board'
import { artifactsByRun, evidenceOf, proposerOfRun, scientist, scoreboard } from './scientists'
import type { ArtifactRecord, ClaimRecord, HypothesisRecord, RunRecord, StudyRecord } from './types'

const by = (agent: string, model = 'unknown') => JSON.stringify({ schema: 'scientist/v1', agent_id: agent, model })
const run = (o: Partial<RunRecord>): RunRecord => ({
  id: 'r', benchmark: 'b', completion: 'complete', questions: 10, answered: 10, commit: 'abc123',
  measures: [{ category: 'all', metric: 'pass_rate_pct', value: 80, lo: 70, hi: 90, n: 10, of: 10 }], ...o,
})
const art = (run_id: string, kind: string, media_type?: string): ArtifactRecord => ({ sha256: run_id + kind, kind, run_id, media_type })

test('who filed a run: agent and model, plain name, or unattributed', () => {
  expect(proposerOfRun(by('claude-code', 'fable-5.2'))).toBe('claude-code/fable-5.2')
  expect(proposerOfRun(by('codex'))).toBe('codex')
  expect(proposerOfRun('dgx')).toBe('dgx')
  expect(proposerOfRun('')).toBe('unattributed')
  expect(proposerOfRun(undefined)).toBe('unattributed')
  expect(proposerOfRun('{broken')).toBe('{broken')
  expect(scientist('did:hanzo:claude-code/fable-5.2')).toBe('claude-code/fable-5.2')
})

test('full evidence needs build, sample size, score and a per-item artifact', () => {
  const items = [art('r', 'evidence')]
  expect(evidenceOf(run({}), items)).toMatchObject({ full: true, missing: [] })
  expect(evidenceOf(run({}), [art('r', 'report')]).missing).toEqual(['items'])
  expect(evidenceOf(run({}), [art('r', 'report', 'application/x-ndjson')]).full).toBe(true)
  expect(evidenceOf(run({ commit: '' }), items).missing).toEqual(['build'])
  expect(evidenceOf(run({ questions: null, answered: 0, measures: [{ category: '', metric: 'm', value: 1, lo: null, hi: null, n: null, of: null }] }), items).missing).toEqual(['n'])
  expect(evidenceOf(run({ answered: 9 }), items).missing).toEqual(['score'])
  expect(evidenceOf(run({ measures: [] }), items).missing).toEqual(['score'])
})

test('scoreboard counts filings per scientist and confirms only replicated claims', () => {
  const runs = [
    run({ id: 'a', by: by('claude-code', 'fable-5.2') }),
    run({ id: 'b', by: by('claude-code', 'fable-5.2'), commit: '' }),
    run({ id: 'c' }),
    run({ id: 'gone', revision: 'retracted', by: by('codex') }),
  ]
  const hyp = [{ proposer: 'did:hanzo:claude-code/fable-5.2' }, { proposer: 'did:hanzo:claude-code/fable-5.2' }] as HypothesisRecord[]
  const claims = [
    { proposer: 'did:hanzo:claude-code/fable-5.2', replicated: true, status: 'replicated' },
    { proposer: 'did:hanzo:claude-code/fable-5.2', replicated: false, status: 'unreplicated' },
  ] as ClaimRecord[]
  const rows = scoreboard(runs, hyp, claims, artifactsByRun([art('a', 'result'), art('b', 'result'), art('c', 'result')]))
  expect(rows).toEqual([
    { name: 'claude-code/fable-5.2', hypotheses: 2, runs: 2, full: 1, partial: 1, confirmed: 1 },
    { name: 'unattributed', hypotheses: 0, runs: 1, full: 1, partial: 0, confirmed: 0 },
  ])
})

const studies = [{ id: 'zen7-fable-edit-field' }, { id: 'zen.aime' }] as StudyRecord[]
const hyp = (id: string, statement: string, registeredAt: string) => ({ id, statement, registeredAt, proposer: 'p', nullHypothesis: '', seq: 1 }) as HypothesisRecord

test('the study a statement names is found, dots in the id included', () => {
  expect(studyOf('Study zen7-fable-edit-field. S1 paired.', studies)).toBe('zen7-fable-edit-field')
  expect(studyOf('Study zen.aime. Claim.', studies)).toBe('zen.aime')
  expect(studyOf('Study unknown-one. Claim.', studies)).toBeNull()
  expect(studyOf('No study named here.', studies)).toBeNull()
})

test('a hypothesis is registered, running, or carries its verdict; newest first', () => {
  const hs = [
    hyp('h1', 'Study zen7-fable-edit-field. A', '2026-12-19T08:00:00Z'),
    hyp('h2', 'Study zen.aime. B', '2026-12-19T09:00:00Z'),
    hyp('h3', 'Unlinked.', '2026-12-19T07:00:00Z'),
    hyp('h4', 'Verdict.', '2026-12-19T06:00:00Z'),
    hyp('h5', 'Refuted.', '2026-12-19T05:00:00Z'),
  ]
  const exps = [
    { meta: { hypothesis_id: 'h4', verdict: 'proven' } },
    { meta: { hypothesis_id: 'h5', verdict: 'refuted' } },
  ] as never[]
  const rows = board(hs, studies, [run({ study: 'zen.aime' })], exps, [])
  expect(rows.map((r) => [r.hypothesis.id, r.stage])).toEqual([
    ['h2', 'running'], ['h1', 'registered'], ['h3', 'registered'], ['h4', 'supported'], ['h5', 'not_supported'],
  ])
  expect(rows[0]).toMatchObject({ study: 'zen.aime', runs: 1 })
})

test('a matching run ID in another project does not supply evidence', () => {
  const separate = { ...art('r', 'evidence'), project: 'peer' }
  expect(evidenceOf(run({ project: 'team' }), [separate]).items).toBe(false)
  expect(evidenceOf(run({ project: 'peer' }), [separate]).items).toBe(true)
  expect(evidenceOf(run({ project: 'peer', id: 's' }), [separate]).items).toBe(false)
})
