'use client'

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react'
import type { MeasurePoint, RunRecord, ScienceTab } from './types'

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

function pickPrimaryMeasure(measures?: readonly MeasurePoint[]): {
  metric: string
  score: number
  unit: string
  max: number
  n: number | null
  of: number | null
} | null {
  if (!measures || measures.length === 0) return null
  const finite = measures.filter((m) => Number.isFinite(m.value))
  if (finite.length === 0) return null

  let chosen: MeasurePoint | undefined
  for (const key of PRIMARY_METRICS) {
    chosen = finite.find((m) => m.metric.toLowerCase() === key)
    if (chosen) break
  }
  if (!chosen) {
    chosen =
      finite.find((m) => /pass|acc|score|rate|recall|f1/i.test(m.metric)) ?? finite[0]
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

  if (isRate) {
    if (score >= 0 && score <= 1 && !lower.includes('pct')) {
      score = score * 100
    }
    unit = '%'
    max = Math.max(100, score)
  } else if (lower.includes('net_score') || lower.includes('score')) {
    unit = ' pts'
    max = Math.max(100, Math.abs(score))
  } else {
    max = Math.max(1, Math.abs(score))
  }

  return {
    metric: chosen.metric,
    score: Math.round(score * 100) / 100,
    unit,
    max,
    n: typeof chosen.n === 'number' ? chosen.n : null,
    of: typeof chosen.of === 'number' ? chosen.of : null,
  }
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
  const groups = new Map<string, Array<{ run: RunRecord; primary: NonNullable<ReturnType<typeof pickPrimaryMeasure>>; ts: number }>>()

  for (const run of runs) {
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
    const baselineScore = baseline ? baseline.primary.score : null
    const rawDelta = baselineScore !== null ? Math.round((latest.primary.score - baselineScore) * 100) / 100 : null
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
  const suffix = unit === '%' ? ' ppt' : unit
  const num = Number.isInteger(delta) ? String(delta) : delta.toFixed(1)
  return `${sign}${num}${suffix}`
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
  const gains = rows.filter((r) => r.direction === 'gain').length
  const losses = rows.filter((r) => r.direction === 'loss').length
  const recentRuns = useMemo(
    () =>
      [...runs]
        .sort((a, b) => runTimestamp(b) - runTimestamp(a))
        .slice(0, 8),
    [runs],
  )

  return (
    <YStack data-slot="science-benchmark-deltas" gap="$4">
      {/* Visual Gains & Losses Across Latest Benchmark Runs */}
      <YStack
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3.5"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack gap="$0.5">
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Benchmark results, gains & regressions')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('Live baseline vs. latest scores across recorded /v1/research/runs')}
            </Text>
          </YStack>
          <XStack items="center" gap="$2" flexWrap="wrap">
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <Text fontSize="$1" fontFamily="$mono" color="$ink">
                {rows.length} {t('benchmarks')}
              </Text>
            </XStack>
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <ArrowUpRight size={12} color="var(--state-success)" aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="var(--state-success)">
                +{gains} {t('improved')}
              </Text>
            </XStack>
            <XStack px="$2" py={3} rounded="$2" bg="$hover" items="center" gap="$1">
              <ArrowDownRight size={12} color="var(--state-error)" aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color={losses > 0 ? 'var(--state-error)' : '$quiet'}>
                -{losses} {t('regressed')}
              </Text>
            </XStack>
            <Button size="sm" variant="ghost" onPress={() => onNavigateTab('studies')}>
              {t('Compare in Studies')}
              <ArrowRight size={13} aria-hidden />
            </Button>
          </XStack>
        </XStack>

        {rows.length === 0 ? (
          <Text fontSize="$2" color="$quiet">
            {t('No benchmark runs recorded yet. Run `hanzo eval run --study <id>` or `hanzo-research post` to populate live comparisons.')}
          </Text>
        ) : (
          <YStack gap="$3">
            {rows.slice(0, 10).map((row) => {
              const latestPct = Math.max(0, Math.min(100, (Math.max(0, row.latestScore) / row.max) * 100))
              const basePct =
                row.baselineScore !== null
                  ? Math.max(0, Math.min(100, (Math.max(0, row.baselineScore) / row.max) * 100))
                  : null
              const barColor =
                row.direction === 'gain'
                  ? 'var(--state-success)'
                  : row.direction === 'loss'
                    ? 'var(--state-error)'
                    : 'var(--art-tide)'
              const deltaColor =
                row.direction === 'gain'
                  ? 'var(--state-success)'
                  : row.direction === 'loss'
                    ? 'var(--state-error)'
                    : '$quiet'

              return (
                <YStack
                  key={row.benchmark}
                  data-slot={`benchmark-delta-${row.benchmark}`}
                  render="button"
                  onClick={() => onNavigateTab('studies')}
                  p="$3"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  bg="transparent"
                  gap="$2"
                  cursor="pointer"
                  hoverStyle={{ bg: '$hover' }}
                  $platform-web={{ textAlign: 'left' }}
                >
                  <XStack width="100%" items="center" justify="space-between" flexWrap="wrap" gap="$2">
                    <XStack items="center" gap="$2" flexWrap="wrap" flex={1} minW={180}>
                      <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono">
                        {row.benchmark}
                      </Text>
                      <Text fontSize="$1" color="$quiet">
                        {row.study} · {row.runCount} {row.runCount === 1 ? t('run') : t('runs')}
                      </Text>
                    </XStack>
                    <XStack items="center" gap="$2">
                      {row.n !== null && row.of !== null ? (
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                          {row.n}/{row.of}
                        </Text>
                      ) : null}
                      <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                        {formatScore(row.latestScore, row.unit)}
                      </Text>
                      <XStack px="$2" py={2} rounded="$2" bg="$hover" items="center" gap="$1">
                        {row.direction === 'gain' ? (
                          <ArrowUpRight size={12} color="var(--state-success)" aria-hidden />
                        ) : row.direction === 'loss' ? (
                          <ArrowDownRight size={12} color="var(--state-error)" aria-hidden />
                        ) : (
                          <Minus size={12} color="var(--muted-foreground)" aria-hidden />
                        )}
                        <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color={deltaColor}>
                          {row.delta !== null ? formatDelta(row.delta, row.unit) : t('baseline')}
                        </Text>
                      </XStack>
                    </XStack>
                  </XStack>

                  {basePct !== null && row.baselineScore !== null ? (
                    <XStack width="100%" items="center" gap="$2.5">
                      <Text fontSize="$1" color="$quiet" width={52}>
                        {t('Baseline')}
                      </Text>
                      <YStack flex={1} height={6} rounded={999} bg="$hover" overflow="hidden">
                        <YStack height={6} rounded={999} width={`${Math.max(2, basePct)}%`} bg="var(--white-45)" />
                      </YStack>
                      <Text fontSize="$1" fontFamily="$mono" color="$soft" width={64} text="right">
                        {formatScore(row.baselineScore, row.unit)}
                      </Text>
                    </XStack>
                  ) : null}

                  <XStack width="100%" items="center" gap="$2.5">
                    <Text fontSize="$1" color="$quiet" width={52}>
                      {t('Latest')}
                    </Text>
                    <YStack flex={1} height={8} rounded={999} bg="$hover" overflow="hidden">
                      <YStack height={8} rounded={999} width={`${Math.max(2, latestPct)}%`} bg={barColor} />
                    </YStack>
                    <Text fontSize="$1" fontFamily="$mono" color="$ink" width={64} text="right">
                      {formatScore(row.latestScore, row.unit)}
                    </Text>
                  </XStack>

                  <XStack width="100%" items="center" justify="space-between" gap="$2" flexWrap="wrap">
                    <Text fontSize="$1" color="$quiet" numberOfLines={1} flex={1}>
                      {row.latestSystem}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {shortDate(row.latestWhen)}
                    </Text>
                  </XStack>
                </YStack>
              )
            })}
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
        >
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Recent benchmark runs')}
            </Text>
            <Text fontSize="$1" fontFamily="$mono" color="$quiet">
              {runs.length} {t('total in ledger')}
            </Text>
          </XStack>
          <YStack gap="$1.5">
            {recentRuns.map((run) => {
              const primary = pickPrimaryMeasure(run.measures)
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
                  <YStack flex={1} minW={200} gap={2}>
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Text fontSize="$2" fontWeight="500" color="$ink" fontFamily="$mono">
                        {run.benchmark}
                      </Text>
                      <Text fontSize="$1" color="$quiet">
                        {run.study || 'default'}
                      </Text>
                    </XStack>
                    <Text fontSize="$1" color="$soft" numberOfLines={1}>
                      {run.notes || run.system || run.id}
                    </Text>
                  </YStack>
                  <XStack items="center" gap="$3">
                    {primary ? (
                      <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                        {formatScore(primary.score, primary.unit)}
                        {primary.n !== null && primary.of !== null ? ` (${primary.n}/${primary.of})` : ''}
                      </Text>
                    ) : (
                      <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                        {run.answered ?? 0}/{run.questions ?? 0}
                      </Text>
                    )}
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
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
