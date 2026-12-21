'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Spinner, Text } from '@hanzo/ui'
import {
  Cpu,
  FlaskConical,
  Globe,
  Radio,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
export { scienceNav } from './nav'
import { CatalogAppIcon } from '../CatalogAppIcon'
import { CoScientistDialog } from '../CoScientist'
import { PublishWithHanzoDialog } from '../PublishWithHanzo'
import { catalogApp } from '../lib/catalog'
import { useHost } from '../host'
import { go } from '../lib/host'
import { bearer, org as currentOrg } from '../lib/session'
import { useWindowed } from '../windowed'
import {
  activeProject,
  buildResearchSummary,
  canProbeLocalHanzod,
  listActiveCloudLeases,
  listBenchmarks,
  listArtifacts,
  listClaims,
  listExpectedRuns,
  listExperiments,
  listFleetWorkers,
  listHypotheses,
  listLinkedMachines,
  listOpportunities,
  listRuns,
  listSchedules,
  listSciencePrograms,
  listServedFleetModels,
  listStudies,
  listWorkflowActivities,
  describeWorkflowActivity,
  probeHanzodState,
  resolveLocalHanzodOrigin,
  subscribeWorkflowEvents,
} from './api'
import { AutonomyTab } from './AutonomyTab'
import { EvolutionTab } from './EvolutionTab'
import { MachinesTab } from './MachinesTab'
import { ModelsTab } from './ModelsTab'
import { buildModelZoo } from './modelZoo'
import { BenchmarkPanel } from './BenchmarkPanel'
import { HypothesisBoard } from './HypothesisBoard'
import { LatestRuns } from './LatestRuns'
import { QueueWatch } from './QueueWatch'
import { Scoreboard } from './Scoreboard'
import { artifactsByRun } from './scientists'
import { OverviewTab } from './OverviewTab'
import { SchedulesTab } from './SchedulesTab'
import { ServingTab } from './ServingTab'
import { StudiesTab } from './StudiesTab'
import {
  parseScienceEvolutionAppId,
  parseScienceTab,
  SCIENCE_TAB_LABELS,
  SCIENCE_TABS,
  sciencePath,
  servingPoints,
  type BenchmarkRecord,
  type ArtifactRecord,
  type CloudLeaseInfo,
  type ClaimRecord,
  type HypothesisRecord,
  type ExpectedRunsSummary,
  type ExperimentRecord,
  type FleetWorker,
  type HanzodConnectionSnapshot,
  type HanzodWorkerState,
  type LinkedMachine,
  type OpportunityItem,
  type ResearchSummaryData,
  type RunRecord,
  type ScheduleRecord,
  type ScienceProgramsState,
  type ScienceTab,
  type ServedModelInventoryItem,
  type StudyRecord,
  type WorkflowActivity,
} from './types'

type ScienceRead =
  | 'Studies' | 'Benchmarks' | 'Experiments' | 'Runs' | 'Activity' | 'Schedules' | 'Fleet' | 'Leases' | 'Machines' | 'Opportunities'
  | 'Hypotheses' | 'Claims' | 'Artifacts'

const COMPLETE_READS: Record<ScienceTab, readonly ScienceRead[]> = {
  overview: ['Studies', 'Benchmarks', 'Experiments', 'Runs'],
  studies: [],
  models: ['Runs'],
  serving: ['Experiments'],
  autonomy: ['Experiments', 'Activity', 'Machines', 'Opportunities'],
  machines: ['Activity', 'Leases', 'Machines'],
  schedules: ['Schedules', 'Machines'],
  evolution: ['Studies', 'Benchmarks', 'Experiments', 'Runs'],
}

const EMPTY_EXPECTED_RUNS: ExpectedRunsSummary = {
  total: 0,
  complete: 0,
  missing: 0,
  unresolved: 0,
  data: [],
}

const EMPTY_PROGRAMS: ScienceProgramsState = {
  available: false,
  programs: [],
}

const SSE_REFRESH_DEBOUNCE_MS = 1_500

const EMPTY_SUMMARY: ResearchSummaryData = {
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

export function Science({
  onNavigate,
  desktopHint,
}: {
  onNavigate?: (to: string) => void
  desktopHint?: boolean
} = {}) {
  const { t } = useI18n()
  const hostCtx = useHost()
  const windowed = useWindowed()
  const isDesktop = desktopHint ?? windowed

  const currentPathname =
    hostCtx?.path ?? (typeof window !== 'undefined' ? window.location.pathname : '/science')
  const currentSearch = typeof window !== 'undefined' ? window.location.search : ''
  const activeTab = useMemo(
    () => parseScienceTab(currentPathname, currentSearch),
    [currentPathname, currentSearch],
  )
  const evolutionAppId = useMemo(
    () => parseScienceEvolutionAppId(currentPathname),
    [currentPathname],
  )
  const [coScientistOpen, setCoScientistOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const scienceCatalogApp = useMemo(() => catalogApp('science') ?? null, [])

  const navigateTo = useCallback(
    (target: string) => {
      if (onNavigate) onNavigate(target)
      else go(target)
    },
    [onNavigate],
  )

  const navigateTab = useCallback(
    (tab: ScienceTab) => {
      navigateTo(sciencePath(tab))
    },
    [navigateTo],
  )

  // Persistent state across every tab (preserved across hanzod restarts & tab switches)
  const [initialLoading, setInitialLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState(false)

  const [failedReads, setFailedReads] = useState<ScienceRead[]>([])
  const activeRefresh = useRef<AbortController | null>(null)
  const everConnectedRef = useRef(false)
  const reconnectAttemptsRef = useRef(0)
  const [hanzod, setHanzod] = useState<HanzodConnectionSnapshot>(() => ({
    origin: resolveLocalHanzodOrigin(),
    mode: isDesktop ? 'reconnecting' : 'web-cloud',
    worker: null,
    reconnectAttempts: 0,
    lastConnectedAt: null,
    lastError: null,
  }))

  const [studies, setStudies] = useState<StudyRecord[]>([])
  const [benchmarks, setBenchmarks] = useState<BenchmarkRecord[]>([])
  const [runs, setRuns] = useState<RunRecord[]>([])
  const [expectedRuns, setExpectedRuns] = useState<ExpectedRunsSummary>(EMPTY_EXPECTED_RUNS)
  const [sciencePrograms, setSciencePrograms] = useState<ScienceProgramsState>(EMPTY_PROGRAMS)
  const [liveWatch, setLiveWatch] = useState(true)
  const [sseState, setSseState] = useState<'connected' | 'reconnecting' | 'unsupported' | 'offline'>('reconnecting')
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([])
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([])
  const [leases, setLeases] = useState<CloudLeaseInfo[]>([])
  const [machines, setMachines] = useState<LinkedMachine[]>([])
  const [activities, setActivities] = useState<WorkflowActivity[]>([])
  const [workers, setWorkers] = useState<FleetWorker[]>([])
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [hypotheses, setHypotheses] = useState<HypothesisRecord[]>([])
  const [claims, setClaims] = useState<ClaimRecord[]>([])
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([])
  const [servedModels, setServedModels] = useState<ServedModelInventoryItem[]>([])
  const artifactsOf = useMemo(() => artifactsByRun(artifacts), [artifacts])
  const [summary, setSummary] = useState<ResearchSummaryData>(EMPTY_SUMMARY)
  const serving = useMemo(() => servingPoints(experiments), [experiments])
  const modelZooCount = useMemo(
    () => buildModelZoo(runs, servedModels, { truthFilter: 'all' }).allEvaluatedEntries.length,
    [runs, servedModels],
  )

  // Cross-tab handoffs (Overview -> Studies Evidence Drawer, Overview -> Autonomy Composer)
  const [inspectExp, setInspectExp] = useState<ExperimentRecord | null>(null)
  const [prefillOp, setPrefillOp] = useState<OpportunityItem | null>(null)

  const checkHanzodOnly = useCallback(
    async (signal?: AbortSignal): Promise<HanzodWorkerState | null> => {
      const origin = resolveLocalHanzodOrigin()
      if (!canProbeLocalHanzod(isDesktop)) {
        setHanzod((prev) => ({
          origin,
          mode: 'web-cloud',
          version: prev.version,
          sandbox: prev.sandbox,
          hanzo_vm_available: prev.hanzo_vm_available,
          worker: null,
          reconnectAttempts: 0,
          lastConnectedAt: prev.lastConnectedAt,
          lastError: null,
        }))
        return null
      }
      const probe = await probeHanzodState(origin, signal)
      if (probe.connected) {
        everConnectedRef.current = true
        reconnectAttemptsRef.current = 0
        setHanzod({
          origin: probe.origin,
          mode: 'connected',
          version: probe.version,
          sandbox: probe.sandbox,
          hanzo_vm_available: probe.hanzo_vm_available,
          worker: probe.worker,
          reconnectAttempts: 0,
          lastConnectedAt: Date.now(),
          lastError: null,
        })
        return probe.worker
      }

      const shouldReconnect = isDesktop || everConnectedRef.current
      if (shouldReconnect) {
        reconnectAttemptsRef.current += 1
      }
      setHanzod((prev) => ({
        origin: probe.origin,
        mode: shouldReconnect ? 'reconnecting' : 'web-cloud',
        version: prev.version,
        sandbox: prev.sandbox,
        hanzo_vm_available: prev.hanzo_vm_available,
        worker: null,
        reconnectAttempts: shouldReconnect ? reconnectAttemptsRef.current : 0,
        lastConnectedAt: prev.lastConnectedAt,
        lastError: probe.error ?? null,
      }))
      return null
    },
    [isDesktop],
  )

  const [queueTime, setQueueTime] = useState<number | null>(null)
  const [queueStale, setQueueStale] = useState(false)
  const queueSeq = useRef(0)
  // Jobs, schedules and the fleet are applied together or not at all, so the lanes
  // never pair a new job list with an old fleet. Each source that fails is named in `failed`.
  const refreshQueue = useCallback(async (signal: AbortSignal, failed: Set<ScienceRead>) => {
    const seq = ++queueSeq.current
    const read = <T,>(source: ScienceRead, request: Promise<T>): Promise<T | null> =>
      request.catch(() => {
        failed.add(source)
        return null
      })
    const [jobs, entries, fleet] = await Promise.all([
      read('Activity', listWorkflowActivities('gpu-jobs', 500, signal)),
      read('Schedules', listSchedules('gpu-jobs', signal)),
      read('Fleet', listFleetWorkers(signal)),
    ])
    if (seq === queueSeq.current && !signal.aborted) {
      if (jobs && entries && fleet) {
        setActivities(jobs)
        setWorkers(fleet)
        setSchedules(entries)
        setQueueTime(Date.now())
        setQueueStale(false)
      } else {
        setQueueStale(true)
      }
    }
    return jobs ?? []
  }, [])

  const refreshAll = useCallback(
    async (silent = false) => {
      activeRefresh.current?.abort()
      const ctl = new AbortController()
      activeRefresh.current = ctl
      setRefreshing(!silent)
      const timeout = setTimeout(() => ctl.abort(), 25_000)
      const failed = new Set<ScienceRead>()
      const load = <T,>(source: ScienceRead, request: Promise<T[]>): Promise<T[]> =>
        request.catch(() => {
          failed.add(source)
          return []
        })
      try {
        const localWorker = await checkHanzodOnly(ctl.signal)
        if (activeRefresh.current !== ctl) return
        const [stRows, bmRows, expRows, actRows, leaseRows, hypRows, claimRows, artifactRows, expectedSummary, programsState] = await Promise.all([
          load('Studies', listStudies(undefined, ctl.signal)),
          load('Benchmarks', listBenchmarks(undefined, ctl.signal)),
          load('Experiments', listExperiments({ includeHistoricalRetracted: true, signal: ctl.signal })),
          refreshQueue(ctl.signal, failed),
          load('Leases', listActiveCloudLeases(['default'], ctl.signal)),
          load('Hypotheses', listHypotheses(undefined, ctl.signal)),
          load('Claims', listClaims(undefined, ctl.signal)),
          load('Artifacts', listArtifacts(undefined, undefined, ctl.signal)),
          listExpectedRuns(undefined, ctl.signal).catch(() => null),
          listSciencePrograms(ctl.signal).catch(() => EMPTY_PROGRAMS),
        ])

        if (activeRefresh.current !== ctl) return
        setExpectedRuns((previous) => expectedSummary ?? { ...previous, unavailable: true })
        setSciencePrograms(programsState)
        const [runRows, machineRows, servedRows] = await Promise.all([
          load('Runs', listRuns({
            includeLocalHanzod: Boolean(localWorker),
            requireCloud: !isDesktop,
            localOrigin: resolveLocalHanzodOrigin(),
            maxPages: 10,
            signal: ctl.signal,
          })),
          load('Machines', listLinkedMachines({
            localWorker,
            leases: leaseRows,
            signal: ctl.signal,
          })),
          listServedFleetModels({
            serving: servingPoints(expRows),
            signal: ctl.signal,
          }).catch(() => [] as ServedModelInventoryItem[]),
        ])

        if (activeRefresh.current !== ctl) return
        const [opRows, summaryData] = await Promise.all([
          load('Opportunities', listOpportunities({
            studies: stRows,
            experiments: expRows,
            runs: runRows,
            signal: ctl.signal,
          })),
          buildResearchSummary({
            studies: stRows,
            benchmarks: bmRows,
            runs: runRows,
            experiments: expRows,
            machines: machineRows,
            activities: actRows,
            localRunningRuns: localWorker?.active_research_runs ?? 0,
            signal: ctl.signal,
          }),
        ])

        if (activeRefresh.current !== ctl) return
        if (ctl.signal.aborted) throw new Error('timeout')
        setError(false)
        setFailedReads([...failed])
        setStudies(stRows)
        setBenchmarks(bmRows)
        setExperiments(expRows)
        setRuns(runRows)
        setLeases(leaseRows)
        setHypotheses(hypRows)
        setClaims(claimRows)
        setArtifacts(artifactRows)
        setMachines(machineRows)
        setServedModels(servedRows)
        setOpportunities(opRows)
        setSummary(summaryData)
      } catch {
        if (activeRefresh.current === ctl) {
          setError(true)
          setExpectedRuns((previous) => ({ ...previous, unavailable: true }))
        }
      } finally {
        clearTimeout(timeout)
        if (activeRefresh.current === ctl) {
          setInitialLoading(false)
          setRefreshing(false)
          activeRefresh.current = null
        }
      }
    },
    [checkHanzodOnly, isDesktop, refreshQueue],
  )

  useEffect(() => {
    void refreshAll()
    return () => {
      const pending = activeRefresh.current
      activeRefresh.current = null
      pending?.abort()
    }
  }, [refreshAll])

  const upsertActivity = useCallback((act: WorkflowActivity) => {
    setActivities((prev) => {
      const idx = prev.findIndex((x) => x.activityId === act.activityId)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = act
        return copy
      }
      return [act, ...prev]
    })
  }, [])

  // Real live SSE stream (/v1/workflow/events) — zero polling loops
  useEffect(() => {
    if (!liveWatch || !bearer()) {
      setSseState('offline')
      return
    }
    const ctl = new AbortController()
    let debounce: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = () => {
      if (debounce) return
      debounce = setTimeout(() => {
        debounce = null
        if (!ctl.signal.aborted && !activeRefresh.current) {
          void refreshAll(true)
        }
      }, SSE_REFRESH_DEBOUNCE_MS)
    }
    void subscribeWorkflowEvents({
      signal: ctl.signal,
      onConnectionChange: (st) => setSseState(st),
      onEvent: (ev) => {
        if (ev.activityId) {
          void describeWorkflowActivity(ev.activityId, ev.runId)
            .then((snap) => upsertActivity(snap))
            .catch(() => {})
        }
        scheduleRefresh()
      },
    })
    return () => {
      ctl.abort()
      if (debounce) clearTimeout(debounce)
    }
  }, [liveWatch, refreshAll, upsertActivity])

  // Automatic Desktop `hanzod` reconnect loop when `hanzod` restarts (preserves session & active view state)
  useEffect(() => {
    if (hanzod.mode !== 'reconnecting') return
    let cancelled = false
    const delayMs = Math.min(10_000, 1500 * 2 ** Math.min(hanzod.reconnectAttempts, 3))
    const timer = setTimeout(() => {
      if (cancelled) return
      void checkHanzodOnly().then((worker) => {
        if (worker && !cancelled) {
          void refreshAll(true)
        }
      })
    }, delayMs)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [hanzod.mode, hanzod.reconnectAttempts, checkHanzodOnly, refreshAll])

  const reloadSchedules = useCallback(async () => {
    const schRows = await listSchedules('gpu-jobs')
    setSchedules(schRows)
  }, [])

  const handleWorkerUpdated = useCallback((updated: HanzodWorkerState) => {
    setHanzod((prev) => ({
      ...prev,
      mode: 'connected',
      worker: updated,
      reconnectAttempts: 0,
    }))
    setMachines((prev) =>
      prev.map((m) =>
        m.is_local_hanzod || m.id === updated.worker_id
          ? {
              ...m,
              when_idle_only: updated.when_idle_only,
              targeted_only: updated.targeted_only,
              max_gpu_util_pct: updated.max_gpu_util_pct,
              busy: updated.busy,
              busy_reason: updated.busy_reason ?? '',
            }
          : m,
      ),
    )
  }, [])

  const activeOrgName = currentOrg() || 'personal'
  const projectName = activeProject()

  const unavailable = (...sources: ScienceRead[]) => sources.some((source) => failedReads.includes(source))
  const tabReady = !initialLoading && !error && !COMPLETE_READS[activeTab].some((source) => failedReads.includes(source))
  const tabCount = (tab: ScienceTab): number | undefined => {
    if (error || COMPLETE_READS[tab].some((source) => failedReads.includes(source))) return undefined
    switch (tab) {
      case 'overview':
        return undefined
      case 'studies':
        return experiments.length || studies.length || undefined
      case 'models':
        return modelZooCount || undefined
      case 'serving':
        return serving.length || undefined
      case 'autonomy':
        return opportunities.length || undefined
      case 'machines':
        return machines.length || undefined
      case 'schedules':
        return schedules.length || undefined
      case 'evolution':
        return undefined
    }
  }

  return (
    <YStack
      data-slot="science-workbench"
      flex={1}
      minW={0}
      minH={0}
      overflowY="auto"
      overflowX="hidden"
      p="$3"
      $md={{ p: '$6' }}
      gap="$4"
    >
      {/* Single consistent dashboard header (matches Flow / Bots / Drive) */}
      <XStack items="center" justify="space-between" flexWrap="wrap" gap="$3">
        <XStack items="center" gap="$3" grow={1} shrink={1} flexBasis={260} minW={0}>
          <CatalogAppIcon id="science" size={36} framed decorative />
          <YStack gap={2} flex={1} minW={0}>
            <Text render="h1" fontSize="$6" fontWeight="600" color="$ink" data-slot="science-title">
              {t('Science')}
            </Text>
            <Text fontSize="$1" color="$quiet" fontFamily="$mono" data-slot="science-subtitle">
              {`${summary.onlineMachines} nodes · ${summary.totalGpus} GPUs · ${summary.activeRuns} active · ${activeOrgName}/${projectName}`}
            </Text>
          </YStack>
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap" maxW="100%" minW={0}>
          <XStack
            px="$2"
            py={4}
            rounded="$2"
            bg={hanzod.mode === 'connected' ? '$raised' : '$hover'}
            items="center"
            gap="$1"
            data-slot="hanzod-transport-pill"
          >
            <Cpu size={11} aria-hidden />
            <Text fontSize="$1" fontFamily="$mono" color="$ink">
              {hanzod.mode === 'connected'
                ? `hanzod (${hanzod.worker?.worker_id || hanzod.sandbox || 'local'})`
                : hanzod.mode === 'reconnecting'
                  ? 'hanzod (reconnecting…)'
                  : 'hanzod (fleet)'}
            </Text>
          </XStack>
          <Button
            size="sm"
            variant="ghost"
            data-slot="science-coscientist"
            onPress={() => setCoScientistOpen(true)}
          >
            <FlaskConical size={14} aria-hidden />
            {t('Co-scientist')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-slot="science-publish"
            onPress={() => setPublishOpen(true)}
          >
            <Globe size={14} aria-hidden />
            {t('Publish')}
          </Button>
          <Button
            size="sm"
            variant={liveWatch ? 'outline' : 'ghost'}
            data-slot="science-live-watch-toggle"
            onPress={() => setLiveWatch((v) => !v)}
          >
            <Radio size={14} aria-hidden />
            {liveWatch
              ? sseState === 'reconnecting'
                ? t('Live SSE · reconnecting')
                : t('Live SSE')
              : t('Live SSE: Off')}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-slot="science-refresh"
            disabled={refreshing}
            onPress={() => void refreshAll()}
          >
            <RefreshCw size={14} aria-hidden />
            {t('Refresh')}
          </Button>
        </XStack>
      </XStack>

      {/* Tab order is SCIENCE_TABS */}
      <XStack
        data-slot="science-tabs"
        role="tablist"
        aria-label="Hanzo Science sections"
        items="center"
        gap="$1"
        flexWrap="wrap"
        borderBottomWidth={1}
        borderColor="$edge"
        pb="$2"
      >
        {SCIENCE_TABS.map((id) => {
          const on = activeTab === id
          const count = tabCount(id)
          return (
            <XStack
              key={id}
              render="button"
              role="tab"
              aria-selected={on}
              data-slot={`science-tab-${id}`}
              onClick={() => navigateTab(id)}
              px="$3"
              py="$1.5"
              minH={44}
              $md={{ minH: 32 }}
              rounded="$3"
              bg={on ? '$raised' : 'transparent'}
              cursor="pointer"
              items="center"
              gap="$1.5"
              hoverStyle={{ bg: on ? '$raised' : '$hover' }}
            >
              <Text fontSize="$2" fontWeight={on ? '600' : '400'} color={on ? '$ink' : '$quiet'}>
                {t(SCIENCE_TAB_LABELS[id])}
              </Text>
              {typeof count === 'number' ? (
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                  {count}
                </Text>
              ) : null}
            </XStack>
          )
        })}
      </XStack>

      {/* Guest / Signed-Out Cloud Notice */}
      {!bearer() ? (
        <XStack
          data-slot="science-signin-banner"
          p="$3"
          rounded="$3"
          borderWidth={1}
          borderColor="$edge"
          bg="$raised"
          items="center"
          justify="space-between"
          flexWrap="wrap"
          gap="$2.5"
        >
          <YStack flex={1} minW={0} gap={2}>
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Viewing local Science workspace without a Cloud session')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              {t('Local hanzod hardware & runs appear below. Sign in to load your organization’s Cloud studies, qualified discoveries, fleet leases, and schedules.')}
            </Text>
          </YStack>
          <Button
            size="sm"
            data-slot="science-signin-cta"
            onPress={() => {
              const target = `/login?next=${encodeURIComponent(currentPathname)}`
              if (onNavigate) onNavigate(target)
              else go(target)
            }}
          >
            {t('Sign in')}
          </Button>
        </XStack>
      ) : null}

      {/* Desktop hanzod Reconnect Banner (zero session or view state loss) */}
      {hanzod.mode === 'reconnecting' ? (
        <XStack
          data-slot="hanzod-reconnect-banner"
          p="$3"
          rounded="$3"
          borderWidth={1}
          borderColor="var(--border-strong)"
          bg="$hover"
          items="center"
          justify="space-between"
          flexWrap="wrap"
          gap="$2"
        >
          <XStack items="flex-start" gap="$2" flex={1} minW={200}>
            <XStack pt={2} shrink={0}>
              <ShieldAlert size={15} aria-hidden />
            </XStack>
            <Text fontSize="$2" color="$ink" flex={1} minW={0}>
              {t('Reconnecting to local hanzod')} ({hanzod.origin}, attempt #{Math.max(1, hanzod.reconnectAttempts)}) —{' '}
              {t('Cloud /v1/research and hanzoai/tasks remain live and your session state is preserved.')}
            </Text>
          </XStack>
          <Button
            size="sm"
            variant="outline"
            shrink={0}
            data-slot="hanzod-reconnect-now"
            onPress={() => void checkHanzodOnly().then((w) => (w ? refreshAll(true) : undefined))}
          >
            {t('Reconnect now')}
          </Button>
        </XStack>
      ) : null}

      {error || failedReads.length > 0 ? (
        <XStack
          data-slot="science-read-error"
          role="status"
          p="$3"
          rounded="$3"
          bg="$hover"
          items="center"
          flexWrap="wrap"
          gap="$2"
        >
          <ShieldAlert size={15} aria-hidden />
          <YStack flex={1} minW={0} gap={2}>
            <Text fontSize="$2" color="$ink">
              {error ? t('Science could not refresh. Please try again.') : t('Some Science sources could not be loaded.')}
            </Text>
            {!error ? (
              <Text fontSize="$1" color="$quiet">{failedReads.map((read) => t(read)).join(', ')}</Text>
            ) : null}
          </YStack>
          <Button size="sm" variant="outline" disabled={refreshing} onPress={() => void refreshAll()}>
            {t('Retry')}
          </Button>
        </XStack>
      ) : null}

      {initialLoading ? (
        <YStack py="$8" items="center" justify="center" gap="$2">
          <Spinner size={24} />
          <Text fontSize="$2" color="$quiet">
            {t('Loading Hanzo Science workspace…')}
          </Text>
        </YStack>
      ) : null}

      {!initialLoading && !error && (activeTab === 'overview' || activeTab === 'machines') ? (
        <QueueWatch jobs={activities} workers={workers} schedules={schedules}
          stale={queueStale} refreshed={queueTime} navigate={navigateTab} />
      ) : null}

      {tabReady && activeTab === 'overview' ? (
        <>
          <XStack gap="$3" flexWrap="wrap" items="stretch">
            {!unavailable('Hypotheses', 'Claims', 'Artifacts') ? (
              <Scoreboard runs={runs} hypotheses={hypotheses} claims={claims} artifacts={artifactsOf} />
            ) : null}
            {!unavailable('Artifacts') ? (
              <BenchmarkPanel
                benchmarks={benchmarks}
                runs={runs}
                artifacts={artifactsOf}
                openAll={() => navigateTo(`${sciencePath('studies')}?section=benchmarks`)}
              />
            ) : null}
          </XStack>
          {!unavailable('Hypotheses', 'Activity') ? (
            <HypothesisBoard
              hypotheses={hypotheses}
              studies={studies}
              runs={runs}
              experiments={experiments}
              jobs={activities}
              openStudy={(id) => navigateTo(`${sciencePath('studies')}?study=${encodeURIComponent(id)}&section=runs`)}
            />
          ) : null}
          {!unavailable('Artifacts') ? <LatestRuns runs={runs} artifacts={artifactsOf} /> : null}
        </>
      ) : null}

      {tabReady && activeTab === 'overview' ? (
        <OverviewTab
          summary={summary}
          activityUnavailable={failedReads.includes('Activity')}
          machinesUnavailable={failedReads.includes('Machines')}
          experiments={experiments}
          serving={serving}
          opportunities={opportunities}
          machines={machines}
          runs={runs}
          studies={studies}
          hypotheses={hypotheses}
          expectedRuns={expectedRuns}
          sciencePrograms={sciencePrograms}
          activities={activities}
          onNavigateTab={navigateTab}
          onNavigate={navigateTo}
          onInspectExperiment={(exp) => {
            setInspectExp(exp)
            navigateTab('studies')
          }}
          onLaunchOpportunity={(op) => {
            setPrefillOp(op)
            navigateTab('autonomy')
          }}
        />
      ) : null}

      {tabReady && activeTab === 'studies' ? (
        <StudiesTab
          studies={studies}
          benchmarks={benchmarks}
          runs={runs}
          runArtifacts={unavailable('Artifacts') ? null : artifactsOf}
          allExperiments={experiments}
          unavailable={{
            studies: failedReads.includes('Studies'),
            benchmarks: failedReads.includes('Benchmarks'),
            experiments: failedReads.includes('Experiments'),
            runs: failedReads.includes('Runs'),
          }}
          initialSelectedExperiment={inspectExp}
          onClearInitialExperiment={() => setInspectExp(null)}
        />
      ) : null}

      {!initialLoading && activeTab === 'models' ? (
        <ModelsTab
          runs={runs}
          servedModels={servedModels}
          machines={machines}
          loading={initialLoading}
          refreshing={refreshing}
          error={error || failedReads.includes('Runs')}
          onRefresh={() => void refreshAll()}
          onActivityDispatched={upsertActivity}
        />
      ) : null}

      {tabReady && activeTab === 'serving' ? <ServingTab points={serving} /> : null}

      {tabReady && activeTab === 'autonomy' ? (
        <AutonomyTab
          opportunities={opportunities}
          experiments={experiments}
          machines={machines}
          activities={activities}
          prefillOpportunity={prefillOp}
          onClearPrefill={() => setPrefillOp(null)}
          onActivityUpdated={upsertActivity}
          onPreregistered={() => void refreshAll(true)}
        />
      ) : null}

      {tabReady && activeTab === 'machines' ? (
        <MachinesTab
          machines={machines}
          leases={leases}
          localWorker={hanzod.worker}
          activities={activities}
          onWorkerUpdated={handleWorkerUpdated}
          onActivityUpdated={upsertActivity}
        />
      ) : null}

      {tabReady && activeTab === 'schedules' ? (
        <SchedulesTab
          schedules={schedules}
          machines={machines}
          onReloadSchedules={reloadSchedules}
        />
      ) : null}

      {tabReady && activeTab === 'evolution' ? (
        <EvolutionTab
          selectedAppId={evolutionAppId}
          studies={studies}
          benchmarks={benchmarks}
          runs={runs}
          experiments={experiments}
          onNavigate={navigateTo}
        />
      ) : null}

      <CoScientistDialog
        open={coScientistOpen}
        onOpenChange={setCoScientistOpen}
        app={scienceCatalogApp}
        onOpenEvolution={(appId) => navigateTo(sciencePath('evolution', '/science', appId))}
      />
      <PublishWithHanzoDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        app={scienceCatalogApp}
      />
    </YStack>
  )
}

export default Science
