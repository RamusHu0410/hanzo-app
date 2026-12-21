'use client'

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Spinner, Text } from '@hanzo/ui'
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  Compass,
  Cpu,
  Database,
  FlaskConical,
  Gauge,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { BenchmarkDeltaPanel } from './BenchmarkDeltaPanel'
import { ResearchVelocity } from './ResearchVelocity'
import { LiveWatchPanels } from './LiveWatchPanels'
import { ResearchBriefingPanels } from './ResearchBriefingPanels'
import { phase } from './queue'
import {
  classifyVerdict,
  servingBest,
  servingMatrix,
  verdictLabel,
  type ExpectedRunsSummary,
  type ExperimentRecord,
  type HypothesisRecord,
  type LinkedMachine,
  type OpportunityItem,
  type ResearchSummaryData,
  type RunRecord,
  type ScienceProgramsState,
  type ScienceTab,
  type ServingPoint,
  type StudyRecord,
  type WorkflowActivity,
} from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const

const DEFAULT_EXPECTED_RUNS: ExpectedRunsSummary = {
  total: 0,
  complete: 0,
  missing: 0,
  unresolved: 0,
  data: [],
}

const DEFAULT_SCIENCE_PROGRAMS: ScienceProgramsState = {
  available: false,
  programs: [],
}

export interface OverviewGoalsSummary {
  studies: {
    total: number
    withRuns: number
    withFindings: number
    programsCount: number
  }
  hypotheses: {
    total: number
    evidenced: number
    open: number
    supported: number
    refuted: number
  }
  runs: {
    total: number
    verified: number
    candidateConsistent: number
    exploratory: number
    retracted: number
    expectedTotal: number
    expectedComplete: number
    expectedMissing: number
    expectedUnavailable: boolean
  }
  datasets: {
    recordCount: number
    totalDecontaminatedRows: number | null
  }
  queue: {
    unavailable: boolean
    running: number
    queued: number
    deferred: number
    onlineMachines: number
    totalMachines: number
    busyMachines: number
    totalGpus: number
    machinesUnavailable: boolean
  }
}

export type RunQualificationTier = 'verified' | 'candidate' | 'exploratory'

/** Classify a non-retracted run strictly from its live ledger fields. */
export function classifyRunQualification(run: RunRecord): RunQualificationTier {
  const hasFiniteMeasure = (run.measures ?? []).some((m) => Number.isFinite(m.value))
  const isComplete = run.completion === 'complete'
  const sampleComplete = !run.questions || run.questions <= 0 || run.answered === run.questions
  const hasSampleSize =
    (run.answered ?? 0) > 0 || (run.measures ?? []).some((m) => (m.n ?? 0) > 0 || (m.of ?? 0) > 0)
  const hasCommit = Boolean(run.commit && run.commit.trim())

  if (isComplete && hasCommit && sampleComplete && hasFiniteMeasure && hasSampleSize) {
    return 'verified'
  }
  if (isComplete && sampleComplete && hasFiniteMeasure) {
    return 'candidate'
  }
  return 'exploratory'
}

function parsePositiveInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw)
  if (typeof raw === 'string') {
    const cleaned = raw.replace(/,/g, '').trim()
    if (!cleaned) return null
    const parsed = Number(cleaned)
    if (Number.isFinite(parsed) && parsed > 0) return Math.round(parsed)
  }
  return null
}

function extractDatasetRowsFromExperiment(exp: ExperimentRecord): number | null {
  const meta = exp.meta ?? {}
  for (const key of ['decontaminated_rows', 'decontam_rows', 'clean_rows', 'rows', 'row_count', 'num_rows']) {
    const val = parsePositiveInt(meta[key])
    if (val !== null) return val
  }
  if (/decontam|row|sample|example|record|count/i.test(exp.metric) && Number.isFinite(exp.value) && exp.value > 0) {
    return Math.round(exp.value)
  }
  if (Number.isFinite(exp.n_total) && exp.n_total > 0) return Math.round(exp.n_total)
  if (Number.isFinite(exp.n) && exp.n > 0) return Math.round(exp.n)
  return null
}

function extractDatasetRowsFromRun(run: RunRecord): number | null {
  for (const direct of [run.training_rows, run.rows, run.row_count, run.total_samples]) {
    const parsed = parsePositiveInt(direct)
    if (parsed !== null) return parsed
  }
  let allMeasure: number | null = null
  let catSum = 0
  let catCount = 0
  for (const m of run.measures ?? []) {
    if (/decontam|row|sample|example|record/i.test(m.metric) && Number.isFinite(m.value) && m.value > 0) {
      const cat = (m.category ?? '').trim().toLowerCase()
      if (!cat || cat === 'all' || cat === 'overall') {
        allMeasure = allMeasure === null ? Math.round(m.value) : Math.max(allMeasure, Math.round(m.value))
      } else {
        catSum += Math.round(m.value)
        catCount += 1
      }
    }
  }
  if (allMeasure !== null) return allMeasure
  if (catCount > 0) return catSum
  if (run.notes) {
    const explicitKey = /\b(?:decontaminated_rows|decontam_rows|clean_rows|rows)\s*[:=]\s*([\d,]+)/i.exec(run.notes)
    if (explicitKey?.[1]) {
      const parsed = parsePositiveInt(explicitKey[1])
      if (parsed !== null) return parsed
    }
    const prose = /\b([\d,]+)\s+(?:decontaminated|clean|curated|verified)\s+rows\b/i.exec(run.notes)
    if (prose?.[1]) {
      const parsed = parsePositiveInt(prose[1])
      if (parsed !== null) return parsed
    }
  }
  if (typeof run.answered === 'number' && run.answered > 0) return Math.round(run.answered)
  if (typeof run.questions === 'number' && run.questions > 0) return Math.round(run.questions)
  return null
}

/**
 * Pure aggregation for the Overview goals & progress strip.
 * Every number is computed strictly from live backend records; zero hardcoded targets.
 */
export function summarizeOverviewGoals({
  summary,
  experiments,
  runs = [],
  studies = [],
  hypotheses = [],
  expectedRuns = DEFAULT_EXPECTED_RUNS,
  sciencePrograms = DEFAULT_SCIENCE_PROGRAMS,
  activities,
  machines = [],
  activityUnavailable = false,
  machinesUnavailable = false,
}: {
  summary: ResearchSummaryData
  experiments: readonly ExperimentRecord[]
  runs?: readonly RunRecord[]
  studies?: readonly StudyRecord[]
  hypotheses?: readonly HypothesisRecord[]
  expectedRuns?: ExpectedRunsSummary
  sciencePrograms?: ScienceProgramsState
  activities?: readonly WorkflowActivity[]
  machines?: readonly LinkedMachine[]
  activityUnavailable?: boolean
  machinesUnavailable?: boolean
}): OverviewGoalsSummary {
  const liveExperiments = experiments.filter(
    (e) => e.revision !== 'retracted' && !e.meta?.historical,
  )

  let verified = 0
  let candidateConsistent = 0
  let exploratory = 0
  let retracted = 0
  const runStudyIds = new Set<string>()
  const datasetRuns: RunRecord[] = []

  for (const run of runs) {
    if (run.revision === 'retracted') {
      retracted++
      continue
    }
    if (run.study) runStudyIds.add(run.study)
    const tier = classifyRunQualification(run)
    if (tier === 'verified') verified++
    else if (tier === 'candidate') candidateConsistent++
    else exploratory++

    const runKind = (run as RunRecord & { kind?: string }).kind
    if (runKind === 'dataset' || /^dataset[:./_-]/i.test(run.benchmark || '')) {
      datasetRuns.push(run)
    }
  }

  const liveStudies = studies.filter((s) => s.revision !== 'retracted')
  const totalStudies = Math.max(liveStudies.length, summary.totalStudies)
  const studiesWithRuns =
    liveStudies.length > 0
      ? liveStudies.filter((s) => (s.runs && s.runs.length > 0) || runStudyIds.has(s.id)).length
      : runStudyIds.size
  const studiesWithFindings = liveStudies.filter((s) => Boolean(s.finding && s.finding.trim())).length
  const programsCount = sciencePrograms.available ? sciencePrograms.programs.length : 0

  const verdictByHypId = new Map<string, 'supported' | 'refuted' | 'inconclusive'>()
  for (const exp of liveExperiments) {
    const hid = typeof exp.meta?.hypothesis_id === 'string' ? exp.meta.hypothesis_id.trim() : ''
    if (!hid || !exp.meta?.verdict) continue
    const v = classifyVerdict(exp)
    verdictByHypId.set(hid, v === 'proven' ? 'supported' : v === 'refuted' ? 'refuted' : 'inconclusive')
  }

  let hypTotal = 0
  let hypSupported = 0
  let hypRefuted = 0
  if (hypotheses.length > 0) {
    hypTotal = hypotheses.length
    for (const h of hypotheses) {
      const v = verdictByHypId.get(h.id)
      if (v === 'supported') hypSupported++
      else if (v === 'refuted') hypRefuted++
    }
  } else {
    const seenHyps = new Map<string, 'supported' | 'refuted' | 'open'>()
    for (const exp of liveExperiments) {
      const hid = typeof exp.meta?.hypothesis_id === 'string' ? exp.meta.hypothesis_id.trim() : ''
      const htext = typeof exp.meta?.hypothesis === 'string' ? exp.meta.hypothesis.trim() : ''
      const key = hid || htext
      if (!key) continue
      const v = classifyVerdict(exp)
      const next = v === 'proven' ? 'supported' : v === 'refuted' ? 'refuted' : 'open'
      const prev = seenHyps.get(key)
      if (!prev || (prev === 'open' && next !== 'open')) seenHyps.set(key, next)
    }
    hypTotal = seenHyps.size
    for (const state of seenHyps.values()) {
      if (state === 'supported') hypSupported++
      else if (state === 'refuted') hypRefuted++
    }
  }
  const hypEvidenced = hypSupported + hypRefuted
  const hypOpen = Math.max(0, hypTotal - hypEvidenced)

  const datasetExperiments = liveExperiments.filter((e) => e.kind === 'dataset')
  let rowSum = 0
  let hasRowCount = false
  for (const exp of datasetExperiments) {
    const rows = extractDatasetRowsFromExperiment(exp)
    if (rows !== null) {
      rowSum += rows
      hasRowCount = true
    }
  }
  for (const run of datasetRuns) {
    const rows = extractDatasetRowsFromRun(run)
    if (rows !== null) {
      rowSum += rows
      hasRowCount = true
    }
  }

  let running = summary.activeRuns
  let queued = 0
  let deferred = 0
  if (activities && !activityUnavailable) {
    running = 0
    for (const job of activities) {
      const p = phase(job)
      if (p === 'running') running++
      else if (p === 'queued') queued++
      else if (p === 'deferred') deferred++
    }
  }

  return {
    studies: {
      total: totalStudies,
      withRuns: Math.min(totalStudies, studiesWithRuns),
      withFindings: studiesWithFindings,
      programsCount,
    },
    hypotheses: {
      total: hypTotal,
      evidenced: hypEvidenced,
      open: hypOpen,
      supported: hypSupported,
      refuted: hypRefuted,
    },
    runs: {
      total: verified + candidateConsistent + exploratory,
      verified,
      candidateConsistent,
      exploratory,
      retracted,
      expectedTotal: expectedRuns.total,
      expectedComplete: expectedRuns.complete,
      expectedMissing: expectedRuns.missing,
      expectedUnavailable: Boolean(expectedRuns.unavailable),
    },
    datasets: {
      recordCount: datasetExperiments.length + datasetRuns.length,
      totalDecontaminatedRows: hasRowCount ? rowSum : null,
    },
    queue: {
      unavailable: activityUnavailable,
      running,
      queued,
      deferred,
      onlineMachines: summary.onlineMachines,
      totalMachines: machines.length,
      busyMachines: summary.busyMachines,
      totalGpus: summary.totalGpus,
      machinesUnavailable,
    },
  }
}

export function OverviewTab({
  summary,
  activityUnavailable,
  machinesUnavailable,
  experiments,
  serving,
  opportunities,
  machines,
  runs = [],
  studies = [],
  hypotheses = [],
  expectedRuns = DEFAULT_EXPECTED_RUNS,
  sciencePrograms = DEFAULT_SCIENCE_PROGRAMS,
  programs,
  activities,
  loading = false,
  error,
  onNavigateTab,
  onNavigate,
  onInspectExperiment,
  onLaunchOpportunity,
}: {
  summary: ResearchSummaryData
  activityUnavailable?: boolean
  machinesUnavailable?: boolean
  experiments: readonly ExperimentRecord[]
  serving: readonly ServingPoint[]
  opportunities: readonly OpportunityItem[]
  machines: readonly LinkedMachine[]
  runs?: readonly RunRecord[]
  studies?: readonly StudyRecord[]
  hypotheses?: readonly HypothesisRecord[]
  expectedRuns?: ExpectedRunsSummary
  sciencePrograms?: ScienceProgramsState
  programs?: ScienceProgramsState
  activities?: readonly WorkflowActivity[]
  loading?: boolean
  error?: string | boolean
  onNavigateTab: (tab: ScienceTab) => void
  onNavigate?: (to: string) => void
  onInspectExperiment: (exp: ExperimentRecord) => void
  onLaunchOpportunity: (op: OpportunityItem) => void
}) {
  const { t, format } = useI18n()
  const activePrograms = programs ?? sciencePrograms

  const matrix = servingMatrix(serving)
  const best = servingBest(matrix)
  const liveExperiments = useMemo(
    () => experiments.filter((e) => e.revision !== 'retracted' && !e.meta?.historical),
    [experiments],
  )
  const qualifiedDiscoveries = liveExperiments.filter((e) => classifyVerdict(e) === 'proven').slice(0, 5)
  const promisingLeads = liveExperiments.filter((e) => classifyVerdict(e) === 'promising_inconclusive').slice(0, 5)
  const refutedFindings = liveExperiments.filter((e) => classifyVerdict(e) === 'refuted').slice(0, 5)
  const topOpportunities = opportunities.filter((o) => o.status === 'open').slice(0, 5)

  const goals = useMemo(
    () =>
      summarizeOverviewGoals({
        summary,
        experiments,
        runs,
        studies,
        hypotheses,
        expectedRuns,
        sciencePrograms: activePrograms,
        activities,
        machines,
        activityUnavailable,
        machinesUnavailable,
      }),
    [
      summary,
      experiments,
      runs,
      studies,
      hypotheses,
      expectedRuns,
      activePrograms,
      activities,
      machines,
      activityUnavailable,
      machinesUnavailable,
    ],
  )

  if (loading) {
    return (
      <YStack data-slot="science-overview" py="$6" items="center" justify="center" gap="$2">
        <Spinner size={20} />
        <Text fontSize="$2" color="$faint">
          {t('Loading live research overview…')}
        </Text>
      </YStack>
    )
  }

  if (error) {
    return (
      <YStack
        data-slot="science-overview"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$2"
      >
        <XStack items="center" gap="$2">
          <ShieldAlert size={15} color="var(--state-error)" aria-hidden />
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Overview data unavailable')}
          </Text>
        </XStack>
        <Text fontSize="$2" color="$soft">
          {typeof error === 'string'
            ? error
            : t('Could not load live research metrics from Hanzo Cloud. Retry to refresh.')}
        </Text>
      </YStack>
    )
  }

  const studyPct = goals.studies.total > 0 ? Math.round((goals.studies.withRuns / goals.studies.total) * 100) : 0
  const hypPct = goals.hypotheses.total > 0 ? Math.round((goals.hypotheses.evidenced / goals.hypotheses.total) * 100) : 0
  const runTotal = goals.runs.total
  const verifiedPct = runTotal > 0 ? (goals.runs.verified / runTotal) * 100 : 0
  const candidatePct = runTotal > 0 ? (goals.runs.candidateConsistent / runTotal) * 100 : 0
  const exploratoryPct = runTotal > 0 ? (goals.runs.exploratory / runTotal) * 100 : 0
  const expectedPct =
    goals.runs.expectedTotal > 0 ? Math.round((goals.runs.expectedComplete / goals.runs.expectedTotal) * 100) : 0

  const metricCard = (
    slot: string,
    label: string,
    value: string | number,
    sub: string,
    icon: React.ReactNode,
    onClick?: () => void,
  ) => (
    <YStack
      key={slot}
      data-slot={slot}
      render={onClick ? 'button' : undefined}
      onClick={onClick}
      p="$3.5"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="$panel"
      gap="$1.5"
      flexBasis={150}
      minW={140}
      maxW="100%"
      flex={1}
      items="flex-start"
      cursor={onClick ? 'pointer' : undefined}
      hoverStyle={onClick ? { bg: '$hover' } : undefined}
      $platform-web={{ textAlign: 'left' }}
    >
      <XStack width="100%" items="center" justify="space-between" gap="$2">
        <Text fontSize="$1" fontWeight="500" color="$faint" shrink={1}>
          {label}
        </Text>
        <XStack opacity={0.75} shrink={0}>{icon}</XStack>
      </XStack>
      <Text
        fontSize="$6"
        fontWeight="600"
        color="$ink"
        fontFamily="$mono"
        $platform-web={TABULAR}
      >
        {value}
      </Text>
      <Text fontSize="$1" color="$soft" numberOfLines={2} width="100%">
        {sub}
      </Text>
    </YStack>
  )

  return (
    <YStack data-slot="science-overview" gap="$5" minW={0} maxW="100%">
      {/* Research Progress & Goals Summary Strip (100% live backend state) */}
      <YStack
        data-slot="science-goals-strip"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3.5"
        minW={0}
        maxW="100%"
      >
        <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2.5">
          <YStack gap="$0.5" flex={1} minW={200}>
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Research progress & qualification truth')}
            </Text>
            <Text fontSize="$1" color="$faint">
              {t('Live counts from Hanzo Cloud (/v1/research, /v1/science, /v1/workflow) · retracted runs excluded from verified totals')}
            </Text>
          </YStack>
          <XStack items="center" gap="$1.5" flexWrap="wrap" maxW="100%">
            <Button
              size="sm"
              variant="outline"
              data-slot="goals-nav-models"
              onPress={() => (onNavigate ? onNavigate('/science/models') : onNavigateTab('models'))}
            >
              <Compass size={13} aria-hidden />
              {t('Model Zoo & Radar')}
            </Button>
            <Button size="sm" variant="ghost" data-slot="goals-nav-studies" onPress={() => onNavigateTab('studies')}>
              {t('Studies')}
              <ArrowRight size={12} aria-hidden />
            </Button>
            <Button size="sm" variant="ghost" data-slot="goals-nav-serving" onPress={() => onNavigateTab('serving')}>
              {t('Serving')}
              <ArrowRight size={12} aria-hidden />
            </Button>
            <Button size="sm" variant="ghost" data-slot="goals-nav-autonomy" onPress={() => onNavigateTab('autonomy')}>
              {t('Autonomy')}
              <ArrowRight size={12} aria-hidden />
            </Button>
            <Button size="sm" variant="ghost" data-slot="goals-nav-machines" onPress={() => onNavigateTab('machines')}>
              {t('Machines')}
              <ArrowRight size={12} aria-hidden />
            </Button>
          </XStack>
        </XStack>

        <XStack gap="$3" flexWrap="wrap" items="stretch" minW={0} maxW="100%">
          {/* Active Studies */}
          <YStack
            data-slot="goal-card-studies"
            flex={1}
            flexBasis={165}
            minW={0}
            maxW="100%"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$sunken"
            gap="$2"
          >
            <XStack items="center" justify="space-between" gap="$2">
              <Text fontSize="$1" fontWeight="600" color="$faint">
                {t('Active studies')}
              </Text>
              <BookOpen size={13} aria-hidden />
            </XStack>
            <XStack items="baseline" gap="$2" flexWrap="wrap">
              <Text fontSize="$6" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                {goals.studies.total}
              </Text>
              {goals.studies.programsCount > 0 ? (
                <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                  {t('{count} programs', { count: goals.studies.programsCount })}
                </Text>
              ) : null}
            </XStack>
            {goals.studies.total > 0 ? (
              <YStack gap="$1">
                <XStack height={5} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                  <XStack bg="$ink" rounded="$3" width={`${studyPct}%`} />
                </XStack>
                <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                  {goals.studies.withRuns}/{goals.studies.total} {t('with runs')}
                  {goals.studies.withFindings > 0 ? ` · ${goals.studies.withFindings} ${t('with findings')}` : ''}
                </Text>
              </YStack>
            ) : (
              <Text fontSize="$1" color="$faint">
                {t('No studies recorded yet')}
              </Text>
            )}
          </YStack>

          {/* Pre-Registered Hypotheses */}
          <YStack
            data-slot="goal-card-hypotheses"
            flex={1}
            flexBasis={165}
            minW={0}
            maxW="100%"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$sunken"
            gap="$2"
          >
            <XStack items="center" justify="space-between" gap="$2">
              <Text fontSize="$1" fontWeight="600" color="$faint">
                {t('Pre-registered hypotheses')}
              </Text>
              <FlaskConical size={13} aria-hidden />
            </XStack>
            <XStack items="baseline" gap="$2" flexWrap="wrap">
              <Text fontSize="$6" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                {goals.hypotheses.total}
              </Text>
              {goals.hypotheses.total > 0 ? (
                <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                  {goals.hypotheses.evidenced} {t('evidenced')} · {goals.hypotheses.open} {t('open')}
                </Text>
              ) : null}
            </XStack>
            {goals.hypotheses.total > 0 ? (
              <YStack gap="$1">
                <XStack height={5} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                  <XStack bg="$ink" rounded="$3" width={`${hypPct}%`} />
                </XStack>
                <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                  {goals.hypotheses.supported} {t('supported')} · {goals.hypotheses.refuted} {t('refuted')}
                </Text>
              </YStack>
            ) : (
              <Text fontSize="$1" color="$faint">
                {t('No pre-registered hypotheses yet')}
              </Text>
            )}
          </YStack>

          {/* Live Runs by Qualification Truth */}
          <YStack
            data-slot="goal-card-runs"
            flex={1.3}
            flexBasis={205}
            minW={0}
            maxW="100%"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$sunken"
            gap="$2"
          >
            <XStack items="center" justify="space-between" gap="$2">
              <Text fontSize="$1" fontWeight="600" color="$faint">
                {t('Live runs by qualification')}
              </Text>
              <ShieldCheck size={13} aria-hidden />
            </XStack>
            <XStack items="baseline" gap="$2" flexWrap="wrap">
              <Text fontSize="$6" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                {runTotal}
              </Text>
              {goals.runs.retracted > 0 ? (
                <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                  ({goals.runs.retracted} {t('retracted excluded')})
                </Text>
              ) : null}
            </XStack>
            {runTotal > 0 ? (
              <YStack gap="$1">
                <XStack height={5} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                  {verifiedPct > 0 ? <XStack bg="var(--state-success)" width={`${verifiedPct}%`} /> : null}
                  {candidatePct > 0 ? <XStack bg="var(--art-tide)" width={`${candidatePct}%`} /> : null}
                  {exploratoryPct > 0 ? <XStack bg="$faint" opacity={0.45} width={`${exploratoryPct}%`} /> : null}
                </XStack>
                <XStack gap="$2" flexWrap="wrap">
                  <Text fontSize="$1" fontFamily="$mono" color="var(--state-success)" $platform-web={TABULAR}>
                    {goals.runs.verified} {t('Verified')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                    {goals.runs.candidateConsistent} {t('Candidate')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                    {goals.runs.exploratory} {t('Exploratory')}
                  </Text>
                </XStack>
              </YStack>
            ) : (
              <Text fontSize="$1" color="$faint">
                {t('No live runs recorded yet')}
              </Text>
            )}
            {goals.runs.expectedUnavailable ? (
              <Text fontSize="$1" color="$bad">
                {t('Expected runs unavailable')}
              </Text>
            ) : goals.runs.expectedTotal > 0 ? (
              <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                {t('Planned')}: {goals.runs.expectedComplete}/{goals.runs.expectedTotal} ({expectedPct}%)
                {goals.runs.expectedMissing > 0 ? ` · ${goals.runs.expectedMissing} ${t('missing')}` : ''}
              </Text>
            ) : null}
          </YStack>

          {/* Dataset Coverage */}
          <YStack
            data-slot="goal-card-datasets"
            flex={1}
            flexBasis={165}
            minW={0}
            maxW="100%"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$sunken"
            gap="$2"
          >
            <XStack items="center" justify="space-between" gap="$2">
              <Text fontSize="$1" fontWeight="600" color="$faint">
                {t('Dataset coverage')}
              </Text>
              <Database size={13} aria-hidden />
            </XStack>
            <Text fontSize="$6" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
              {goals.datasets.totalDecontaminatedRows !== null
                ? format.number(goals.datasets.totalDecontaminatedRows)
                : goals.datasets.recordCount > 0
                  ? goals.datasets.recordCount
                  : '—'}
            </Text>
            <Text fontSize="$1" color="$soft" numberOfLines={2}>
              {goals.datasets.recordCount > 0
                ? goals.datasets.totalDecontaminatedRows !== null
                  ? t('{count} dataset records · decontaminated rows reported', {
                      count: goals.datasets.recordCount,
                    })
                  : t('{count} dataset records (row counts not reported)', {
                      count: goals.datasets.recordCount,
                    })
                : t('No dataset records in ledger yet')}
            </Text>
          </YStack>

          {/* Queue & Fleet Throughput */}
          <YStack
            data-slot="goal-card-queue"
            flex={1}
            flexBasis={165}
            minW={0}
            maxW="100%"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$sunken"
            gap="$2"
          >
            <XStack items="center" justify="space-between" gap="$2">
              <Text fontSize="$1" fontWeight="600" color="$faint">
                {t('Queue throughput')}
              </Text>
              <Activity size={13} aria-hidden />
            </XStack>
            <Text fontSize="$6" fontWeight="600" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
              {goals.queue.unavailable
                ? '—'
                : activities
                  ? `${goals.queue.running} / ${goals.queue.queued}`
                  : goals.queue.running}
            </Text>
            <Text fontSize="$1" color="$soft" numberOfLines={2} fontFamily="$mono" $platform-web={TABULAR}>
              {goals.queue.unavailable
                ? t('Queue status unavailable')
                : activities
                  ? `${goals.queue.running} ${t('running')} · ${goals.queue.queued} ${t('queued')}${
                      goals.queue.deferred > 0 ? ` · ${goals.queue.deferred} ${t('deferred')}` : ''
                    }`
                  : goals.queue.machinesUnavailable
                    ? `${goals.queue.running} ${t('active')} · ${t('fleet unavailable')}`
                    : `${goals.queue.running} ${t('active')} · ${goals.queue.onlineMachines}/${goals.queue.totalMachines} ${t('nodes')}`}
            </Text>
          </YStack>
        </XStack>
      </YStack>

      {/* Live Metrics Band */}
      <XStack gap="$3" flexWrap="wrap" minW={0} maxW="100%">
        {metricCard(
          'metric-active-runs',
          t('Active runs'),
          activityUnavailable ? '—' : summary.activeRuns,
          `${summary.totalRuns} recorded runs · ${summary.totalStudies} studies`,
          <Activity size={14} aria-hidden />,
          () => onNavigateTab('autonomy'),
        )}
        {metricCard(
          'metric-total-experiments',
          t('Total experiments'),
          summary.totalExperiments,
          `${summary.retainedExperiments} retained versions · ${summary.totalBenchmarks} benchmarks`,
          <FlaskConical size={14} aria-hidden />,
          () => onNavigateTab('studies'),
        )}
        {metricCard(
          'metric-qualified-wins',
          t('Qualified wins'),
          summary.qualifiedWins,
          t('verdict = proven (benchmark-qualified)'),
          <Award size={14} aria-hidden />,
          () => onNavigateTab('studies'),
        )}
        {metricCard(
          'metric-promising-leads',
          t('Promising leads'),
          summary.promisingLeads,
          t('Screening / dev lifts · Unqualified (never counted as wins)'),
          <Lightbulb size={14} aria-hidden />,
          () => onNavigateTab('studies'),
        )}
        {metricCard(
          'metric-refutations',
          t('Refutations'),
          summary.refutedCount,
          t("Preserved knowledge · Don't re-chase"),
          <ShieldAlert size={14} aria-hidden />,
          () => onNavigateTab('studies'),
        )}
        {metricCard(
          'metric-compute-fleet',
          t('Compute & GPUs'),
          `$${summary.totalCostUsd.toFixed(2)}`,
          machinesUnavailable
            ? t('Machine status unavailable')
            : `${summary.onlineMachines}/${machines.length} machines online · ${summary.totalGpus} GPUs · ${summary.totalGpuHours}h`,
          <Cpu size={14} aria-hidden />,
          () => onNavigateTab('machines'),
        )}
        {metricCard(
          'metric-serving',
          t('Serving tok/s'),
          best.length > 0
            ? best.map((b) => `${b.host} ${format.number(b.decode, { maximumFractionDigits: 0 })}`).join(' · ')
            : '—',
          best.length > 0
            ? t('{model} · best single-stream decode per host', { model: matrix.model })
            : t('No serving readings yet'),
          <Gauge size={14} aria-hidden />,
          () => onNavigateTab('serving'),
        )}
      </XStack>

      {/* Live Benchmark Results, Baseline -> Latest Gains & Regressions */}
      <BenchmarkDeltaPanel runs={runs} onNavigateTab={onNavigateTab} />

      {/* Live Watch: Programs, Agent Shootout Leaderboard, Expected Runs Gate & Live Runs Explorer */}
      <LiveWatchPanels
        runs={runs}
        studies={studies}
        expectedRuns={expectedRuns}
        sciencePrograms={activePrograms}
      />

      {/* Research Velocity Charts */}
      <ResearchVelocity experiments={experiments} />

      {/* Executive Research Briefing: 2x2 KPIs, Before/After Bars, Ledger Table & Qualification Criteria */}
      {!machinesUnavailable ? (
        <ResearchBriefingPanels
          summary={summary}
          experiments={experiments}
          onNavigateTab={onNavigateTab}
          onInspectExperiment={onInspectExperiment}
        />
      ) : null}

      {/* Discoveries & Promising Leads vs Preserved Refutations */}
      <XStack gap="$4" flexWrap="wrap" items="stretch" minW={0} maxW="100%">
        <YStack
          data-slot="overview-discoveries"
          flex={1}
          flexBasis={280}
          minW={0}
          maxW="100%"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$3"
        >
          <XStack items="flex-start" justify="space-between" gap="$2">
            <YStack flex={1} minW={0} gap={2}>
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Latest Qualified Discoveries & Screening Leads')}
              </Text>
              <Text fontSize="$1" color="$faint">
                {t('Strictly separates benchmark-qualified wins from unqualified development lifts')}
              </Text>
            </YStack>
            <Button size="sm" variant="ghost" shrink={0} onPress={() => onNavigateTab('studies')}>
              {t('All')}
              <ArrowRight size={13} aria-hidden />
            </Button>
          </XStack>

          {qualifiedDiscoveries.length === 0 && promisingLeads.length === 0 ? (
            <Text fontSize="$2" color="$faint">
              {t('No qualified discoveries or screening leads recorded in this org yet.')}
            </Text>
          ) : (
            <YStack gap="$2">
              {[...qualifiedDiscoveries, ...promisingLeads].slice(0, 6).map((exp) => {
                const v = classifyVerdict(exp)
                return (
                  <YStack
                    key={exp.id}
                    render="button"
                    data-slot={`discovery-row-${exp.id}`}
                    data-verdict={v}
                    onClick={() => onInspectExperiment(exp)}
                    p="$3"
                    rounded="$3"
                    borderWidth={1}
                    borderColor="$edge"
                    bg="$sunken"
                    gap="$1"
                    items="flex-start"
                    cursor="pointer"
                    hoverStyle={{ bg: '$hover' }}
                    $platform-web={{ textAlign: 'left' }}
                  >
                    <XStack width="100%" items="center" justify="space-between" gap="$2" flexWrap="wrap">
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1} flex={1} minW={0}>
                        {exp.id}
                      </Text>
                      <XStack px="$2" py={2} rounded="$2" bg={v === 'proven' ? '$raised' : '$hover'} shrink={0}>
                        <Text
                          fontSize="$1"
                          fontWeight="600"
                          color={v === 'proven' ? 'var(--state-success)' : '$soft'}
                        >
                          {verdictLabel(v)}
                        </Text>
                      </XStack>
                    </XStack>
                    <Text fontSize="$2" color="$soft" numberOfLines={2}>
                      {String(exp.meta?.conclusion || exp.meta?.hypothesis || `${exp.subject} on ${exp.task}`)}
                    </Text>
                    <Text fontSize="$1" color="$faint" fontFamily="$mono" $platform-web={TABULAR}>
                      {exp.metric}={exp.value} (n={exp.n})
                      {exp.git_sha ? ` · ${exp.git_sha.slice(0, 10)}` : ''}
                    </Text>
                  </YStack>
                )
              })}
            </YStack>
          )}
        </YStack>

        {/* First-class Refutations ("Don't Re-Chase") */}
        <YStack
          data-slot="overview-refutations"
          flex={1}
          flexBasis={280}
          minW={0}
          maxW="100%"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$3"
        >
          <XStack items="flex-start" justify="space-between" gap="$2">
            <YStack flex={1} minW={0} gap={2}>
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t("Preserved Refutations · Don't Re-Chase")}
              </Text>
              <Text fontSize="$1" color="$faint">
                {t('Negative findings retained as institutional scientific memory')}
              </Text>
            </YStack>
            <XStack px="$2" py={2} rounded="$2" bg="$hover" shrink={0}>
              <Text fontSize="$1" fontWeight="600" color="$soft" fontFamily="$mono" $platform-web={TABULAR}>
                {summary.refutedCount}
              </Text>
            </XStack>
          </XStack>

          {refutedFindings.length === 0 ? (
            <Text fontSize="$2" color="$faint">
              {t('No refuted hypotheses recorded yet. Failed replications and regressions are preserved here so autonomous loops never re-run dead ends.')}
            </Text>
          ) : (
            <YStack gap="$2">
              {refutedFindings.map((exp) => (
                <YStack
                  key={exp.id}
                  render="button"
                  data-slot={`refuted-row-${exp.id}`}
                  onClick={() => onInspectExperiment(exp)}
                  p="$3"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  bg="$sunken"
                  gap="$1"
                  items="flex-start"
                  cursor="pointer"
                  hoverStyle={{ bg: '$hover' }}
                  $platform-web={{ textAlign: 'left' }}
                >
                  <XStack width="100%" items="center" justify="space-between" gap="$2" flexWrap="wrap">
                    <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1} flex={1} minW={0}>
                      {exp.id}
                    </Text>
                    <XStack px="$2" py={2} rounded="$2" bg="$hover" shrink={0}>
                      <Text fontSize="$1" fontWeight="600" color="$bad">
                        {t("Refuted · Don't re-chase")}
                      </Text>
                    </XStack>
                  </XStack>
                  <Text fontSize="$2" color="$soft" numberOfLines={2}>
                    {String(exp.meta?.failure_diagnosis || exp.meta?.because || exp.meta?.conclusion || 'Negative finding')}
                  </Text>
                  <Text fontSize="$1" color="$faint" fontFamily="$mono" $platform-web={TABULAR}>
                    {exp.subject} · {exp.metric}={exp.value}
                    {exp.git_sha ? ` · ${exp.git_sha.slice(0, 10)}` : ''}
                  </Text>
                </YStack>
              ))}
            </YStack>
          )}
        </YStack>
      </XStack>

      {/* Top Ranked Next Opportunities */}
      <YStack
        data-slot="overview-opportunities"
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
          <YStack gap={2} flex={1} minW={200}>
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Top Ranked Next Opportunities')}
            </Text>
            <Text fontSize="$1" color="$faint">
              {t('Prioritized by expected improvement per unit compute cost across scaling axes')}
            </Text>
          </YStack>
          <Button size="sm" variant="ghost" onPress={() => onNavigateTab('autonomy')}>
            {t('Open Autonomy Queue')}
            <ArrowRight size={13} aria-hidden />
          </Button>
        </XStack>

        {topOpportunities.length === 0 ? (
          <Text fontSize="$2" color="$faint">
            {t('No open opportunities queued yet. Pre-register a hypothesis or record an experiment with next_hypothesis to populate the autonomous queue.')}
          </Text>
        ) : (
          <YStack gap="$2">
            {topOpportunities.map((op) => (
              <XStack
                key={op.opportunity_id}
                data-slot={`opportunity-card-${op.opportunity_id}`}
                p="$3"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$sunken"
                items="center"
                justify="space-between"
                flexWrap="wrap"
                gap="$3"
              >
                <YStack flex={1} minW={0} flexBasis={220} gap="$1">
                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {op.domain}
                    </Text>
                    <XStack px="$2" py={2} rounded="$2" bg="$hover">
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {op.axis}
                      </Text>
                    </XStack>
                    <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                      +{Math.round(op.expected_improvement * 100)}% expected · score {op.priority_score.toFixed(2)}
                    </Text>
                  </XStack>
                  <Text fontSize="$2" color="$soft">
                    {op.proposed_approach}
                  </Text>
                </YStack>
                <Button size="sm" variant="outline" onPress={() => onLaunchOpportunity(op)}>
                  {t('Pre-register & Run')}
                </Button>
              </XStack>
            ))}
          </YStack>
        )}
      </YStack>
    </YStack>
  )
}
