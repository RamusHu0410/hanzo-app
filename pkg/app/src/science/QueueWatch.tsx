import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { phases, queueSnapshot, runStats } from './queue'
import type { Phase } from './queue'
import type { WorkflowActivity, ScheduleRecord, RunRecord, ScienceTab } from './types'

const colors: Record<Phase, `#${string}`> = {
  running: '#5589ED', queued: '#9582DA', deferred: '#D49C38',
  failed: '#D96566', completed: '#38A589', other: '#888C99',
}

export function QueueWatch({ jobs, schedules, runs, stale, refreshed, navigate }: {
  jobs: readonly WorkflowActivity[]
  schedules: readonly ScheduleRecord[]
  runs: readonly RunRecord[]
  stale: boolean
  refreshed: number | null
  navigate: (tab: ScienceTab) => void
}) {
  const { t } = useI18n()
  const { counts, next, enabled } = queueSnapshot(jobs,schedules)
  const labels = {running:t('Running'), queued:t('Queued'), deferred:t('Deferred'),
    failed:t('Failed'), completed:t('Completed'), other:t('Other')}
  const recent = runs.filter(r => r.when && r.revision !== 'retracted')
    .sort((a,b) => Date.parse(b.when!) - Date.parse(a.when!)).slice(0,3)
  return (
    <YStack data-slot="science-queue-watch" borderWidth={1} borderColor="$edge" rounded="$4" p="$4" gap="$3">
      <XStack flexWrap="wrap" gap="$2" items="center" justify="space-between">
        <YStack gap="$1">
          <Text color="$ink" fontWeight="600" fontSize="$4">{t('GPU queue')}</Text>
          <Text color="$quiet" fontSize="$2">
            {stale ? t('Refresh failed. Queue and schedule data may be stale.') :
              refreshed ? t('Last checked') + ' ' + new Date(refreshed).toLocaleTimeString() : t('Waiting for queue data')}
          </Text>
        </YStack>
        <XStack gap="$2" flexWrap="wrap">
          <Button size="sm" variant="ghost" onPress={() => navigate('schedules')}>{t('Schedules')} · {refreshed ? enabled : '—'}</Button>
          <Button size="sm" onPress={() => navigate('machines')}>{t('Inspect jobs')}</Button>
        </XStack>
      </XStack>
      <XStack height={8} rounded="$3" overflow="hidden" bg="$edge" gap={2}>
        {phases.map(p => counts[p] > 0 ? <YStack key={p} flex={counts[p]} bg={colors[p]} /> : null)}
      </XStack>
      <XStack gap="$3" flexWrap="wrap">
        {phases.map(p => p === 'other' && !counts.other ? null : (
          <XStack key={p} flex={1} minW={108} items="center" gap="$2">
            <YStack width={8} height={8} rounded="$4" bg={colors[p]} />
            <Text color="$quiet" fontSize="$2">{labels[p]}</Text>
            <Text color="$ink" fontWeight="600" fontFamily="$mono">{refreshed ? counts[p] : '—'}</Text>
          </XStack>
        ))}
      </XStack>
      <Text color="$quiet" fontSize="$1">
        {t('Recent activities')} · {refreshed ? jobs.length : '—'}
        {next ? '   /   ' + t('Next scheduled') + ' ' + new Date(next.nextActionTime!).toLocaleString() + ' · ' + next.scheduleId : ''}
      </Text>
      {recent.length ? <Text fontWeight="600" fontSize="$3" color="$ink">{t('Latest ledger entries')}</Text> : null}
      {recent.map(run => {
        const {score,steps,peak,complete} = runStats(run)
        return <XStack key={run.id} flexWrap="wrap" gap="$2" items="center" borderTopWidth={1} borderColor="$edge" pt="$2">
          <YStack minW={150} flex={1}>
            <Text numberOfLines={1} color="$ink" fontSize="$2">{run.benchmark}</Text>
            <Text numberOfLines={1} color="$quiet" fontSize="$1">{run.system || run.id} · {run.answered ?? '—'}/{run.questions ?? '—'} {t('answered')}</Text>
          </YStack>
          <Text fontSize="$2" fontFamily="$mono" color="$ink">{complete ? score == null ? t('Complete') : score.toFixed(1)+'%' : t('Unconfirmed')}</Text>
          <Text fontSize="$2" color="$quiet">{steps?.toFixed(1) ?? '—'} {t('steps')} · {peak?.toFixed(2) ?? '—'} GB {t('peak')}</Text>
        </XStack>
      })}
    </YStack>
  )
}
