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

function Row({ row, offline }: { row: FleetRow; offline: boolean }) {
  const { t } = useI18n()
  const { worker, age, job } = row
  const memory = memoryLabel(worker.memoryBytes)
  return (
    <XStack role="row" gap="$3" items="center" flexWrap="wrap" py="$1" borderTopWidth={1} borderColor="$edge">
      <Text role="cell" flex={1} flexBasis={120} minW={100} fontSize="$2" color="$ink" fontFamily="$mono" numberOfLines={1}>
        {worker.hostname}
      </Text>
      <Text role="cell" flexBasis={110} fontSize="$2" color="$ink">{backendLabel(worker)}</Text>
      <Text role="cell" flexBasis={64} fontSize="$2" color="$soft" fontFamily="$mono">{memory || t('Memory not reported')}</Text>
      <Text role="cell" flexBasis={88} fontSize="$2" color={offline ? '$bad' : '$soft'} fontFamily="$mono">
        {age === null ? t('No heartbeat') : `${span(age)} ${t('ago')}`}
      </Text>
      <Text role="cell" flex={2} flexBasis={160} minW={120} fontSize="$2" color="$quiet" numberOfLines={1}>
        {offline ? '' : job ? job.input && typeof job.input.name === 'string' ? job.input.name : job.activityId : t('Idle')}
      </Text>
    </XStack>
  )
}

/**
 * Workers heard from in the last two minutes. The ones gone quiet sit in a
 * collapsed group so a stale machine never reads as part of the live fleet.
 */
export function FleetPanel({ workers, jobs, now }: { workers: readonly FleetWorker[]; jobs: readonly WorkflowActivity[]; now: number }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { live, offline } = fleetRows(workers, jobs, now)
  const Chevron = open ? ChevronDown : ChevronRight
  return (
    <YStack data-slot="science-fleet" gap="$1" p="$3" rounded="$3" borderWidth={1} borderColor="$edge" role="table" aria-label={t('Fleet')}>
      <XStack items="baseline" gap="$2">
        <Text fontSize="$3" fontWeight="600" color="$ink">{t('Fleet')}</Text>
        <Text fontSize="$1" color="$quiet" fontFamily="$mono">{live.length} {t('live')}</Text>
      </XStack>
      {live.length === 0 ? (
        <Text fontSize="$2" color="$quiet">{t('No worker has reported in the last two minutes.')}</Text>
      ) : live.map((r) => <Row key={r.worker.id} row={r} offline={false} />)}
      {offline.length ? (
        <>
          <XStack
            render="button"
            data-slot="science-fleet-offline"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            items="center"
            gap="$1.5"
            pt="$2"
            cursor="pointer"
            focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: '$ink' }}
          >
            <Chevron size={13} aria-hidden />
            <Text fontSize="$2" color="$soft">{t('Offline')} · {offline.length}</Text>
          </XStack>
          {open ? offline.map((r) => <Row key={r.worker.id} row={r} offline />) : null}
        </>
      ) : null}
    </YStack>
  )
}
