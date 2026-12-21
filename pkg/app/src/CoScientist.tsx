'use client'

/**
 * Native Co-Scientist / Co-Creation Surface (`Made for you. Built with you.`).
 *
 * Accessible from every one of the 99 Hanzo apps (app workspace shell, /beta
 * catalog cards & spotlight, and /science/evolution). Shows the app's canonical
 * HIP specification, honest Live/Beta status, Research & Development Objectives,
 * and a scoped contribution proposal builder with explicit honest disclosure:
 * it prepares a Markdown proposal for the user to copy and NEVER silently
 * enrolls agents, machines, or repo write access.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Bot, Check, Copy, Cpu, FlaskConical, GitBranch, Lightbulb } from 'lucide-react'
import { useI18n } from '@hanzo/i18n/react'
import { Button, Dialog, DialogContent, DialogTitle, Input, Text, XStack, YStack } from '@hanzo/ui'
import { CatalogAppIcon } from './CatalogAppIcon'
import { CATALOG_SUITE_HEADING, type CatalogApp } from './lib/catalog'

export const CONTRIBUTION_MODES = ['ideas', 'agents', 'compute'] as const
export type ContributionMode = (typeof CONTRIBUTION_MODES)[number]

export interface ContributionModeMeta {
  id: ContributionMode
  label: string
  detail: string
  scope: string
}

export const CONTRIBUTION_MODE_META: readonly ContributionModeMeta[] = [
  {
    id: 'ideas',
    label: 'Ideas & expertise',
    detail: 'Share domain workflows, UX edge cases, evaluation rubrics, or specification refinements.',
    scope: 'Specification feedback, repro cases, and design review against the canonical HIP.',
  },
  {
    id: 'agents',
    label: 'My AI agents',
    detail: 'Scope benchmark tasks, test suites, or code patches that your own agents can verify.',
    scope: 'Self-directed PRs or reproducible test artifacts; no automatic agent enrollment.',
  },
  {
    id: 'compute',
    label: "My machine's compute",
    detail: 'Outline opt-in local evaluation or benchmark runs under explicit resource ceilings.',
    scope: 'Manual policy planning only; opt-in node policy stays OFF by default in Hanzo Science.',
  },
]

const MODE_BY_ID: Readonly<Record<ContributionMode, ContributionModeMeta>> = {
  ideas: CONTRIBUTION_MODE_META[0]!,
  agents: CONTRIBUTION_MODE_META[1]!,
  compute: CONTRIBUTION_MODE_META[2]!,
}

/**
 * Build a clean, scoped Markdown contribution proposal for any of the 99 apps.
 * Pure and side-effect-free: prepares text for the user to inspect and copy.
 */
export function buildContributionProposal(
  app: CatalogApp,
  mode: ContributionMode,
  note = '',
): string {
  const meta = MODE_BY_ID[mode]
  const trimmedNote = note.trim()
  const lines = [
    `# Co-Scientist Contribution Proposal — ${app.name} (#${app.number})`,
    '',
    `- **App**: ${app.name} (\`${app.id}\`)`,
    `- **Status**: ${app.status === 'live' ? 'Live' : 'Beta'}`,
    `- **Suite**: ${app.suite}`,
    `- **Canonical Spec**: ${app.hip} (${app.hipUrl})`,
    `- **Tracking Issue**: ${app.issueUrl}`,
    `- **Evolution Lineage**: https://hanzo.app/science/evolution/${app.id}`,
    `- **Upstream / Source**: ${app.source.length > 0 ? app.source.join(', ') : 'Unassigned'} (${app.license})`,
    `- **Contribution Mode**: ${meta.label}`,
    `- **Mode Scope**: ${meta.scope}`,
    '',
    '## Research & Development Objectives',
    ...app.objectives.map((o) => `- ${o}`),
    '',
    '## Proposed Contribution',
    trimmedNote || '_Describe your proposed benchmark, spec improvement, reproduction, or PR scope here._',
    '',
    '> Disclosure: Prepares a scoped contribution proposal; does not enroll your agents or machine.',
  ]
  return lines.join('\n')
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch {
      return false
    }
  }
  return false
}

function ModeIcon({ mode }: { mode: ContributionMode }) {
  if (mode === 'ideas') return <Lightbulb size={15} aria-hidden />
  if (mode === 'agents') return <Bot size={15} aria-hidden />
  return <Cpu size={15} aria-hidden />
}

export function CoScientistDialog({
  open,
  onOpenChange,
  app,
  onOpenEvolution,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  app: CatalogApp | null
  onOpenEvolution?: (appId: string) => void
}) {
  const { t } = useI18n()
  const [mode, setMode] = useState<ContributionMode>('ideas')
  const [note, setNote] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) {
      setCopied(false)
      return
    }
    setCopied(false)
  }, [open, app?.id])

  const proposal = useMemo(
    () => (app ? buildContributionProposal(app, mode, note) : ''),
    [app, mode, note],
  )

  const handleCopy = useCallback(async () => {
    if (!proposal) return
    const ok = await copyText(proposal)
    if (ok) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2500)
    }
  }, [proposal])

  if (!app) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        maxW={640}
        width="calc(100vw - 24px)"
        rounded="$6"
        gap="$4"
        data-slot="coscientist-dialog"
        data-coscientist-app={app.id}
      >
        <YStack gap="$2">
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <XStack items="center" gap="$2">
              <FlaskConical size={16} color="var(--foreground)" aria-hidden />
              <Text fontSize="$2" fontWeight="500" color="$soft">
                {t('Co-scientist')}
              </Text>
            </XStack>
            <XStack items="center" gap="$1.5" flexWrap="wrap">
              <Text fontFamily="$mono" fontSize="$1" color="$aside">
                #{app.number}
              </Text>
              <XStack
                px="$2"
                py="$0.5"
                rounded={999}
                bg={app.status === 'live' ? '$raised' : '$sunken'}
                borderWidth={1}
                borderColor="$edge"
                data-slot="coscientist-status"
              >
                <Text fontSize="$1" fontWeight="500" color={app.status === 'live' ? '$ink' : '$soft'}>
                  {app.status === 'live' ? t('Live') : t('Beta')}
                </Text>
              </XStack>
              <XStack
                px="$2"
                py="$0.5"
                rounded={999}
                bg="$raised"
                borderWidth={1}
                borderColor="$edge"
                data-slot="coscientist-hip"
              >
                <Text fontFamily="$mono" fontSize="$1" color="$ink">
                  {app.hip}
                </Text>
              </XStack>
            </XStack>
          </XStack>

          <XStack items="center" gap="$3" pt="$1">
            <CatalogAppIcon id={app.id} size={40} framed decorative />
            <YStack gap="$0.5" flex={1} minW={0}>
              <DialogTitle data-slot="coscientist-headline">
                {t('Made for you. Built with you.')}
              </DialogTitle>
              <Text fontSize="$2" color="$soft" lineHeight="$3">
                {app.name} · {t(CATALOG_SUITE_HEADING[app.suite])} — {t(app.summary)}
              </Text>
            </YStack>
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap" pt="$1">
            <Button
              size="xs"
              variant="outline"
              rounded="$3"
              borderColor="var(--border-strong)"
              onPress={() => window.open(app.hipUrl, '_blank', 'noopener,noreferrer')}
              data-slot="coscientist-explore-hip"
            >
              <XStack items="center" gap="$1">
                <Text fontSize="$1" color="$ink">
                  {t('Explore HIP')} ({app.hip})
                </Text>
                <ArrowUpRight size={12} aria-hidden />
              </XStack>
            </Button>
            {onOpenEvolution ? (
              <Button
                size="xs"
                variant="outline"
                rounded="$3"
                borderColor="var(--border-strong)"
                onPress={() => {
                  onOpenChange(false)
                  onOpenEvolution(app.id)
                }}
                data-slot="coscientist-open-evolution"
              >
                <XStack items="center" gap="$1">
                  <GitBranch size={12} aria-hidden />
                  <Text fontSize="$1" color="$ink">
                    {t('Evolution lineage')}
                  </Text>
                </XStack>
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="ghost"
              rounded="$3"
              onPress={() => window.open(app.issueUrl, '_blank', 'noopener,noreferrer')}
              data-slot="coscientist-track-issue"
            >
              <XStack items="center" gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Track #{num}', { num: 588 + app.number })}
                </Text>
                <ArrowUpRight size={12} aria-hidden />
              </XStack>
            </Button>
          </XStack>
        </YStack>

        {/* Research & Development Objectives */}
        <YStack
          p="$3.5"
          rounded="$4"
          bg="$panel"
          borderWidth={1}
          borderColor="$edge"
          gap="$2"
          data-slot="coscientist-objectives"
        >
          <Text fontSize="$2" fontWeight="600" color="$ink">
            {t('Research & Development Objectives')}
          </Text>
          <YStack gap="$1.5">
            {app.objectives.map((objective, idx) => (
              <XStack key={idx} items="flex-start" gap="$2">
                <Text fontFamily="$mono" fontSize="$1" color="$aside" pt={2}>
                  0{idx + 1}
                </Text>
                <Text fontSize="$2" color="$soft" lineHeight="$3" flex={1}>
                  {t(objective)}
                </Text>
              </XStack>
            ))}
          </YStack>
          {app.source.length > 0 ? (
            <Text fontFamily="$mono" fontSize="$1" color="$aside" pt="$1">
              {t('Source')}: {app.source.join(', ')} · {app.license}
            </Text>
          ) : null}
        </YStack>

        {/* Contribution Mode Selector */}
        <YStack gap="$2" data-slot="coscientist-modes">
          <Text fontSize="$2" fontWeight="600" color="$ink">
            {t('How would you like to contribute?')}
          </Text>
          <XStack
            display="grid"
            gridTemplateColumns="repeat(3, minmax(0, 1fr))"
            $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)' }}
            gap="$2"
          >
            {CONTRIBUTION_MODE_META.map((item) => {
              const active = mode === item.id
              return (
                <YStack
                  key={item.id}
                  render="button"
                  aria-pressed={active}
                  data-slot={`coscientist-mode-${item.id}`}
                  data-selected={active ? 'true' : 'false'}
                  p="$3"
                  rounded="$4"
                  bg={active ? '$raised' : '$panel'}
                  borderWidth={1}
                  borderColor={active ? 'var(--foreground)' : '$edge'}
                  gap="$1.5"
                  cursor="pointer"
                  items="flex-start"
                  hoverStyle={{ bg: '$hover', borderColor: 'var(--border-strong)' }}
                  onClick={() => setMode(item.id)}
                >
                  <XStack items="center" gap="$1.5">
                    <ModeIcon mode={item.id} />
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {t(item.label)}
                    </Text>
                  </XStack>
                  <Text fontSize="$1" color="$soft" lineHeight="$2">
                    {t(item.detail)}
                  </Text>
                </YStack>
              )
            })}
          </XStack>
        </YStack>

        {/* Optional Scoped Note */}
        <YStack gap="$1.5">
          <Text fontSize="$1" fontWeight="500" color="$soft">
            {t('Optional focus or hypothesis')}
          </Text>
          <Input
            value={note}
            onChangeText={setNote}
            placeholder={t('e.g. Benchmark latency on 10k-row sheets or verify HIP edge case…')}
            aria-label={t('Optional focus or hypothesis')}
            data-slot="coscientist-note"
          />
        </YStack>

        {/* Copy Proposal Action + Honest Disclosure */}
        <YStack gap="$2" pt="$2" borderTopWidth={1} borderColor="$edge">
          <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
            <Button
              size="sm"
              variant="primary"
              rounded="$3"
              onPress={() => void handleCopy()}
              data-slot="coscientist-copy-proposal"
            >
              <XStack items="center" gap="$1.5">
                {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
                <Text fontSize="$2" fontWeight="500">
                  {copied ? t('Copied proposal') : t('Copy contribution proposal')}
                </Text>
              </XStack>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              rounded="$3"
              onPress={() => onOpenChange(false)}
              data-slot="coscientist-close"
            >
              {t('Done')}
            </Button>
          </XStack>
          <Text fontSize="$1" color="$aside" lineHeight="$2" data-slot="coscientist-disclosure">
            {t('Prepares a scoped contribution proposal; does not enroll your agents or machine.')}
          </Text>
        </YStack>
      </DialogContent>
    </Dialog>
  )
}
