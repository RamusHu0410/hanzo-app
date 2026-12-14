'use client'

/**
 * Hanzo CapTable (`/captable`) — 100% clean-room, cross-platform `@hanzo/gui` +
 * `@hanzo/ui` equity ledger covering all 31 `/v1/captable/*` routes:
 * ownership summary, stakeholders, share classes, shares/options/plans,
 * SAFEs/notes, funding rounds, Vesting Calculator, Exit Waterfall Simulator,
 * and CSV / OCF v1 export (HIP-1111).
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
  ArrowRightLeft,
  Award,
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  PieChart,
  Plus,
  RefreshCw,
  ScrollText,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react'
import { StateCard } from './StateCard'
import { plainly } from './failure'
import {
  addRoundInvestment,
  closeFundingRound,
  createConvertible,
  createFundingRound,
  createOptionPlan,
  createSafe,
  createShareClass,
  createStakeholder,
  deleteConvertible,
  deleteOption,
  deleteSafe,
  deleteShares,
  deleteStakeholder,
  getCapTableSummary,
  getCompany,
  grantOptions,
  issueShares,
  listConvertibles,
  listFundingRounds,
  listOptionPlans,
  listOptions,
  listSafes,
  listShareClasses,
  listShares,
  listStakeholders,
  transferShares,
  type CapTableCompany,
  type CapTableRequestContext,
  type CapTableSummary,
  type ConvertibleInstrument,
  type EquityCertificate,
  type FundingRound,
  type OptionPlan,
  type ShareClass,
  type ShareClassType,
  type Stakeholder,
  type StakeholderType,
} from './captable/api'
import {
  calculateVesting,
  exportCapTableCsv,
  exportCapTableOcf,
  simulateExitWaterfall,
  type WaterfallShareClassInput,
} from './captable/modeling'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type CapTableTab = 'stakeholders' | 'classes' | 'certificates' | 'convertibles' | 'rounds' | 'modeling'

const STAKEHOLDER_TYPES: readonly StakeholderType[] = [
  'FOUNDER',
  'INVESTOR',
  'EMPLOYEE',
  'ADVISOR',
  'OFFICER',
  'BOARD_MEMBER',
  'ENTITY',
]
const SHARE_CLASS_TYPES: readonly ShareClassType[] = ['COMMON', 'PREFERRED', 'OPTION_POOL']
const WATERFALL_PRESETS = [10_000_000, 25_000_000, 50_000_000, 100_000_000, 250_000_000] as const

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
    maximumFractionDigits: Math.abs(dollars) < 100 ? 4 : 0,
  })
}

function formatDollars(dollars: number): string {
  return formatUsd(Math.round(dollars * 100))
}

function formatPct(pct: number): string {
  return `${pct.toFixed(2)}%`
}

function parseNumeric(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '')
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return
  }
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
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

  const [company, setCompany] = useState<CapTableCompany | null>(null)
  const [summary, setSummary] = useState<CapTableSummary | null>(null)
  const [stakeholders, setStakeholders] = useState<Stakeholder[]>([])
  const [shareClasses, setShareClasses] = useState<ShareClass[]>([])
  const [optionPlans, setOptionPlans] = useState<OptionPlan[]>([])
  const [certificates, setCertificates] = useState<EquityCertificate[]>([])
  const [convertibles, setConvertibles] = useState<ConvertibleInstrument[]>([])
  const [rounds, setRounds] = useState<FundingRound[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<CapTableTab>('stakeholders')
  const [busy, setBusy] = useState(false)

  // Add stakeholder form
  const [addingStakeholder, setAddingStakeholder] = useState(false)
  const [shName, setShName] = useState('')
  const [shEmail, setShEmail] = useState('')
  const [shType, setShType] = useState<StakeholderType>('INVESTOR')

  // Create share class form
  const [addingClass, setAddingClass] = useState(false)
  const [scName, setScName] = useState('')
  const [scType, setScType] = useState<ShareClassType>('PREFERRED')
  const [scAuth, setScAuth] = useState('5000000')
  const [scPrice, setScPrice] = useState('1.00')
  const [scLiqPref, setScLiqPref] = useState('1x non-participating')

  // Issue shares / Transfer shares / Grant options / Option plan forms
  const [certAction, setCertAction] = useState<'none' | 'issue' | 'transfer' | 'option' | 'plan'>('none')
  const [certStakeholderId, setCertStakeholderId] = useState('')
  const [certToStakeholderId, setCertToStakeholderId] = useState('')
  const [certClassId, setCertClassId] = useState('')
  const [certShares, setCertShares] = useState('')
  const [certPrice, setCertPrice] = useState('')
  const [certCliffMonths, setCertCliffMonths] = useState('12')
  const [certTotalMonths, setCertTotalMonths] = useState('48')
  const [planName, setPlanName] = useState('')
  const [planAuth, setPlanAuth] = useState('2000000')

  // SAFEs & Convertible Notes form
  const [convAction, setConvAction] = useState<'none' | 'safe' | 'note'>('none')
  const [convHolder, setConvHolder] = useState('')
  const [convPrincipal, setConvPrincipal] = useState('')
  const [convCap, setConvCap] = useState('')
  const [convDiscount, setConvDiscount] = useState('20')
  const [convApr, setConvApr] = useState('6')

  // Funding rounds form
  const [creatingRound, setCreatingRound] = useState(false)
  const [roundName, setRoundName] = useState('')
  const [roundPreMoney, setRoundPreMoney] = useState('')
  const [roundRaised, setRoundRaised] = useState('')
  const [investingRoundId, setInvestingRoundId] = useState<string | null>(null)
  const [investStakeholderId, setInvestStakeholderId] = useState('')
  const [investAmount, setInvestAmount] = useState('')

  // Modeling: Vesting Calculator state
  const [vestShares, setVestShares] = useState('480000')
  const [vestStartDate, setVestStartDate] = useState('2025-01-01')
  const [vestAsOfDate, setVestAsOfDate] = useState('2026-07-01')
  const [vestCliff, setVestCliff] = useState('12')
  const [vestTotal, setVestTotal] = useState('48')

  // Modeling: Exit Waterfall Simulator state
  const [exitValuationInput, setExitValuationInput] = useState('50000000')

  const loadAll = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [sum, comp, sh, sc, plans, shares, options, safes, notes, rds] = await Promise.all([
        getCapTableSummary(ctx),
        getCompany(ctx).catch(() => null),
        listStakeholders(ctx),
        listShareClasses(ctx),
        listOptionPlans(ctx).catch(() => [] as OptionPlan[]),
        listShares(ctx).catch(() => [] as EquityCertificate[]),
        listOptions(ctx).catch(() => [] as EquityCertificate[]),
        listSafes(ctx).catch(() => [] as ConvertibleInstrument[]),
        listConvertibles(ctx).catch(() => [] as ConvertibleInstrument[]),
        listFundingRounds(ctx),
      ])

      // Merge SAFEs + Convertible Notes deduplicated by id
      const convById = new Map<string, ConvertibleInstrument>()
      for (const s of safes) convById.set(s.id, s)
      for (const n of notes) convById.set(n.id, n)

      // Merge Shares + Options deduplicated by id
      const certById = new Map<string, EquityCertificate>()
      for (const item of shares) certById.set(item.id, item)
      for (const item of options) certById.set(item.id, item)

      setCompany(comp)
      setSummary(sum)
      setStakeholders(sh)
      setShareClasses(sc)
      setOptionPlans(plans)
      setCertificates([...certById.values()])
      setConvertibles([...convById.values()])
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

  // Enrich stakeholders from summary.byStakeholder or certificates if raw stakeholder records omit computed totals.
  const enrichedStakeholders = useMemo<Stakeholder[]>(() => {
    const byId = new Map(summary?.byStakeholder.map((s) => [s.stakeholderId, s]) ?? [])
    return stakeholders.map((sh) => {
      const snap = byId.get(sh.id)
      if (!snap) return sh
      return {
        ...sh,
        type: sh.type === 'INVESTOR' && snap.type ? snap.type : sh.type,
        shares: sh.shares || snap.shares,
        options: sh.options || snap.options,
        fullyDilutedShares: sh.fullyDilutedShares || snap.fullyDilutedShares,
        ownershipPct: sh.ownershipPct || snap.ownershipPct,
        fullyDilutedPct: sh.fullyDilutedPct || snap.fullyDilutedPct,
      }
    })
  }, [stakeholders, summary?.byStakeholder])

  // Reconcile headline financial metrics so Latest Valuation, Total Raised, Pool Avail, and Class Breakdown never erroneously display 0 / $0.00.
  const derivedMetrics = useMemo(() => {
    const roundsTotalCents = rounds.reduce((acc, r) => acc + r.amountRaisedCents, 0)
    const convTotalCents = convertibles.reduce((acc, c) => acc + c.principalCents, 0)
    const latestRound = rounds[0] ?? null
    const latestRoundValCents = latestRound?.postMoneyValuationCents ?? 0
    const highestCapCents = convertibles.reduce((m, c) => Math.max(m, c.valuationCapCents ?? 0), 0)

    const totalRaisedCents =
      (summary?.totalRaisedCents ?? 0) > 0
        ? summary!.totalRaisedCents
        : roundsTotalCents > 0
          ? roundsTotalCents
          : convTotalCents

    const latestValuationCents =
      (summary?.latestValuationCents ?? 0) > 0
        ? summary!.latestValuationCents
        : latestRoundValCents > 0
          ? latestRoundValCents
          : highestCapCents

    const totalAuthorizedShares =
      (summary?.totalAuthorizedShares ?? 0) > 0
        ? summary!.totalAuthorizedShares
        : shareClasses.reduce((acc, c) => acc + c.authorizedShares, 0)

    const plansPoolAvailable = optionPlans.reduce(
      (acc, p) => acc + Math.max(0, p.availableShares > 0 ? p.availableShares : p.authorizedShares - p.grantedShares),
      0,
    )
    const poolShareClasses = shareClasses.filter(
      (c) => c.type === 'OPTION_POOL' || /option\s*pool|incentive\s*(plan|pool)|esop/i.test(c.name),
    )
    const classPoolAuthorized = poolShareClasses.reduce((acc, c) => acc + c.authorizedShares, 0)
    const classPoolIssued = poolShareClasses.reduce((acc, c) => acc + c.issuedShares, 0)
    const classPoolAvailable = Math.max(
      0,
      classPoolAuthorized - (classPoolIssued > 0 ? classPoolIssued : (summary?.grantedOptions ?? 0)),
    )

    const optionPoolAvailable =
      (summary?.optionPoolAvailable ?? 0) > 0
        ? summary!.optionPoolAvailable
        : plansPoolAvailable > 0
          ? plansPoolAvailable
          : classPoolAvailable

    const pricePerShareCents =
      (summary?.pricePerShareCents ?? 0) > 0
        ? summary!.pricePerShareCents
        : latestRound?.pricePerShareCents ?? 0

    // Map issued shares from shareClasses and active certificates so summary class bars never show 0 0.00%
    const shareClassById = new Map(shareClasses.map((sc) => [sc.id, sc]))
    const shareClassByName = new Map(shareClasses.map((sc) => [sc.name.toLowerCase(), sc]))
    const certSharesByClassId = new Map<string, number>()
    const certSharesByClassName = new Map<string, number>()
    for (const cert of certificates) {
      if (cert.status === 'CANCELLED') continue
      if (cert.shareClassId) {
        certSharesByClassId.set(cert.shareClassId, (certSharesByClassId.get(cert.shareClassId) ?? 0) + cert.shares)
      }
      if (cert.shareClassName) {
        const key = cert.shareClassName.toLowerCase()
        certSharesByClassName.set(key, (certSharesByClassName.get(key) ?? 0) + cert.shares)
      }
    }

    const baseClasses =
      summary && summary.ownershipByClass.length > 0
        ? summary.ownershipByClass.map((cls) => {
            const matchedClass =
              shareClassById.get(cls.shareClassId) ?? shareClassByName.get(cls.name.toLowerCase())
            const certShares =
              certSharesByClassId.get(cls.shareClassId) ??
              certSharesByClassName.get(cls.name.toLowerCase()) ??
              0
            const shares = cls.shares > 0 ? cls.shares : (matchedClass?.issuedShares || certShares)
            return {
              ...cls,
              shares,
              authorizedShares: cls.authorizedShares ?? matchedClass?.authorizedShares,
            }
          })
        : shareClasses.map((sc) => {
            const certShares =
              certSharesByClassId.get(sc.id) ?? certSharesByClassName.get(sc.name.toLowerCase()) ?? 0
            return {
              shareClassId: sc.id,
              name: sc.name,
              type: sc.type,
              shares: sc.issuedShares > 0 ? sc.issuedShares : certShares,
              authorizedShares: sc.authorizedShares,
              ownershipPct: 0,
            }
          })

    const sumClassShares = baseClasses.reduce((acc, c) => acc + c.shares, 0)
    const fullyDilutedShares =
      (summary?.fullyDilutedShares ?? 0) > 0 ? summary!.fullyDilutedShares : sumClassShares
    const pctDenom = fullyDilutedShares > 0 ? fullyDilutedShares : sumClassShares

    const ownershipByClass = baseClasses.map((cls) => ({
      ...cls,
      ownershipPct:
        cls.ownershipPct > 0 || cls.shares === 0
          ? cls.ownershipPct
          : pctDenom > 0
            ? (cls.shares / pctDenom) * 100
            : 0,
    }))

    return {
      companyName: company?.name || summary?.companyName,
      totalAuthorizedShares,
      totalIssuedShares: summary?.totalIssuedShares ?? 0,
      fullyDilutedShares,
      optionPoolAvailable,
      totalRaisedCents,
      latestValuationCents,
      pricePerShareCents,
      ownershipByClass,
    }
  }, [certificates, company?.name, convertibles, optionPlans, rounds, shareClasses, summary])

  // Vesting calculation
  const vestingResult = useMemo(
    () =>
      calculateVesting({
        totalShares: parseNumeric(vestShares),
        startDate: vestStartDate,
        asOfDate: vestAsOfDate,
        cliffMonths: parseNumeric(vestCliff),
        totalMonths: parseNumeric(vestTotal),
      }),
    [vestAsOfDate, vestCliff, vestShares, vestStartDate, vestTotal],
  )

  // Waterfall simulation derived from live share classes, certificates & SAFEs
  const waterfallResult = useMemo(() => {
    const exitDollars = parseNumeric(exitValuationInput)
    const wfClasses: WaterfallShareClassInput[] = shareClasses
      .filter((sc) => sc.issuedShares > 0)
      .map((sc) => ({
        id: sc.id,
        name: sc.name,
        type: sc.type,
        shares: sc.issuedShares,
        pricePerShare: (sc.pricePerShareCents ?? 0) / 100,
        liquidationMultiple: sc.liquidationMultiple ?? (sc.type === 'PREFERRED' ? 1 : 0),
        participating: Boolean(sc.participating),
        participationCapMultiple: sc.participationCapMultiple ?? null,
        seniority: sc.seniority ?? (sc.type === 'PREFERRED' ? 1 : 0),
      }))

    // Fall back to summary.ownershipByClass if shareClasses wasn't populated
    const effectiveClasses: WaterfallShareClassInput[] =
      wfClasses.length > 0
        ? wfClasses
        : derivedMetrics.ownershipByClass
            .filter((c) => c.shares > 0)
            .map((c) => ({
              id: c.shareClassId,
              name: c.name,
              type: c.type,
              shares: c.shares,
              pricePerShare: c.type === 'PREFERRED' ? (derivedMetrics.pricePerShareCents || 100) / 100 : 0,
              liquidationMultiple: c.type === 'PREFERRED' ? 1 : 0,
              participating: false,
              seniority: c.type === 'PREFERRED' ? 1 : 0,
            }))

    const holdingsByStakeholder = new Map<string, Map<string, number>>()
    for (const cert of certificates) {
      if (cert.status === 'CANCELLED') continue
      const classId = cert.shareClassId || effectiveClasses.find((c) => c.name === cert.shareClassName)?.id
      if (!cert.stakeholderId || !classId) continue
      const map = holdingsByStakeholder.get(cert.stakeholderId) ?? new Map<string, number>()
      map.set(classId, (map.get(classId) ?? 0) + cert.shares)
      holdingsByStakeholder.set(cert.stakeholderId, map)
    }

    const wfStakeholders = enrichedStakeholders
      .map((sh) => {
        const hm = holdingsByStakeholder.get(sh.id)
        const holdings = hm
          ? [...hm.entries()].map(([shareClassId, shares]) => ({ shareClassId, shares }))
          : sh.fullyDilutedShares > 0 && effectiveClasses[0]
            ? [{ shareClassId: effectiveClasses[0].id, shares: sh.fullyDilutedShares }]
            : []
        return { id: sh.id, name: sh.name, holdings }
      })
      .filter((s) => s.holdings.length > 0)

    const wfSafes = convertibles
      .filter((c) => c.status === 'OUTSTANDING')
      .map((c) => ({
        id: c.id,
        stakeholderId: c.stakeholderId,
        stakeholderName: c.stakeholderName,
        principal: c.principalCents / 100,
        valuationCap: c.valuationCapCents !== undefined ? c.valuationCapCents / 100 : undefined,
        discountPct: c.discountPct,
        kind: c.kind,
      }))

    return simulateExitWaterfall({
      exitValuation: exitDollars,
      shareClasses: effectiveClasses,
      safes: wfSafes,
      stakeholders: wfStakeholders,
    })
  }, [certificates, convertibles, derivedMetrics, enrichedStakeholders, exitValuationInput, shareClasses])

  // ── Write Handlers ──────────────────────────────────────────────────────

  const handleAddStakeholder = useCallback(async () => {
    const name = shName.trim()
    if (!name || busy) return
    setBusy(true)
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
      setBusy(false)
    }
  }, [busy, ctx, shEmail, shName, shType, t])

  const handleDeleteStakeholder = useCallback(
    async (sh: Stakeholder) => {
      if (busy) return
      setBusy(true)
      setBanner(null)
      try {
        await deleteStakeholder(sh.id, ctx)
        setStakeholders((prev) => prev.filter((item) => item.id !== sh.id))
        setBanner(t('Removed stakeholder "{name}".', { name: sh.name }))
      } catch (err) {
        setBanner(plainly(err, t('this stakeholder'), t))
      } finally {
        setBusy(false)
      }
    },
    [busy, ctx, t],
  )

  const handleCreateShareClass = useCallback(async () => {
    const name = scName.trim()
    const authorizedShares = Math.round(parseNumeric(scAuth))
    if (!name || authorizedShares <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const created = await createShareClass(
        {
          name,
          type: scType,
          authorizedShares,
          pricePerShare: parseNumeric(scPrice) || undefined,
          liquidationPreference: scType === 'PREFERRED' ? scLiqPref.trim() || '1x non-participating' : undefined,
        },
        ctx,
      )
      setShareClasses((prev) => [...prev, created])
      setScName('')
      setAddingClass(false)
      setBanner(t('Created share class "{name}".', { name: created.name }))
    } catch (err) {
      setBanner(plainly(err, t('this share class'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, ctx, scAuth, scLiqPref, scName, scPrice, scType, t])

  const handleIssueShares = useCallback(async () => {
    const shId = certStakeholderId || stakeholders[0]?.id || ''
    const scId = certClassId || shareClasses[0]?.id || ''
    const shares = Math.round(parseNumeric(certShares))
    if (!shId || !scId || shares <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const created = await issueShares(
        {
          stakeholderId: shId,
          shareClassId: scId,
          shares,
          pricePerShare: parseNumeric(certPrice) || undefined,
        },
        ctx,
      )
      setCertificates((prev) => [created, ...prev])
      setCertShares('')
      setCertPrice('')
      setCertAction('none')
      setBanner(t('Issued {shares} shares.', { shares: formatShares(shares) }))
    } catch (err) {
      setBanner(plainly(err, t('this share issuance'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, certClassId, certPrice, certShares, certStakeholderId, ctx, shareClasses, stakeholders, t])

  const handleTransferShares = useCallback(async () => {
    const fromId = certStakeholderId || stakeholders[0]?.id || ''
    const toId = certToStakeholderId || stakeholders[1]?.id || ''
    const scId = certClassId || shareClasses[0]?.id || ''
    const shares = Math.round(parseNumeric(certShares))
    if (!fromId || !toId || fromId === toId || !scId || shares <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      await transferShares(
        {
          fromStakeholderId: fromId,
          toStakeholderId: toId,
          shareClassId: scId,
          shares,
          pricePerShare: parseNumeric(certPrice) || undefined,
        },
        ctx,
      )
      setCertShares('')
      setCertPrice('')
      setCertAction('none')
      setBanner(t('Transferred {shares} shares.', { shares: formatShares(shares) }))
      void loadAll()
    } catch (err) {
      setBanner(plainly(err, t('this share transfer'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, certClassId, certPrice, certShares, certStakeholderId, certToStakeholderId, ctx, loadAll, shareClasses, stakeholders, t])

  const handleGrantOptions = useCallback(async () => {
    const shId = certStakeholderId || stakeholders[0]?.id || ''
    const shares = Math.round(parseNumeric(certShares))
    if (!shId || shares <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const created = await grantOptions(
        {
          stakeholderId: shId,
          planId: optionPlans[0]?.id,
          shareClassId: certClassId || shareClasses[0]?.id,
          shares,
          exercisePrice: parseNumeric(certPrice) || undefined,
          cliffMonths: Math.round(parseNumeric(certCliffMonths)) || 12,
          totalMonths: Math.round(parseNumeric(certTotalMonths)) || 48,
        },
        ctx,
      )
      setCertificates((prev) => [created, ...prev])
      setCertShares('')
      setCertPrice('')
      setCertAction('none')
      setBanner(t('Granted {shares} options.', { shares: formatShares(shares) }))
    } catch (err) {
      setBanner(plainly(err, t('this option grant'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, certClassId, certCliffMonths, certPrice, certShares, certStakeholderId, certTotalMonths, ctx, optionPlans, shareClasses, stakeholders, t])

  const handleCreateOptionPlan = useCallback(async () => {
    const name = planName.trim()
    const authorizedShares = Math.round(parseNumeric(planAuth))
    if (!name || authorizedShares <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const created = await createOptionPlan(
        {
          name,
          shareClassId: shareClasses.find((c) => c.type === 'OPTION_POOL')?.id ?? shareClasses[0]?.id,
          authorizedShares,
        },
        ctx,
      )
      setOptionPlans((prev) => [created, ...prev])
      setPlanName('')
      setCertAction('none')
      setBanner(t('Created option plan "{name}".', { name: created.name }))
    } catch (err) {
      setBanner(plainly(err, t('this option plan'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, ctx, planAuth, planName, shareClasses, t])

  const handleDeleteCertificate = useCallback(
    async (cert: EquityCertificate) => {
      if (busy) return
      setBusy(true)
      setBanner(null)
      try {
        if (cert.kind === 'OPTION_GRANT' || cert.kind === 'RSU') {
          await deleteOption(cert.id, ctx)
        } else {
          await deleteShares(cert.id, ctx)
        }
        setCertificates((prev) => prev.filter((c) => c.id !== cert.id))
        setBanner(t('Cancelled {num}.', { num: cert.certificateNumber }))
      } catch (err) {
        setBanner(plainly(err, t('this security'), t))
      } finally {
        setBusy(false)
      }
    },
    [busy, ctx, t],
  )

  const handleCreateConvertible = useCallback(async () => {
    const holder = convHolder.trim()
    const principal = parseNumeric(convPrincipal)
    if (!holder || principal <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const cap = parseNumeric(convCap) || undefined
      const discountPct = parseNumeric(convDiscount) || undefined
      const created =
        convAction === 'safe'
          ? await createSafe(
              {
                stakeholderName: holder,
                kind: 'SAFE_POST_MONEY',
                principal,
                valuationCap: cap,
                discountPct,
              },
              ctx,
            )
          : await createConvertible(
              {
                stakeholderName: holder,
                kind: 'CONVERTIBLE_NOTE',
                principal,
                valuationCap: cap,
                discountPct,
                interestRatePct: parseNumeric(convApr) || undefined,
              },
              ctx,
            )
      setConvertibles((prev) => [created, ...prev])
      setConvHolder('')
      setConvPrincipal('')
      setConvCap('')
      setConvAction('none')
      setBanner(t('Recorded {kind} for "{name}".', { kind: created.kind, name: created.stakeholderName }))
    } catch (err) {
      setBanner(plainly(err, t('this convertible instrument'), t))
    } finally {
      setBusy(false)
    }
  }, [busy, convAction, convApr, convCap, convDiscount, convHolder, convPrincipal, ctx, t])

  const handleDeleteConvertible = useCallback(
    async (conv: ConvertibleInstrument) => {
      if (busy) return
      setBusy(true)
      setBanner(null)
      try {
        if (conv.kind === 'CONVERTIBLE_NOTE') {
          await deleteConvertible(conv.id, ctx)
        } else {
          await deleteSafe(conv.id, ctx)
        }
        setConvertibles((prev) => prev.filter((c) => c.id !== conv.id))
        setBanner(t('Removed convertible for "{name}".', { name: conv.stakeholderName }))
      } catch (err) {
        setBanner(plainly(err, t('this convertible'), t))
      } finally {
        setBusy(false)
      }
    },
    [busy, ctx, t],
  )

  const handleCreateRound = useCallback(async () => {
    const name = roundName.trim()
    const preDollars = parseNumeric(roundPreMoney)
    const raisedDollars = parseNumeric(roundRaised)
    if (!name || preDollars <= 0 || raisedDollars <= 0 || busy) return
    setBusy(true)
    setBanner(null)
    try {
      const created = await createFundingRound(
        {
          name,
          preMoneyValuation: preDollars,
          amountRaised: raisedDollars,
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
      setBusy(false)
    }
  }, [busy, ctx, roundName, roundPreMoney, roundRaised, t])

  const handleAddInvestment = useCallback(
    async (roundId: string) => {
      const shId = investStakeholderId || stakeholders[0]?.id || ''
      const amount = parseNumeric(investAmount)
      if (!shId || amount <= 0 || busy) return
      setBusy(true)
      setBanner(null)
      try {
        await addRoundInvestment(roundId, { stakeholderId: shId, amount }, ctx)
        setInvestingRoundId(null)
        setInvestAmount('')
        setBanner(t('Recorded {amount} investment.', { amount: formatDollars(amount) }))
        void loadAll()
      } catch (err) {
        setBanner(plainly(err, t('this investment'), t))
      } finally {
        setBusy(false)
      }
    },
    [busy, ctx, investAmount, investStakeholderId, loadAll, stakeholders, t],
  )

  const handleCloseRound = useCallback(
    async (rd: FundingRound) => {
      if (busy) return
      setBusy(true)
      setBanner(null)
      try {
        const closed = await closeFundingRound(rd.id, {}, ctx)
        setRounds((prev) => prev.map((r) => (r.id === rd.id ? { ...r, ...closed, status: 'CLOSED' } : r)))
        setBanner(t('Closed funding round "{name}".', { name: rd.name }))
      } catch (err) {
        setBanner(plainly(err, t('this funding round'), t))
      } finally {
        setBusy(false)
      }
    },
    [busy, ctx, t],
  )

  const handleExportCsv = useCallback(() => {
    const csv = exportCapTableCsv({
      company,
      summary,
      stakeholders: enrichedStakeholders,
      shareClasses,
      certificates,
      convertibles,
      rounds,
    })
    triggerFileDownload('captable-export.csv', csv, 'text/csv;charset=utf-8')
    setBanner(t('Exported cap table CSV ({rows} stakeholders, {classes} classes).', {
      rows: String(enrichedStakeholders.length),
      classes: String(shareClasses.length),
    }))
  }, [certificates, company, convertibles, enrichedStakeholders, rounds, shareClasses, summary, t])

  const handleExportOcf = useCallback(() => {
    const ocf = exportCapTableOcf({
      company,
      summary,
      stakeholders: enrichedStakeholders,
      shareClasses,
      certificates,
      convertibles,
      rounds,
    })
    triggerFileDownload('captable-ocf-v1.json', JSON.stringify(ocf, null, 2), 'application/json;charset=utf-8')
    setBanner(t('Exported Open Cap Table Format (OCF v1.0.0) package.'))
  }, [certificates, company, convertibles, enrichedStakeholders, rounds, shareClasses, summary, t])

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
    derivedMetrics.totalIssuedShares === 0

  return (
    <YStack data-slot="captable-workspace" flex={1} minH={0} minW={0} overflow="hidden" bg="$background">
      {/* Row 1: Top workspace title bar (reserves top-right inset for floating host chrome) */}
      <XStack
        data-slot="workspace-bar"
        minH={50}
        shrink={0}
        items="center"
        justify="space-between"
        px="$3"
        py="$2"
        gap="$2"
        borderBottomWidth={1}
        borderColor="$edge"
        bg="$panel"
      >
        <XStack items="center" gap="$2" minW={0} flex={1}>
          <PieChart size={17} color="var(--foreground)" aria-hidden />
          <Text render="h1" fontSize="$4" fontWeight="600" color="$ink" numberOfLines={1}>
            {derivedMetrics.companyName ? `${derivedMetrics.companyName} · ${t('CapTable')}` : t('CapTable')}
          </Text>
        </XStack>
      </XStack>

      {/* Row 2: Dedicated action toolbar — never collides with top-right pill on desktop & wraps cleanly on 390px mobile */}
      <XStack
        data-slot="captable-toolbar"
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

        <XStack items="center" gap="$2" flexWrap="wrap">
          <Button size="sm" variant="outline" data-slot="captable-export-csv-btn" onClick={handleExportCsv}>
            <Download size={13} aria-hidden />
            {t('Export CSV')}
          </Button>
          <Button size="sm" variant="outline" data-slot="captable-export-ocf-btn" onClick={handleExportOcf}>
            <Download size={13} aria-hidden />
            {t('Export OCF')}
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

      {isEmptyLedger && !addingStakeholder && !creatingRound && activeTab !== 'modeling' ? (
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
                  value={formatShares(derivedMetrics.fullyDilutedShares)}
                  sub={t('{issued} issued', { issued: formatShares(derivedMetrics.totalIssuedShares) })}
                />
                <MetricCard
                  label={t('Authorized Shares')}
                  value={formatShares(derivedMetrics.totalAuthorizedShares)}
                  sub={t('Pool avail: {avail}', { avail: formatShares(derivedMetrics.optionPoolAvailable) })}
                />
                <MetricCard
                  label={t('Total Raised')}
                  value={formatUsd(derivedMetrics.totalRaisedCents)}
                  sub={
                    derivedMetrics.pricePerShareCents > 0
                      ? t('PPS {pps}', { pps: formatUsd(derivedMetrics.pricePerShareCents) })
                      : undefined
                  }
                />
                <MetricCard
                  label={t('Latest Valuation')}
                  value={formatUsd(derivedMetrics.latestValuationCents)}
                  sub={t('{count} stakeholders', { count: String(enrichedStakeholders.length) })}
                />
              </View>

              {derivedMetrics.ownershipByClass.length > 0 ? (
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
                    {derivedMetrics.ownershipByClass.map((cls) => (
                      <YStack
                        key={cls.shareClassId || cls.name}
                        data-slot="captable-ownership-row"
                        data-class-id={cls.shareClassId}
                        gap="$1"
                      >
                        <XStack items="center" justify="space-between" gap="$2">
                          <Text fontSize="$2" color="$ink">
                            {cls.name}
                          </Text>
                          <XStack items="center" gap="$1.5">
                            <Text fontSize="$1" fontFamily="$mono" color="$soft">
                              {formatShares(cls.shares)} ·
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
                { id: 'stakeholders', label: t('Stakeholders'), count: enrichedStakeholders.length, icon: Users },
                { id: 'classes', label: t('Share Classes'), count: shareClasses.length, icon: Layers },
                { id: 'certificates', label: t('Shares & Options'), count: certificates.length, icon: Award },
                { id: 'convertibles', label: t('SAFEs & Notes'), count: convertibles.length, icon: ScrollText },
                { id: 'rounds', label: t('Funding Rounds'), count: rounds.length, icon: TrendingUp },
                { id: 'modeling', label: t('Modeling'), count: null, icon: Calculator },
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
                    {tab.count !== null ? (
                      <Text fontSize="$1" fontFamily="$mono" color="$faint">
                        {tab.count}
                      </Text>
                    ) : null}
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
                      disabled={!shName.trim() || busy}
                      onClick={() => void handleAddStakeholder()}
                    >
                      {busy ? t('Saving…') : t('Save Stakeholder')}
                    </Button>
                  </XStack>
                </YStack>
              ) : null}

              {enrichedStakeholders.length === 0 ? (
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
                  {enrichedStakeholders.map((sh, idx) => (
                    <XStack
                      key={sh.id}
                      data-slot="captable-stakeholder-row"
                      data-stakeholder-id={sh.id}
                      items="center"
                      justify="space-between"
                      gap="$3"
                      flexWrap="wrap"
                      px="$3.5"
                      py="$2.5"
                      borderBottomWidth={idx === enrichedStakeholders.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <YStack gap="$0.5" flex={1} minW={180}>
                        <XStack items="center" gap="$2" flexWrap="wrap">
                          <Text fontSize="$2" fontWeight="600" color="$ink">
                            {sh.name}
                          </Text>
                          <XStack data-slot="captable-stakeholder-role" px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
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
                      <XStack items="center" gap="$3" flexWrap="wrap">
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
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('Delete stakeholder')}
                          disabled={busy}
                          onClick={() => void handleDeleteStakeholder(sh)}
                        >
                          <Trash2 size={13} aria-hidden />
                        </Button>
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: Share Classes */}
          {activeTab === 'classes' ? (
            <YStack data-slot="captable-panel-classes" gap="$3">
              <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Share Classes')}
                </Text>
                <Button
                  size="sm"
                  variant="outline"
                  data-slot="captable-add-class-btn"
                  onClick={() => setAddingClass((v) => !v)}
                >
                  <Plus size={13} aria-hidden />
                  {t('New Share Class')}
                </Button>
              </XStack>

              {addingClass ? (
                <YStack
                  data-slot="captable-add-class-form"
                  p="$3.5"
                  rounded="$4"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$3"
                >
                  <XStack gap="$2.5" flexWrap="wrap">
                    <Input
                      aria-label={t('Share class name')}
                      placeholder={t('Series A Preferred')}
                      value={scName}
                      onChangeText={setScName}
                      flex={1}
                      minW={180}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Authorized shares')}
                      placeholder={t('Authorized shares')}
                      value={scAuth}
                      onChangeText={setScAuth}
                      flex={1}
                      minW={140}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Price per share (USD)')}
                      placeholder={t('Price / share USD')}
                      value={scPrice}
                      onChangeText={setScPrice}
                      flex={1}
                      minW={140}
                      fontSize="$2"
                    />
                  </XStack>
                  <XStack gap="$1.5" flexWrap="wrap" items="center">
                    {SHARE_CLASS_TYPES.map((ct) => {
                      const active = scType === ct
                      return (
                        <Box
                          key={ct}
                          render="button"
                          {...({ type: 'button', 'aria-pressed': active } as object)}
                          onClick={() => setScType(ct)}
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
                            {ct}
                          </Text>
                        </Box>
                      )
                    })}
                    {scType === 'PREFERRED' ? (
                      <Input
                        aria-label={t('Liquidation preference')}
                        placeholder={t('1x non-participating')}
                        value={scLiqPref}
                        onChangeText={setScLiqPref}
                        flex={1}
                        minW={180}
                        fontSize="$2"
                      />
                    ) : null}
                  </XStack>
                  <XStack gap="$2" justify="flex-end">
                    <Button size="sm" variant="ghost" onClick={() => setAddingClass(false)}>
                      {t('Cancel')}
                    </Button>
                    <Button
                      size="sm"
                      data-slot="captable-add-class-submit"
                      disabled={!scName.trim() || busy}
                      onClick={() => void handleCreateShareClass()}
                    >
                      {busy ? t('Saving…') : t('Create Share Class')}
                    </Button>
                  </XStack>
                </YStack>
              ) : null}

              {shareClasses.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No share classes defined')}
                  detail={t('Common, Preferred, and Option Pool share classes appear here.')}
                  actionLabel={t('New Share Class')}
                  onAction={() => setAddingClass(true)}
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

          {/* Tab: Shares & Options */}
          {activeTab === 'certificates' ? (
            <YStack data-slot="captable-panel-certificates" gap="$3">
              <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Shares, Option Grants & Plans')}
                </Text>
                <XStack items="center" gap="$2" flexWrap="wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    data-slot="captable-issue-shares-btn"
                    onClick={() => setCertAction((a) => (a === 'issue' ? 'none' : 'issue'))}
                  >
                    <Plus size={13} aria-hidden />
                    {t('Issue Shares')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-slot="captable-transfer-shares-btn"
                    onClick={() => setCertAction((a) => (a === 'transfer' ? 'none' : 'transfer'))}
                  >
                    <ArrowRightLeft size={13} aria-hidden />
                    {t('Transfer Shares')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-slot="captable-grant-options-btn"
                    onClick={() => setCertAction((a) => (a === 'option' ? 'none' : 'option'))}
                  >
                    <Award size={13} aria-hidden />
                    {t('Grant Options')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    data-slot="captable-new-plan-btn"
                    onClick={() => setCertAction((a) => (a === 'plan' ? 'none' : 'plan'))}
                  >
                    <Plus size={13} aria-hidden />
                    {t('Option Plan')}
                  </Button>
                </XStack>
              </XStack>

              {certAction !== 'none' ? (
                <YStack
                  data-slot={`captable-cert-form-${certAction}`}
                  p="$3.5"
                  rounded="$4"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$3"
                >
                  {certAction === 'plan' ? (
                    <>
                      <Text fontSize="$3" fontWeight="600" color="$ink">
                        {t('Create Equity Incentive Plan')}
                      </Text>
                      <XStack gap="$2.5" flexWrap="wrap">
                        <Input
                          aria-label={t('Plan name')}
                          placeholder={t('2026 Equity Incentive Plan')}
                          value={planName}
                          onChangeText={setPlanName}
                          flex={1}
                          minW={200}
                          fontSize="$2"
                        />
                        <Input
                          aria-label={t('Plan authorized shares')}
                          placeholder={t('Authorized shares')}
                          value={planAuth}
                          onChangeText={setPlanAuth}
                          flex={1}
                          minW={160}
                          fontSize="$2"
                        />
                      </XStack>
                      <XStack gap="$2" justify="flex-end">
                        <Button size="sm" variant="ghost" onClick={() => setCertAction('none')}>
                          {t('Cancel')}
                        </Button>
                        <Button
                          size="sm"
                          data-slot="captable-plan-submit"
                          disabled={!planName.trim() || busy}
                          onClick={() => void handleCreateOptionPlan()}
                        >
                          {t('Create Plan')}
                        </Button>
                      </XStack>
                    </>
                  ) : (
                    <>
                      <Text fontSize="$3" fontWeight="600" color="$ink">
                        {certAction === 'issue'
                          ? t('Issue Shares')
                          : certAction === 'transfer'
                            ? t('Transfer Shares')
                            : t('Grant Stock Options')}
                      </Text>
                      <XStack gap="$2" flexWrap="wrap">
                        {enrichedStakeholders.slice(0, 6).map((sh) => {
                          const selected = (certStakeholderId || enrichedStakeholders[0]?.id) === sh.id
                          return (
                            <Box
                              key={sh.id}
                              render="button"
                              {...({ type: 'button', 'aria-pressed': selected } as object)}
                              onClick={() => setCertStakeholderId(sh.id)}
                              px="$2.5"
                              py="$1"
                              rounded="$2"
                              borderWidth={1}
                              borderColor={selected ? 'var(--border-strong)' : '$edge'}
                              bg={selected ? '$raised' : '$panel'}
                              cursor="pointer"
                              focusVisibleStyle={FOCUS_RING}
                            >
                              <Text fontSize="$1" color="$ink">
                                {certAction === 'transfer' ? `${t('From')}: ${sh.name}` : sh.name}
                              </Text>
                            </Box>
                          )
                        })}
                      </XStack>
                      {certAction === 'transfer' && enrichedStakeholders.length > 1 ? (
                        <XStack gap="$2" flexWrap="wrap">
                          {enrichedStakeholders.slice(0, 6).map((sh) => {
                            const selected = (certToStakeholderId || enrichedStakeholders[1]?.id) === sh.id
                            return (
                              <Box
                                key={sh.id}
                                render="button"
                                {...({ type: 'button', 'aria-pressed': selected } as object)}
                                onClick={() => setCertToStakeholderId(sh.id)}
                                px="$2.5"
                                py="$1"
                                rounded="$2"
                                borderWidth={1}
                                borderColor={selected ? 'var(--border-strong)' : '$edge'}
                                bg={selected ? '$raised' : '$panel'}
                                cursor="pointer"
                                focusVisibleStyle={FOCUS_RING}
                              >
                                <Text fontSize="$1" color="$ink">
                                  {t('To')}: {sh.name}
                                </Text>
                              </Box>
                            )
                          })}
                        </XStack>
                      ) : null}
                      {shareClasses.length > 0 ? (
                        <XStack gap="$2" flexWrap="wrap">
                          {shareClasses.map((sc) => {
                            const selected = (certClassId || shareClasses[0]?.id) === sc.id
                            return (
                              <Box
                                key={sc.id}
                                render="button"
                                {...({ type: 'button', 'aria-pressed': selected } as object)}
                                onClick={() => setCertClassId(sc.id)}
                                px="$2.5"
                                py="$1"
                                rounded="$2"
                                borderWidth={1}
                                borderColor={selected ? 'var(--border-strong)' : '$edge'}
                                bg={selected ? '$raised' : '$panel'}
                                cursor="pointer"
                                focusVisibleStyle={FOCUS_RING}
                              >
                                <Text fontSize="$1" fontFamily="$mono" color="$ink">
                                  {sc.name}
                                </Text>
                              </Box>
                            )
                          })}
                        </XStack>
                      ) : null}
                      <XStack gap="$2.5" flexWrap="wrap">
                        <Input
                          aria-label={t('Number of shares')}
                          placeholder={t('Shares (e.g. 250000)')}
                          value={certShares}
                          onChangeText={setCertShares}
                          flex={1}
                          minW={150}
                          fontSize="$2"
                        />
                        <Input
                          aria-label={certAction === 'option' ? t('Exercise price (USD)') : t('Price per share (USD)')}
                          placeholder={certAction === 'option' ? t('Strike price USD (e.g. 0.25)') : t('Price / share USD')}
                          value={certPrice}
                          onChangeText={setCertPrice}
                          flex={1}
                          minW={150}
                          fontSize="$2"
                        />
                        {certAction === 'option' ? (
                          <>
                            <Input
                              aria-label={t('Cliff months')}
                              placeholder={t('Cliff (12)')}
                              value={certCliffMonths}
                              onChangeText={setCertCliffMonths}
                              width={110}
                              fontSize="$2"
                            />
                            <Input
                              aria-label={t('Vesting months')}
                              placeholder={t('Total (48)')}
                              value={certTotalMonths}
                              onChangeText={setCertTotalMonths}
                              width={110}
                              fontSize="$2"
                            />
                          </>
                        ) : null}
                      </XStack>
                      <XStack gap="$2" justify="flex-end">
                        <Button size="sm" variant="ghost" onClick={() => setCertAction('none')}>
                          {t('Cancel')}
                        </Button>
                        <Button
                          size="sm"
                          data-slot="captable-cert-submit"
                          disabled={parseNumeric(certShares) <= 0 || busy}
                          onClick={() =>
                            void (certAction === 'issue'
                              ? handleIssueShares()
                              : certAction === 'transfer'
                                ? handleTransferShares()
                                : handleGrantOptions())
                          }
                        >
                          {certAction === 'issue'
                            ? t('Issue Shares')
                            : certAction === 'transfer'
                              ? t('Execute Transfer')
                              : t('Grant Options')}
                        </Button>
                      </XStack>
                    </>
                  )}
                </YStack>
              ) : null}

              {optionPlans.length > 0 ? (
                <XStack gap="$2" flexWrap="wrap">
                  {optionPlans.map((plan) => (
                    <XStack
                      key={plan.id}
                      px="$3"
                      py="$1.5"
                      rounded="$3"
                      bg="$panel"
                      borderWidth={1}
                      borderColor="$edge"
                      gap="$2"
                      items="center"
                    >
                      <Text fontSize="$2" fontWeight="600" color="$ink">
                        {plan.name}
                      </Text>
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {formatShares(plan.availableShares)} / {formatShares(plan.authorizedShares)} {t('avail')}
                      </Text>
                    </XStack>
                  ))}
                </XStack>
              ) : null}

              {certificates.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No certificates or option grants')}
                  detail={t('Issued share certificates, ISO/NSO option grants, RSUs, and warrants appear here.')}
                  actionLabel={t('Issue Shares')}
                  onAction={() => setCertAction('issue')}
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
                      <XStack items="center" gap="$3" flexWrap="wrap">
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
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('Cancel security')}
                          disabled={busy}
                          onClick={() => void handleDeleteCertificate(cert)}
                        >
                          <Trash2 size={13} aria-hidden />
                        </Button>
                      </XStack>
                    </XStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: SAFEs & Notes */}
          {activeTab === 'convertibles' ? (
            <YStack data-slot="captable-panel-convertibles" gap="$3">
              <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('SAFEs & Convertible Notes')}
                </Text>
                <XStack gap="$2" flexWrap="wrap">
                  <Button
                    size="sm"
                    variant="outline"
                    data-slot="captable-add-safe-btn"
                    onClick={() => setConvAction((a) => (a === 'safe' ? 'none' : 'safe'))}
                  >
                    <Plus size={13} aria-hidden />
                    {t('Record SAFE')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-slot="captable-add-note-btn"
                    onClick={() => setConvAction((a) => (a === 'note' ? 'none' : 'note'))}
                  >
                    <Plus size={13} aria-hidden />
                    {t('Record Note')}
                  </Button>
                </XStack>
              </XStack>

              {convAction !== 'none' ? (
                <YStack
                  data-slot="captable-convertible-form"
                  p="$3.5"
                  rounded="$4"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$3"
                >
                  <Text fontSize="$3" fontWeight="600" color="$ink">
                    {convAction === 'safe' ? t('Record Post-Money SAFE') : t('Record Convertible Note')}
                  </Text>
                  <XStack gap="$2.5" flexWrap="wrap">
                    <Input
                      aria-label={t('Investor name')}
                      placeholder={t('Horizon Ventures')}
                      value={convHolder}
                      onChangeText={setConvHolder}
                      flex={1}
                      minW={180}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Principal (USD)')}
                      placeholder={t('Principal USD (e.g. 500000)')}
                      value={convPrincipal}
                      onChangeText={setConvPrincipal}
                      flex={1}
                      minW={160}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Valuation cap (USD)')}
                      placeholder={t('Cap USD (e.g. 20000000)')}
                      value={convCap}
                      onChangeText={setConvCap}
                      flex={1}
                      minW={160}
                      fontSize="$2"
                    />
                    <Input
                      aria-label={t('Discount (%)')}
                      placeholder={t('Discount %')}
                      value={convDiscount}
                      onChangeText={setConvDiscount}
                      width={110}
                      fontSize="$2"
                    />
                    {convAction === 'note' ? (
                      <Input
                        aria-label={t('Interest rate (% APR)')}
                        placeholder={t('APR %')}
                        value={convApr}
                        onChangeText={setConvApr}
                        width={100}
                        fontSize="$2"
                      />
                    ) : null}
                  </XStack>
                  <XStack gap="$2" justify="flex-end">
                    <Button size="sm" variant="ghost" onClick={() => setConvAction('none')}>
                      {t('Cancel')}
                    </Button>
                    <Button
                      size="sm"
                      data-slot="captable-convertible-submit"
                      disabled={!convHolder.trim() || parseNumeric(convPrincipal) <= 0 || busy}
                      onClick={() => void handleCreateConvertible()}
                    >
                      {convAction === 'safe' ? t('Save SAFE') : t('Save Note')}
                    </Button>
                  </XStack>
                </YStack>
              ) : null}

              {convertibles.length === 0 ? (
                <StateCard
                  kind="empty"
                  title={t('No SAFEs or convertible notes')}
                  detail={t('Post-money SAFEs, pre-money SAFEs, and convertible notes appear here.')}
                  actionLabel={t('Record SAFE')}
                  onAction={() => setConvAction('safe')}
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
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={t('Delete convertible')}
                          disabled={busy}
                          onClick={() => void handleDeleteConvertible(conv)}
                        >
                          <Trash2 size={13} aria-hidden />
                        </Button>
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
                      disabled={!roundName.trim() || !roundPreMoney.trim() || !roundRaised.trim() || busy}
                      onClick={() => void handleCreateRound()}
                    >
                      {busy ? t('Creating…') : t('Create Round')}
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
                    <YStack
                      key={rd.id}
                      data-slot="captable-round-row"
                      px="$3.5"
                      py="$2.5"
                      gap="$2"
                      borderBottomWidth={idx === rounds.length - 1 ? 0 : 1}
                      borderColor="$edge"
                    >
                      <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                        <YStack gap="$0.5" flex={1} minW={160}>
                          <XStack items="center" gap="$2" flexWrap="wrap">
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
                        <XStack items="center" gap="$2.5" flexWrap="wrap">
                          <YStack items="flex-end">
                            <Text fontSize="$1" color="$faint">
                              {t('Raised')}
                            </Text>
                            <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                              {formatUsd(rd.amountRaisedCents)}
                            </Text>
                          </YStack>
                          {rd.status !== 'CLOSED' ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                data-slot="captable-round-invest-btn"
                                onClick={() => setInvestingRoundId((cur) => (cur === rd.id ? null : rd.id))}
                              >
                                <Plus size={12} aria-hidden />
                                {t('Add Investment')}
                              </Button>
                              <Button
                                size="sm"
                                data-slot="captable-round-close-btn"
                                disabled={busy}
                                onClick={() => void handleCloseRound(rd)}
                              >
                                <CheckCircle2 size={12} aria-hidden />
                                {t('Close Round')}
                              </Button>
                            </>
                          ) : null}
                        </XStack>
                      </XStack>

                      {investingRoundId === rd.id ? (
                        <XStack gap="$2" flexWrap="wrap" pt="$1">
                          {enrichedStakeholders.slice(0, 5).map((sh) => {
                            const selected = (investStakeholderId || enrichedStakeholders[0]?.id) === sh.id
                            return (
                              <Box
                                key={sh.id}
                                render="button"
                                {...({ type: 'button', 'aria-pressed': selected } as object)}
                                onClick={() => setInvestStakeholderId(sh.id)}
                                px="$2"
                                py="$1"
                                rounded="$2"
                                borderWidth={1}
                                borderColor={selected ? 'var(--border-strong)' : '$edge'}
                                bg={selected ? '$raised' : '$sunken'}
                                cursor="pointer"
                                focusVisibleStyle={FOCUS_RING}
                              >
                                <Text fontSize="$1" color="$ink">
                                  {sh.name}
                                </Text>
                              </Box>
                            )
                          })}
                          <Input
                            aria-label={t('Investment amount (USD)')}
                            placeholder={t('Amount USD')}
                            value={investAmount}
                            onChangeText={setInvestAmount}
                            width={150}
                            fontSize="$2"
                          />
                          <Button
                            size="sm"
                            data-slot="captable-round-invest-submit"
                            disabled={parseNumeric(investAmount) <= 0 || busy}
                            onClick={() => void handleAddInvestment(rd.id)}
                          >
                            {t('Record')}
                          </Button>
                        </XStack>
                      ) : null}
                    </YStack>
                  ))}
                </YStack>
              )}
            </YStack>
          ) : null}

          {/* Tab: Modeling (Vesting Calculator + Exit Waterfall Simulator) */}
          {activeTab === 'modeling' ? (
            <YStack data-slot="captable-panel-modeling" gap="$4">
              {/* Vesting Schedule Calculator */}
              <YStack
                data-slot="captable-vesting-calculator"
                p="$4"
                rounded="$4"
                bg="$panel"
                borderWidth={1}
                borderColor="$edge"
                gap="$3"
              >
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('Vesting Schedule Calculator')}
                    </Text>
                    <Text fontSize="$1" color="$soft">
                      {t('Compute exact cliff and monthly vested shares as of any date.')}
                    </Text>
                  </YStack>
                  <Text fontSize="$3" fontFamily="$mono" fontWeight="600" color="$ink">
                    {formatPct(vestingResult.vestedPct)} {t('vested')}
                  </Text>
                </XStack>

                <XStack gap="$2.5" flexWrap="wrap">
                  <YStack gap="$1" flex={1} minW={130}>
                    <Text fontSize="$1" color="$soft">{t('Total Shares')}</Text>
                    <Input
                      aria-label={t('Vesting total shares')}
                      value={vestShares}
                      onChangeText={setVestShares}
                      fontSize="$2"
                    />
                  </YStack>
                  <YStack gap="$1" flex={1} minW={130}>
                    <Text fontSize="$1" color="$soft">{t('Start Date')}</Text>
                    <Input
                      aria-label={t('Vesting start date')}
                      value={vestStartDate}
                      onChangeText={setVestStartDate}
                      fontSize="$2"
                    />
                  </YStack>
                  <YStack gap="$1" flex={1} minW={130}>
                    <Text fontSize="$1" color="$soft">{t('As-Of Date')}</Text>
                    <Input
                      aria-label={t('Vesting as-of date')}
                      value={vestAsOfDate}
                      onChangeText={setVestAsOfDate}
                      fontSize="$2"
                    />
                  </YStack>
                  <YStack gap="$1" width={100}>
                    <Text fontSize="$1" color="$soft">{t('Cliff (mo)')}</Text>
                    <Input
                      aria-label={t('Vesting cliff months')}
                      value={vestCliff}
                      onChangeText={setVestCliff}
                      fontSize="$2"
                    />
                  </YStack>
                  <YStack gap="$1" width={100}>
                    <Text fontSize="$1" color="$soft">{t('Total (mo)')}</Text>
                    <Input
                      aria-label={t('Vesting total months')}
                      value={vestTotal}
                      onChangeText={setVestTotal}
                      fontSize="$2"
                    />
                  </YStack>
                </XStack>

                <Progress value={Math.min(100, Math.max(0, vestingResult.vestedPct))} />

                <View
                  display="grid"
                  gridTemplateColumns="repeat(2, 1fr)"
                  $md={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
                  gap="$2.5"
                >
                  <MetricCard label={t('Vested Shares')} value={formatShares(vestingResult.vestedShares)} />
                  <MetricCard label={t('Unvested Shares')} value={formatShares(vestingResult.unvestedShares)} />
                  <MetricCard
                    label={t('Next Vest Date')}
                    value={vestingResult.nextVestDate ?? t('Fully vested')}
                    sub={vestingResult.nextVestShares > 0 ? `+${formatShares(vestingResult.nextVestShares)} shares` : undefined}
                  />
                  <MetricCard
                    label={t('Elapsed')}
                    value={`${vestingResult.elapsedMonths} mo`}
                    sub={vestingResult.cliffReached ? t('Cliff cleared') : t('Pre-cliff')}
                  />
                </View>
              </YStack>

              {/* Exit Waterfall Simulator */}
              <YStack
                data-slot="captable-waterfall-simulator"
                p="$4"
                rounded="$4"
                bg="$panel"
                borderWidth={1}
                borderColor="$edge"
                gap="$3"
              >
                <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                  <YStack gap="$0.5">
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('Exit Waterfall Simulator')}
                    </Text>
                    <Text fontSize="$1" color="$soft">
                      {t('Models preferred liquidation preferences, participation, and SAFE cap/discount conversions.')}
                    </Text>
                  </YStack>
                  <Text fontSize="$3" fontFamily="$mono" fontWeight="600" color="$ink">
                    {formatDollars(waterfallResult.exitValuation)}
                  </Text>
                </XStack>

                <XStack gap="$2" items="center" flexWrap="wrap">
                  <Input
                    aria-label={t('Exit valuation (USD)')}
                    placeholder="50000000"
                    value={exitValuationInput}
                    onChangeText={setExitValuationInput}
                    width={190}
                    fontSize="$2"
                  />
                  {WATERFALL_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      size="sm"
                      variant={parseNumeric(exitValuationInput) === preset ? 'default' : 'outline'}
                      onClick={() => setExitValuationInput(String(preset))}
                    >
                      {formatDollars(preset)}
                    </Button>
                  ))}
                </XStack>

                {waterfallResult.byClass.length === 0 ? (
                  <Text fontSize="$2" color="$soft">
                    {t('Add share classes and issued shares to run exit waterfall projections.')}
                  </Text>
                ) : (
                  <YStack gap="$2">
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {t('Payout by Share Class')}
                    </Text>
                    <YStack rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge" overflow="hidden">
                      {waterfallResult.byClass.map((row, idx) => (
                        <XStack
                          key={row.id}
                          data-slot="captable-waterfall-class-row"
                          items="center"
                          justify="space-between"
                          gap="$3"
                          flexWrap="wrap"
                          px="$3"
                          py="$2"
                          borderBottomWidth={idx === waterfallResult.byClass.length - 1 ? 0 : 1}
                          borderColor="$edge"
                        >
                          <YStack gap="$0.5" flex={1} minW={160}>
                            <XStack items="center" gap="$2" flexWrap="wrap">
                              <Text fontSize="$2" fontWeight="600" color="$ink">
                                {row.name}
                              </Text>
                              <XStack px="$1.5" py="$0.5" rounded="$2" bg="$panel">
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {row.converted ? t('Converted') : t('Preference')}
                                </Text>
                              </XStack>
                            </XStack>
                            <Text fontSize="$1" fontFamily="$mono" color="$faint">
                              {formatShares(row.shares)} {t('shares')} · {formatDollars(row.effectivePricePerShare)}/sh
                            </Text>
                          </YStack>
                          <XStack items="center" gap="$4" flexWrap="wrap">
                            <YStack items="flex-end">
                              <Text fontSize="$1" color="$faint">{t('Payout')}</Text>
                              <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                {formatDollars(row.totalPayout)}
                              </Text>
                            </YStack>
                            <YStack items="flex-end" minW={64}>
                              <Text fontSize="$1" color="$faint">{t('Share')}</Text>
                              <Text fontSize="$2" fontFamily="$mono" color="$soft">
                                {formatPct(row.pctOfExit)}
                              </Text>
                            </YStack>
                            {row.multiple !== null ? (
                              <YStack items="flex-end" minW={54}>
                                <Text fontSize="$1" color="$faint">{t('MOIC')}</Text>
                                <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                  {row.multiple.toFixed(2)}x
                                </Text>
                              </YStack>
                            ) : null}
                          </XStack>
                        </XStack>
                      ))}
                    </YStack>

                    {waterfallResult.convertedSafes.length > 0 ? (
                      <YStack gap="$1.5" pt="$2">
                        <Text fontSize="$2" fontWeight="600" color="$ink">
                          {t('SAFE / Note Outcomes')}
                        </Text>
                        <YStack rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge" overflow="hidden">
                          {waterfallResult.convertedSafes.map((sf, idx) => (
                            <XStack
                              key={sf.id}
                              items="center"
                              justify="space-between"
                              gap="$2"
                              flexWrap="wrap"
                              px="$3"
                              py="$2"
                              borderBottomWidth={idx === waterfallResult.convertedSafes.length - 1 ? 0 : 1}
                              borderColor="$edge"
                            >
                              <XStack items="center" gap="$2">
                                <Text fontSize="$2" fontWeight="600" color="$ink">
                                  {sf.stakeholderName}
                                </Text>
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {sf.mode}
                                </Text>
                              </XStack>
                              <XStack items="center" gap="$3">
                                <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                  {formatDollars(sf.payout)}
                                </Text>
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {sf.multiple.toFixed(2)}x
                                </Text>
                              </XStack>
                            </XStack>
                          ))}
                        </YStack>
                      </YStack>
                    ) : null}

                    {waterfallResult.byStakeholder.length > 0 ? (
                      <YStack gap="$1.5" pt="$2">
                        <Text fontSize="$2" fontWeight="600" color="$ink">
                          {t('Payout by Stakeholder')}
                        </Text>
                        <YStack rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge" overflow="hidden">
                          {waterfallResult.byStakeholder.map((row, idx) => (
                            <XStack
                              key={row.id}
                              data-slot="captable-waterfall-stakeholder-row"
                              items="center"
                              justify="space-between"
                              gap="$2"
                              flexWrap="wrap"
                              px="$3"
                              py="$2"
                              borderBottomWidth={idx === waterfallResult.byStakeholder.length - 1 ? 0 : 1}
                              borderColor="$edge"
                            >
                              <Text fontSize="$2" fontWeight="500" color="$ink">
                                {row.name}
                              </Text>
                              <XStack items="center" gap="$3">
                                <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                  {formatDollars(row.totalPayout)}
                                </Text>
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {formatPct(row.pctOfExit)}
                                </Text>
                              </XStack>
                            </XStack>
                          ))}
                        </YStack>
                      </YStack>
                    ) : null}
                  </YStack>
                )}
              </YStack>
            </YStack>
          ) : null}
        </YStack>
      )}
    </YStack>
  )
}

export default CapTable
