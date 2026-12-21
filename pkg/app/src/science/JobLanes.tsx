'use client'

import { useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Text } from '@hanzo/ui'
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleX,
  Clock,
  Copy,
  Pause,
  Play,
  Search,
  Square,
  TriangleAlert,
} from 'lucide-react'
import {
  deriveMachineLanes,
  filterJobs,
  formatQueueLabel,
  isCancelablePhase,
  JOB_STATUS_FILTERS,
  lanes,
  lanesOf,
  phase,
  span,
  type JobDiagnostics,
  type JobStatusFilter,
  type Lane,
  type Phase,
} from './queue'
import type { FleetWorker, WorkflowActivity } from './types'

const LANE_PREVIEW_ROWS = 1
const MAX_VISIBLE_ROWS = 50
const icons = { queued: Clock, running: Play, deferred: Pause, failed: CircleX, done: Check } as const

function dotToken(p: Phase): '$good' | '$bad' | '$ink' | '$soft' | '$quiet' {
  if (p === 'running') return '$good'
  if (p === 'failed') return '$bad'
  if (p === 'queued') return '$ink'
  if (p === 'deferred') return '$soft'
  return '$quiet'
}

function laneToFilter(lane: Lane): JobStatusFilter {
  return lane === 'done' ? 'completed' : lane
}

function DiagnosticNotice({
  banner,
  expanded,
  onToggle,
}: {
  banner: NonNullable<JobDiagnostics['banner']>
  expanded: boolean
  onToggle: () => void
}) {
  const { t } = useI18n()
  const isBad = banner.tone === 'bad'
  return (
    <YStack
      gap="$1.5"
      p="$2.5"
      rounded="$2"
      bg="$sunken"
      borderWidth={1}
      borderColor={isBad ? '$bad' : '$edge'}
    >
      <XStack items="flex-start" justify="space-between" gap="$2">
        <XStack items="flex-start" gap="$1.5" flex={1} minW={0}>
          <XStack pt="$0.5" shrink={0}>
            <TriangleAlert size={13} aria-hidden />
          </XStack>
          <Text fontSize="$1" color={isBad ? '$bad' : '$ink'} flex={1} minW={0}>
            {banner.summary}
          </Text>
        </XStack>
        {banner.rawDetail ? (
          <Button
            size="sm"
            variant="ghost"
            onPress={onToggle}
            aria-expanded={expanded}
          >
            {expanded ? t('Hide detail') : t('Full detail')}
          </Button>
        ) : null}
      </XStack>
      {expanded && banner.rawDetail ? (
        <YStack p="$2" rounded="$xs" bg="$hover" maxH={160} overflowY="auto">
          <Text fontSize="$1" color="$soft" fontFamily="$mono">
            {banner.rawDetail}
          </Text>
        </YStack>
      ) : null}
    </YStack>
  )
}

function JobRowCard({
  diag,
  rawJob,
  expanded,
  onToggleInspect,
  onCancel,
  canceling,
}: {
  diag: JobDiagnostics
  rawJob: WorkflowActivity
  expanded: boolean
  onToggleInspect: () => void
  onCancel?: (job: WorkflowActivity) => void
  canceling: boolean
}) {
  const { t } = useI18n()
  const [showRawBanner, setShowRawBanner] = useState(false)
  const [copied, setCopied] = useState(false)
  const canCancel = Boolean(onCancel && isCancelablePhase(diag.phase))

  const handleCopyCommand = () => {
    if (!diag.command) return
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(diag.command).then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      }).catch(() => {})
    }
  }

  const Chevron = expanded ? ChevronDown : ChevronRight

  return (
    <YStack
      data-slot={`queue-job-row-${diag.activityId}`}
      gap="$2"
      p="$3"
      rounded="$3"
      borderWidth={1}
      borderColor={expanded ? 'var(--border-strong)' : '$edge'}
      bg={expanded ? '$raised' : '$panel'}
    >
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$2" flex={1} minW={200}>
          <XStack width={8} height={8} rounded="$10" bg={dotToken(diag.phase)} shrink={0} aria-hidden />
          <YStack flex={1} minW={0} gap="$0.5">
            <XStack items="center" gap="$2" flexWrap="wrap">
              <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                {diag.title}
              </Text>
              <Text fontSize="$1" color="$quiet" fontFamily="$mono" numberOfLines={1}>
                {diag.activityId}
              </Text>
            </XStack>
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$hover">
                <Text fontSize="$1" fontWeight="600" color={diag.phase === 'failed' ? '$bad' : '$ink'} fontFamily="$mono">
                  {diag.statusLabel}
                </Text>
              </XStack>
              {diag.backend ? (
                <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$raised" borderWidth={1} borderColor="$edge">
                  <Text fontSize="$1" fontWeight="600" color="$ink" fontFamily="$mono">
                    {diag.backend}
                  </Text>
                </XStack>
              ) : null}
              <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$hover">
                <Text fontSize="$1" color="$soft" fontFamily="$mono">
                  {formatQueueLabel(diag.taskQueue)}
                </Text>
              </XStack>
              {diag.workerIdentity ? (
                <Text fontSize="$1" color="$soft" fontFamily="$mono">
                  {diag.workerIdentity}
                </Text>
              ) : null}
              <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                #{diag.attempt}
                {diag.deferCount > 0 ? ` · ${diag.deferCount}× ${t('deferred')}` : ''}
              </Text>
            </XStack>
          </YStack>
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <YStack items="flex-end" gap="$0.5">
            {diag.ageMs !== null ? (
              <Text fontSize="$1" color="$ink" fontFamily="$mono">
                {diag.phase === 'running'
                  ? `${t('running')} ${span(diag.ageMs)}`
                  : diag.phase === 'queued' || diag.phase === 'deferred'
                    ? `${t('age')} ${span(diag.ageMs)}`
                    : span(diag.ageMs)}
              </Text>
            ) : null}
            {diag.heartbeatAgeMs !== null ? (
              <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                {t('hb')} {span(diag.heartbeatAgeMs)} {t('ago')}
              </Text>
            ) : null}
          </YStack>

          <Button
            size="sm"
            variant="ghost"
            data-slot={`inspect-job-${diag.activityId}`}
            aria-expanded={expanded}
            onPress={onToggleInspect}
          >
            <Chevron size={13} aria-hidden />
            {t('Inspect')}
          </Button>

          {canCancel ? (
            <Button
              size="sm"
              variant="outline"
              data-slot={`queue-cancel-job-${diag.activityId}`}
              disabled={canceling}
              onPress={() => onCancel?.(rawJob)}
            >
              <Square size={12} aria-hidden />
              {canceling ? t('Canceling…') : t('Cancel')}
            </Button>
          ) : null}
        </XStack>
      </XStack>

      {diag.banner ? (
        <DiagnosticNotice
          banner={diag.banner}
          expanded={showRawBanner}
          onToggle={() => setShowRawBanner((v) => !v)}
        />
      ) : null}

      {expanded ? (
        <YStack
          data-slot={`job-inspect-drawer-${diag.activityId}`}
          gap="$2.5"
          pt="$2"
          borderTopWidth={1}
          borderColor="$edge"
        >
          <XStack gap="$3" flexWrap="wrap">
            <YStack gap="$0.5" minW={130}>
              <Text fontSize="$1" color="$quiet">study_id</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">{diag.studyId || '—'}</Text>
            </YStack>
            <YStack gap="$0.5" minW={130}>
              <Text fontSize="$1" color="$quiet">hypothesis_id</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">{diag.hypothesisId || '—'}</Text>
            </YStack>
            <YStack gap="$0.5" minW={120}>
              <Text fontSize="$1" color="$quiet">required_backend</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">{diag.backend || '—'}</Text>
            </YStack>
            <YStack gap="$0.5" minW={110}>
              <Text fontSize="$1" color="$quiet">min_memory_gb</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">
                {diag.minMemoryGb != null ? `${diag.minMemoryGb} GiB` : '—'}
              </Text>
            </YStack>
            <YStack gap="$0.5" minW={130}>
              <Text fontSize="$1" color="$quiet">max_compute_seconds</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">
                {diag.maxComputeSeconds != null ? `${diag.maxComputeSeconds}s` : '—'}
              </Text>
            </YStack>
            <YStack gap="$0.5" minW={120}>
              <Text fontSize="$1" color="$quiet">activity_type</Text>
              <Text fontSize="$1" color="$ink" fontFamily="$mono">{rawJob.activityType}</Text>
            </YStack>
          </XStack>

          {diag.command ? (
            <YStack gap="$1">
              <XStack items="center" justify="space-between" gap="$2">
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">command</Text>
                <Button size="sm" variant="ghost" onPress={handleCopyCommand}>
                  {copied ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                  {copied ? t('Copied') : t('Copy')}
                </Button>
              </XStack>
              <YStack p="$2.5" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge" maxH={140} overflowY="auto">
                <Text fontSize="$1" color="$ink" fontFamily="$mono">
                  {diag.command}
                </Text>
              </YStack>
            </YStack>
          ) : null}

          {rawJob.result !== undefined ? (
            <YStack gap="$1">
              <Text fontSize="$1" color="$quiet" fontFamily="$mono">result</Text>
              <YStack p="$2.5" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge" maxH={160} overflowY="auto">
                <Text fontSize="$1" color="$soft" fontFamily="$mono">
                  {JSON.stringify(rawJob.result, null, 2)}
                </Text>
              </YStack>
            </YStack>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

/**
 * Five lanes, one per state a job can be in, paired with an interactive
 * searchable, machine-grouped queue inspector with inline diagnostics and
 * real cancel controls.
 */
export function JobLanes({
  jobs,
  workers = [],
  now,
  onCancel,
  cancelingIds,
}: {
  jobs: readonly WorkflowActivity[]
  workers?: readonly FleetWorker[]
  now: number
  onCancel?: (job: WorkflowActivity) => void
  cancelingIds?: ReadonlySet<string>
}) {
  const { t } = useI18n()
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>('all')
  const [machineFilter, setMachineFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set())

  const view = useMemo(() => lanesOf(jobs, now, t), [jobs, now, t])
  const rawById = useMemo(() => {
    const map = new Map<string, WorkflowActivity>()
    for (const j of jobs) map.set(`${j.activityId}:${j.runId}`, j)
    return map
  }, [jobs])

  const statusCounts = useMemo(() => {
    const counts: Record<JobStatusFilter, number> = {
      all: jobs.length,
      running: 0,
      queued: 0,
      deferred: 0,
      failed: 0,
      completed: 0,
    }
    for (const j of jobs) {
      const p = phase(j)
      if (p !== 'other') counts[p]++
    }
    return counts
  }, [jobs])

  const machineLanes = useMemo(() => deriveMachineLanes(jobs, workers), [jobs, workers])

  const filtered = useMemo(
    () => filterJobs(jobs, { status: statusFilter, machine: machineFilter, query, now }),
    [jobs, statusFilter, machineFilter, query, now],
  )

  const names: Record<Lane, string> = {
    queued: t('Queued'),
    running: t('Running'),
    deferred: t('Deferred'),
    failed: t('Failed'),
    done: t('Done'),
  }
  const filterLabels: Record<JobStatusFilter, string> = {
    all: t('All'),
    running: t('Running'),
    queued: t('Queued'),
    deferred: t('Waiting / Blocked'),
    failed: t('Failed'),
    completed: t('Completed'),
  }
  const empty: Record<Lane, string> = {
    queued: t('Nothing is waiting.'),
    running: t('No job is running.'),
    deferred: t('No job is being held back.'),
    failed: t('No failures in the last day.'),
    done: t('Nothing finished in the last day.'),
  }

  const toggleInspect = (key: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const hasFilters = statusFilter !== 'all' || machineFilter !== 'all' || query.trim().length > 0

  return (
    <YStack gap="$3">
      <XStack data-slot="science-job-lanes" gap="$2" flexWrap="wrap" role="list" aria-label={t('Jobs by state')}>
        {lanes.map((lane) => {
          const Icon = icons[lane]
          const { total, older, rows } = view[lane]
          const windowed = lane === 'failed' || lane === 'done'
          const mappedFilter = laneToFilter(lane)
          const active = statusFilter === mappedFilter
          const laneDot =
            lane === 'running' ? '$good' : lane === 'failed' ? '$bad' : lane === 'queued' ? '$ink' : lane === 'deferred' ? '$soft' : '$quiet'
          return (
            <YStack
              key={lane}
              render="button"
              data-slot={`science-lane-${lane}`}
              role="listitem"
              aria-label={`${names[lane]} ${total}`}
              aria-pressed={active}
              onClick={() => setStatusFilter((cur) => (cur === mappedFilter ? 'all' : mappedFilter))}
              flex={1}
              flexBasis={180}
              minW={160}
              gap="$2"
              p="$3"
              rounded="$3"
              borderWidth={1}
              borderColor={active ? 'var(--border-strong)' : '$edge'}
              bg={active ? '$raised' : 'transparent'}
              hoverStyle={{ bg: active ? '$raised' : '$hover' }}
              cursor="pointer"
              items="stretch"
            >
              <XStack items="center" gap="$2">
                <XStack width={7} height={7} rounded="$10" bg={laneDot} shrink={0} aria-hidden />
                <Icon size={13} aria-hidden />
                <Text fontSize="$2" fontWeight="600" color="$ink" flex={1}>{names[lane]}</Text>
                <Text fontSize="$5" fontWeight="600" color="$ink" fontFamily="$mono">{total}</Text>
              </XStack>
              {windowed ? (
                <Text fontSize="$1" color="$quiet">
                  {t('Last 24 hours')}{older ? ` · ${older} ${t('older')}` : ''}
                </Text>
              ) : null}
              {rows.length === 0 ? <Text fontSize="$1" color="$quiet">{empty[lane]}</Text> : null}
              {rows.slice(0, LANE_PREVIEW_ROWS).map((row) => (
                <YStack key={row.id} gap="$0.5" borderTopWidth={1} borderColor="$edge" pt="$2">
                  <Text numberOfLines={1} fontSize="$2" color="$ink">{row.title}</Text>
                  <XStack gap="$1.5" items="center">
                    <Text fontSize="$1" color="$soft" fontFamily="$mono">{formatQueueLabel(row.host)}{row.klass ? `.${row.klass}` : ''}</Text>
                    {row.flag ? <TriangleAlert size={11} aria-hidden /> : null}
                  </XStack>
                  <Text numberOfLines={3} fontSize="$1" color={lane === 'failed' || row.flag ? '$bad' : '$quiet'}>
                    {row.detail}
                  </Text>
                </YStack>
              ))}
              {total > LANE_PREVIEW_ROWS ? (
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">+{total - LANE_PREVIEW_ROWS} {t('more')}</Text>
              ) : null}
            </YStack>
          )
        })}
      </XStack>

      {jobs.length > 0 ? (
        <YStack data-slot="science-queue-controls" gap="$2.5">
          <XStack gap="$2" flexWrap="wrap" items="center" justify="space-between">
            <XStack gap="$1.5" flexWrap="wrap" items="center">
              {JOB_STATUS_FILTERS.map((key) => {
                const active = statusFilter === key
                return (
                  <Button
                    key={key}
                    size="sm"
                    variant={active ? 'outline' : 'ghost'}
                    bg={active ? '$raised' : 'transparent'}
                    aria-pressed={active}
                    data-slot={`queue-filter-${key}`}
                    onPress={() => setStatusFilter(key)}
                  >
                    <Text fontSize="$1" fontWeight={active ? '600' : '400'} color={active ? '$ink' : '$soft'}>
                      {filterLabels[key]}
                    </Text>
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                      {statusCounts[key]}
                    </Text>
                  </Button>
                )
              })}
            </XStack>

            <XStack items="center" gap="$1.5" flex={1} flexBasis={240} minW={200} maxW={360}>
              <Search size={14} aria-hidden />
              <YStack flex={1} minW={0}>
                <Input
                  data-slot="queue-search-input"
                  aria-label={t('Search queue jobs')}
                  placeholder={t('Search job ID, study, command, machine, backend…')}
                  value={query}
                  onChangeText={setQuery}
                />
              </YStack>
            </XStack>
          </XStack>

          {machineLanes.length > 1 ? (
            <XStack data-slot="queue-machine-lanes" gap="$1.5" flexWrap="wrap" items="center">
              <Text fontSize="$1" color="$quiet">{t('Lane:')}</Text>
              <Button
                size="sm"
                variant={machineFilter === 'all' ? 'outline' : 'ghost'}
                bg={machineFilter === 'all' ? '$raised' : 'transparent'}
                aria-pressed={machineFilter === 'all'}
                onPress={() => setMachineFilter('all')}
              >
                <Text fontSize="$1" fontFamily="$mono" color={machineFilter === 'all' ? '$ink' : '$soft'}>
                  {t('All')} ({jobs.length})
                </Text>
              </Button>
              {machineLanes.map((lane) => {
                const active = machineFilter === lane.key
                const activeCount = lane.running + lane.queued + lane.deferred
                return (
                  <Button
                    key={lane.key}
                    size="sm"
                    variant={active ? 'outline' : 'ghost'}
                    bg={active ? '$raised' : 'transparent'}
                    aria-pressed={active}
                    data-slot={`queue-machine-chip-${lane.key}`}
                    onPress={() => setMachineFilter((cur) => (cur === lane.key ? 'all' : lane.key))}
                  >
                    <Text fontSize="$1" fontFamily="$mono" color={active ? '$ink' : '$soft'}>
                      {lane.label}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {activeCount > 0 ? `${activeCount}/${lane.total}` : `${lane.total}`}
                    </Text>
                  </Button>
                )
              })}
            </XStack>
          ) : null}

          {filtered.length === 0 ? (
            <XStack
              data-slot="queue-filtered-empty"
              p="$3"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              items="center"
              justify="space-between"
              flexWrap="wrap"
              gap="$2"
            >
              <Text fontSize="$2" color="$quiet">
                {t('No jobs match the active filters.')}
              </Text>
              {hasFilters ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => {
                    setStatusFilter('all')
                    setMachineFilter('all')
                    setQuery('')
                  }}
                >
                  {t('Clear filters')}
                </Button>
              ) : null}
            </XStack>
          ) : (
            <YStack data-slot="science-queue-list" gap="$2">
              {filtered.slice(0, MAX_VISIBLE_ROWS).map((diag) => {
                const key = `${diag.activityId}:${diag.runId}`
                const rawJob = rawById.get(key)
                if (!rawJob) return null
                return (
                  <JobRowCard
                    key={key}
                    diag={diag}
                    rawJob={rawJob}
                    expanded={expandedIds.has(key)}
                    onToggleInspect={() => toggleInspect(key)}
                    onCancel={onCancel}
                    canceling={Boolean(cancelingIds?.has(diag.activityId))}
                  />
                )
              })}
              {filtered.length > MAX_VISIBLE_ROWS ? (
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                  {t('Showing')} {MAX_VISIBLE_ROWS} / {filtered.length}
                </Text>
              ) : null}
            </YStack>
          )}
        </YStack>
      ) : null}
    </YStack>
  )
}
