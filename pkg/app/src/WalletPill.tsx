'use client'

import { useI18n } from '@hanzo/i18n/react'
import { useIam } from '@hanzo/iam/react'
import { Text, XStack } from '@hanzo/gui'
import { Plus, Wallet } from 'lucide-react'
import { go, WALLET } from './lib/host'
import { cents } from './lib/org'
import { payPage } from './lib/pay'
import { org } from './lib/session'
import { useTier } from './lib/tier'
import { useDevMode } from './lib/dev-mode'

export function WalletPill({
  alwaysShow = false,
  compact = false,
  onOpenWallet,
}: {
  alwaysShow?: boolean
  compact?: boolean
  onOpenWallet?: () => void
}) {
  const { t } = useI18n()
  const [devMode] = useDevMode()
  const { isAuthenticated } = useIam()
  const currentOrg = org()
  const { tier, wrong } = useTier(isAuthenticated && Boolean(currentOrg), currentOrg)

  if (!isAuthenticated) return null
  const hasBalance = typeof tier?.balance?.effectiveAvailable === 'number'
  const positiveBalance = hasBalance && tier!.balance.effectiveAvailable > 0
  // Extra credits are merged into the live UsageControl hover breakdown so compact bars don't duplicate billing pills unless Developer mode is active.
  if (!alwaysShow && compact && !devMode) return null
  if (!alwaysShow && !positiveBalance && !devMode) return null

  const balance = hasBalance
    ? cents(tier!.balance.effectiveAvailable, tier!.balance.currency || 'usd')
    : wrong
      ? t('Wallet')
      : '…'

  const openWallet = (raw: unknown) => {
    const e = raw as {
      metaKey?: boolean
      ctrlKey?: boolean
      shiftKey?: boolean
      altKey?: boolean
      button?: number
      preventDefault?: () => void
    } | null
    if (e?.metaKey || e?.ctrlKey || e?.shiftKey || e?.altKey || (typeof e?.button === 'number' && e.button !== 0)) return
    e?.preventDefault?.()
    if (onOpenWallet) {
      onOpenWallet()
      return
    }
    go(WALLET)
  }

  return (
    <XStack
      render="a"
      {...{ href: WALLET, onClick: openWallet }}
      data-slot="wallet-pill"
      aria-label={t('Open Post-Quantum Wallet & DeFi · Credits: {balance}', { balance })}
      height={compact ? 26 : 30}
      px={compact ? '$2' : '$2.5'}
      gap="$1.5"
      rounded="$3"
      items="center"
      bg="var(--surface-card)"
      borderWidth={1}
      borderColor="$edge"
      cursor="pointer"
      hoverStyle={{ bg: '$hover' }}
      $platform-web={{ textDecoration: 'none' }}
    >
      <Wallet size={compact ? 12 : 13} color="var(--text-secondary)" aria-hidden />
      {!compact ? (
        <Text fontSize="$1" lineHeight={16} color="$aside" numberOfLines={1}>
          {t('Wallet')}
        </Text>
      ) : null}
      <Text fontSize="$1" lineHeight={16} fontWeight="600" color="$ink" fontVariant={['tabular-nums']} numberOfLines={1}>
        {balance}
      </Text>
      {!compact ? (
        <XStack
          render="a"
          {...{
            href: payPage('/amount/card', typeof window !== 'undefined' ? window.location.href : undefined),
            onClick: (raw: unknown) => {
              ;(raw as { stopPropagation?: () => void } | null)?.stopPropagation?.()
            },
          }}
          data-slot="wallet-pill-add-funds"
          height={20}
          px="$1.5"
          gap="$0.5"
          rounded="$2"
          items="center"
          bg="$raised"
          borderWidth={1}
          borderColor="$edge"
          $platform-web={{ textDecoration: 'none' }}
        >
          <Plus size={11} color="var(--foreground)" aria-hidden />
          <Text fontSize="$1" lineHeight={15} fontWeight="500" color="$ink" numberOfLines={1}>
            {t('Add funds')}
          </Text>
        </XStack>
      ) : null}
    </XStack>
  )
}
