import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { scoreboard, UNATTRIBUTED } from './scientists'
import type { ClaimRecord, HypothesisRecord, RunRecord, ArtifactRecord } from './types'

const col = { width: 84, shrink: 0, items: 'flex-end' } as const

/**
 * Per scientist: what they filed and how much of it can be checked. A run is
 * "full" only with a build, a sample size, a score and a per-item artifact.
 */
export function Scoreboard({ runs, hypotheses, claims, artifacts }: {
  runs: readonly RunRecord[]
  hypotheses: readonly HypothesisRecord[]
  claims: readonly ClaimRecord[]
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
}) {
  const { t } = useI18n()
  const rows = scoreboard(runs, hypotheses, claims, artifacts)
  const head = (label: string) => (
    <XStack {...col}><Text fontSize="$1" color="$quiet">{label}</Text></XStack>
  )
  return (
    <YStack data-slot="science-scoreboard" flex={1} flexBasis={420} minW={280} gap="$1" p="$3" rounded="$3" borderWidth={1} borderColor="$edge" role="table" aria-label={t('Scoreboard by scientist')}>
      <Text fontSize="$3" fontWeight="600" color="$ink">{t('Scientists')}</Text>
      {rows.length === 0 ? (
        <Text fontSize="$2" color="$quiet">{t('No hypotheses or runs have been filed yet.')}</Text>
      ) : (
        <>
          <XStack role="row" gap="$2" pb="$1">
            <XStack flex={1} minW={0}><Text fontSize="$1" color="$quiet">{t('Scientist')}</Text></XStack>
            {head(t('Hypotheses'))}{head(t('Runs'))}{head(t('Full / partial'))}{head(t('Confirmed'))}
          </XStack>
          {rows.slice(0, 6).map((r) => (
            <XStack key={r.name} role="row" gap="$2" items="center" py="$1" borderTopWidth={1} borderColor="$edge">
              <Text role="cell" flex={1} minW={0} numberOfLines={1} fontSize="$2" color={r.name === UNATTRIBUTED ? '$quiet' : '$ink'}>
                {r.name === UNATTRIBUTED ? t('Unattributed') : r.name}
              </Text>
              <XStack {...col}><Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink">{r.hypotheses}</Text></XStack>
              <XStack {...col}><Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink">{r.runs}</Text></XStack>
              <XStack {...col}>
                <Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink">
                  {r.full} / <Text fontSize="$2" fontFamily="$mono" color={r.partial > 0 ? '$bad' : '$ink'}>{r.partial}</Text>
                </Text>
              </XStack>
              <XStack {...col}><Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink">{r.confirmed}</Text></XStack>
            </XStack>
          ))}
          {rows.length > 6 ? <Text fontSize="$1" color="$quiet">+{rows.length - 6} {t('more')}</Text> : null}
        </>
      )}
    </YStack>
  )
}
