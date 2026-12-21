import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { EvidenceBadge } from './EvidenceBadge'
import { runStats } from './queue'
import { evidenceOf } from './scientists'
import type { ArtifactRecord, RunRecord } from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const

function shortDate(iso?: string): string {
  if (!iso) return ''
  const idx = iso.indexOf('T')
  return idx > 0 ? iso.slice(0, idx) : iso.slice(0, 10)
}

/** The newest non-retracted ledger runs, each with its evidence badge. */
export function LatestRuns({
  runs,
  artifacts,
}: {
  runs: readonly RunRecord[]
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
}) {
  const { t } = useI18n()
  const active = runs.filter((r) => r.revision !== 'retracted')
  const recent = active
    .filter((r) => Boolean(r.when))
    .sort((a, b) => Date.parse(b.when!) - Date.parse(a.when!))
    .slice(0, 3)

  return (
    <YStack
      data-slot="science-latest-runs"
      gap="$2.5"
      p="$4"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="$panel"
      minW={0}
      maxW="100%"
    >
      <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
        <YStack gap={2} flex={1} minW={0}>
          <Text fontWeight="600" fontSize="$3" color="$ink">
            {t('Latest ledger entries')}
          </Text>
          <Text fontSize="$1" color="$faint">
            {t('Most recent timestamped non-retracted runs with evidence completeness checks')}
          </Text>
        </YStack>
        {active.length > 0 ? (
          <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
            {recent.length}/{active.length}
          </Text>
        ) : null}
      </XStack>

      {recent.length === 0 ? (
        <Text fontSize="$2" color="$faint">
          {t('No timestamped non-retracted runs recorded in the ledger yet.')}
        </Text>
      ) : (
        <YStack gap="$2">
          {recent.map((run) => {
            const { score, steps, peak, complete } = runStats(run)
            const ev = evidenceOf(run, artifacts.get(run.id))
            return (
              <XStack
                key={run.id}
                flexWrap="wrap"
                gap="$2.5"
                items="center"
                justify="space-between"
                p="$2.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$sunken"
                minW={0}
              >
                <YStack minW={0} flexBasis={180} flex={1} gap={2}>
                  <Text numberOfLines={1} color="$ink" fontSize="$2" fontWeight="600" fontFamily="$mono">
                    {run.benchmark}
                  </Text>
                  <Text numberOfLines={1} color="$soft" fontSize="$1" fontFamily="$mono" $platform-web={TABULAR}>
                    {run.system || run.id} · {run.answered ?? '—'}/{run.questions ?? '—'} {t('answered')}
                    {run.when ? ` · ${shortDate(run.when)}` : ''}
                  </Text>
                </YStack>

                <XStack items="center" gap="$2" flexWrap="wrap">
                  <EvidenceBadge evidence={ev} />
                  <Text
                    fontSize="$2"
                    fontWeight="600"
                    fontFamily="$mono"
                    color={complete && ev.full ? 'var(--state-success)' : '$ink'}
                    $platform-web={TABULAR}
                  >
                    {complete ? (score == null ? t('Complete') : `${score.toFixed(1)}%`) : t('Unconfirmed')}
                  </Text>
                  <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                    {steps != null ? `${steps.toFixed(1)} ${t('steps')}` : '—'}
                    {peak != null ? ` · ${peak.toFixed(2)} GB` : ''}
                  </Text>
                </XStack>
              </XStack>
            )
          })}
        </YStack>
      )}
    </YStack>
  )
}
