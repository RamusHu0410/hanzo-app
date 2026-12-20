'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Spinner, Text } from '@hanzo/ui'
import { ChevronDown, ChevronUp, Cpu, Radio, RefreshCw } from 'lucide-react'
import { api } from '../lib/api'
import { bearer, org } from '../lib/session'
import { DEFAULT_LOCAL_MEMORY_ENGINE_URL, shortDigest } from './api'
import {
  aggregateCurveFromRuns, fetchScienceRuns, probeLocalEngineIdentity,
  RESEARCH_CURVE_SUITES, subscribeWorkflowEvents,
  type CurveCheckpointId, type CurveCheckpointRow, type CurveSuiteId, type LocalEngineIdentity,
  type ScienceRunInput, type WilsonInterval,
} from './researchCurve'

export interface ResearchCurvePanelProps {
  engineUrl?: string
  apiBase?: string
  localOverlayRev?: number | null
}

const pct = (v: number) => (v * 100).toFixed(1) + '%'
const interval = (v: WilsonInterval) => pct(v.lo) + ' – ' + pct(v.hi)
const prob = (v: number) => v < 0.0001 ? '<0.0001' : v.toFixed(4)

function Estimate({ ci }: { ci: WilsonInterval }) {
  const p = ci.k / ci.n
  return (
    <svg style={{ color: 'var(--ink, currentColor)' }} width="100%" height={22} role="img" aria-label={pct(p) + ' · 95% Wilson CI ' + interval(ci)}>
      <line x1="0" x2="100%" y1={11} y2={11} stroke="currentColor" strokeOpacity={0.12} />
      {[25, 50, 75].map((v) => (
        <line key={v} x1={v + '%'} x2={v + '%'} y1={7} y2={15} stroke="currentColor" strokeOpacity={0.22} />
      ))}
      <line x1={pct(ci.lo)} x2={pct(ci.hi)} y1={11} y2={11} strokeWidth={3} strokeLinecap="round" stroke="currentColor" />
      <circle cx={pct(p)} cy={11} r={5} fill="currentColor" />
    </svg>
  )
}

function Evidence({ row, selected }: { row: CurveCheckpointRow; selected: CurveSuiteId | null }) {
  const { t } = useI18n()
  return (
    <YStack gap="$2" px="$3" pb="$3" data-slot={'curve-evidence-' + row.id}>
      {RESEARCH_CURVE_SUITES.map((suite) => {
        if (selected && selected !== suite.id) return null
        const r = row.suites[suite.id], ci = r.wilson95
        if (!ci) return null
        const timing = [
          r.meanTtftMs === null ? '' : t('Mean TTFT {v} ms', { v: r.meanTtftMs.toFixed(1) }),
          r.throughputTokS === null ? '' : t('{v} decode tok/s', { v: r.throughputTokS.toFixed(1) }),
          r.wallTimeMs === null ? '' : t('{v} s total request time', { v: (r.wallTimeMs / 1000).toFixed(2) }),
        ].filter(Boolean)
        return (
          <YStack key={suite.id} p="$3" rounded="$2" bg="$sunken" gap="$1" minW={0}>
            <XStack flexWrap="wrap" items="center" gap="$2">
              <Text color="$ink" fontWeight="600" fontSize="$3">{suite.label}</Text>
              <Text color="$ink" fontFamily="$mono" fontSize="$2">{ci.k}/{ci.n} · {pct(ci.k / ci.n)}</Text>
            </XStack>
            <Text fontSize="$2" color="$soft">
              95% Wilson CI {interval(ci)}{r.mcnemarP === null ? '' : ' · McNemar p ' + prob(r.mcnemarP)}
            </Text>
            {timing.length > 0 && <Text fontSize="$2" color="$soft">{timing.join(' · ')}</Text>}
            <Text fontFamily="$mono" fontSize="$1" color="$soft" numberOfLines={1}>{r.runId}</Text>
            <XStack flexWrap="wrap" gap="$2">
              <Text fontFamily="$mono" fontSize="$1" color="$soft">{t('Weights')} {shortDigest(r.baseModelSha256!)}</Text>
              <Text fontFamily="$mono" fontSize="$1" color="$soft">{t('Receipt')} {shortDigest(r.receiptSha256!)}</Text>
            </XStack>
          </YStack>
        )
      })}
    </YStack>
  )
}

export function ResearchCurvePanel({
  engineUrl = DEFAULT_LOCAL_MEMORY_ENGINE_URL, apiBase, localOverlayRev = null,
}: ResearchCurvePanelProps = {}) {
  const { t } = useI18n()
  const base = (apiBase ?? api()).replace(/\/+$/, '')
  const [runs, setRuns] = useState<ScienceRunInput[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [identity, setIdentity] = useState<LocalEngineIdentity | null>(null)
  const [live, setLive] = useState(true)
  const [stream, setStream] = useState<'connecting' | 'live' | 'offline'>('connecting')
  const [suite, setSuite] = useState<CurveSuiteId | null>(null)
  const [expanded, setExpanded] = useState<CurveCheckpointId | null>(null)
  const [study, setStudy] = useState<string | null>(null)
  const current = useRef<AbortController | null>(null)

  const refresh = useCallback(async () => {
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    const { signal } = controller
    setLoading(true)
    void probeLocalEngineIdentity(engineUrl, { signal }).then((value) => {
      if (!signal.aborted) setIdentity(value)
    })
    try {
      const rows = await fetchScienceRuns(base, bearer(), { org: org(), signal })
      if (signal.aborted) return
      setRuns(rows)
      setError(false)
    } catch {
      if (!signal.aborted) {
        setError(true)
        setRuns([])
      }
    } finally {
      if (!signal.aborted) setLoading(false)
    }
  }, [base, engineUrl])

  useEffect(() => {
    setRuns([])
    setIdentity(null)
    void refresh()
    return () => current.current?.abort()
  }, [refresh])

  useEffect(() => {
    if (!live) return
    const controller = new AbortController()
    const { signal } = controller
    setStream('connecting')
    const closed = () => { if (!signal.aborted) setStream('offline') }
    void subscribeWorkflowEvents(base, bearer(), (event) => {
      if (!signal.aborted && /complete|finish|record|verified|retract|review|done/i.test(event.kind)) void refresh()
    }, signal, { org: org(), onOpen: () => { if (!signal.aborted) setStream('live') } }).then(closed, closed)
    return () => controller.abort()
  }, [base, live, refresh])

  const studies = useMemo(() => [...new Set(runs.flatMap((r) =>
    r.kind === 'eval' && typeof r.study === 'string' && r.study.trim() ? [r.study] : [],
  ))].sort(), [runs])
  const selection = study && studies.includes(study) ? study : studies.length === 1 ? studies[0] : null
  const curve = useMemo(() => aggregateCurveFromRuns(selection
    ? runs.filter((r) => r.study === selection) : studies.length > 1 ? [] : runs), [runs, selection, studies.length])
  const { promotionGate: comparison } = curve
  const missing = !selection && studies.length > 1
  const visible = (row: CurveCheckpointRow) => suite ? row.suites[suite].wilson95 : row.wilson95
  const showChart = curve.checkpoints.some((row) => visible(row))
  const revision = identity?.overlayRev ?? localOverlayRev
  const status = error ? t('Science is unavailable. Refresh to reconnect.')
    : missing ? t('Choose a study to compare results from one protocol.')
    : loading && !runs.length ? t('Reading Science…')
    : curve.verifiedRunCount === 0 ? t('No independently verified results yet. Missing scores stay blank.')
    : suite ? t('Accuracy for each arm with a 95% Wilson interval.')
    : t('Pooled accuracy requires all four suites on the same checkpoint. Select a suite to see individual results.')

  return (
    <YStack data-slot="research-curve-panel" gap="$3" minW={0}>
      <YStack bg="var(--card)" rounded="$3" borderWidth={1} borderColor="$edge" minW={0}>
        <YStack p="$4" gap="$3">
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
            <YStack gap="$1" minW={0}>
              <Text fontSize="$5" fontWeight="600" color="$ink">{t('Checkpoint comparison')}</Text>
              <Text fontSize="$2" color="$soft">{t('Cloud Eval')} · {curve.verifiedRunCount === 1 ? t('1 verified run') : t('{n} verified runs', { n: curve.verifiedRunCount })}</Text>
            </YStack>
            <XStack items="center" gap="$2" flexWrap="wrap">
              <Button size="sm" variant="ghost" data-slot="research-sse-toggle"
                aria-pressed={live} onClick={() => setLive(!live)}>
                <Radio size={14} aria-hidden />
                {!live ? t('Paused') : stream === 'live' ? t('Live') : stream === 'connecting' ? t('Connecting') : t('Offline')}
              </Button>
              <Button size="sm" variant="outline" data-slot="research-refresh-runs" disabled={loading} onClick={() => void refresh()}>
                {loading ? <Spinner size={14} /> : <RefreshCw size={14} aria-hidden />}
                {t('Refresh')}
              </Button>
            </XStack>
          </XStack>
          {studies.length > 0 && (
            <XStack items="center" gap="$2" flexWrap="wrap">
              <Text fontSize="$2" color="$soft">{t('Study')}</Text>
              {studies.map((id) => (
                <Button key={id} variant={id === selection ? 'outline' : 'ghost'} size="sm" aria-pressed={id === selection}
                  onClick={() => { setStudy(id); setExpanded(null) }}>
                  <Text color="$ink" numberOfLines={1} fontFamily="$mono" fontSize="$2">{id.length > 28 ? id.slice(0, 17) + '…' + id.slice(-8) : id}</Text>
                </Button>
              ))}
            </XStack>
          )}
          <XStack items="center" flexWrap="wrap" gap="$1" role="group" aria-label={t('Benchmark')}>
            {[{ id: null, label: t('All suites') }, ...RESEARCH_CURVE_SUITES].map((s) => (
              <Button key={s.id ?? 'all'} size="sm" variant={s.id === suite ? undefined : 'ghost'}
                data-slot={'curve-tab-' + (s.id ?? 'all')} aria-pressed={s.id === suite} onClick={() => { setSuite(s.id); setExpanded(null) }}>
                {s.label}
              </Button>
            ))}
          </XStack>
          <Text color="$soft" fontSize="$2" role="status">{status}</Text>
        </YStack>

        <XStack bg="$sunken" px="$3" py="$2" gap="$2" items="center">
          <Text color="$soft" fontSize="$2" width={124}>{t('Model')}</Text>
          <XStack flex={1} minW={0} justify="space-between">
            {showChart && ['0%', '50%', '100%'].map((label) => (
              <Text key={label} fontSize="$1" color="$soft" fontFamily="$mono">{label}</Text>
            ))}
          </XStack>
          <YStack width={76} items="flex-end">
            <Text color="$soft" fontSize="$2">{t('Accuracy')}</Text>
          </YStack>
        </XStack>
        {curve.checkpoints.map((row) => {
          const ci = visible(row), open = expanded === row.id
          const available = !!ci || (!suite && row.measuredSuites > 0)
          const count = row.measuredSuites + '/' + row.totalSuites
          return (
            <YStack key={row.id} data-slot={'curve-row-' + row.id} borderBottomWidth={1} borderColor="$edge" minW={0}>
              <XStack items="center" px="$3" py="$2" gap="$2" minH={52}>
                <YStack width={124} gap="$0.5">
                  <Text fontSize="$3" fontWeight="500" color="$ink">{row.label}</Text>
                  {ci ? <Text fontSize="$1" fontFamily="$mono" color="$soft">{ci.k}/{ci.n}</Text>
                    : !suite && row.measuredSuites > 0 && <Text fontSize="$1" color="$soft">{t('{n} suites', { n: count })}</Text>}
                </YStack>
                <YStack flex={1} minW={0} px="$1.5">
                  {ci && <Estimate ci={ci} />}
                </YStack>
                <YStack width={76} items="flex-end">
                  {available ? (
                    <Button size="sm" variant="ghost" data-slot={'curve-toggle-' + row.id}
                      aria-expanded={open} aria-label={t('Evidence for {name}', { name: row.label })}
                      onClick={() => setExpanded(open ? null : row.id)}>
                      {ci ? pct(ci.k / ci.n) : '—'}
                      {open ? <ChevronUp size={14} aria-hidden /> : <ChevronDown size={14} aria-hidden />}
                    </Button>
                  ) : <Text fontSize="$3" color="$quiet" aria-label={t('Pending')}>—</Text>}
                </YStack>
              </XStack>
              {open && available && <Evidence row={row} selected={suite} />}
            </YStack>
          )
        })}
        <YStack p="$3" gap="$1">
          <XStack justify="space-between" flexWrap="wrap" gap="$2" items="center">
            <Text fontSize="$2" color="$soft">{t('10K vs. current')} · {comparison.matchedSuites}/{comparison.requiredSuites} {t('paired suites')}</Text>
            <Text fontSize="$2" color="$ink" fontWeight="600" data-slot="promotion-gate-badge">
              {comparison.status === 'ready' ? t('Ready for review') : t('Awaiting evidence')}
            </Text>
          </XStack>
          {comparison.mcnemarP != null && comparison.deltaAccuracy != null && (
            <Text fontFamily="$mono" fontSize="$2" color="$ink">Δ {(100 * comparison.deltaAccuracy).toFixed(2)} pp · McNemar p {prob(comparison.mcnemarP)}</Text>
          )}
          {curve.excludedCount > 0 && (
            <Text fontSize="$2" color="$soft">{curve.excludedCount === 1
              ? t('One run lacked eligible evidence.')
              : t('Excluded {n} runs with missing, conflicting or ineligible evidence.', { n: curve.excludedCount })}</Text>
          )}
        </YStack>
      </YStack>

      <XStack px="$2" items="center" flexWrap="wrap" gap="$2">
        <Cpu size={15} aria-hidden />
        <Text color="$soft" fontSize="$2">{t('Local engine')}</Text>
        <Text fontSize="$2" color="$ink" numberOfLines={1}>
          {identity === null ? t('Checking…') : identity.online ? identity.modelId || t('Connected') : t('Offline')}
        </Text>
        {identity?.online && (
          <Text fontSize="$1" fontFamily="$mono" color="$soft">
            {identity.baseModelSha256 ? shortDigest(identity.baseModelSha256) : t('No measured digest')}
            {revision === null ? '' : ' · ' + t('Revision {n}', { n: revision })}
          </Text>
        )}
      </XStack>
    </YStack>
  )
}

export default ResearchCurvePanel
