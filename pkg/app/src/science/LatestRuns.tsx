import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { EvidenceBadge } from './EvidenceBadge'
import { runStats } from './queue'
import { evidenceOf } from './scientists'
import type { ArtifactRecord, RunRecord } from './types'

/** The newest ledger runs, each with its evidence badge. */
export function LatestRuns({ runs, artifacts }: { runs: readonly RunRecord[]; artifacts: ReadonlyMap<string, readonly ArtifactRecord[]> }) {
  const { t } = useI18n()
  const recent = runs.filter(r => r.when && r.revision !== 'retracted')
    .sort((a,b) => Date.parse(b.when!) - Date.parse(a.when!)).slice(0,3)
  if (!recent.length) return null
  return (
    <YStack data-slot="science-latest-runs" gap="$2">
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
