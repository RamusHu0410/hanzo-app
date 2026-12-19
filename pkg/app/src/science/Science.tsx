'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Spinner, Text } from '@hanzo/ui'
import {
  Activity,
  Cloud,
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
import { catalogApp } from '../lib/catalog99'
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
  listExpectedRuns,
  listExperiments,
  listLinkedMachines,
  listOpportunities,
  listRuns,
  listSchedules,
  listSciencePrograms,
  listStudies,
  listWorkflowActivities,
  probeHanzodState,
  resolveLocalHanzodOrigin,
} from './api'
import { AutonomyTab } from './AutonomyTab'
import { EvolutionTab } from './EvolutionTab'
import { MachinesTab } from './MachinesTab'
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
  type CloudLeaseInfo,
  type ExpectedRunsSummary,
  type ExperimentRecord,
  type HanzodConnectionSnapshot,
  type HanzodWorkerState,
  type LinkedMachine,
  type OpportunityItem,
  type ResearchSummaryData,
  type RunRecord,
  type ScheduleRecord,
  type ScienceProgramsState,
  type ScienceTab,
  type StudyRecord,
  type WorkflowActivity,
} from './types'

type ScienceRead = 'Studies' | 'Benchmarks' | 'Experiments' | 'Runs' | 'Activity' | 'Schedules' | 'Leases' | 'Machines' | 'Opportunities'

const COMPLETE_READS: Record<ScienceTab, readonly ScienceRead[]> = {
  overview: ['Studies', 'Benchmarks', 'Experiments', 'Runs'],
  studies: [],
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

const LIVE_WATCH_INTERVAL_MS = 10_000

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
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([])
  const [opportunities, setOpportunities] = useState<OpportunityItem[]>([])
  const [leases, setLeases] = useState<CloudLeaseInfo[]>([])
  const [machines, setMachines] = useState<LinkedMachine[]>([])
  const [activities, setActivities] = useState<WorkflowActivity[]>([])
  const [schedules, setSchedules] = useState<ScheduleRecord[]>([])
  const [summary, setSummary] = useState<ResearchSummaryData>(EMPTY_SUMMARY)
  const serving = useMemo(() => servingPoints(experiments), [experiments])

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
        const [stRows, bmRows, expRows, actRows, schRows, leaseRows, expectedSummary, programsState] = await Promise.all([
          load('Studies', listStudies(undefined, ctl.signal)),
          load('Benchmarks', listBenchmarks(undefined, ctl.signal)),
          load('Experiments', listExperiments({ includeHistoricalRetracted: true, signal: ctl.signal })),
          load('Activity', listWorkflowActivities('gpu-jobs', 50, ctl.signal)),
          load('Schedules', listSchedules('gpu-jobs', ctl.signal)),
          load('Leases', listActiveCloudLeases(['default'], ctl.signal)),
          listExpectedRuns(undefined, ctl.signal).catch(() => EMPTY_EXPECTED_RUNS),
          listSciencePrograms(ctl.signal).catch(() => EMPTY_PROGRAMS),
        ])

        const [runRows, machineRows] = await Promise.all([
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
        ])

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
        setExpectedRuns(expectedSummary)
        setSciencePrograms(programsState)
        setLeases(leaseRows)
        setMachines(machineRows)
        setActivities(actRows)
        setSchedules(schRows)
        setOpportunities(opRows)
        setSummary(summaryData)
      } catch {
        if (activeRefresh.current === ctl) setError(true)
      } finally {
        clearTimeout(timeout)
        if (activeRefresh.current === ctl) {
          setInitialLoading(false)
          setRefreshing(false)
          activeRefresh.current = null
        }
      }
    },
    [checkHanzodOnly, isDesktop],
  )

  useEffect(() => {
    void refreshAll()
    return () => {
      const pending = activeRefresh.current
      activeRefresh.current = null
      pending?.abort()
    }
  }, [refreshAll])

  // Optional 10s Live Watch background refresh (silent so tables never flash)
  useEffect(() => {
    if (!liveWatch) return
    const timer = setInterval(() => {
      // A tick never aborts a read still in flight, so a slow phone finishes its load.
      if (activeRefresh.current) return
      void refreshAll(true)
    }, LIVE_WATCH_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [liveWatch, refreshAll])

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

  const tabReady = !initialLoading && !error && !COMPLETE_READS[activeTab].some((source) => failedReads.includes(source))
  const tabCount = (tab: ScienceTab): number | undefined => {
    if (error || COMPLETE_READS[tab].some((source) => failedReads.includes(source))) return undefined
    switch (tab) {
      case 'overview':
        return undefined
      case 'studies':
        return experiments.length || studies.length || undefined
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
      {/* Product Header & Active Transport Hierarchy */}
      <YStack gap="$2.5">
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$3">
          <XStack items="center" gap="$3" grow={1} shrink={1} flexBasis={320} minW={0}>
            <CatalogAppIcon id="science" size={40} framed decorative />
            <YStack gap={2} flex={1} minW={0}>
              <Text render="h1" fontSize="$6" fontWeight="600" color="$ink" data-slot="science-title">
                Hanzo Research Labs
              </Text>
              <Text fontSize="$2" color="$soft" data-slot="science-subtitle">
                {t('Decentralized training, discovery, experimentation and autonomous evolution')}
              </Text>
            </YStack>
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap" maxW="100%" minW={0}>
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
              {liveWatch ? t('Live Watch: 10s') : t('Live Watch: Off')}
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

        {/* Research Workspace & Transport Strip */}
        <XStack
          data-slot="science-workspace-strip"
          items="center"
          justify="space-between"
          flexWrap="wrap"
          gap="$2"
          px="$3"
          py="$2"
          rounded="$3"
          borderWidth={1}
          borderColor="$edge"
        >
          <XStack items="center" gap="$2" flexWrap="wrap" maxW="100%" minW={0}>
            <Text fontSize="$1" fontWeight="600" color="$ink">
              {t('Research workspace')}
            </Text>
            <Text fontSize="$1" color="$quiet">
              · {t('One interface across Web, Desktop and Cloud')}
            </Text>
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap" maxW="100%" minW={0}>
            <XStack px="$2" py={2} rounded="$2" bg="$hover" items="center" gap="$1" maxW="100%" minW={0}>
              <Cloud size={11} aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="$ink" minW={0} shrink={1} $platform-web={{ overflowWrap: 'anywhere' }}>
                Cloud /v1/research ({activeOrgName}/{projectName})
              </Text>
            </XStack>
            <XStack
              px="$2"
              py={2}
              rounded="$2"
              bg={hanzod.mode === 'connected' ? '$raised' : '$hover'}
              items="center"
              gap="$1"
              maxW="100%"
              minW={0}
              data-slot="hanzod-transport-pill"
            >
              <Cpu size={11} aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="$ink" minW={0} shrink={1} $platform-web={{ overflowWrap: 'anywhere' }}>
                {hanzod.mode === 'connected'
                  ? `hanzod (${hanzod.worker?.worker_id || hanzod.sandbox || 'local'})`
                  : hanzod.mode === 'reconnecting'
                    ? 'hanzod (reconnecting…)'
                    : 'hanzod (linked fleet)'}
              </Text>
            </XStack>
            <XStack px="$2" py={2} rounded="$2" bg="$hover" items="center" gap="$1" maxW="100%" minW={0}>
              <Activity size={11} aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="$ink" minW={0} shrink={1} $platform-web={{ overflowWrap: 'anywhere' }}>
                hanzoai/tasks (gpu-jobs)
              </Text>
            </XStack>
          </XStack>
        </XStack>
      </YStack>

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
          expectedRuns={expectedRuns}
          sciencePrograms={sciencePrograms}
          onNavigateTab={navigateTab}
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
