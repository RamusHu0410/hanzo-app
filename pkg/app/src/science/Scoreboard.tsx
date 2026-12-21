import { useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { scoreboard, UNATTRIBUTED } from './scientists'
import type { ArtifactRecord, ClaimRecord, HypothesisRecord, RunRecord } from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const
const DEFAULT_ROWS = 6
const numCol = {
  width: 48,
  $md: { width: 76 },
  shrink: 0,
  items: 'flex-end',
} as const

/**
 * Per scientist: what they filed and how much of it passes full evidence checks.
 * A run is verified ("full") only with a frozen build commit, sample size,
 * complete score, and per-item artifact. Retracted runs are excluded.
 */
export function Scoreboard({
  runs,
  hypotheses,
  claims,
  artifacts,
}: {
  runs: readonly RunRecord[]
  hypotheses: readonly HypothesisRecord[]
  claims: readonly ClaimRecord[]
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
}) {
  const { t } = useI18n()
  const [showAll, setShowAll] = useState(false)
  const rows = scoreboard(runs, hypotheses, claims, artifacts)
  const totalFull = rows.reduce((sum, r) => sum + r.full, 0)
  const totalPartial = rows.reduce((sum, r) => sum + r.partial, 0)
  const visibleRows = showAll ? rows : rows.slice(0, DEFAULT_ROWS)

  const head = (label: string) => (
    <XStack {...numCol}>
      <Text fontSize="$1" color="$faint" numberOfLines={1}>
        {label}
      </Text>
    </XStack>
  )

  return (
    <YStack
      data-slot="science-scoreboard"
      flex={1}
      flexBasis={360}
      minW={0}
      maxW="100%"
      gap="$2"
      p="$4"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="$panel"
      role="table"
      aria-label={t('Scoreboard by scientist')}
    >
      <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
        <YStack flex={1} minW={0} gap={2}>
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Scientists')}
          </Text>
          <Text fontSize="$1" color="$faint">
            {t('Verified full-evidence vs partial/unverified filings · retracted excluded')}
          </Text>
        </YStack>
        {rows.length > 0 ? (
          <XStack items="center" gap="$1.5" flexWrap="wrap" shrink={0}>
            <XStack px="$2" py={2} rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
              <Text fontSize="$1" fontFamily="$mono" color="var(--state-success)" $platform-web={TABULAR}>
                {totalFull} {t('verified')}
              </Text>
            </XStack>
            <XStack px="$2" py={2} rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
              <Text
                fontSize="$1"
                fontFamily="$mono"
                color={totalPartial > 0 ? '$bad' : '$faint'}
                $platform-web={TABULAR}
              >
                {totalPartial} {t('partial')}
              </Text>
            </XStack>
          </XStack>
        ) : null}
      </XStack>

      {rows.length === 0 ? (
        <Text fontSize="$2" color="$faint">
          {t('No hypotheses or runs have been filed yet.')}
        </Text>
      ) : (
        <YStack gap="$1">
          <XStack role="row" gap="$1.5" $md={{ gap: '$2' }} pb="$1" items="center">
            <XStack flex={1} minW={0}>
              <Text fontSize="$1" color="$faint">
                {t('Scientist')}
              </Text>
            </XStack>
            {head(t('Hyp.'))}
            {head(t('Runs'))}
            {head(t('Full / part.'))}
            {head(t('Conf.'))}
          </XStack>

          {visibleRows.map((r) => {
            const verifiedPct = r.runs > 0 ? (r.full / r.runs) * 100 : 0
            return (
              <YStack
                key={r.name}
                role="row"
                gap="$1"
                py="$1.5"
                borderTopWidth={1}
                borderColor="$edge"
              >
                <XStack gap="$1.5" $md={{ gap: '$2' }} items="center">
                  <Text
                    role="cell"
                    flex={1}
                    minW={0}
                    numberOfLines={1}
                    fontSize="$2"
                    fontWeight={r.name === UNATTRIBUTED ? '400' : '500'}
                    color={r.name === UNATTRIBUTED ? '$faint' : '$ink'}
                  >
                    {r.name === UNATTRIBUTED ? t('Unattributed') : r.name}
                  </Text>
                  <XStack {...numCol}>
                    <Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                      {r.hypotheses}
                    </Text>
                  </XStack>
                  <XStack {...numCol}>
                    <Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                      {r.runs}
                    </Text>
                  </XStack>
                  <XStack {...numCol}>
                    <Text role="cell" fontSize="$2" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                      {r.full} /{' '}
                      <Text
                        fontSize="$2"
                        fontFamily="$mono"
                        color={r.partial > 0 ? '$bad' : '$faint'}
                        $platform-web={TABULAR}
                      >
                        {r.partial}
                      </Text>
                    </Text>
                  </XStack>
                  <XStack {...numCol}>
                    <Text
                      role="cell"
                      fontSize="$2"
                      fontFamily="$mono"
                      color={r.confirmed > 0 ? 'var(--state-success)' : '$soft'}
                      $platform-web={TABULAR}
                    >
                      {r.confirmed}
                    </Text>
                  </XStack>
                </XStack>
                {r.runs > 0 ? (
                  <XStack height={3} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
                    {verifiedPct > 0 ? <XStack bg="var(--state-success)" width={`${verifiedPct}%`} /> : null}
                  </XStack>
                ) : null}
              </YStack>
            )
          })}

          {rows.length > DEFAULT_ROWS ? (
            <Button size="sm" variant="ghost" self="flex-start" onPress={() => setShowAll((v) => !v)}>
              {showAll ? t('Show fewer') : t('Show all {count}', { count: rows.length })}
            </Button>
          ) : null}
        </YStack>
      )}
    </YStack>
  )
}
