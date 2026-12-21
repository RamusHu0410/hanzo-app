'use client'

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { ArrowRight, CheckCircle2, Circle, Lock, ShieldAlert } from 'lucide-react'
import {
  classifyVerdict,
  verdictLabel,
  type ExperimentRecord,
  type ResearchSummaryData,
  type ScienceTab,
} from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const

interface ComparisonBarItem {
  id: string
  label: string
  before: number
  after: number
  max: number
  unit: string
  note?: string
}

interface GateItem {
  id: string
  label: string
  target: string
  status: 'qualified' | 'pending' | 'blocked'
}

function formatCompactValue(value: number, metric: string): string {
  if (!Number.isFinite(value)) return '—'
  const lower = metric.toLowerCase()
  const isPct =
    lower.includes('pct') ||
    lower.includes('rate') ||
    lower.includes('acc') ||
    lower.includes('recall') ||
    lower.includes('score') ||
    lower.includes('pass')
  if (isPct && value >= 0 && value <= 100) {
    return `${Number.isInteger(value) ? value : value.toFixed(1)}%`
  }
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

function parseTargetSuffix(raw: string): { label: string; target: string } {
  const cleaned = raw.trim()
  const match = cleaned.match(
    /^(.*?)\s+(?:with\s+)?((?:>=|<=|≥|≤|>|<)\s*[\d.,]+%?(?:\s*(?:pp|percentage points?|ms|µs))?.*)$/i,
  )
  if (match && match[1] && match[2]) {
    return { label: match[1].trim(), target: match[2].trim() }
  }
  const paren = cleaned.match(/^(.*?)\s*\(([^()]{3,36})\)$/)
  if (paren && paren[1] && paren[2]) {
    return { label: paren[1].trim(), target: paren[2].trim() }
  }
  return { label: cleaned, target: 'Qualified' }
}

function activeCanonicalExperiments(experiments: readonly ExperimentRecord[]): ExperimentRecord[] {
  return experiments.filter(
    (e) => e.revision !== 'retracted' && !e.meta?.historical && e.canonical !== false,
  )
}

function deriveComparisonBars(experiments: readonly ExperimentRecord[]): {
  title: string
  caption: string
  items: ComparisonBarItem[]
} {
  const live = activeCanonicalExperiments(experiments)
  if (live.length === 0) {
    return {
      title: 'Experimental progression — baseline vs. latest',
      caption: 'Derived live from /v1/research records when before/after series or repeated measurements exist.',
      items: [],
    }
  }

  // 1. Prefer explicit before/after series reported in live experiment metadata
  for (const exp of live) {
    const raw = exp.meta?.before_after
    if (Array.isArray(raw) && raw.length > 0) {
      const parsed: ComparisonBarItem[] = []
      for (let i = 0; i < raw.length; i++) {
        const row = raw[i] as Record<string, unknown> | null
        if (!row || typeof row !== 'object') continue
        const before = Number(row.before)
        const after = Number(row.after)
        const label = typeof row.label === 'string' ? row.label : ''
        if (label && Number.isFinite(before) && Number.isFinite(after)) {
          const max = Math.max(100, before, after)
          parsed.push({
            id: `${exp.id}-ba-${i}`,
            label,
            before,
            after,
            max,
            unit: typeof row.unit === 'string' ? row.unit : '%',
          })
        }
      }
      if (parsed.length > 0) {
        return {
          title:
            typeof exp.meta?.comparison_title === 'string'
              ? exp.meta.comparison_title
              : `Intervention lift · ${exp.subject}`,
          caption: typeof exp.meta?.note === 'string' ? exp.meta.note : `Measured directly from ${exp.id}`,
          items: parsed.slice(0, 5),
        }
      }
    }
  }

  // 2. Otherwise pair baseline vs latest recorded metric by shared subject/metric across live experiments
  const byKey = new Map<string, ExperimentRecord[]>()
  for (const exp of live) {
    if (!Number.isFinite(exp.value)) continue
    const key = `${exp.subject}::${exp.metric}`
    const list = byKey.get(key) ?? []
    list.push(exp)
    byKey.set(key, list)
  }

  const paired: ComparisonBarItem[] = []
  for (const [key, list] of byKey.entries()) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => (a.ts || 0) - (b.ts || 0))
    const first = sorted[0]
    const last = sorted[sorted.length - 1]
    if (!first || !last || first.value === last.value) continue
    const max = Math.max(
      Math.abs(first.value),
      Math.abs(last.value),
      first.value <= 100 && last.value <= 100 ? 100 : 1,
    )
    const isPct =
      first.metric.includes('pct') || first.metric.includes('rate') || first.metric.includes('acc')
    paired.push({
      id: key,
      label: `${first.subject} · ${first.metric}`,
      before: Math.max(0, first.value),
      after: Math.max(0, last.value),
      max,
      unit: isPct ? '%' : '',
    })
  }
  if (paired.length > 0) {
    return {
      title: 'Experimental progression — baseline vs. latest',
      caption: 'Derived live from chronological /v1/research records sharing a subject and metric.',
      items: paired.slice(0, 4),
    }
  }

  // 3. Verdict distribution strictly from live recorded canonical experiments
  const total = live.length
  const proven = live.filter((e) => classifyVerdict(e) === 'proven').length
  const leads = live.filter((e) => classifyVerdict(e) === 'promising_inconclusive').length
  const refuted = live.filter((e) => classifyVerdict(e) === 'refuted').length
  return {
    title: 'Verification funnel — recorded canonical experiments',
    caption: 'Live distribution across /v1/research verdicts (exploratory lifts never counted as proven wins).',
    items: [
      {
        id: 'funnel-proven',
        label: 'Proven / benchmark-qualified',
        before: 0,
        after: Math.round((proven / total) * 100),
        max: 100,
        unit: '%',
      },
      {
        id: 'funnel-leads',
        label: 'Screening / exploratory leads',
        before: 0,
        after: Math.round((leads / total) * 100),
        max: 100,
        unit: '%',
      },
      {
        id: 'funnel-refuted',
        label: 'Preserved refutations',
        before: 0,
        after: Math.round((refuted / total) * 100),
        max: 100,
        unit: '%',
      },
    ],
  }
}

/**
 * Derive confirmatory criteria strictly from live `/v1/research/experiments` records.
 * Returns an empty list when no criteria exist in the backend — never fabricates a fallback checklist.
 */
function deriveQualificationCriteria(experiments: readonly ExperimentRecord[]): {
  title: string
  passed: number
  total: number
  items: GateItem[]
} {
  const live = activeCanonicalExperiments(experiments)
  const gateExp = live.find(
    (e) =>
      (Array.isArray(e.meta?.confirmatory_gates_required) && e.meta.confirmatory_gates_required.length > 0) ||
      (Array.isArray(e.meta?.gates) && e.meta.gates.length > 0),
  )

  if (!gateExp) {
    return {
      title: 'Confirmatory qualification checklist',
      passed: 0,
      total: 0,
      items: [],
    }
  }

  const rawGates = (gateExp.meta.gates ?? gateExp.meta.confirmatory_gates_required) as unknown[]
  const items: GateItem[] = rawGates.slice(0, 8).map((entry, idx) => {
    if (typeof entry === 'string') {
      const { label, target } = parseTargetSuffix(entry)
      return { id: `gate-${idx}`, label, target, status: 'pending' }
    }
    const obj = entry as Record<string, unknown>
    const statusRaw = String(obj.status ?? 'pending').toLowerCase()
    const status: GateItem['status'] =
      statusRaw === 'pass' || statusRaw === 'qualified' || statusRaw === 'proven'
        ? 'qualified'
        : statusRaw === 'fail' || statusRaw === 'blocked' || statusRaw === 'refuted'
          ? 'blocked'
          : 'pending'
    return {
      id: String(obj.id ?? `gate-${idx}`),
      label: String(obj.label ?? obj.name ?? `Criterion ${idx + 1}`),
      target: String(obj.target ?? obj.threshold ?? 'Qualified'),
      status,
    }
  })

  return {
    title: 'Confirmatory qualification checklist',
    passed: items.filter((g) => g.status === 'qualified').length,
    total: items.length,
    items,
  }
}

export function ResearchBriefingPanels({
  summary,
  experiments,
  onNavigateTab,
  onInspectExperiment,
}: {
  summary: ResearchSummaryData
  experiments: readonly ExperimentRecord[]
  onNavigateTab: (tab: ScienceTab) => void
  onInspectExperiment: (exp: ExperimentRecord) => void
}) {
  const { t } = useI18n()

  const liveExperiments = useMemo(() => activeCanonicalExperiments(experiments), [experiments])

  const headline = useMemo(() => {
    const privateCount = liveExperiments.filter((e) => e.visibility !== 'public').length
    const provenList = liveExperiments.filter((e) => classifyVerdict(e) === 'proven')
    const topProven = [...provenList].sort((a, b) => (b.value || 0) - (a.value || 0))[0]
    const topRefuted = liveExperiments.find((e) => classifyVerdict(e) === 'refuted')
    const exploratoryCount = liveExperiments.filter(
      (e) =>
        classifyVerdict(e) === 'promising_inconclusive' ||
        String(e.meta?.evidence_tier ?? '').toLowerCase().includes('exploratory'),
    ).length
    const passRate =
      liveExperiments.length > 0 ? Math.round((provenList.length / liveExperiments.length) * 100) : null
    return { privateCount, topProven, topRefuted, exploratoryCount, passRate }
  }, [liveExperiments])

  const comparison = useMemo(() => deriveComparisonBars(liveExperiments), [liveExperiments])
  const criteria = useMemo(() => deriveQualificationCriteria(liveExperiments), [liveExperiments])
  const ledgerRows = useMemo(
    () => [...liveExperiments].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 8),
    [liveExperiments],
  )

  return (
    <YStack data-slot="science-briefing" gap="$5" minW={0} maxW="100%">
      {/* 2x2 Executive Experimental Results Grid */}
      <YStack gap="$3" minW={0} maxW="100%">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <Text fontSize="$4" fontWeight="600" color="$ink">
            {t('Latest experimental results')}
          </Text>
          <XStack
            px="$2.5"
            py="$1"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="$panel"
            items="center"
            gap="$1.5"
          >
            <Lock size={12} aria-hidden />
            <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
              {headline.privateCount}/{liveExperiments.length} {t('private')}
            </Text>
          </XStack>
        </XStack>

        <XStack data-slot="briefing-kpi-grid" gap="$3" flexWrap="wrap" minW={0} maxW="100%">
          <YStack
            data-slot="kpi-qualified-rate"
            flex={1}
            flexBasis={220}
            minW={0}
            maxW="100%"
            p="$4"
            rounded="$4"
            borderWidth={1}
            borderColor="$edge"
            bg="$panel"
            gap="$1.5"
          >
            <Text fontSize="$1" fontWeight="500" color="$faint">
              {t('Proven experiment share')}
            </Text>
            <Text
              fontSize="$7"
              fontWeight="700"
              fontFamily="$mono"
              color={summary.qualifiedWins > 0 ? 'var(--state-success)' : '$ink'}
              $platform-web={TABULAR}
            >
              {headline.passRate !== null ? `${headline.passRate}%` : '—'}
            </Text>
            <Text fontSize="$1" color="$soft" fontFamily="$mono" $platform-web={TABULAR}>
              {summary.qualifiedWins}/{Math.max(summary.totalExperiments, liveExperiments.length)}{' '}
              {t('proven canonical records')}
            </Text>
          </YStack>

          <YStack
            data-slot="kpi-top-signal"
            flex={1}
            flexBasis={220}
            minW={0}
            maxW="100%"
            p="$4"
            rounded="$4"
            borderWidth={1}
            borderColor="$edge"
            bg="$panel"
            gap="$1.5"
          >
            <Text fontSize="$1" fontWeight="500" color="$faint" numberOfLines={1}>
              {headline.topProven
                ? `${headline.topProven.subject} · ${headline.topProven.metric}`
                : t('Top measured metric')}
            </Text>
            <Text fontSize="$7" fontWeight="700" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
              {headline.topProven ? formatCompactValue(headline.topProven.value, headline.topProven.metric) : '—'}
            </Text>
            <Text fontSize="$1" color="$soft" numberOfLines={1} fontFamily="$mono" $platform-web={TABULAR}>
              {headline.topProven
                ? `${headline.topProven.task} (n=${headline.topProven.n})`
                : t('Record a proven experiment to surface top telemetry')}
            </Text>
          </YStack>

          <YStack
            data-slot="kpi-exploratory-scope"
            flex={1}
            flexBasis={220}
            minW={0}
            maxW="100%"
            p="$4"
            rounded="$4"
            borderWidth={1}
            borderColor="$edge"
            bg="$panel"
            gap="$1.5"
          >
            <Text fontSize="$1" fontWeight="500" color="$faint">
              {t('Exploratory & screening runs')}
            </Text>
            <Text fontSize="$7" fontWeight="700" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
              {headline.exploratoryCount}
            </Text>
            <Text fontSize="$1" color="$soft" numberOfLines={1}>
              {t('Feasibility signal · separated from confirmatory wins')}
            </Text>
          </YStack>

          <YStack
            data-slot="kpi-blockers"
            flex={1}
            flexBasis={220}
            minW={0}
            maxW="100%"
            p="$4"
            rounded="$4"
            borderWidth={1}
            borderColor="$edge"
            bg="$panel"
            gap="$1.5"
          >
            <Text fontSize="$1" fontWeight="500" color="$faint">
              {t('Refuted findings & blockers')}
            </Text>
            <Text
              fontSize="$7"
              fontWeight="700"
              fontFamily="$mono"
              color={
                summary.refutedCount > 0 || (criteria.total > 0 && criteria.passed < criteria.total)
                  ? 'var(--state-error)'
                  : '$ink'
              }
              $platform-web={TABULAR}
            >
              {summary.refutedCount}
            </Text>
            <Text fontSize="$1" color="$soft" numberOfLines={1}>
              {criteria.total > 0
                ? headline.topRefuted
                  ? `${headline.topRefuted.subject} · ${criteria.passed}/${criteria.total} ${t('qualified')}`
                  : `${criteria.passed}/${criteria.total} ${t('confirmatory criteria passed')}`
                : headline.topRefuted
                  ? `${headline.topRefuted.subject} · ${t('preserved refutation')}`
                  : t('No refutations or blockers recorded')}
            </Text>
          </YStack>
        </XStack>

        <Text fontSize="$1" color="$faint">
          {t('Private org-scoped /v1/research ledger. Exploratory feasibility results are never promoted as release-qualified benchmarks.')}
        </Text>
      </YStack>

      {/* Before / After Horizontal Comparison Bars */}
      <YStack
        data-slot="briefing-comparison-bars"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3.5"
        minW={0}
        maxW="100%"
      >
        <Text fontSize="$3" fontWeight="600" color="$ink">
          {comparison.title}
        </Text>
        {comparison.items.length === 0 ? (
          <Text fontSize="$2" color="$faint">
            {t('No canonical experiment comparisons available yet.')}
          </Text>
        ) : (
          <YStack gap="$3">
            {comparison.items.map((item) => {
              const beforePct = Math.max(0, Math.min(100, (item.before / Math.max(1, item.max)) * 100))
              const afterPct = Math.max(0, Math.min(100, (item.after / Math.max(1, item.max)) * 100))
              return (
                <YStack key={item.id} gap="$1.5" minW={0}>
                  <Text fontSize="$2" fontWeight="500" color="$ink">
                    {item.label}
                  </Text>
                  {item.before > 0 ? (
                    <XStack items="center" gap="$2.5">
                      <Text fontSize="$1" color="$faint" width={48} shrink={0}>
                        {t('Before')}
                      </Text>
                      <YStack flex={1} minW={0} height={8} rounded={999} bg="$hover" overflow="hidden">
                        <YStack
                          height={8}
                          rounded={999}
                          width={`${Math.max(2, beforePct)}%`}
                          bg="var(--white-45)"
                        />
                      </YStack>
                      <Text
                        fontSize="$1"
                        fontFamily="$mono"
                        color="$soft"
                        width={54}
                        text="right"
                        shrink={0}
                        $platform-web={TABULAR}
                      >
                        {item.before}
                        {item.unit}
                      </Text>
                    </XStack>
                  ) : null}
                  <XStack items="center" gap="$2.5">
                    <Text fontSize="$1" color="$faint" width={48} shrink={0}>
                      {item.before > 0 ? t('After') : t('Share')}
                    </Text>
                    <YStack flex={1} minW={0} height={8} rounded={999} bg="$hover" overflow="hidden">
                      <YStack
                        height={8}
                        rounded={999}
                        width={`${Math.max(2, afterPct)}%`}
                        bg="var(--art-tide)"
                      />
                    </YStack>
                    <Text
                      fontSize="$1"
                      fontFamily="$mono"
                      color="$ink"
                      width={54}
                      text="right"
                      shrink={0}
                      $platform-web={TABULAR}
                    >
                      {item.after}
                      {item.unit}
                    </Text>
                  </XStack>
                </YStack>
              )
            })}
          </YStack>
        )}
        <Text fontSize="$1" color="$faint">
          {comparison.caption}
        </Text>
      </YStack>

      {/* Structured Canonical Experiment Ledger Table (responsive across 390px–1440px) */}
      <YStack
        data-slot="briefing-ledger-table"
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
              {t('Canonical experiment ledger')}
            </Text>
            <Text fontSize="$1" color="$faint">
              {t('Click any recorded experiment to inspect raw attempts, provenance, and SHA-256 artifacts')}
            </Text>
          </YStack>
          <Button size="sm" variant="ghost" onPress={() => onNavigateTab('studies')}>
            {t('Full Ledger')}
            <ArrowRight size={13} aria-hidden />
          </Button>
        </XStack>

        {ledgerRows.length === 0 ? (
          <Text fontSize="$2" color="$faint">
            {t('No experiments recorded in this project yet.')}
          </Text>
        ) : (
          <YStack gap="$1.5" minW={0}>
            {ledgerRows.map((exp) => {
              const v = classifyVerdict(exp)
              const tier = typeof exp.meta?.evidence_tier === 'string' ? exp.meta.evidence_tier : null
              const note = String(
                exp.meta?.conclusion ||
                  exp.meta?.note ||
                  exp.meta?.failure_diagnosis ||
                  exp.meta?.because ||
                  `${exp.subject} · ${exp.task}`,
              )
              return (
                <XStack
                  key={exp.id}
                  render="button"
                  data-slot={`ledger-row-${exp.id}`}
                  onClick={() => onInspectExperiment(exp)}
                  p="$2.5"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$2.5"
                  items="center"
                  flexWrap="wrap"
                  bg="$sunken"
                  cursor="pointer"
                  hoverStyle={{ bg: '$hover' }}
                  minW={0}
                  maxW="100%"
                  $platform-web={{ textAlign: 'left', width: '100%' }}
                >
                  <YStack flexBasis={88} minW={0} gap={2} shrink={0}>
                    <Text fontSize="$1" fontFamily="$mono" fontWeight="600" color="$ink" numberOfLines={1}>
                      {exp.kind}
                    </Text>
                    <Text
                      fontSize="$1"
                      color={
                        v === 'proven'
                          ? 'var(--state-success)'
                          : v === 'refuted'
                            ? 'var(--state-error)'
                            : '$faint'
                      }
                      numberOfLines={1}
                    >
                      {tier ? tier.replace(/_/g, ' ') : verdictLabel(v)}
                    </Text>
                  </YStack>

                  <YStack flex={1} flexBasis={140} minW={0} gap={2}>
                    <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                      {exp.subject}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$faint" numberOfLines={1}>
                      {exp.task}
                    </Text>
                  </YStack>

                  <YStack flexBasis={96} minW={0} gap={2} shrink={0}>
                    <Text
                      fontSize="$2"
                      fontFamily="$mono"
                      fontWeight="600"
                      color="$ink"
                      numberOfLines={1}
                      $platform-web={TABULAR}
                    >
                      {formatCompactValue(exp.value, exp.metric)}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$faint" numberOfLines={1}>
                      {exp.metric}
                    </Text>
                  </YStack>

                  <Text fontSize="$2" color="$soft" flex={1.5} flexBasis={180} minW={0} numberOfLines={2}>
                    {note}
                  </Text>
                </XStack>
              )
            })}
          </YStack>
        )}
      </YStack>

      {/* Confirmatory Qualification Criteria Checklist (strictly from live backend records) */}
      <YStack
        data-slot="briefing-release-gates"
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
            {criteria.title}
          </Text>
          {criteria.total > 0 ? (
            <Text
              fontSize="$1"
              fontFamily="$mono"
              color="$soft"
              data-slot="gates-qualified-count"
              $platform-web={TABULAR}
            >
              {criteria.passed}/{criteria.total} {t('qualified')}
            </Text>
          ) : null}
        </XStack>

        {criteria.items.length === 0 ? (
          <Text fontSize="$2" color="$faint">
            {t('No confirmatory qualification criteria recorded in /v1/research/experiments yet.')}
          </Text>
        ) : (
          <YStack>
            {criteria.items.map((gate, idx) => (
              <XStack
                key={gate.id}
                data-slot={`release-gate-${gate.id}`}
                py="$2.5"
                borderTopWidth={idx === 0 ? 1 : 0}
                borderBottomWidth={1}
                borderColor="$edge"
                items="center"
                justify="space-between"
                flexWrap="wrap"
                gap="$2"
              >
                <XStack items="center" gap="$2.5" flex={1} minW={0}>
                  {gate.status === 'qualified' ? (
                    <CheckCircle2 size={15} color="var(--state-success)" aria-hidden />
                  ) : gate.status === 'blocked' ? (
                    <ShieldAlert size={15} color="var(--state-error)" aria-hidden />
                  ) : (
                    <Circle size={15} opacity={0.45} aria-hidden />
                  )}
                  <Text fontSize="$2" color="$ink" numberOfLines={2} flex={1} minW={0}>
                    {gate.label}
                  </Text>
                </XStack>
                <Text fontSize="$1" fontFamily="$mono" color="$soft" shrink={0} $platform-web={TABULAR}>
                  {gate.target}
                </Text>
              </XStack>
            ))}
          </YStack>
        )}
      </YStack>
    </YStack>
  )
}
