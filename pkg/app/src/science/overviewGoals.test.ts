import { describe, expect, test, vi } from 'vitest'

vi.mock('@hanzo/gui', () => ({ XStack: 'div', YStack: 'div', Text: 'span' }))
vi.mock('@hanzo/ui', () => ({ Button: 'button', Input: 'input', Switch: 'input', Spinner: 'span', Text: 'span' }))
vi.mock('@hanzo/ui/product', () => ({ BarChart: 'div' }))
vi.mock('@hanzo/i18n/react', () => ({ useI18n: () => ({ t: (s: string) => s, format: { number: (n: number) => String(n) } }) }))

import { classifyRunQualification, summarizeOverviewGoals } from './OverviewTab'
import { deriveBenchmarkDeltas, wilsonIntervalPct } from './BenchmarkDeltaPanel'
import type {
  ExperimentRecord,
  HypothesisRecord,
  ResearchSummaryData,
  RunRecord,
  StudyRecord,
  WorkflowActivity,
} from './types'

const emptySummary: ResearchSummaryData = {
  activeRuns: 0,
  totalExperiments: 0,
  retainedExperiments: 0,
  totalStudies: 0,
  totalBenchmarks: 0,
  totalRuns: 0,
  qualifiedWins: 0,
  promisingLeads: 0,
  inconclusiveCount: 0,
  refutedCount: 0,
  totalCostUsd: 0,
  totalGpuHours: 0,
  onlineMachines: 0,
  busyMachines: 0,
  totalGpus: 0,
}

const makeExp = (id: string, patch: Partial<ExperimentRecord> = {}): ExperimentRecord => ({
  project: 'default',
  id,
  revision: 'original',
  status: 'complete',
  canonical: true,
  visibility: 'private',
  trainable: false,
  publishable: false,
  kind: 'benchmark',
  subject: 'zen-model',
  task: 'eval',
  metric: 'accuracy_pct',
  value: 50,
  n: 100,
  n_total: 100,
  cost_usd: 0,
  meta: {},
  git_sha: 'deadbeef',
  git_branch: 'main',
  git_dirty: false,
  lib_versions: {},
  ts: 1796000000,
  ...patch,
})

describe('summarizeOverviewGoals', () => {
  test('returns honest empty zeros and null dataset rows when backend has no records', () => {
    const out = summarizeOverviewGoals({
      summary: emptySummary,
      experiments: [],
      runs: [],
      studies: [],
      hypotheses: [],
    })
    expect(out.studies).toEqual({ total: 0, withRuns: 0, withFindings: 0, programsCount: 0 })
    expect(out.hypotheses).toEqual({ total: 0, evidenced: 0, open: 0, supported: 0, refuted: 0 })
    expect(out.runs).toMatchObject({ total: 0, verified: 0, candidateConsistent: 0, exploratory: 0, retracted: 0 })
    expect(out.datasets).toEqual({ recordCount: 0, totalDecontaminatedRows: null })
  })

  test('excludes retracted runs from verified totals and separates verified, candidate, and exploratory honestly', () => {
    const runs: RunRecord[] = [
      {
        id: 'verified-1',
        benchmark: 'gpqa',
        study: 'study-1',
        commit: 'abc1234',
        completion: 'complete',
        answered: 198,
        questions: 198,
        measures: [{ category: 'all', metric: 'accuracy', value: 0.72, n: 143, of: 198 }],
      },
      {
        id: 'candidate-1',
        benchmark: 'gpqa',
        study: 'study-1',
        completion: 'complete',
        answered: 198,
        questions: 198,
        measures: [{ category: 'all', metric: 'accuracy', value: 0.70 }],
      },
      {
        id: 'exploratory-1',
        benchmark: 'gpqa',
        study: 'study-1',
        completion: 'partial',
        answered: 20,
        questions: 198,
        measures: [{ category: 'all', metric: 'accuracy', value: 0.85, n: 17, of: 20 }],
      },
      {
        id: 'retracted-1',
        benchmark: 'gpqa',
        study: 'study-1',
        commit: 'abc1234',
        completion: 'complete',
        answered: 198,
        questions: 198,
        revision: 'retracted',
        measures: [{ category: 'all', metric: 'accuracy', value: 0.99, n: 196, of: 198 }],
      },
    ]

    expect(classifyRunQualification(runs[0]!)).toBe('verified')
    expect(classifyRunQualification(runs[1]!)).toBe('candidate')
    expect(classifyRunQualification(runs[2]!)).toBe('exploratory')

    const studies: StudyRecord[] = [
      {
        project: 'default',
        id: 'study-1',
        title: 'Study 1',
        question: 'Q',
        method: 'M',
        runs: ['verified-1'],
        finding: 'Positive',
        limits: '',
        revision: 'original',
        canonical: true,
        when: '2026-12-20T00:00:00Z',
      },
      {
        project: 'default',
        id: 'study-2',
        title: 'Study 2',
        question: 'Q2',
        method: 'M2',
        runs: [],
        finding: '',
        limits: '',
        revision: 'original',
        canonical: true,
        when: '2026-12-20T00:00:00Z',
      },
    ]

    const hypotheses: HypothesisRecord[] = [
      { id: 'h-1', proposer: 'agent-1', statement: 'Claim 1', nullHypothesis: 'H0 1', registeredAt: '2026-12-20T00:00:00Z', seq: 1 },
      { id: 'h-2', proposer: 'agent-1', statement: 'Claim 2', nullHypothesis: 'H0 2', registeredAt: '2026-12-20T00:01:00Z', seq: 2 },
      { id: 'h-3', proposer: 'agent-1', statement: 'Claim 3', nullHypothesis: 'H0 3', registeredAt: '2026-12-20T00:02:00Z', seq: 3 },
    ]

    const experiments: ExperimentRecord[] = [
      makeExp('e-1', { meta: { hypothesis_id: 'h-1', verdict: 'proven' } }),
      makeExp('e-2', { meta: { hypothesis_id: 'h-2', verdict: 'refuted' } }),
      makeExp('e-dataset', { kind: 'dataset', metric: 'decontaminated_rows', value: 42500, meta: { decontaminated_rows: 42500 } }),
      makeExp('e-dataset-retracted', { kind: 'dataset', revision: 'retracted', value: 999999, meta: { decontaminated_rows: 999999 } }),
    ]

    const activities: WorkflowActivity[] = [
      {
        id: 'a1',
        activityId: 'a1',
        runId: 'r1',
        activityType: 'research.bench',
        taskQueue: 'gpu-jobs',
        status: 'ACTIVITY_TASK_STATE_STARTED',
        attempt: 1,
        deferCount: 0,
        lastBusyReason: '',
        workerIdentity: 'w1',
      },
      {
        id: 'a2',
        activityId: 'a2',
        runId: 'r2',
        activityType: 'research.bench',
        taskQueue: 'gpu-jobs',
        status: 'ACTIVITY_TASK_STATE_SCHEDULED',
        attempt: 1,
        deferCount: 0,
        lastBusyReason: '',
        workerIdentity: '',
      },
    ]

    const out = summarizeOverviewGoals({
      summary: { ...emptySummary, totalStudies: 2, activeRuns: 1 },
      experiments,
      runs,
      studies,
      hypotheses,
      activities,
      expectedRuns: { total: 4, complete: 2, missing: 2, unresolved: 0, data: [] },
      sciencePrograms: { available: true, programs: [{ id: 'p1', name: 'P1' }] },
    })

    expect(out.studies).toEqual({ total: 2, withRuns: 1, withFindings: 1, programsCount: 1 })
    expect(out.hypotheses).toEqual({ total: 3, evidenced: 2, open: 1, supported: 1, refuted: 1 })
    expect(out.runs).toEqual({
      total: 3,
      verified: 1,
      candidateConsistent: 1,
      exploratory: 1,
      retracted: 1,
      expectedTotal: 4,
      expectedComplete: 2,
      expectedMissing: 2,
      expectedUnavailable: false,
    })
    expect(out.datasets).toEqual({ recordCount: 1, totalDecontaminatedRows: 42500 })
    expect(out.queue).toMatchObject({ running: 1, queued: 1, deferred: 0, unavailable: false })
  })

  test('sums or reads direct training_rows from multi-domain kind=dataset runs', () => {
    const datasetRun: RunRecord = {
      id: 'ds-corpus',
      kind: 'dataset',
      benchmark: 'dataset:zen7-corpus',
      completion: 'complete',
      training_rows: 93669,
      measures: [
        { category: 'science.physics', metric: 'decontaminated_training_rows', value: 12420 },
        { category: 'science.chemistry', metric: 'decontaminated_training_rows', value: 10850 },
      ],
    }
    const out = summarizeOverviewGoals({
      summary: emptySummary,
      experiments: [],
      runs: [datasetRun],
    })
    expect(out.datasets).toEqual({ recordCount: 1, totalDecontaminatedRows: 93669 })
  })
})

describe('deriveBenchmarkDeltas epistemic truth & protocol mismatch', () => {
  test('excludes retracted runs, computes Wilson 95% CI, and flags protocol mismatches', () => {
    const rows = deriveBenchmarkDeltas([
      {
        id: 'base-1',
        benchmark: 'gpqa_diamond',
        study: 's1',
        split: 'test',
        commit: 'aaaa1111',
        completion: 'complete',
        answered: 198,
        questions: 198,
        baseline: true,
        by: JSON.stringify({ protocol: 'zero-shot-v1' }),
        when: '2026-12-19T00:00:00Z',
        measures: [{ category: 'all', metric: 'accuracy', value: 0.5, n: 99, of: 198 }],
      },
      {
        id: 'cand-mismatch',
        benchmark: 'gpqa_diamond',
        study: 's1',
        split: 'dev',
        commit: 'bbbb2222',
        completion: 'complete',
        answered: 50,
        questions: 50,
        by: JSON.stringify({ protocol: 'cot-repair-v2' }),
        when: '2026-12-20T00:00:00Z',
        measures: [
          { category: 'all', metric: 'accuracy', value: 0.72, n: 36, of: 50 },
          { category: 'all', metric: 'p_value', value: 0.004 },
        ],
      },
      {
        id: 'retracted-high',
        benchmark: 'gpqa_diamond',
        study: 's1',
        commit: 'cccc3333',
        completion: 'complete',
        answered: 198,
        questions: 198,
        revision: 'retracted',
        when: '2026-12-21T00:00:00Z',
        measures: [{ category: 'all', metric: 'accuracy', value: 0.99, n: 196, of: 198 }],
      },
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      benchmark: 'gpqa_diamond',
      latestRunId: 'cand-mismatch',
      tier: 'verified',
      protocolMismatch: true,
      pValue: 0.004,
    })
    expect(rows[0]?.mismatchReasons).toEqual(expect.arrayContaining(['protocol', 'split', 'n=198 vs 50']))
    expect(rows[0]?.wilsonCi).toEqual(wilsonIntervalPct(36, 50))
    expect(rows[0]?.wilsonCi?.lo).toBeGreaterThan(55)
    expect(rows[0]?.wilsonCi?.hi).toBeLessThan(85)
  })
})
