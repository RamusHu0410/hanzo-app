'use client'

/**
 * Hanzo CapTable (`/captable`) — 100% clean-room, cross-platform `@hanzo/gui` +
 * `@hanzo/ui` equity ledger for ownership summary, stakeholders, share classes,
 * certificates/grants, SAFEs/notes, and funding rounds (HIP-1111).
 *
 * Canonical first-party API only (`/v1/captable/*`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import {
  Box,
  Button,
  Input,
  Progress,
  Separator,
  Skeleton,
  Text,
  View,
  XStack,
  YStack,
} from '@hanzo/ui'
import {
  Award,
  FileSpreadsheet,
  Layers,
  PieChart,
  Plus,
  RefreshCw,
  ScrollText,
  TrendingUp,
  Users,
} from 'lucide-react'
import { StateCard } from './StateCard'
import { plainly } from './failure'
import {
  createFundingRound,
  createStakeholder,
  getCapTableSummary,
  listCertificates,
  listConvertibles,
  listFundingRounds,
  listShareClasses,
  listStakeholders,
  type CapTableRequestContext,
  type CapTableSummary,
  type ConvertibleInstrument,
  type EquityCertificate,
  type FundingRound,
  type ShareClass,
  type Stakeholder,
  type StakeholderType,
} from './captable/api'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type CapTableTab = 'stakeholders' | 'classes' | 'certificates' | 'convertibles' | 'rounds'

const STAKEHOLDER_TYPES: readonly StakeholderType[] = ['FOUNDER', 'INVESTOR', 'EMPLOYEE', 'ADVISOR', 'ENTITY']

function formatShares(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

function formatUsd(cents: number): string {
  const dollars = cents / 100
  if (Math.abs(dollars) >= 1_000_000) {
    return `$${(dollars / 1_000_000).toFixed(2)}M`
  }
  return dollars.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: dollars < 100 ? 4 : 0,
  })
}

function formatPct(pct: number): string {
  return `${pct.toFixed(2)}%`
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <YStack
      p="$3.5"
      rounded="$4"
      bg="$panel"
      borderWidth={1}
      borderColor="$edge"
      gap="$1"
    >
      <Text fontSize="$1" fontWeight="500" color="$soft">
        {label}
      </Text>
      <Text fontSize="$5" fontWeight="600" fontFamily="$mono" color="$ink" numberOfLines={1}>
        {value}
      </Text>
      {sub ? (
        <Text fontSize="$1" color="$faint" numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </YStack>
  )
}

function CapTableSkeleton({ label }: { label: string }) {
  return (
    <YStack
      role="status"
      aria-busy={true}
      aria-label={label}
      data-slot="captable-loading"
      flex={1}
      minH={0}
      p="$4"
      gap="$4"
    >
      <Skeleton layout="block" width="35%" height={26} rounded="$2" />
      <View
        display="grid"
        gridTemplateColumns="repeat(2, 1fr)"
        $md={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
        gap="$3"
      >
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} layout="block" width="100%" height={84} rounded="$4" />
        ))}
      </View>
      <Skeleton layout="block" width="100%" height={220} rounded="$4" />
    </YStack>
  )
}

export interface CapTableProps {
  /** Optional request context override for tests & multi-surface hosts. */
  requestContext?: CapTableRequestContext
  /** Optional navigation callback. */
  onNavigate?: (path: string) => void
}

export function CapTable({ requestContext }: CapTableProps = {}) {
  const { t } = useI18n()
  const ctx = useMemo<CapTableRequestContext>(() => requestContext ?? {}, [requestContext])

  const [summary, setSummary] = useState<CapTableSummary | null>(null)
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>([])
  const [shareClasses, setShareClasses] = useState<ShareClass[]>([])
  const [certificates, setCertificates] = useState<EquityCertificate[]>([])
  const [convertibles, setConvertibles] = useState<ConvertibleInstrument[]>([])
  const [rounds, setRounds] = useState<FundingRound[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<CapTableTab>('stakeholders')

  // Add stakeholder form
  const [addingStakeholder, setAddingStakeholder] = useState(false)
  const [shName, setShName] = useState('')
  const [shEmail, setShEmail] = useState('')
  const [shType, setShType] = useState<StakeholderType>('INVESTOR')
  const [submittingStakeholder, setSubmittingStakeholder] = useState(false)

  // Create round form
  const [creatingRound, setCreatingRound] = useState(false)
  const [roundName, setRoundName] = useState('')
  const [roundPreMoney, setRoundPreMoney] = useState('')
  const [roundRaised, setRoundRaised] = useState('')
  const [submittingRound, setSubmittingRound] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [sum, sh, sc, certs, convs, rds] = await Promise.all([
        getCapTableSummary(ctx),
        listStakeholders(ctx),
        listShareClasses(ctx),
        listCertificates(ctx),
        listConvertibles(ctx),
        listFundingRounds(ctx),
      ])
      setSummary(sum)
      setStakeholders(sh)
      setShareClasses(sc)
      setCertificates(certs)
      setConvertibles(convs)
      setRounds(rds)
    } catch (err) {
      setError(plainly(err, t('your cap table'), t))
    } finally {
      setLoading(false)
    }
  }, [ctx, t])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const handleAddStakeholder = useCallback(async () => {
    const name = shName.trim()
    if (!name || submittingStakeholder) return
    setSubmittingStakeholder(true)
    setBanner(null)
    try {
      const created = await createStakeholder(
        { name, email: shEmail.trim() || undefined, type: shType },
        ctx,
      )
      setStakeholders((prev) => [created, ...prev])
      setShName('')
      setShEmail('')
      setAddingStakeholder(false)
      setBanner(t('Added stakeholder "{name}".', { name: created.name }))
    } catch (err) {
      setBanner(plainly(err, t('this stakeholder'), t))
    } finally {
      setSubmittingStakeholder(false)
    }
  }, [ctx, shEmail, shName, shType, submittingStakeholder, t])

  const handleCreateRound = useCallback(async () => {
    const name = roundName.trim()
    const preDollars = Number(roundPreMoney.replace(/[^0-9.]/g, ''))
    const raisedDollars = Number(roundRaised.replace(/[^0-9.]/g, ''))
    if (!name || !Number.isFinite(preDollars) || !Number.isFinite(raisedDollars) || submittingRound) return
    setSubmittingRound(true)
    setBanner(null)
    try {
      const created = await createFundingRound(
        {
          name,
          preMoneyValuationCents: Math.round(preDollars * 100),
          amountRaisedCents: Math.round(raisedDollars * 100),
          status: 'OPEN',
        },
        ctx,
      )
      setRounds((prev) => [created, ...prev])
      setRoundName('')
      setRoundPreMoney('')
      setRoundRaised('')
      setCreatingRound(false)
      setBanner(t('Created funding round "{name}".', { name: created.name }))
    } catch (err) {
      setBanner(plainly(err, t('this funding round'), t))
    } finally {
      setSubmittingRound(false)
    }
  }, [ctx, roundName, roundPreMoney, roundRaised, submittingRound, t])

  if (loading && !summary) {
    return <CapTableSkeleton label={t('Loading cap table')} />
  }

  if (error && !summary) {
    return (
      <YStack data-slot="captable-workspace" flex={1} minH={0} minW={0}>
        <StateCard
          kind="error"
          title={t('Could not load cap table')}
          detail={error}
          actionLabel={t('Retry')}
          onAction={() => void loadAll()}
          headingLevel="h1"
          dataSlot="captable-error"
        />
      </YStack>
    )
  }

  const isEmptyLedger =
    stakeholders.length === 0 &&
    shareClasses.length === 0 &&
    certificates.length === 0 &&
    convertibles.length === 0 &&
    rounds.length === 0 &&
    (summary?.totalIssuedShares ?? 0) === 0

  return (
    <YStack data-slot="captable-workspace" flex={1} minH={0} minW={0} overflow="hidden" bg="$background">
      {/* Header */}
      <XStack
        minH={50}
        shrink={0}
        items="center"
        justify="space-between"
        flexWrap="wrap"
        px="$3"
        py="$2"
        gap="$2"
        borderBottomWidth={1}
        borderColor="$edge"
        bg="$panel"
      >
        <XStack items="center" gap="$2">
          <PieChart size={17} color="var(--foreground)" aria-hidden />
          <Text render="h1" fontSize="$4" fontWeight="600" color="$ink">
            {summary?.companyName ? `${summary.companyName} · ${t('CapTable')}` : t('CapTable')}
          </Text>
        </XStack>
        <XStack items="center" gap="$2" flexWrap="wrap">
          <Button size="sm" variant="outline" data-slot="captable-refresh-btn" onClick={() => void loadAll()}>
            <RefreshCw size={13} aria-hidden />
            {t('Refresh')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-slot="captable-add-stakeholder-btn"
            onClick={() => {
              setActiveTab('stakeholders')
              setAddingStakeholder((prev) => !prev)
            }}
          >
            <Plus size={13} aria-hidden />
            {t('Add Stakeholder')}
          </Button>
          <Button
            size="sm"
            data-slot="captable-create-round-btn"
            onClick={() => {
              setActiveTab('rounds')
              setCreatingRound((prev) => !prev)
            }}
          >
            <Plus size={13} aria-hidden />
            {t('Create Round')}
          </Button>
        </XStack>
      </XStack>

      {banner ? (
        <XStack
          role="status"
          data-slot="captable-status-banner"
          px="$3"
          py="$2"
          items="center"
          justify="space-between"
          gap="$2"
          borderBottomWidth={1}
          borderColor="$edge"
          bg="$sunken"
        >
          <Text fontSize="$2" color="$ink">
            {banner}
          </Text>
          <Button size="sm" variant="ghost" onClick={() => setBanner(null)}>
            {t('Dismiss')}
          </Button>
        </XStack>
      ) : null}

      {isEmptyLedger && !addingStakeholder && !creatingRound ? (
        <StateCard
          kind="empty"
          title={t('No equity records yet')}
          detail={t('Add your first stakeholder or model a funding round to initialize the equity ledger.')}
          actionLabel={t('Add Stakeholder')}
          onAction={() => setAddingStakeholder(true)}
          dataSlot="captable-empty"
        />
      ) : (
        <YStack flex={1} minH={0} overflowY="auto" p="$4" gap="$4">
          {/* Ownership & Fully-Diluted Summary */}
          {summary ? (
            <YStack data-slot="captable-summary" gap="$3">
              <View
                display="grid"
                gridTemplateColumns="repeat(2, 1fr)"
                $md={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
                gap="$3"
              >
                <MetricCard
                  label={t('Fully Diluted Shares')}
                  value={formatShares(summary.fullyDilutedShares)}
                  sub={t('{issued} issued', { issued: formatShares(summary.totalIssuedShares) })}
                />
                <MetricCard
                  label={t('Authorized Shares')}
                  value={formatShares(summary.totalAuthorizedShares)}
                  sub={t('Pool avail: {avail}', { avail: formatShares(summary.optionPoolAvailable) })}
                />
                <MetricCard
                  label={t('Total Raised')}
                  value={formatUsd(summary.totalRaisedCents)}
                  sub={
                    summary.pricePerShareCents > 0
                      ? t('PPS {pps}', { pps: formatUsd(summary.pricePerShareCents) })
                      : undefined
                  }
                />
                <MetricCard
                  label={t('Latest Valuation')}
                  value={formatUsd(summary.latestValuationCents)}
                  sub={t('{count} stakeholders', { count: String(stakeholders.length) })}
                />
              </View>

              {summary.ownershipByClass.length > 0 ? (
                <YStack
                  data-slot="captable-ownership-breakdown"
                  p="$3.5"
                  rounded="$4"
                  bg="$panel"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$2.5"
                >
                  <Text fontSize="$2" fontWeight="600" color="$ink">
                    {t('Ownership by Share Class (Fully Diluted)')}
                  </Text>
                  <YStack gap="$2">
                    {summary.ownershipByClass.map((cls) => (
                      <YStack key={cls.shareClassId} gap="$1">
                        <XStack items="center" justify="space-between" gap="$2">
                          <Text fontSize="$2" color="$ink">
                            {cls.name}
                          </Text>
                          <XStack items="center" gap="$2">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {formatShares(cls.shares)}
                            </Text>
                            <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                              {formatPct(cls.ownershipPct)}
                            </Text>
                          </XStack>
                        </XStack>
                        <Progress value={Math.min(100, Math.max(0, cls.ownershipPct))} />
                      </YStack>
                    ))}
                  </YStack>
                </YStack>
              ) : null}
            </YStack>
          ) : null}

          {/* Tab Navigation */}
          <XStack data-slot="captable-tabs" gap="$1.5" flexWrap="wrap">
            {(
              [
                { id: 'stakeholders', label: t('Stakeholders'), count: stakeholders.length, icon: Users },
                { id: 'classes', label: t('Share Classes'), count: shareClasses.length, icon: Layers },
                { id: 'certificates', label: t('Certificates & Grants'), count: certificates.length, icon: Award },
                { id: 'convertibles', label: t('SAFEs & Notes'), count: convertibles.length, icon: ScrollText },
                { id: 'rounds', label: t('Funding Rounds'), count: rounds.length, icon: TrendingUp },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              const Icon = tab.icon
              return (
                <Box
                  key={tab.id}
                  render="button"
                  {...({ type: 'button', 'aria-pressed': active } as object)}
                  data-slot={`captable-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  px="$3"
                  py="$1.5"
                  rounded="$3"
                  borderWidth={1}
                  borderColor={active ? 'var(--border-strong)' : '$edge'}
                  bg={active ? '$raised' : '$panel'}
                  hoverStyle={{ bg: active ? '$raised' : '$hover' }}
                  cursor="pointer"
                  focusVisibleStyle={FOCUS_RING}
                >
                  <XStack items="center" gap="$1.5">
                    <Icon size={13} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$2" fontWeight={active ? '600' : '400'} color="$ink">
                      {tab.label}
                    </Text>
                    <Text fontSize="$1" fontFamily="$mono" color="$faint">
                      {tab.count}
                    </Text>
                  </XStack>
                </Box>
              )
            })}
          </XStack>

          <Separator />

          {/* Tab: Stakeholders */}
          {activeTab === 'stakeholders' ? (
            <YStack data-slot="captable-panel-stakeholders" gap="$3">
              {addingStakeholder ? (
                <YStack
                  data-slot="captable-add-stakeholder-form"
                  p="$3.5"
                  rounded="$4"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$3"
                >
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {t('Add Stakeholder')}
                  </Text>
                  <XStack gap="$2.5" flexWrap="wrap">
                    <Input
                      aria-label={t('Stakeholder name')}
                      placeholder={t('Ada Lovelace or Horizon Ventures')}
                      value={shName}
                      onChangeText={setShName}
                      flex={1}
                      minW={200}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Stakeholder email')}
                      placeholder="investor@fund.com"
                      value={shEmail}
                      onChangeText={setShEmail}
                      flex={1}
                      minW={200}
                      fontSize="$2"
                    />
                  </XStack>
                  <XStack gap="$1.5" flexWrap="wrap">
                    {STAKEHOLDER_TYPES.map((type) => {
                      const active = shType === type
                      return (
                        <Box
                          key={type}
                          render="button"
                          {...({ type: 'button', 'aria-pressed': active } as object)}
                          data-slot={`captable-stakeholder-type-${type.toLowerCase()}`}
                          onClick={() => setShType(type)}
                          px="$2.5"
                          py="$1"
                          rounded="$2"
                          borderWidth={1}
                          borderColor={active ? 'var(--border-strong)' : '$edge'}
                          bg={active ? '$raised' : '$panel'}
                          cursor="pointer"
                          focusVisibleStyle={FOCUS_RING}
                        >
                          <Text fontSize="$1" fontFamily="$mono" color="$ink">
                            {type}
                          </Text>
                        </Box>
                      )
                    })}
                  </XStack>
                  <XStack gap="$2" justify="flex-end">
                    <Button size="sm" variant="ghost" onClick={() => setAddingStakeholder(false)}>
                      {t('Cancel')}
                    </Button>
                    <Button
                      size="sm"
                      data-slot="captable-add-stakeholder-submit"
                      disabled={!shName.trim() || submittingStakeholder}
                      onClick={() => void handleAddStakeholder()}
                    >
                      {submittingStakeholder ? t('Saving…') : t('Save Stakeholder')}
                    </Button>
                  </XStack>
                </YStack>
              ) : null}

              {stakeholders.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No stakeholders yet')}
                  detail={t('Add founders, investors, employees, and advisors to track ownership.')}
                  actionLabel={t('Add Stakeholder')}
                  onAction={() => setAddingStakeholder(true)}
                  dataSlot="captable-stakeholders-empty"
                />
              ) : (
                <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                  {stakeholders.map((sh, idx) => (
                    <XStack
                      key={sh.id}
                      data-slot="captable-stakeholder-row"
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === stakeholders.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={180}>
                        <XStack items="center" gap="$2" flexWrap="wrap">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {sh.name}
                          </Text>
                          <XStack px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {sh.type}
                            </Text>
                          </XStack>
                        </XStack>
                        {sh.email ? (
                          <Text fontSize="$1" fontFamily="$mono" color="$faint">
                            {sh.email}
                          </Text>
                        ) : null}
                      </YStack>
                      <XStack items="center" gap="$4" flexWrap="wrap">
                        <YStack items="flex-end">
                          <Text fontSize="$1" color="$faint">
                            {t('Fully Diluted')}
                          </Text>
                          <Text fontSize="$2" fontFamily="$mono" color="$ink">
                            {formatShares(sh.fullyDilutedShares)}
                          </Text>
                        </YStack>
                        <YStack items="flex-end" minW={68}>
                          <Text fontSize="$1" color="$faint">
                            {t('Ownership')}
                          </Text>
                          <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                            {formatPct(sh.fullyDilutedPct)}
                          </Text>
                        </YStack>
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: Share Classes */}
          {activeTab === 'classes' ? (
            <YStack data-slot="captable-panel-classes" gap="$2.5">
              {shareClasses.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No share classes defined')}
                  detail={t('Common, Preferred, and Option Pool share classes appear here.')}
                  dataSlot="captable-classes-empty"
                />
              ) : (
                <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                  {shareClasses.map((sc, idx) => (
                    <XStack
                      key={sc.id}
                      data-slot="captable-class-row"
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === shareClasses.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={180}>
                        <XStack items="center" gap="$2">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {sc.name}
                          </Text>
                          <XStack px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {sc.type}
                            </Text>
                          </XStack>
                        </XStack>
                        {sc.liquidationPreference ? (
                          <Text fontSize="$1" color="$soft">
                            {t('Liquidation pref')}: {sc.liquidationPreference}
                          </Text>
                        ) : null}
                      </YStack>
                      <XStack items="center" gap="$4" flexWrap="wrap">
                        <YStack items="flex-end">
                          <Text fontSize="$1" color="$faint">
                            {t('Issued / Authorized')}
                          </Text>
                          <Text fontSize="$2" fontFamily="$mono" color="$ink">
                            {formatShares(sc.issuedShares)} / {formatShares(sc.authorizedShares)}
                          </Text>
                        </YStack>
                        {sc.pricePerShareCents !== undefined ? (
                          <YStack items="flex-end">
                            <Text fontSize="$1" color="$faint">
                              {t('Price / Share')}
                            </Text>
                            <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                              {formatUsd(sc.pricePerShareCents)}
                            </Text>
                          </YStack>
                        ) : null}
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: Certificates & Grants */}
          {activeTab === 'certificates' ? (
            <YStack data-slot="captable-panel-certificates" gap="$2.5">
              {certificates.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No certificates or option grants')}
                  detail={t('Issued share certificates, ISO/NSO option grants, RSUs, and warrants appear here.')}
                  dataSlot="captable-certificates-empty"
                />
              ) : (
                <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                  {certificates.map((cert, idx) => (
                    <XStack
                      key={cert.id}
                      data-slot="captable-certificate-row"
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === certificates.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={180}>
                        <XStack items="center" gap="$2" flexWrap="wrap">
                          <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                            {cert.certificateNumber}
                          </Text>
                          <Text fontSize="$2" color="$ink">
                            {cert.stakeholderName}
                          </Text>
                          <XStack px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {cert.kind}
                            </Text>
                          </XStack>
                        </XStack>
                        <Text fontSize="$1" color="$soft">
                          {cert.shareClassName} · {cert.status}
                        </Text>
                      </YStack>
                      <XStack items="center" gap="$4" flexWrap="wrap">
                        <YStack items="flex-end">
                          <Text fontSize="$1" color="$faint">
                            {t('Shares')}
                          </Text>
                          <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                            {formatShares(cert.shares)}
                          </Text>
                        </YStack>
                        {cert.vestedShares !== undefined ? (
                          <YStack items="flex-end">
                            <Text fontSize="$1" color="$faint">
                              {t('Vested')}
                            </Text>
                            <Text fontSize="$2" fontFamily="$mono" color="$soft">
                              {formatShares(cert.vestedShares)}
                            </Text>
                          </YStack>
                        ) : null}
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: SAFEs & Notes */}
          {activeTab === 'convertibles' ? (
            <YStack data-slot="captable-panel-convertibles" gap="$2.5">
              {convertibles.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No SAFEs or convertible notes')}
                  detail={t('Post-money SAFEs, pre-money SAFEs, and convertible notes appear here.')}
                  dataSlot="captable-convertibles-empty"
                />
              ) : (
                <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                  {convertibles.map((conv, idx) => (
                    <XStack
                      key={conv.id}
                      data-slot="captable-convertible-row"
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === convertibles.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={180}>
                        <XStack items="center" gap="$2" flexWrap="wrap">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {conv.stakeholderName}
                          </Text>
                          <XStack px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {conv.kind}
                            </Text>
                          </XStack>
                        </XStack>
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          {conv.valuationCapCents ? `${t('Cap')} ${formatUsd(conv.valuationCapCents)}` : t('Uncapped')}
                          {conv.discountPct ? ` · ${conv.discountPct}% ${t('discount')}` : ''}
                          {conv.interestRatePct ? ` · ${conv.interestRatePct}% APR` : ''}
                        </Text>
                      </YStack>
                      <XStack items="center" gap="$3">
                        <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                          {formatUsd(conv.principalCents)}
                        </Text>
                        <XStack px="$2" py="$0.5" rounded="$2" bg="$sunken">
                          <Text fontSize="$1" fontFamily="$mono" color="$soft">
                            {conv.status}
                          </Text>
                        </XStack>
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: Funding Rounds */}
          {activeTab === 'rounds' ? (
            <YStack data-slot="captable-panel-rounds" gap="$3">
              {creatingRound ? (
                <YStack
                  data-slot="captable-create-round-form"
                  p="$3.5"
                  rounded="$4"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$3"
                >
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {t('Create Funding Round')}
                  </Text>
                  <XStack gap="$2.5" flexWrap="wrap">
                    <Input
                      aria-label={t('Round name')}
                      placeholder={t('Series A')}
                      value={roundName}
                      onChangeText={setRoundName}
                      flex={1}
                      minW={160}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Pre-money valuation (USD)')}
                      placeholder={t('Pre-money USD (e.g. 20000000)')}
                      value={roundPreMoney}
                      onChangeText={setRoundPreMoney}
                      flex={1}
                      minW={180}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Amount raised (USD)')}
                      placeholder={t('Amount raised USD (e.g. 5000000)')}
                      value={roundRaised}
                      onChangeText={setRoundRaised}
                      flex={1}
                      minW={180}
                      fontSize="$2"
                    />
                  </XStack>
                  <XStack gap="$2" justify="flex-end">
                    <Button size="sm" variant="ghost" onClick={() => setCreatingRound(false)}>
                      {t('Cancel')}
                    </Button>
                    <Button
                      size="sm"
                      data-slot="captable-create-round-submit"
                      disabled={!roundName.trim() || !roundPreMoney.trim() || !roundRaised.trim() || submittingRound}
                      onClick={() => void handleCreateRound()}
                    >
                      {submittingRound ? t('Creating…') : t('Create Round')}
                    </Button>
                  </XStack>
                </YStack>
              ) : null}

              {rounds.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No funding rounds yet')}
                  detail={t('Record or model a priced financing round to track post-money valuation and dilution.')}
                  actionLabel={t('Create Round')}
                  onAction={() => setCreatingRound(true)}
                  dataSlot="captable-rounds-empty"
                />
              ) : (
                <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                  {rounds.map((rd, idx) => (
                    <XStack
                      key={rd.id}
                      data-slot="captable-round-row"
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === rounds.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={160}>
                        <XStack items="center" gap="$2">
                          <FileSpreadsheet size={14} color="var(--muted-foreground)" aria-hidden />
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {rd.name}
                          </Text>
                          <XStack px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {rd.status}
                            </Text>
                          </XStack>
                        </XStack>
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          {t('Pre')} {formatUsd(rd.preMoneyValuationCents)} → {t('Post')} {formatUsd(rd.postMoneyValuationCents)}
                        </Text>
                      </YStack>
                      <YStack items="flex-end">
                        <Text fontSize="$1" color="$faint">
                          {t('Raised')}
                        </Text>
                        <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                          {formatUsd(rd.amountRaisedCents)}
                        </Text>
                      </YStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}
        </YStack>
      )}
    </YStack>
  )
}

export default CapTable
