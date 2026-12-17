'use client'

import { Box, Button, Input, Text, XStack, YStack } from '@hanzo/ui'
import { Cpu, Download, HardDrive, MessageSquare, Play, RefreshCw, RotateCcw, ShieldCheck, Square, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildLocalZen7PickerEntries,
  type LocalModelPickerEntry,
} from './lib/model-picker'
import { type LocalAccelerator } from './lib/local'
import {
  CANONICAL_NODE_RUNTIMES,
  brandDisplayName,
  cancelNodePull,
  fetchNodeHealth,
  fetchNodeModels,
  fetchNodePulls,
  fetchNodeRuntimes,
  fetchNodeStatus,
  formatBytes,
  formatNodeBrandBadge,
  getHanzodUrl,
  groupChainsByBrand,
  loadNodeModel,
  rollbackNodeModel,
  serviceForBrand,
  startNodePull,
  subscribeNodeEvents,
  unloadNodeModel,
  type NodeEventSnapshot,
  type NodeHealth,
  type NodeModel,
  type NodePull,
  type NodeRuntime,
  type NodeStatus,
} from './localNode'

export interface LocalNodePanelProps {
  /** Override `hanzod` loopback URL (defaults to `getHanzodUrl()`, i.e. `http://127.0.0.1:3690`). */
  baseUrl?: string
  /** Fallback polling interval in ms only when SSE (`EventSource`) is unavailable (0 disables polling). Defaults to 0 (SSE-only). */
  pollIntervalMs?: number
  /** Compact layout for sidebars, drawers, and IDE webviews. */
  compact?: boolean
  /** Callback when the user clicks "Use in Chat" on a discovered local model. */
  onUseInChat?: (model: NodeModel) => void
  /** Callback after a model is loaded into `hanzod`. */
  onModelLoaded?: (modelId: string) => void
  /** Optional fetch implementation for custom transports or tests. */
  fetchImpl?: typeof fetch
  /** Optional `data-slot` override. */
  dataSlot?: string
  /** Hardware accelerator override for Zen 7 quantization recommendations (defaults to `metal`). */
  accelerator?: LocalAccelerator
  /** Whether the signed-in operator holds Kai/Nio authorization for Private Alpha Zen 7 Cyber. */
  authorizedCyber?: boolean
}

interface DisplayRuntime {
  id: string
  label: string
  ports: string
  running: boolean
  isDefault: boolean
  modelsCount: number
}

function mergeRuntimes(live: NodeRuntime[], defaultRuntime: string): DisplayRuntime[] {
  const byId = new Map<string, NodeRuntime>()
  for (const rt of live) {
    byId.set(rt.id.toLowerCase(), rt)
  }
  const seen = new Set<string>()
  const rows: DisplayRuntime[] = []

  for (const canon of CANONICAL_NODE_RUNTIMES) {
    const match = byId.get(canon.id)
    seen.add(canon.id)
    rows.push({
      id: canon.id,
      label: canon.label,
      ports: canon.ports,
      running: Boolean(match?.running),
      isDefault: Boolean(match?.default || defaultRuntime === canon.id),
      modelsCount: match?.models_count ?? match?.models.length ?? 0,
    })
  }

  for (const rt of live) {
    const key = rt.id.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const portMatch = rt.url.match(/:(\d+)/)
    rows.push({
      id: rt.id,
      label: rt.name,
      ports: portMatch ? `:${portMatch[1]}` : '',
      running: rt.running,
      isDefault: rt.default || defaultRuntime === rt.id,
      modelsCount: rt.models_count ?? rt.models.length,
    })
  }

  return rows
}

function mergePulls(fromStatus: NodePull[], fromQueue: NodePull[]): NodePull[] {
  const map = new Map<string, NodePull>()
  for (const p of fromStatus) map.set(p.repo, p)
  for (const p of fromQueue) map.set(p.repo, p)
  return [...map.values()]
}

function storeLabel(store: string): string {
  switch (store.toLowerCase()) {
    case 'hanzo':
      return 'Hanzo'
    case 'huggingface':
      return 'HF Cache'
    case 'lmstudio':
      return 'LM Studio'
    case 'ollama':
      return 'Ollama'
    case 'omlx':
      return 'oMLX'
    case 'llamacpp':
      return 'llama.cpp'
    default:
      return store
  }
}

/**
 * Shared monochrome Local AI / `hanzod` control panel for Hanzo Web, Desktop,
 * Dev, Bot, Team, and IDE webviews.
 */
export function LocalNodePanel({
  baseUrl,
  pollIntervalMs = 0,
  compact = false,
  onUseInChat,
  onModelLoaded,
  fetchImpl,
  dataSlot = 'local-node-panel',
  accelerator = 'metal',
  authorizedCyber = false,
}: LocalNodePanelProps) {
  const resolvedUrl = useMemo(() => getHanzodUrl(baseUrl), [baseUrl])
  const [health, setHealth] = useState<NodeHealth | null>(null)
  const [status, setStatus] = useState<NodeStatus | null>(null)
  const [runtimes, setRuntimes] = useState<NodeRuntime[]>([])
  const [defaultRuntime, setDefaultRuntime] = useState<string>('hanzo-engine')
  const [models, setModels] = useState<NodeModel[]>([])
  const [pulls, setPulls] = useState<NodePull[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [refreshing, setRefreshing] = useState<boolean>(false)
  const [pullInput, setPullInput] = useState<string>('')
  const [pullSubmitting, setPullSubmitting] = useState<boolean>(false)
  const [busyModelId, setBusyModelId] = useState<string | null>(null)
  const [busyCancelRepo, setBusyCancelRepo] = useState<string | null>(null)
  const [busyRollbackId, setBusyRollbackId] = useState<string | null>(null)
  const [selectedChatModel, setSelectedChatModel] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sseConnected, setSseConnected] = useState<boolean>(false)
  const lastSeqRef = useRef<number>(0)
  const mountedRef = useRef(true)

  const reqOpts = useMemo(
    () => ({ baseUrl: resolvedUrl, fetchImpl }),
    [resolvedUrl, fetchImpl],
  )

  const refresh = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true)
      const [hl, st, rt, md, pl] = await Promise.all([
        fetchNodeHealth(reqOpts),
        fetchNodeStatus(reqOpts),
        fetchNodeRuntimes(reqOpts),
        fetchNodeModels(reqOpts),
        fetchNodePulls(reqOpts),
      ])
      if (!mountedRef.current) return
      setHealth(hl)
      setStatus(st)
      setRuntimes(rt.runtimes.length ? rt.runtimes : st.runtimes)
      setDefaultRuntime(rt.default_runtime || st.default_runtime || 'hanzo-engine')
      setModels(md.models)
      setPulls(mergePulls(st.active_pulls, pl.pulls))
      setLoading(false)
      setRefreshing(false)
    },
    [reqOpts],
  )

  useEffect(() => {
    mountedRef.current = true
    void refresh(false)
    return () => {
      mountedRef.current = false
    }
  }, [refresh])

  const hasActivePulls = pulls.some((p) => p.state === 'pulling' || p.state === 'queued')

  // Subscribe to hanzod's coalesced SSE stream (`GET /v1/events`) for realtime
  // updates with zero polling. Automatically pauses while the tab is hidden.
  useEffect(() => {
    let cleanup: (() => void) | null = null
    const connect = () => {
      cleanup?.()
      cleanup = subscribeNodeEvents({
        baseUrl: resolvedUrl,
        onOpen: () => {
          if (mountedRef.current) setSseConnected(true)
        },
        onError: () => {
          if (mountedRef.current) setSseConnected(false)
        },
        onSnapshot: (snap: NodeEventSnapshot) => {
          if (!mountedRef.current) return
          setSseConnected(true)
          if (snap.seq && snap.seq === lastSeqRef.current) return
          lastSeqRef.current = snap.seq
          void refresh(true)
        },
      })
    }

    const onVisibility = () => {
      if (typeof document === 'undefined') return
      if (document.hidden) {
        cleanup?.()
        cleanup = null
      } else {
        connect()
      }
    }

    connect()
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility)
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      cleanup?.()
    }
  }, [resolvedUrl, refresh])

  // Never poll when SSE is active; only honor explicit pollIntervalMs fallback
  // (or active pull progress when SSE is disconnected).
  useEffect(() => {
    if (sseConnected) return
    if (pollIntervalMs <= 0 && !hasActivePulls) return
    const interval = hasActivePulls
      ? Math.min(pollIntervalMs > 0 ? pollIntervalMs : 2500, 2500)
      : pollIntervalMs
    const id = setInterval(() => {
      void refresh(true)
    }, interval)
    return () => clearInterval(id)
  }, [sseConnected, pollIntervalMs, hasActivePulls, refresh])

  const displayRuntimes = useMemo(
    () => mergeRuntimes(runtimes, defaultRuntime),
    [runtimes, defaultRuntime],
  )

  const activeBrand = health?.online ? health.brand : (status?.brand ?? 'hanzo')
  const activeService = health?.online ? health.service : (status?.service ?? serviceForBrand(activeBrand))
  const activeBrandLabel = health?.online ? health.brand_label : brandDisplayName(activeBrand)
  const activeBadge = formatNodeBrandBadge(activeBrand, activeService)
  const activeVersion = (health?.online ? health.version : undefined) ?? status?.version
  const activeChain = (health?.online ? health.chain : undefined) ?? status?.chain
  const chainGroups = useMemo(
    () => groupChainsByBrand(activeChain?.chains ?? []),
    [activeChain],
  )

  const online = Boolean(status?.online || health?.online)
  const statusLabel = !status && !health
    ? 'Checking'
    : !online
      ? 'Offline'
      : status?.status === 'running'
        ? 'Running'
        : 'Idle'

  const handlePull = useCallback(async () => {
    const repo = pullInput.trim()
    if (!repo || pullSubmitting) return
    setPullSubmitting(true)
    setError(null)
    setNotice(null)
    const res = await startNodePull(repo, undefined, reqOpts)
    if (!mountedRef.current) return
    setPullSubmitting(false)
    if (!res.ok) {
      setError(res.error || `Failed to pull ${repo}`)
      return
    }
    setPullInput('')
    setNotice(`Queued ${repo} on shared ${activeService} node`)
    if (res.data) {
      setPulls((prev) => mergePulls(prev, [res.data!]))
    }
    void refresh(true)
  }, [pullInput, pullSubmitting, reqOpts, refresh, activeService])

  const handleCancelPull = useCallback(
    async (repo: string) => {
      setBusyCancelRepo(repo)
      setError(null)
      const res = await cancelNodePull(repo, reqOpts)
      if (!mountedRef.current) return
      setBusyCancelRepo(null)
      if (!res.ok) {
        setError(res.error || `Failed to cancel ${repo}`)
        return
      }
      setPulls((prev) => prev.filter((p) => p.repo !== repo))
      void refresh(true)
    },
    [reqOpts, refresh],
  )

  const handleLoadToggle = useCallback(
    async (model: NodeModel) => {
      setBusyModelId(model.id)
      setError(null)
      setNotice(null)
      const res = model.loaded
        ? await unloadNodeModel(model.id, reqOpts)
        : await loadNodeModel(model.id, { ...reqOpts, runtime: model.runtime })
      if (!mountedRef.current) return
      setBusyModelId(null)
      if (!res.ok) {
        setError(res.error || `Failed to ${model.loaded ? 'unload' : 'load'} ${model.id}`)
        return
      }
      if (!model.loaded) {
        onModelLoaded?.(model.id)
        setNotice(`Loaded ${model.id}`)
      } else {
        setNotice(`Unloaded ${model.id}`)
      }
      void refresh(true)
    },
    [reqOpts, onModelLoaded, refresh],
  )

  const handleUseInChat = useCallback(
    (model: NodeModel) => {
      setSelectedChatModel(model.id)
      onUseInChat?.(model)
    },
    [onUseInChat],
  )

  const hardwareMemoryBytes = status?.memory?.available_bytes || status?.memory_bytes || 0

  const installedIds = useMemo(() => {
    const ids = new Set<string>()
    for (const m of models) {
      ids.add(m.id.toLowerCase())
      if (m.repo) ids.add(m.repo.toLowerCase())
    }
    return ids
  }, [models])

  const zen7Entries = useMemo(
    () =>
      buildLocalZen7PickerEntries({
        memoryBytes: hardwareMemoryBytes,
        accelerator,
        installedIds,
        activeModelId: status?.active_model,
        includePrivateAlpha: true,
        authorizedCyber,
      }),
    [hardwareMemoryBytes, accelerator, installedIds, status?.active_model, authorizedCyber],
  )

  const handlePullZen7 = useCallback(
    async (entry: LocalModelPickerEntry) => {
      if (entry.locked || pullSubmitting) return
      setPullSubmitting(true)
      setError(null)
      setNotice(null)
      const res = await startNodePull(entry.repo, undefined, reqOpts)
      if (!mountedRef.current) return
      setPullSubmitting(false)
      if (!res.ok) {
        setError(res.error || `Failed to pull ${entry.name}`)
        return
      }
      setNotice(`Queued ${entry.name} (${entry.recommendedQuant?.quantization ?? entry.variant.defaultQuantization}) on shared ${activeService} node`)
      if (res.data) {
        setPulls((prev) => mergePulls(prev, [res.data!]))
      }
      void refresh(true)
    },
    [pullSubmitting, reqOpts, refresh, activeService],
  )

  const handleRollbackZen7 = useCallback(
    async (entry: LocalModelPickerEntry) => {
      setBusyRollbackId(entry.id)
      setError(null)
      setNotice(null)
      const res = await rollbackNodeModel(entry.id, reqOpts)
      if (!mountedRef.current) return
      setBusyRollbackId(null)
      if (!res.ok) {
        setError(res.error || `Failed to roll back ${entry.name}`)
        return
      }
      setNotice(
        res.data?.active
          ? `Rolled back ${entry.name} to pinned revision ${res.data.active}`
          : `Rolled back ${entry.name} to previous SHA-256 pinned revision`,
      )
      void refresh(true)
    },
    [reqOpts, refresh],
  )

  const pad = compact ? '$3' : '$4'
  const gap = compact ? '$2.5' : '$3'

  return (
    <YStack
      data-slot={dataSlot}
      data-online={online ? 'true' : 'false'}
      width="100%"
      bg="$background"
      borderWidth={1}
      borderColor="$edge"
      rounded="$4"
      p={pad}
      gap={gap}
    >
      {/* Header: Single OS-wide tri-brand node (`hanzod` | `luxd` | `zood`) status */}
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$2" minW={0}>
          <Cpu size={16} aria-hidden />
          <YStack minW={0}>
            <XStack items="center" gap="$2" flexWrap="wrap">
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {`${activeBrandLabel} Node`}
              </Text>
              {health?.online || status?.service ? (
                <Box
                  data-slot={`${dataSlot}-brand`}
                  data-brand={activeBrand}
                  data-service={activeService}
                  px="$2"
                  py="$0.5"
                  rounded="$10"
                  borderWidth={1}
                  borderColor="$edge"
                  bg="$raised"
                >
                  <Text fontSize="$1" fontWeight="500" color="$ink">
                    {activeVersion ? `${activeBadge} · v${activeVersion}` : activeBadge}
                  </Text>
                </Box>
              ) : null}
              <Box
                data-slot={`${dataSlot}-status`}
                px="$2"
                py="$0.5"
                rounded="$10"
                borderWidth={1}
                borderColor={online ? 'var(--border-strong)' : '$edge'}
                bg={online ? '$raised' : 'transparent'}
              >
                <Text fontSize="$1" fontWeight="500" color={online ? '$ink' : '$soft'}>
                  {statusLabel}
                </Text>
              </Box>
            </XStack>
            <Text fontSize="$1" color="$soft" numberOfLines={1}>
              {resolvedUrl}
              {status?.active_model ? ` · ${status.active_model}` : ''}
              {status?.memory_bytes ? ` · ${formatBytes(status.memory_bytes)} RAM` : ''}
            </Text>
          </YStack>
        </XStack>

        <Button
          size="sm"
          variant="ghost"
          data-slot={`${dataSlot}-refresh`}
          aria-label="Refresh local node status"
          disabled={refreshing}
          onClick={() => void refresh(false)}
        >
          <RefreshCw size={14} aria-hidden />
          <Text fontSize="$1" color="$ink">
            {refreshing ? 'Refreshing' : 'Refresh'}
          </Text>
        </Button>
      </XStack>

      {/* Offline notice */}
      {!loading && !online ? (
        <YStack
          data-slot={`${dataSlot}-offline`}
          role="status"
          p="$3"
          rounded="$3"
          bg="$raised"
          borderWidth={1}
          borderColor="$edge"
          gap="$1"
        >
          <Text fontSize="$2" fontWeight="500" color="$ink">
            Local node offline
          </Text>
          <Text fontSize="$1" color="$soft">
            Start hanzod, luxd, or zood on {resolvedUrl} to share local models, runtimes, and co-validated networks across Web, Desktop, Dev, Bot, Team, and IDE.
          </Text>
        </YStack>
      ) : null}

      {/* Co-Validated Networks (Hanzo / Lux / Zoo) */}
      {chainGroups.length > 0 ? (
        <YStack gap="$1.5" data-slot={`${dataSlot}-chains`}>
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <Text fontSize="$1" fontWeight="600" color="$soft">
              {`Co-Validated Networks (${activeChain?.chain_count ?? activeChain?.chains.length ?? 0})`}
            </Text>
            {activeChain && activeChain.peers_expected > 0 ? (
              <Text fontSize="$1" color="$soft">
                {`${activeChain.peers_connected}/${activeChain.peers_expected} peers`}
              </Text>
            ) : null}
          </XStack>
          <XStack gap="$1.5" flexWrap="wrap">
            {chainGroups.map((group) => (
              <YStack
                key={group.brand}
                data-slot={`${dataSlot}-chain-group-${group.brand}`}
                gap="$0.5"
                px="$2.5"
                py="$1.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$raised"
              >
                <Text fontSize="$1" fontWeight="600" color="$ink">
                  {`${group.label} (${group.chains.length})`}
                </Text>
                <Text fontSize="$1" color="$soft">
                  {group.chains.map((c) => `${c.network} · ${c.chain_id}`).join(' / ')}
                </Text>
              </YStack>
            ))}
          </XStack>
        </YStack>
      ) : null}

      {/* Detected Runtimes */}
      <YStack gap="$1.5" data-slot={`${dataSlot}-runtimes`}>
        <Text fontSize="$1" fontWeight="600" color="$soft">
          Runtimes
        </Text>
        <XStack gap="$1.5" flexWrap="wrap">
          {displayRuntimes.map((rt) => (
            <XStack
              key={rt.id}
              data-slot={`${dataSlot}-runtime-${rt.id}`}
              data-running={rt.running ? 'true' : 'false'}
              items="center"
              gap="$1.5"
              px="$2.5"
              py="$1"
              rounded="$3"
              borderWidth={1}
              borderColor={rt.running ? 'var(--border-strong)' : '$edge'}
              bg={rt.running ? '$raised' : 'transparent'}
            >
              <Box
                width={6}
                height={6}
                rounded="$10"
                bg={rt.running ? '$ink' : '$edge'}
              />
              <Text fontSize="$1" fontWeight={rt.running ? '600' : '400'} color={rt.running ? '$ink' : '$soft'}>
                {rt.label}
              </Text>
              {rt.ports ? (
                <Text fontSize="$1" color="$soft">
                  {rt.ports}
                </Text>
              ) : null}
              {rt.running && rt.modelsCount > 0 ? (
                <Text fontSize="$1" color="$soft">
                  · {rt.modelsCount}
                </Text>
              ) : null}
            </XStack>
          ))}
        </XStack>
      </YStack>

      {/* Quick Pull Input (owner/repo) */}
      <YStack gap="$1.5" data-slot={`${dataSlot}-pull-form`}>
        <Text fontSize="$1" fontWeight="600" color="$soft">
          Quick Pull (shared across all Hanzo apps)
        </Text>
        <XStack gap="$2" items="center">
          <Input
            data-slot={`${dataSlot}-pull-input`}
            flex={1}
            value={pullInput}
            onChangeText={setPullInput}
            onChange={(e) => setPullInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void handlePull()
              }
            }}
            placeholder="owner/repo (e.g. mlx-community/Qwen3-8B-4bit)"
            aria-label="Model repository to pull"
          />
          <Button
            data-slot={`${dataSlot}-pull-submit`}
            size="sm"
            disabled={!pullInput.trim() || pullSubmitting}
            onClick={() => void handlePull()}
          >
            <Download size={14} aria-hidden />
            <Text fontSize="$1" fontWeight="500">
              {pullSubmitting ? 'Pulling' : 'Pull'}
            </Text>
          </Button>
        </XStack>
        {notice ? (
          <Text data-slot={`${dataSlot}-notice`} role="status" fontSize="$1" color="$soft">
            {notice}
          </Text>
        ) : null}
        {error ? (
          <Text data-slot={`${dataSlot}-error`} role="alert" fontSize="$1" color="var(--destructive)">
            {error}
          </Text>
        ) : null}
      </YStack>

      {/* Live Concurrent Download Queue */}
      {pulls.length > 0 ? (
        <YStack gap="$1.5" data-slot={`${dataSlot}-pulls`}>
          <XStack items="center" justify="space-between">
            <Text fontSize="$1" fontWeight="600" color="$soft">
              Downloads ({pulls.length})
            </Text>
          </XStack>
          <YStack gap="$1.5">
            {pulls.map((pull) => {
              const pct = pull.percent
              const active = pull.state === 'pulling' || pull.state === 'queued'
              return (
                <YStack
                  key={pull.repo}
                  data-slot={`${dataSlot}-pull-item`}
                  data-repo={pull.repo}
                  p="$2.5"
                  rounded="$3"
                  bg="$raised"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$1.5"
                >
                  <XStack items="center" justify="space-between" gap="$2">
                    <YStack minW={0} flex={1}>
                      <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                        {pull.repo}
                      </Text>
                      <Text fontSize="$1" color={pull.state === 'failed' ? 'var(--destructive)' : '$soft'}>
                        {pull.state === 'failed' && pull.error
                          ? pull.error
                          : pull.total > 0
                            ? `${formatBytes(pull.done)} / ${formatBytes(pull.total)}${pct !== null ? ` (${pct}%)` : ''}`
                            : pull.state}
                      </Text>
                    </YStack>
                    {active ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-slot={`${dataSlot}-pull-cancel`}
                        aria-label={`Cancel download ${pull.repo}`}
                        disabled={busyCancelRepo === pull.repo}
                        onClick={() => void handleCancelPull(pull.repo)}
                      >
                        <X size={13} aria-hidden />
                        <Text fontSize="$1">Cancel</Text>
                      </Button>
                    ) : null}
                  </XStack>
                  <XStack
                    height={4}
                    width="100%"
                    rounded="$10"
                    bg="$edge"
                    overflow="hidden"
                    role="progressbar"
                    aria-label={`Download progress for ${pull.repo}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct ?? undefined}
                  >
                    {pct !== null ? (
                      <YStack height={4} width={`${pct}%`} rounded="$10" bg="$ink" />
                    ) : null}
                  </XStack>
                </YStack>
              )
            })}
          </YStack>
        </YStack>
      ) : null}

      {/* Unified Zen 7 Local Private AI Catalog (4 Variants) */}
      <YStack gap="$1.5" data-slot={`${dataSlot}-zen7-catalog`}>
        <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
          <XStack items="center" gap="$1.5">
            <ShieldCheck size={13} aria-hidden />
            <Text fontSize="$1" fontWeight="600" color="$soft">
              Zen 7 Local Private AI ({zen7Entries.length})
            </Text>
          </XStack>
          <Text fontSize="$1" color="$soft">
            {accelerator.toUpperCase()}
            {hardwareMemoryBytes > 0 ? ` · ${formatBytes(hardwareMemoryBytes)} budget` : ''}
          </Text>
        </XStack>
        <YStack gap="$1.5">
          {zen7Entries.map((entry) => {
            const isRollingBack = busyRollbackId === entry.id
            const quantLabel = entry.recommendedQuant
              ? `${entry.recommendedQuant.quantization} · ${entry.recommendedQuant.format.toUpperCase()}`
              : `${entry.variant.defaultQuantization} (default)`
            return (
              <XStack
                key={entry.id}
                data-slot={`${dataSlot}-zen7-item`}
                data-variant-id={entry.id}
                data-release-stage={entry.releaseStage}
                data-authorized-only={entry.authorizedOnly ? 'true' : 'false'}
                data-locked={entry.locked ? 'true' : 'false'}
                items="center"
                justify="space-between"
                gap="$2"
                p="$2.5"
                rounded="$3"
                bg={entry.active ? '$raised' : 'transparent'}
                borderWidth={1}
                borderColor={entry.active ? 'var(--border-strong)' : '$edge'}
                flexWrap="wrap"
              >
                <YStack minW={0} flex={1} gap="$1">
                  <XStack items="center" gap="$1.5" flexWrap="wrap">
                    <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                      {entry.name}
                    </Text>
                    <Text fontSize="$1" color="$soft">
                      {entry.id}
                    </Text>
                    {entry.releaseStage === 'private-alpha' ? (
                      <Box
                        data-slot={`${dataSlot}-zen7-alpha-badge`}
                        px="$1.5"
                        py="$0.5"
                        rounded="$10"
                        borderWidth={1}
                        borderColor="var(--border-strong)"
                        bg="$raised"
                      >
                        <Text fontSize="$1" fontWeight="600" color="$ink">
                          Private Alpha · Kai/Nio
                        </Text>
                      </Box>
                    ) : null}
                    <Box px="$1.5" py="$0.5" rounded="$10" borderWidth={1} borderColor="$edge">
                      <Text fontSize="$1" color="$ink">
                        {quantLabel}
                      </Text>
                    </Box>
                  </XStack>
                  <XStack items="center" gap="$1" flexWrap="wrap">
                    {entry.badges.map((badge) => (
                      <Box
                        key={badge}
                        px="$1.5"
                        py="$0.5"
                        rounded="$2"
                        borderWidth={1}
                        borderColor="$edge"
                      >
                        <Text fontSize="$1" color="$soft">
                          {badge}
                        </Text>
                      </Box>
                    ))}
                  </XStack>
                </YStack>

                <XStack items="center" gap="$1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    data-slot={`${dataSlot}-zen7-pull`}
                    aria-label={entry.locked ? `${entry.name} requires Kai/Nio authorization` : `Pull ${entry.name}`}
                    disabled={entry.locked || pullSubmitting}
                    onClick={() => void handlePullZen7(entry)}
                  >
                    <Download size={12} aria-hidden />
                    <Text fontSize="$1">
                      {entry.locked ? 'Authorized Only' : entry.installed ? 'Upgrade' : 'Pull'}
                    </Text>
                  </Button>
                  {entry.installed || entry.active ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      data-slot={`${dataSlot}-zen7-rollback`}
                      aria-label={`Roll back ${entry.name}`}
                      disabled={isRollingBack || entry.locked}
                      onClick={() => void handleRollbackZen7(entry)}
                    >
                      <RotateCcw size={12} aria-hidden />
                      <Text fontSize="$1">{isRollingBack ? 'Rolling back' : 'Rollback'}</Text>
                    </Button>
                  ) : null}
                </XStack>
              </XStack>
            )
          })}
        </YStack>
      </YStack>

      {/* Discovered Local Models across all stores */}
      <YStack gap="$1.5" data-slot={`${dataSlot}-models`}>
        <XStack items="center" justify="space-between">
          <XStack items="center" gap="$1.5">
            <HardDrive size={13} aria-hidden />
            <Text fontSize="$1" fontWeight="600" color="$soft">
              Local Models ({models.length})
            </Text>
          </XStack>
        </XStack>

        {models.length === 0 ? (
          <Box p="$3" rounded="$3" borderWidth={1} borderColor="$edge">
            <Text fontSize="$1" color="$soft">
              {loading
                ? 'Scanning local model stores...'
                : 'No local models discovered yet. Pull a repository above to populate the shared store.'}
            </Text>
          </Box>
        ) : (
          <YStack gap="$1.5">
            {models.map((model) => {
              const isBusy = busyModelId === model.id
              const isSelected = selectedChatModel === model.id
              return (
                <XStack
                  key={`${model.store}:${model.id}`}
                  data-slot={`${dataSlot}-model-item`}
                  data-model-id={model.id}
                  data-loaded={model.loaded ? 'true' : 'false'}
                  items="center"
                  justify="space-between"
                  gap="$2"
                  p="$2.5"
                  rounded="$3"
                  bg={model.loaded ? '$raised' : 'transparent'}
                  borderWidth={1}
                  borderColor={model.loaded ? 'var(--border-strong)' : '$edge'}
                  flexWrap="wrap"
                >
                  <YStack minW={0} flex={1} gap="$0.5">
                    <XStack items="center" gap="$1.5" flexWrap="wrap">
                      <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                        {model.id}
                      </Text>
                      {model.loaded ? (
                        <Box px="$1.5" py="$0.5" rounded="$10" borderWidth={1} borderColor="var(--border-strong)">
                          <Text fontSize="$1" fontWeight="600" color="$ink">
                            Loaded
                          </Text>
                        </Box>
                      ) : null}
                    </XStack>
                    <Text fontSize="$1" color="$soft" numberOfLines={1}>
                      {[
                        storeLabel(model.store),
                        model.format.toUpperCase(),
                        model.quantization,
                        model.size_bytes > 0 ? formatBytes(model.size_bytes) : null,
                        model.runtime,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </YStack>

                  <XStack items="center" gap="$1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      data-slot={`${dataSlot}-model-load`}
                      aria-label={`${model.loaded ? 'Unload' : 'Load'} ${model.id}`}
                      disabled={isBusy}
                      onClick={() => void handleLoadToggle(model)}
                    >
                      {model.loaded ? <Square size={12} aria-hidden /> : <Play size={12} aria-hidden />}
                      <Text fontSize="$1">
                        {isBusy ? (model.loaded ? 'Unloading' : 'Loading') : model.loaded ? 'Unload' : 'Load'}
                      </Text>
                    </Button>
                    <Button
                      size="sm"
                      variant={isSelected ? 'primary' : 'ghost'}
                      data-slot={`${dataSlot}-model-chat`}
                      aria-label={`Use ${model.id} in chat`}
                      onClick={() => handleUseInChat(model)}
                    >
                      <MessageSquare size={12} aria-hidden />
                      <Text fontSize="$1">{isSelected ? 'In Chat' : 'Use in Chat'}</Text>
                    </Button>
                  </XStack>
                </XStack>
              )
            })}
          </YStack>
        )}
      </YStack>
    </YStack>
  )
}
