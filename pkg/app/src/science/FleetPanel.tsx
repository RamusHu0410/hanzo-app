import { useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { fleetRows, memoryLabel } from './fleet'
import type { FleetRow } from './fleet'
import { span } from './queue'
import type { FleetWorker, WorkflowActivity } from './types'

function backendLabel(w: FleetWorker) {
  return w.backend === 'CUDA' && w.nvfp4 ? 'CUDA · NVFP4' : w.backend
}

function WorkerCard({ row, offline, now }: { row: FleetRow; offline: boolean; now: number }) {
  const { t } = useI18n()
  const { worker, age, job } = row
  const memory = memoryLabel(worker.memoryBytes)
  const dotBg = offline ? '$bad' : job ? '$ink' : '$good'
  const jobTitle = job ? (job.input && typeof job.input.name === 'string' && job.input.name.trim() ? job.input.name.trim() : job.activityId) : ''
  const jobStarted = job?.startedTime ? Date.parse(job.startedTime) : NaN
  const jobElapsed = Number.isFinite(jobStarted) ? span(Math.max(0, now - jobStarted)) : null

  return (
    <YStack
      role="row"
      data-slot={`fleet-worker-card-${worker.id}`}
      flex={1}
      flexBasis={250}
      minW={0}
      maxW="100%"
      gap="$2"
      p="$3"
      rounded="$3"
      borderWidth={1}
      borderColor="$edge"
      bg={offline ? 'transparent' : '$panel'}
    >
      <XStack items="center" justify="space-between" gap="$2">
        <XStack items="center" gap="$2" flex={1} minW={0}>
          <XStack width={8} height={8} rounded="$10" bg={dotBg} shrink={0} aria-hidden />
          <Text role="cell" fontSize="$2" fontWeight="600" color={offline ? '$soft' : '$ink'} fontFamily="$mono" numberOfLines={1}>
            {worker.hostname}
          </Text>
        </XStack>
        <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$hover" shrink={0}>
          <Text role="cell" fontSize="$1" fontWeight="600" color={offline ? '$quiet' : '$ink'} fontFamily="$mono">
            {backendLabel(worker)}
          </Text>
        </XStack>
      </XStack>

      <YStack gap="$0.5">
        <Text fontSize="$2" color={offline ? '$quiet' : '$soft'} numberOfLines={1}>
          {worker.accelerator || t('CPU worker')}
        </Text>
        <XStack gap="$2" flexWrap="wrap" items="center">
          <Text role="cell" fontSize="$1" color="$quiet" fontFamily="$mono">
            {memory || t('Memory not reported')}
          </Text>
          <Text fontSize="$1" color="$faint" aria-hidden>·</Text>
          <Text fontSize="$1" color="$quiet" fontFamily="$mono" numberOfLines={1}>
            queue:{worker.hostname}
          </Text>
          {worker.version ? (
            <>
              <Text fontSize="$1" color="$faint" aria-hidden>·</Text>
              <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                {worker.version}
              </Text>
            </>
          ) : null}
        </XStack>
      </YStack>

      <XStack items="center" justify="space-between" gap="$2" pt="$1" borderTopWidth={1} borderColor="$edge">
        <XStack items="center" gap="$1.5" flex={1} minW={0}>
          {offline ? (
            <Text role="cell" fontSize="$1" color="$bad" fontFamily="$mono">
              {t('Offline')}
            </Text>
          ) : job ? (
            <XStack px="$1.5" py="$0.5" rounded="$xs" bg="$raised" maxW="100%" items="center" gap="$1">
              <Text role="cell" fontSize="$1" color="$ink" fontFamily="$mono" numberOfLines={1}>
                {jobTitle}
              </Text>
              {jobElapsed ? (
                <Text fontSize="$1" color="$quiet" fontFamily="$mono" shrink={0}>
                  {jobElapsed}
                </Text>
              ) : null}
            </XStack>
          ) : (
            <Text role="cell" fontSize="$1" color="$quiet" fontFamily="$mono">
              {t('Idle')}
            </Text>
          )}
        </XStack>
        <Text role="cell" fontSize="$1" color={offline ? '$bad' : '$soft'} fontFamily="$mono" shrink={0}>
          {age === null ? t('No heartbeat') : `${span(age)} ${t('ago')}`}
        </Text>
      </XStack>
    </YStack>
  )
}

/**
 * Workers heard from in the last two minutes. The ones gone quiet sit in a
 * collapsed group so a stale machine never reads as part of the live fleet.
 */
export function FleetPanel({
  workers,
  jobs,
  now,
}: {
  workers: readonly FleetWorker[]
  jobs: readonly WorkflowActivity[]
  now: number
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { live, offline } = fleetRows(workers, jobs, now)
  const busyCount = live.filter((r) => r.job !== null).length
  const idleCount = live.length - busyCount
  const Chevron = open ? ChevronDown : ChevronRight

  return (
    <YStack
      data-slot="science-fleet"
      gap="$2.5"
      p="$3"
      rounded="$3"
      borderWidth={1}
      borderColor="$edge"
      role="table"
      aria-label={t('Fleet')}
    >
      <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
        <XStack items="baseline" gap="$2" flexWrap="wrap">
          <Text fontSize="$3" fontWeight="600" color="$ink">{t('Fleet')}</Text>
          <Text fontSize="$1" color="$quiet" fontFamily="$mono">
            {live.length} {t('live')}
            {live.length > 0 ? ` · ${busyCount} ${t('busy')} · ${idleCount} ${t('idle')}` : ''}
          </Text>
        </XStack>
      </XStack>

      {live.length === 0 ? (
        <YStack p="$3" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
          <Text fontSize="$2" color="$quiet">
            {t('No worker has reported in the last two minutes.')}
          </Text>
        </YStack>
      ) : (
        <XStack gap="$2.5" flexWrap="wrap">
          {live.map((r) => (
            <WorkerCard key={r.worker.id} row={r} offline={false} now={now} />
          ))}
        </XStack>
      )}

      {offline.length > 0 ? (
        <YStack gap="$2">
          <XStack
            render="button"
            data-slot="science-fleet-offline"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            items="center"
            gap="$1.5"
            pt="$1"
            cursor="pointer"
            focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: '$ink' }}
          >
            <Chevron size={13} aria-hidden />
            <Text fontSize="$2" color="$soft">{t('Offline')} · {offline.length}</Text>
          </XStack>
          {open ? (
            <XStack gap="$2.5" flexWrap="wrap">
              {offline.map((r) => (
                <WorkerCard key={r.worker.id} row={r} offline now={now} />
              ))}
            </XStack>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}
