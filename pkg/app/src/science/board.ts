import { phase } from './queue'
import { classifyVerdict } from './types'
import type { ExperimentRecord, HypothesisRecord, RunRecord, StudyRecord, WorkflowActivity } from './types'

export type Stage = 'registered' | 'running' | 'supported' | 'not_supported' | 'inconclusive'
export const stages: readonly Stage[] = ['registered', 'running', 'supported', 'not_supported', 'inconclusive']

export interface BoardRow {
  hypothesis: HypothesisRecord
  stage: Stage
  /** The study the statement names ("Study <id>."), when the ledger holds it. */
  study: string | null
  runs: number
}

/** The registered statements open with the study they belong to. */
export function studyOf(statement: string, studies: readonly StudyRecord[]) {
  const m = /\bStudy ([\w-]+(?:\.[\w-]+)*)(?=\.(?:\s|$))/.exec(statement)
  return m && studies.some((s) => s.id === m[1]) ? m[1] : null
}

/**
 * The ledger keeps no state on a hypothesis. A verdict is an experiment that
 * names it (`meta.hypothesis_id`); work is a job that names it or a run filed
 * under its study; otherwise it is only registered.
 */
export function board(
  hypotheses: readonly HypothesisRecord[],
  studies: readonly StudyRecord[],
  runs: readonly RunRecord[],
  experiments: readonly ExperimentRecord[],
  jobs: readonly WorkflowActivity[],
): BoardRow[] {
  const verdicts = new Map<string, Stage>()
  for (const e of experiments) {
    const id = e.meta?.hypothesis_id
    if (!id || !e.meta?.verdict) continue
    const v = classifyVerdict(e)
    verdicts.set(id, v === 'proven' ? 'supported' : v === 'refuted' ? 'not_supported' : 'inconclusive')
  }
  const live = new Set(
    jobs.filter((j) => ['running', 'queued', 'deferred'].includes(phase(j))).map((j) => String(j.input?.hypothesis_id ?? '')),
  )
  return hypotheses
    .map((hypothesis): BoardRow => {
      const study = studyOf(hypothesis.statement, studies)
      const count = study ? runs.filter((r) => r.study === study).length : 0
      const stage = verdicts.get(hypothesis.id) ?? (live.has(hypothesis.id) || count > 0 ? 'running' : 'registered')
      return { hypothesis, stage, study, runs: count }
    })
    .sort((a, b) => Date.parse(b.hypothesis.registeredAt) - Date.parse(a.hypothesis.registeredAt))
}
