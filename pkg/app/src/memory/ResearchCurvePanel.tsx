'use client'

/**
 * Open Network Research & 6-Checkpoint SOTA Improvement Curve panel.
 * Mounted as "Open Research" in `MemoryStudio.tsx` (Web + Hanzo Desktop Tauri v2).
 * Pure `@hanzo/ui` + `@hanzo/gui` tokens, event-driven SSE (zero polling), zero fake numbers.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Spinner, Text } from '@hanzo/ui'
import {
  Activity, CheckCircle2, Cpu, FlaskConical, Lock, Play, Radio, RefreshCw, ShieldAlert, Unlock,
} from 'lucide-react'
import { api } from '../lib/api'
import { bearer, org } from '../lib/session'
import { DEFAULT_LOCAL_MEMORY_ENGINE_URL, shortDigest } from './api'
import {
  aggregateCurveFromRuns, dispatchOpenResearchActivity, fetchScienceRuns,
  probeLocalEngineIdentity, RESEARCH_CURVE_SUITES, subscribeWorkflowEvents,
  type CurveCheckpointRow, type LocalEngineIdentity, type OpenResearchAction,
  type ScienceRunInput, type WorkflowStreamEvent,
} from './researchCurve'

export interface ResearchCurvePanelProps {
  engineUrl?: string
  apiBase?: string
  localOverlayRev?: number | null
}

function StatusPill({ label, strong = false, slot }: { label: string; strong?: boolean; slot?: string }) {
  return (
    <XStack
      data-slot={slot} px="$2" py={2} rounded="$2" borderWidth={1}
      borderColor={strong ? '$ink' : '$edge'} bg={strong ? '$raised' : 'var(--card)'} items="center" shrink={0}
    >
      <Text fontSize="$1" fontFamily="$mono" fontWeight={strong ? '600' : '500'} color={strong ? '$ink' : '$soft'} numberOfLines={1}>
        {label}
      </Text>
    </XStack>
  )
}

const fmtPct = (v: number | null) => (v === null ? 'PENDING' : `${(v * 100).toFixed(1)}%`)
const fmtP = (v: number | null) => (v === null ? 'PENDING' : v < 0.0001 ? '<0.0001' : v.toFixed(4))
const fmtMs = (v: number | null) => (v === null ? 'PENDING' : v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${Math.round(v)}ms`)
const fmtTokS = (v: number | null) => (v === null ? 'PENDING' : v.toFixed(1))

function CurveSparkline({ checkpoints }: { checkpoints: readonly CurveCheckpointRow[] }) {
  const w = 600, h = 168, padL = 42, padR = 26, padT = 22, padB = 32
  const plotW = w - padL - padR, plotH = h - padT - padB
  const xAt = (i: number) => padL + (checkpoints.length > 1 ? (i / (checkpoints.length - 1)) * plotW : plotW / 2)
  const yAt = (acc: number) => padT + (1 - Math.max(0, Math.min(1, acc))) * plotH
  const pts = checkpoints.map((c, i) => (c.accuracy !== null ? { x: xAt(i), y: yAt(c.accuracy) } : null))
    .filter((p): p is { x: number; y: number } => p !== null)

  return (
    <YStack width="100%" overflowX="auto" p="$2" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge">
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label="6-checkpoint accuracy progression curve">
        {[0, 0.5, 1].map((tick) => (
          <g key={tick}>
            <line x1={padL} y1={yAt(tick)} x2={w - padR} y2={yAt(tick)} stroke="var(--border)" strokeDasharray="3 3" strokeWidth={1} />
            <text x={padL - 8} y={yAt(tick) + 3} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">{`${Math.round(tick * 100)}%`}</text>
          </g>
        ))}
        {pts.length >= 2 ? (
          <polyline points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} fill="none" stroke="var(--foreground)" strokeWidth={2} />
        ) : null}
        {checkpoints.map((c, i) => {
          const x = xAt(i), measured = c.accuracy !== null, y = measured ? yAt(c.accuracy!) : padT + plotH
          return (
            <g key={c.id}>
              {measured && c.wilson95 ? (
                <line x1={x} y1={yAt(c.wilson95.hi)} x2={x} y2={yAt(c.wilson95.lo)} stroke="var(--muted-foreground)" strokeWidth={1.5} />
              ) : null}
              <circle
                cx={x} cy={y} r={measured ? 5 : 4} fill={measured ? 'var(--foreground)' : 'none'}
                stroke={measured ? 'var(--foreground)' : 'var(--muted-foreground)'} strokeWidth={1.5}
                strokeDasharray={measured ? undefined : '2 2'}
              />
              <text x={x} y={y - 9} textAnchor="middle" fontSize={10} fill={measured ? 'var(--foreground)' : 'var(--muted-foreground)'}>
                {measured ? `${(c.accuracy! * 100).toFixed(1)}%` : 'PENDING'}
              </text>
              <text x={x} y={h - 9} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">{c.shortLabel}</text>
            </g>
          )
        })}
      </svg>
    </YStack>
  )
}

export function ResearchCurvePanel({
  engineUrl = DEFAULT_LOCAL_MEMORY_ENGINE_URL,
  apiBase,
  localOverlayRev = null,
}: ResearchCurvePanelProps = {}) {
  const { t } = useI18n()
  const resolvedApiBase = (apiBase ?? api()).replace(/\/+$/, '')

  const [runs, setRuns] = useState<ScienceRunInput[]>([])
  const [runsLoading, setRunsLoading] = useState(true)
  const [runsError, setRunsError] = useState<string | null>(null)
  const [identity, setIdentity] = useState<LocalEngineIdentity | null>(null)
  const [identityLoading, setIdentityLoading] = useState(false)

  const [sseEnabled, setSseEnabled] = useState(true)
  const [sseStatus, setSseStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('disconnected')
  const [sseError, setSseError] = useState<string | null>(null)
  const [events, setEvents] = useState<WorkflowStreamEvent[]>([])
  const sseAbortRef = useRef<AbortController | null>(null)

  const [dispatching, setDispatching] = useState<OpenResearchAction | null>(null)
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null)
  const [dispatchError, setDispatchError] = useState<string | null>(null)

  const curve = useMemo(() => aggregateCurveFromRuns(runs), [runs])

  const refreshRuns = useCallback(async () => {
    setRunsLoading(true); setRunsError(null)
    try {
      setRuns(await fetchScienceRuns(resolvedApiBase, bearer(), { org: org() }))
    } catch (err) {
      setRunsError(err instanceof Error ? err.message : 'Unable to reach /v1/science/runs')
    } finally {
      setRunsLoading(false)
    }
  }, [resolvedApiBase])

  const refreshIdentity = useCallback(async () => {
    setIdentityLoading(true)
    setIdentity(await probeLocalEngineIdentity(engineUrl))
    setIdentityLoading(false)
  }, [engineUrl])

  useEffect(() => { void refreshRuns(); void refreshIdentity() }, [refreshRuns, refreshIdentity])

  // Pure event-driven SSE stream (zero setInterval / setTimeout polling loops)
  useEffect(() => {
    if (!sseEnabled) {
      sseAbortRef.current?.abort(); sseAbortRef.current = null
      setSseStatus('disconnected'); setSseError(null)
      return
    }
    const ctrl = new AbortController()
    sseAbortRef.current = ctrl
    setSseStatus('connecting'); setSseError(null)

    void subscribeWorkflowEvents(
      resolvedApiBase, bearer(),
      (ev) => {
        setEvents((prev) => [ev, ...prev].slice(0, 40))
        if (/complete|finish|record|verified|benchmark/i.test(`${ev.kind} ${ev.summary}`)) void refreshRuns()
      },
      ctrl.signal,
      { org: org(), onOpen: () => { if (!ctrl.signal.aborted) setSseStatus('connected') } },
    )
      .then(() => { if (!ctrl.signal.aborted) setSseStatus('disconnected') })
      .catch((err) => {
        if (ctrl.signal.aborted) return
        setSseStatus('error')
        setSseError(err instanceof Error ? err.message : 'SSE connection closed')
      })

    return () => { ctrl.abort() }
  }, [sseEnabled, resolvedApiBase, refreshRuns])

  const handleDispatch = async (action: OpenResearchAction) => {
    setDispatching(action); setDispatchNotice(null); setDispatchError(null)
    const res = await dispatchOpenResearchActivity(resolvedApiBase, bearer(), action, { org: org() })
    setDispatching(null)
    if (res.ok) {
      setDispatchNotice(t('Dispatched {action} to {ns} ({id}, status: {status}).', {
        action, ns: res.namespace, id: res.activityId ?? 'queued', status: res.status,
      }))
    } else {
      setDispatchError(res.error ?? t('Unable to dispatch workflow activity.'))
    }
  }

  const gateReady = curve.promotionGate.status === 'ready'
  const effectiveOverlayRev = identity?.overlayRev ?? localOverlayRev

  return (
    <YStack data-slot="research-curve-panel" gap="$4">
      <YStack p="$3.5" rounded="$3" borderWidth={1} borderColor="$edge" bg="var(--card)" gap="$3">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <YStack gap="$0.5" minW={220} flex={1}>
            <XStack items="center" gap="$2" flexWrap="wrap">
              <FlaskConical size={16} aria-hidden />
              <Text fontSize="$3" fontWeight="600" color="$ink">{t('Open Network Research — 6-Checkpoint SOTA Curve')}</Text>
              <StatusPill label={`${curve.measuredCheckpointCount}/6 measured`} strong={curve.measuredCheckpointCount > 0} />
              <StatusPill slot="promotion-gate-badge" label={gateReady ? '10K -> 100K: READY' : '10K -> 100K: LOCKED'} strong={gateReady} />
            </XStack>
            <Text fontSize="$2" color="$quiet">
              {t('Live verified runs from /v1/science/runs across AIME 2025, IFBench, GPQA Diamond & OSS-40 Replication. Unmeasured checkpoints stay PENDING.')}
            </Text>
          </YStack>

          <XStack items="center" gap="$2" flexWrap="wrap">
            <Button size="sm" variant="outline" data-slot="research-refresh-runs" disabled={runsLoading} onClick={() => void refreshRuns()}>
              {runsLoading ? <Spinner size={13} /> : <RefreshCw size={13} aria-hidden />}
              {t('Refresh runs')}
            </Button>
            <Button size="sm" data-slot="dispatch-resume-10k" disabled={dispatching !== null} onClick={() => void handleDispatch('resume_rung1_10k')}>
              {dispatching === 'resume_rung1_10k' ? <Spinner size={13} /> : <Play size={13} aria-hidden />}
              {t('Resume Rung-1 10K')}
            </Button>
            <Button size="sm" variant="outline" data-slot="dispatch-matched-4suite" disabled={dispatching !== null} onClick={() => void handleDispatch('run_matched_4suite_bench')}>
              {dispatching === 'run_matched_4suite_bench' ? <Spinner size={13} /> : <Activity size={13} aria-hidden />}
              {t('Run Matched 4-Suite Benchmark')}
            </Button>
          </XStack>
        </XStack>

        {dispatchNotice ? (
          <XStack p="$2.5" rounded="$2" borderWidth={1} borderColor="$edge" bg="$raised" items="center" gap="$2">
            <CheckCircle2 size={14} aria-hidden />
            <Text fontSize="$2" color="$ink">{dispatchNotice}</Text>
          </XStack>
        ) : null}
        {dispatchError || runsError ? (
          <XStack p="$2.5" rounded="$2" borderWidth={1} borderColor="$edge" bg="$sunken" items="center" gap="$2">
            <ShieldAlert size={14} aria-hidden />
            <Text fontSize="$2" color="$soft">{dispatchError ?? runsError}</Text>
          </XStack>
        ) : null}
      </YStack>

      <YStack p="$3.5" rounded="$3" borderWidth={1} borderColor="$edge" bg="var(--card)" gap="$3">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            {gateReady ? <Unlock size={15} aria-hidden /> : <Lock size={15} aria-hidden />}
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('10K -> 100K Promotion Gate')}: {gateReady ? t('Ready') : t('Locked')}
            </Text>
          </XStack>
          <Text fontSize="$1" fontFamily="$mono" color="$soft">{curve.promotionGate.reasons[0]}</Text>
        </XStack>

        <CurveSparkline checkpoints={curve.checkpoints} />

        <YStack overflowX="auto" borderWidth={1} borderColor="$edge" rounded="$3">
          <YStack minW={860}>
            <XStack px="$3" py="$2" bg="$sunken" borderBottomWidth={1} borderColor="$edge" gap="$2" items="center">
              <Text flex={2} fontSize="$1" fontFamily="$mono" color="$soft">{t('Checkpoint')}</Text>
              <Text width={78} fontSize="$1" fontFamily="$mono" color="$soft">{t('Status')}</Text>
              {RESEARCH_CURVE_SUITES.map((s) => (
                <Text key={s.id} width={76} fontSize="$1" fontFamily="$mono" color="$soft">{s.shortLabel}</Text>
              ))}
              <Text width={128} fontSize="$1" fontFamily="$mono" color="$soft">{t('Macro + 95% CI')}</Text>
              <Text width={78} fontSize="$1" fontFamily="$mono" color="$soft">{t('McNemar p')}</Text>
              <Text width={72} fontSize="$1" fontFamily="$mono" color="$soft">{t('p50 TTFT')}</Text>
              <Text width={64} fontSize="$1" fontFamily="$mono" color="$soft">{t('tok/s')}</Text>
              <Text width={66} fontSize="$1" fontFamily="$mono" color="$soft">{t('Wall')}</Text>
            </XStack>

            {curve.checkpoints.map((row) => (
              <XStack key={row.id} data-slot={`curve-row-${row.id}`} px="$3" py="$2.5" borderBottomWidth={1} borderColor="$edge" gap="$2" items="center">
                <YStack flex={2} minW={0}>
                  <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>{row.label}</Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                    {row.pinnedRef ?? (row.baseModelSha256 ? `sha256:${shortDigest(row.baseModelSha256)}` : t('Awaiting verified checkpoint'))}
                  </Text>
                </YStack>
                <XStack width={78}>
                  <StatusPill label={row.status === 'PENDING' ? 'PENDING' : `${row.measuredSuites}/4`} strong={row.status === 'measured'} />
                </XStack>
                {RESEARCH_CURVE_SUITES.map((s) => (
                  <Text key={s.id} width={76} fontSize="$1" fontFamily="$mono" color={row.suites[s.id].status === 'measured' ? '$ink' : '$quiet'}>
                    {fmtPct(row.suites[s.id].accuracy)}
                  </Text>
                ))}
                <YStack width={128}>
                  <Text fontSize="$1" fontFamily="$mono" fontWeight="600" color={row.accuracy !== null ? '$ink' : '$quiet'}>{fmtPct(row.accuracy)}</Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                    {row.wilson95 ? `[${(row.wilson95.lo * 100).toFixed(1)}, ${(row.wilson95.hi * 100).toFixed(1)}]` : '—'}
                  </Text>
                </YStack>
                <Text width={78} fontSize="$1" fontFamily="$mono" color={row.mcnemarP !== null && row.mcnemarP < 0.05 ? '$ink' : '$quiet'}>{fmtP(row.mcnemarP)}</Text>
                <Text width={72} fontSize="$1" fontFamily="$mono" color={row.ttftP50Ms !== null ? '$ink' : '$quiet'}>{fmtMs(row.ttftP50Ms)}</Text>
                <Text width={64} fontSize="$1" fontFamily="$mono" color={row.throughputTokS !== null ? '$ink' : '$quiet'}>{fmtTokS(row.throughputTokS)}</Text>
                <Text width={66} fontSize="$1" fontFamily="$mono" color={row.wallTimeMs !== null ? '$ink' : '$quiet'}>{fmtMs(row.wallTimeMs)}</Text>
              </XStack>
            ))}
          </YStack>
        </YStack>

        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
          {t('Verified runs: {verified} · Excluded: {excluded} (retracted: {retracted}, gateway-alias: {alias}, unverified: {unverified})', {
            verified: curve.verifiedRunCount, excluded: curve.excludedCount,
            retracted: curve.excluded.retracted, alias: curve.excluded.gatewayAlias, unverified: curve.excluded.unverified,
          })}
        </Text>
      </YStack>

      <XStack gap="$3" flexWrap="wrap">
        <YStack flex={1} minW={280} p="$3.5" rounded="$3" borderWidth={1} borderColor="$edge" bg="var(--card)" gap="$2.5">
          <XStack items="center" justify="space-between" gap="$2">
            <XStack items="center" gap="$2">
              <Cpu size={15} aria-hidden />
              <Text fontSize="$2" fontWeight="600" color="$ink">{t('Live Local Engine Identity')}</Text>
            </XStack>
            <XStack items="center" gap="$1.5">
              <StatusPill label={identity?.online ? 'hanzod online' : 'hanzod offline'} strong={Boolean(identity?.online)} />
              <Button size="sm" variant="outline" disabled={identityLoading} onClick={() => void refreshIdentity()}>
                {identityLoading ? <Spinner size={12} /> : <RefreshCw size={12} aria-hidden />}
                {t('Probe')}
              </Button>
            </XStack>
          </XStack>

          <YStack gap="$1.5" p="$2.5" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
            <Text fontSize="$1" fontFamily="$mono" color="$soft">endpoint: {identity?.engineUrl ?? engineUrl}/v1/learning/identity</Text>
            <Text fontSize="$1" fontFamily="$mono" color="$ink">model_id: {identity?.modelId ?? 'PENDING'}</Text>
            <Text fontSize="$1" fontFamily="$mono" color="$ink">base_model_sha256: {identity?.baseModelSha256 ? shortDigest(identity.baseModelSha256) : 'PENDING'}</Text>
            <Text fontSize="$1" fontFamily="$mono" color="$soft">engine_build: {identity?.engineBuild ?? 'PENDING'}</Text>
            <Text fontSize="$1" fontFamily="$mono" color="$ink">Zen 8 MVCC overlay_rev: {effectiveOverlayRev !== null ? String(effectiveOverlayRev) : 'PENDING'}</Text>
          </YStack>
          {identity && !identity.online ? (
            <Text fontSize="$1" color="$quiet">
              {t('Local hanzod (:36900) unreachable ({err}). Start Hanzo Desktop or local hanzod to verify checkpoint digests.', { err: identity.error ?? 'offline' })}
            </Text>
          ) : null}
        </YStack>

        <YStack flex={1} minW={300} p="$3.5" rounded="$3" borderWidth={1} borderColor="$edge" bg="var(--card)" gap="$2.5">
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <XStack items="center" gap="$2">
              <Radio size={15} aria-hidden />
              <Text fontSize="$2" fontWeight="600" color="$ink">{t('Live Workflow SSE Stream')}</Text>
            </XStack>
            <XStack items="center" gap="$1.5">
              <StatusPill label={`SSE: ${sseStatus}`} strong={sseStatus === 'connected'} />
              <Button size="sm" variant="outline" data-slot="research-sse-toggle" onClick={() => setSseEnabled((v) => !v)}>
                {sseEnabled ? t('Disconnect') : t('Connect')}
              </Button>
            </XStack>
          </XStack>

          <Text fontSize="$1" fontFamily="$mono" color="$quiet">GET {resolvedApiBase}/v1/workflow/events · namespace: gpu-jobs (event-driven, zero polling)</Text>
          {sseError ? <Text fontSize="$1" color="$soft">{t('Stream status: {err}', { err: sseError })}</Text> : null}

          <YStack gap="$1.5" maxH={220} overflowY="auto">
            {events.length === 0 ? (
              <YStack p="$3" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
                <Text fontSize="$1" color="$quiet">
                  {sseEnabled
                    ? t('Listening for live Rung-1 10K / 100K / 1M and matched 4-suite benchmark events...')
                    : t('SSE stream disconnected. Click Connect to subscribe.')}
                </Text>
              </YStack>
            ) : (
              events.map((ev, idx) => (
                <YStack key={`${ev.id ?? ev.activityId}-${idx}`} p="$2" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge" gap="$0.5">
                  <XStack items="center" justify="space-between" gap="$2">
                    <Text fontSize="$1" fontFamily="$mono" fontWeight="600" color="$ink" numberOfLines={1}>{ev.kind}</Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>{ev.timestamp.slice(11, 19)}</Text>
                  </XStack>
                  <Text fontSize="$1" fontFamily="$mono" color="$soft" numberOfLines={1}>
                    {ev.activityId || ev.runId ? `${ev.activityId || ev.runId} · ` : ''}{ev.summary}
                  </Text>
                </YStack>
              ))
            )}
          </YStack>
        </YStack>
      </XStack>
    </YStack>
  )
}

export default ResearchCurvePanel
