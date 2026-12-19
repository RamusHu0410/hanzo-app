'use client'

import { Fragment, useMemo, useState } from 'react'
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
  Activity,
  X,
} from 'lucide-react'
import { buildShootoutLeaderboard, extractRunMetrics, parseScientistBy, scientistFilterKey } from './api'
import type {
  ExpectedRunsSummary,
  RunRecord,
  ScienceProgramsState,
  StudyRecord,
} from './types'

const RUNS_PER_PAGE = 20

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
      maxW="100%"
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

  const [allGates, setAllGates] = useState(false)
  const [allAgents, setAllAgents] = useState(false)
  const outstanding = expectedRuns.missing + expectedRuns.unresolved
  const priorityRuns = useMemo(() => {
    const priority = (state: string) => state === 'missing' ? 0 : state === 'complete' ? 2 : 1
    return [...expectedRuns.data].sort((a,b) => priority(a.status) - priority(b.status))
  }, [expectedRuns.data])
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
      map.set(JSON.stringify([r.project || 'default', r.id]), {
        attr: parseScientistBy(r.by),
        metrics: extractRunMetrics(r),
      })
    }
    return map
  }, [runs])

  const shootout = useMemo(() => buildShootoutLeaderboard(runs), [runs])
  const selectedAgent = shootout.find((a) => a.filterKey === agentFilter)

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
      const attr = runMeta.get(JSON.stringify([r.project || 'default', r.id]))?.attr
      if (agentFilter && (!attr || scientistFilterKey(attr) !== agentFilter)) return false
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
      <XStack flexWrap="wrap" items="stretch" gap="$3" width="100%">
        <YStack width={410} minW={260} maxW="100%" grow={1} shrink={1} gap="$3">
          {sciencePrograms.available && sciencePrograms.programs.length > 0 ? (
            <YStack data-slot="science-programs-panel" gap="$2">
              <XStack items="center" gap="$2">
                <Layers size={15} aria-hidden />
                <Text color="$ink" fontSize="$3" fontWeight="600">{t('Programs')}</Text>
                <Text fontSize="$2" color="$quiet">{sciencePrograms.programs.length}</Text>
              </XStack>
              <XStack gap="$2" flexWrap="wrap">
                {sciencePrograms.programs.map((prog) => (
                  <YStack key={prog.id} data-slot={`science-program-${prog.id}`} rounded="$3" p="$3"
                    width={138} minW={120} maxW="100%" grow={1} shrink={1} gap="$1" bg="$hover">
                    <Text color="$ink" fontSize="$2" fontWeight="600" numberOfLines={2}>{prog.name}</Text>
                    <Text color="$soft" fontSize="$1" numberOfLines={1}>
                      {prog.studiesCount == null ? prog.id : t('{count} studies', { count: prog.studiesCount })}
                    </Text>
                    {prog.charter ? <Text color="$quiet" fontSize="$1" numberOfLines={2}>{prog.charter}</Text> : null}
                  </YStack>
                ))}
              </XStack>
            </YStack>
          ) : null}
          <YStack data-slot="science-expected-runs" gap="$2" p="$3" borderWidth={1} borderColor="$edge" rounded="$3">
            <XStack items="center" gap="$2" flexWrap="wrap">
              {expectedRuns.unavailable || outstanding > 0
                ? <ShieldAlert size={15} aria-hidden /> : <CheckCircle2 size={15} aria-hidden />}
              <Text fontWeight="600" fontSize="$3" color="$ink" flex={1}>{t('Expected runs')}</Text>
              {expectedRuns.total > 0 ? (
                <Text fontFamily="$mono" color="$ink" fontSize="$2">{expectedRuns.complete} / {expectedRuns.total}</Text>
              ) : null}
            </XStack>
            {expectedRuns.unavailable ? (
              <Text role="status" fontSize="$2" color="$quiet">{t('Unable to refresh expected runs. Check again before approving a release.')}</Text>
            ) : null}
            {expectedRuns.total > 0 ? (
              <>
                <XStack height={5} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                  <XStack bg="$ink" rounded="$3" width={`${Math.max(0, Math.min(100, 100 * expectedRuns.complete / expectedRuns.total))}%`} />
                </XStack>
                <XStack flexWrap="wrap" gap="$2.5">
                  <Text fontSize="$1" color="$soft">{t('{count} complete', { count: expectedRuns.complete })}</Text>
                  <Text fontSize="$1" color={expectedRuns.missing ? '$bad' : '$quiet'}>{t('{count} missing', { count: expectedRuns.missing })}</Text>
                  <Text fontSize="$1" color="$quiet">{t('{count} unresolved', { count: expectedRuns.unresolved })}</Text>
                </XStack>
              </>
            ) : expectedRuns.unavailable ? null : (
              <Text fontSize="$2" color="$quiet">{t('No runs have been registered in advance.')}</Text>
            )}
            {priorityRuns.slice(0, allGates ? priorityRuns.length : 3).map((er) => (
              <XStack key={JSON.stringify([er.project, er.run_id, er.study, er.candidate])}
                data-slot={`expected-run-${er.run_id}`} render="button"
                aria-label={t('Filter by study {name}', { name: er.study || er.run_id })}
                aria-pressed={studyFilter === er.study && !!er.study}
                onClick={() => {
                  if (er.study) setStudyFilter(studyFilter === er.study ? '' : er.study)
                  else setQuery(er.run_id)
                  setPage(1)
                }}
                py="$2" gap="$2" borderWidth={0} borderTopWidth={1} borderColor="$edge" cursor="pointer"
                $platform-web={{ textAlign: 'left' }} items="center" hoverStyle={{ bg: '$hover' }}
                bg={studyFilter === er.study && er.study ? '$raised' : 'transparent'}>
                <YStack minW={0} flex={1} gap={2}>
                  <Text fontSize="$2" fontFamily="$mono" color="$ink" numberOfLines={1}>{er.run_id}</Text>
                  <Text fontSize="$1" color="$soft" numberOfLines={1}>{[er.study,er.benchmark,shortId(er.candidate || '',16)].filter(Boolean).join(' · ')}</Text>
                  {er.detail ? <Text fontSize="$1" color="$quiet" numberOfLines={2}>{er.detail}</Text> : null}
                  {er.planned_by ? <Text fontSize="$1" color="$quiet" numberOfLines={1}>
                    {shortId(er.planned_by, 20)} · {fmtTime(er.planned_at)}
                  </Text> : null}
                </YStack>
                <Text color={er.status === 'missing' ? '$bad' : '$soft'} fontSize="$1">{er.status || t('Unknown')}</Text>
              </XStack>
            ))}
            {priorityRuns.length > 3 ? (
              <Button size="sm" variant="ghost" onPress={() => setAllGates((x) => !x)}>
                {allGates ? t('Show fewer') : t('Show all {count}', {count: priorityRuns.length})}
              </Button>
            ) : null}
          </YStack>
        </YStack>
        <YStack data-slot="science-shootout-leaderboard" width={410} minW={260} maxW="100%" grow={1} shrink={1}
          borderWidth={1} borderColor="$edge" rounded="$3" p="$3" gap="$2">
          <XStack items="center" gap="$2">
            <Activity size={15} aria-hidden />
            <Text fontWeight="600" fontSize="$3" color="$ink" flex={1}>{t('Agent activity')}</Text>
            <Text fontSize="$1" color="$quiet">{t('Completed / total')}</Text>
          </XStack>
          {shootout.length > 0 ? (
            <Text color="$soft" fontSize="$2">{t('Select a model and effort to filter runs.')}</Text>
          ) : (
            <Text color="$quiet" fontSize="$2">{t('No agent identities recorded yet.')}</Text>
          )}
          {shootout.slice(0, allAgents ? shootout.length : 5).map((row) => {
            const active = agentFilter === row.filterKey
            const meta = [row.harness, row.harnessRevision, row.modelRevision, row.reasoningEffort].filter(Boolean).join(' · ')
            return (
              <YStack key={row.filterKey} render="button" data-slot={`shootout-row-${row.key}`}
                aria-pressed={active} aria-label={`${row.label} · ${meta}`} py="$2" gap="$1"
                bg={active ? '$raised' : 'transparent'} borderWidth={0} borderTopWidth={1} borderColor="$edge"
                cursor="pointer" hoverStyle={{ bg: '$hover' }} $platform-web={{ textAlign: 'left' }}
                onClick={() => { setAgentFilter(active ? '' : row.filterKey); setPage(1) }}>
                <XStack gap="$2" items="center">
                  <Text flex={1} minW={0} fontWeight="600" fontSize="$2" color="$ink" numberOfLines={1}>{row.label}</Text>
                  {active ? <CheckCircle2 size={14} aria-hidden /> : null}
                  <Text fontFamily="$mono" color="$ink" fontSize="$2">{row.completeRuns} / {row.totalRuns}</Text>
                </XStack>
                <XStack gap="$2" items="center">
                  <Text flex={1} minW={0} fontSize="$1" color="$soft" numberOfLines={1}>{meta}</Text>
                  <Text fontSize="$1" color="$quiet">{fmtTime(row.latestWhen)}</Text>
                </XStack>
                {row.protocols.length ? <Text fontSize="$1" color="$quiet" numberOfLines={1}>{row.protocols.join(' · ')}</Text> : null}
                <XStack height={3} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                  <XStack bg="$ink" rounded="$3" width={`${100 * row.completeRuns / row.totalRuns}%`} />
                </XStack>
              </YStack>
            )
          })}
          {shootout.length > 5 ? (
            <Button size="sm" variant="ghost" onPress={() => setAllAgents((x) => !x)}>
              {allAgents ? t('Show fewer') : t('Show all {count}', {count: shootout.length})}
            </Button>
          ) : null}
        </YStack>
      </XStack>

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
              {t('Runs')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('{shown} of {total} runs · Newest first', {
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
                aria-label={t('Search runs, studies, agents and notes')}
                value={query}
                onChangeText={(v: string) => {
                  setQuery(v)
                  setPage(1)
                }}
                placeholder={t('Search the ledger')}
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
                  {comp || t('Any status')}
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
                  {vis || t('Any visibility')}
                </Button>
              ))}
            </XStack>
          </XStack>

          {/* Study & Benchmark quick chips */}
          {topStudies.length > 0 ? (
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <Text fontSize="$1" color="$quiet">
                {t('Studies')}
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
                {t('Benchmarks')}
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
              {studyFilter ? <Pill label={shortId(studyFilter, 25)} emphasis="strong" /> : null}
              {agentFilter ? <Pill label={[selectedAgent?.label || t('Agent'), selectedAgent?.reasoningEffort].filter(Boolean).join(' · ')} emphasis="strong" /> : null}
              {benchmarkFilter ? <Pill label={shortId(benchmarkFilter, 25)} emphasis="strong" /> : null}
            </XStack>
          ) : null}
        </YStack>

        {/* Paginated Run Rows */}
        {visibleRuns.length === 0 ? (
          <Text fontSize="$2" color="$quiet">
            {t('No runs match the active filters.')}
          </Text>
        ) : (
          <YStack gap="$2">
            {visibleRuns.map((run) => {
              const key = JSON.stringify([run.project || 'default', run.id])
              const meta = runMeta.get(key)
              const attr = meta?.attr ?? parseScientistBy(run.by)
              const metrics = meta?.metrics ?? extractRunMetrics(run)
              const expanded = selectedRunKey === key
              return (
                <Fragment key={key}>
                <YStack
                  aria-expanded={expanded}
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
                      {attr.label}{attr.reasoningEffort ? ` · ${attr.reasoningEffort}` : ''}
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
                {expanded ? <RunDetailCard run={run} onClose={() => setSelectedRunKey(null)} /> : null}
                </Fragment>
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
      maxW="100%" minW={0}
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
            <Text maxW="100%" shrink={1} minW={0} fontSize="$3" fontWeight="600" fontFamily="$mono" color="$ink">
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
            {t('Scientist')}
          </Text>
          <Text fontSize="$2" fontFamily="$mono" color="$ink">
            {attr.label}
            {attr.modelRevision ? ` · ${attr.modelRevision}` : ''}
            {attr.reasoningEffort ? ` · ${attr.reasoningEffort}` : ''}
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
            {t('Time and provenance')}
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
