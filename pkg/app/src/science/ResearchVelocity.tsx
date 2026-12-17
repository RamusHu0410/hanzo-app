'use client'
import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { BarChart } from '@hanzo/ui/product'
import { researchVelocity } from './velocity'
import type { ExperimentRecord } from './types'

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
  return (
    <YStack data-slot="science-velocity" gap="$3">
      <YStack gap="$1">
        <Text fontSize="$4" fontWeight="600" color="$ink">{t('Research velocity')}</Text>
        <Text fontSize="$2" color="$soft">{t('Progress is learning: preserve positive and negative findings.')}</Text>
      </YStack>
      <XStack flexWrap="wrap" gap="$3" items="stretch">
        <YStack flex={1} flexBasis={280} minW={0} maxW="100%" p="$3.5" rounded="$4" borderWidth={1} borderColor="$edge" gap="$2">
          <Text fontSize="$2" color="$quiet">{t('Experiments recorded')}</Text>
          <Text fontSize="$6" fontWeight="600" color="$ink" fontFamily="$mono">{total || '—'}</Text>
          {days.length ? <BarChart data={days.slice(-14).map(d => ({label: d.day.slice(5), value:d.count}))} height={144} /> :
            <Text fontSize="$2" color="$quiet">{t('No dated experiment records available.')}</Text>}
          <Text fontSize="$1" color="$quiet">{t('Last 14 observed days (UTC); loaded records only. Unobserved days omitted.')}</Text>
          {days.length > 0 && <Text fontSize="$1" color="$quiet">{t('Latest recorded day')}: {days[days.length - 1]?.day}</Text>}
        </YStack>
        <YStack flex={1} flexBasis={280} minW={0} maxW="100%" p="$3.5" rounded="$4" borderWidth={1} borderColor="$edge" gap="$2">
          <Text fontSize="$2" color="$quiet">{t('Conclusive experiment records')}</Text>
          <Text fontSize="$6" fontWeight="600" color="$ink" fontFamily="$mono">{total ? resolved : '—'}</Text>
          {total ? <YStack gap="$2"><BarChart data={bars} height={144} /><XStack flexWrap="wrap" gap="$2">
            {bars.map(b => <Text key={b.label} fontSize="$1" color="$soft">{b.label}: {b.value}</Text>)}
          </XStack></YStack> : <Text fontSize="$2" color="$quiet">{t('No experiment records available.')}</Text>}
          <Text fontSize="$1" color="$quiet">{t('Recorded verdicts, not independent release qualification. Refutations count toward learning.')}</Text>
        </YStack>
      </XStack>
    </YStack>
  )
}
