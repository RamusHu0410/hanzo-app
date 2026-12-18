'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Badge, Box, Button, Input, Separator, Text, XStack, YStack } from '@hanzo/ui'
import {
  Check,
  Copy,
  Cpu,
  Gauge,
  HeartHandshake,
  Play,
  Share2,
  ShieldCheck,
  Terminal,
  Trophy,
} from 'lucide-react'
import { api } from './lib/api'
import { bearer, org } from './lib/session'
import { fetchNodeHealth, fetchNodeModels, getHanzodUrl } from './localNode'
import { showSettings } from './open'
import {
  DEFAULT_RESEARCH_ALLOCATION_PCT,
  ONE_LINE_LINK_COMMAND,
  executeHanzodVerifiedBenchmark,
  fetchPayouts,
  fetchResearchAllocation,
  formatMicroUSD,
  formatShareSummary,
  trustTierLabel,
  updateResearchAllocation,
  type BenchmarkSubmitResult,
  type PayoutsSummary,
  type ResearchAllocation,
  type WorkKind,
} from './lib/benchmarks'

const PRESET_SPLITS = [0, 10, 20, 50, 100] as const
const WORK_KINDS: readonly { id: WorkKind; label: string }[] = [
  { id: 'eval', label: 'Open-Research Eval' },
  { id: 'inference', label: 'Open-Network Inference' },
  { id: 'training_step', label: 'Training Step' },
]

export interface OpenNetworkPanelProps {
  /** Linked device id selected for verified benchmark attribution (optional; defaults to first active device). */
  deviceId?: string
  /** Optional API base override for tests. */
  apiBase?: string
  /** Optional local hanzod URL override for tests. */
  hanzodBaseUrl?: string
  /** Optional fetch override for tests. */
  fetchImpl?: typeof fetch
  /** Optional callback after a benchmark completes. */
  onSubmitted?: (res: BenchmarkSubmitResult) => void
}

/**
 * Open Network & Verified Benchmark Panel rendered in Settings → Linked machines:
 *   1. 1-command node link & mining onboarding (Linux arm64 IGX Thor / macOS / Linux)
 *   2. Open-Research Allocation control (defaults to 20% DAO policy, user-configurable 0–100%)
 *   3. "Run Verified Network Benchmark (Mine & Earn)" via local `hanzod` executable
 *      with live tok/s + TTFT + PoAI split receipt + Share Result bragging-rights copy.
 */
export function OpenNetworkPanel({
  deviceId,
  apiBase,
  hanzodBaseUrl,
  fetchImpl,
  onSubmitted,
}: OpenNetworkPanelProps) {
  const { t } = useI18n()
  const [copiedCmd, setCopiedCmd] = useState(false)
  const [localVersion, setLocalVersion] = useState<string | null>(null)
  const [localOnline, setLocalOnline] = useState(false)
  const [localModels, setLocalModels] = useState<string[]>([])
  const [selectedModel, setSelectedModel] = useState('zen7-coder')
  const [selectedQuant, setSelectedQuant] = useState('nvfp4')
  const [workKind, setWorkKind] = useState<WorkKind>('eval')
  const [activeDeviceId, setActiveDeviceId] = useState(deviceId ?? '')

  // Open-research allocation (defaults to 20% DAO default)
  const [allocation, setAllocation] = useState<ResearchAllocation>({
    research_allocation_pct: DEFAULT_RESEARCH_ALLOCATION_PCT,
    contributor_pct: 100 - DEFAULT_RESEARCH_ALLOCATION_PCT,
    dao_default_pct: DEFAULT_RESEARCH_ALLOCATION_PCT,
    source: 'dao_default',
    updated_at: 0,
  })
  const [draftPct, setDraftPct] = useState(String(DEFAULT_RESEARCH_ALLOCATION_PCT))
  const [savingAlloc, setSavingAlloc] = useState(false)
  const [allocNotice, setAllocNotice] = useState<string | null>(null)

  // Payouts & benchmark runner state
  const [payouts, setPayouts] = useState<PayoutsSummary | null>(null)
  const [runningBench, setRunningBench] = useState(false)
  const [benchResult, setBenchResult] = useState<BenchmarkSubmitResult | null>(null)
  const [benchError, setBenchError] = useState<string | null>(null)
  const [copiedShare, setCopiedShare] = useState(false)

  const ctx = useMemo(
    () => ({
      apiBase: apiBase ?? api(),
      token: bearer(),
      org: org(),
      fetchImpl,
    }),
    [apiBase, fetchImpl],
  )

  useEffect(() => {
    if (deviceId) setActiveDeviceId(deviceId)
  }, [deviceId])

  useEffect(() => {
    let live = true
    const url = getHanzodUrl(hanzodBaseUrl)
    void Promise.all([
      fetchNodeHealth({ baseUrl: url, fetchImpl }),
      fetchNodeModels({ baseUrl: url, fetchImpl }),
    ]).then(([h, m]) => {
      if (!live) return
      setLocalOnline(Boolean(h.ok))
      setLocalVersion(h.version ?? null)
      const ids = m.models.map((x) => x.id).filter(Boolean)
      setLocalModels(ids)
      if (ids.length > 0 && !ids.includes(selectedModel)) {
        const loaded = m.models.find((x) => x.loaded)?.id ?? ids[0]
        if (loaded) setSelectedModel(loaded)
      }
    })
    return () => {
      live = false
    }
  }, [hanzodBaseUrl, fetchImpl])

  useEffect(() => {
    let live = true
    void fetchResearchAllocation(ctx)
      .then((a) => {
        if (!live) return
        setAllocation(a)
        setDraftPct(String(a.research_allocation_pct))
      })
      .catch(() => {
        // Keep 20% DAO default on offline/unauthenticated views
      })
    if (ctx.token) {
      void fetchPayouts(ctx)
        .then((p) => {
          if (live) setPayouts(p)
        })
        .catch(() => {
          // ignore
        })
      if (!deviceId) {
        const fn = fetchImpl ?? fetch
        void fn(`${ctx.apiBase.replace(/\/+$/, '')}/v1/devices`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${ctx.token}`,
            ...(ctx.org ? { 'X-Org-Id': ctx.org } : {}),
          },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((body: { devices?: Array<{ id: string; state?: string }> } | null) => {
            if (!live || !body?.devices?.length) return
            const first = body.devices.find((d) => d.state === 'online') ?? body.devices[0]
            if (first?.id) setActiveDeviceId(first.id)
          })
          .catch(() => {
            // ignore
          })
      }
    }
    return () => {
      live = false
    }
  }, [ctx, deviceId, fetchImpl])

  const copyCommand = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(ONE_LINE_LINK_COMMAND)
      setCopiedCmd(true)
      setTimeout(() => setCopiedCmd(false), 1800)
    } catch {
      // clipboard unavailable
    }
  }, [])

  const saveAllocation = useCallback(
    async (nextPct: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(nextPct)))
      setDraftPct(String(clamped))
      if (!ctx.token) {
        setAllocation((prev) => ({
          ...prev,
          research_allocation_pct: clamped,
          contributor_pct: 100 - clamped,
          source: 'user_override',
        }))
        setAllocNotice(t('Sign in to persist your open-research allocation across linked nodes.'))
        return
      }
      setSavingAlloc(true)
      setAllocNotice(null)
      try {
        const updated = await updateResearchAllocation(ctx, clamped)
        setAllocation(updated)
        setDraftPct(String(updated.research_allocation_pct))
        setAllocNotice(
          t('Saved: {contributor}% contributor payout · {research}% open research.', {
            contributor: updated.contributor_pct,
            research: updated.research_allocation_pct,
          }),
        )
      } catch (e) {
        setAllocNotice(e instanceof Error ? e.message : t('Could not save open-research allocation.'))
      } finally {
        setSavingAlloc(false)
      }
    },
    [ctx, t],
  )

  const handleRunBenchmark = useCallback(async () => {
    if (!ctx.token) {
      setBenchError(t('Sign in with your Hanzo IAM account to submit IAM-verified GPU benchmarks.'))
      return
    }
    if (!activeDeviceId.trim()) {
      setBenchError(t('Link a machine first (`hanzo link`) so your benchmark is cryptographically bound to your device.'))
      return
    }
    setRunningBench(true)
    setBenchError(null)
    try {
      const res = await executeHanzodVerifiedBenchmark({
        ctx,
        deviceId: activeDeviceId.trim(),
        workKind,
        model: selectedModel,
        quant: selectedQuant,
        hanzodBaseUrl,
      })
      setBenchResult(res)
      onSubmitted?.(res)
      void fetchPayouts(ctx)
        .then((p) => setPayouts(p))
        .catch(() => {})
    } catch (e) {
      setBenchError(e instanceof Error ? e.message : String(e))
    } finally {
      setRunningBench(false)
    }
  }, [ctx, activeDeviceId, workKind, selectedModel, selectedQuant, hanzodBaseUrl, onSubmitted, t])

  const handleShareResult = useCallback(async () => {
    if (!benchResult) return
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hanzo.app'
    const text = formatShareSummary(benchResult.submission, origin)
    try {
      await navigator.clipboard.writeText(text)
      setCopiedShare(true)
      setTimeout(() => setCopiedShare(false), 2000)
    } catch {
      // ignore
    }
  }, [benchResult])

  const pctNum = Math.max(0, Math.min(100, Number(draftPct) || 0))
  const contribPct = 100 - pctNum

  return (
    <YStack gap="$5" pt="$4" data-slot="open-network-panel">
      <Separator />

      {/* 1. Link Node & Mine on Open Hanzo Network */}
      <YStack gap="$3" p="$4" rounded="$4" borderWidth={1} borderColor="$borderColor" data-slot="open-network-link">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            <Terminal size={16} aria-hidden />
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Link GPU Node & Mine AI')}
            </Text>
          </XStack>
          <Badge variant={localOnline ? 'default' : 'outline'} data-slot="local-hanzod-badge">
            {localOnline
              ? t('Local hanzod {version} online', { version: localVersion ?? '' }).trim()
              : t('Local hanzod offline')}
          </Badge>
        </XStack>
        <Text fontSize="$2" color="$soft">
          {t('Run one command on NVIDIA IGX Thor (Linux arm64), Linux x86_64, or Apple Silicon to link your hardware, serve open-network inference/eval work, and earn PoAI credits.')}
        </Text>
        <XStack
          p="$3"
          rounded="$3"
          bg="$panel"
          borderWidth={1}
          borderColor="$borderColor"
          items="center"
          justify="space-between"
          gap="$3"
        >
          <Text fontSize="$2" fontFamily="$mono" color="$ink" flex={1} data-slot="one-line-link-cmd">
            {ONE_LINE_LINK_COMMAND}
          </Text>
          <Button size="sm" variant="outline" onClick={copyCommand} data-slot="copy-link-cmd">
            {copiedCmd ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
            {copiedCmd ? t('Copied') : t('Copy')}
          </Button>
        </XStack>
      </YStack>

      {/* 2. Open-Research Allocation (Default 20%, User & DAO Configurable) */}
      <YStack gap="$3" p="$4" rounded="$4" borderWidth={1} borderColor="$borderColor" data-slot="research-allocation-panel">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            <HeartHandshake size={16} aria-hidden />
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Open-Research Allocation')}
            </Text>
          </XStack>
          <Badge variant="outline" data-slot="research-split-badge">
            {t('{contributor}% You · {research}% Open Research', {
              contributor: contribPct,
              research: pctNum,
            })}
          </Badge>
        </XStack>
        <Text fontSize="$2" color="$soft">
          {t('Defaults to {dao}% (DAO policy) of verified mining & benchmark payouts to fund open-source tooling and open research. Adjust anytime between 0% and 100%.', {
            dao: allocation.dao_default_pct,
          })}
        </Text>
        <XStack gap="$2" flexWrap="wrap" items="center">
          {PRESET_SPLITS.map((preset) => {
            const active = pctNum === preset
            return (
              <Button
                key={preset}
                size="sm"
                variant={active ? 'primary' : 'outline'}
                disabled={savingAlloc}
                onClick={() => void saveAllocation(preset)}
                data-slot={`research-preset-${preset}`}
              >
                {preset === allocation.dao_default_pct ? `${preset}% (${t('DAO')})` : `${preset}%`}
              </Button>
            )
          })}
          <XStack items="center" gap="$1.5" ml="$1">
            <Input
              size="sm"
              width={72}
              value={draftPct}
              aria-label={t('Custom open-research percentage')}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraftPct(e.target.value.replace(/[^0-9]/g, ''))}
              data-slot="research-allocation-input"
            />
            <Text fontSize="$2" color="$soft">%</Text>
            <Button
              size="sm"
              variant="outline"
              disabled={savingAlloc}
              onClick={() => void saveAllocation(Number(draftPct))}
              data-slot="research-allocation-save"
            >
              {savingAlloc ? t('Saving…') : t('Save')}
            </Button>
          </XStack>
        </XStack>
        {allocNotice ? (
          <Text fontSize="$2" color="$soft" data-slot="research-allocation-notice">
            {allocNotice}
          </Text>
        ) : null}
        {payouts && payouts.receipts.length > 0 ? (
          <XStack gap="$4" pt="$1" flexWrap="wrap" data-slot="poai-payout-totals">
            <Text fontSize="$2" color="$ink">
              {t('Verified PoAI Earned')}: {formatMicroUSD(payouts.total_contributor_micro_usd)}
            </Text>
            <Text fontSize="$2" color="$soft">
              {t('Funded Open Research')}: {formatMicroUSD(payouts.total_research_micro_usd)}
            </Text>
            <Text fontSize="$2" color="$soft">
              {t('{count} verified receipts', { count: payouts.receipts.length })}
            </Text>
          </XStack>
        ) : null}
      </YStack>

      {/* 3. Run Verified Network Benchmark (Mine & Earn) */}
      <YStack gap="$3" p="$4" rounded="$4" borderWidth={1} borderColor="$borderColor" data-slot="verified-benchmark-runner">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            <Gauge size={16} aria-hidden />
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Run Verified Network Benchmark (Mine & Earn)')}
            </Text>
          </XStack>
          <Button size="sm" variant="ghost" onClick={() => showSettings('leaderboard')} data-slot="open-leaderboard-btn">
            <Trophy size={13} aria-hidden />
            {t('View Leaderboard')}
          </Button>
        </XStack>
        <Text fontSize="$2" color="$soft">
          {t('Dispatches a real open-network eval, inference, or training step through your linked hanzod executable — never browser JS — verifies the signed official binary and server wall-clock, credits PoAI rewards (with your open-research split), and ranks your GPU.')}
        </Text>

        <XStack gap="$2" flexWrap="wrap" items="center">
          {WORK_KINDS.map((wk) => (
            <Button
              key={wk.id}
              size="sm"
              variant={workKind === wk.id ? 'primary' : 'outline'}
              onClick={() => setWorkKind(wk.id)}
              data-slot={`bench-work-${wk.id}`}
            >
              {t(wk.label)}
            </Button>
          ))}
        </XStack>

        <XStack gap="$2" flexWrap="wrap" items="center">
          <Input
            size="sm"
            width={180}
            value={selectedModel}
            placeholder="zen7-coder"
            aria-label={t('Model')}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSelectedModel(e.target.value)}
            data-slot="bench-model-input"
          />
          <Input
            size="sm"
            width={110}
            value={selectedQuant}
            placeholder="nvfp4"
            aria-label={t('Quantization')}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSelectedQuant(e.target.value)}
            data-slot="bench-quant-input"
          />
          {localModels.length > 0 ? (
            <Text fontSize="$1" color="$soft">
              {t('Loaded locally')}: {localModels.slice(0, 3).join(', ')}
            </Text>
          ) : null}
        </XStack>

        <XStack gap="$2" items="center" flexWrap="wrap">
          <Button
            size="sm"
            variant="primary"
            disabled={runningBench}
            onClick={() => void handleRunBenchmark()}
            data-slot="run-verified-benchmark-btn"
          >
            <Play size={13} aria-hidden />
            {runningBench ? t('Running useful work on hanzod…') : t('Run Verified Network Benchmark (Mine & Earn)')}
          </Button>
          {activeDeviceId ? (
            <XStack items="center" gap="$1">
              <Cpu size={13} aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                {activeDeviceId}
              </Text>
            </XStack>
          ) : null}
        </XStack>

        {benchError ? (
          <Text fontSize="$2" color="var(--state-error)" data-slot="bench-error">
            {benchError}
          </Text>
        ) : null}

        {benchResult ? (
          <YStack gap="$2.5" p="$3" rounded="$3" bg="$panel" borderWidth={1} borderColor="$borderColor" data-slot="bench-result-card">
            <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
              <XStack items="center" gap="$2">
                <ShieldCheck size={15} aria-hidden />
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {benchResult.submission.tok_per_sec.toFixed(1)} tok/s · {benchResult.submission.ttft_ms.toFixed(0)} ms TTFT
                </Text>
                <Badge variant={benchResult.submission.verified ? 'default' : 'outline'}>
                  {trustTierLabel(benchResult.submission.trust_tier)}
                </Badge>
              </XStack>
              <Button size="sm" variant="outline" onClick={() => void handleShareResult()} data-slot="share-bench-result-btn">
                {copiedShare ? <Check size={13} aria-hidden /> : <Share2 size={13} aria-hidden />}
                {copiedShare ? t('Copied Share Card') : t('Share Result')}
              </Button>
            </XStack>
            <Text fontSize="$2" color="$soft">
              {benchResult.submission.gpu_name} ({benchResult.submission.gpu_arch}) · {benchResult.submission.model} [{benchResult.submission.quant}] · {benchResult.submission.binary_version}
              {benchResult.submission.binary_short_sha ? ` (${benchResult.submission.binary_short_sha})` : ''}
            </Text>
            <XStack gap="$4" flexWrap="wrap">
              <Text fontSize="$2" color="$ink">
                {benchResult.rank > 0 ? t('Global Rank #{rank}', { rank: benchResult.rank }) : t('Unranked (self-reported build)')}
              </Text>
              <Text fontSize="$2" color="$soft">
                {t('PoAI Payout')}: {formatMicroUSD(benchResult.receipt.contributor_micro_usd)} ({100 - benchResult.receipt.research_allocation_pct}%) · {t('Open Research')}: {formatMicroUSD(benchResult.receipt.research_micro_usd)} ({benchResult.receipt.research_allocation_pct}%)
              </Text>
            </XStack>
          </YStack>
        ) : null}
      </YStack>
    </YStack>
  )
}
