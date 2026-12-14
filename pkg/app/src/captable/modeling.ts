/**
 * Pure, clean-room equity modeling & export engine for Hanzo CapTable (HIP-1111):
 *   1. Vesting Schedule Calculator (cliff + monthly/quarterly/annual vesting)
 *   2. Exit Waterfall / Liquidation Preference & SAFE Conversion Simulator
 *   3. RFC-4180 CSV & Open Cap Table Format (OCF v1.0.0) JSON exporters
 */

import type {
  CapTableCompany,
  CapTableSummary,
  ConvertibleInstrument,
  EquityCertificate,
  FundingRound,
  ShareClass,
  ShareClassType,
  Stakeholder,
} from './api'

// ── 1. Vesting Schedule Calculator ────────────────────────────────────────

export type VestingFrequency = 'monthly' | 'quarterly' | 'annual'

export interface VestingInput {
  totalShares: number
  startDate: string
  asOfDate: string
  cliffMonths: number
  totalMonths: number
  frequency?: VestingFrequency
}

export interface VestingMilestone {
  month: number
  date: string
  sharesVested: number
  cumulativeShares: number
  cumulativePct: number
}

export interface VestingResult {
  totalShares: number
  vestedShares: number
  unvestedShares: number
  vestedPct: number
  elapsedMonths: number
  cliffReached: boolean
  fullyVested: boolean
  nextVestDate: string | null
  nextVestShares: number
  milestones: VestingMilestone[]
}

function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim())
  if (!m) {
    const parsed = new Date(iso)
    if (Number.isNaN(parsed.getTime())) return null
    return { year: parsed.getUTCFullYear(), month: parsed.getUTCMonth() + 1, day: parsed.getUTCDate() }
  }
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate()
}

export function addMonthsIso(startIso: string, monthsToAdd: number): string {
  const parsed = parseIsoDate(startIso)
  if (!parsed) return startIso
  const totalMonthIndex = parsed.year * 12 + (parsed.month - 1) + monthsToAdd
  const year = Math.floor(totalMonthIndex / 12)
  const month = (totalMonthIndex % 12) + 1
  const day = Math.min(parsed.day, daysInMonth(year, month))
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function completedMonthsBetween(startIso: string, asOfIso: string): number {
  const s = parseIsoDate(startIso)
  const a = parseIsoDate(asOfIso)
  if (!s || !a) return 0
  const startUtc = Date.UTC(s.year, s.month - 1, s.day)
  const asOfUtc = Date.UTC(a.year, a.month - 1, a.day)
  if (asOfUtc < startUtc) return -1
  let months = (a.year - s.year) * 12 + (a.month - s.month)
  const clampedDay = Math.min(s.day, daysInMonth(a.year, a.month))
  if (a.day < clampedDay) months -= 1
  return Math.max(0, months)
}

function stepSizeForFrequency(freq: VestingFrequency): number {
  if (freq === 'quarterly') return 3
  if (freq === 'annual') return 12
  return 1
}

export function calculateVesting(input: VestingInput): VestingResult {
  const totalShares = Math.max(0, Math.floor(Number.isFinite(input.totalShares) ? input.totalShares : 0))
  const totalMonths = Math.max(0, Math.floor(Number.isFinite(input.totalMonths) ? input.totalMonths : 0))
  const cliffMonths = Math.max(0, Math.min(totalMonths, Math.floor(Number.isFinite(input.cliffMonths) ? input.cliffMonths : 0)))
  const step = stepSizeForFrequency(input.frequency ?? 'monthly')

  if (totalShares === 0 || totalMonths === 0) {
    return {
      totalShares,
      vestedShares: totalMonths === 0 ? totalShares : 0,
      unvestedShares: totalMonths === 0 ? 0 : totalShares,
      vestedPct: totalShares > 0 && totalMonths === 0 ? 100 : 0,
      elapsedMonths: 0,
      cliffReached: totalMonths === 0,
      fullyVested: totalMonths === 0,
      nextVestDate: null,
      nextVestShares: 0,
      milestones: [],
    }
  }

  // Build canonical vesting schedule checkpoints.
  const monthsList: number[] = []
  if (cliffMonths > 0) {
    monthsList.push(cliffMonths)
  }
  const firstPostCliff = cliffMonths > 0 ? cliffMonths + step : step
  for (let m = firstPostCliff; m < totalMonths; m += step) {
    monthsList.push(m)
  }
  if (monthsList[monthsList.length - 1] !== totalMonths) {
    monthsList.push(totalMonths)
  }

  const milestones: VestingMilestone[] = []
  let prevCumulative = 0
  for (const m of monthsList) {
    const cumulative = m >= totalMonths ? totalShares : Math.floor((totalShares * m) / totalMonths)
    const tranche = Math.max(0, cumulative - prevCumulative)
    prevCumulative = cumulative
    milestones.push({
      month: m,
      date: addMonthsIso(input.startDate, m),
      sharesVested: tranche,
      cumulativeShares: cumulative,
      cumulativePct: totalShares > 0 ? (cumulative / totalShares) * 100 : 0,
    })
  }

  const elapsed = completedMonthsBetween(input.startDate, input.asOfDate)
  const clampedElapsed = Math.max(0, elapsed)
  const cliffReached = elapsed >= cliffMonths
  const fullyVested = elapsed >= totalMonths

  let vestedShares = 0
  if (fullyVested) {
    vestedShares = totalShares
  } else if (cliffReached) {
    for (const ms of milestones) {
      if (ms.month <= elapsed) vestedShares = ms.cumulativeShares
      else break
    }
  }

  const unvestedShares = Math.max(0, totalShares - vestedShares)
  const vestedPct = totalShares > 0 ? (vestedShares / totalShares) * 100 : 0

  const nextMilestone = milestones.find((ms) => ms.month > elapsed) ?? null

  return {
    totalShares,
    vestedShares,
    unvestedShares,
    vestedPct,
    elapsedMonths: clampedElapsed,
    cliffReached,
    fullyVested,
    nextVestDate: nextMilestone ? nextMilestone.date : null,
    nextVestShares: nextMilestone ? nextMilestone.sharesVested : 0,
    milestones,
  }
}

// ── 2. Exit Waterfall / Liquidation Preference Simulator ──────────────────

export interface WaterfallShareClassInput {
  id: string
  name: string
  type: ShareClassType
  shares: number
  /** Original issue price per share in USD dollars (used to compute invested capital for preferred). */
  pricePerShare: number
  /** Liquidation preference multiple (e.g. 1 for 1x, 2 for 2x). Defaults to 1 for PREFERRED, 0 for COMMON. */
  liquidationMultiple?: number
  /** True for participating preferred, false for non-participating preferred. */
  participating?: boolean
  /** Optional participation cap multiple (e.g. 3 for 3x cap). Null/undefined means uncapped. */
  participationCapMultiple?: number | null
  /** Higher seniority is paid first; equal seniority shares pari passu. Default 1. */
  seniority?: number
}

export interface WaterfallSafeInput {
  id: string
  stakeholderId?: string
  stakeholderName: string
  /** Principal investment in USD dollars. */
  principal: number
  /** Optional valuation cap in USD dollars. */
  valuationCap?: number
  /** Optional conversion discount percentage (0–99, e.g. 20 for 20%). */
  discountPct?: number
  kind?: 'SAFE_POST_MONEY' | 'SAFE_PRE_MONEY' | 'CONVERTIBLE_NOTE'
}

export interface WaterfallStakeholderInput {
  id: string
  name: string
  holdings: Array<{ shareClassId: string; shares: number }>
}

export interface WaterfallInput {
  /** Exit enterprise/equity proceeds in USD dollars. */
  exitValuation: number
  shareClasses: WaterfallShareClassInput[]
  safes?: WaterfallSafeInput[]
  stakeholders?: WaterfallStakeholderInput[]
}

export interface WaterfallClassPayout {
  id: string
  name: string
  type: ShareClassType
  shares: number
  invested: number
  liquidationPayout: number
  participationPayout: number
  commonPayout: number
  totalPayout: number
  effectivePricePerShare: number
  multiple: number | null
  pctOfExit: number
  converted: boolean
}

export interface WaterfallSafePayout {
  id: string
  stakeholderId?: string
  stakeholderName: string
  principal: number
  convertedShares: number
  payout: number
  multiple: number
  mode: 'CONVERTED' | 'PREFERENCE'
}

export interface WaterfallStakeholderPayout {
  id: string
  name: string
  totalPayout: number
  pctOfExit: number
  invested: number
  multiple: number | null
}

export interface WaterfallResult {
  exitValuation: number
  totalDistributed: number
  byClass: WaterfallClassPayout[]
  convertedSafes: WaterfallSafePayout[]
  byStakeholder: WaterfallStakeholderPayout[]
}

export function simulateExitWaterfall(input: WaterfallInput): WaterfallResult {
  const exitVal = Math.max(0, Number.isFinite(input.exitValuation) ? input.exitValuation : 0)
  const classes = input.shareClasses.filter((c) => c.shares > 0)
  const safes = (input.safes ?? []).filter((s) => s.principal > 0)

  if (exitVal === 0 || (classes.length === 0 && safes.length === 0)) {
    return {
      exitValuation: exitVal,
      totalDistributed: 0,
      byClass: classes.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        shares: c.shares,
        invested: c.type === 'PREFERRED' ? c.shares * Math.max(0, c.pricePerShare) : 0,
        liquidationPayout: 0,
        participationPayout: 0,
        commonPayout: 0,
        totalPayout: 0,
        effectivePricePerShare: 0,
        multiple: c.type === 'PREFERRED' && c.pricePerShare > 0 ? 0 : null,
        pctOfExit: 0,
        converted: c.type !== 'PREFERRED',
      })),
      convertedSafes: safes.map((s) => ({
        id: s.id,
        stakeholderId: s.stakeholderId,
        stakeholderName: s.stakeholderName,
        principal: s.principal,
        convertedShares: 0,
        payout: 0,
        multiple: 0,
        mode: 'PREFERENCE',
      })),
      byStakeholder: [],
    }
  }

  const baseShares = classes.reduce((sum, c) => sum + c.shares, 0)
  const naiveExitPps = baseShares > 0 ? exitVal / baseShares : 0

  // Step 1: Determine SAFE conversion vs 1x preference
  // For each SAFE, compute conversion shares at the best of cap price / discount price / exit price.
  // If converting yields strictly more than 1x principal at the post-conversion pro-rata exit price,
  // the SAFE converts into common-equivalent shares; otherwise it claims 1x liquidation preference.
  interface SafeEval {
    raw: WaterfallSafeInput
    mode: 'CONVERTED' | 'PREFERENCE'
    convertedShares: number
  }
  const safeEvals: SafeEval[] = safes.map((s) => {
    const capPrice = s.valuationCap && s.valuationCap > 0 && baseShares > 0 ? s.valuationCap / baseShares : Infinity
    const discountMult = s.discountPct && s.discountPct > 0 && s.discountPct < 100 ? 1 - s.discountPct / 100 : 1
    const discountPrice = naiveExitPps > 0 ? naiveExitPps * discountMult : Infinity
    const conversionPrice = Math.min(capPrice, discountPrice, naiveExitPps || Infinity)
    const convertedShares =
      Number.isFinite(conversionPrice) && conversionPrice > 0 ? s.principal / conversionPrice : 0
    return {
      raw: s,
      mode: convertedShares > 0 ? 'CONVERTED' : 'PREFERENCE',
      convertedShares,
    }
  })

  // Check if converting beats 1x principal; if not, keep SAFE in preference mode.
  for (const se of safeEvals) {
    if (se.mode === 'CONVERTED') {
      const totalPostSafeShares =
        baseShares + safeEvals.filter((x) => x.mode === 'CONVERTED').reduce((acc, x) => acc + x.convertedShares, 0)
      const estConversionPayout = totalPostSafeShares > 0 ? (exitVal * se.convertedShares) / totalPostSafeShares : 0
      if (estConversionPayout < se.raw.principal) {
        se.mode = 'PREFERENCE'
        se.convertedShares = 0
      }
    }
  }

  const prefClasses = classes.filter((c) => c.type === 'PREFERRED')
  const commonClasses = classes.filter((c) => c.type !== 'PREFERRED')

  // Track which preferred classes elect to convert to common (fixed-point iteration for non-participating
  // or capped participating preferred where full conversion beats preference+participation).
  const convertedSet = new Set<string>()

  const evaluateAllocation = (convertedIds: ReadonlySet<string>) => {
    let remaining = exitVal
    const liqMap = new Map<string, number>()
    const partMap = new Map<string, number>()
    const commonMap = new Map<string, number>()
    const safePayoutMap = new Map<string, number>()

    // A. Pay non-converting SAFEs (1x preference ahead of common, pari passu at top of preference stack)
    const prefSafes = safeEvals.filter((s) => s.mode === 'PREFERENCE')
    const totalSafePref = prefSafes.reduce((sum, s) => sum + s.raw.principal, 0)
    if (totalSafePref > 0 && remaining > 0) {
      const paid = Math.min(remaining, totalSafePref)
      for (const s of prefSafes) {
        safePayoutMap.set(s.raw.id, (paid * s.raw.principal) / totalSafePref)
      }
      remaining -= paid
    } else {
      for (const s of prefSafes) safePayoutMap.set(s.raw.id, 0)
    }

    // B. Pay liquidation preferences for non-converted preferred classes grouped by seniority (descending)
    const activePref = prefClasses.filter((c) => !convertedIds.has(c.id))
    const seniorities = [...new Set(activePref.map((c) => c.seniority ?? 1))].sort((a, b) => b - a)

    for (const sen of seniorities) {
      const tier = activePref.filter((c) => (c.seniority ?? 1) === sen)
      const tierClaim = tier.reduce(
        (sum, c) => sum + c.shares * Math.max(0, c.pricePerShare) * (c.liquidationMultiple ?? 1),
        0,
      )
      if (tierClaim <= 0 || remaining <= 0) {
        for (const c of tier) liqMap.set(c.id, 0)
        continue
      }
      const tierPaid = Math.min(remaining, tierClaim)
      for (const c of tier) {
        const claim = c.shares * Math.max(0, c.pricePerShare) * (c.liquidationMultiple ?? 1)
        liqMap.set(c.id, (tierPaid * claim) / tierClaim)
      }
      remaining -= tierPaid
    }

    // C. Distribute remaining proceeds across common + converted preferred + converted SAFEs + participating preferred
    // Handle participation caps iteratively.
    const participatingPref = activePref.filter((c) => Boolean(c.participating))
    const convertedPref = prefClasses.filter((c) => convertedIds.has(c.id))
    const convertedSafesList = safeEvals.filter((s) => s.mode === 'CONVERTED')

    const cappedOut = new Set<string>()
    let pool = remaining

    for (let iter = 0; iter < participatingPref.length + 2; iter++) {
      if (pool <= 1e-9) break
      const openParticipating = participatingPref.filter((c) => !cappedOut.has(c.id))
      const eligibleShares =
        commonClasses.reduce((s, c) => s + c.shares, 0) +
        convertedPref.reduce((s, c) => s + c.shares, 0) +
        convertedSafesList.reduce((s, x) => s + x.convertedShares, 0) +
        openParticipating.reduce((s, c) => s + c.shares, 0)

      if (eligibleShares <= 0) break

      // Check if any open participating preferred hits its cap on this pass
      let newlyCapped = false
      for (const c of openParticipating) {
        if (c.participationCapMultiple && c.participationCapMultiple > 0) {
          const invested = c.shares * Math.max(0, c.pricePerShare)
          const capTotal = invested * c.participationCapMultiple
          const alreadyPaid = (liqMap.get(c.id) ?? 0) + (partMap.get(c.id) ?? 0)
          const room = Math.max(0, capTotal - alreadyPaid)
          const proRata = (pool * c.shares) / eligibleShares
          if (proRata > room + 1e-9) {
            partMap.set(c.id, (partMap.get(c.id) ?? 0) + room)
            pool -= room
            cappedOut.add(c.id)
            newlyCapped = true
          }
        }
      }
      if (newlyCapped) continue

      // Distribute full remaining pool pro rata
      for (const c of openParticipating) {
        partMap.set(c.id, (partMap.get(c.id) ?? 0) + (pool * c.shares) / eligibleShares)
      }
      for (const c of commonClasses) {
        commonMap.set(c.id, (commonMap.get(c.id) ?? 0) + (pool * c.shares) / eligibleShares)
      }
      for (const c of convertedPref) {
        commonMap.set(c.id, (commonMap.get(c.id) ?? 0) + (pool * c.shares) / eligibleShares)
      }
      for (const s of convertedSafesList) {
        safePayoutMap.set(s.raw.id, (safePayoutMap.get(s.raw.id) ?? 0) + (pool * s.convertedShares) / eligibleShares)
      }
      pool = 0
      break
    }

    return { liqMap, partMap, commonMap, safePayoutMap }
  }

  // Fixed-point conversion check: a preferred class converts if converting gives strictly higher payout
  // than keeping its liquidation preference (+ capped participation).
  for (let pass = 0; pass < prefClasses.length + 2; pass++) {
    const current = evaluateAllocation(convertedSet)
    let changed = false
    for (const c of prefClasses) {
      if (convertedSet.has(c.id)) continue
      const keepTotal = (current.liqMap.get(c.id) ?? 0) + (current.partMap.get(c.id) ?? 0)
      const trialSet = new Set(convertedSet)
      trialSet.add(c.id)
      const trial = evaluateAllocation(trialSet)
      const convTotal = trial.commonMap.get(c.id) ?? 0
      if (convTotal > keepTotal + 1e-6) {
        convertedSet.add(c.id)
        changed = true
      }
    }
    if (!changed) break
  }

  const finalAlloc = evaluateAllocation(convertedSet)

  const byClass: WaterfallClassPayout[] = classes.map((c) => {
    const invested = c.type === 'PREFERRED' ? c.shares * Math.max(0, c.pricePerShare) : 0
    const liquidationPayout = finalAlloc.liqMap.get(c.id) ?? 0
    const participationPayout = finalAlloc.partMap.get(c.id) ?? 0
    const commonPayout = finalAlloc.commonMap.get(c.id) ?? 0
    const totalPayout = liquidationPayout + participationPayout + commonPayout
    return {
      id: c.id,
      name: c.name,
      type: c.type,
      shares: c.shares,
      invested,
      liquidationPayout,
      participationPayout,
      commonPayout,
      totalPayout,
      effectivePricePerShare: c.shares > 0 ? totalPayout / c.shares : 0,
      multiple: invested > 0 ? totalPayout / invested : null,
      pctOfExit: exitVal > 0 ? (totalPayout / exitVal) * 100 : 0,
      converted: c.type !== 'PREFERRED' || convertedSet.has(c.id),
    }
  })

  const convertedSafes: WaterfallSafePayout[] = safeEvals.map((se) => {
    const payout = finalAlloc.safePayoutMap.get(se.raw.id) ?? 0
    return {
      id: se.raw.id,
      stakeholderId: se.raw.stakeholderId,
      stakeholderName: se.raw.stakeholderName,
      principal: se.raw.principal,
      convertedShares: se.convertedShares,
      payout,
      multiple: se.raw.principal > 0 ? payout / se.raw.principal : 0,
      mode: se.mode,
    }
  })

  // Per-stakeholder rollup
  const classPpsMap = new Map(byClass.map((c) => [c.id, c]))
  const stakeholderMap = new Map<string, { id: string; name: string; totalPayout: number; invested: number }>()

  for (const sh of input.stakeholders ?? []) {
    let totalPayout = 0
    let invested = 0
    for (const h of sh.holdings) {
      const cls = classPpsMap.get(h.shareClassId)
      if (!cls || cls.shares <= 0) continue
      const fraction = h.shares / cls.shares
      totalPayout += cls.totalPayout * fraction
      invested += cls.invested * fraction
    }
    stakeholderMap.set(sh.id, { id: sh.id, name: sh.name, totalPayout, invested })
  }

  for (const s of convertedSafes) {
    const key = s.stakeholderId || `safe:${s.id}`
    const existing = stakeholderMap.get(key)
    if (existing) {
      existing.totalPayout += s.payout
      existing.invested += s.principal
    } else {
      stakeholderMap.set(key, {
        id: key,
        name: s.stakeholderName,
        totalPayout: s.payout,
        invested: s.principal,
      })
    }
  }

  const byStakeholder: WaterfallStakeholderPayout[] = [...stakeholderMap.values()]
    .map((entry) => ({
      id: entry.id,
      name: entry.name,
      totalPayout: entry.totalPayout,
      pctOfExit: exitVal > 0 ? (entry.totalPayout / exitVal) * 100 : 0,
      invested: entry.invested,
      multiple: entry.invested > 0 ? entry.totalPayout / entry.invested : null,
    }))
    .sort((a, b) => b.totalPayout - a.totalPayout)

  const totalDistributed =
    byClass.reduce((sum, c) => sum + c.totalPayout, 0) +
    convertedSafes.reduce((sum, s) => sum + s.payout, 0)

  return {
    exitValuation: exitVal,
    totalDistributed,
    byClass,
    convertedSafes,
    byStakeholder,
  }
}

// ── 3. CSV & Open Cap Table Format (OCF v1.0.0) Export ────────────────────

export interface CapTableExportBundle {
  company?: CapTableCompany | null
  summary?: CapTableSummary | null
  stakeholders: Stakeholder[]
  shareClasses: ShareClass[]
  certificates: EquityCertificate[]
  convertibles: ConvertibleInstrument[]
  rounds: FundingRound[]
}

function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value)
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export function exportCapTableCsv(bundle: CapTableExportBundle): string {
  const rows: string[] = []
  const pushRow = (cols: unknown[]) => rows.push(cols.map(csvCell).join(','))

  pushRow([
    'Section',
    'ID',
    'Name / Number',
    'Type / Kind',
    'Email / Share Class',
    'Shares / Principal (USD)',
    'Fully Diluted / Cap (USD)',
    'Ownership % / Discount %',
    'Status',
  ])

  for (const sh of bundle.stakeholders) {
    pushRow([
      'STAKEHOLDER',
      sh.id,
      sh.name,
      sh.type,
      sh.email ?? '',
      sh.shares,
      sh.fullyDilutedShares,
      sh.fullyDilutedPct.toFixed(4),
      'ACTIVE',
    ])
  }

  for (const sc of bundle.shareClasses) {
    pushRow([
      'SHARE_CLASS',
      sc.id,
      sc.name,
      sc.type,
      sc.liquidationPreference ?? '',
      sc.issuedShares,
      sc.authorizedShares,
      sc.pricePerShareCents !== undefined ? (sc.pricePerShareCents / 100).toFixed(4) : '',
      'ACTIVE',
    ])
  }

  for (const cert of bundle.certificates) {
    pushRow([
      'SECURITY',
      cert.id,
      cert.certificateNumber,
      cert.kind,
      cert.shareClassName,
      cert.shares,
      cert.vestedShares ?? '',
      cert.exercisePriceCents !== undefined ? (cert.exercisePriceCents / 100).toFixed(4) : '',
      cert.status,
    ])
  }

  for (const conv of bundle.convertibles) {
    pushRow([
      'CONVERTIBLE',
      conv.id,
      conv.stakeholderName,
      conv.kind,
      conv.maturityDate ?? '',
      (conv.principalCents / 100).toFixed(2),
      conv.valuationCapCents !== undefined ? (conv.valuationCapCents / 100).toFixed(2) : '',
      conv.discountPct ?? '',
      conv.status,
    ])
  }

  for (const rd of bundle.rounds) {
    pushRow([
      'ROUND',
      rd.id,
      rd.name,
      rd.stage ?? 'EQUITY',
      rd.closedAt ?? '',
      (rd.amountRaisedCents / 100).toFixed(2),
      (rd.postMoneyValuationCents / 100).toFixed(2),
      rd.pricePerShareCents !== undefined ? (rd.pricePerShareCents / 100).toFixed(4) : '',
      rd.status,
    ])
  }

  return rows.join('\n')
}

export interface OcfPackageV1 {
  file_type: 'OCF_MANIFEST_FILE'
  ocf_version: '1.0.0'
  generated_at: string
  issuer: {
    object_type: 'ISSUER'
    id: string
    legal_name: string
    country_of_formation: string
    formation_date?: string
  }
  stakeholders: Array<{
    object_type: 'STAKEHOLDER'
    id: string
    name: { legal_name: string }
    stakeholder_type: 'INDIVIDUAL' | 'INSTITUTION'
    current_relationship: string
    primary_contact?: { emails: Array<{ email_type: 'BUSINESS'; email_address: string }> }
  }>
  stock_classes: Array<{
    object_type: 'STOCK_CLASS'
    id: string
    name: string
    class_type: 'COMMON' | 'PREFERRED'
    initial_shares_authorized: string
    par_value: { amount: string; currency: string }
    seniority: string
  }>
  transactions: Array<Record<string, unknown>>
}

export function exportCapTableOcf(bundle: CapTableExportBundle, nowIso = new Date().toISOString()): OcfPackageV1 {
  const currency = bundle.company?.currency ?? 'USD'
  const issuerName = bundle.company?.legalName || bundle.company?.name || bundle.summary?.companyName || 'Issuer Inc.'
  const issuerId = bundle.company?.id || 'issuer_hanzo_captable'

  const stakeholders = bundle.stakeholders.map((sh) => ({
    object_type: 'STAKEHOLDER' as const,
    id: sh.id,
    name: { legal_name: sh.name },
    stakeholder_type: (sh.type === 'ENTITY' || sh.type === 'INVESTOR' ? 'INSTITUTION' : 'INDIVIDUAL') as 'INDIVIDUAL' | 'INSTITUTION',
    current_relationship: sh.type,
    ...(sh.email
      ? {
          primary_contact: {
            emails: [{ email_type: 'BUSINESS' as const, email_address: sh.email }],
          },
        }
      : {}),
  }))

  const stock_classes = bundle.shareClasses.map((sc) => ({
    object_type: 'STOCK_CLASS' as const,
    id: sc.id,
    name: sc.name,
    class_type: (sc.type === 'PREFERRED' ? 'PREFERRED' : 'COMMON') as 'COMMON' | 'PREFERRED',
    initial_shares_authorized: String(sc.authorizedShares),
    par_value: {
      amount: ((sc.parValueCents ?? 1) / 100).toFixed(4),
      currency,
    },
    seniority: String(sc.seniority ?? (sc.type === 'PREFERRED' ? 1 : 0)),
  }))

  const transactions: Array<Record<string, unknown>> = []

  for (const cert of bundle.certificates) {
    if (cert.kind === 'OPTION_GRANT' || cert.kind === 'RSU') {
      transactions.push({
        object_type: 'TX_EQUITY_COMPENSATION_ISSUANCE',
        id: `tx_${cert.id}`,
        date: cert.issuedAt?.slice(0, 10) ?? nowIso.slice(0, 10),
        security_id: cert.id,
        custom_id: cert.certificateNumber,
        stakeholder_id: cert.stakeholderId,
        compensation_type: cert.kind === 'RSU' ? 'RSU' : 'OPTION',
        quantity: String(cert.shares),
        exercise_price:
          cert.exercisePriceCents !== undefined
            ? { amount: (cert.exercisePriceCents / 100).toFixed(4), currency }
            : undefined,
      })
    } else {
      transactions.push({
        object_type: 'TX_STOCK_ISSUANCE',
        id: `tx_${cert.id}`,
        date: cert.issuedAt?.slice(0, 10) ?? nowIso.slice(0, 10),
        security_id: cert.id,
        custom_id: cert.certificateNumber,
        stakeholder_id: cert.stakeholderId,
        stock_class_id: cert.shareClassId ?? cert.shareClassName,
        quantity: String(cert.shares),
        share_price:
          cert.pricePerShareCents !== undefined
            ? { amount: (cert.pricePerShareCents / 100).toFixed(4), currency }
            : { amount: '0.0001', currency },
      })
    }
  }

  for (const conv of bundle.convertibles) {
    transactions.push({
      object_type: 'TX_CONVERTIBLE_ISSUANCE',
      id: `tx_${conv.id}`,
      date: conv.issuedAt?.slice(0, 10) ?? nowIso.slice(0, 10),
      security_id: conv.id,
      stakeholder_id: conv.stakeholderId ?? conv.stakeholderName,
      convertible_type: conv.kind === 'CONVERTIBLE_NOTE' ? 'NOTE' : 'SAFE',
      investment_amount: { amount: (conv.principalCents / 100).toFixed(2), currency },
      ...(conv.valuationCapCents !== undefined
        ? { valuation_cap: { amount: (conv.valuationCapCents / 100).toFixed(2), currency } }
        : {}),
      ...(conv.discountPct !== undefined ? { conversion_discount: String(conv.discountPct / 100) } : {}),
    })
  }

  return {
    file_type: 'OCF_MANIFEST_FILE',
    ocf_version: '1.0.0',
    generated_at: nowIso,
    issuer: {
      object_type: 'ISSUER',
      id: issuerId,
      legal_name: issuerName,
      country_of_formation: bundle.company?.jurisdiction || 'US',
      ...(bundle.company?.incorporationDate ? { formation_date: bundle.company.incorporationDate } : {}),
    },
    stakeholders,
    stock_classes,
    transactions,
  }
}
