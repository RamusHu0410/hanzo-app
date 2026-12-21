'use client'

import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Switch, Text } from '@hanzo/ui'
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Lock,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Terminal,
  TriangleAlert,
} from 'lucide-react'
import {
  cancelWorkflowActivity,
  configureHanzodWorker,
  describeWorkflowActivity,
  dispatchResearchActivities,
} from './api'
import type {
  CloudLeaseInfo,
  HanzodWorkerState,
  LinkedMachine,
  WorkflowActivity,
} from './types'
import {
  filterJobs,
  formatQueueLabel,
  isCancelablePhase,
  JOB_STATUS_FILTERS,
  jobDiagnostics,
  phase,
  span,
  validateDispatchTargets,
  workerThreshold,
  type JobStatusFilter,
} from './queue'

const BACKEND_CHOICES = ['ANY', 'CUDA', 'METAL', 'ROCM', 'CPU'] as const
type BackendChoice = (typeof BACKEND_CHOICES)[number]

function shortStatus(raw: string): string {
  return raw.replace(/^ACTIVITY_TASK_STATE_/, '') || 'UNKNOWN'
}

export function MachinesTab({
  machines,
  leases,
  localWorker,
  activities,
  onWorkerUpdated,
  onActivityUpdated,
}: {
  machines: readonly LinkedMachine[]
  leases: readonly CloudLeaseInfo[]
  localWorker: HanzodWorkerState | null
  activities: readonly WorkflowActivity[]
  onWorkerUpdated: (w: HanzodWorkerState) => void
  onActivityUpdated: (act: WorkflowActivity) => void
}) {
  const { t } = useI18n()

  // Local hanzod worker configuration controls
  const [workerIdleOnly, setWorkerIdleOnly] = useState(localWorker?.when_idle_only ?? true)
  const [workerTargetedOnly, setWorkerTargetedOnly] = useState(localWorker?.targeted_only ?? false)
  const [workerMaxGpuPct, setWorkerMaxGpuPct] = useState(String(localWorker?.max_gpu_util_pct ?? 5))
  const [workerEnabled, setWorkerEnabled] = useState(localWorker?.enabled ?? true)

  useEffect(() => {
    if (localWorker) {
      setWorkerIdleOnly(localWorker.when_idle_only)
      setWorkerTargetedOnly(localWorker.targeted_only)
      setWorkerMaxGpuPct(String(localWorker.max_gpu_util_pct))
      setWorkerEnabled(localWorker.enabled)
    }
  }, [localWorker])

  // Dispatch Control state (zero fake/hardcoded benchmark or command defaults)
  const [selectedTargets, setSelectedTargets] = useState<string[]>(['any'])
  const [customTargetInput, setCustomTargetInput] = useState('any')
  const [activityType, setActivityType] = useState<'research.bench' | 'research.tick' | 'hanzod.run'>('research.bench')
  const deviceJob = activityType === 'hanzod.run'
  const [memory, setMemory] = useState('4')
  const [disk, setDisk] = useState('0')
  const [studyId, setStudyId] = useState('')
  const [hypothesisId, setHypothesisId] = useState('')
  const [benchmark, setBenchmark] = useState('')
  const [command, setCommand] = useState('')
  const [whenIdleOnly, setWhenIdleOnly] = useState(true)
  const [requiredBackend, setRequiredBackend] = useState<BackendChoice>('ANY')
  const [maxSeconds, setMaxSeconds] = useState('900')

  // Inspector filters & state
  const [inspectedJobId, setInspectedJobId] = useState<string | null>(null)
  const [activityFilter, setActivityFilter] = useState<JobStatusFilter>('all')
  const [activityQuery, setActivityQuery] = useState('')
  const [showRawDiagnostic, setShowRawDiagnostic] = useState(false)
  const [showRawPayload, setShowRawPayload] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const now = Date.now()

  const runningByHost = useMemo(() => {
    const map = new Map<string, WorkflowActivity>()
    for (const act of activities) {
      if (phase(act) !== 'running') continue
      if (act.workerIdentity) map.set(act.workerIdentity.toLowerCase(), act)
    }
    return map
  }, [activities])

  const filteredActivityDiags = useMemo(
    () => filterJobs(activities, { status: activityFilter, query: activityQuery, now }),
    [activities, activityFilter, activityQuery, now],
  )

  const activityById = useMemo(() => {
    const map = new Map<string, WorkflowActivity>()
    for (const act of activities) map.set(`${act.activityId}:${act.runId}`, act)
    return map
  }, [activities])

  const statusCounts = useMemo(() => {
    const counts: Record<JobStatusFilter, number> = {
      all: activities.length,
      running: 0,
      queued: 0,
      deferred: 0,
      failed: 0,
      completed: 0,
    }
    for (const act of activities) {
      const p = phase(act)
      if (p !== 'other') counts[p]++
    }
    return counts
  }, [activities])

  const toggleMachineTarget = (id: string) => {
    if (deviceJob) {
      setSelectedTargets([id])
      setCustomTargetInput(id)
      return
    }
    if (id === 'any') {
      setSelectedTargets(['any'])
      setCustomTargetInput('any')
      return
    }
    const withoutAny = selectedTargets.filter((x) => x !== 'any')
    const next = withoutAny.includes(id)
      ? withoutAny.filter((x) => x !== id)
      : [...withoutAny, id]
    const resolved = next.length > 0 ? next : ['any']
    setSelectedTargets(resolved)
    setCustomTargetInput(resolved.join(','))
  }

  const handleSaveWorkerConfig = async () => {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const threshold = workerThreshold(workerMaxGpuPct)
      if (threshold == null) throw new Error(t('Enter a GPU idle threshold between 1 and 100.'))
      const updated = await configureHanzodWorker({
        enabled: workerEnabled,
        when_idle_only: workerIdleOnly,
        targeted_only: workerTargetedOnly,
        max_gpu_util_pct: threshold,
      })
      onWorkerUpdated(updated)
      setNotice(
        `Updated local hanzod worker (${updated.worker_id}): when_idle_only=${updated.when_idle_only}, max_gpu_util_pct=${updated.max_gpu_util_pct}%`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleDispatch = async () => {
    const trimmedCommand = command.trim()
    if (!trimmedCommand) {
      setError(t('Enter a POSIX sh command to dispatch.'))
      return
    }
    const rawTargets = customTargetInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const targetCheck = validateDispatchTargets(
      rawTargets.length > 0 ? rawTargets : selectedTargets,
      machines,
      deviceJob,
    )
    if ('error' in targetCheck) {
      setError(t(targetCheck.error))
      return
    }

    const parsedMem = memory.trim() === '' ? null : Number(memory)
    if (parsedMem !== null && (!Number.isFinite(parsedMem) || parsedMem < 0)) {
      setError(t('Enter a valid memory requirement in GiB.'))
      return
    }
    if (deviceJob && (!Number.isSafeInteger(parsedMem) || (parsedMem ?? 0) < 1)) {
      setError(t('Enter a whole-number memory requirement of at least 1 GiB.'))
      return
    }
    const parsedDisk = Number(disk)
    if (deviceJob && (!disk.trim() || !Number.isSafeInteger(parsedDisk) || parsedDisk < 0)) {
      setError(t('Enter a non-negative whole-number disk requirement in GiB.'))
      return
    }
    const parsedBudget = Number(maxSeconds)
    if (!Number.isFinite(parsedBudget) || parsedBudget < 30) {
      setError(t('Enter a compute budget of at least 30 seconds.'))
      return
    }

    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const extraInput: Record<string, unknown> = {}
      if (!deviceJob && parsedMem && parsedMem > 0) extraInput.min_memory_gb = parsedMem
      if (studyId.trim()) extraInput.study_id = studyId.trim()

      const dispatched = await dispatchResearchActivities({
        targets: targetCheck.targets,
        deviceResources: deviceJob ? { memoryGiB: parsedMem!, diskGiB: parsedDisk } : undefined,
        activityType,
        benchmark: benchmark.trim() || undefined,
        study: studyId.trim() || undefined,
        hypothesisId: hypothesisId.trim() || undefined,
        command: trimmedCommand,
        whenIdleOnly,
        requiredBackend: requiredBackend !== 'ANY' ? requiredBackend : undefined,
        maxComputeSeconds: Math.floor(parsedBudget),
        extraInput: Object.keys(extraInput).length > 0 ? extraInput : undefined,
      })
      for (const act of dispatched) onActivityUpdated(act)
      if (dispatched[0]) setInspectedJobId(dispatched[0].activityId)
      setNotice(
        `Dispatched ${dispatched.length} job(s) (${dispatched.map((d) => `${d.activityId} → ${formatQueueLabel(d.taskQueue)}`).join(', ')})`,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const handleRefreshJob = async (act: WorkflowActivity) => {
    setError(null)
    try {
      const snap = await describeWorkflowActivity(act.activityId, act.runId)
      onActivityUpdated(snap)
      setInspectedJobId(snap.activityId)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const handleCancelJob = async (act: WorkflowActivity) => {
    setBusy(true)
    setError(null)
    try {
      const snap = await cancelWorkflowActivity(act.activityId, act.runId, 'Canceled from Science Machines')
      onActivityUpdated(snap)
      setNotice(`Canceled activity ${act.activityId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const inspectedJob = activities.find((a) => a.activityId === inspectedJobId) ?? activities[0] ?? null
  const inspectedDiag = inspectedJob ? jobDiagnostics(inspectedJob, now, t) : null

  useEffect(() => {
    setShowRawDiagnostic(false)
    setShowRawPayload(false)
    setCopiedCmd(false)
  }, [inspectedJob?.activityId])

  const handleCopyInspectedCommand = () => {
    if (!inspectedDiag?.command) return
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(inspectedDiag.command).then(() => {
        setCopiedCmd(true)
        setTimeout(() => setCopiedCmd(false), 1600)
      }).catch(() => {})
    }
  }

  const filterLabels: Record<JobStatusFilter, string> = {
    all: t('All'),
    running: t('Running'),
    queued: t('Queued'),
    deferred: t('Waiting / Blocked'),
    failed: t('Failed'),
    completed: t('Completed'),
  }

  return (
    <YStack data-slot="science-machines" gap="$5">
      {error ? (
        <XStack p="$3" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$bad" items="center" gap="$2">
          <ShieldAlert size={15} aria-hidden />
          <Text fontSize="$2" color="$bad" flex={1} minW={0}>
            {error}
          </Text>
        </XStack>
      ) : null}

      {notice ? (
        <XStack p="$3" rounded="$3" bg="$raised" borderWidth={1} borderColor="$edge" items="center" gap="$2" data-slot="machines-notice">
          <CheckCircle2 size={15} aria-hidden />
          <Text fontSize="$2" color="$ink" flex={1} minW={0}>
            {notice}
          </Text>
        </XStack>
      ) : null}

      {/* Desktop Local hanzod Worker Controls */}
      {localWorker ? (
        <YStack
          data-slot="local-hanzod-worker-controls"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="var(--border-strong)"
          bg="$panel"
          gap="$3"
        >
          <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
            <XStack items="center" gap="$2" flex={1} minW={200}>
              <SlidersHorizontal size={16} aria-hidden />
              <YStack flex={1} minW={0}>
                <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1}>
                  {t('This Machine · Local hanzod Worker')} ({localWorker.worker_id})
                </Text>
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                  linked={String(localWorker.linked)} · sse={String(localWorker.sse_connected)} · queues={localWorker.queues.join(', ') || '—'}
                  {localWorker.gpu_util_pct != null ? ` · gpu_util=${localWorker.gpu_util_pct.toFixed(1)}%` : ''}
                </Text>
              </YStack>
            </XStack>
            <XStack px="$2.5" py="$1" rounded="$3" bg={localWorker.busy ? '$hover' : '$raised'} items="center" gap="$1.5">
              <XStack width={7} height={7} rounded="$10" bg={localWorker.busy ? '$ink' : '$good'} aria-hidden />
              <Text fontSize="$1" fontWeight="600" color="$ink" fontFamily="$mono">
                {localWorker.busy ? `BUSY (${localWorker.busy_reason || 'active'})` : 'IDLE · READY'}
              </Text>
            </XStack>
          </XStack>

          <XStack gap="$4" flexWrap="wrap" items="center">
            <XStack items="center" gap="$2">
              <Switch
                data-slot="worker-enabled-switch"
                checked={workerEnabled}
                onCheckedChange={setWorkerEnabled}
              />
              <Text fontSize="$2" color="$ink">
                {t('Worker enabled')}
              </Text>
            </XStack>
            <XStack items="center" gap="$2">
              <Switch
                data-slot="worker-idle-only-switch"
                checked={workerIdleOnly}
                onCheckedChange={setWorkerIdleOnly}
              />
              <Text fontSize="$2" color="$ink">
                {t('when_idle_only')}
              </Text>
            </XStack>
            <XStack items="center" gap="$2">
              <Switch
                data-slot="worker-targeted-only-switch"
                checked={workerTargetedOnly}
                onCheckedChange={setWorkerTargetedOnly}
              />
              <Text fontSize="$2" color="$ink">
                {t('Targeted queue only')}
              </Text>
            </XStack>
            <XStack items="center" gap="$2">
              <Text fontSize="$1" color="$quiet">
                {t('GPU idle threshold (%)')}
              </Text>
              <YStack width={84}>
                <Input
                  data-slot="worker-max-gpu-input"
                  value={workerMaxGpuPct}
                  onChangeText={setWorkerMaxGpuPct}
                />
              </YStack>
            </XStack>
            <Button
              size="sm"
              variant="outline"
              data-slot="worker-save-btn"
              disabled={busy}
              onPress={() => void handleSaveWorkerConfig()}
            >
              {t('Apply Worker Policy')}
            </Button>
          </XStack>
        </YStack>
      ) : null}

      {/* Linked Fleet & Compute Workers */}
      <YStack gap="$3">
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            <Server size={16} aria-hidden />
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Linked Fleet & Compute Nodes')} ({machines.length})
            </Text>
          </XStack>
          <Text fontSize="$1" color="$quiet" fontFamily="$mono">
            /v1/fleet/workers
          </Text>
        </XStack>

        {machines.length === 0 ? (
          <YStack p="$5" rounded="$4" borderWidth={1} borderColor="$edge" bg="$sunken" items="center" gap="$1">
            <Text fontSize="$2" color="$quiet">
              {t('No linked machines registered in this org yet. Run `hanzo link` or start Hanzo Desktop (`hanzod`) to link GPU nodes.')}
            </Text>
          </YStack>
        ) : (
          <XStack gap="$3" flexWrap="wrap">
            {machines.map((m) => {
              const isSelected = selectedTargets.includes(m.id)
              const activeJob =
                runningByHost.get(m.id.toLowerCase()) ??
                runningByHost.get(m.hostname.toLowerCase()) ??
                null
              const statusDot = !m.online ? '$bad' : m.busy || activeJob ? '$ink' : '$good'
              const platformLabel = [m.os, m.arch].filter(Boolean).join('/')
              return (
                <YStack
                  key={m.id}
                  data-slot={`machine-card-${m.id}`}
                  flex={1}
                  minW={0}
                  flexBasis={290}
                  maxW="100%"
                  p="$4"
                  rounded="$4"
                  borderWidth={1}
                  borderColor={isSelected ? 'var(--border-strong)' : '$edge'}
                  bg={isSelected ? '$raised' : '$panel'}
                  gap="$2.5"
                >
                  <XStack items="center" justify="space-between" gap="$2">
                    <XStack items="center" gap="$2" flex={1} minW={0}>
                      <XStack width={8} height={8} rounded="$10" bg={statusDot} shrink={0} aria-hidden />
                      <Cpu size={14} aria-hidden />
                      <Text fontSize="$3" fontWeight="600" color="$ink" fontFamily="$mono" numberOfLines={1}>
                        {m.id}
                      </Text>
                      {m.is_local_hanzod ? (
                        <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$hover" shrink={0}>
                          <Text fontSize="$1" fontFamily="$mono" color="$ink">
                            local
                          </Text>
                        </XStack>
                      ) : null}
                    </XStack>
                    <XStack px="$2" py="$0.5" rounded="$xs" bg={m.online ? '$raised' : '$hover'} shrink={0}>
                      <Text fontSize="$1" fontWeight="600" color={m.online ? '$ink' : '$bad'} fontFamily="$mono">
                        {m.online ? (m.busy || activeJob ? 'ONLINE · BUSY' : 'ONLINE · IDLE') : 'OFFLINE'}
                      </Text>
                    </XStack>
                  </XStack>

                  <Text fontSize="$1" color="$soft" fontFamily="$mono">
                    {m.hostname}
                    {platformLabel ? ` · ${platformLabel}` : ''}
                    {m.cpus > 0 ? ` · ${m.cpus} CPU` : ''}
                    {m.memory_gb > 0 ? ` · ${m.memory_gb} GiB` : ''}
                  </Text>

                  {m.gpus.length > 0 ? (
                    <YStack gap="$0.5">
                      {m.gpus.map((g, gi) => (
                        <Text key={`${g.name}-${gi}`} fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                          {g.name}
                          {g.arch ? ` (${g.arch})` : ''}
                          {g.memoryTotal ? ` · ${g.memoryTotal}` : ''}
                        </Text>
                      ))}
                    </YStack>
                  ) : (
                    <Text fontSize="$1" color="$quiet">
                      {m.capacity || t('No accelerator reported')}
                    </Text>
                  )}

                  <XStack gap="$1.5" flexWrap="wrap">
                    {m.backends.map((b) => (
                      <XStack key={b} px="$1.5" py="$0.5" rounded="$xs" bg="$hover">
                        <Text fontSize="$1" fontFamily="$mono" color="$ink">
                          {b}
                        </Text>
                      </XStack>
                    ))}
                    {m.capabilities.map((cap) => (
                      <XStack key={cap} px="$1.5" py="$0.5" rounded="$xs" bg="$sunken">
                        <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                          {cap}
                        </Text>
                      </XStack>
                    ))}
                  </XStack>

                  {activeJob ? (
                    <XStack items="center" justify="space-between" gap="$2" p="$2" rounded="$2" bg="$raised">
                      <Text fontSize="$1" color="$ink" fontFamily="$mono" numberOfLines={1} flex={1}>
                        {t('Active')}: {activeJob.activityId}
                      </Text>
                      {activeJob.startedTime && Number.isFinite(Date.parse(activeJob.startedTime)) ? (
                        <Text fontSize="$1" color="$quiet" fontFamily="$mono" shrink={0}>
                          {span(Math.max(0, now - Date.parse(activeJob.startedTime)))}
                        </Text>
                      ) : null}
                    </XStack>
                  ) : null}

                  {m.busy || m.busy_reason ? (
                    <Text fontSize="$1" color="$soft" fontFamily="$mono" data-slot={`machine-busy-${m.id}`}>
                      busy_reason: {m.busy_reason || 'active_workload'}
                    </Text>
                  ) : null}

                  {m.active_lease ? (
                    <XStack items="center" gap="$1.5" p="$2" rounded="$2" bg="$hover">
                      <Lock size={12} aria-hidden />
                      <Text fontSize="$1" color="$soft" fontFamily="$mono" numberOfLines={1}>
                        lease {m.active_lease.campaign}/{m.active_lease.opportunity_id} (fence #{m.active_lease.fencing_token})
                      </Text>
                    </XStack>
                  ) : null}

                  <XStack items="center" justify="space-between" gap="$2" pt="$1" borderTopWidth={1} borderColor="$edge">
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono" numberOfLines={1} flex={1}>
                      {m.task_queue}
                    </Text>
                    <Button
                      size="sm"
                      variant="outline"
                      bg={isSelected ? '$raised' : 'transparent'}
                      borderColor={isSelected ? 'var(--border-strong)' : '$edge'}
                      aria-pressed={isSelected}
                      data-slot={`select-machine-${m.id}`}
                      onPress={() => toggleMachineTarget(m.id)}
                    >
                      {isSelected ? t('Targeted') : t('Target')}
                    </Button>
                  </XStack>
                </YStack>
              )
            })}
          </XStack>
        )}
      </YStack>

      {/* Active Cloud Leases Summary */}
      {leases.length > 0 ? (
        <YStack p="$3.5" rounded="$4" borderWidth={1} borderColor="$edge" gap="$2">
          <XStack items="center" gap="$2">
            <Lock size={14} aria-hidden />
            <Text fontSize="$2" fontWeight="600" color="$ink">
              {t('Active Cross-Machine Fencing Leases')}
            </Text>
          </XStack>
          {leases.map((ls) => (
            <XStack key={ls.uri} justify="space-between" flexWrap="wrap" gap="$2">
              <Text fontSize="$1" color="$soft" fontFamily="$mono">
                {ls.uri} · holder={ls.owner_worker_id} ({ls.host})
              </Text>
              <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                fencing_token=#{ls.fencing_token} · state={ls.state}
              </Text>
            </XStack>
          ))}
        </YStack>
      ) : null}

      {/* Dispatch Control */}
      <YStack
        data-slot="multi-machine-dispatch"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3.5"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <XStack items="center" gap="$2">
            <Terminal size={16} aria-hidden />
            <YStack>
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Dispatch Research Job')}
              </Text>
              <Text fontSize="$1" color="$quiet">
                {t('Route to the shared runs queue or target specific online fleet workers.')}
              </Text>
            </YStack>
          </XStack>
          <XStack gap="$1.5" flexWrap="wrap">
            {(['research.bench', 'research.tick', 'hanzod.run'] as const).map((tp) => (
              <Button
                key={tp}
                size="sm"
                variant={activityType === tp ? 'outline' : 'ghost'}
                bg={activityType === tp ? '$raised' : 'transparent'}
                aria-pressed={activityType === tp}
                onPress={() => setActivityType(tp)}
              >
                {tp}
              </Button>
            ))}
          </XStack>
        </XStack>

        <XStack gap="$1.5" flexWrap="wrap" items="center">
          <Text fontSize="$1" color="$quiet">{t('Targets:')}</Text>
          <XStack
            render="button"
            data-slot="target-chip-any"
            onClick={() => toggleMachineTarget('any')}
            px="$2.5"
            py="$1"
            rounded="$3"
            borderWidth={1}
            borderColor={selectedTargets.includes('any') ? 'var(--border-strong)' : '$edge'}
            bg={selectedTargets.includes('any') ? '$raised' : 'transparent'}
            cursor="pointer"
          >
            <Text fontSize="$1" fontFamily="$mono" color="$ink">
              any (runs)
            </Text>
          </XStack>
          {machines.map((m) => (
            <XStack
              key={m.id}
              render="button"
              data-slot={`target-chip-${m.id}`}
              onClick={() => toggleMachineTarget(m.id)}
              px="$2.5"
              py="$1"
              rounded="$3"
              borderWidth={1}
              borderColor={selectedTargets.includes(m.id) ? 'var(--border-strong)' : '$edge'}
              bg={selectedTargets.includes(m.id) ? '$raised' : 'transparent'}
              cursor="pointer"
              items="center"
              gap="$1.5"
            >
              <XStack width={6} height={6} rounded="$10" bg={m.online ? (m.busy ? '$ink' : '$good') : '$bad'} aria-hidden />
              <Text fontSize="$1" fontFamily="$mono" color={m.online ? '$ink' : '$quiet'}>
                {m.id}{m.online ? '' : ` (${t('offline')})`}
              </Text>
            </XStack>
          ))}
        </XStack>

        <XStack gap="$1.5" flexWrap="wrap" items="center">
          <Text fontSize="$1" color="$quiet">{t('Backend:')}</Text>
          {BACKEND_CHOICES.map((b) => {
            const active = requiredBackend === b
            return (
              <Button
                key={b}
                size="sm"
                variant={active ? 'outline' : 'ghost'}
                bg={active ? '$raised' : 'transparent'}
                aria-pressed={active}
                data-slot={`backend-choice-${b.toLowerCase()}`}
                onPress={() => setRequiredBackend(b)}
              >
                <Text fontSize="$1" fontFamily="$mono" color={active ? '$ink' : '$soft'}>
                  {b}
                </Text>
              </Button>
            )
          })}
        </XStack>

        <XStack gap="$2.5" flexWrap="wrap">
          <YStack gap="$1" flex={1} flexBasis={200} minW={160}>
            <Text fontSize="$1" color="$quiet">{t('Target queue / host(s)')}</Text>
            <Input
              data-slot="dispatch-targets-input"
              placeholder={t('any or comma-separated online worker IDs')}
              value={customTargetInput}
              onChangeText={(value: string) => {
                setCustomTargetInput(value)
                setSelectedTargets(value.split(',').map((x) => x.trim()).filter(Boolean))
              }}
            />
          </YStack>
          <YStack gap="$1" width={130}>
            <Text fontSize="$1" color="$quiet">{t('Memory (GiB)')}</Text>
            <Input
              aria-label="Memory (GiB)"
              value={memory}
              onChangeText={setMemory}
            />
          </YStack>
          {deviceJob ? (
            <YStack gap="$1" width={130}>
              <Text fontSize="$1" color="$quiet">{t('Free disk (GiB)')}</Text>
              <Input
                aria-label="Free disk (GiB)"
                value={disk}
                onChangeText={setDisk}
              />
            </YStack>
          ) : null}
          <YStack gap="$1" width={140}>
            <Text fontSize="$1" color="$quiet">{t('Budget (s)')}</Text>
            <Input
              aria-label={t('Compute budget (seconds)')}
              placeholder="900"
              value={maxSeconds}
              onChangeText={setMaxSeconds}
            />
          </YStack>
        </XStack>

        <XStack gap="$2.5" flexWrap="wrap">
          <YStack gap="$1" flex={1} flexBasis={170} minW={150}>
            <Text fontSize="$1" color="$quiet">{t('Study ID (optional)')}</Text>
            <Input
              data-slot="dispatch-study-input"
              placeholder={t('Optional study identifier')}
              value={studyId}
              onChangeText={setStudyId}
            />
          </YStack>
          <YStack gap="$1" flex={1} flexBasis={170} minW={150}>
            <Text fontSize="$1" color="$quiet">{t('Hypothesis ID (optional)')}</Text>
            <Input
              data-slot="dispatch-hypothesis-input"
              placeholder={t('Optional hypothesis ID')}
              value={hypothesisId}
              onChangeText={setHypothesisId}
            />
          </YStack>
          <YStack gap="$1" flex={1} flexBasis={170} minW={150}>
            <Text fontSize="$1" color="$quiet">{t('Benchmark (optional)')}</Text>
            <Input
              data-slot="dispatch-benchmark-input"
              placeholder={t('Optional benchmark slug')}
              value={benchmark}
              onChangeText={setBenchmark}
            />
          </YStack>
        </XStack>

        <YStack gap="$1">
          <Text fontSize="$1" color="$quiet">
            {deviceJob
              ? t('POSIX sh command executed in the target worker workspace. Print HANZO_RESULT: <json> to record a structured result. Never include credentials.')
              : t('POSIX sh command (avoid bash-only arrays/[[ ]]; never embed credentials).')}
          </Text>
          <Input
            data-slot="dispatch-command-input"
            placeholder={t('Enter POSIX sh command to execute…')}
            value={command}
            onChangeText={setCommand}
          />
        </YStack>

        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$3">
          <XStack items="center" gap="$2.5">
            <Switch
              data-slot="dispatch-idle-only-switch"
              checked={whenIdleOnly}
              onCheckedChange={setWhenIdleOnly}
            />
            <Text fontSize="$2" color="$ink">
              {whenIdleOnly
                ? t('when_idle_only = true (defer & retry when machine is busy)')
                : t('Allow concurrent work if the worker permits it')}
            </Text>
          </XStack>
          <Button
            size="sm"
            variant="outline"
            data-slot="dispatch-submit-btn"
            disabled={busy}
            onPress={() => void handleDispatch()}
          >
            <Play size={14} aria-hidden />
            {deviceJob ? t('Queue device job') : t('Dispatch job')}
          </Button>
        </XStack>
      </YStack>

      {/* Dispatched Jobs & Live Output Inspector */}
      <YStack
        data-slot="dispatched-jobs-inspector"
        p="$4"
        rounded="$4"
        borderWidth={1}
        borderColor="$edge"
        bg="$panel"
        gap="$3"
      >
        <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Dispatched Machine Activities & Live Results')} ({activities.length})
          </Text>
          {activities.length > 0 ? (
            <XStack items="center" gap="$1.5" flex={1} flexBasis={220} minW={180} maxW={320}>
              <Search size={14} aria-hidden />
              <YStack flex={1} minW={0}>
                <Input
                  aria-label={t('Filter activities')}
                  placeholder={t('Search ID, study, command, host…')}
                  value={activityQuery}
                  onChangeText={setActivityQuery}
                />
              </YStack>
            </XStack>
          ) : null}
        </XStack>

        {activities.length > 0 ? (
          <XStack gap="$1.5" flexWrap="wrap">
            {JOB_STATUS_FILTERS.map((key) => {
              const active = activityFilter === key
              return (
                <Button
                  key={key}
                  size="sm"
                  variant={active ? 'outline' : 'ghost'}
                  bg={active ? '$raised' : 'transparent'}
                  aria-pressed={active}
                  onPress={() => setActivityFilter(key)}
                >
                  <Text fontSize="$1" fontWeight={active ? '600' : '400'} color={active ? '$ink' : '$soft'}>
                    {filterLabels[key]}
                  </Text>
                  <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                    {statusCounts[key]}
                  </Text>
                </Button>
              )
            })}
          </XStack>
        ) : null}

        {activities.length === 0 ? (
          <YStack p="$4" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge">
            <Text fontSize="$2" color="$quiet">
              {t('No activities in runs yet.')}
            </Text>
          </YStack>
        ) : filteredActivityDiags.length === 0 ? (
          <XStack p="$3" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge" items="center" justify="space-between" gap="$2">
            <Text fontSize="$2" color="$quiet">
              {t('No activities match the current filter.')}
            </Text>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => {
                setActivityFilter('all')
                setActivityQuery('')
              }}
            >
              {t('Clear filters')}
            </Button>
          </XStack>
        ) : (
          <XStack gap="$4" flexWrap="wrap" items="flex-start">
            <YStack flex={1} minW={0} flexBasis={280} maxW="100%" gap="$2">
              {filteredActivityDiags.slice(0, 20).map((diag) => {
                const act = activityById.get(`${diag.activityId}:${diag.runId}`)
                if (!act) return null
                const active = isCancelablePhase(diag.phase)
                const selected = inspectedJob?.activityId === act.activityId
                const dot = diag.phase === 'running' ? '$good' : diag.phase === 'failed' ? '$bad' : diag.phase === 'queued' ? '$ink' : '$soft'
                return (
                  <YStack
                    key={`${act.activityId}-${act.runId}`}
                    render="button"
                    onClick={() => setInspectedJobId(act.activityId)}
                    p="$3"
                    rounded="$3"
                    borderWidth={1}
                    borderColor={selected ? 'var(--border-strong)' : '$edge'}
                    bg={selected ? '$raised' : 'transparent'}
                    hoverStyle={{ bg: selected ? '$raised' : '$hover' }}
                    gap="$1.5"
                    items="stretch"
                    cursor="pointer"
                  >
                    <XStack width="100%" items="center" justify="space-between" gap="$2">
                      <XStack items="center" gap="$1.5" flex={1} minW={0}>
                        <XStack width={7} height={7} rounded="$10" bg={dot} shrink={0} aria-hidden />
                        <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono" numberOfLines={1}>
                          {act.activityId}
                        </Text>
                      </XStack>
                      <Text fontSize="$1" fontWeight="600" color={diag.phase === 'failed' ? '$bad' : '$ink'} fontFamily="$mono">
                        {shortStatus(act.status)}
                      </Text>
                    </XStack>
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                      {formatQueueLabel(act.taskQueue)} · {act.activityType} · #{act.attempt}
                      {diag.backend ? ` · ${diag.backend}` : ''}
                      {diag.ageMs != null ? ` · ${span(diag.ageMs)}` : ''}
                    </Text>
                    {diag.banner ? (
                      <Text fontSize="$1" color={diag.banner.tone === 'bad' ? '$bad' : '$soft'} numberOfLines={2}>
                        {diag.banner.summary}
                      </Text>
                    ) : null}
                    <XStack gap="$1.5" pt="$1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onPress={() => void handleRefreshJob(act)}
                      >
                        <RefreshCw size={12} aria-hidden />
                        {t('Refresh')}
                      </Button>
                      {active ? (
                        <Button
                          size="sm"
                          variant="outline"
                          data-slot={`cancel-job-${act.activityId}`}
                          disabled={busy}
                          onPress={() => void handleCancelJob(act)}
                        >
                          <Square size={12} aria-hidden />
                          {t('Cancel')}
                        </Button>
                      ) : null}
                    </XStack>
                  </YStack>
                )
              })}
            </YStack>

            {inspectedJob && inspectedDiag ? (
              <YStack
                data-slot="job-output-panel"
                flex={1}
                minW={0}
                flexBasis={320}
                maxW="100%"
                p="$3.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$sunken"
                gap="$2.5"
              >
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono">
                    {inspectedJob.activityId}
                  </Text>
                  <Text fontSize="$1" fontWeight="600" color={inspectedDiag.phase === 'failed' ? '$bad' : '$ink'} fontFamily="$mono">
                    {shortStatus(inspectedJob.status)}
                  </Text>
                </XStack>

                <Text fontSize="$1" color="$soft" fontFamily="$mono">
                  queue={formatQueueLabel(inspectedJob.taskQueue)}
                  {inspectedJob.workerIdentity ? ` · worker=${inspectedJob.workerIdentity}` : ''}
                  {inspectedDiag.backend ? ` · backend=${inspectedDiag.backend}` : ''}
                  {inspectedDiag.ageMs != null ? ` · ${span(inspectedDiag.ageMs)}` : ''}
                </Text>

                <XStack gap="$3" flexWrap="wrap">
                  {inspectedDiag.studyId ? (
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">study={inspectedDiag.studyId}</Text>
                  ) : null}
                  {inspectedDiag.hypothesisId ? (
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">hypothesis={inspectedDiag.hypothesisId}</Text>
                  ) : null}
                  {inspectedDiag.minMemoryGb != null ? (
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">min_mem={inspectedDiag.minMemoryGb}GiB</Text>
                  ) : null}
                  {inspectedDiag.maxComputeSeconds != null ? (
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">budget={inspectedDiag.maxComputeSeconds}s</Text>
                  ) : null}
                </XStack>

                {inspectedDiag.banner ? (
                  <YStack p="$2.5" rounded="$2" bg="$panel" borderWidth={1} borderColor={inspectedDiag.banner.tone === 'bad' ? '$bad' : '$edge'} gap="$1.5">
                    <XStack items="flex-start" justify="space-between" gap="$2">
                      <XStack items="flex-start" gap="$1.5" flex={1} minW={0}>
                        <XStack pt="$0.5" shrink={0}>
                          <TriangleAlert size={13} aria-hidden />
                        </XStack>
                        <Text fontSize="$1" color={inspectedDiag.banner.tone === 'bad' ? '$bad' : '$ink'} flex={1} minW={0}>
                          {inspectedDiag.banner.summary}
                        </Text>
                      </XStack>
                      {inspectedDiag.banner.rawDetail ? (
                        <Button size="sm" variant="ghost" onPress={() => setShowRawDiagnostic((v) => !v)}>
                          {showRawDiagnostic ? t('Hide detail') : t('Full detail')}
                        </Button>
                      ) : null}
                    </XStack>
                    {showRawDiagnostic && inspectedDiag.banner.rawDetail ? (
                      <YStack p="$2" rounded="$xs" bg="$hover" maxH={160} overflowY="auto">
                        <Text fontSize="$1" color="$soft" fontFamily="$mono">
                          {inspectedDiag.banner.rawDetail}
                        </Text>
                      </YStack>
                    ) : null}
                  </YStack>
                ) : null}

                {inspectedDiag.command ? (
                  <YStack gap="$1">
                    <XStack items="center" justify="space-between" gap="$2">
                      <Text fontSize="$1" color="$quiet" fontFamily="$mono">command</Text>
                      <Button size="sm" variant="ghost" onPress={handleCopyInspectedCommand}>
                        {copiedCmd ? <Check size={12} aria-hidden /> : <Copy size={12} aria-hidden />}
                        {copiedCmd ? t('Copied') : t('Copy')}
                      </Button>
                    </XStack>
                    <YStack p="$2.5" rounded="$2" bg="$hover" maxH={120} overflowY="auto">
                      <Text fontSize="$1" color="$ink" fontFamily="$mono">
                        {inspectedDiag.command}
                      </Text>
                    </YStack>
                  </YStack>
                ) : null}

                <YStack gap="$1.5">
                  <XStack items="center" justify="space-between" gap="$2">
                    <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                      {inspectedJob.result !== undefined ? t('result payload') : t('input payload')}
                    </Text>
                    <Button
                      size="sm"
                      variant="ghost"
                      data-slot="job-toggle-raw-payload"
                      aria-expanded={showRawPayload}
                      onPress={() => setShowRawPayload((v) => !v)}
                    >
                      {showRawPayload ? t('Hide raw JSON') : t('Show raw JSON')}
                    </Button>
                  </XStack>
                  {showRawPayload ? (
                    <YStack p="$2.5" rounded="$2" bg="$hover" maxH={240} overflowY="auto">
                      <Text fontSize="$1" color="$soft" fontFamily="$mono">
                        {JSON.stringify(
                          inspectedJob.result !== undefined
                            ? { result: inspectedJob.result }
                            : { input: inspectedJob.input ?? {} },
                          null,
                          2,
                        )}
                      </Text>
                    </YStack>
                  ) : null}
                </YStack>
              </YStack>
            ) : null}
          </XStack>
        )}
      </YStack>
    </YStack>
  )
}
