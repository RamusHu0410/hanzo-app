import { useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { Copy } from 'lucide-react'
import { benchmarkRows, format, scale, type BenchmarkGroup } from './benchmarks'
import type { ArtifactRecord, BenchmarkRecord, RunRecord } from './types'

const ROWS = 3
const INITIAL_GROUPS = 2

function Result({ group, detail }: { group: BenchmarkGroup; detail: boolean }) {
  const { t } = useI18n()
  const { metric, run, protocol, interval, n, value } = group
  const end = scale(metric)
  const ci = interval && (interval.source === 'reported' ? t('Reported interval')
    : interval.source === 'wilson' ? t('95% Wilson') : t('95% from stderr'))
  const name = [protocol || t('Protocol unknown'), run.split].filter(Boolean).join(' · ')
  return (
    <YStack gap="$1" minW={0} role="cell">
      <XStack gap="$2" items="center" justify="space-between">
        <Text color="$soft" fontSize="$2" flex={1} minW={0}>{name}</Text>
        <Text color="$ink" fontSize="$4" fontFamily="$mono" fontWeight="600" shrink={0}>{format(metric, value)}</Text>
      </XStack>
      {end ? (
        <XStack height={4} rounded="$3" bg="$edge" overflow="hidden" aria-hidden>
          <XStack bg="$ink" rounded="$3" width={`${value * 100 / end}%`} />
        </XStack>
      ) : null}
      <XStack gap="$1" justify="space-between" flexWrap="wrap">
        <Text color="$soft" fontSize="$1" fontFamily="$mono">{metric} · n={n}</Text>
        {interval ? (
          <Text color="$soft" fontSize="$1">{ci} {format(metric, interval.lo)} – {format(metric, interval.hi)}</Text>
        ) : null}
      </XStack>
      {detail ? (
        <YStack minW={0} gap={2}>
          <Text color="$ink" fontSize="$1" fontFamily="$mono" selectable>{t('Run')} · {run.id}</Text>
          {run.dataset_digest ? <Text color="$soft" fontSize="$1" fontFamily="$mono" selectable>
            {t('Dataset')} · {run.dataset_digest.replace(/^sha256:/, '').slice(0, 12)}
          </Text> : null}
          {run.max_tokens ? <Text color="$soft" fontSize="$1">{t('Token cap')} · {run.max_tokens}</Text> : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

/** Each result is scoped to the protocol, budget, metric and input cohort it used. */
export function BenchmarkPanel({ benchmarks, runs, artifacts, openAll }: {
  benchmarks: readonly BenchmarkRecord[]
  runs: readonly RunRecord[]
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
  openAll: () => void
}) {
  const { t } = useI18n()
  const rows = benchmarkRows(benchmarks, runs, artifacts)
  const [showAll, setShowAll] = useState(false)
  const more = rows.reduce((n, row, i) => n + (i < ROWS
    ? Math.max(0, row.groups.length - INITIAL_GROUPS) : Math.max(1, row.groups.length)), 0)
  return (
    <YStack data-slot="science-benchmarks" width={420} maxW="100%" grow={1} shrink={1} minW={280} gap="$1" p="$3" rounded="$3" borderWidth={1} borderColor="$edge" role="table" aria-label={t('Benchmarks')}>
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <Text fontSize="$3" fontWeight="600" color="$ink">{t('Benchmarks')}</Text>
        <Button size="sm" variant="ghost" onPress={openAll}>{t('All benchmarks')} · {rows.length}</Button>
      </XStack>
      {rows.length === 0 ? <Text fontSize="$2" color="$quiet">{t('No benchmark has a run yet.')}</Text> : null}
      {rows.slice(0, showAll ? undefined : ROWS).map((row) => (
        <YStack key={JSON.stringify([row.project, row.id])} role="row" gap="$2" py="$2" borderTopWidth={1} borderColor="$edge">
          <XStack role="cell" items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <Text fontSize="$2" fontWeight="600" color="$ink" fontFamily="$mono">
              {row.project !== 'default' ? row.project + ' / ' : ''}{row.id}
            </Text>
            {row.twin ? (
              <XStack items="center" gap="$1">
                <Copy size={11} aria-hidden />
                <Text fontSize="$1" color="$soft">{t('Also filed as')} {row.twin}</Text>
              </XStack>
            ) : null}
          </XStack>
          {row.groups.length ? row.groups.slice(0, showAll ? undefined : INITIAL_GROUPS).map((g) => (
            <Result key={g.run.id} group={g} detail={showAll} />
          )) : (
            <Text role="cell" fontSize="$1" color="$quiet">
              {row.runs} {row.runs === 1 ? t('run') : t('runs')} · {t('No eligible score')}
            </Text>
          )}
        </YStack>
      ))}
      {rows.some((r) => r.groups.length) || more > 0 ? (
        <Button size="sm" variant="ghost" onPress={() => setShowAll((v) => !v)}>
          {showAll ? t('Hide details') : t('Show details') + (more ? ' · +' + more : '')}
        </Button>
      ) : null}
    </YStack>
  )
}
