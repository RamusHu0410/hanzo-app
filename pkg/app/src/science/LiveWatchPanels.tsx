'use client'

import { useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Text } from '@hanzo/ui'
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react'
import { buildShootoutLeaderboard, extractRunMetrics, parseScientistBy } from './api'
import type {
  ExpectedRunsSummary,
  RunRecord,
  ScienceProgramsState,
  StudyRecord,
} from './types'

const RUNS_PER_PAGE = 20

function fmtPct(v: number | null): string {
  return v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`
}

function fmtDelta(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—'
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)} pp`
}

function shortId(s: string, max = 18): string {
  if (!s) return '—'
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`
}

function fmtTime(ts?: string): string {
  if (!ts) return '—'
  const ms = Date.parse(ts)
  if (Number.isNaN(ms)) return ts
  const sec = Math.floor((Date.now() - ms) / 1000)
  if (sec >= 0 && sec < 60) return `${sec}s ago`
  if (sec >= 60 && sec < 3600) return `${Math.floor(sec / 60)}m ago`
  if (sec >= 3600 && sec < 86400) return `${Math.floor(sec / 3600)}h ago`
  return new Date(ms).toLocaleString()
}

function Pill({
  label,
  emphasis = 'muted',
}: {
  label: string
  emphasis?: 'strong' | 'soft' | 'muted'
}) {
  return (
    <XStack
      px="$2"
      py={2}
      rounded="$2"
      bg={emphasis === 'strong' ? '$raised' : '$hover'}
      borderWidth={emphasis === 'strong' ? 1 : 0}
      borderColor="$edge"
      items="center"
    >
      <Text
        fontSize="$1"
        fontFamily="$mono"
        fontWeight={emphasis === 'strong' ? '600' : '400'}
        color={emphasis === 'muted' ? '$quiet' : '$ink'}
      >
        {label}
      </Text>
    </XStack>
  )
}

export function LiveWatchPanels({
  runs,
  studies,
  expectedRuns,
  sciencePrograms,
}: {
  runs: readonly RunRecord[]
  studies: readonly StudyRecord[]
  expectedRuns: ExpectedRunsSummary
  sciencePrograms: ScienceProgramsState
}) {
  const { t } = useI18n()

  const [query, setQuery] = useState('')
  const [studyFilter, setStudyFilter] = useState('')
  const [agentFilter, setAgentFilter] = useState('')
  const [benchmarkFilter, setBenchmarkFilter] = useState('')
  const [visibilityFilter, setVisibilityFilter] = useState('')
  const [completionFilter, setCompletionFilter] = useState('')
  const [page, setPage] = useState(1)
  const [selectedRunKey, setSelectedRunKey] = useState<string | null>(null)

  const runMeta = useMemo(() => {
    const map = new Map<
      string,
      {
        attr: ReturnType<typeof parseScientistBy>
        metrics: ReturnType<typeof extractRunMetrics>
      }
    >()
    for (const r of runs) {
      map.set(`${r.project ?? 'default'}:${r.id}`, {
        attr: parseScientistBy(r.by),
        metrics: extractRunMetrics(r),
      })
    }
    return map
  }, [runs])

  const shootout = useMemo(() => buildShootoutLeaderboard(runs), [runs])

  const topBenchmarks = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of runs) {
      if (!r.benchmark) continue
      counts.set(r.benchmark, (counts.get(r.benchmark) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([name]) => name)
  }, [runs])

  const topStudies = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of runs) {
      if (!r.study) continue
      counts.set(r.study, (counts.get(r.study) ?? 0) + 1)
    }
    for (const s of studies) {
      if (s.id && !counts.has(s.id)) counts.set(s.id, 0)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([id]) => id)
  }, [runs, studies])

  const filteredRuns = useMemo(() => {
    const q = query.trim().toLowerCase()
    return runs.filter((r) => {
      if (studyFilter && r.study !== studyFilter) return false
      if (benchmarkFilter && r.benchmark !== benchmarkFilter) return false
      if (visibilityFilter && (r.visibility || 'private').toLowerCase() !== visibilityFilter) return false
      if (completionFilter && (r.completion || 'unknown').toLowerCase() !== completionFilter) return false
      const attr = runMeta.get(`${r.project ?? 'default'}:${r.id}`)?.attr
      if (agentFilter && attr?.label !== agentFilter) return false
      if (q) {
        const hay = `${r.id} ${r.study ?? ''} ${r.benchmark} ${r.system ?? ''} ${r.version ?? ''} ${r.by ?? ''} ${r.notes ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [runs, runMeta, query, studyFilter, agentFilter, benchmarkFilter, visibilityFilter, completionFilter])

  const pageCount = Math.max(1, Math.ceil(filteredRuns.length / RUNS_PER_PAGE))
  const safePage = Math.min(page, pageCount)
  const visibleRuns = useMemo(
    () => filteredRuns.slice((safePage - 1) * RUNS_PER_PAGE, safePage * RUNS_PER_PAGE),
    [filteredRuns, safePage],
  )

  const selectedRun = useMemo(
    () =>
      selectedRunKey
        ? runs.find((r) => `${r.project ?? 'default'}:${r.id}` === selectedRunKey) ?? null
        : null,
    [runs, selectedRunKey],
  )

  const hasFilters = Boolean(
    query || studyFilter || agentFilter || benchmarkFilter || visibilityFilter || completionFilter,
  )

  const clearFilters = () => {
    setQuery('')
    setStudyFilter('')
    setAgentFilter('')
    setBenchmarkFilter('')
    setVisibilityFilter('')
    setCompletionFilter('')
    setPage(1)
  }

  return (
    <YStack data-slot="science-live-watch" gap="$4" width="100%" maxW="100%">
      {/* 1. Live Science Programs Strip (/v1/science/programs) */}
      {sciencePrograms.available && sciencePrograms.programs.length > 0 ? (
        <YStack
          data-slot="science-programs-panel"
          p="$3.5"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          gap="$2.5"
        >
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
            <XStack items="center" gap="$2">
              <Layers size={15} aria-hidden />
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Active Science Programs')}
              </Text>
            </XStack>
            <Pill label={`/v1/science/programs · ${sciencePrograms.programs.length}`} emphasis="strong" />
          </XStack>
          <XStack gap="$2" flexWrap="wrap">
            {sciencePrograms.programs.map((prog) => (
              <YStack
                key={prog.id}
                data-slot={`science-program-${prog.id}`}
                p="$2.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$hover"
                flex={1}
                flexBasis={200}
                minW={170}
                maxW="100%"
                gap={2}
              >
                <XStack items="center" justify="space-between" gap="$2">
                  <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                    {prog.name}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                    {prog.id}
                  </Text>
                </XStack>
                {prog.charter ? (
                  <Text fontSize="$1" color="$soft" numberOfLines={2}>
                    {prog.charter}
                  </Text>
                ) : null}
              </YStack>
            ))}
          </XStack>
        </YStack>
      ) : null}

      {/* 2. Agent Shootout Leaderboard (scientist/v1) */}
      <YStack
        data-slot="science-shootout-leaderboard"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        gap="$3"
      >
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack flex={1} minW={200} gap={2}>
            <XStack items="center" gap="$2">
              <Trophy size={15} aria-hidden />
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Agent Shootout Leaderboard')}
              </Text>
            </XStack>
            <Text fontSize="$1" color="$quiet">
              {t('Ranked dynamically from structured scientist/v1 JSON in run.by · Click a scientist to filter Live Runs')}
            </Text>
          </YStack>
          <Pill label={`${shootout.length} ${t('scientists')}`} emphasis="strong" />
        </XStack>

        {shootout.length === 0 ? (
          <Text fontSize="$2" color="$quiet">
            {t('No scientist/v1 attributed runs recorded yet.')}
          </Text>
        ) : (
          <YStack gap="$2">
            {shootout.map((row, idx) => {
              const active = agentFilter === row.label
              return (
                <XStack
                  key={row.key}
                  data-slot={`shootout-row-${row.key}`}
                  render="button"
                  onClick={() => {
                    setAgentFilter(active ? '' : row.label)
                    setPage(1)
                  }}
                  p="$3"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  bg={active ? '$raised' : 'transparent'}
                  hoverStyle={{ bg: '$hover' }}
                  cursor="pointer"
                  items="center"
                  justify="space-between"
                  flexWrap="wrap"
                  gap="$2.5"
                  width="100%"
                  $platform-web={{ textAlign: 'left' }}
                >
                  <XStack items="center" gap="$2.5" flex={1} minW={200}>
                    <Text fontSize="$2" fontWeight="700" fontFamily="$mono" color="$ink">
                      #{idx + 1}
                    </Text>
                    <YStack flex={1} minW={0} gap={2}>
                      <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink" numberOfLines={1}>
                        {row.label}
                      </Text>
                      <Text fontSize="$1" color="$quiet" numberOfLines={1}>
                        {row.harness}
                        {row.protocols.length > 0 ? ` · ${row.protocols.join(', ')}` : ''}
                        {' · '}
                        {fmtTime(row.latestWhen)}
                      </Text>
                    </YStack>
                  </XStack>

                  <XStack items="center" gap="$1.5" flexWrap="wrap">
                    <Pill label={`${row.totalRuns} runs (${row.completeRuns}C/${row.partialRuns}P)`} emphasis="soft" />
                    {row.bestAimePct !== null ? <Pill label={`AIME ${fmtPct(row.bestAimePct)}`} emphasis="strong" /> : null}
                    {row.bestGpqaPct !== null ? <Pill label={`GPQA ${fmtPct(row.bestGpqaPct)}`} emphasis="strong" /> : null}
                    {row.bestLcbPct !== null ? <Pill label={`LCB ${fmtPct(row.bestLcbPct)}`} emphasis="soft" /> : null}
                    {row.bestDeltaPp !== null ? <Pill label={`Δ ${fmtDelta(row.bestDeltaPp)}`} emphasis="strong" /> : null}
                  </XStack>
                </XStack>
              )
            })}
          </YStack>
        )}
      </YStack>

      {/* 3. Confirmatory Expected Runs / Promotion Gate Watch */}
      <YStack
        data-slot="science-expected-runs"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        gap="$3"
      >
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack flex={1} minW={200} gap={2}>
            <XStack items="center" gap="$2">
              {expectedRuns.missing > 0 || expectedRuns.unresolved > 0 ? (
                <ShieldAlert size={15} aria-hidden />
              ) : (
                <CheckCircle2 size={15} aria-hidden />
              )}
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Confirmatory Expected Runs & Promotion Gate Watch')}
              </Text>
            </XStack>
            <Text fontSize="$1" color="$quiet">
              {t('Reconciled live from GET /v1/research/expected-runs · Click any study to filter Live Runs')}
            </Text>
          </YStack>
          <XStack items="center" gap="$1.5" flexWrap="wrap">
            <Pill label={`${expectedRuns.complete} complete`} emphasis="strong" />
            <Pill label={`${expectedRuns.missing} missing`} emphasis={expectedRuns.missing > 0 ? 'strong' : 'muted'} />
            <Pill label={`${expectedRuns.unresolved} unresolved`} emphasis={expectedRuns.unresolved > 0 ? 'soft' : 'muted'} />
          </XStack>
        </XStack>

        {expectedRuns.data.length === 0 ? (
          <Text fontSize="$2" color="$quiet">
            {t('No pre-registered expected runs in this workspace yet.')}
          </Text>
        ) : (
          <YStack gap="$2">
            {expectedRuns.data.map((er) => (
              <XStack
                key={`${er.project}:${er.run_id}:${er.study}`}
                data-slot={`expected-run-${er.run_id}`}
                p="$3"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                items="flex-start"
                justify="space-between"
                flexWrap="wrap"
                gap="$2.5"
              >
                <YStack flex={1} minW={210} gap={2}>
                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Pill label={er.status || 'unknown'} emphasis={er.status === 'complete' ? 'strong' : 'soft'} />
                    <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink">
                      {er.run_id}
                    </Text>
                  </XStack>
                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => {
                        setStudyFilter(er.study)
                        setPage(1)
                      }}
                    >
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        study: {er.study}
                      </Text>
                    </Button>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      benchmark: {er.benchmark}
                    </Text>
                  </XStack>
                  {er.detail ? (
                    <Text fontSize="$1" color="$quiet" numberOfLines={2}>
                      {er.detail}
                    </Text>
                  ) : null}
                </YStack>
                <YStack items="flex-end" gap={2}>
                  <Text fontSize="$1" fontFamily="$mono" color="$soft">
                    {shortId(er.candidate, 20)}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                    {shortId(er.planned_by, 16)} · {fmtTime(er.planned_at)}
                  </Text>
                </YStack>
              </XStack>
            ))}
          </YStack>
        )}
      </YStack>

      {/* 4. Live Runs Explorer (Newest-First, Paginated, Expandable Run Detail Drawer) */}
      <YStack
        data-slot="science-live-runs"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        gap="$3"
      >
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack flex={1} minW={200} gap={2}>
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Live Runs Explorer')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('Showing {shown} of {total} recorded runs (newest first) · Click any run to inspect full notes and measures', {
                shown: filteredRuns.length,
                total: runs.length,
              })}
            </Text>
          </YStack>
          {hasFilters ? (
            <Button size="sm" variant="outline" data-slot="runs-clear-filters" onPress={clearFilters}>
              <X size={13} aria-hidden />
              {t('Clear filters')}
            </Button>
          ) : null}
        </XStack>

        {/* Search & Quick Filter Chips */}
        <YStack gap="$2">
          <XStack items="center" gap="$2" flexWrap="wrap">
            <XStack items="center" gap="$1.5" flex={1} minW={200}>
              <Search size={14} aria-hidden />
              <Input
                flex={1}
                data-slot="runs-search-input"
                value={query}
                onChangeText={(v: string) => {
                  setQuery(v)
                  setPage(1)
                }}
                placeholder={t('Filter run ID, study, benchmark, scientist, notes…')}
              />
            </XStack>
            <XStack items="center" gap="$1" flexWrap="wrap">
              {(['', 'complete', 'partial', 'unknown'] as const).map((comp) => (
                <Button
                  key={comp || 'all-comp'}
                  size="sm"
                  variant={completionFilter === comp ? 'outline' : 'ghost'}
                  onPress={() => {
                    setCompletionFilter(comp)
                    setPage(1)
                  }}
                >
                  {comp || t('All status')}
                </Button>
              ))}
            </XStack>
            <XStack items="center" gap="$1" flexWrap="wrap">
              {(['', 'private', 'public'] as const).map((vis) => (
                <Button
                  key={vis || 'all-vis'}
                  size="sm"
                  variant={visibilityFilter === vis ? 'outline' : 'ghost'}
                  onPress={() => {
                    setVisibilityFilter(vis)
                    setPage(1)
                  }}
                >
                  {vis || t('All vis')}
                </Button>
              ))}
            </XStack>
          </XStack>

          {/* Study & Benchmark quick chips */}
          {topStudies.length > 0 ? (
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <Text fontSize="$1" color="$quiet">
                {t('Studies:')}
              </Text>
              {topStudies.map((sid) => {
                const on = studyFilter === sid
                return (
                  <Button
                    key={sid}
                    size="sm"
                    variant={on ? 'outline' : 'ghost'}
                    onPress={() => {
                      setStudyFilter(on ? '' : sid)
                      setPage(1)
                    }}
                  >
                    <Text fontSize="$1" fontFamily="$mono">
                      {shortId(sid, 26)}
                    </Text>
                  </Button>
                )
              })}
            </XStack>
          ) : null}

          {topBenchmarks.length > 0 ? (
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <Text fontSize="$1" color="$quiet">
                {t('Benchmarks:')}
              </Text>
              {topBenchmarks.map((bm) => {
                const on = benchmarkFilter === bm
                return (
                  <Button
                    key={bm}
                    size="sm"
                    variant={on ? 'outline' : 'ghost'}
                    onPress={() => {
                      setBenchmarkFilter(on ? '' : bm)
                      setPage(1)
                    }}
                  >
                    <Text fontSize="$1" fontFamily="$mono">
                      {shortId(bm, 24)}
                    </Text>
                  </Button>
                )
              })}
            </XStack>
          ) : null}

          {studyFilter || agentFilter || benchmarkFilter ? (
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              {studyFilter ? <Pill label={`study=${studyFilter}`} emphasis="strong" /> : null}
              {agentFilter ? <Pill label={`scientist=${agentFilter}`} emphasis="strong" /> : null}
              {benchmarkFilter ? <Pill label={`benchmark=${benchmarkFilter}`} emphasis="strong" /> : null}
            </XStack>
          ) : null}
        </YStack>

        {/* Expandable Run Detail Drawer */}
        {selectedRun ? (
          <RunDetailCard run={selectedRun} onClose={() => setSelectedRunKey(null)} />
        ) : null}

        {/* Paginated Run Rows */}
        {visibleRuns.length === 0 ? (
          <Text fontSize="$2" color="$quiet">
            {t('No runs match the active filters.')}
          </Text>
        ) : (
          <YStack gap="$2">
            {visibleRuns.map((run) => {
              const key = `${run.project ?? 'default'}:${run.id}`
              const meta = runMeta.get(key)
              const attr = meta?.attr ?? parseScientistBy(run.by)
              const metrics = meta?.metrics ?? extractRunMetrics(run)
              const expanded = selectedRunKey === key
              return (
                <YStack
                  key={key}
                  data-slot={`live-run-row-${run.id}`}
                  render="button"
                  onClick={() => setSelectedRunKey(expanded ? null : key)}
                  p="$3"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  bg={expanded ? '$raised' : 'transparent'}
                  hoverStyle={{ bg: '$hover' }}
                  cursor="pointer"
                  gap="$2"
                  width="100%"
                  $platform-web={{ textAlign: 'left' }}
                >
                  <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
                    <XStack items="center" gap="$1.5" flex={1} minW={200}>
                      {expanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                      <YStack flex={1} minW={0} gap={2}>
                        <Text fontSize="$2" fontWeight="600" fontFamily="$mono" color="$ink" numberOfLines={1}>
                          {run.id}
                        </Text>
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                          {run.study || '—'} · {run.benchmark || '—'}
                          {run.answered != null && run.questions != null
                            ? ` · ${run.answered}/${run.questions}`
                            : ''}
                        </Text>
                      </YStack>
                    </XStack>

                    <XStack items="center" gap="$1.5" flexWrap="wrap">
                      <Pill label={run.completion || 'unknown'} emphasis={run.completion === 'complete' ? 'strong' : 'soft'} />
                      <Pill label={run.visibility || 'private'} emphasis="muted" />
                      <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                        {fmtTime(run.when || run.ended)}
                      </Text>
                    </XStack>
                  </XStack>

                  <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                    <Text fontSize="$1" fontFamily="$mono" color={attr.kind === 'scientist/v1' ? '$ink' : '$quiet'}>
                      {attr.label}
                      {attr.protocol ? ` · ${attr.protocol}` : ''}
                    </Text>
                    <XStack items="center" gap="$1" flexWrap="wrap">
                      {metrics.chips.length > 0 ? (
                        metrics.chips.slice(0, 5).map((chip) => (
                          <Pill key={chip} label={chip} emphasis="soft" />
                        ))
                      ) : (
                        <Text fontSize="$1" color="$quiet">
                          {run.measures?.length ? `${run.measures.length} measures` : '—'}
                        </Text>
                      )}
                    </XStack>
                  </XStack>
                </YStack>
              )
            })}
          </YStack>
        )}

        {/* Pagination */}
        {pageCount > 1 ? (
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2" pt="$1">
            <Text fontSize="$1" fontFamily="$mono" color="$quiet">
              {t('Page {page} of {pages} ({total} runs)', {
                page: safePage,
                pages: pageCount,
                total: filteredRuns.length,
              })}
            </Text>
            <XStack items="center" gap="$1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onPress={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={13} aria-hidden />
                {t('Prev')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={safePage >= pageCount}
                onPress={() => setPage((p) => Math.min(pageCount, p + 1))}
              >
                {t('Next')}
                <ChevronRight size={13} aria-hidden />
              </Button>
            </XStack>
          </XStack>
        ) : null}
      </YStack>
    </YStack>
  )
}

function RunDetailCard({ run, onClose }: { run: RunRecord; onClose: () => void }) {
  const { t } = useI18n()
  const attr = parseScientistBy(run.by)
  const metrics = extractRunMetrics(run)

  return (
    <YStack
      data-slot="live-run-detail-drawer"
      p="$3.5"
      rounded="$3"
      borderWidth={1}
      borderColor="$edge"
      bg="$raised"
      gap="$2.5"
    >
      <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
        <YStack flex={1} minW={200} gap={2}>
          <XStack items="center" gap="$1.5" flexWrap="wrap">
            <Text fontSize="$3" fontWeight="600" fontFamily="$mono" color="$ink">
              {run.id}
            </Text>
            <Pill label={run.completion || 'unknown'} emphasis="strong" />
            <Pill label={run.visibility || 'private'} emphasis="muted" />
            {run.baseline ? <Pill label="baseline" emphasis="soft" /> : null}
          </XStack>
          <Text fontSize="$1" fontFamily="$mono" color="$soft">
            study={run.study || '—'} · benchmark={run.benchmark || '—'} · split={run.split || '—'} · system=
            {run.system || '—'}
            {run.version ? ` (${run.version})` : ''}
          </Text>
        </YStack>
        <Button size="sm" variant="outline" onPress={onClose}>
          <X size={13} aria-hidden />
          {t('Close')}
        </Button>
      </XStack>

      {metrics.chips.length > 0 ? (
        <XStack gap="$1.5" flexWrap="wrap">
          {metrics.chips.map((c) => (
            <Pill key={c} label={c} emphasis="strong" />
          ))}
        </XStack>
      ) : null}

      <XStack gap="$4" flexWrap="wrap">
        <YStack gap={2} flex={1} minW={200}>
          <Text fontSize="$1" fontWeight="600" color="$quiet">
            {t('Scientist Attribution')}
          </Text>
          <Text fontSize="$2" fontFamily="$mono" color="$ink">
            {attr.label}
            {attr.harness ? ` (${attr.harness}${attr.harnessRevision ? `/${attr.harnessRevision}` : ''})` : ''}
          </Text>
          {attr.protocol || attr.trial ? (
            <Text fontSize="$1" fontFamily="$mono" color="$quiet">
              protocol={attr.protocol || '—'} · trial={attr.trial || '—'}
              {attr.mcpVersion ? ` · mcp=${attr.mcpVersion}` : ''}
              {attr.cliVersion ? ` · cli=${attr.cliVersion}` : ''}
            </Text>
          ) : null}
        </YStack>
        <YStack gap={2} flex={1} minW={200}>
          <Text fontSize="$1" fontWeight="600" color="$quiet">
            {t('Timing & Provenance')}
          </Text>
          <Text fontSize="$2" fontFamily="$mono" color="$ink">
            started={run.when || '—'} · ended={run.ended || '—'}
          </Text>
          <Text fontSize="$1" fontFamily="$mono" color="$quiet">
            answered={run.answered ?? '—'}/{run.questions ?? '—'}
            {run.commit ? ` · commit=${run.commit}` : ''}
          </Text>
        </YStack>
      </XStack>

      {run.notes ? (
        <YStack gap={2}>
          <Text fontSize="$1" fontWeight="600" color="$quiet">
            {t('Notes')}
          </Text>
          <Text fontSize="$2" color="$soft">
            {run.notes}
          </Text>
        </YStack>
      ) : null}

      <YStack gap="$1">
        <Text fontSize="$1" fontWeight="600" color="$quiet">
          {t('Measures')} ({run.measures?.length ?? 0})
        </Text>
        {run.measures && run.measures.length > 0 ? (
          <YStack gap="$1">
            {run.measures.map((m, i) => (
              <XStack
                key={`${m.category}:${m.metric}:${i}`}
                justify="space-between"
                items="center"
                gap="$2"
                py="$1"
                borderBottomWidth={1}
                borderColor="$edge"
                flexWrap="wrap"
              >
                <Text fontSize="$1" fontFamily="$mono" color="$ink">
                  {m.category ? `${m.category} / ` : ''}
                  {m.metric}
                </Text>
                <XStack gap="$2" items="center">
                  <Text fontSize="$1" fontWeight="600" fontFamily="$mono" color="$ink">
                    {Number.isFinite(m.value) ? m.value : '—'}
                  </Text>
                  {m.n != null || m.of != null ? (
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      ({m.n ?? '—'}/{m.of ?? '—'})
                    </Text>
                  ) : null}
                  {m.lo != null && m.hi != null ? (
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      [{m.lo}, {m.hi}]
                    </Text>
                  ) : null}
                </XStack>
              </XStack>
            ))}
          </YStack>
        ) : (
          <Text fontSize="$1" color="$quiet">
            {t('No numeric measures attached to this run.')}
          </Text>
        )}
      </YStack>
    </YStack>
  )
}
