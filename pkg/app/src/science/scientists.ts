import { runStats } from './queue'
import type { ArtifactRecord, ClaimRecord, HypothesisRecord, RunRecord } from './types'

export const UNATTRIBUTED = 'unattributed'

/** `did:hanzo:claude-code/fable-5.2` reads `claude-code/fable-5.2`. */
export function scientist(did: string) {
  return did.trim().replace(/^did:hanzo:/, '') || UNATTRIBUTED
}

/**
 * Who filed a run. `by` is the scientist attribution (a JSON object with
 * `agent_id` and `model`), or a plain name, or empty when nobody declared one.
 */
export function proposerOfRun(by: string | undefined) {
  const raw = (by ?? '').trim()
  if (!raw) return UNATTRIBUTED
  if (!raw.startsWith('{')) return scientist(raw)
  try {
    const o = JSON.parse(raw) as { agent_id?: unknown; model?: unknown }
    const agent = typeof o.agent_id === 'string' ? o.agent_id.trim() : ''
    const model = typeof o.model === 'string' ? o.model.trim() : ''
    if (!agent) return UNATTRIBUTED
    return model && model !== 'unknown' ? `${agent}/${model}` : agent
  } catch {
    return scientist(raw)
  }
}

export interface Evidence {
  /** A frozen build: the run names the commit it ran. */
  build: boolean
  /** A sample size: questions answered, or an `n` on a measure. */
  n: boolean
  /** A score on a run that reached the end of its questions. */
  score: boolean
  /** A per-item artifact (evidence, result or NDJSON) filed against the run. */
  items: boolean
  full: boolean
  missing: ('build' | 'n' | 'score' | 'items')[]
}

const ITEM_KINDS = new Set(['evidence', 'result'])

export function evidenceOf(run: RunRecord, artifacts: readonly ArtifactRecord[] = []): Evidence {
  const build = Boolean(run.commit)
  const n = (run.answered ?? 0) > 0 || (run.measures ?? []).some((m) => (m.n ?? 0) > 0)
  const score = runStats(run).complete && (run.measures ?? []).some((m) => Number.isFinite(m.value))
  const items = artifacts.some((a) =>
    a.run_id === run.id &&
    (a.project || 'default') === (run.project || 'default') &&
    (ITEM_KINDS.has(a.kind) || a.media_type === 'application/x-ndjson'),
  )
  const missing = (['build', 'n', 'score', 'items'] as const).filter((k) => !{ build, n, score, items }[k])
  return { build, n, score, items, full: missing.length === 0, missing }
}

/** Artifacts grouped by the run they were filed against. */
export function artifactsByRun(artifacts: readonly ArtifactRecord[]) {
  const out = new Map<string, ArtifactRecord[]>()
  for (const a of artifacts) {
    if (!a.run_id) continue
    const list = out.get(a.run_id)
    if (list) list.push(a)
    else out.set(a.run_id, [a])
  }
  return out
}

export interface ScientistRow {
  name: string
  hypotheses: number
  runs: number
  full: number
  partial: number
  confirmed: number
}

/** A claim is confirmed once an independent run replicated it. */
export function scoreboard(
  runs: readonly RunRecord[],
  hypotheses: readonly HypothesisRecord[],
  claims: readonly ClaimRecord[],
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>,
): ScientistRow[] {
  const rows = new Map<string, ScientistRow>()
  const row = (name: string) => {
    let r = rows.get(name)
    if (!r) rows.set(name, (r = { name, hypotheses: 0, runs: 0, full: 0, partial: 0, confirmed: 0 }))
    return r
  }
  for (const h of hypotheses) row(scientist(h.proposer)).hypotheses++
  for (const run of runs) {
    if (run.revision === 'retracted') continue
    const r = row(proposerOfRun(run.by))
    r.runs++
    if (evidenceOf(run, artifacts.get(run.id)).full) r.full++
    else r.partial++
  }
  for (const c of claims) if (c.replicated && c.status !== 'retracted') row(scientist(c.proposer)).confirmed++
  return [...rows.values()].sort((a, b) => b.runs - a.runs || b.hypotheses - a.hypotheses || a.name.localeCompare(b.name))
}
