'use client'

/**
 * `/science/evolution` & `/science/evolution/:appId` Lineage View (app#689).
 *
 * View inside the existing Hanzo Science app (never a 100th app).
 * Lists all catalog-backed applications from HIP-1418 (`catalog.ts`),
 * binds each row to real `/v1/research/*` records when present, displays
 * honest `null / unverified` empty states with zero fabricated metrics, and
 * provides strictly opt-in (default OFF) local/node contribution policy
 * controls that never interfere with private local use.
 */

import { useCallback, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Switch, Text } from '@hanzo/ui'
import {
  ArrowLeft,
  ArrowUpRight,
  FlaskConical,
  GitBranch,
  Globe,
  Search,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react'
import { CatalogAppIcon } from '../CatalogAppIcon'
import { CoScientistDialog } from '../CoScientist'
import { PublishWithHanzoDialog } from '../PublishWithHanzo'
import {
  BETA_APP_IDS,
  CATALOG,
  CATALOG_SUITE_HEADING,
  CATALOG_SUITES,
  LIVE_APP_IDS,
  catalogApp,
  type CatalogApp,
  type CatalogSuite,
} from '../lib/catalog'
import {
  classifyVerdict,
  sciencePath,
  type BenchmarkRecord,
  type ExperimentRecord,
  type RunRecord,
  type StudyRecord,
  type VerdictClass,
} from './types'

export type ContributionSourceMode = 'local-hanzod' | 'linked-oauth-byok'

export interface ContributionPolicy {
  /** Strictly opt-in: ALWAYS defaults to false so private local use is never touched. */
  enabled: boolean
  sourceMode: ContributionSourceMode
  onlyWhenIdle: boolean
  maxUtilPct: 10 | 25 | 50
  dailyBudgetUsd: 0 | 2 | 5 | 10
  sandboxOnly: true
  allowPrivateDataUpload: false
}

export const CONTRIBUTION_POLICY_KEY = 'hz_science_evolution_policy_v1'

export const DEFAULT_CONTRIBUTION_POLICY: ContributionPolicy = {
  enabled: false,
  sourceMode: 'local-hanzod',
  onlyWhenIdle: true,
  maxUtilPct: 25,
  dailyBudgetUsd: 0,
  sandboxOnly: true,
  allowPrivateDataUpload: false,
}

export function readContributionPolicy(): ContributionPolicy {
  if (typeof window === 'undefined') return DEFAULT_CONTRIBUTION_POLICY
  try {
    const raw = window.localStorage.getItem(CONTRIBUTION_POLICY_KEY)
    if (!raw) return DEFAULT_CONTRIBUTION_POLICY
    const parsed = JSON.parse(raw) as Partial<ContributionPolicy>
    return {
      enabled: parsed.enabled === true,
      sourceMode: parsed.sourceMode === 'linked-oauth-byok' ? 'linked-oauth-byok' : 'local-hanzod',
      onlyWhenIdle: parsed.onlyWhenIdle !== false,
      maxUtilPct: parsed.maxUtilPct === 10 || parsed.maxUtilPct === 50 ? parsed.maxUtilPct : 25,
      dailyBudgetUsd:
        parsed.dailyBudgetUsd === 2 || parsed.dailyBudgetUsd === 5 || parsed.dailyBudgetUsd === 10
          ? parsed.dailyBudgetUsd
          : 0,
      sandboxOnly: true,
      allowPrivateDataUpload: false,
    }
  } catch {
    return DEFAULT_CONTRIBUTION_POLICY
  }
}

export function saveContributionPolicy(policy: ContributionPolicy): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      CONTRIBUTION_POLICY_KEY,
      JSON.stringify({
        ...policy,
        sandboxOnly: true,
        allowPrivateDataUpload: false,
      }),
    )
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export interface AppEvolutionEvidence {
  experiments: ExperimentRecord[]
  runs: RunRecord[]
  studies: StudyRecord[]
  totalCostUsd: number | null
  latestVerdict: VerdictClass | null
  provenCount: number
  refutedCount: number
}

function tokenMatchesApp(value: string | undefined, app: CatalogApp): boolean {
  if (!value) return false
  const lower = value.toLowerCase()
  const hipLower = app.hip.toLowerCase()
  if (lower.includes(hipLower)) return true
  if (lower === app.id || lower === `app:${app.id}` || lower === `hanzo/${app.id}` || lower === `hanzoai/${app.id}`) {
    return true
  }
  for (const repo of app.source) {
    if (lower === repo.toLowerCase() || lower.includes(repo.toLowerCase())) return true
  }
  return false
}

/**
 * Bind real `/v1/research/*` records to a canonical catalog app.
 * Never invents metrics: when no records match, returns empty arrays and `null` aggregates.
 */
export function matchAppEvidence(
  app: CatalogApp,
  experiments: readonly ExperimentRecord[],
  runs: readonly RunRecord[],
  studies: readonly StudyRecord[],
): AppEvolutionEvidence {
  const matchedExp = experiments.filter(
    (e) =>
      tokenMatchesApp(e.subject, app) ||
      tokenMatchesApp(e.task, app) ||
      tokenMatchesApp(e.meta?.repo, app) ||
      tokenMatchesApp(e.meta?.study, app) ||
      (e.tags ?? []).some((tag) => tokenMatchesApp(tag, app)),
  )
  const matchedRuns = runs.filter(
    (r) =>
      tokenMatchesApp(r.system, app) ||
      tokenMatchesApp(r.study, app) ||
      tokenMatchesApp(r.benchmark, app),
  )
  const matchedStudies = studies.filter(
    (s) => tokenMatchesApp(s.id, app) || tokenMatchesApp(s.title, app),
  )

  if (matchedExp.length === 0 && matchedRuns.length === 0 && matchedStudies.length === 0) {
    return {
      experiments: [],
      runs: [],
      studies: [],
      totalCostUsd: null,
      latestVerdict: null,
      provenCount: 0,
      refutedCount: 0,
    }
  }

  let totalCost = 0
  let hasCost = false
  let provenCount = 0
  let refutedCount = 0
  let latestVerdict: VerdictClass | null = null

  const sorted = [...matchedExp].sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0))
  for (const exp of sorted) {
    if (typeof exp.cost_usd === 'number' && Number.isFinite(exp.cost_usd)) {
      totalCost += exp.cost_usd
      hasCost = true
    }
    const verdict = classifyVerdict(exp)
    if (!latestVerdict) latestVerdict = verdict
    if (verdict === 'proven') provenCount += 1
    if (verdict === 'refuted') refutedCount += 1
  }

  return {
    experiments: sorted,
    runs: matchedRuns,
    studies: matchedStudies,
    totalCostUsd: hasCost ? totalCost : null,
    latestVerdict,
    provenCount,
    refutedCount,
  }
}

function verdictLabel(v: VerdictClass | null): string {
  if (!v) return 'Unverified'
  if (v === 'proven') return 'Proven'
  if (v === 'promising_inconclusive') return 'Promising (inconclusive)'
  if (v === 'refuted') return 'Refuted'
  return 'Inconclusive'
}

export function EvolutionTab({
  selectedAppId,
  studies,
  benchmarks,
  runs,
  experiments,
  onNavigate,
}: {
  selectedAppId: string | null
  studies: readonly StudyRecord[]
  benchmarks: readonly BenchmarkRecord[]
  runs: readonly RunRecord[]
  experiments: readonly ExperimentRecord[]
  onNavigate: (to: string) => void
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [suiteFilter, setSuiteFilter] = useState<'all' | CatalogSuite>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'beta'>('all')
  const [coScientistApp, setCoScientistApp] = useState<CatalogApp | null>(null)
  const [publishApp, setPublishApp] = useState<CatalogApp | null>(null)
  const [policy, setPolicy] = useState<ContributionPolicy>(() => readContributionPolicy())

  const updatePolicy = useCallback((patch: Partial<ContributionPolicy>) => {
    setPolicy((prev) => {
      const next: ContributionPolicy = {
        ...prev,
        ...patch,
        sandboxOnly: true,
        allowPrivateDataUpload: false,
      }
      saveContributionPolicy(next)
      return next
    })
  }, [])

  const revokePolicy = useCallback(() => {
    saveContributionPolicy(DEFAULT_CONTRIBUTION_POLICY)
    setPolicy(DEFAULT_CONTRIBUTION_POLICY)
  }, [])

  const evidenceByApp = useMemo(() => {
    const map = new Map<string, AppEvolutionEvidence>()
    for (const app of CATALOG) {
      map.set(app.id, matchAppEvidence(app, experiments, runs, studies))
    }
    return map
  }, [experiments, runs, studies])

  const totalMatchedRuns = useMemo(() => {
    let count = 0
    for (const ev of evidenceByApp.values()) count += ev.runs.length + ev.experiments.length
    return count
  }, [evidenceByApp])

  const selectedApp = selectedAppId ? catalogApp(selectedAppId) ?? null : null
  const selectedEvidence = selectedApp ? evidenceByApp.get(selectedApp.id) ?? null : null

  const filteredApps = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return CATALOG.filter((app) => {
      if (suiteFilter !== 'all' && app.suite !== suiteFilter) return false
      if (statusFilter !== 'all' && app.status !== statusFilter) return false
      if (!needle) return true
      return (
        app.name.toLowerCase().includes(needle) ||
        app.id.toLowerCase().includes(needle) ||
        app.hip.toLowerCase().includes(needle) ||
        app.suite.toLowerCase().includes(needle) ||
        app.source.some((s) => s.toLowerCase().includes(needle))
      )
    })
  }, [query, suiteFilter, statusFilter])

  return (
    <YStack gap="$4" minW={0} data-slot="science-evolution-tab">
      {/* Selected App Detail View (/science/evolution/:appId) */}
      {selectedApp ? (
        <YStack
          gap="$4"
          p="$4"
          rounded="$4"
          bg="$panel"
          borderWidth={1}
          borderColor="var(--border-strong)"
          data-slot="evolution-app-detail"
          data-evolution-app={selectedApp.id}
        >
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <Button
              size="xs"
              variant="ghost"
              rounded="$3"
              onPress={() => onNavigate(sciencePath('evolution'))}
              data-slot="evolution-back"
            >
              <XStack items="center" gap="$1">
                <ArrowLeft size={13} aria-hidden />
                <Text fontSize="$2" color="$soft">
                  {t('All {n} apps', { n: CATALOG.length })}
                </Text>
              </XStack>
            </Button>

            <XStack items="center" gap="$2" flexWrap="wrap">
              <Button
                size="xs"
                variant="outline"
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => window.open(selectedApp.hipUrl, '_blank', 'noopener,noreferrer')}
                data-slot="evolution-explore-hip"
              >
                <XStack items="center" gap="$1">
                  <Text fontSize="$1" color="$ink">
                    {t('Explore HIP')} ({selectedApp.hip})
                  </Text>
                  <ArrowUpRight size={12} aria-hidden />
                </XStack>
              </Button>
              <Button
                size="xs"
                variant="secondary"
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => setCoScientistApp(selectedApp)}
                data-slot="evolution-open-coscientist"
              >
                <XStack items="center" gap="$1">
                  <FlaskConical size={12} aria-hidden />
                  <Text fontSize="$1" color="$ink">
                    {t('Contribute')}
                  </Text>
                </XStack>
              </Button>
              <Button
                size="xs"
                variant="outline"
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => setPublishApp(selectedApp)}
                data-slot="evolution-open-publish"
              >
                <XStack items="center" gap="$1">
                  <Globe size={12} aria-hidden />
                  <Text fontSize="$1" color="$ink">
                    {t('Publish')}
                  </Text>
                </XStack>
              </Button>
            </XStack>
          </XStack>

          <YStack gap="$1.5">
            <XStack items="center" gap="$2.5" flexWrap="wrap">
              <CatalogAppIcon id={selectedApp.id} size={40} framed decorative />
              <Text fontFamily="$mono" fontSize="$2" color="$aside">
                #{selectedApp.number}
              </Text>
              <Text fontSize="$5" fontWeight="600" color="$ink">
                {selectedApp.name}
              </Text>
              <XStack
                px="$2"
                py="$0.5"
                rounded={999}
                bg={selectedApp.status === 'live' ? '$raised' : '$sunken'}
                borderWidth={1}
                borderColor="$edge"
              >
                <Text fontSize="$1" fontWeight="500" color={selectedApp.status === 'live' ? '$ink' : '$soft'}>
                  {selectedApp.status === 'live' ? t('Live') : t('Beta')}
                </Text>
              </XStack>
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                {selectedApp.hip} · {t(CATALOG_SUITE_HEADING[selectedApp.suite])}
              </Text>
            </XStack>
            <Text fontSize="$2" color="$soft" lineHeight="$3">
              {t(selectedApp.summary)}
            </Text>
            <XStack items="center" gap="$3" flexWrap="wrap" pt="$1">
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                {t('Upstream / Source')}: {selectedApp.source.length > 0 ? selectedApp.source.join(', ') : 'null'}
              </Text>
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                {t('License')}: {selectedApp.license}
              </Text>
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                {t('Issue')}: #{588 + selectedApp.number}
              </Text>
            </XStack>
          </YStack>

          {/* Honest Lineage & Evidence Grid */}
          <XStack
            display="grid"
            gridTemplateColumns="repeat(4, minmax(0, 1fr))"
            $max-md={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
            gap="$2.5"
          >
            <YStack p="$3" rounded="$3" bg="$raised" borderWidth={1} borderColor="$edge" gap="$1">
              <Text fontSize="$1" color="$aside">{t('Recorded runs')}</Text>
              <Text fontFamily="$mono" fontSize="$4" fontWeight="600" color="$ink" data-slot="evolution-detail-runs">
                {selectedEvidence ? selectedEvidence.experiments.length + selectedEvidence.runs.length : 0}
              </Text>
            </YStack>
            <YStack p="$3" rounded="$3" bg="$raised" borderWidth={1} borderColor="$edge" gap="$1">
              <Text fontSize="$1" color="$aside">{t('Latest verdict')}</Text>
              <Text fontFamily="$mono" fontSize="$2" fontWeight="600" color="$ink" data-slot="evolution-detail-verdict">
                {verdictLabel(selectedEvidence?.latestVerdict ?? null)}
              </Text>
            </YStack>
            <YStack p="$3" rounded="$3" bg="$raised" borderWidth={1} borderColor="$edge" gap="$1">
              <Text fontSize="$1" color="$aside">{t('Total cost (USD)')}</Text>
              <Text fontFamily="$mono" fontSize="$3" fontWeight="600" color="$ink">
                {selectedEvidence?.totalCostUsd !== null && selectedEvidence?.totalCostUsd !== undefined
                  ? `$${selectedEvidence.totalCostUsd.toFixed(2)}`
                  : 'null'}
              </Text>
            </YStack>
            <YStack p="$3" rounded="$3" bg="$raised" borderWidth={1} borderColor="$edge" gap="$1">
              <Text fontSize="$1" color="$aside">{t('Independent replication')}</Text>
              <Text fontFamily="$mono" fontSize="$2" fontWeight="600" color="$ink">
                {selectedEvidence && selectedEvidence.provenCount > 0
                  ? `${selectedEvidence.provenCount} proven`
                  : 'unverified'}
              </Text>
            </YStack>
          </XStack>

          {/* Research & Development Objectives */}
          <YStack p="$3.5" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge" gap="$2">
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Research & Development Objectives')}
            </Text>
            {selectedApp.objectives.map((obj, idx) => (
              <XStack key={idx} items="flex-start" gap="$2">
                <Text fontFamily="$mono" fontSize="$1" color="$aside">0{idx + 1}</Text>
                <Text fontSize="$2" color="$soft" flex={1}>{t(obj)}</Text>
              </XStack>
            ))}
          </YStack>

          {/* Live /v1/research/* Lineage DAG or Honest Empty State */}
          {selectedEvidence && (selectedEvidence.experiments.length > 0 || selectedEvidence.runs.length > 0) ? (
            <YStack gap="$2" data-slot="evolution-evidence-list">
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('Candidate DAG & Recorded Evaluations (/v1/research)')}
              </Text>
              {selectedEvidence.experiments.map((exp) => {
                const v = classifyVerdict(exp)
                return (
                  <YStack
                    key={exp.id}
                    p="$3"
                    rounded="$3"
                    bg="$raised"
                    borderWidth={1}
                    borderColor="$edge"
                    gap="$1.5"
                    data-slot={`evolution-exp-${exp.id}`}
                  >
                    <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                      <XStack items="center" gap="$2">
                        <GitBranch size={13} aria-hidden />
                        <Text fontFamily="$mono" fontSize="$2" fontWeight="600" color="$ink">
                          {exp.id}
                        </Text>
                        <Text fontFamily="$mono" fontSize="$1" color="$soft">
                          {exp.metric}: {exp.value}
                        </Text>
                      </XStack>
                      <XStack px="$2" py="$0.5" rounded={999} bg="$panel" borderWidth={1} borderColor="$edge">
                        <Text fontFamily="$mono" fontSize="$1" color="$ink">
                          {verdictLabel(v)}
                        </Text>
                      </XStack>
                    </XStack>
                    <XStack items="center" gap="$3" flexWrap="wrap">
                      <Text fontFamily="$mono" fontSize="$1" color="$aside">
                        parent: {exp.meta?.parent_experiment ?? (exp.meta?.parent_ids?.join(', ') || 'root')}
                      </Text>
                      <Text fontFamily="$mono" fontSize="$1" color="$aside">
                        git: {exp.git_branch || 'unknown'}@{exp.git_sha ? exp.git_sha.slice(0, 8) : 'null'}
                      </Text>
                      <Text fontFamily="$mono" fontSize="$1" color="$aside">
                        cost: ${exp.cost_usd.toFixed(2)}
                      </Text>
                    </XStack>
                    {exp.meta?.failure_diagnosis ? (
                      <Text fontSize="$1" color="$soft">
                        {t('Failure diagnosis')}: {exp.meta.failure_diagnosis}
                      </Text>
                    ) : null}
                  </YStack>
                )
              })}
            </YStack>
          ) : (
            <YStack
              p="$4"
              rounded="$3"
              bg="$raised"
              borderWidth={1}
              borderColor="$edge"
              gap="$1.5"
              data-slot="evolution-empty-evidence"
            >
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('No recorded evolution runs yet for {name} ({hip}).', {
                  name: selectedApp.name,
                  hip: selectedApp.hip,
                })}
              </Text>
              <Text fontSize="$2" color="$soft" lineHeight="$3">
                {t('Parent candidate DAG, fitness Pareto frontier, cost, failure regressions, independent replication, and approval/rollback gates remain null / unverified until real /v1/research/* runs are recorded. No synthetic scores are shown.')}
              </Text>
            </YStack>
          )}
        </YStack>
      ) : null}

      {/* Header & Honest Summary Metrics */}
      <YStack gap="$3">
        <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
          <YStack gap="$1">
            <XStack items="center" gap="$2">
              <GitBranch size={17} aria-hidden />
              <Text fontSize="$4" fontWeight="600" color="$ink" data-slot="evolution-heading">
                {t('App Evolution Lineage')}
              </Text>
            </XStack>
            <Text fontSize="$2" color="$soft">
              {t('Catalog-backed provenance across all {n} Hanzo apps (HIP-1418). Displays live /v1/research/* evidence and honest unverified states.', { n: CATALOG.length })}
            </Text>
          </YStack>
          <XStack items="center" gap="$2" flexWrap="wrap">
            <XStack px="$2.5" py="$1" rounded={999} bg="$raised" borderWidth={1} borderColor="$edge">
              <Text fontFamily="$mono" fontSize="$1" color="$ink">
                {CATALOG.length} apps · {LIVE_APP_IDS.size} live · {BETA_APP_IDS.size} beta
              </Text>
            </XStack>
            <XStack px="$2.5" py="$1" rounded={999} bg="$panel" borderWidth={1} borderColor="$edge">
              <Text fontFamily="$mono" fontSize="$1" color="$soft">
                {totalMatchedRuns} recorded runs · {benchmarks.length} benchmarks
              </Text>
            </XStack>
          </XStack>
        </XStack>

        {/* Opt-In Local / Node Contribution Policy (DEFAULT OFF) */}
        <YStack
          p="$4"
          rounded="$4"
          bg="$panel"
          borderWidth={1}
          borderColor="$edge"
          gap="$3"
          data-slot="evolution-contribution-policy"
          data-policy-enabled={policy.enabled ? 'true' : 'false'}
        >
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <XStack items="center" gap="$2.5" flex={1} minW={240}>
              {policy.enabled ? (
                <ShieldCheck size={17} color="var(--foreground)" aria-hidden />
              ) : (
                <ShieldOff size={17} color="var(--muted-foreground)" aria-hidden />
              )}
              <YStack gap="$0.5" flex={1}>
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Opt-in Local & Node Contribution Policy')}
                </Text>
                <Text fontSize="$1" color="$soft">
                  {policy.enabled
                    ? t('Opted in locally with explicit ceilings. Private workspace files are never uploaded and no silent compute runs without approval.')
                    : t('Default OFF. Private local use is never interrupted, no credentials are extracted, and no private data is uploaded.')}
                </Text>
              </YStack>
            </XStack>

            <XStack items="center" gap="$2.5">
              <Text fontFamily="$mono" fontSize="$1" color={policy.enabled ? '$ink' : '$aside'} data-slot="evolution-policy-state">
                {policy.enabled ? t('OPTED IN') : t('OFF (DEFAULT)')}
              </Text>
              <Switch
                checked={policy.enabled}
                onCheckedChange={(checked) => updatePolicy({ enabled: Boolean(checked) })}
                aria-label={t('Opt-in community contribution')}
                data-slot="evolution-policy-toggle"
              />
            </XStack>
          </XStack>

          {policy.enabled ? (
            <YStack gap="$3" pt="$2" borderTopWidth={1} borderColor="$edge" data-slot="evolution-policy-controls">
              <XStack items="center" gap="$2" flexWrap="wrap">
                <Text fontSize="$1" fontWeight="500" color="$soft">
                  {t('Execution path')}:
                </Text>
                <Button
                  size="xs"
                  variant={policy.sourceMode === 'local-hanzod' ? 'secondary' : 'outline'}
                  rounded="$3"
                  onPress={() => updatePolicy({ sourceMode: 'local-hanzod' })}
                  data-slot="evolution-policy-source-local"
                >
                  {t('Local model (hanzod)')}
                </Button>
                <Button
                  size="xs"
                  variant={policy.sourceMode === 'linked-oauth-byok' ? 'secondary' : 'outline'}
                  rounded="$3"
                  onPress={() => updatePolicy({ sourceMode: 'linked-oauth-byok' })}
                  data-slot="evolution-policy-source-linked"
                >
                  {t('Linked provider (approved OAuth / BYOK)')}
                </Button>
              </XStack>

              <XStack items="center" gap="$4" flexWrap="wrap">
                <XStack items="center" gap="$1.5">
                  <Text fontSize="$1" color="$soft">{t('Max utilization')}:</Text>
                  {([10, 25, 50] as const).map((pct) => (
                    <Button
                      key={pct}
                      size="xs"
                      variant={policy.maxUtilPct === pct ? 'secondary' : 'ghost'}
                      rounded="$3"
                      onPress={() => updatePolicy({ maxUtilPct: pct })}
                    >
                      {pct}%
                    </Button>
                  ))}
                </XStack>

                <XStack items="center" gap="$1.5">
                  <Text fontSize="$1" color="$soft">{t('Daily budget ceiling')}:</Text>
                  {([0, 2, 5, 10] as const).map((usd) => (
                    <Button
                      key={usd}
                      size="xs"
                      variant={policy.dailyBudgetUsd === usd ? 'secondary' : 'ghost'}
                      rounded="$3"
                      onPress={() => updatePolicy({ dailyBudgetUsd: usd })}
                    >
                      ${usd}
                    </Button>
                  ))}
                </XStack>

                <XStack items="center" gap="$2">
                  <Text fontSize="$1" color="$soft">{t('Idle only')}:</Text>
                  <Switch
                    checked={policy.onlyWhenIdle}
                    onCheckedChange={(checked) => updatePolicy({ onlyWhenIdle: Boolean(checked) })}
                    aria-label={t('Run only when machine is idle')}
                  />
                </XStack>
              </XStack>

              <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                <Text fontFamily="$mono" fontSize="$1" color="$aside">
                  {t('Sandbox: isolated only · Private data upload: disabled · Credential extraction: forbidden')}
                </Text>
                <Button
                  size="xs"
                  variant="outline"
                  rounded="$3"
                  borderColor="var(--border-strong)"
                  onPress={revokePolicy}
                  data-slot="evolution-policy-revoke"
                >
                  {t('Revoke & turn OFF')}
                </Button>
              </XStack>
            </YStack>
          ) : null}
        </YStack>

        {/* Search & Filter Toolbar */}
        <YStack gap="$2.5">
          <XStack items="center" gap="$2.5" flexWrap="wrap">
            <XStack
              flex={1}
              minW={220}
              items="center"
              gap="$2"
              px="$3"
              rounded="$3"
              bg="$panel"
              borderWidth={1}
              borderColor="$edge"
            >
              <Search size={14} color="var(--muted-foreground)" aria-hidden />
              <Input
                flex={1}
                borderWidth={0}
                bg="transparent"
                value={query}
                onChangeText={setQuery}
                placeholder={t('Filter {n} apps by name, HIP, suite, or source repo…', { n: CATALOG.length })}
                aria-label={t('Filter {n} apps', { n: CATALOG.length })}
                data-slot="evolution-search"
              />
            </XStack>
            <XStack items="center" gap="$1.5">
              {(['all', 'live', 'beta'] as const).map((st) => (
                <Button
                  key={st}
                  size="xs"
                  variant={statusFilter === st ? 'secondary' : 'ghost'}
                  rounded={999}
                  onPress={() => setStatusFilter(st)}
                  data-slot={`evolution-status-${st}`}
                >
                  {st === 'all'
                    ? t('All ({n})', { n: CATALOG.length })
                    : st === 'live'
                      ? t('Live ({n})', { n: LIVE_APP_IDS.size })
                      : t('Beta ({n})', { n: BETA_APP_IDS.size })}
                </Button>
              ))}
            </XStack>
          </XStack>

          <XStack items="center" gap="$1.5" flexWrap="wrap">
            <Button
              size="xs"
              variant={suiteFilter === 'all' ? 'secondary' : 'outline'}
              rounded={999}
              onPress={() => setSuiteFilter('all')}
            >
              {t('All suites')}
            </Button>
            {CATALOG_SUITES.map((suite) => (
              <Button
                key={suite}
                size="xs"
                variant={suiteFilter === suite ? 'secondary' : 'outline'}
                rounded={999}
                onPress={() => setSuiteFilter(suite)}
              >
                {t(CATALOG_SUITE_HEADING[suite])}
              </Button>
            ))}
          </XStack>
        </YStack>
      </YStack>

      {/* Catalog-backed App Lineage Table */}
      <YStack gap="$2" data-slot="evolution-catalog-list">
        {filteredApps.map((app) => {
          const ev = evidenceByApp.get(app.id)
          const runCount = (ev?.experiments.length ?? 0) + (ev?.runs.length ?? 0)
          const isSelected = selectedApp?.id === app.id
          return (
            <XStack
              key={app.id}
              data-evolution-row={app.id}
              p="$3"
              rounded="$3"
              bg={isSelected ? '$raised' : '$panel'}
              borderWidth={1}
              borderColor={isSelected ? 'var(--foreground)' : '$edge'}
              items="center"
              justify="space-between"
              gap="$3"
              flexWrap="wrap"
              hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
            >
              <XStack items="center" gap="$2.5" flex={1} minW={220}>
                <CatalogAppIcon id={app.id} size={32} framed decorative />
                <Text fontFamily="$mono" fontSize="$1" color="$aside" width={28}>
                  #{app.number}
                </Text>
                <YStack gap={2} flex={1} minW={0}>
                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {app.name}
                    </Text>
                    <XStack
                      px="$1.5"
                      py={1}
                      rounded={999}
                      bg={app.status === 'live' ? '$raised' : '$sunken'}
                      borderWidth={1}
                      borderColor="$edge"
                    >
                      <Text fontSize="$1" color={app.status === 'live' ? '$ink' : '$soft'}>
                        {app.status === 'live' ? t('Live') : t('Beta')}
                      </Text>
                    </XStack>
                    <Text fontFamily="$mono" fontSize="$1" color="$aside">
                      {app.hip}
                    </Text>
                  </XStack>
                  <Text fontFamily="$mono" fontSize="$1" color="$aside" numberOfLines={1}>
                    {app.source.length > 0 ? app.source.join(', ') : 'unassigned'} · {app.license}
                  </Text>
                </YStack>
              </XStack>

              <XStack items="center" gap="$2" flexWrap="wrap">
                <Text fontFamily="$mono" fontSize="$1" color="$soft">
                  {runCount > 0 ? `${runCount} runs · ${verdictLabel(ev?.latestVerdict ?? null)}` : t('No runs yet')}
                </Text>
                <Button
                  size="xs"
                  variant="ghost"
                  rounded="$3"
                  onPress={() => setCoScientistApp(app)}
                  data-slot={`evolution-contribute-${app.id}`}
                >
                  {t('Contribute')}
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  rounded="$3"
                  onPress={() => setPublishApp(app)}
                  data-slot={`evolution-publish-${app.id}`}
                >
                  {t('Publish')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  rounded="$3"
                  borderColor="var(--border-strong)"
                  onPress={() => onNavigate(sciencePath('evolution', '/science', app.id))}
                  data-slot={`evolution-inspect-${app.id}`}
                >
                  {t('Lineage')}
                </Button>
              </XStack>
            </XStack>
          )
        })}
      </YStack>

      <CoScientistDialog
        open={coScientistApp !== null}
        onOpenChange={(open) => {
          if (!open) setCoScientistApp(null)
        }}
        app={coScientistApp}
        onOpenEvolution={(appId) => onNavigate(sciencePath('evolution', '/science', appId))}
      />
      <PublishWithHanzoDialog
        open={publishApp !== null}
        onOpenChange={(open) => {
          if (!open) setPublishApp(null)
        }}
        app={publishApp}
      />
    </YStack>
  )
}
