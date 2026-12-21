'use client'

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Minus,
  ShieldCheck,
} from 'lucide-react'
import type { MeasurePoint, RunRecord, ScienceTab } from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const

export type DeltaQualificationTier = 'verified' | 'candidate' | 'exploratory'

export interface BenchmarkDeltaRow {
  benchmark: string
  study: string
  metric: string
  unit: string
  max: number
  runCount: number
  baselineScore: number | null
  baselineLabel: string | null
  latestScore: number
  latestRunId: string
  latestSystem: string
  latestWhen: string
  n: number | null
  of: number | null
  delta: number | null
  direction: 'gain' | 'loss' | 'flat' | 'single'
  tier: DeltaQualificationTier
  protocolMismatch: boolean
  mismatchReasons: string[]
  wilsonCi: { lo: number; hi: number } | null
  pValue: number | null
  protocol: string
  split: string
}

const PRIMARY_METRICS = [
  'pass_rate',
  'accuracy_pct',
  'strict_prompt_acc',
  'net_score',
  'unique_solved_rate',
  'pytest_pass_rate',
  'accuracy',
  'score',
  'f1',
] as const

function parseProtocol(by?: string): string {
  if (!by || !by.trim().startsWith('{')) return ''
  try {
    const parsed = JSON.parse(by) as { protocol?: unknown }
    return typeof parsed.protocol === 'string' ? parsed.protocol.trim() : ''
  } catch {
    return ''
  }
}

function classifyDeltaTier(run: RunRecord): DeltaQualificationTier {
  const hasMeasure = (run.measures ?? []).some((m) => Number.isFinite(m.value))
  const isComplete = run.completion === 'complete'
  const fullSample = !run.questions || run.questions <= 0 || run.answered === run.questions
  const hasSample =
    (run.answered ?? 0) > 0 || (run.measures ?? []).some((m) => (m.n ?? 0) > 0 || (m.of ?? 0) > 0)
  const hasCommit = Boolean(run.commit && run.commit.trim())

  if (isComplete && hasCommit && fullSample && hasMeasure && hasSample) return 'verified'
  if (isComplete && fullSample && hasMeasure) return 'candidate'
  return 'exploratory'
}

/** Exact 95% Wilson score interval in percent (0–100) for integer k successes of n trials. */
export function wilsonIntervalPct(k: number, n: number): { lo: number; hi: number } | null {
  if (!Number.isInteger(k) || !Number.isInteger(n) || n <= 0 || k < 0 || k > n) return null
  const p = k / n
  const z = 1.96
  const denom = 1 + (z * z) / n
  const center = (p + (z * z) / (2 * n)) / denom
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom
  return {
    lo: Math.round(Math.max(0, center - half) * 1000) / 10,
    hi: Math.round(Math.min(1, center + half) * 1000) / 10,
  }
}

function extractReportedPValue(measures?: readonly MeasurePoint[]): number | null {
  if (!measures) return null
  const found = measures.find(
    (m) => /^(?:p_value|pvalue|mcnemar_p|exact_p|fisher_p)$/i.test(m.metric) && Number.isFinite(m.value),
  )
  if (!found || found.value < 0 || found.value > 1) return null
  return found.value
}

function pickPrimaryMeasure(measures?: readonly MeasurePoint[]): {
  metric: string
  score: number
  unit: string
  max: number
  n: number | null
  of: number | null
  wilsonCi: { lo: number; hi: number } | null
} | null {
  if (!measures || measures.length === 0) return null
  const finite = measures.filter(
    (m) => Number.isFinite(m.value) && !/^(?:p_value|pvalue|mcnemar_p|exact_p|fisher_p|stderr)$/i.test(m.metric),
  )
  if (finite.length === 0) return null

  let chosen: MeasurePoint | undefined
  for (const key of PRIMARY_METRICS) {
    chosen = finite.find((m) => m.metric.toLowerCase() === key)
    if (chosen) break
  }
  if (!chosen) {
    chosen = finite.find((m) => /pass|acc|score|rate|recall|f1/i.test(m.metric)) ?? finite[0]
  }
  if (!chosen) return null

  const lower = chosen.metric.toLowerCase()
  const isRate =
    lower.includes('rate') ||
    lower.includes('acc') ||
    lower.includes('pass') ||
    lower.includes('recall') ||
    lower.includes('pct')
  let score = chosen.value
  let unit = ''
  let max = 100
  let scaledUnitRate = false

  if (isRate) {
    if (score >= 0 && score <= 1 && !lower.includes('pct')) {
      score = score * 100
      scaledUnitRate = true
    }
    unit = '%'
    max = Math.max(100, score)
  } else if (lower.includes('net_score') || lower.includes('score')) {
    unit = ' pts'
    max = Math.max(100, Math.abs(score))
  } else {
    max = Math.max(1, Math.abs(score))
  }

  const n = typeof chosen.n === 'number' ? chosen.n : null
  const of = typeof chosen.of === 'number' ? chosen.of : null

  let wilsonCi: { lo: number; hi: number } | null = null
  if (
    chosen.lo != null &&
    chosen.hi != null &&
    Number.isFinite(chosen.lo) &&
    Number.isFinite(chosen.hi) &&
    chosen.lo <= chosen.hi
  ) {
    const mult = scaledUnitRate && chosen.hi <= 1 ? 100 : 1
    wilsonCi = {
      lo: Math.round(chosen.lo * mult * 10) / 10,
      hi: Math.round(chosen.hi * mult * 10) / 10,
    }
  } else if (unit === '%' && n !== null && of !== null && of > 0 && n <= of) {
    const ratio = (n / of) * 100
    if (Math.abs(ratio - score) <= 1.0) {
      wilsonCi = wilsonIntervalPct(n, of)
    }
  }

  return {
    metric: chosen.metric,
    score: Math.round(score * 100) / 100,
    unit,
    max,
    n,
    of,
    wilsonCi,
  }
}

function detectProtocolMismatch(
  baseline: RunRecord,
  baseMetric: string,
  baseOf: number | null,
  latest: RunRecord,
  latestMetric: string,
  latestOf: number | null,
): string[] {
  const reasons: string[] = []
  const baseProto = parseProtocol(baseline.by)
  const latestProto = parseProtocol(latest.by)
  if ((baseProto || latestProto) && baseProto !== latestProto) reasons.push('protocol')
  const baseSplit = (baseline.split || '').trim()
  const latestSplit = (latest.split || '').trim()
  if ((baseSplit || latestSplit) && baseSplit !== latestSplit) reasons.push('split')
  if (baseMetric !== latestMetric) reasons.push('metric')
  if (baseline.dataset_digest && latest.dataset_digest && baseline.dataset_digest !== latest.dataset_digest) {
    reasons.push('dataset')
  }
  if (baseline.prompt_digest && latest.prompt_digest && baseline.prompt_digest !== latest.prompt_digest) {
    reasons.push('prompt')
  }
  if (
    baseline.max_tokens != null &&
    latest.max_tokens != null &&
    baseline.max_tokens !== latest.max_tokens
  ) {
    reasons.push('max_tokens')
  }
  const baseN = baseOf ?? baseline.questions ?? null
  const latestN = latestOf ?? latest.questions ?? null
  if (baseN != null && latestN != null && baseN > 0 && latestN > 0 && baseN !== latestN) {
    reasons.push(`n=${baseN} vs ${latestN}`)
  }
  return reasons
}

function runTimestamp(r: RunRecord): number {
  const raw = r.ended || r.when || ''
  const ms = Date.parse(raw)
  return Number.isFinite(ms) ? ms : 0
}

function shortDate(raw?: string): string {
  if (!raw) return '—'
  const idx = raw.indexOf('T')
  return idx > 0 ? raw.slice(0, idx) : raw.slice(0, 10)
}

export function deriveBenchmarkDeltas(runs: readonly RunRecord[]): BenchmarkDeltaRow[] {
  const groups = new Map<
    string,
    Array<{ run: RunRecord; primary: NonNullable<ReturnType<typeof pickPrimaryMeasure>>; ts: number }>
  >()

  for (const run of runs) {
    if (run.revision === 'retracted') continue
    const benchmark = (run.benchmark || '').trim()
    if (!benchmark) continue
    const primary = pickPrimaryMeasure(run.measures)
    if (!primary) continue
    const list = groups.get(benchmark) ?? []
    list.push({ run, primary, ts: runTimestamp(run) })
    groups.set(benchmark, list)
  }

  const rows: BenchmarkDeltaRow[] = []
  for (const [benchmark, entries] of groups.entries()) {
    entries.sort((a, b) => a.ts - b.ts)
    const latest = entries[entries.length - 1]
    if (!latest) continue

    let baseline = entries.find((e) => e.run.baseline && e !== latest)
    if (!baseline && entries.length >= 2) {
      baseline = entries[0]
    }

    const mismatchReasons = baseline
      ? detectProtocolMismatch(
          baseline.run,
          baseline.primary.metric,
          baseline.primary.of,
          latest.run,
          latest.primary.metric,
          latest.primary.of,
        )
      : []
    const protocolMismatch = mismatchReasons.length > 0

    const baselineScore = baseline ? baseline.primary.score : null
    const rawDelta =
      baselineScore !== null ? Math.round((latest.primary.score - baselineScore) * 100) / 100 : null
    const direction: BenchmarkDeltaRow['direction'] =
      rawDelta === null
        ? 'single'
        : rawDelta > 0.05
          ? 'gain'
          : rawDelta < -0.05
            ? 'loss'
            : 'flat'

    const max = Math.max(
      latest.primary.max,
      baseline ? baseline.primary.max : 0,
      Math.abs(latest.primary.score),
      baselineScore !== null ? Math.abs(baselineScore) : 0,
    )

    rows.push({
      benchmark,
      study: latest.run.study || 'default',
      metric: latest.primary.metric,
      unit: latest.primary.unit,
      max: Math.max(1, max),
      runCount: entries.length,
      baselineScore,
      baselineLabel: baseline ? baseline.run.system || baseline.run.id : null,
      latestScore: latest.primary.score,
      latestRunId: latest.run.id,
      latestSystem: latest.run.system || latest.run.version || latest.run.id,
      latestWhen: latest.run.ended || latest.run.when || '',
      n: latest.primary.n,
      of: latest.primary.of,
      delta: rawDelta,
      direction,
      tier: classifyDeltaTier(latest.run),
      protocolMismatch,
      mismatchReasons,
      wilsonCi: latest.primary.wilsonCi,
      pValue: extractReportedPValue(latest.run.measures),
      protocol: parseProtocol(latest.run.by),
      split: (latest.run.split || '').trim(),
    })
  }

  rows.sort((a, b) => {
    const dt = (Date.parse(b.latestWhen) || 0) - (Date.parse(a.latestWhen) || 0)
    if (dt !== 0) return dt
    return Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)
  })
  return rows
}

function formatScore(val: number, unit: string): string {
  const num = Number.isInteger(val) ? String(val) : val.toFixed(1)
  return `${num}${unit}`
}

function formatDelta(delta: number, unit: string): string {
  const sign = delta > 0 ? '+' : ''
  const suffix = unit === '%' ? ' pp' : unit
  const num = Number.isInteger(delta) ? String(delta) : delta.toFixed(1)
  return `${sign}${num}${suffix}`
}

function formatPValue(p: number): string {
  if (p < 0.001) return 'p<0.001'
  return `p=${p.toFixed(3)}`
}

export function BenchmarkDeltaPanel({
  runs,
  onNavigateTab,
}: {
  runs: readonly RunRecord[]
  onNavigateTab: (tab: ScienceTab) => void
}) {
  const { t } = useI18n()

  const rows = useMemo(() => deriveBenchmarkDeltas(runs), [runs])
  const verifiedRows = useMemo(() => rows.filter((r) => r.tier === 'verified'), [rows])
  const unverifiedRows = useMemo(() => rows.filter((r) => r.tier !== 'verified'), [rows])

  const comparableRows = rows.filter((r) => !r.protocolMismatch)
  const gains = comparableRows.filter((r) => r.direction === 'gain').length
  const losses = comparableRows.filter((r) => r.direction === 'loss').length
  const mismatches = rows.filter((r) => r.protocolMismatch).length

  const nonRetractedRuns = useMemo(() => runs.filter((r) => r.revision !== 'retracted'), [runs])
  const recentRuns = useMemo(
    () =>
      [...nonRetractedRuns]
        .sort((a, b) => runTimestamp(b) - runTimestamp(a))
        .slice(0, 8),
    [nonRetractedRuns],
  )

  const renderDeltaRow = (row: BenchmarkDeltaRow) => {
    const latestPct = Math.max(0, Math.min(100, (Math.max(0, row.latestScore) / row.max) * 100))
    const basePct =
      row.baselineScore !== null
        ? Math.max(0, Math.min(100, (Math.max(0, row.baselineScore) / row.max) * 100))
        : null
    const barColor = row.protocolMismatch
      ? 'var(--state-error)'
      : row.direction === 'gain'
        ? 'var(--state-success)'
        : row.direction === 'loss'
          ? 'var(--state-error)'
          : 'var(--art-tide)'
    const deltaColor = row.protocolMismatch
      ? '$bad'
      : row.direction === 'gain'
        ? 'var(--state-success)'
        : row.direction === 'loss'
          ? 'var(--state-error)'
          : '$faint'
    const tierLabel =
      row.tier === 'verified' ? t('Verified') : row.tier === 'candidate' ? t('Candidate') : t('Exploratory')

    return (
      <YStack
        key={row.benchmark}
        data-slot={`benchmark-delta-${row.benchmark}`}
        data-tier={row.tier}
        data-protocol-mismatch={row.protocolMismatch ? 'true' : 'false'}
        render="button"
        onClick={() => onNavigateTab('studies')}
        p="$3"
        rounded="$3"
        borderWidth={1}
        borderColor="$edge"
        bg="$sunken"
        gap="$2"
        cursor="pointer"
        hoverStyle={{ bg: '$hover' }}
        minW={0}
        maxW="100%"
        $platform-web={{ textAlign: 'left' }}
      >
        <XStack width="100%" items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$1.5" flexWrap="wrap" flex={1} minW={0}>
            <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono" numberOfLines={1}>
              {row.benchmark}
            </Text>
            <XStack
              px="$1.5"
              py={1}
              rounded="$2"
              bg={row.tier === 'verified' ? '$raised' : '$hover'}
              borderWidth={1}
              borderColor="$edge"
              items="center"
              gap="$1"
            >
              {row.tier === 'verified' ? <ShieldCheck size={11} color="var(--state-success)" aria-hidden /> : null}
              <Text
                fontSize="$1"
                fontWeight="600"
                color={row.tier === 'verified' ? 'var(--state-success)' : '$soft'}
              >
                {tierLabel}
              </Text>
            </XStack>
            {row.protocolMismatch ? (
              <XStack px="$1.5" py={1} rounded="$2" bg="$hover" items="center" gap="$1">
                <AlertTriangle size={11} color="var(--state-error)" aria-hidden />
                <Text fontSize="$1" fontWeight="600" color="$bad">
                  {t('Protocol mismatch')}: {row.mismatchReasons.join(', ')}
                </Text>
              </XStack>
            ) : null}
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap" shrink={0}>
            {row.n !== null && row.of !== null ? (
              <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                {row.n}/{row.of}
              </Text>
            ) : null}
            {row.wilsonCi ? (
              <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                95% [{row.wilsonCi.lo}–{row.wilsonCi.hi}{row.unit}]
              </Text>
            ) : null}
            {row.pValue !== null ? (
              <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                {formatPValue(row.pValue)}
              </Text>
            ) : null}
            <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
              {formatScore(row.latestScore, row.unit)}
            </Text>
            <XStack px="$2" py={2} rounded="$2" bg="$hover" items="center" gap="$1">
              {row.protocolMismatch ? (
                <AlertTriangle size={11} color="var(--state-error)" aria-hidden />
              ) : row.direction === 'gain' ? (
                <ArrowUpRight size={12} color="var(--state-success)" aria-hidden />
              ) : row.direction === 'loss' ? (
                <ArrowDownRight size={12} color="var(--state-error)" aria-hidden />
              ) : (
                <Minus size={12} opacity={0.6} aria-hidden />
              )}
              <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color={deltaColor} $platform-web={TABULAR}>
                {row.protocolMismatch
                  ? t('Uncomparable')
                  : row.delta !== null
                    ? formatDelta(row.delta, row.unit)
                    : t('baseline')}
              </Text>
            </XStack>
          </XStack>
        </XStack>

        {basePct !== null && row.baselineScore !== null ? (
          <XStack width="100%" items="center" gap="$2">
            <Text fontSize="$1" color="$faint" width={54} shrink={0}>
              {t('Baseline')}
            </Text>
            <YStack flex={1} minW={0} height={6} rounded={999} bg="$hover" overflow="hidden">
              <YStack height={6} rounded={999} width={`${Math.max(2, basePct)}%`} bg="var(--white-45)" />
            </YStack>
            <Text fontSize="$1" fontFamily="$mono" color="$soft" width={62} text="right" shrink={0} $platform-web={TABULAR}>
              {formatScore(row.baselineScore, row.unit)}
            </Text>
          </XStack>
        ) : null}

        <XStack width="100%" items="center" gap="$2">
          <Text fontSize="$1" color="$faint" width={54} shrink={0}>
            {t('Latest')}
          </Text>
          <YStack flex={1} minW={0} height={7} rounded={999} bg="$hover" overflow="hidden">
            <YStack height={7} rounded={999} width={`${Math.max(2, latestPct)}%`} bg={barColor} />
          </YStack>
          <Text fontSize="$1" fontFamily="$mono" color="$ink" width={62} text="right" shrink={0} $platform-web={TABULAR}>
            {formatScore(row.latestScore, row.unit)}
          </Text>
        </XStack>

        <XStack width="100%" items="center" justify="space-between" gap="$2" flexWrap="wrap">
          <Text fontSize="$1" color="$faint" numberOfLines={1} flex={1} minW={0}>
            {[
              row.study,
              row.latestSystem,
              row.protocol ? `protocol=${row.protocol}` : '',
              row.split ? `split=${row.split}` : '',
              `${row.runCount} ${row.runCount === 1 ? t('run') : t('runs')}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text fontSize="$1" fontFamily="$mono" color="$faint" shrink={0} $platform-web={TABULAR}>
            {shortDate(row.latestWhen)}
          </Text>
        </XStack>
      </YStack>
    )
  }

  return (
    <YStack data-slot="science-benchmark-deltas" gap="$4" minW={0} maxW="100%">
      {/* Visual Gains & Losses Across Latest Benchmark Runs */}
      <YStack
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3.5"
        minW={0}
        maxW="100%"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack gap="$0.5" flex={1} minW={200}>
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Benchmark results, gains & regressions')}
            </Text>
            <Text fontSize="$1" color="$faint">
              {t('Live baseline vs. latest scores across non-retracted /v1/research/runs · protocol mismatches flagged')}
            </Text>
          </YStack>
          <XStack items="center" gap="$1.5" flexWrap="wrap">
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <Text fontSize="$1" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                {rows.length} {t('benchmarks')}
              </Text>
            </XStack>
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <ArrowUpRight size={12} color="var(--state-success)" aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="var(--state-success)" $platform-web={TABULAR}>
                +{gains} {t('improved')}
              </Text>
            </XStack>
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <ArrowDownRight size={12} color="var(--state-error)" aria-hidden />
              <Text
                fontSize="$1"
                fontFamily="$mono"
                color={losses > 0 ? 'var(--state-error)' : '$faint'}
                $platform-web={TABULAR}
              >
                -{losses} {t('regressed')}
              </Text>
            </XStack>
            {mismatches > 0 ? (
              <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
                <AlertTriangle size={12} color="var(--state-error)" aria-hidden />
                <Text fontSize="$1" fontFamily="$mono" color="$bad" $platform-web={TABULAR}>
                  {mismatches} {t('mismatch')}
                </Text>
              </XStack>
            ) : null}
            <Button size="sm" variant="ghost" onPress={() => onNavigateTab('studies')}>
              {t('Compare in Studies')}
              <ArrowRight size={13} aria-hidden />
            </Button>
          </XStack>
        </XStack>

        {rows.length === 0 ? (
          <Text fontSize="$2" color="$faint">
            {t('No benchmark runs recorded yet. Run `hanzo eval run --study <id>` or `hanzo-research post` to populate live comparisons.')}
          </Text>
        ) : (
          <YStack gap="$3.5">
            {verifiedRows.length > 0 ? (
              <YStack data-slot="benchmark-deltas-verified" gap="$2.5">
                <XStack items="center" justify="space-between" gap="$2">
                  <Text fontSize="$1" fontWeight="600" color="var(--state-success)">
                    {t('Verified & qualified runs')} ({verifiedRows.length})
                  </Text>
                  <Text fontSize="$1" color="$faint">
                    {t('Complete · frozen commit · full sample')}
                  </Text>
                </XStack>
                {verifiedRows.slice(0, 6).map(renderDeltaRow)}
              </YStack>
            ) : null}

            {unverifiedRows.length > 0 ? (
              <YStack data-slot="benchmark-deltas-unverified" gap="$2.5">
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <Text fontSize="$1" fontWeight="600" color="$soft">
                    {t('Candidate & exploratory runs')} ({unverifiedRows.length})
                  </Text>
                  <Text fontSize="$1" color="$faint">
                    {t('Unqualified or missing frozen commit/full sample')}
                  </Text>
                </XStack>
                {unverifiedRows.slice(0, verifiedRows.length > 0 ? 6 : 10).map(renderDeltaRow)}
              </YStack>
            ) : null}
          </YStack>
        )}
      </YStack>

      {/* Recent Runs Feed */}
      {recentRuns.length > 0 ? (
        <YStack
          data-slot="science-recent-runs"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$3"
          minW={0}
          maxW="100%"
        >
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Recent benchmark runs')}
            </Text>
            <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
              {nonRetractedRuns.length} {t('active in ledger')}
            </Text>
          </XStack>
          <YStack gap="$1">
            {recentRuns.map((run) => {
              const primary = pickPrimaryMeasure(run.measures)
              const tier = classifyDeltaTier(run)
              return (
                <XStack
                  key={run.id}
                  items="center"
                  justify="space-between"
                  flexWrap="wrap"
                  gap="$2"
                  py="$2"
                  borderBottomWidth={1}
                  borderColor="$edge"
                >
                  <YStack flex={1} minW={0} flexBasis={180} gap={2}>
                    <XStack items="center" gap="$1.5" flexWrap="wrap">
                      <Text fontSize="$2" fontWeight="500" color="$ink" fontFamily="$mono" numberOfLines={1}>
                        {run.benchmark}
                      </Text>
                      <XStack px="$1.5" py={1} rounded="$2" bg="$hover">
                        <Text
                          fontSize="$1"
                          color={tier === 'verified' ? 'var(--state-success)' : '$faint'}
                        >
                          {tier === 'verified'
                            ? t('Verified')
                            : tier === 'candidate'
                              ? t('Candidate')
                              : t('Exploratory')}
                        </Text>
                      </XStack>
                      <Text fontSize="$1" color="$faint" numberOfLines={1}>
                        {run.study || 'default'}
                      </Text>
                    </XStack>
                    <Text fontSize="$1" color="$soft" numberOfLines={1}>
                      {run.notes || run.system || run.id}
                    </Text>
                  </YStack>
                  <XStack items="center" gap="$2.5" shrink={0}>
                    {primary ? (
                      <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                        {formatScore(primary.score, primary.unit)}
                        {primary.n !== null && primary.of !== null ? ` (${primary.n}/${primary.of})` : ''}
                      </Text>
                    ) : (
                      <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                        {run.answered ?? 0}/{run.questions ?? 0}
                      </Text>
                    )}
                    <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                      {shortDate(run.ended || run.when)}
                    </Text>
                  </XStack>
                </XStack>
              )
            })}
          </YStack>
        </YStack>
      ) : null}
    </YStack>
  )
}
