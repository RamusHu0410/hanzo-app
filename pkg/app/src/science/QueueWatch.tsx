import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { FleetPanel } from './FleetPanel'
import { JobLanes } from './JobLanes'
import { EvidenceBadge } from './EvidenceBadge'
import { queueSnapshot, runStats } from './queue'
import { evidenceOf } from './scientists'
import type { ArtifactRecord, FleetWorker, WorkflowActivity, ScheduleRecord, RunRecord, ScienceTab } from './types'

export function QueueWatch({ jobs, workers, schedules, runs, stale, refreshed, navigate, artifacts }: {
  jobs: readonly WorkflowActivity[]
  workers: readonly FleetWorker[]
  schedules: readonly ScheduleRecord[]
  runs: readonly RunRecord[]
  stale: boolean
  refreshed: number | null
  navigate: (tab: ScienceTab) => void
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
}) {
  const { t } = useI18n()
  const { next, enabled } = queueSnapshot(jobs, schedules)
  const recent = runs.filter(r => r.when && r.revision !== 'retracted')
    .sort((a,b) => Date.parse(b.when!) - Date.parse(a.when!)).slice(0,3)
  return (
    <YStack data-slot="science-queue-watch" gap="$3">
      <XStack flexWrap="wrap" gap="$2" items="center" justify="space-between">
        <XStack gap="$3" items="baseline" flexWrap="wrap">
          <Text color="$ink" fontWeight="600" fontSize="$4">{t('Jobs and hardware')}</Text>
          <Text color="$quiet" fontSize="$1" role="status">
            {stale ? t('Refresh failed. Queue and schedule data may be stale.') :
              refreshed ? t('Last checked') + ' ' + new Date(refreshed).toLocaleTimeString() : t('Waiting for queue data')}
          </Text>
        </XStack>
        <XStack gap="$2" flexWrap="wrap">
          <Button size="sm" variant="ghost" onPress={() => navigate('schedules')}>{t('Schedules')} · {refreshed ? enabled : '—'}</Button>
          <Button size="sm" onPress={() => navigate('machines')}>{t('Inspect jobs')}</Button>
        </XStack>
      </XStack>
      {refreshed ? (
        <>
          <JobLanes jobs={jobs} now={refreshed} />
          <FleetPanel workers={workers} jobs={jobs} now={refreshed} />
        </>
      ) : (
        <Text color="$quiet" fontSize="$2">{t('The queue has not answered yet.')}</Text>
      )}
      {next ? (
        <Text color="$quiet" fontSize="$1">
          {t('Next scheduled')} {new Date(next.nextActionTime!).toLocaleString()} · {next.scheduleId}
        </Text>
      ) : null}
      {recent.length ? <Text fontWeight="600" fontSize="$3" color="$ink">{t('Latest ledger entries')}</Text> : null}
      {recent.map(run => {
        const {score,steps,peak,complete} = runStats(run)
        return <XStack key={run.id} flexWrap="wrap" gap="$2" items="center" borderTopWidth={1} borderColor="$edge" pt="$2">
          <YStack minW={150} flex={1}>
            <Text numberOfLines={1} color="$ink" fontSize="$2">{run.benchmark}</Text>
            <Text numberOfLines={1} color="$quiet" fontSize="$1">{run.system || run.id} · {run.answered ?? '—'}/{run.questions ?? '—'} {t('answered')}</Text>
          </YStack>
          <EvidenceBadge evidence={evidenceOf(run, artifacts.get(run.id))} />
          <Text fontSize="$2" fontFamily="$mono" color="$ink">{complete ? score == null ? t('Complete') : score.toFixed(1)+'%' : t('Unconfirmed')}</Text>
          <Text fontSize="$2" color="$quiet">{steps?.toFixed(1) ?? '—'} {t('steps')} · {peak?.toFixed(2) ?? '—'} GB {t('peak')}</Text>
        </XStack>
      })}
    </YStack>
  )
}
