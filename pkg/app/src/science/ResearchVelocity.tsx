'use client'

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { BarChart } from '@hanzo/ui/product'
import { researchVelocity } from './velocity'
import type { ExperimentRecord } from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const

export function ResearchVelocity({ experiments }: { experiments: readonly ExperimentRecord[] }) {
  const { t } = useI18n()
  const { total, outcomes, resolved, days } = useMemo(() => researchVelocity(experiments), [experiments])
  const bars = [
    { label: t('Supported'), value: outcomes.supported },
    { label: t('Refuted'), value: outcomes.refuted },
    { label: t('Promising'), value: outcomes.promising },
    { label: t('Unresolved'), value: outcomes.unresolved },
    { label: t('Unfinished'), value: outcomes.unfinished },
  ]
  const resolvedPct = total > 0 ? Math.round((resolved / total) * 100) : 0

  return (
    <YStack data-slot="science-velocity" gap="$3" minW={0} maxW="100%">
      <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
        <YStack gap="$0.5" flex={1} minW={200}>
          <Text fontSize="$4" fontWeight="600" color="$ink">
            {t('Research velocity')}
          </Text>
          <Text fontSize="$1" color="$faint">
            {t('Progress is learning: preserve positive and negative findings equally.')}
          </Text>
        </YStack>
        {total > 0 ? (
          <XStack px="$2" py={2} rounded="$2" bg="$panel" borderWidth={1} borderColor="$edge">
            <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
              {resolved}/{total} {t('conclusive')} ({resolvedPct}%)
            </Text>
          </XStack>
        ) : null}
      </XStack>

      <XStack flexWrap="wrap" gap="$3" items="stretch" minW={0} maxW="100%">
        <YStack
          flex={1}
          flexBasis={280}
          minW={0}
          maxW="100%"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$2.5"
        >
          <XStack items="baseline" justify="space-between" gap="$2">
            <Text fontSize="$2" color="$soft">
              {t('Experiments recorded')}
            </Text>
            {days.length > 0 ? (
              <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                {t('Latest')}: {days[days.length - 1]?.day}
              </Text>
            ) : null}
          </XStack>
          <Text fontSize="$6" fontWeight="600" color="$ink" fontFamily="$mono" $platform-web={TABULAR}>
            {total || '—'}
          </Text>
          {days.length ? (
            <BarChart data={days.slice(-14).map((d) => ({ label: d.day.slice(5), value: d.count }))} height={144} />
          ) : (
            <Text fontSize="$2" color="$faint">
              {t('No dated experiment records available.')}
            </Text>
          )}
          <Text fontSize="$1" color="$faint">
            {t('Last 14 observed days (UTC); loaded canonical records only. Unobserved days omitted.')}
          </Text>
        </YStack>

        <YStack
          flex={1}
          flexBasis={280}
          minW={0}
          maxW="100%"
          p="$4"
          rounded="$4"
          borderWidth={1}
          borderColor="$edge"
          bg="$panel"
          gap="$2.5"
        >
          <XStack items="baseline" justify="space-between" gap="$2">
            <Text fontSize="$2" color="$soft">
              {t('Conclusive experiment records')}
            </Text>
            {total > 0 ? (
              <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                {resolvedPct}% {t('resolved')}
              </Text>
            ) : null}
          </XStack>
          <Text fontSize="$6" fontWeight="600" color="$ink" fontFamily="$mono" $platform-web={TABULAR}>
            {total ? resolved : '—'}
          </Text>
          {total > 0 ? (
            <XStack height={4} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
              <XStack bg="$ink" rounded="$3" width={`${resolvedPct}%`} />
            </XStack>
          ) : null}
          {total ? (
            <YStack gap="$2">
              <BarChart data={bars} height={144} />
              <XStack flexWrap="wrap" gap="$1.5">
                {bars.map((b) => (
                  <XStack
                    key={b.label}
                    px="$2"
                    py={2}
                    rounded="$2"
                    bg="$sunken"
                    borderWidth={1}
                    borderColor="$edge"
                  >
                    <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                      {b.label}: {b.value}
                    </Text>
                  </XStack>
                ))}
              </XStack>
            </YStack>
          ) : (
            <Text fontSize="$2" color="$faint">
              {t('No experiment records available.')}
            </Text>
          )}
          <Text fontSize="$1" color="$faint">
            {t('Recorded verdicts, not independent release qualification. Refutations count toward learning.')}
          </Text>
        </YStack>
      </XStack>
    </YStack>
  )
}
