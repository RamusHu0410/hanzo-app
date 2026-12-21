import { useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { Check, CircleDashed, CircleMinus, CircleX, Play } from 'lucide-react'
import { board, stages } from './board'
import type { Stage } from './board'
import { scientist } from './scientists'
import type { ExperimentRecord, HypothesisRecord, RunRecord, StudyRecord, WorkflowActivity } from './types'

const TABULAR = { fontVariantNumeric: 'tabular-nums' } as const
const ROWS = 3
const icons = {
  registered: CircleDashed,
  running: Play,
  supported: Check,
  not_supported: CircleX,
  inconclusive: CircleMinus,
} as const

function shortDate(iso?: string): string {
  if (!iso) return ''
  const idx = iso.indexOf('T')
  return idx > 0 ? iso.slice(0, idx) : iso.slice(0, 10)
}

function stageTone(stage: Stage) {
  switch (stage) {
    case 'supported':
      return 'var(--state-success)' as const
    case 'not_supported':
      return '$bad' as const
    case 'running':
      return 'var(--art-tide)' as const
    default:
      return '$soft' as const
  }
}

/** Registered, Running, then the Result in its three verdicts, newest first. */
export function HypothesisBoard({
  hypotheses,
  studies,
  runs,
  experiments,
  jobs,
  openStudy,
}: {
  hypotheses: readonly HypothesisRecord[]
  studies: readonly StudyRecord[]
  runs: readonly RunRecord[]
  experiments: readonly ExperimentRecord[]
  jobs: readonly WorkflowActivity[]
  openStudy: (study: string) => void
}) {
  const { t } = useI18n()
  const [expanded, setExpanded] = useState(false)

  const rows = useMemo(
    () => board(hypotheses, studies, runs, experiments, jobs),
    [hypotheses, studies, runs, experiments, jobs],
  )

  const evidenceCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const exp of experiments) {
      if (exp.revision === 'retracted' || exp.meta?.historical) continue
      const hid = typeof exp.meta?.hypothesis_id === 'string' ? exp.meta.hypothesis_id.trim() : ''
      if (!hid) continue
      counts.set(hid, (counts.get(hid) ?? 0) + 1)
    }
    return counts
  }, [experiments])

  const names: Record<Stage, string> = {
    registered: t('Registered'),
    running: t('Running'),
    supported: t('Supported'),
    not_supported: t('Not supported'),
    inconclusive: t('Inconclusive'),
  }

  const evidencedCount = rows.filter((r) => r.stage === 'supported' || r.stage === 'not_supported').length
  const openCount = rows.length - evidencedCount
  const hasOverflow = stages.some((stage) => rows.filter((r) => r.stage === stage).length > ROWS)

  return (
    <YStack
      data-slot="science-hypotheses"
      gap="$3"
      p="$4"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="$panel"
      minW={0}
      maxW="100%"
    >
      <XStack items="flex-start" justify="space-between" flexWrap="wrap" gap="$2">
        <YStack flex={1} minW={0} gap={2}>
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Pre-registered hypotheses')}
          </Text>
          <Text fontSize="$1" color="$faint">
            {t('Falsifiable claims and H₀ null conditions registered before measurement')}
          </Text>
        </YStack>
        {rows.length > 0 ? (
          <XStack items="center" gap="$1.5" flexWrap="wrap">
            <XStack px="$2" py={2} rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
              <Text fontSize="$1" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                {rows.length} {t('filed')}
              </Text>
            </XStack>
            <XStack px="$2" py={2} rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
              <Text fontSize="$1" fontFamily="$mono" color="var(--state-success)" $platform-web={TABULAR}>
                {evidencedCount} {t('evidenced')}
              </Text>
            </XStack>
            <XStack px="$2" py={2} rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
              <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                {openCount} {t('open')}
              </Text>
            </XStack>
          </XStack>
        ) : null}
      </XStack>

      {rows.length === 0 ? (
        <Text fontSize="$2" color="$faint">
          {t('No hypothesis has been registered yet.')}
        </Text>
      ) : (
        <>
          <XStack gap="$2.5" flexWrap="wrap" items="stretch" minW={0} maxW="100%">
            {stages.map((stage) => {
              const Icon = icons[stage]
              const mine = rows.filter((r) => r.stage === stage)
              const visible = expanded ? mine : mine.slice(0, ROWS)
              return (
                <YStack
                  key={stage}
                  data-slot={`science-hypothesis-${stage}`}
                  flex={1}
                  flexBasis={185}
                  minW={0}
                  maxW="100%"
                  gap="$2"
                >
                  <XStack
                    items="center"
                    gap="$1.5"
                    pb="$1.5"
                    borderBottomWidth={1}
                    borderColor="$edge"
                  >
                    <Icon size={12} aria-hidden />
                    <Text fontSize="$1" fontWeight="600" color={stageTone(stage)} flex={1} numberOfLines={1}>
                      {names[stage]}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$ink" $platform-web={TABULAR}>
                      {mine.length}
                    </Text>
                  </XStack>

                  {visible.length === 0 ? (
                    <Text fontSize="$1" color="$faint">
                      —
                    </Text>
                  ) : (
                    visible.map((r) => {
                      const evCount = evidenceCounts.get(r.hypothesis.id) ?? 0
                      const dateStr = shortDate(r.hypothesis.registeredAt)
                      return (
                        <YStack
                          key={r.hypothesis.id}
                          data-slot={`hypothesis-card-${r.hypothesis.id}`}
                          gap="$1.5"
                          p="$2.5"
                          rounded="$3"
                          borderWidth={1}
                          borderColor="$edge"
                          bg="$sunken"
                          minW={0}
                        >
                          <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap">
                            <XStack px="$1.5" py={1} rounded="$2" bg="$hover" items="center" gap="$1">
                              <Text fontSize="$1" fontWeight="600" color={stageTone(stage)}>
                                {names[stage]}
                              </Text>
                            </XStack>
                            {dateStr ? (
                              <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                                {dateStr}
                              </Text>
                            ) : null}
                          </XStack>

                          <Text numberOfLines={3} fontSize="$2" color="$ink">
                            {r.hypothesis.statement}
                          </Text>

                          {r.hypothesis.nullHypothesis?.trim() ? (
                            <XStack gap="$1.5" items="flex-start">
                              <Text fontSize="$1" fontFamily="$mono" fontWeight="600" color="$faint" shrink={0}>
                                H₀
                              </Text>
                              <Text numberOfLines={2} fontSize="$1" color="$soft" flex={1} minW={0}>
                                {r.hypothesis.nullHypothesis}
                              </Text>
                            </XStack>
                          ) : (
                            <Text fontSize="$1" fontFamily="$mono" color="$faint">
                              {t('H₀ not specified')}
                            </Text>
                          )}

                          <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap" pt="$0.5">
                            <Text numberOfLines={1} fontSize="$1" color="$faint" flex={1} minW={0}>
                              {scientist(r.hypothesis.proposer)}
                            </Text>
                            <XStack items="center" gap="$1.5" flexWrap="wrap">
                              {evCount > 0 ? (
                                <Text fontSize="$1" fontFamily="$mono" color="$soft" $platform-web={TABULAR}>
                                  {evCount} {t('evidence')}
                                </Text>
                              ) : null}
                              {r.study ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  self="flex-start"
                                  onPress={() => openStudy(r.study!)}
                                >
                                  <Text fontSize="$1" fontFamily="$mono" $platform-web={TABULAR}>
                                    {r.study}
                                    {r.runs ? ` · ${r.runs} ${r.runs === 1 ? t('run') : t('runs')}` : ''}
                                  </Text>
                                </Button>
                              ) : (
                                <Text fontSize="$1" color="$faint">
                                  {t('Study not named')}
                                </Text>
                              )}
                            </XStack>
                          </XStack>
                        </YStack>
                      )
                    })
                  )}
                  {!expanded && mine.length > ROWS ? (
                    <Text fontSize="$1" fontFamily="$mono" color="$faint" $platform-web={TABULAR}>
                      +{mine.length - ROWS} {t('more')}
                    </Text>
                  ) : null}
                </YStack>
              )
            })}
          </XStack>

          {hasOverflow ? (
            <Button size="sm" variant="ghost" self="flex-start" onPress={() => setExpanded((v) => !v)}>
              {expanded ? t('Show fewer') : t('Show all hypotheses')}
            </Button>
          ) : null}
        </>
      )}
    </YStack>
  )
}
