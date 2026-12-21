/**
 * Pure Model Zoo, Variation Radar, Dataset Coverage, Quant-Parity Delta, and
 * Weight Sync Matrix logic for Hanzo Science (`/science/models`, `/zoo`, `/models`).
 *
 * Consolidates epistemic truth guardrails:
 * - Retracted, superseded, and non-canonical runs are strictly excluded.
 * - `qualified_verified` and `candidate_consistent` tiers are never conflated
 *   with `exploratory_or_partial` runs.
 * - Cross-protocol comparisons (different split, slice size `of`/`questions`,
 *   temperature, prompt/dataset digest, study, or project) are explicitly flagged
 *   and numeric deltas are refused.
 */

import { withdrawnRun, type MeasurePoint, type RunRecord, type ServedModelInventoryItem } from './types'

export const MODEL_FAMILIES = ['all', 'zen7', 'zen8', 'satori', 'frontier', 'other'] as const
export type ModelFamilyFilter = (typeof MODEL_FAMILIES)[number]
export type ModelFamily = Exclude<ModelFamilyFilter, 'all'>

export const MODEL_FAMILY_LABELS: Readonly<Record<ModelFamilyFilter, string>> = {
  all: 'All',
  zen7: 'Zen 7',
  zen8: 'Zen 8',
  satori: 'Satori-1',
  frontier: 'Frontier',
  other: 'Other',
}

export const WEIGHT_FORMATS = [
  'BF16',
  'FP8',
  'NVFP4',
  'MLX-8bit',
  'MLX-4bit',
  'GGUF',
  'Ternary',
  'API/Other',
] as const
export type WeightFormat = (typeof WEIGHT_FORMATS)[number]

export const SYNC_MATRIX_FORMATS = [
  'BF16',
  'NVFP4',
  'MLX-8bit',
  'MLX-4bit',
  'GGUF',
  'Ternary',
] as const
export type SyncMatrixFormat = (typeof SYNC_MATRIX_FORMATS)[number]

export type TruthTier = 'qualified_verified' | 'candidate_consistent' | 'exploratory_or_partial'
export type TruthFilter = 'verified_consistent' | 'all'

export const TRUTH_TIER_LABELS: Readonly<Record<TruthTier, string>> = {
  qualified_verified: 'Verified',
  candidate_consistent: 'Consistent',
  exploratory_or_partial: 'Exploratory',
}

export type DomainGroupId = 'aa_v51' | 'science_math' | 'coding_terminal' | 'all'

export const DOMAIN_GROUPS: readonly { id: DomainGroupId; label: string }[] = [
  { id: 'aa_v51', label: 'AA v5.1' },
  { id: 'science_math', label: 'Science & Math' },
  { id: 'coding_terminal', label: 'Coding & Terminal' },
  { id: 'all', label: 'All N-Dim' },
]

export const MAX_PINNED_OVERLAYS = 4
export const MAX_AXES_PER_PAGE = 8

export interface ProtocolSignature {
  project: string
  benchmark: string
  split: string
  study: string
  datasetDigest: string
  promptDigest: string
  temperature: number | null
  maxTokens: number | null
  k: number | null
  questions: number | null
  of: number | null
  protocolTag: string
}

export interface AxisReading {
  axis: string
  domain: string
  score: number
  runId: string
  time: number
  truthTier: TruthTier
  protocol: ProtocolSignature
  protectedDimension: boolean
  n: number | null
  of: number | null
  ci95: [number, number] | null
}

export interface ModelZooEntry {
  key: string
  label: string
  shortLabel: string
  family: ModelFamily
  format: WeightFormat
  checkpoint: string
  checkpointKey: string
  checkpointSha: string
  checkpointShort: string
  system: string
  project: string
  truthTier: TruthTier
  hasExploratory: boolean
  points: Map<string, AxisReading>
  averageScore: number | null
  axisCount: number
  latestTime: number
  servedNodes: string[]
  servedOnly: boolean
}

export interface DatasetCoverageEntry {
  axis: string
  rows: number
  licensePartition: string
  decontamProofSha256: string
  datasetSha256: string
  decontamVerified: boolean
  runId: string
  time: number
}

export interface ComparisonCell {
  entryKey: string
  reading: AxisReading | null
  score: number | null
  n: number | null
  of: number | null
  ci95: [number, number] | null
  deltaPp: number | null
  comparable: boolean
  mismatchReasons: string[]
}

export interface ComparisonAxisRow {
  axis: string
  shortLabel: string
  domain: string
  coverage: DatasetCoverageEntry | undefined
  cells: ComparisonCell[]
  hasProtocolMismatch: boolean
}

export type WeightSyncStatus =
  | 'synced_evaluated'
  | 'served_pending_eval'
  | 'quant_pending_stale'
  | 'not_built'

export interface WeightSyncCell {
  format: WeightFormat
  status: WeightSyncStatus
  statusLabel: string
  checkpointSha: string
  checkpointShort: string
  servedNodes: string[]
  evalAxes: number
  averageScore: number | null
  truthTier: TruthTier | null
  staleReason?: string
  entryKey?: string
}

export interface WeightSyncRow {
  rowKey: string
  family: ModelFamily
  checkpoint: string
  checkpointKey: string
  parentSha: string
  parentShaShort: string
  latestTime: number
  cells: Record<WeightFormat, WeightSyncCell>
}

export interface WeightSyncMatrixResult {
  formats: WeightFormat[]
  rows: WeightSyncRow[]
}

export interface SubDomainChip {
  id: string
  label: string
  count: number
}

const COMPLETE_RE = /^(complete|completed|succeeded)$/i
const DATASET_INACTIVE_RE = /^(failed|error|cancelled|canceled|partial|running|pending)$/i
const SCORE_METRIC_RE =
  /^(accuracy|acc|pass@1|pass_at_1|pass_rate|exact_match|success_rate|dimension_score|strict_prompt_acc|unique_solved_rate|pytest_pass_rate)(_(pct|percent))?$/
const ROW_METRIC_RE = /^(decontaminated_training_rows|training_rows|decontaminated_rows|rows|row_count|examples|samples|items)$/i
const SHA64_RE = /^[0-9a-f]{64}$/i
const SHA_PREFIX_RE = /(?:sha256[:=]\s*|@|checkpoint[_-]?sha(?:256)?[:=]\s*)([0-9a-f]{12,64})/i
const STANDALONE_SHA_RE = /\b([0-9a-f]{16,64})\b/i
const ALL_ZERO_RE = /^0+$/

const WILSON_Z95 = 1.959963984540054

const AA_V51_RE =
  /(gpqa|hle|terminal.?bench|tb.?science|tb.?4\.?1|frontier.?physics|frontier.?code|omniscience|automation.?bench|aime|livecode|lcb|aa.?v5)/i
const SCIENCE_MATH_RE =
  /\b(science|math|physics|biology|chemistry|medicine|gpqa|aime|hle|frontier.?math|frontier.?physics|tb.?science|terminal.?bench.?science|olympiad|calculus|algebra)\b/i
const CODING_TERMINAL_RE =
  /\b(coding|code|terminal|harness|cloud|swe|livecode|lcb|terminal.?bench|tb.?4\.?1|frontier.?code|automation.?bench|humaneval|mbpp|rust|python|typescript)\b/i

/** Normalize a hierarchical registry dimension slug (`science.physics`, `math`, `coding`, `law`, etc.). */
export function normalizeSlug(value: unknown): string {
  if (typeof value !== 'string') return ''
  const s = value.trim().toLowerCase()
  if (!s || s.length > 64 || s === 'none' || s === 'null' || s === 'unknown') return ''
  return /^[a-z][a-z0-9_-]{0,31}(?:\.[a-z][a-z0-9_-]{0,31}){0,3}$/.test(s) ? s : ''
}

function isValidSha(value?: string | null): boolean {
  if (!value) return false
  const clean = value.trim()
  return SHA64_RE.test(clean) && !ALL_ZERO_RE.test(clean)
}

function protocolTagFromBy(by = ''): string {
  const trimmed = by.trim()
  if (!trimmed.startsWith('{')) return ''
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>
    return typeof parsed.protocol === 'string' ? parsed.protocol.trim() : ''
  } catch {
    return ''
  }
}

/** Classify a model name / system / version string into a Model Zoo family. */
export function inferModelFamily(text: string): ModelFamily {
  const s = text.toLowerCase()
  if (/\bzen[-_\s]?8\b|zen8/.test(s)) return 'zen8'
  if (/\bzen[-_\s]?7\b|zen7/.test(s)) return 'zen7'
  if (/\bsatori(?:[-_\s]?(?:1|m\d+))?\b/.test(s)) return 'satori'
  if (
    /\b(qwen[\d.]*|kimi|claude|sonnet|opus|haiku|gpt-?[345]|o[134]-|gemini|deepseek|llama[\d.]*|mistral|grok)\b/.test(s)
  ) {
    return 'frontier'
  }
  return 'other'
}

/** Parse weight format / quantization cleanly from run metadata or served model identifiers. */
export function inferWeightFormat(input: {
  format?: string
  version?: string
  system?: string
  model?: string
  notes?: string
  candidate?: string
}): WeightFormat {
  const blob = [
    input.format ?? '',
    input.version ?? '',
    input.candidate ?? '',
    input.system ?? '',
    input.model ?? '',
    input.notes ?? '',
  ]
    .join(' ')
    .toLowerCase()

  if (/(nvfp4|mxfp4|\bfp4\b|w4a4)/.test(blob)) return 'NVFP4'
  if (/(mlx[-_\s.]*(?:4bit|4-bit|q4|4b)|\b4bit[-_\s.]*mlx)/.test(blob)) return 'MLX-4bit'
  if (/(mlx[-_\s.]*(?:8bit|8-bit|q8|8b)|\b8bit[-_\s.]*mlx)/.test(blob)) return 'MLX-8bit'
  if (/(ternary|1\.58|bitnet|\bi2_s\b|\btq[12]\b)/.test(blob)) return 'Ternary'
  if (/(gguf|q[2-8]_[k01m]|iq[1-4]_)/.test(blob)) return 'GGUF'
  if (/(\bfp8\b|e4m3|e5m2|w8a8)/.test(blob)) return 'FP8'
  if (/(bf16|bfloat16|\bfp16\b|\bf16\b)/.test(blob)) return 'BF16'
  return 'API/Other'
}

/** Extract exact checkpoint SHA-256 (full + 12-char short prefix) if present, rejecting all-zero hashes. */
export function extractCheckpointSha(input: {
  checkpoint_sha256?: string
  checkpointSha?: string
  candidate?: string
  commit?: string
  notes?: string
}): { full: string; short: string } {
  const direct = [input.checkpoint_sha256, input.checkpointSha]
  for (const raw of direct) {
    const clean = (raw ?? '').trim().replace(/^sha256:/i, '')
    if (clean.length >= 12 && /^[0-9a-f]+$/i.test(clean) && !ALL_ZERO_RE.test(clean)) {
      const lower = clean.toLowerCase()
      return { full: lower, short: lower.slice(0, 12) }
    }
  }
  const sources = [input.candidate ?? '', input.notes ?? '']
  for (const src of sources) {
    const prefixed = SHA_PREFIX_RE.exec(src)
    if (prefixed?.[1] && !ALL_ZERO_RE.test(prefixed[1])) {
      const lower = prefixed[1].toLowerCase()
      return { full: lower, short: lower.slice(0, 12) }
    }
    const bare = STANDALONE_SHA_RE.exec(src)
    if (bare?.[1] && !ALL_ZERO_RE.test(bare[1])) {
      const lower = bare[1].toLowerCase()
      return { full: lower, short: lower.slice(0, 12) }
    }
  }
  if (input.commit && isValidSha(input.commit)) {
    const lower = input.commit.trim().toLowerCase()
    return { full: lower, short: lower.slice(0, 12) }
  }
  return { full: '', short: '' }
}

const FORMAT_TOKEN_RE =
  /[-_/\s]*(nvfp4|mxfp4|fp4|w4a4|mlx[-_.]?(?:8bit|4bit|8-bit|4-bit|q8|q4)|ternary|bitnet|1\.58bit|gguf|q[2-8]_[k01m](?:_[sml])?|iq[1-4]_[a-z]+|fp8|e4m3|bf16|bfloat16|fp16|f16)\b/gi

/**
 * Derive a clean human checkpoint/variation name (e.g. `v2f-r3`, `v2g-hardortho-a085`,
 * `v2l-evo`, `zen8-neural-moe`, `satori-m0`) and a normalized grouping key so
 * BF16/NVFP4/MLX/GGUF/Ternary builds of the same checkpoint align in the Weight Sync Matrix.
 */
export function extractCheckpointVariation(input: {
  version?: string
  candidate?: string
  system?: string
  model?: string
  id?: string
  family?: ModelFamily
}): { checkpoint: string; checkpointKey: string } {
  const family =
    input.family ??
    inferModelFamily([input.system, input.model, input.version, input.candidate].filter(Boolean).join(' '))

  const nonShaCandidate = (input.candidate ?? '')
    .trim()
    .replace(/sha256:[0-9a-f]+/gi, '')
    .replace(/\b[0-9a-f]{24,64}\b/gi, '')
    .replace(/^[@:/_-]+|[@:/_-]+$/g, '')
    .trim()

  const rawPrimary =
    (input.version ?? '').trim() ||
    nonShaCandidate ||
    (input.model ?? '').trim() ||
    (input.system ?? '').trim() ||
    (input.id ?? '').trim()

  let cleaned = rawPrimary
    .replace(/^[^/]+\//, '') // drop org/prefix like hanzo/ or zenlm/
    .replace(FORMAT_TOKEN_RE, '')
    .replace(/[-_]{2,}/g, '-')
    .replace(/^[-_.\s]+|[-_.\s]+$/g, '')

  // For Zen 7 checkpoints like "zen7-v2l-evo", trim redundant "zen7-" prefix so card shows "v2l-evo".
  if (family === 'zen7' && /^zen[-_]?7[-_]+(.+)$/i.test(cleaned)) {
    cleaned = cleaned.replace(/^zen[-_]?7[-_]+/i, '')
  }

  const checkpoint = cleaned || rawPrimary || 'unversioned'
  const checkpointKey = checkpoint.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unversioned'
  return { checkpoint, checkpointKey }
}

/**
 * Strictly classify a run's epistemic truth tier.
 * Local `hanzod` runs and unstamped runs are NEVER promoted to verified or consistent.
 */
export function classifyTruthTier(run: RunRecord): TruthTier {
  if (run.source_plane === 'hanzod') return 'exploratory_or_partial'
  if (run.qualification_status === 'qualified_verified') return 'qualified_verified'
  if (run.qualification_status === 'candidate_consistent') return 'candidate_consistent'
  return 'exploratory_or_partial'
}

export function matchesTruthFilter(tier: TruthTier, filter: TruthFilter): boolean {
  if (filter === 'all') return true
  return tier === 'qualified_verified' || tier === 'candidate_consistent'
}

/** Compute exact Wilson 95% binomial confidence interval in percentage points `[0, 100]`. */
export function wilsonCi95(n: number, of: number): [number, number] | null {
  if (!Number.isFinite(n) || !Number.isFinite(of) || of <= 0 || n < 0 || n > of) return null
  const p = n / of
  const z2 = WILSON_Z95 * WILSON_Z95
  const denom = 1 + z2 / of
  const center = (p + z2 / (2 * of)) / denom
  const margin = (WILSON_Z95 * Math.sqrt((p * (1 - p)) / of + z2 / (4 * of * of))) / denom
  const lo = Math.max(0, Math.round((center - margin) * 1000) / 10)
  const hi = Math.min(100, Math.round((center + margin) * 1000) / 10)
  return [lo, hi]
}

/** Format large dataset row counts compactly (`93700` → `93.7K`, `1250000` → `1.3M`). */
export function formatCompactRows(rows: number): string {
  if (!Number.isFinite(rows) || rows < 0) return '—'
  if (rows >= 1_000_000) return `${(rows / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (rows >= 1_000) return `${(rows / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(Math.round(rows))
}

/** Compare two protocol signatures and return human-readable mismatch reasons (empty array = strictly comparable). */
export function compareProtocolSignatures(a: ProtocolSignature, b: ProtocolSignature): string[] {
  const reasons: string[] = []
  if (a.project !== b.project) reasons.push(`project: ${a.project} vs ${b.project}`)
  if (a.benchmark && b.benchmark && a.benchmark !== b.benchmark) {
    reasons.push(`benchmark: ${a.benchmark} vs ${b.benchmark}`)
  }
  if (a.split !== b.split) reasons.push(`split: ${a.split || 'unset'} vs ${b.split || 'unset'}`)
  if (a.study !== b.study) reasons.push(`study: ${a.study || 'unset'} vs ${b.study || 'unset'}`)
  if (a.datasetDigest !== b.datasetDigest) reasons.push('dataset digest differs')
  if (a.promptDigest !== b.promptDigest) reasons.push('prompt digest differs')
  if (a.temperature !== b.temperature) {
    reasons.push(`temp: ${a.temperature ?? 'unset'} vs ${b.temperature ?? 'unset'}`)
  }
  if (a.maxTokens !== b.maxTokens) {
    reasons.push(`max_tokens: ${a.maxTokens ?? 'unset'} vs ${b.maxTokens ?? 'unset'}`)
  }
  if (a.k !== b.k) reasons.push(`k: ${a.k ?? 'unset'} vs ${b.k ?? 'unset'}`)
  const sliceA = a.of ?? a.questions
  const sliceB = b.of ?? b.questions
  if (sliceA !== sliceB) reasons.push(`slice: n=${sliceA ?? '?'} vs n=${sliceB ?? '?'}`)
  if (a.protocolTag !== b.protocolTag) {
    reasons.push(`protocol: ${a.protocolTag || 'unset'} vs ${b.protocolTag || 'unset'}`)
  }
  return reasons
}

function summarizePointsTruth(points: ReadonlyMap<string, AxisReading>): {
  truthTier: TruthTier
  hasExploratory: boolean
} {
  let hasExploratory = false
  let hasConsistent = false
  let allVerified = points.size > 0
  for (const pt of points.values()) {
    if (pt.truthTier === 'exploratory_or_partial') {
      hasExploratory = true
      allVerified = false
    } else if (pt.truthTier === 'candidate_consistent') {
      hasConsistent = true
      allVerified = false
    } else if (pt.truthTier !== 'qualified_verified') {
      allVerified = false
    }
  }
  if (hasExploratory) return { truthTier: 'exploratory_or_partial', hasExploratory: true }
  if (allVerified) return { truthTier: 'qualified_verified', hasExploratory: false }
  if (hasConsistent) return { truthTier: 'candidate_consistent', hasExploratory: false }
  return { truthTier: 'exploratory_or_partial', hasExploratory: false }
}

function normalizeMeasureScore(m: MeasurePoint): number | null {
  const metric = m.metric.toLowerCase()
  if (!SCORE_METRIC_RE.test(metric)) return null
  if (!Number.isFinite(m.value)) return null
  const isDimensionScore = metric.startsWith('dimension_score')
  const isExplicitPct = /_(pct|percent)$/.test(metric)
  let score = m.value
  if (!isDimensionScore && !isExplicitPct && score >= 0 && score <= 1) {
    score = score * 100
  } else if (isDimensionScore && score > 0 && score < 1) {
    score = score * 100
  }
  if (!Number.isFinite(score) || score < 0 || score > 100) return null
  return Math.round(score * 100) / 100
}

function extractMeasureCi(m: MeasurePoint): [number, number] | null {
  if (typeof m.lo === 'number' && typeof m.hi === 'number' && Number.isFinite(m.lo) && Number.isFinite(m.hi)) {
    const scale = m.hi <= 1 && m.lo >= 0 && !/_(pct|percent)$/i.test(m.metric) ? 100 : 1
    return [Math.round(m.lo * scale * 10) / 10, Math.round(m.hi * scale * 10) / 10]
  }
  if (typeof m.n === 'number' && typeof m.of === 'number' && m.of > 0) {
    return wilsonCi95(m.n, m.of)
  }
  return null
}

/**
 * Parse live `/v1/research/runs` and live served fleet inventory into structured
 * Model Zoo entries, strictly excluding retracted/superseded runs and respecting
 * the selected epistemic truth filter.
 */
export function buildModelZoo(
  runs: readonly RunRecord[],
  servedModels: readonly ServedModelInventoryItem[] = [],
  options: { truthFilter?: TruthFilter } = {},
): {
  entries: ModelZooEntry[]
  allEvaluatedEntries: ModelZooEntry[]
  verifiedConsistentCount: number
  exploratoryCount: number
} {
  const truthFilter = options.truthFilter ?? 'verified_consistent'

  const buildFromRuns = (filter: TruthFilter): ModelZooEntry[] => {
    const groups = new Map<string, ModelZooEntry>()
    for (const r of runs) {
      if (withdrawnRun(r)) continue
      if ((r.kind || '').trim().toLowerCase() === 'dataset') continue
      if (r.kind && r.kind.trim().toLowerCase() !== 'eval') continue
      if (!COMPLETE_RE.test((r.completion || '').trim())) continue
      if (!r.system && !r.version && !r.candidate) continue
      if (r.questions != null && r.questions > 0 && r.answered != null && r.answered !== r.questions) continue
      if (r.measures?.some((m) => (m.metric === 'unknown_excluded' || m.metric === 'ranking_disabled') && m.value !== 0)) {
        continue
      }

      const tier = classifyTruthTier(r)
      if (!matchesTruthFilter(tier, filter)) continue

      const time = Date.parse(r.ended || r.when || '') || 0
      const project = (r.project || 'default').trim() || 'default'
      const family = inferModelFamily([r.system, r.version, r.candidate, r.notes].filter(Boolean).join(' '))
      const format = inferWeightFormat({
        version: r.version,
        system: r.system,
        notes: r.notes,
        candidate: r.candidate,
      })
      const sha = extractCheckpointSha({
        checkpoint_sha256: r.checkpoint_sha256,
        candidate: r.candidate,
        commit: r.commit,
        notes: r.notes,
      })
      const { checkpoint, checkpointKey } = extractCheckpointVariation({
        version: r.version,
        candidate: r.candidate,
        system: r.system,
        id: r.id,
        family,
      })

      const system = (r.system || r.version || r.candidate || r.id).trim()
      const key = JSON.stringify([project, family, checkpointKey, format, sha.short || r.version || r.id])

      const baseProtocol: Omit<ProtocolSignature, 'of'> = {
        project,
        benchmark: (r.benchmark || '').trim(),
        split: (r.split || '').trim(),
        study: (r.study || '').trim(),
        datasetDigest: (r.dataset_digest || '').trim(),
        promptDigest: (r.prompt_digest || r.prompt || '').trim(),
        temperature: typeof r.temperature === 'number' ? r.temperature : null,
        maxTokens: typeof r.max_tokens === 'number' ? r.max_tokens : null,
        k: typeof r.k === 'number' ? r.k : null,
        questions: typeof r.questions === 'number' ? r.questions : null,
        protocolTag: protocolTagFromBy(r.by),
      }

      const recordReading = (
        axis: string,
        domain: string,
        score: number,
        n: number | null,
        ofVal: number | null,
        ci95: [number, number] | null,
      ) => {
        if (!axis || !Number.isFinite(score) || score < 0 || score > 100) return
        let entry = groups.get(key)
        if (!entry) {
          const familyLabel = family === 'other' ? system : MODEL_FAMILY_LABELS[family]
          const shortLabel = [familyLabel, checkpoint, format !== 'API/Other' ? format : '']
            .filter(Boolean)
            .join(' · ')
          const label = [shortLabel, sha.short ? `#${sha.short.slice(0, 8)}` : ''].filter(Boolean).join(' ')
          entry = {
            key,
            label,
            shortLabel,
            family,
            format,
            checkpoint,
            checkpointKey,
            checkpointSha: sha.full,
            checkpointShort: sha.short,
            system,
            project,
            truthTier: tier,
            hasExploratory: tier === 'exploratory_or_partial',
            points: new Map<string, AxisReading>(),
            averageScore: null,
            axisCount: 0,
            latestTime: time,
            servedNodes: [],
            servedOnly: false,
          }
          groups.set(key, entry)
        }
        const prior = entry.points.get(axis)
        if (!prior || time > prior.time || (time === prior.time && r.id > prior.runId)) {
          entry.points.set(axis, {
            axis,
            domain,
            score,
            runId: r.id,
            time,
            truthTier: tier,
            protocol: { ...baseProtocol, of: ofVal },
            protectedDimension: Boolean(r.protected_dimensions?.includes(domain)),
            n,
            of: ofVal,
            ci95,
          })
        }
        if (time > entry.latestTime) entry.latestTime = time
        if (!entry.checkpointSha && sha.full) {
          entry.checkpointSha = sha.full
          entry.checkpointShort = sha.short
        }
      }

      if (r.dimension_scores) {
        for (const [rawDim, rawVal] of Object.entries(r.dimension_scores)) {
          const dim = normalizeSlug(rawDim) || rawDim.trim().toLowerCase()
          if (!dim || typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue
          const score = rawVal > 0 && rawVal < 1 ? Math.round(rawVal * 10000) / 100 : Math.round(rawVal * 100) / 100
          recordReading(dim, dim, score, null, r.questions ?? null, null)
        }
      }

      const benchmark = (r.benchmark || '').trim()
      for (const m of r.measures ?? []) {
        const score = normalizeMeasureScore(m)
        if (score === null) continue
        const rawCat = (m.category || '').trim()
        const category = rawCat && !/^(all|overall)$/i.test(rawCat) ? rawCat : ''
        const dimSlug = normalizeSlug(r.dimension) || normalizeSlug(r.domain) || normalizeSlug(category) || normalizeSlug(benchmark)
        const isDimMetric = m.metric.toLowerCase().startsWith('dimension_score')
        if ((isDimMetric || !benchmark) && !dimSlug) continue
        const axis = isDimMetric
          ? dimSlug
          : category
            ? `${benchmark ? `${benchmark} · ` : ''}${category}`
            : benchmark || dimSlug
        const ofVal = typeof m.of === 'number' ? m.of : typeof r.questions === 'number' ? r.questions : null
        const nVal = typeof m.n === 'number' ? m.n : null
        const ci = extractMeasureCi({ ...m, n: nVal, of: ofVal })
        recordReading(axis, dimSlug || axis.toLowerCase(), score, nVal, ofVal, ci)
      }
    }

    const list: ModelZooEntry[] = []
    for (const entry of groups.values()) {
      if (entry.points.size === 0) continue
      const summary = summarizePointsTruth(entry.points)
      entry.truthTier = summary.truthTier
      entry.hasExploratory = summary.hasExploratory
      entry.axisCount = entry.points.size
      let sum = 0
      for (const pt of entry.points.values()) sum += pt.score
      entry.averageScore = Math.round((sum / entry.points.size) * 10) / 10
      list.push(entry)
    }

    list.sort((a, b) => {
      if (b.latestTime !== a.latestTime) return b.latestTime - a.latestTime
      if (b.axisCount !== a.axisCount) return b.axisCount - a.axisCount
      return a.label.localeCompare(b.label)
    })
    return list
  }

  const allEvaluated = buildFromRuns('all')
  const verifiedConsistent = allEvaluated.filter((e) => matchesTruthFilter(e.truthTier, 'verified_consistent'))
  const exploratoryCount = allEvaluated.length - verifiedConsistent.length

  const entries = truthFilter === 'verified_consistent' ? verifiedConsistent.map((e) => ({ ...e, servedNodes: [...e.servedNodes] })) : allEvaluated.map((e) => ({ ...e, servedNodes: [...e.servedNodes] }))

  // Attach live served fleet nodes to matching Model Zoo entries
  for (const sm of servedModels) {
    const smFamily = inferModelFamily(sm.model)
    const smFormat = inferWeightFormat({ format: sm.format, model: sm.model })
    const { checkpointKey: smCkptKey } = extractCheckpointVariation({ model: sm.model, family: smFamily })
    for (const entry of entries) {
      if (
        entry.family === smFamily &&
        entry.format === smFormat &&
        (entry.checkpointKey === smCkptKey ||
          smCkptKey.includes(entry.checkpointKey) ||
          entry.checkpointKey.includes(smCkptKey))
      ) {
        if (!entry.servedNodes.includes(sm.node)) entry.servedNodes.push(sm.node)
      }
    }
  }

  return {
    entries,
    allEvaluatedEntries: allEvaluated,
    verifiedConsistentCount: verifiedConsistent.length,
    exploratoryCount,
  }
}

/** Determine which domain group buckets an axis belongs to. */
export function axisMatchesDomainGroup(axis: string, domain: string, group: DomainGroupId): boolean {
  if (group === 'all') return true
  const hay = `${axis} ${domain}`.toLowerCase()
  if (group === 'aa_v51') return AA_V51_RE.test(hay)
  if (group === 'science_math') return SCIENCE_MATH_RE.test(hay)
  if (group === 'coding_terminal') return CODING_TERMINAL_RE.test(hay)
  return true
}

/** Extract concise top-level domain slug (`science.physics` → `science`, `gpqa_diamond` → `gpqa_diamond`). */
export function axisTopDomain(axis: string, domain?: string): string {
  const slug = normalizeSlug(domain) || normalizeSlug(axis.split(' · ').at(-1)) || normalizeSlug(axis)
  if (slug) return slug.split('.')[0]!
  return axis.split(' · ')[0]?.trim().toLowerCase() || axis.trim().toLowerCase()
}

/** Discover dynamic sub-domain chips for N-dim filtering (e.g. `science`, `math`, `coding`, `biology`, `law`). */
export function discoverSubDomains(entries: readonly ModelZooEntry[]): SubDomainChip[] {
  const byDomain = new Map<string, Set<string>>()
  for (const entry of entries) {
    for (const pt of entry.points.values()) {
      const top = axisTopDomain(pt.axis, pt.domain)
      if (!top) continue
      const set = byDomain.get(top) ?? new Set<string>()
      set.add(pt.axis)
      byDomain.set(top, set)
    }
  }
  return [...byDomain.entries()]
    .map(([id, axes]) => ({
      id,
      label: id.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      count: axes.size,
    }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
}

/** Collect visible axes across selected overlays for a given domain group and optional sub-domain. */
export function collectAxes(
  overlays: readonly ModelZooEntry[],
  domainGroup: DomainGroupId,
  subDomain?: string,
): string[] {
  const axesMap = new Map<string, string>()
  for (const entry of overlays) {
    for (const [axis, pt] of entry.points.entries()) {
      if (!axesMap.has(axis)) axesMap.set(axis, pt.domain)
    }
  }
  const filtered: string[] = []
  for (const [axis, domain] of axesMap.entries()) {
    if (!axisMatchesDomainGroup(axis, domain, domainGroup)) continue
    if (subDomain && subDomain !== 'all' && axisTopDomain(axis, domain) !== subDomain) continue
    filtered.push(axis)
  }
  return filtered.sort((a, b) => a.localeCompare(b))
}

/** Concise, collision-free labels for SVG radar vertices (`science.physics` → `physics`, or `sci.physics` on collision). */
export function axisLabels(axes: readonly string[]): string[] {
  const paths = axes.map((axis) => {
    const parts = axis.split(' · ')
    const target = parts.length >= 2 ? parts[parts.length - 1]! : parts[0] || axis
    return target.split('.')
  })
  const leaves = paths.map((parts) => parts.at(-1) || '')
  const shorten = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`)
  const labels = paths.map((parts, i) => {
    const leaf = leaves[i]!
    const parent = parts.at(-2)
    const shared = leaves.some((other, j) => j !== i && other.toLowerCase() === leaf.toLowerCase())
    const clean = shared && parent ? `${parent.slice(0, 3)}.${leaf}` : leaf
    return shorten(clean.replace(/_/g, ' '), 14)
  })
  return labels.map((label, i) =>
    labels.some((other, j) => j !== i && other.toLowerCase() === label.toLowerCase())
      ? `${i + 1} ${shorten(label, 11)}`
      : label,
  )
}

/**
 * Extract per-axis decontaminated training dataset coverage from `kind === "dataset"`
 * runs in `/v1/research/runs`. Deduplicates by `dataset_sha256` per axis and excludes
 * withdrawn, sealed, non-trainable, or inactive runs.
 */
export function buildDatasetCoverage(runs: readonly RunRecord[]): Map<string, DatasetCoverageEntry> {
  const seenPerAxis = new Map<string, Set<string>>()
  const coverage = new Map<string, DatasetCoverageEntry>()

  for (const r of runs) {
    if (withdrawnRun(r)) continue
    if ((r.kind || '').trim().toLowerCase() !== 'dataset') continue
    if (r.sealed) continue
    if (r.trainable === false) continue
    const comp = (r.completion || '').trim()
    if (comp && DATASET_INACTIVE_RE.test(comp)) continue

    const time = Date.parse(r.ended || r.when || '') || 0
    const datasetSha = (r.dataset_sha256 || r.dataset_digest || '').trim()
    const decontamSha = (r.decontam_proof_sha256 || '').trim()
    const decontamVerified =
      isValidSha(decontamSha) || Boolean(r.verified_checks?.includes('decontam_artifact_verified'))
    const licensePartition = (r.license_partition || '').trim() || 'unspecified'
    const artifactKey = datasetSha || r.id

    const record = (rawAxis: string, rows: number) => {
      const axisKey = rawAxis.trim().toLowerCase()
      if (!axisKey || !Number.isFinite(rows) || rows <= 0) return
      const seen = seenPerAxis.get(axisKey) ?? new Set<string>()
      if (seen.has(artifactKey)) return
      seen.add(artifactKey)
      seenPerAxis.set(axisKey, seen)

      const existing = coverage.get(axisKey)
      if (!existing) {
        coverage.set(axisKey, {
          axis: rawAxis.trim(),
          rows: Math.round(rows),
          licensePartition,
          decontamProofSha256: decontamSha,
          datasetSha256: datasetSha,
          decontamVerified,
          runId: r.id,
          time,
        })
      } else {
        existing.rows += Math.round(rows)
        if (time >= existing.time) {
          existing.time = time
          existing.runId = r.id
          if (decontamSha) existing.decontamProofSha256 = decontamSha
          if (datasetSha) existing.datasetSha256 = datasetSha
          if (licensePartition !== 'unspecified') existing.licensePartition = licensePartition
        }
        existing.decontamVerified = existing.decontamVerified && decontamVerified
      }
    }

    let recordedPerCategory = false
    let overallRows: number | undefined
    for (const m of r.measures ?? []) {
      if (!ROW_METRIC_RE.test(m.metric) || !Number.isFinite(m.value) || m.value <= 0) continue
      const cat = (m.category || '').trim()
      if (cat && !/^(all|overall)$/i.test(cat)) {
        record(cat, m.value)
        recordedPerCategory = true
      } else {
        overallRows = overallRows === undefined ? m.value : Math.max(overallRows, m.value)
      }
    }

    const topAxis = (r.dimension || r.domain || r.benchmark || '').trim()
    const topRows =
      typeof r.training_rows === 'number' && Number.isFinite(r.training_rows)
        ? r.training_rows
        : typeof r.rows === 'number' && Number.isFinite(r.rows)
          ? r.rows
          : typeof r.row_count === 'number' && Number.isFinite(r.row_count)
            ? r.row_count
            : overallRows
    if (topAxis && topRows !== undefined && (!recordedPerCategory || r.training_rows != null || r.rows != null || r.row_count != null)) {
      record(topAxis, topRows)
    }
  }

  return coverage
}

/** Match a radar axis (`science.physics`, `gpqa_diamond · chemistry`) to its dataset coverage entry. */
export function matchDatasetCoverage(
  axis: string,
  coverage: ReadonlyMap<string, DatasetCoverageEntry>,
): DatasetCoverageEntry | undefined {
  const lower = axis.trim().toLowerCase()
  const direct = coverage.get(lower)
  if (direct) return direct
  const parts = lower.split(' · ').map((p) => p.trim()).filter(Boolean)
  for (let i = parts.length - 1; i >= 0; i--) {
    const hit = coverage.get(parts[i]!)
    if (hit) return hit
  }
  const top = axisTopDomain(axis)
  if (top) return coverage.get(top)
  return undefined
}

/**
 * Build Quant-Parity & Checkpoint Progress comparison rows across up to 4 pinned overlays.
 * Overlay `0` is the comparison baseline (e.g. BF16 or prior checkpoint); overlays `1..3`
 * compute exact percentage-point deltas ONLY when evaluation protocols match.
 */
export function buildComparisonRows(
  axes: readonly string[],
  overlays: readonly ModelZooEntry[],
  coverage: ReadonlyMap<string, DatasetCoverageEntry>,
): ComparisonAxisRow[] {
  const labels = axisLabels(axes)
  const refEntry = overlays[0]

  return axes.map((axis, idx) => {
    const refReading = refEntry?.points.get(axis) ?? null
    let hasProtocolMismatch = false
    const cells: ComparisonCell[] = overlays.map((entry, oi) => {
      const reading = entry.points.get(axis) ?? null
      if (!reading) {
        return {
          entryKey: entry.key,
          reading: null,
          score: null,
          n: null,
          of: null,
          ci95: null,
          deltaPp: null,
          comparable: true,
          mismatchReasons: [],
        }
      }
      if (oi === 0 || !refReading) {
        return {
          entryKey: entry.key,
          reading,
          score: reading.score,
          n: reading.n,
          of: reading.of,
          ci95: reading.ci95,
          deltaPp: null,
          comparable: true,
          mismatchReasons: [],
        }
      }
      const mismatchReasons = compareProtocolSignatures(refReading.protocol, reading.protocol)
      const comparable = mismatchReasons.length === 0
      if (!comparable) hasProtocolMismatch = true
      const deltaPp = comparable ? Math.round((reading.score - refReading.score) * 10) / 10 : null
      return {
        entryKey: entry.key,
        reading,
        score: reading.score,
        n: reading.n,
        of: reading.of,
        ci95: reading.ci95,
        deltaPp,
        comparable,
        mismatchReasons,
      }
    })

    const firstReading = cells.find((c) => c.reading)?.reading
    return {
      axis,
      shortLabel: labels[idx] ?? axis,
      domain: firstReading?.domain || axisTopDomain(axis),
      coverage: matchDatasetCoverage(axis, coverage),
      cells,
      hasProtocolMismatch,
    }
  })
}

const SYNC_STATUS_LABELS: Readonly<Record<WeightSyncStatus, string>> = {
  synced_evaluated: 'Synced & Evaluated',
  served_pending_eval: 'Served · Eval Pending',
  quant_pending_stale: 'Quant Pending / Stale',
  not_built: 'Not Built',
}

/**
 * Build the Weight Sync Matrix (`Model Family × Checkpoint` across formats
 * observed in live runs and live fleet served models), combining evaluated
 * runs (canonical active) and live fleet served model inventory.
 */
export function buildWeightSyncMatrix(
  runs: readonly RunRecord[],
  servedModels: readonly ServedModelInventoryItem[] = [],
  familyFilter: ModelFamilyFilter = 'all',
): WeightSyncMatrixResult {
  interface RawSlot {
    checkpointSha: string
    checkpointShort: string
    servedNodes: Set<string>
    evalAxes: number
    averageScore: number | null
    truthTier: TruthTier | null
    hasPartialEval: boolean
    latestTime: number
    entryKey?: string
  }

  interface RawRow {
    rowKey: string
    family: ModelFamily
    checkpoint: string
    checkpointKey: string
    latestTime: number
    slots: Partial<Record<WeightFormat, RawSlot>>
  }

  const rowMap = new Map<string, RawRow>()
  const observedFormats = new Set<WeightFormat>()

  const getOrCreateRow = (family: ModelFamily, checkpoint: string, checkpointKey: string): RawRow => {
    const rowKey = `${family}::${checkpointKey}`
    let row = rowMap.get(rowKey)
    if (!row) {
      row = { rowKey, family, checkpoint, checkpointKey, latestTime: 0, slots: {} }
      rowMap.set(rowKey, row)
    }
    return row
  }

  const getOrCreateSlot = (row: RawRow, format: WeightFormat): RawSlot => {
    observedFormats.add(format)
    let slot = row.slots[format]
    if (!slot) {
      slot = {
        checkpointSha: '',
        checkpointShort: '',
        servedNodes: new Set<string>(),
        evalAxes: 0,
        averageScore: null,
        truthTier: null,
        hasPartialEval: false,
        latestTime: 0,
      }
      row.slots[format] = slot
    }
    return slot
  }

  // 1. Seed from all canonical evaluated entries (regardless of truth filter so sync status is truthful)
  const { allEvaluatedEntries } = buildModelZoo(runs, servedModels, { truthFilter: 'all' })
  for (const entry of allEvaluatedEntries) {
    const row = getOrCreateRow(entry.family, entry.checkpoint, entry.checkpointKey)
    const slot = getOrCreateSlot(row, entry.format)
    if (entry.latestTime >= slot.latestTime) {
      slot.latestTime = entry.latestTime
      slot.evalAxes = entry.axisCount
      slot.averageScore = entry.averageScore
      slot.truthTier = entry.truthTier
      slot.entryKey = entry.key
      if (entry.checkpointSha) {
        slot.checkpointSha = entry.checkpointSha
        slot.checkpointShort = entry.checkpointShort
      }
    }
    for (const node of entry.servedNodes) slot.servedNodes.add(node)
    if (entry.latestTime > row.latestTime) row.latestTime = entry.latestTime
  }

  // 2. Track partial/incomplete non-withdrawn eval runs so they show as Stale / Quant Pending
  for (const r of runs) {
    if (withdrawnRun(r)) continue
    if ((r.kind || '').trim().toLowerCase() === 'dataset') continue
    const isComplete =
      COMPLETE_RE.test((r.completion || '').trim()) &&
      !(r.questions != null && r.questions > 0 && r.answered != null && r.answered !== r.questions)
    if (isComplete) continue
    const family = inferModelFamily([r.system, r.version, r.candidate, r.notes].filter(Boolean).join(' '))
    const format = inferWeightFormat({ version: r.version, system: r.system, notes: r.notes, candidate: r.candidate })
    const { checkpoint, checkpointKey } = extractCheckpointVariation({
      version: r.version,
      candidate: r.candidate,
      system: r.system,
      id: r.id,
      family,
    })
    const row = getOrCreateRow(family, checkpoint, checkpointKey)
    const slot = getOrCreateSlot(row, format)
    slot.hasPartialEval = true
    const sha = extractCheckpointSha({
      checkpoint_sha256: r.checkpoint_sha256,
      candidate: r.candidate,
      commit: r.commit,
      notes: r.notes,
    })
    if (!slot.checkpointSha && sha.full) {
      slot.checkpointSha = sha.full
      slot.checkpointShort = sha.short
    }
  }

  // 3. Merge live served fleet models
  for (const sm of servedModels) {
    const family = inferModelFamily(sm.model)
    const format = inferWeightFormat({ format: sm.format, model: sm.model })
    const { checkpoint, checkpointKey } = extractCheckpointVariation({ model: sm.model, family })
    const row = getOrCreateRow(family, checkpoint, checkpointKey)
    const slot = getOrCreateSlot(row, format)
    slot.servedNodes.add(sm.node)
    if (!slot.checkpointSha && sm.checkpointSha) {
      const sha = extractCheckpointSha({ checkpointSha: sm.checkpointSha })
      slot.checkpointSha = sha.full
      slot.checkpointShort = sha.short
    }
  }

  // Only show formats actually observed in live data (ordered canonically).
  const formats: WeightFormat[] = WEIGHT_FORMATS.filter((f) => observedFormats.has(f))

  const rows: WeightSyncRow[] = []
  for (const row of rowMap.values()) {
    if (familyFilter !== 'all' && row.family !== familyFilter) continue

    // Determine canonical parent SHA: prefer BF16's SHA, else newest SHA across observed formats.
    let parentSha = row.slots.BF16?.checkpointSha || ''
    let parentShaShort = row.slots.BF16?.checkpointShort || ''
    if (!parentSha) {
      let bestTime = -1
      for (const fmt of formats) {
        const s = row.slots[fmt]
        if (s?.checkpointSha && s.latestTime >= bestTime) {
          bestTime = s.latestTime
          parentSha = s.checkpointSha
          parentShaShort = s.checkpointShort
        }
      }
    }

    const cells = {} as Record<WeightFormat, WeightSyncCell>
    for (const fmt of WEIGHT_FORMATS) {
      const slot = row.slots[fmt]
      if (!slot) {
        cells[fmt] = {
          format: fmt,
          status: 'not_built',
          statusLabel: SYNC_STATUS_LABELS.not_built,
          checkpointSha: '',
          checkpointShort: '',
          servedNodes: [],
          evalAxes: 0,
          averageScore: null,
          truthTier: null,
        }
        continue
      }

      const nodes = [...slot.servedNodes].sort()
      const shaMismatch =
        Boolean(parentShaShort) && Boolean(slot.checkpointShort) && slot.checkpointShort !== parentShaShort

      let status: WeightSyncStatus
      let staleReason: string | undefined

      if (shaMismatch) {
        status = 'quant_pending_stale'
        staleReason = `SHA #${slot.checkpointShort.slice(0, 8)} behind parent #${parentShaShort.slice(0, 8)}`
      } else if (slot.evalAxes > 0) {
        status = 'synced_evaluated'
      } else if (nodes.length > 0) {
        status = 'served_pending_eval'
        staleReason = `Served on ${nodes.join(', ')} without matching completed eval`
      } else if (slot.hasPartialEval) {
        status = 'quant_pending_stale'
        staleReason = 'Partial or incomplete evaluation only'
      } else {
        status = 'not_built'
      }

      cells[fmt] = {
        format: fmt,
        status,
        statusLabel: SYNC_STATUS_LABELS[status],
        checkpointSha: slot.checkpointSha,
        checkpointShort: slot.checkpointShort,
        servedNodes: nodes,
        evalAxes: slot.evalAxes,
        averageScore: slot.averageScore,
        truthTier: slot.truthTier,
        ...(staleReason ? { staleReason } : {}),
        ...(slot.entryKey ? { entryKey: slot.entryKey } : {}),
      }
    }

    rows.push({
      rowKey: row.rowKey,
      family: row.family,
      checkpoint: row.checkpoint,
      checkpointKey: row.checkpointKey,
      parentSha,
      parentShaShort,
      latestTime: row.latestTime,
      cells,
    })
  }

  rows.sort((a, b) => {
    const order: Record<ModelFamily, number> = { zen8: 0, zen7: 1, satori: 2, frontier: 3, other: 4 }
    if (order[a.family] !== order[b.family]) return order[a.family] - order[b.family]
    if (b.latestTime !== a.latestTime) return b.latestTime - a.latestTime
    return a.checkpoint.localeCompare(b.checkpoint)
  })

  return { formats, rows }
}

/**
 * Derive observed model families and weight formats purely from live entries + served models
 * (zero hardcoded empty filter pills).
 */
export function discoverLiveFacets(
  entries: readonly ModelZooEntry[],
  servedModels: readonly ServedModelInventoryItem[] = [],
): { families: ModelFamily[]; formats: WeightFormat[] } {
  const famSet = new Set<ModelFamily>()
  const fmtSet = new Set<WeightFormat>()
  for (const e of entries) {
    famSet.add(e.family)
    fmtSet.add(e.format)
  }
  for (const sm of servedModels) {
    famSet.add(inferModelFamily(sm.model))
    fmtSet.add(inferWeightFormat({ format: sm.format, model: sm.model }))
  }
  const famOrder: readonly ModelFamily[] = ['zen7', 'zen8', 'satori', 'frontier', 'other']
  return {
    families: famOrder.filter((f) => famSet.has(f)),
    formats: WEIGHT_FORMATS.filter((f) => fmtSet.has(f)),
  }
}

/** Pick compatible online linked machines for a given weight format using live machine backend metadata only. */
export function compatibleMachinesForFormat(
  machines: readonly { id: string; online: boolean; backends: readonly string[] }[],
  format: WeightFormat,
): string[] {
  const wantBackend =
    format === 'MLX-8bit' || format === 'MLX-4bit'
      ? 'METAL'
      : format === 'NVFP4' || format === 'FP8'
        ? 'CUDA'
        : format === 'GGUF'
          ? null
          : null
  const online = machines.filter((m) => m.online)
  if (!wantBackend) return online.map((m) => m.id)
  const matched = online.filter((m) => m.backends.some((b) => b.toUpperCase() === wantBackend))
  return matched.length > 0 ? matched.map((m) => m.id) : online.map((m) => m.id)
}

// ── Live Tooling Efficiency Pareto Frontier (`pass@1` vs cost) ───────────────

export type ParetoCostMetric = 'tokens' | 'wall_s'

export interface ToolingParetoPoint {
  id: string
  runId: string
  label: string
  shortLabel: string
  toolkit: string
  arm: string
  harness: string
  system: string
  version: string
  benchmark: string
  truthTier: TruthTier
  passAt1Pct: number
  n: number | null
  of: number | null
  ci95: [number, number] | null
  tokensPerSolved: number | null
  totalTokens: number | null
  tokensBasis: 'per_solved' | 'total_tokens' | null
  wallSPerSolved: number | null
  totalWallS: number | null
  wallBasis: 'per_solved' | 'total_wall_s' | null
  toolSchemaBytes: number | null
  paretoTokens: boolean
  paretoWall: boolean
  time: number
}

export interface ToolingParetoResult {
  points: ToolingParetoPoint[]
  tokensFrontier: ToolingParetoPoint[]
  wallFrontier: ToolingParetoPoint[]
  hasTokens: boolean
  hasWall: boolean
  benchmarks: string[]
}

export interface PlacedParetoLabel {
  id: string
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  text: string
  leader: boolean
}

const PASS_AT_1_METRIC_RE = /^(pass@1|pass_at_1)(_(pct|percent))?$/i
const TOKENS_PER_SOLVED_RE =
  /^(tokens_per_solved|tok_per_solved|tokens_per_solve|mean_tokens_per_solved|toks_per_solved)$/i
const TOTAL_TOKENS_RE = /^(total_tokens|tokens_total|total_tok|tokens|sum_tokens)$/i
const MEAN_TOKENS_RE = /^(mean_tokens|avg_tokens|mean_tokens_per_task|tokens_per_task)$/i
const WALL_PER_SOLVED_RE =
  /^(wall_s_per_solved|wall_sec_per_solved|wall_time_per_solved|seconds_per_solved|sec_per_solved|mean_wall_s_per_solved)$/i
const TOTAL_WALL_S_RE =
  /^(total_wall_s|wall_s|wall_sec|wall_time_s|elapsed_s|duration_s|total_wall_sec|total_wall_seconds)$/i
const MEAN_WALL_S_RE = /^(mean_wall_s|avg_wall_s|mean_wall_time_s|wall_s_per_task)$/i
const SCHEMA_BYTES_RE = /^(tool_schema_bytes|tools_schema_bytes|schema_bytes|tool_def_bytes)$/i
const SOLVED_COUNT_RE = /^(solved|solved_count|n_solved|num_solved|passed|pass_count)$/i

function extractNoteTag(notes: string | undefined, key: string): string {
  if (!notes) return ''
  const re = new RegExp(`\\b${key}\\s*[:=]\\s*([a-z0-9._/@-]+)`, 'i')
  return re.exec(notes)?.[1]?.trim() ?? ''
}

function findMeasure(measures: readonly MeasurePoint[] | undefined, re: RegExp): MeasurePoint | undefined {
  if (!measures || measures.length === 0) return undefined
  let fallback: MeasurePoint | undefined
  for (const m of measures) {
    if (!Number.isFinite(m.value)) continue
    if (!re.test(m.metric.trim())) continue
    const cat = (m.category || '').trim()
    if (!cat || /^(all|overall)$/i.test(cat)) return m
    if (!fallback) fallback = m
  }
  return fallback
}

function positiveFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null
}

function nonNegativeFinite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

/** Format token counts compactly (`14200` → `14.2K`, `1250000` → `1.25M`). */
export function formatCompactTokens(tokens: number | null | undefined): string {
  if (tokens === null || tokens === undefined || !Number.isFinite(tokens) || tokens < 0) return '—'
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, '')}K`
  return String(Math.round(tokens))
}

/** Format wall-clock seconds compactly (`12.4` → `12.4s`, `125` → `2m 5s`). */
export function formatWallSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '—'
  if (seconds >= 3600) {
    const h = Math.floor(seconds / 3600)
    const m = Math.round((seconds % 3600) / 60)
    return m > 0 ? `${h}h ${m}m` : `${h}h`
  }
  if (seconds >= 120) {
    const m = Math.floor(seconds / 60)
    const s = Math.round(seconds % 60)
    return s > 0 ? `${m}m ${s}s` : `${m}m`
  }
  if (seconds >= 10) return `${seconds.toFixed(1).replace(/\.0$/, '')}s`
  return `${seconds.toFixed(2).replace(/\.?0+$/, '')}s`
}

/** Format tool schema byte budgets compactly (`4800` → `4.7 KB`, `512` → `512 B`). */
export function formatSchemaBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1).replace(/\.0$/, '')} KB`
  return `${Math.round(bytes)} B`
}

/**
 * Exact non-dominated Pareto frontier for maximizing `getY` (pass@1 %) and
 * minimizing `getX` (tokens/solved or wall_s/solved).
 * Point `a` dominates `b` iff `a.y >= b.y`, `a.x <= b.x`, and strictly better on ≥1 axis.
 * Returns non-dominated items sorted ascending by X (lowest cost → highest cost).
 */
export function computeParetoFrontier<T>(
  items: readonly T[],
  getY: (item: T) => number | null,
  getX: (item: T) => number | null,
): T[] {
  const valid: Array<{ item: T; x: number; y: number }> = []
  for (const item of items) {
    const x = getX(item)
    const y = getY(item)
    if (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y) && x > 0) {
      valid.push({ item, x, y })
    }
  }
  const frontier = valid.filter((p) => {
    for (const other of valid) {
      if (other === p) continue
      if (other.y >= p.y && other.x <= p.x && (other.y > p.y || other.x < p.x)) {
        return false
      }
    }
    return true
  })
  frontier.sort((a, b) => (a.x !== b.x ? a.x - b.x : b.y - a.y))
  return frontier.map((f) => f.item)
}

/**
 * Extract live tooling/harness ablation runs from `/v1/research/runs` and compute
 * exact non-dominated Pareto frontiers for (`pass@1` ↑, `tokens/solved` ↓) and
 * (`pass@1` ↑, `wall_s/solved` ↓). Strictly excludes retracted, superseded,
 * non-canonical, dataset, and incomplete runs.
 */
export function buildToolingPareto(runs: readonly RunRecord[]): ToolingParetoResult {
  const deduped = new Map<string, ToolingParetoPoint>()

  for (const r of runs) {
    if (withdrawnRun(r)) continue
    if ((r.kind || '').trim().toLowerCase() === 'dataset') continue
    const comp = (r.completion || '').trim()
    if (comp && !COMPLETE_RE.test(comp)) continue
    if (r.questions != null && r.questions > 0 && r.answered != null && r.answered !== r.questions) continue
    if (r.measures?.some((m) => (m.metric === 'unknown_excluded' || m.metric === 'ranking_disabled') && m.value !== 0)) {
      continue
    }

    const passMeasure = findMeasure(r.measures, PASS_AT_1_METRIC_RE) ?? findMeasure(r.measures, SCORE_METRIC_RE)
    const passAt1Pct = passMeasure ? normalizeMeasureScore(passMeasure) : null
    if (passAt1Pct === null) continue

    const nVal = typeof passMeasure?.n === 'number' && Number.isFinite(passMeasure.n) ? passMeasure.n : null
    const ofVal =
      typeof passMeasure?.of === 'number' && Number.isFinite(passMeasure.of)
        ? passMeasure.of
        : typeof r.questions === 'number' && Number.isFinite(r.questions)
          ? r.questions
          : null
    const ci95 = passMeasure ? extractMeasureCi({ ...passMeasure, n: nVal, of: ofVal }) : null

    const solvedMeasure = findMeasure(r.measures, SOLVED_COUNT_RE)
    let solvedCount: number | null = null
    if (nVal !== null && nVal >= 0) {
      solvedCount = nVal
    } else if (solvedMeasure && Number.isFinite(solvedMeasure.value) && solvedMeasure.value >= 0) {
      solvedCount = solvedMeasure.value
    } else if (ofVal !== null && ofVal > 0) {
      solvedCount = (passAt1Pct / 100) * ofVal
    }

    const toolkit = (r.toolkit || extractNoteTag(r.notes, 'toolkit')).trim()
    const arm = (r.arm || extractNoteTag(r.notes, 'arm')).trim()
    const harness = (r.harness || extractNoteTag(r.notes, 'harness')).trim()

    const schemaBytesDirect = nonNegativeFinite(r.tool_schema_bytes)
    const schemaMeasure = findMeasure(r.measures, SCHEMA_BYTES_RE)
    const toolSchemaBytes =
      schemaBytesDirect ?? (schemaMeasure ? nonNegativeFinite(schemaMeasure.value) : null)

    const directTokPerSolved =
      positiveFinite(r.tokens_per_solved) ?? positiveFinite(findMeasure(r.measures, TOKENS_PER_SOLVED_RE)?.value)
    const totalTokens =
      positiveFinite(r.total_tokens) ?? positiveFinite(findMeasure(r.measures, TOTAL_TOKENS_RE)?.value)
    const meanTokens = positiveFinite(findMeasure(r.measures, MEAN_TOKENS_RE)?.value)

    let tokensPerSolved: number | null = null
    let tokensBasis: ToolingParetoPoint['tokensBasis'] = null
    if (directTokPerSolved !== null) {
      tokensPerSolved = Math.round(directTokPerSolved * 10) / 10
      tokensBasis = 'per_solved'
    } else if (totalTokens !== null) {
      if (solvedCount !== null && solvedCount > 0) {
        tokensPerSolved = Math.round((totalTokens / solvedCount) * 10) / 10
        tokensBasis = 'per_solved'
      } else if (solvedCount === null && passAt1Pct > 0) {
        tokensPerSolved = Math.round(totalTokens * 10) / 10
        tokensBasis = 'total_tokens'
      }
    } else if (meanTokens !== null && passAt1Pct > 0) {
      tokensPerSolved = Math.round((meanTokens / (passAt1Pct / 100)) * 10) / 10
      tokensBasis = 'per_solved'
    }

    const directWallPerSolved =
      positiveFinite(r.wall_s_per_solved) ?? positiveFinite(findMeasure(r.measures, WALL_PER_SOLVED_RE)?.value)
    const explicitTotalWall =
      positiveFinite(r.total_wall_s) ?? positiveFinite(findMeasure(r.measures, TOTAL_WALL_S_RE)?.value)
    const meanWall = positiveFinite(findMeasure(r.measures, MEAN_WALL_S_RE)?.value)
    const hasExplicitToolingSignal = Boolean(
      toolkit ||
        arm ||
        harness ||
        toolSchemaBytes !== null ||
        tokensPerSolved !== null ||
        totalTokens !== null ||
        directWallPerSolved !== null ||
        explicitTotalWall !== null ||
        meanWall !== null,
    )
    const durationWall =
      hasExplicitToolingSignal && typeof r.duration_ms === 'number' && Number.isFinite(r.duration_ms) && r.duration_ms > 0
        ? r.duration_ms / 1000
        : null
    const totalWallS = explicitTotalWall ?? durationWall

    let wallSPerSolved: number | null = null
    let wallBasis: ToolingParetoPoint['wallBasis'] = null
    if (directWallPerSolved !== null) {
      wallSPerSolved = Math.round(directWallPerSolved * 100) / 100
      wallBasis = 'per_solved'
    } else if (totalWallS !== null) {
      if (solvedCount !== null && solvedCount > 0) {
        wallSPerSolved = Math.round((totalWallS / solvedCount) * 100) / 100
        wallBasis = 'per_solved'
      } else if (solvedCount === null && passAt1Pct > 0) {
        wallSPerSolved = Math.round(totalWallS * 100) / 100
        wallBasis = 'total_wall_s'
      }
    } else if (meanWall !== null && passAt1Pct > 0) {
      wallSPerSolved = Math.round((meanWall / (passAt1Pct / 100)) * 100) / 100
      wallBasis = 'per_solved'
    }

    if (tokensPerSolved === null && wallSPerSolved === null) continue

    const system = (r.system || '').trim()
    const version = (r.version || '').trim()
    const benchmark = (r.benchmark || '').trim()
    const profileParts = [toolkit || harness, arm].filter(Boolean)
    const primaryLabel =
      profileParts.length > 0
        ? profileParts.join(' · ')
        : (r.candidate || version || system || r.id).trim()
    const shortLabel =
      primaryLabel.length <= 20 ? primaryLabel : `${primaryLabel.slice(0, 19)}…`
    const time = Date.parse(r.ended || r.when || '') || 0

    const dedupKey =
      profileParts.length > 0
        ? JSON.stringify([r.project || 'default', benchmark, system, version, toolkit, arm, harness])
        : JSON.stringify([r.project || 'default', benchmark, system, version, r.candidate || '', r.id])

    const point: ToolingParetoPoint = {
      id: dedupKey,
      runId: r.id,
      label: primaryLabel,
      shortLabel,
      toolkit,
      arm,
      harness,
      system,
      version,
      benchmark,
      truthTier: classifyTruthTier(r),
      passAt1Pct,
      n: nVal,
      of: ofVal,
      ci95,
      tokensPerSolved,
      totalTokens,
      tokensBasis,
      wallSPerSolved,
      totalWallS,
      wallBasis,
      toolSchemaBytes,
      paretoTokens: false,
      paretoWall: false,
      time,
    }

    const prior = deduped.get(dedupKey)
    if (!prior || time > prior.time || (time === prior.time && r.id > prior.runId)) {
      deduped.set(dedupKey, point)
    }
  }

  const points = [...deduped.values()]
  const tokensFrontier = computeParetoFrontier(
    points,
    (p) => p.passAt1Pct,
    (p) => p.tokensPerSolved,
  )
  const wallFrontier = computeParetoFrontier(
    points,
    (p) => p.passAt1Pct,
    (p) => p.wallSPerSolved,
  )

  const tokSet = new Set(tokensFrontier.map((p) => p.id))
  const wallSet = new Set(wallFrontier.map((p) => p.id))
  for (const p of points) {
    p.paretoTokens = tokSet.has(p.id)
    p.paretoWall = wallSet.has(p.id)
  }

  points.sort((a, b) => {
    const aOpt = a.paretoTokens || a.paretoWall ? 0 : 1
    const bOpt = b.paretoTokens || b.paretoWall ? 0 : 1
    if (aOpt !== bOpt) return aOpt - bOpt
    if (b.passAt1Pct !== a.passAt1Pct) return b.passAt1Pct - a.passAt1Pct
    const aCost = a.tokensPerSolved ?? a.wallSPerSolved ?? Infinity
    const bCost = b.tokensPerSolved ?? b.wallSPerSolved ?? Infinity
    if (aCost !== bCost) return aCost - bCost
    return a.label.localeCompare(b.label)
  })

  const benchmarks = [...new Set(points.map((p) => p.benchmark).filter(Boolean))].sort()

  return {
    points,
    tokensFrontier,
    wallFrontier,
    hasTokens: points.some((p) => p.tokensPerSolved !== null),
    hasWall: points.some((p) => p.wallSPerSolved !== null),
    benchmarks,
  }
}

/**
 * Deterministic collision-avoiding SVG label placement for scatter plots.
 * Prioritizes Pareto-optimal points first and avoids overlapping both
 * previously placed labels and scatter markers within the chart viewport.
 */
export function placeParetoLabels(
  markers: readonly { id: string; cx: number; cy: number; text: string; priority: number }[],
  bounds: { left: number; right: number; top: number; bottom: number },
): PlacedParetoLabel[] {
  const ordered = [...markers].sort((a, b) => a.priority - b.priority || a.cy - b.cy || a.cx - b.cx)
  const placedRects: Array<{ x0: number; y0: number; x1: number; y1: number }> = []
  const results: PlacedParetoLabel[] = []

  const candidates: ReadonlyArray<readonly [number, number, 'start' | 'middle' | 'end']> = [
    [10, -8, 'start'],
    [-10, -8, 'end'],
    [10, 15, 'start'],
    [-10, 15, 'end'],
    [0, -14, 'middle'],
    [0, 19, 'middle'],
    [13, 4, 'start'],
    [-13, 4, 'end'],
    [10, -23, 'start'],
    [-10, -23, 'end'],
    [10, 28, 'start'],
    [-10, 28, 'end'],
    [0, -28, 'middle'],
    [0, 32, 'middle'],
  ]

  const rectFor = (x: number, y: number, w: number, h: number, anchor: 'start' | 'middle' | 'end') => {
    const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2
    return { x0, y0: y - h + 2, x1: x0 + w, y1: y + 2 }
  }

  const overlapArea = (
    a: { x0: number; y0: number; x1: number; y1: number },
    b: { x0: number; y0: number; x1: number; y1: number },
  ): number => {
    const ox = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0))
    const oy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))
    return ox * oy
  }

  for (const m of ordered) {
    const w = Math.min(126, Math.max(36, m.text.length * 6.1 + 6))
    const h = 13

    let best: {
      x: number
      y: number
      anchor: 'start' | 'middle' | 'end'
      rect: { x0: number; y0: number; x1: number; y1: number }
      penalty: number
    } | null = null

    for (const [dx, dy, anchor] of candidates) {
      let x = m.cx + dx
      let y = m.cy + dy
      let rect = rectFor(x, y, w, h, anchor)

      // Clamp within SVG chart bounds
      if (rect.x0 < bounds.left + 2) {
        const shift = bounds.left + 2 - rect.x0
        x += shift
        rect = { ...rect, x0: rect.x0 + shift, x1: rect.x1 + shift }
      } else if (rect.x1 > bounds.right - 2) {
        const shift = rect.x1 - (bounds.right - 2)
        x -= shift
        rect = { ...rect, x0: rect.x0 - shift, x1: rect.x1 - shift }
      }
      if (rect.y0 < bounds.top + 2) {
        const shift = bounds.top + 2 - rect.y0
        y += shift
        rect = { ...rect, y0: rect.y0 + shift, y1: rect.y1 + shift }
      } else if (rect.y1 > bounds.bottom - 2) {
        const shift = rect.y1 - (bounds.bottom - 2)
        y -= shift
        rect = { ...rect, y0: rect.y0 - shift, y1: rect.y1 - shift }
      }

      let penalty = 0
      for (const prev of placedRects) {
        penalty += overlapArea(rect, prev) * 4
      }
      for (const pt of markers) {
        const ptRect = { x0: pt.cx - 8, y0: pt.cy - 8, x1: pt.cx + 8, y1: pt.cy + 8 }
        penalty += overlapArea(rect, ptRect) * 2
      }
      // Small tie-breaker preferring proximity to the marker
      penalty += Math.hypot(x - m.cx, y - m.cy) * 0.02

      if (!best || penalty < best.penalty) {
        best = { x, y, anchor, rect, penalty }
        if (penalty < 0.6) break
      }
    }

    const chosen = best!
    placedRects.push(chosen.rect)
    results.push({
      id: m.id,
      x: Math.round(chosen.x * 10) / 10,
      y: Math.round(chosen.y * 10) / 10,
      anchor: chosen.anchor,
      text: m.text,
      leader: Math.hypot(chosen.x - m.cx, chosen.y - m.cy) > 18,
    })
  }

  return results
}
