'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import {
  Badge,
  Button,
  Separator,
  Tabs,
  TabsList,
  TabsTrigger,
  Text,
  XStack,
  YStack,
} from '@hanzo/ui'
import { Check, Cpu, Gauge, RefreshCw, Share2, ShieldCheck, Trophy } from 'lucide-react'
import { api } from './lib/api'
import { bearer, org } from './lib/session'
import { showSettings } from './open'
import {
  fetchBenchmarkCard,
  fetchBenchmarkLeaderboard,
  fetchBenchmarkSummary,
  formatMicroUSD,
  formatShareSummary,
  trustTierLabel,
  type BenchmarkCard,
  type BenchmarkEntry,
  type HardwareSummaryRow,
} from './lib/benchmarks'

export interface BenchmarkLeaderboardProps {
  apiBase?: string
  fetchImpl?: typeof fetch
  onLinkGpu?: () => void
}

/**
 * Verified Fastest Tokens/sec Hardware Leaderboard & Hardware Optimization Matrix.
 * Displays IAM-verified, signed-binary GPU submissions ranked by decode tok/s,
 * plus an aggregated hardware cohort matrix for kernel optimization.
 */
export function BenchmarkLeaderboard({ apiBase, fetchImpl, onLinkGpu }: BenchmarkLeaderboardProps) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'fastest' | 'matrix'>('fastest')
  const [entries, setEntries] = useState<BenchmarkEntry[]>([])
  const [cohorts, setCohorts] = useState<HardwareSummaryRow[]>([])
  const [daoDefaultPct, setDaoDefaultPct] = useState(20)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const ctx = useMemo(
    () => ({
      apiBase: apiBase ?? api(),
      token: bearer(),
      org: org(),
      fetchImpl,
    }),
    [apiBase, fetchImpl],
  )

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [board, summary] = await Promise.all([
        fetchBenchmarkLeaderboard(ctx, { limit: 50 }),
        fetchBenchmarkSummary(ctx),
      ])
      setEntries(board.entries ?? [])
      setDaoDefaultPct(board.dao_default_pct ?? 20)
      setCohorts(summary.cohorts ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Could not load benchmark leaderboard.'))
    } finally {
      setLoading(false)
    }
  }, [ctx, t])

  useEffect(() => {
    void load()
  }, [load])

  const handleShare = useCallback(async (entry: BenchmarkEntry) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hanzo.app'
    try {
      await navigator.clipboard.writeText(formatShareSummary(entry, origin))
      setCopiedId(entry.id)
      setTimeout(() => setCopiedId((cur) => (cur === entry.id ? null : cur)), 1800)
    } catch {
      // ignore
    }
  }, [])

  const handleLinkCta = useCallback(() => {
    if (onLinkGpu) onLinkGpu()
    else showSettings('machines')
  }, [onLinkGpu])

  return (
    <YStack gap="$5" data-slot="benchmark-leaderboard">
      <YStack gap="$2">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$3">
          <YStack gap="$1" flex={1}>
            <XStack items="center" gap="$2">
              <Trophy size={18} aria-hidden />
              <Text fontSize="$5" fontWeight="600" color="$ink">
                {t('Fastest Tokens/sec · Verified Hardware Leaderboard')}
              </Text>
            </XStack>
            <Text fontSize="$2" color="$soft">
              {t('Every verified score executes a real open-network eval, inference, or training unit on an IAM-linked official hanzod executable and routes {pct}% (DAO default, user-configurable) of PoAI rewards to open research.', {
                pct: daoDefaultPct,
              })}
            </Text>
          </YStack>
          <XStack gap="$2" items="center">
            <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
              <RefreshCw size={13} aria-hidden />
              {t('Refresh')}
            </Button>
            <Button size="sm" variant="primary" onClick={handleLinkCta} data-slot="link-gpu-beat-this-cta">
              <Cpu size={13} aria-hidden />
              {t('Link your GPU & Beat This')}
            </Button>
          </XStack>
        </XStack>

        <XStack p="$3" rounded="$3" bg="$panel" borderWidth={1} borderColor="$borderColor" items="center" gap="$2" data-slot="verified-policy-note">
          <ShieldCheck size={15} aria-hidden />
          <Text fontSize="$2" color="$soft">
            {t('Anti-tamper guarantee: Official Verified rankings require a single-use useful-work challenge, IAM device ownership, Ed25519 device signature, official signed Hanzo binary SHA-256, and server wall-clock verification. Unverified or custom builds cannot climb the Verified Leaderboard.')}
          </Text>
        </XStack>
      </YStack>

      <Tabs value={tab} onValueChange={(v) => setTab(v === 'matrix' ? 'matrix' : 'fastest')}>
        <TabsList>
          <TabsTrigger value="fastest" data-slot="leaderboard-tab-fastest">
            {t('Fastest Tokens/sec')}
          </TabsTrigger>
          <TabsTrigger value="matrix" data-slot="leaderboard-tab-matrix">
            {t('Hardware Optimization Matrix')}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {error ? (
        <Text fontSize="$3" color="var(--state-error)" data-slot="leaderboard-error">
          {error}
        </Text>
      ) : loading ? (
        <Text fontSize="$3" color="$soft">
          {t('Loading verified GPU rankings…')}
        </Text>
      ) : tab === 'fastest' ? (
        entries.length === 0 ? (
          <YStack gap="$3" p="$4" rounded="$4" borderWidth={1} borderColor="$borderColor" data-slot="leaderboard-empty">
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('No verified GPU benchmarks submitted yet')}
            </Text>
            <Text fontSize="$2" color="$soft">
              {t('Link your NVIDIA IGX Thor, GB10, Strix Halo, or Apple Silicon node and run the first verified open-network benchmark to claim #1.')}
            </Text>
            <XStack>
              <Button size="sm" variant="primary" onClick={handleLinkCta}>
                {t('Link your GPU & Beat This')}
              </Button>
            </XStack>
          </YStack>
        ) : (
          <YStack gap="$2" data-slot="leaderboard-rows">
            {entries.map((entry) => (
              <XStack
                key={entry.id}
                p="$3"
                rounded="$3"
                borderWidth={1}
                borderColor="$borderColor"
                items="center"
                justify="space-between"
                flexWrap="wrap"
                gap="$3"
                data-slot={`leaderboard-row-${entry.id}`}
              >
                <XStack items="center" gap="$3" flex={1} minW={240}>
                  <Text fontSize="$4" fontWeight="600" fontFamily="$mono" color="$ink" width={36}>
                    #{entry.rank ?? '—'}
                  </Text>
                  <YStack gap="$0.5" flex={1}>
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Text fontSize="$3" fontWeight="600" color="$ink">
                        {entry.display_name}
                      </Text>
                      <Badge variant={entry.verified ? 'default' : 'outline'}>
                        {trustTierLabel(entry.trust_tier)}
                      </Badge>
                      <Badge variant="outline">{entry.work_kind}</Badge>
                    </XStack>
                    <Text fontSize="$2" color="$soft">
                      {entry.gpu_name} ({entry.gpu_arch} · {entry.runtime_backend}) · {entry.model} [{entry.quant}] · {entry.binary_version}
                      {entry.binary_short_sha ? ` · ${entry.binary_short_sha}` : ''}
                    </Text>
                  </YStack>
                </XStack>

                <XStack items="center" gap="$4" flexWrap="wrap">
                  <YStack items="flex-end">
                    <Text fontSize="$4" fontWeight="600" fontFamily="$mono" color="$ink">
                      {entry.tok_per_sec.toFixed(1)} tok/s
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$soft">
                      TTFT {entry.ttft_ms.toFixed(0)} ms · prefill {entry.prefill_tok_per_sec.toFixed(0)} tok/s
                    </Text>
                  </YStack>
                  <Button size="sm" variant="outline" onClick={() => void handleShare(entry)} data-slot={`share-row-${entry.id}`}>
                    {copiedId === entry.id ? <Check size={13} aria-hidden /> : <Share2 size={13} aria-hidden />}
                    {copiedId === entry.id ? t('Copied') : t('Share')}
                  </Button>
                </XStack>
              </XStack>
            ))}
          </YStack>
        )
      ) : cohorts.length === 0 ? (
        <Text fontSize="$3" color="$soft" data-slot="matrix-empty">
          {t('No verified hardware cohorts aggregated yet.')}
        </Text>
      ) : (
        <YStack gap="$2" data-slot="hardware-matrix-rows">
          {cohorts.map((c) => (
            <XStack
              key={`${c.gpu_arch}-${c.gpu_name}-${c.model}-${c.quant}-${c.engine_version}`}
              p="$3"
              rounded="$3"
              borderWidth={1}
              borderColor="$borderColor"
              items="center"
              justify="space-between"
              flexWrap="wrap"
              gap="$3"
            >
              <YStack gap="$0.5" flex={1} minW={220}>
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {c.gpu_name} ({c.gpu_arch} · {c.runtime_backend})
                </Text>
                <Text fontSize="$2" color="$soft">
                  {c.model} [{c.quant}] · {c.engine_version} · {t('{n} verified samples', { n: c.sample_count })}
                </Text>
              </YStack>
              <XStack gap="$4" flexWrap="wrap">
                <YStack items="flex-end">
                  <Text fontSize="$3" fontWeight="600" fontFamily="$mono" color="$ink">
                    p50 {c.p50_decode_tok_s.toFixed(1)} · max {c.max_decode_tok_s.toFixed(1)} tok/s
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$soft">
                    p50 prefill {c.p50_prefill_tok_s.toFixed(0)} tok/s · p50 TTFT {c.p50_ttft_ms.toFixed(0)} ms
                  </Text>
                </YStack>
              </XStack>
            </XStack>
          ))}
        </YStack>
      )}
    </YStack>
  )
}

/**
 * Public shareable verified benchmark result card rendered at `/leaderboard/bench/:id`.
 */
export function BenchmarkShareCard({
  id,
  apiBase,
  fetchImpl,
  onBack,
  onLinkGpu,
}: {
  id: string
  apiBase?: string
  fetchImpl?: typeof fetch
  onBack?: () => void
  onLinkGpu?: () => void
}) {
  const { t } = useI18n()
  const [card, setCard] = useState<BenchmarkCard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let live = true
    setLoading(true)
    setError(null)
    void fetchBenchmarkCard({ apiBase: apiBase ?? api(), fetchImpl }, id)
      .then((res) => {
        if (live) setCard(res)
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : t('Benchmark result not found.'))
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [id, apiBase, fetchImpl, t])

  const copyCard = useCallback(async () => {
    if (!card) return
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://hanzo.app'
    try {
      await navigator.clipboard.writeText(formatShareSummary(card.entry, origin))
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // ignore
    }
  }, [card])

  return (
    <YStack flex={1} p="$6" items="center" justify="center" bg="$background" data-slot="benchmark-share-card">
      <YStack maxW={680} width="100%" p="$5" rounded="$4" borderWidth={1} borderColor="$borderColor" bg="$panel" gap="$4">
        {loading ? (
          <Text fontSize="$3" color="$soft">{t('Loading verified benchmark card…')}</Text>
        ) : error || !card ? (
          <YStack gap="$3">
            <Text fontSize="$4" fontWeight="600" color="$ink">{t('Benchmark result not found')}</Text>
            <Text fontSize="$2" color="$soft">{error}</Text>
            {onBack ? <Button size="sm" variant="outline" onClick={onBack}>{t('Back to Hanzo')}</Button> : null}
          </YStack>
        ) : (
          <>
            <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
              <XStack items="center" gap="$2">
                <Gauge size={18} aria-hidden />
                <Text fontSize="$5" fontWeight="600" color="$ink">
                  {card.entry.rank ? t('Rank #{rank} · {name}', { rank: card.entry.rank, name: card.entry.display_name }) : card.entry.display_name}
                </Text>
              </XStack>
              <Badge variant={card.entry.verified ? 'default' : 'outline'}>
                {trustTierLabel(card.entry.trust_tier)}
              </Badge>
            </XStack>

            <XStack gap="$5" flexWrap="wrap">
              <YStack>
                <Text fontSize="$7" fontWeight="700" fontFamily="$mono" color="$ink">
                  {card.entry.tok_per_sec.toFixed(1)} tok/s
                </Text>
                <Text fontSize="$2" color="$soft">{t('Verified Decode Speed')}</Text>
              </YStack>
              <YStack>
                <Text fontSize="$5" fontWeight="600" fontFamily="$mono" color="$ink">
                  {card.entry.ttft_ms.toFixed(0)} ms
                </Text>
                <Text fontSize="$2" color="$soft">{t('TTFT')}</Text>
              </YStack>
              <YStack>
                <Text fontSize="$5" fontWeight="600" fontFamily="$mono" color="$ink">
                  {card.entry.prefill_tok_per_sec.toFixed(0)} tok/s
                </Text>
                <Text fontSize="$2" color="$soft">{t('Prefill Speed')}</Text>
              </YStack>
            </XStack>

            <Separator />

            <YStack gap="$1.5">
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {card.entry.gpu_name} ({card.entry.gpu_arch} · {card.entry.runtime_backend} · {card.entry.cpu_arch}/{card.entry.os})
              </Text>
              <Text fontSize="$2" color="$soft">
                {card.entry.model} [{card.entry.quant}] · {card.entry.engine_version} · {card.entry.binary_version}
                {card.entry.binary_short_sha ? ` (${card.entry.binary_short_sha})` : ''}
              </Text>
              {card.receipt ? (
                <Text fontSize="$2" color="$soft">
                  {t('Useful work settled ({kind}): {contrib} contributor · {research} open research ({pct}%)', {
                    kind: card.receipt.work_kind,
                    contrib: formatMicroUSD(card.receipt.contributor_micro_usd),
                    research: formatMicroUSD(card.receipt.research_micro_usd),
                    pct: card.receipt.research_allocation_pct,
                  })}
                </Text>
              ) : null}
            </YStack>

            <XStack gap="$2" flexWrap="wrap">
              <Button size="sm" variant="primary" onClick={onLinkGpu ?? onBack}>
                <Cpu size={13} aria-hidden />
                {t('Link your GPU & Beat This')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => void copyCard()}>
                {copied ? <Check size={13} aria-hidden /> : <Share2 size={13} aria-hidden />}
                {copied ? t('Copied') : t('Copy Share Summary')}
              </Button>
            </XStack>
          </>
        )}
      </YStack>
    </YStack>
  )
}
