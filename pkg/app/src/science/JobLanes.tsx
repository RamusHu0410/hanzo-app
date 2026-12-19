import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { Check, CircleX, Clock, Pause, Play, TriangleAlert } from 'lucide-react'
import { lanes, lanesOf } from './queue'
import type { Lane } from './queue'
import type { WorkflowActivity } from './types'

const ROWS = 1
const icons = { queued: Clock, running: Play, deferred: Pause, failed: CircleX, done: Check } as const

/**
 * Five lanes, one per state a job can be in. A job that is waiting on a busy
 * machine is Deferred, never Running; a job that closed without a result is
 * flagged in the Done lane, never drawn as a success.
 */
export function JobLanes({ jobs, now }: { jobs: readonly WorkflowActivity[]; now: number }) {
  const { t } = useI18n()
  const view = lanesOf(jobs, now, t)
  const names: Record<Lane, string> = {
    queued: t('Queued'), running: t('Running'), deferred: t('Deferred'), failed: t('Failed'), done: t('Done'),
  }
  const empty: Record<Lane, string> = {
    queued: t('Nothing is waiting.'), running: t('No job is running.'), deferred: t('No job is being held back.'),
    failed: t('No failures in the last day.'), done: t('Nothing finished in the last day.'),
  }
  return (
    <XStack data-slot="science-job-lanes" gap="$2" flexWrap="wrap" role="list" aria-label={t('Jobs by state')}>
      {lanes.map((lane) => {
        const Icon = icons[lane]
        const { total, older, rows } = view[lane]
        const windowed = lane === 'failed' || lane === 'done'
        return (
          <YStack
            key={lane}
            data-slot={`science-lane-${lane}`}
            role="listitem"
            aria-label={`${names[lane]} ${total}`}
            flex={1}
            flexBasis={190}
            minW={170}
            gap="$2"
            p="$3"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
          >
            <XStack items="center" gap="$2">
              <Icon size={14} aria-hidden />
              <Text fontSize="$2" fontWeight="600" color="$ink" flex={1}>{names[lane]}</Text>
              <Text fontSize="$5" fontWeight="600" color="$ink" fontFamily="$mono">{total}</Text>
            </XStack>
            {windowed ? (
              <Text fontSize="$1" color="$quiet">
                {t('Last 24 hours')}{older ? ` · ${older} ${t('older')}` : ''}
              </Text>
            ) : null}
            {rows.length === 0 ? <Text fontSize="$1" color="$quiet">{empty[lane]}</Text> : null}
            {rows.slice(0, ROWS).map((row) => (
              <YStack key={row.id} gap={2} borderTopWidth={1} borderColor="$edge" pt="$2">
                <Text numberOfLines={1} fontSize="$2" color="$ink">{row.title}</Text>
                <XStack gap="$1.5" items="center">
                  <Text fontSize="$1" color="$soft" fontFamily="$mono">{row.host}{row.klass ? `.${row.klass}` : ''}</Text>
                  {row.flag ? <TriangleAlert size={11} aria-hidden /> : null}
                </XStack>
                <Text numberOfLines={3} fontSize="$1" color={lane === 'failed' || row.flag ? '$bad' : '$quiet'}>
                  {row.detail}
                </Text>
              </YStack>
            ))}
            {total > ROWS ? <Text fontSize="$1" color="$quiet">+{total - ROWS} {t('more')}</Text> : null}
          </YStack>
        )
      })}
    </XStack>
  )
}
