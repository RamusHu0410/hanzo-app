'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { ShieldAlert } from 'lucide-react'
import { cancelWorkflowActivity } from './api'
import { FleetPanel } from './FleetPanel'
import { JobLanes } from './JobLanes'
import { queueSnapshot } from './queue'
import type { FleetWorker, ScheduleRecord, ScienceTab, WorkflowActivity } from './types'

export function QueueWatch({
  jobs,
  workers,
  schedules,
  stale,
  refreshed,
  navigate,
  onCancel,
  onActivityUpdated,
}: {
  jobs: readonly WorkflowActivity[]
  workers: readonly FleetWorker[]
  schedules: readonly ScheduleRecord[]
  stale: boolean
  refreshed: number | null
  navigate: (tab: ScienceTab) => void
  onCancel?: (job: WorkflowActivity) => Promise<void> | void
  onActivityUpdated?: (act: WorkflowActivity) => void
}) {
  const { t } = useI18n()
  const [cancelingIds, setCancelingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [overrides, setOverrides] = useState<ReadonlyMap<string, WorkflowActivity>>(() => new Map())
  const [cancelError, setCancelError] = useState<string | null>(null)

  useEffect(() => {
    setOverrides(new Map())
  }, [jobs])

  const mergedJobs = useMemo(() => {
    if (overrides.size === 0) return jobs
    return jobs.map((job) => overrides.get(job.activityId) ?? job)
  }, [jobs, overrides])

  const handleCancel = useCallback(
    async (job: WorkflowActivity) => {
      setCancelError(null)
      setCancelingIds((prev) => new Set(prev).add(job.activityId))
      try {
        if (onCancel) {
          await onCancel(job)
        } else {
          const updated = await cancelWorkflowActivity(job.activityId, job.runId, 'Canceled from Science Queue')
          setOverrides((prev) => {
            const next = new Map(prev)
            next.set(updated.activityId, updated)
            return next
          })
          onActivityUpdated?.(updated)
        }
      } catch (e) {
        setCancelError(e instanceof Error ? e.message : String(e))
      } finally {
        setCancelingIds((prev) => {
          const next = new Set(prev)
          next.delete(job.activityId)
          return next
        })
      }
    },
    [onCancel, onActivityUpdated],
  )

  const { next, enabled } = queueSnapshot(mergedJobs, schedules)
  return (
    <YStack data-slot="science-queue-watch" gap="$3">
      <XStack flexWrap="wrap" gap="$2" items="center" justify="space-between">
        <XStack gap="$3" items="baseline" flexWrap="wrap">
          <Text color="$ink" fontWeight="600" fontSize="$4">{t('Jobs and hardware')}</Text>
          <Text color={stale ? '$bad' : '$quiet'} fontSize="$1" fontFamily="$mono" role="status">
            {stale
              ? t('Refresh failed. Queue and schedule data may be stale.')
              : refreshed
                ? `${t('Last checked')} ${new Date(refreshed).toLocaleTimeString()}`
                : t('Waiting for queue data')}
          </Text>
        </XStack>
        <XStack gap="$2" flexWrap="wrap">
          <Button size="sm" variant="ghost" onPress={() => navigate('schedules')}>
            {t('Schedules')} · {refreshed ? enabled : '—'}
          </Button>
          <Button size="sm" variant="outline" onPress={() => navigate('machines')}>
            {t('Inspect jobs')}
          </Button>
        </XStack>
      </XStack>

      {cancelError ? (
        <XStack p="$2.5" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$bad" items="center" gap="$2">
          <ShieldAlert size={14} aria-hidden />
          <Text fontSize="$2" color="$bad" flex={1} minW={0}>
            {cancelError}
          </Text>
        </XStack>
      ) : null}

      {refreshed ? (
        <>
          <JobLanes
            jobs={mergedJobs}
            workers={workers}
            now={refreshed}
            onCancel={(job) => void handleCancel(job)}
            cancelingIds={cancelingIds}
          />
          <FleetPanel workers={workers} jobs={mergedJobs} now={refreshed} />
        </>
      ) : (
        <YStack p="$3" rounded="$3" borderWidth={1} borderColor="$edge" bg="$sunken">
          <Text color="$quiet" fontSize="$2">{t('The queue has not answered yet.')}</Text>
        </YStack>
      )}

      {next ? (
        <Text color="$quiet" fontSize="$1" fontFamily="$mono">
          {t('Next scheduled')} {new Date(next.nextActionTime!).toLocaleString()} · {next.scheduleId}
        </Text>
      ) : null}
    </YStack>
  )
}
