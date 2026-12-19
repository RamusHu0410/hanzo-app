import { useI18n } from '@hanzo/i18n/react'
import { XStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import type { Evidence } from './scientists'

/** Full evidence is a build, a sample size, a score and a per-item artifact. Anything less says what is missing. */
export function EvidenceBadge({ evidence }: { evidence: Evidence }) {
  const { t } = useI18n()
  const names = { build: t('build'), n: t('sample size'), score: t('score'), items: t('per-item artifact') }
  const Icon = evidence.full ? ShieldCheck : ShieldAlert
  const label = evidence.full ? t('Full evidence') : `${t('Missing')} ${evidence.missing.map((k) => names[k]).join(', ')}`
  return (
    <XStack data-slot="evidence-badge" items="center" gap="$1.5" px="$2" py={2} rounded="$2" borderWidth={1} borderColor="$edge">
      <Icon size={12} aria-hidden />
      <Text fontSize="$1" color={evidence.full ? '$ink' : '$bad'}>{label}</Text>
    </XStack>
  )
}
