import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Text } from '@hanzo/ui'
import { Check, CircleDashed, CircleMinus, CircleX, Play } from 'lucide-react'
import { board, stages } from './board'
import type { Stage } from './board'
import { scientist } from './scientists'
import type { ExperimentRecord, HypothesisRecord, RunRecord, StudyRecord, WorkflowActivity } from './types'

const ROWS = 3
const icons = { registered: CircleDashed, running: Play, supported: Check, not_supported: CircleX, inconclusive: CircleMinus } as const

/** Registered, Running, then the Result in its three verdicts, newest first. */
export function HypothesisBoard({ hypotheses, studies, runs, experiments, jobs, openStudy }: {
  hypotheses: readonly HypothesisRecord[]
  studies: readonly StudyRecord[]
  runs: readonly RunRecord[]
  experiments: readonly ExperimentRecord[]
  jobs: readonly WorkflowActivity[]
  openStudy: (study: string) => void
}) {
  const { t } = useI18n()
  const rows = board(hypotheses, studies, runs, experiments, jobs)
  const names: Record<Stage, string> = {
    registered: t('Registered'), running: t('Running'), supported: t('Supported'),
    not_supported: t('Not supported'), inconclusive: t('Inconclusive'),
  }
  return (
    <YStack data-slot="science-hypotheses" flex={1} flexBasis={420} minW={280} gap="$2" p="$3" rounded="$3" borderWidth={1} borderColor="$edge">
      <Text fontSize="$3" fontWeight="600" color="$ink">{t('Hypotheses')}</Text>
      {rows.length === 0 ? <Text fontSize="$2" color="$quiet">{t('No hypothesis has been registered yet.')}</Text> : null}
      <XStack gap="$2" flexWrap="wrap">
        {stages.map((stage) => {
          const Icon = icons[stage]
          const mine = rows.filter((r) => r.stage === stage)
          return (
            <YStack key={stage} data-slot={`science-hypothesis-${stage}`} flex={1} flexBasis={120} minW={110} gap="$1.5">
              <XStack items="center" gap="$1.5">
                <Icon size={12} aria-hidden />
                <Text fontSize="$1" fontWeight="600" color="$ink" flex={1}>{names[stage]}</Text>
                <Text fontSize="$1" fontFamily="$mono" color="$ink">{mine.length}</Text>
              </XStack>
              {mine.slice(0, ROWS).map((r) => (
                <YStack key={r.hypothesis.id} gap={2} borderTopWidth={1} borderColor="$edge" pt="$1.5">
                  <Text numberOfLines={3} fontSize="$1" color="$ink">{r.hypothesis.statement}</Text>
                  <Text numberOfLines={1} fontSize="$1" color="$quiet">{scientist(r.hypothesis.proposer)}</Text>
                  {r.study ? (
                    <Button size="sm" variant="ghost" onPress={() => openStudy(r.study!)}>
                      {r.study}{r.runs ? ` · ${r.runs} ${r.runs === 1 ? t('run') : t('runs')}` : ''}
                    </Button>
                  ) : (
                    <Text fontSize="$1" color="$quiet">{t('Study not named')}</Text>
                  )}
                </YStack>
              ))}
              {mine.length > ROWS ? <Text fontSize="$1" color="$quiet">+{mine.length - ROWS} {t('more')}</Text> : null}
            </YStack>
          )
        })}
      </XStack>
    </YStack>
  )
}
