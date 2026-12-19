import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { Copy } from 'lucide-react'
import { benchmarkRows, format } from './benchmarks'
import type { ArtifactRecord, BenchmarkRecord, RunRecord } from './types'

const ROWS = 6

/**
 * The best score per benchmark among runs with full evidence (a build, a sample
 * size, a score and a per-item artifact), its sample size and 95% interval. A
 * benchmark filed under two ids is marked on both.
 */
export function BenchmarkPanel({ benchmarks, runs, artifacts, openAll }: {
  benchmarks: readonly BenchmarkRecord[]
  runs: readonly RunRecord[]
  artifacts: ReadonlyMap<string, readonly ArtifactRecord[]>
  openAll: () => void
}) {
  const { t } = useI18n()
  const rows = benchmarkRows(benchmarks, runs, artifacts)
  const sources = { reported: '', stderr: ` ${t('from stderr')}`, wilson: ` ${t('computed')}` }
  return (
    <YStack data-slot="science-benchmarks" flex={1} flexBasis={420} minW={280} gap="$1" p="$3" rounded="$3" borderWidth={1} borderColor="$edge" role="table" aria-label={t('Benchmarks')}>
      <XStack items="center" justify="space-between" gap="$2">
        <Text fontSize="$3" fontWeight="600" color="$ink">{t('Benchmarks')}</Text>
        <Button size="sm" variant="ghost" onPress={openAll}>{t('All benchmarks')} · {rows.length}</Button>
      </XStack>
      {rows.length === 0 ? <Text fontSize="$2" color="$quiet">{t('No benchmark has a run yet.')}</Text> : null}
      {rows.slice(0, ROWS).map((r) => (
        <XStack key={r.id} role="row" gap="$3" items="center" justify="space-between" py="$1" borderTopWidth={1} borderColor="$edge">
          <YStack role="cell" flex={1} minW={0} gap={2}>
            <Text numberOfLines={1} fontSize="$2" color="$ink" fontFamily="$mono">{r.id}</Text>
            {r.twin ? (
              <XStack items="center" gap="$1">
                <Copy size={11} aria-hidden />
                <Text numberOfLines={1} fontSize="$1" color="$bad">{t('Also filed as')} {r.twin}</Text>
              </XStack>
            ) : null}
          </YStack>
          {r.best ? (
            <YStack role="cell" items="flex-end" gap={2} shrink={0}>
              <Text fontSize="$4" fontWeight="600" color="$ink" fontFamily="$mono">{format(r.best.metric, r.best.value)}</Text>
              <Text fontSize="$1" color="$soft" fontFamily="$mono">
                {r.best.interval
                  ? `95% ${format(r.best.metric, r.best.interval.lo)} to ${format(r.best.metric, r.best.interval.hi)}${sources[r.best.interval.source]}`
                  : t('Interval not reported')}
                {' · '}{r.best.n === null ? t('n not reported') : `n=${r.best.n}`}
              </Text>
            </YStack>
          ) : (
            <Text role="cell" shrink={0} fontSize="$1" color="$quiet">
              {r.runs} {r.runs === 1 ? t('run') : t('runs')}, {t('none with full evidence')}
            </Text>
          )}
        </XStack>
      ))}
      {rows.length > ROWS ? <Text fontSize="$1" color="$quiet">+{rows.length - ROWS} {t('more')}</Text> : null}
    </YStack>
  )
}
