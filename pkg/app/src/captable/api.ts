/**
 * Hanzo CapTable (`/v1/captable/*`) clean-room typed API client (HIP-1111).
 *
 * Canonical first-party API paths matching `hanzoai/cloud/apps/captable` (31 routes):
 *   - GET/PUT           /v1/captable/company
 *   - GET               /v1/captable/summary
 *   - GET/POST          /v1/captable/stakeholders
 *   - PATCH/DELETE      /v1/captable/stakeholders/:id
 *   - GET/POST          /v1/captable/classes
 *   - PATCH             /v1/captable/classes/:id
 *   - GET/POST          /v1/captable/plans
 *   - GET/POST          /v1/captable/shares
 *   - DELETE            /v1/captable/shares/:id
 *   - POST              /v1/captable/shares/transfer
 *   - GET/POST          /v1/captable/options
 *   - DELETE            /v1/captable/options/:id
 *   - GET/POST          /v1/captable/safes
 *   - DELETE            /v1/captable/safes/:id
 *   - GET/POST          /v1/captable/convertibles
 *   - DELETE            /v1/captable/convertibles/:id
 *   - GET/POST          /v1/captable/rounds
 *   - POST              /v1/captable/rounds/:id/investments
 *   - POST              /v1/captable/rounds/:id/close
 */

import { api } from '../lib/api'
import { bearer, org } from '../lib/session'

export interface CapTableRequestContext {
  baseUrl?: string
  token?: string | null
  orgId?: string | null
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}

export class CapTableApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'CapTableApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export type StakeholderType =
  | 'FOUNDER'
  | 'INVESTOR'
  | 'EMPLOYEE'
  | 'ADVISOR'
  | 'OFFICER'
  | 'BOARD_MEMBER'
  | 'ENTITY'
export type ShareClassType = 'COMMON' | 'PREFERRED' | 'OPTION_POOL'
export type CertificateKind = 'SHARE_CERTIFICATE' | 'OPTION_GRANT' | 'RSU' | 'WARRANT'
export type ConvertibleKind = 'SAFE_POST_MONEY' | 'SAFE_PRE_MONEY' | 'CONVERTIBLE_NOTE'

export interface CapTableCompany {
  id?: string
  name: string
  legalName?: string
  jurisdiction?: string
  incorporationDate?: string
  currency?: string
  authorizedShares?: number
  parValueCents?: number
}

export interface ShareClassOwnership {
  shareClassId: string
  name: string
  type: ShareClassType
  shares: number
  authorizedShares?: number
  ownershipPct: number
}

export interface StakeholderOwnershipSnapshot {
  stakeholderId: string
  name: string
  type?: StakeholderType
  shares: number
  options: number
  fullyDilutedShares: number
  ownershipPct: number
  fullyDilutedPct: number
}

export interface CapTableSummary {
  companyName?: string
  totalAuthorizedShares: number
  totalIssuedShares: number
  grantedOptions: number
  fullyDilutedShares: number
  optionPoolAuthorized: number
  optionPoolAvailable: number
  totalRaisedCents: number
  latestValuationCents: number
  pricePerShareCents: number
  stakeholderCount: number
  shareClassCount: number
  roundsCount: number
  safesTotalCents: number
  notesTotalCents: number
  ownershipByClass: ShareClassOwnership[]
  byStakeholder: StakeholderOwnershipSnapshot[]
}

export interface Stakeholder {
  id: string
  name: string
  email?: string
  type: StakeholderType
  shares: number
  options?: number
  fullyDilutedShares: number
  ownershipPct: number
  fullyDilutedPct: number
  createdAt?: string
}

export interface ShareClass {
  id: string
  name: string
  type: ShareClassType
  authorizedShares: number
  issuedShares: number
  parValueCents?: number
  pricePerShareCents?: number
  liquidationPreference?: string
  liquidationMultiple?: number
  participating?: boolean
  participationCapMultiple?: number | null
  seniority?: number
}

export interface OptionPlan {
  id: string
  name: string
  shareClassId?: string
  authorizedShares: number
  grantedShares: number
  availableShares: number
  boardApprovalDate?: string
  createdAt?: string
}

export interface EquityCertificate {
  id: string
  certificateNumber: string
  kind: CertificateKind
  stakeholderId: string
  stakeholderName: string
  shareClassId?: string
  shareClassName: string
  planId?: string
  shares: number
  vestedShares?: number
  exercisePriceCents?: number
  pricePerShareCents?: number
  vestingStartDate?: string
  cliffMonths?: number
  totalMonths?: number
  issuedAt?: string
  status: 'ACTIVE' | 'EXERCISED' | 'CANCELLED' | 'PENDING'
}

export interface ConvertibleInstrument {
  id: string
  kind: ConvertibleKind
  stakeholderId?: string
  stakeholderName: string
  principalCents: number
  valuationCapCents?: number
  discountPct?: number
  interestRatePct?: number
  maturityDate?: string | null
  issuedAt?: string
  status: 'OUTSTANDING' | 'CONVERTED' | 'REPAID'
}

export interface RoundInvestment {
  id: string
  roundId: string
  stakeholderId: string
  stakeholderName?: string
  amountCents: number
  shares?: number
  createdAt?: string
}

export interface FundingRound {
  id: string
  name: string
  stage?: string
  shareClassId?: string
  preMoneyValuationCents: number
  amountRaisedCents: number
  postMoneyValuationCents: number
  pricePerShareCents?: number
  newSharesIssued?: number
  closedAt?: string | null
  status: 'OPEN' | 'CLOSED' | 'MODELED'
  investments?: RoundInvestment[]
}

export interface UpdateCompanyInput {
  name: string
  legalName?: string
  jurisdiction?: string
  incorporationDate?: string
  currency?: string
}

export interface CreateStakeholderInput {
  name: string
  email?: string
  type: StakeholderType
}

export interface UpdateStakeholderInput {
  name?: string
  email?: string
  type?: StakeholderType
}

export interface CreateShareClassInput {
  name: string
  type: ShareClassType
  authorizedShares: number
  parValue?: number
  pricePerShare?: number
  liquidationPreference?: string
  liquidationMultiple?: number
  participating?: boolean
  seniority?: number
}

export interface UpdateShareClassInput {
  name?: string
  authorizedShares?: number
  pricePerShare?: number
  liquidationPreference?: string
  liquidationMultiple?: number
  participating?: boolean
  seniority?: number
}

export interface CreateOptionPlanInput {
  name: string
  shareClassId?: string
  authorizedShares: number
  boardApprovalDate?: string
}

export interface IssueSharesInput {
  stakeholderId: string
  shareClassId: string
  shares: number
  pricePerShare?: number
  certificateNumber?: string
  issuedAt?: string
}

export interface TransferSharesInput {
  fromStakeholderId: string
  toStakeholderId: string
  shareClassId: string
  shares: number
  pricePerShare?: number
  certificateId?: string
}

export interface GrantOptionsInput {
  stakeholderId: string
  planId?: string
  shareClassId?: string
  shares: number
  exercisePrice?: number
  vestingStartDate?: string
  cliffMonths?: number
  totalMonths?: number
  grantNumber?: string
}

export interface CreateSafeInput {
  stakeholderId?: string
  stakeholderName?: string
  kind?: 'SAFE_POST_MONEY' | 'SAFE_PRE_MONEY'
  principal: number
  valuationCap?: number
  discountPct?: number
  issuedAt?: string
}

export interface CreateConvertibleInput {
  stakeholderId?: string
  stakeholderName?: string
  kind?: ConvertibleKind
  principal: number
  valuationCap?: number
  discountPct?: number
  interestRatePct?: number
  maturityDate?: string
  issuedAt?: string
}

export interface CreateFundingRoundInput {
  name: string
  stage?: string
  shareClassId?: string
  /** USD dollars (preferred real backend contract). */
  preMoneyValuation?: number
  /** USD dollars (preferred real backend contract). */
  amountRaised?: number
  /** Optional cents aliases retained for caller ergonomics. */
  preMoneyValuationCents?: number
  amountRaisedCents?: number
  pricePerShare?: number
  status?: 'OPEN' | 'CLOSED' | 'MODELED'
}

export interface AddRoundInvestmentInput {
  stakeholderId: string
  amount: number
  shares?: number
}

export interface CloseFundingRoundInput {
  closedAt?: string
  pricePerShare?: number
}

function buildHeaders(ctx: CapTableRequestContext, extra?: Record<string, string>): Record<string, string> {
  const token = ctx.token !== undefined ? ctx.token : bearer()
  const orgId = ctx.orgId !== undefined ? ctx.orgId : org()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extra,
  }
  if (token) headers.Authorization = `Bearer ${token}`
  if (orgId) headers['X-Org-Id'] = orgId
  return headers
}

async function requestJson<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {},
  ctx: CapTableRequestContext = {},
): Promise<T> {
  const base = (ctx.baseUrl ?? api()).replace(/\/+$/, '')
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`
  const fetcher = ctx.fetchImpl ?? fetch
  const extra: Record<string, string> = {}
  if (init.body !== undefined) extra['Content-Type'] = 'application/json'

  const res = await fetcher(url, {
    method: init.method ?? 'GET',
    headers: buildHeaders(ctx, extra),
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    signal: ctx.signal,
  })

  const raw = await res.text()
  let parsed: unknown = null
  if (raw) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = { message: raw }
    }
  }

  if (!res.ok) {
    const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>
    const nested = (obj.error && typeof obj.error === 'object' ? obj.error : null) as Record<string, unknown> | null
    const message =
      (typeof nested?.message === 'string' && nested.message) ||
      (typeof obj.message === 'string' && obj.message) ||
      (typeof obj.error === 'string' && obj.error) ||
      `CapTable request failed (${res.status})`
    const code =
      (typeof nested?.code === 'string' && nested.code) ||
      (typeof obj.code === 'string' && obj.code) ||
      undefined
    throw new CapTableApiError(message, res.status, code, parsed)
  }

  return (parsed ?? {}) as T
}

function asArray<T>(payload: unknown, keys: readonly string[]): T[] {
  if (Array.isArray(payload)) return payload as T[]
  if (payload && typeof payload === 'object') {
    const rec = payload as Record<string, unknown>
    for (const k of keys) {
      if (Array.isArray(rec[k])) return rec[k] as T[]
    }
  }
  return []
}

function num(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function hasNum(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return false
  return Number.isFinite(Number(value))
}

/**
 * Convert either explicit `*Cents` fields or USD dollar fields into integer cents.
 * Explicit cents take precedence when provided; otherwise USD dollar values are multiplied by 100.
 */
function toCents(dollarsVal: unknown, centsVal?: unknown): number {
  if (hasNum(centsVal)) return Math.round(num(centsVal))
  if (hasNum(dollarsVal)) return Math.round(num(dollarsVal) * 100)
  return 0
}

function toOptionalCents(dollarsVal: unknown, centsVal?: unknown): number | undefined {
  if (hasNum(centsVal)) return Math.round(num(centsVal))
  if (hasNum(dollarsVal)) return Math.round(num(dollarsVal) * 100)
  return undefined
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
}

function parseLiquidationMultiple(raw: unknown, text?: string): number | undefined {
  if (hasNum(raw)) return num(raw)
  if (text) {
    const m = /(\d+(?:\.\d+)?)\s*x/i.exec(text)
    if (m) return Number(m[1])
  }
  return undefined
}

function normalizeCompany(raw: unknown): CapTableCompany {
  const r = asRecord(raw)
  return {
    id: typeof r.id === 'string' ? r.id : undefined,
    name: String(r.name ?? r.companyName ?? r.company_name ?? ''),
    legalName: typeof (r.legalName ?? r.legal_name) === 'string' ? String(r.legalName ?? r.legal_name) : undefined,
    jurisdiction: typeof r.jurisdiction === 'string' ? r.jurisdiction : undefined,
    incorporationDate: typeof (r.incorporationDate ?? r.incorporation_date) === 'string' ? String(r.incorporationDate ?? r.incorporation_date) : undefined,
    currency: typeof r.currency === 'string' ? r.currency : 'USD',
    authorizedShares: hasNum(r.authorizedShares ?? r.authorized_shares) ? num(r.authorizedShares ?? r.authorized_shares) : undefined,
    parValueCents: toOptionalCents(r.parValue ?? r.par_value, r.parValueCents ?? r.par_value_cents),
  }
}

function normalizeShareClassType(raw: unknown, name?: string): ShareClassType {
  const up = String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
  if (up === 'PREFERRED' || up.includes('PREFERRED')) return 'PREFERRED'
  if (
    up === 'OPTION_POOL' ||
    up === 'OPTION' ||
    up === 'OPTIONS' ||
    up === 'POOL' ||
    up === 'EQUITY_PLAN' ||
    up === 'INCENTIVE_PLAN'
  ) {
    return 'OPTION_POOL'
  }
  if (!up && name && /option\s*pool|incentive\s*(plan|pool)|esop/i.test(name)) {
    return 'OPTION_POOL'
  }
  return 'COMMON'
}

function normalizeStakeholderRole(
  r: Record<string, unknown>,
  fallback?: StakeholderType,
): StakeholderType | undefined {
  const candidates = [
    r.currentRelationship,
    r.current_relationship,
    r.relationship,
    r.role,
    r.type,
    r.stakeholderType,
    r.stakeholder_type,
  ]
  for (const cand of candidates) {
    if (typeof cand !== 'string' || !cand.trim()) continue
    const up = cand.trim().toUpperCase().replace(/[\s-]+/g, '_')
    if (
      up === 'FOUNDER' ||
      up === 'INVESTOR' ||
      up === 'EMPLOYEE' ||
      up === 'ADVISOR' ||
      up === 'OFFICER' ||
      up === 'BOARD_MEMBER' ||
      up === 'ENTITY'
    ) {
      return up
    }
    if (up === 'EX_EMPLOYEE') return 'EMPLOYEE'
    if (up === 'CONSULTANT') return 'ADVISOR'
    if (up === 'EXECUTIVE') return 'OFFICER'
    if (up === 'BOARD' || up === 'DIRECTOR') return 'BOARD_MEMBER'
  }
  return fallback
}

export function normalizeSummary(raw: unknown): CapTableSummary {
  const r = asRecord(raw)
  const totals = asRecord(r.totals)
  const roundsObj = asRecord(r.rounds)
  const convertiblesObj = asRecord(r.convertibles)
  const companyObj = asRecord(r.company)

  const byClassRaw = Array.isArray(r.ownershipByClass)
    ? r.ownershipByClass
    : Array.isArray(r.ownership_by_class)
      ? r.ownership_by_class
      : Array.isArray(r.byShareClass)
        ? r.byShareClass
        : Array.isArray(r.by_share_class)
          ? r.by_share_class
          : []

  const byStakeholderRaw = Array.isArray(r.byStakeholder)
    ? r.byStakeholder
    : Array.isArray(r.by_stakeholder)
      ? r.by_stakeholder
      : []

  const totalIssuedShares = num(
    r.totalIssuedShares ??
      r.total_issued_shares ??
      totals.outstandingShares ??
      totals.issuedShares ??
      totals.issued,
  )
  const grantedOptions = num(
    r.grantedOptions ?? r.granted_options ?? totals.grantedOptions ?? totals.granted,
  )
  const rawFullyDiluted = num(
    r.fullyDilutedShares ?? r.fully_diluted_shares ?? totals.fullyDilutedShares ?? totals.fullyDiluted,
    totalIssuedShares + grantedOptions,
  )

  const preliminaryClasses = byClassRaw.map((entry) => {
    const e = asRecord(entry)
    const name = String(e.name ?? e.className ?? e.class_name ?? 'Common')
    const type = normalizeShareClassType(e.type ?? e.classType ?? e.class_type, name)
    const shares = num(
      e.shares ??
        e.issued ??
        e.issuedShares ??
        e.issued_shares ??
        e.outstandingShares ??
        e.outstanding ??
        e.granted ??
        e.grantedShares,
    )
    const authorizedShares = hasNum(e.authorizedShares ?? e.authorized_shares ?? e.authorized)
      ? num(e.authorizedShares ?? e.authorized_shares ?? e.authorized)
      : undefined
    const rawPct = hasNum(e.ownershipPct ?? e.ownership_pct ?? e.percentage ?? e.pct)
      ? num(e.ownershipPct ?? e.ownership_pct ?? e.percentage ?? e.pct)
      : undefined
    return {
      shareClassId: String(e.shareClassId ?? e.share_class_id ?? e.classId ?? e.id ?? name),
      name,
      type,
      shares,
      authorizedShares,
      rawPct,
    }
  })

  const classSharesSum = preliminaryClasses.reduce((acc, c) => acc + c.shares, 0)
  const fullyDilutedShares = rawFullyDiluted > 0 ? rawFullyDiluted : classSharesSum

  const ownershipByClass: ShareClassOwnership[] = preliminaryClasses.map((c) => ({
    shareClassId: c.shareClassId,
    name: c.name,
    type: c.type,
    shares: c.shares,
    authorizedShares: c.authorizedShares,
    ownershipPct:
      c.rawPct !== undefined && (c.rawPct > 0 || c.shares === 0)
        ? c.rawPct
        : fullyDilutedShares > 0
          ? (c.shares / fullyDilutedShares) * 100
          : 0,
  }))

  const inferredAuthorized = ownershipByClass.reduce((acc, c) => acc + (c.authorizedShares ?? 0), 0)
  const totalAuthorizedShares = num(
    r.totalAuthorizedShares ??
      r.total_authorized_shares ??
      totals.authorizedShares ??
      totals.totalAuthorizedShares ??
      companyObj.authorizedShares,
    inferredAuthorized,
  )

  const byStakeholder: StakeholderOwnershipSnapshot[] = byStakeholderRaw.map((entry) => {
    const e = asRecord(entry)
    const shares = num(e.shares ?? e.issued ?? e.issuedShares ?? e.outstandingShares ?? e.shareCount)
    const options = num(e.options ?? e.grantedOptions ?? e.optionShares ?? e.optionCount)
    const fd = num(e.fullyDilutedShares ?? e.fully_diluted_shares ?? e.fullyDiluted, shares + options)
    const type = normalizeStakeholderRole(e)
    const rawOwnPct = hasNum(e.ownershipPct ?? e.ownership_pct)
      ? num(e.ownershipPct ?? e.ownership_pct)
      : undefined
    const rawFdPct = hasNum(e.fullyDilutedPct ?? e.fully_diluted_pct ?? e.percentage ?? e.pct)
      ? num(e.fullyDilutedPct ?? e.fully_diluted_pct ?? e.percentage ?? e.pct)
      : undefined
    return {
      stakeholderId: String(e.stakeholderId ?? e.stakeholder_id ?? e.id ?? ''),
      name: String(e.name ?? e.stakeholderName ?? ''),
      type,
      shares,
      options,
      fullyDilutedShares: fd,
      ownershipPct:
        rawOwnPct !== undefined && (rawOwnPct > 0 || shares === 0)
          ? rawOwnPct
          : totalIssuedShares > 0
            ? (shares / totalIssuedShares) * 100
            : 0,
      fullyDilutedPct:
        rawFdPct !== undefined && (rawFdPct > 0 || fd === 0)
          ? rawFdPct
          : fullyDilutedShares > 0
            ? (fd / fullyDilutedShares) * 100
            : 0,
    }
  })

  // Real Go backend reports convertibles.{safes,notes} and rounds.{totalRaised,latestValuation,pricePerShare} in USD dollars.
  const safesTotalCents = toCents(
    convertiblesObj.safes ?? convertiblesObj.safesTotal ?? convertiblesObj.safeAmount,
    convertiblesObj.safesCents,
  )
  const notesTotalCents = toCents(
    convertiblesObj.notes ?? convertiblesObj.notesTotal ?? convertiblesObj.noteAmount,
    convertiblesObj.notesCents,
  )

  const roundsRaisedCents = toCents(
    roundsObj.totalRaised ?? roundsObj.total_raised ?? r.totalRaised ?? r.total_raised,
    r.totalRaisedCents ?? r.total_raised_cents ?? roundsObj.totalRaisedCents,
  )
  const totalRaisedCents = roundsRaisedCents > 0 ? roundsRaisedCents : safesTotalCents + notesTotalCents

  const latestValuationCents = toCents(
    roundsObj.latestValuation ??
      roundsObj.latest_valuation ??
      roundsObj.latestPostMoney ??
      roundsObj.postMoneyValuation ??
      r.latestValuation ??
      r.latest_valuation,
    r.latestValuationCents ?? r.latest_valuation_cents ?? roundsObj.latestValuationCents ?? roundsObj.latestPostMoneyCents,
  )

  const pricePerShareCents = toCents(
    roundsObj.pricePerShare ?? roundsObj.price_per_share ?? r.pricePerShare ?? r.price_per_share,
    r.pricePerShareCents ?? r.price_per_share_cents ?? roundsObj.pricePerShareCents,
  )

  const poolClasses = ownershipByClass.filter(
    (c) => c.type === 'OPTION_POOL' || /option\s*pool|incentive\s*(plan|pool)|esop/i.test(c.name),
  )
  const inferredPoolAuthorized = poolClasses.reduce((acc, c) => acc + (c.authorizedShares ?? 0), 0)
  const inferredPoolIssued = poolClasses.reduce((acc, c) => acc + c.shares, 0)

  const rawPoolAuthorized =
    r.optionPoolAuthorized ??
    r.option_pool_authorized ??
    totals.optionPoolAuthorized ??
    totals.option_pool_authorized ??
    totals.optionPool ??
    totals.optionPoolTotal
  const optionPoolAuthorized =
    hasNum(rawPoolAuthorized) && num(rawPoolAuthorized) > 0
      ? num(rawPoolAuthorized)
      : inferredPoolAuthorized

  const rawPoolAvailable =
    r.optionPoolAvailable ??
    r.option_pool_available ??
    totals.optionPoolAvailable ??
    totals.option_pool_available
  const computedPoolAvailable = Math.max(
    0,
    optionPoolAuthorized - (inferredPoolIssued > 0 ? inferredPoolIssued : grantedOptions),
  )
  const optionPoolAvailable =
    hasNum(rawPoolAvailable) && (num(rawPoolAvailable) > 0 || computedPoolAvailable === 0)
      ? num(rawPoolAvailable)
      : computedPoolAvailable

  const companyNameRaw = r.companyName ?? r.company_name ?? companyObj.name
  return {
    companyName: typeof companyNameRaw === 'string' && companyNameRaw.trim() ? companyNameRaw : undefined,
    totalAuthorizedShares,
    totalIssuedShares,
    grantedOptions,
    fullyDilutedShares,
    optionPoolAuthorized,
    optionPoolAvailable,
    totalRaisedCents,
    latestValuationCents,
    pricePerShareCents,
    stakeholderCount: num(totals.stakeholders ?? r.stakeholderCount, byStakeholder.length),
    shareClassCount: num(totals.shareClasses ?? r.shareClassCount, ownershipByClass.length),
    roundsCount: num(roundsObj.count ?? r.roundsCount),
    safesTotalCents,
    notesTotalCents,
    ownershipByClass,
    byStakeholder,
  }
}

export function normalizeStakeholder(raw: unknown): Stakeholder {
  const r = asRecord(raw)
  const type = normalizeStakeholderRole(r, 'INVESTOR') ?? 'INVESTOR'
  const shares = num(r.shares ?? r.issued ?? r.issuedShares ?? r.outstandingShares)
  const options = num(r.options ?? r.grantedOptions ?? r.optionShares)
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    email: typeof r.email === 'string' ? r.email : undefined,
    type,
    shares,
    options,
    fullyDilutedShares: num(r.fullyDilutedShares ?? r.fully_diluted_shares ?? r.fullyDiluted, shares + options),
    ownershipPct: num(r.ownershipPct ?? r.ownership_pct),
    fullyDilutedPct: num(r.fullyDilutedPct ?? r.fully_diluted_pct ?? r.ownershipPct ?? r.ownership_pct),
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

export function normalizeShareClass(raw: unknown): ShareClass {
  const r = asRecord(raw)
  const name = String(r.name ?? r.className ?? r.class_name ?? '')
  const type = normalizeShareClassType(r.type ?? r.classType ?? r.class_type, name)
  const liqText = typeof (r.liquidationPreference ?? r.liquidation_preference) === 'string'
    ? String(r.liquidationPreference ?? r.liquidation_preference)
    : undefined
  const liqMult = parseLiquidationMultiple(
    r.liquidationMultiple ?? r.liquidation_multiple ?? (typeof r.liquidationPreference === 'number' ? r.liquidationPreference : undefined),
    liqText,
  )
  const participating =
    typeof r.participating === 'boolean'
      ? r.participating
      : liqText
        ? /\bparticipating\b/i.test(liqText) && !/non-?participating/i.test(liqText)
        : false

  return {
    id: String(r.id ?? r.shareClassId ?? r.share_class_id ?? ''),
    name,
    type,
    authorizedShares: num(r.authorizedShares ?? r.authorized_shares ?? r.authorized),
    issuedShares: num(r.issuedShares ?? r.issued_shares ?? r.issued ?? r.outstandingShares ?? r.outstanding ?? r.granted),
    parValueCents: toOptionalCents(r.parValue ?? r.par_value, r.parValueCents ?? r.par_value_cents),
    pricePerShareCents: toOptionalCents(r.pricePerShare ?? r.price_per_share, r.pricePerShareCents ?? r.price_per_share_cents),
    liquidationPreference: liqText ?? (liqMult ? `${liqMult}x ${participating ? 'participating' : 'non-participating'}` : undefined),
    liquidationMultiple: liqMult,
    participating,
    participationCapMultiple: hasNum(r.participationCapMultiple ?? r.participation_cap)
      ? num(r.participationCapMultiple ?? r.participation_cap)
      : null,
    seniority: hasNum(r.seniority) ? num(r.seniority) : undefined,
  }
}

function normalizeOptionPlan(raw: unknown): OptionPlan {
  const r = asRecord(raw)
  const authorized = num(
    r.authorizedShares ?? r.authorized_shares ?? r.authorized ?? r.totalPool ?? r.total_pool ?? r.poolSize ?? r.totalShares,
  )
  const granted = num(r.grantedShares ?? r.granted_shares ?? r.granted ?? r.issuedShares ?? r.issued)
  const rawAvail = r.availableShares ?? r.available_shares ?? r.available
  const computedAvail = Math.max(0, authorized - granted)
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? 'Equity Incentive Plan'),
    shareClassId: typeof (r.shareClassId ?? r.share_class_id ?? r.classId) === 'string'
      ? String(r.shareClassId ?? r.share_class_id ?? r.classId)
      : undefined,
    authorizedShares: authorized,
    grantedShares: granted,
    availableShares: hasNum(rawAvail) && (num(rawAvail) > 0 || computedAvail === 0) ? num(rawAvail) : computedAvail,
    boardApprovalDate: typeof (r.boardApprovalDate ?? r.board_approval_date) === 'string'
      ? String(r.boardApprovalDate ?? r.board_approval_date)
      : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

function normalizeCertificate(raw: unknown, defaultKind: CertificateKind = 'SHARE_CERTIFICATE'): EquityCertificate {
  const r = asRecord(raw)
  const kindRaw = String(r.kind ?? r.type ?? defaultKind).toUpperCase()
  const kind: CertificateKind =
    kindRaw === 'OPTION_GRANT' || kindRaw === 'OPTION' || kindRaw === 'ISO' || kindRaw === 'NSO'
      ? 'OPTION_GRANT'
      : kindRaw === 'RSU'
        ? 'RSU'
        : kindRaw === 'WARRANT'
          ? 'WARRANT'
          : defaultKind
  const statusRaw = String(r.status ?? 'ACTIVE').toUpperCase()
  const status: EquityCertificate['status'] =
    statusRaw === 'EXERCISED' || statusRaw === 'CANCELLED' || statusRaw === 'PENDING' ? statusRaw : 'ACTIVE'
  return {
    id: String(r.id ?? ''),
    certificateNumber: String(r.certificateNumber ?? r.certificate_number ?? r.grantNumber ?? r.grant_number ?? r.id ?? ''),
    kind,
    stakeholderId: String(r.stakeholderId ?? r.stakeholder_id ?? ''),
    stakeholderName: String(r.stakeholderName ?? r.stakeholder_name ?? ''),
    shareClassId: typeof (r.shareClassId ?? r.share_class_id ?? r.classId) === 'string'
      ? String(r.shareClassId ?? r.share_class_id ?? r.classId)
      : undefined,
    shareClassName: String(r.shareClassName ?? r.share_class_name ?? r.className ?? r.planName ?? ''),
    planId: typeof (r.planId ?? r.plan_id) === 'string' ? String(r.planId ?? r.plan_id) : undefined,
    shares: num(r.shares ?? r.quantity),
    vestedShares: hasNum(r.vestedShares ?? r.vested_shares) ? num(r.vestedShares ?? r.vested_shares) : undefined,
    exercisePriceCents: toOptionalCents(
      r.exercisePrice ?? r.exercise_price ?? r.strikePrice,
      r.exercisePriceCents ?? r.exercise_price_cents,
    ),
    pricePerShareCents: toOptionalCents(
      r.pricePerShare ?? r.price_per_share,
      r.pricePerShareCents ?? r.price_per_share_cents,
    ),
    vestingStartDate: typeof (r.vestingStartDate ?? r.vesting_start_date) === 'string'
      ? String(r.vestingStartDate ?? r.vesting_start_date)
      : undefined,
    cliffMonths: hasNum(r.cliffMonths ?? r.cliff_months) ? num(r.cliffMonths ?? r.cliff_months) : undefined,
    totalMonths: hasNum(r.totalMonths ?? r.total_months ?? r.vestingMonths) ? num(r.totalMonths ?? r.total_months ?? r.vestingMonths) : undefined,
    issuedAt: typeof (r.issuedAt ?? r.issued_at ?? r.grantDate ?? r.grant_date ?? r.createdAt) === 'string'
      ? String(r.issuedAt ?? r.issued_at ?? r.grantDate ?? r.grant_date ?? r.createdAt)
      : undefined,
    status,
  }
}

function normalizeConvertible(raw: unknown, defaultKind: ConvertibleKind = 'SAFE_POST_MONEY'): ConvertibleInstrument {
  const r = asRecord(raw)
  const kindRaw = String(r.kind ?? r.type ?? r.safeType ?? defaultKind).toUpperCase()
  const kind: ConvertibleKind =
    kindRaw === 'SAFE_PRE_MONEY' || kindRaw === 'PRE_MONEY'
      ? 'SAFE_PRE_MONEY'
      : kindRaw === 'CONVERTIBLE_NOTE' || kindRaw === 'NOTE'
        ? 'CONVERTIBLE_NOTE'
        : defaultKind
  const statusRaw = String(r.status ?? 'OUTSTANDING').toUpperCase()
  const status: ConvertibleInstrument['status'] =
    statusRaw === 'CONVERTED' || statusRaw === 'REPAID' ? statusRaw : 'OUTSTANDING'
  return {
    id: String(r.id ?? ''),
    kind,
    stakeholderId: typeof (r.stakeholderId ?? r.stakeholder_id) === 'string' ? String(r.stakeholderId ?? r.stakeholder_id) : undefined,
    stakeholderName: String(r.stakeholderName ?? r.stakeholder_name ?? r.investorName ?? ''),
    principalCents: toCents(
      r.principal ?? r.investmentAmount ?? r.investment_amount ?? r.amount,
      r.principalCents ?? r.principal_cents,
    ),
    valuationCapCents: toOptionalCents(
      r.valuationCap ?? r.valuation_cap ?? r.cap,
      r.valuationCapCents ?? r.valuation_cap_cents,
    ),
    discountPct: hasNum(r.discountPct ?? r.discount_pct ?? r.discount)
      ? num(r.discountPct ?? r.discount_pct ?? r.discount)
      : undefined,
    interestRatePct: hasNum(r.interestRatePct ?? r.interest_rate_pct ?? r.interestRate)
      ? num(r.interestRatePct ?? r.interest_rate_pct ?? r.interestRate)
      : undefined,
    maturityDate: typeof (r.maturityDate ?? r.maturity_date) === 'string' ? String(r.maturityDate ?? r.maturity_date) : null,
    issuedAt: typeof (r.issuedAt ?? r.issued_at ?? r.createdAt) === 'string' ? String(r.issuedAt ?? r.issued_at ?? r.createdAt) : undefined,
    status,
  }
}

function normalizeInvestment(raw: unknown, fallbackRoundId: string): RoundInvestment {
  const r = asRecord(raw)
  return {
    id: String(r.id ?? ''),
    roundId: String(r.roundId ?? r.round_id ?? fallbackRoundId),
    stakeholderId: String(r.stakeholderId ?? r.stakeholder_id ?? ''),
    stakeholderName: typeof (r.stakeholderName ?? r.stakeholder_name) === 'string'
      ? String(r.stakeholderName ?? r.stakeholder_name)
      : undefined,
    amountCents: toCents(r.amount ?? r.investmentAmount, r.amountCents ?? r.amount_cents),
    shares: hasNum(r.shares) ? num(r.shares) : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

function normalizeRound(raw: unknown): FundingRound {
  const r = asRecord(raw)
  const id = String(r.id ?? '')
  const pre = toCents(
    r.preMoneyValuation ?? r.pre_money_valuation ?? r.preMoney,
    r.preMoneyValuationCents ?? r.pre_money_valuation_cents,
  )
  const raised = toCents(
    r.amountRaised ?? r.amount_raised ?? r.targetAmount ?? r.raised,
    r.amountRaisedCents ?? r.amount_raised_cents,
  )
  const hasExplicitPost =
    hasNum(r.postMoneyValuationCents ?? r.post_money_valuation_cents) ||
    hasNum(r.postMoneyValuation ?? r.post_money_valuation ?? r.postMoney)
  const post = hasExplicitPost
    ? toCents(
        r.postMoneyValuation ?? r.post_money_valuation ?? r.postMoney,
        r.postMoneyValuationCents ?? r.post_money_valuation_cents,
      )
    : pre + raised
  const statusRaw = String(r.status ?? 'OPEN').toUpperCase()
  const status: FundingRound['status'] =
    statusRaw === 'CLOSED' || statusRaw === 'MODELED' ? statusRaw : 'OPEN'
  const investmentsRaw = Array.isArray(r.investments) ? r.investments : []
  return {
    id,
    name: String(r.name ?? ''),
    stage: typeof r.stage === 'string' ? r.stage : undefined,
    shareClassId: typeof (r.shareClassId ?? r.share_class_id) === 'string' ? String(r.shareClassId ?? r.share_class_id) : undefined,
    preMoneyValuationCents: pre,
    amountRaisedCents: raised,
    postMoneyValuationCents: post,
    pricePerShareCents: toOptionalCents(
      r.pricePerShare ?? r.price_per_share,
      r.pricePerShareCents ?? r.price_per_share_cents,
    ),
    newSharesIssued: hasNum(r.newSharesIssued ?? r.new_shares_issued) ? num(r.newSharesIssued ?? r.new_shares_issued) : undefined,
    closedAt: typeof (r.closedAt ?? r.closed_at) === 'string' ? String(r.closedAt ?? r.closed_at) : null,
    status,
    investments: investmentsRaw.length > 0 ? investmentsRaw.map((inv) => normalizeInvestment(inv, id)) : undefined,
  }
}

// ── Company ───────────────────────────────────────────────────────────────

export async function getCompany(ctx: CapTableRequestContext = {}): Promise<CapTableCompany> {
  const data = await requestJson<Record<string, unknown>>('/v1/captable/company', { method: 'GET' }, ctx)
  const payload = data.company && typeof data.company === 'object' ? data.company : data
  return normalizeCompany(payload)
}

export async function updateCompany(
  input: UpdateCompanyInput,
  ctx: CapTableRequestContext = {},
): Promise<CapTableCompany> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/company',
    { method: 'PUT', body: input },
    ctx,
  )
  const payload = data.company && typeof data.company === 'object' ? data.company : data
  return normalizeCompany(payload)
}

// ── Summary ───────────────────────────────────────────────────────────────

export async function getCapTableSummary(ctx: CapTableRequestContext = {}): Promise<CapTableSummary> {
  const data = await requestJson<Record<string, unknown>>('/v1/captable/summary', { method: 'GET' }, ctx)
  const payload = data.summary && typeof data.summary === 'object' ? data.summary : data
  return normalizeSummary(payload)
}

// ── Stakeholders ──────────────────────────────────────────────────────────

export async function listStakeholders(ctx: CapTableRequestContext = {}): Promise<Stakeholder[]> {
  const data = await requestJson<unknown>('/v1/captable/stakeholders', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['stakeholders', 'items', 'data']).map(normalizeStakeholder)
}

export async function createStakeholder(
  input: CreateStakeholderInput,
  ctx: CapTableRequestContext = {},
): Promise<Stakeholder> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/stakeholders',
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.stakeholder && typeof data.stakeholder === 'object' ? data.stakeholder : data
  return normalizeStakeholder(payload)
}

export async function updateStakeholder(
  id: string,
  input: UpdateStakeholderInput,
  ctx: CapTableRequestContext = {},
): Promise<Stakeholder> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/captable/stakeholders/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: input },
    ctx,
  )
  const payload = data.stakeholder && typeof data.stakeholder === 'object' ? data.stakeholder : data
  return normalizeStakeholder(payload)
}

export async function deleteStakeholder(id: string, ctx: CapTableRequestContext = {}): Promise<void> {
  await requestJson<unknown>(
    `/v1/captable/stakeholders/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    ctx,
  )
}

// ── Share Classes (`/v1/captable/classes`) ────────────────────────────────

export async function listShareClasses(ctx: CapTableRequestContext = {}): Promise<ShareClass[]> {
  const data = await requestJson<unknown>('/v1/captable/classes', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['classes', 'shareClasses', 'share_classes', 'items', 'data']).map(normalizeShareClass)
}

export async function createShareClass(
  input: CreateShareClassInput,
  ctx: CapTableRequestContext = {},
): Promise<ShareClass> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/classes',
    { method: 'POST', body: input },
    ctx,
  )
  const payload =
    data.shareClass && typeof data.shareClass === 'object'
      ? data.shareClass
      : data.class && typeof data.class === 'object'
        ? data.class
        : data
  return normalizeShareClass(payload)
}

export async function updateShareClass(
  id: string,
  input: UpdateShareClassInput,
  ctx: CapTableRequestContext = {},
): Promise<ShareClass> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/captable/classes/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: input },
    ctx,
  )
  const payload =
    data.shareClass && typeof data.shareClass === 'object'
      ? data.shareClass
      : data.class && typeof data.class === 'object'
        ? data.class
        : data
  return normalizeShareClass(payload)
}

// ── Option Plans (`/v1/captable/plans`) ───────────────────────────────────

export async function listOptionPlans(ctx: CapTableRequestContext = {}): Promise<OptionPlan[]> {
  const data = await requestJson<unknown>('/v1/captable/plans', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['plans', 'optionPlans', 'items', 'data']).map(normalizeOptionPlan)
}

export async function createOptionPlan(
  input: CreateOptionPlanInput,
  ctx: CapTableRequestContext = {},
): Promise<OptionPlan> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/plans',
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.plan && typeof data.plan === 'object' ? data.plan : data
  return normalizeOptionPlan(payload)
}

// ── Shares (`/v1/captable/shares`) ────────────────────────────────────────

export async function listShares(ctx: CapTableRequestContext = {}): Promise<EquityCertificate[]> {
  const data = await requestJson<unknown>('/v1/captable/shares', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['shares', 'certificates', 'issuances', 'items', 'data']).map((entry) =>
    normalizeCertificate(entry, 'SHARE_CERTIFICATE'),
  )
}

export async function issueShares(
  input: IssueSharesInput,
  ctx: CapTableRequestContext = {},
): Promise<EquityCertificate> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/shares',
    { method: 'POST', body: input },
    ctx,
  )
  const payload =
    data.share && typeof data.share === 'object'
      ? data.share
      : data.certificate && typeof data.certificate === 'object'
        ? data.certificate
        : data
  return normalizeCertificate(payload, 'SHARE_CERTIFICATE')
}

export async function deleteShares(id: string, ctx: CapTableRequestContext = {}): Promise<void> {
  await requestJson<unknown>(`/v1/captable/shares/${encodeURIComponent(id)}`, { method: 'DELETE' }, ctx)
}

export async function transferShares(
  input: TransferSharesInput,
  ctx: CapTableRequestContext = {},
): Promise<{ transferred: boolean; shares: number }> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/shares/transfer',
    { method: 'POST', body: input },
    ctx,
  )
  return {
    transferred: data.transferred !== false,
    shares: num(data.shares, input.shares),
  }
}

// ── Options (`/v1/captable/options`) ──────────────────────────────────────

export async function listOptions(ctx: CapTableRequestContext = {}): Promise<EquityCertificate[]> {
  const data = await requestJson<unknown>('/v1/captable/options', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['options', 'grants', 'items', 'data']).map((entry) =>
    normalizeCertificate(entry, 'OPTION_GRANT'),
  )
}

export async function grantOptions(
  input: GrantOptionsInput,
  ctx: CapTableRequestContext = {},
): Promise<EquityCertificate> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/options',
    { method: 'POST', body: input },
    ctx,
  )
  const payload =
    data.option && typeof data.option === 'object'
      ? data.option
      : data.grant && typeof data.grant === 'object'
        ? data.grant
        : data
  return normalizeCertificate(payload, 'OPTION_GRANT')
}

export async function deleteOption(id: string, ctx: CapTableRequestContext = {}): Promise<void> {
  await requestJson<unknown>(`/v1/captable/options/${encodeURIComponent(id)}`, { method: 'DELETE' }, ctx)
}

/** Combined shares + options ledger view using the canonical `/v1/captable/shares` & `/v1/captable/options` endpoints. */
export async function listCertificates(ctx: CapTableRequestContext = {}): Promise<EquityCertificate[]> {
  const [shares, options] = await Promise.all([
    listShares(ctx),
    listOptions(ctx).catch(() => [] as EquityCertificate[]),
  ])
  return [...shares, ...options]
}

// ── SAFEs (`/v1/captable/safes`) & Convertible Notes (`/v1/captable/convertibles`) ──

export async function listSafes(ctx: CapTableRequestContext = {}): Promise<ConvertibleInstrument[]> {
  const data = await requestJson<unknown>('/v1/captable/safes', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['safes', 'items', 'data']).map((entry) =>
    normalizeConvertible(entry, 'SAFE_POST_MONEY'),
  )
}

export async function createSafe(
  input: CreateSafeInput,
  ctx: CapTableRequestContext = {},
): Promise<ConvertibleInstrument> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/safes',
    {
      method: 'POST',
      body: {
        ...input,
        investmentAmount: input.principal,
        kind: input.kind ?? 'SAFE_POST_MONEY',
      },
    },
    ctx,
  )
  const payload = data.safe && typeof data.safe === 'object' ? data.safe : data
  return normalizeConvertible(payload, input.kind ?? 'SAFE_POST_MONEY')
}

export async function deleteSafe(id: string, ctx: CapTableRequestContext = {}): Promise<void> {
  await requestJson<unknown>(`/v1/captable/safes/${encodeURIComponent(id)}`, { method: 'DELETE' }, ctx)
}

export async function listConvertibles(ctx: CapTableRequestContext = {}): Promise<ConvertibleInstrument[]> {
  const data = await requestJson<unknown>('/v1/captable/convertibles', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['convertibles', 'notes', 'safes', 'items', 'data']).map((entry) =>
    normalizeConvertible(entry, 'CONVERTIBLE_NOTE'),
  )
}

export async function createConvertible(
  input: CreateConvertibleInput,
  ctx: CapTableRequestContext = {},
): Promise<ConvertibleInstrument> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/convertibles',
    {
      method: 'POST',
      body: {
        ...input,
        kind: input.kind ?? 'CONVERTIBLE_NOTE',
      },
    },
    ctx,
  )
  const payload =
    data.convertible && typeof data.convertible === 'object'
      ? data.convertible
      : data.note && typeof data.note === 'object'
        ? data.note
        : data
  return normalizeConvertible(payload, input.kind ?? 'CONVERTIBLE_NOTE')
}

export async function deleteConvertible(id: string, ctx: CapTableRequestContext = {}): Promise<void> {
  await requestJson<unknown>(
    `/v1/captable/convertibles/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    ctx,
  )
}

// ── Funding Rounds (`/v1/captable/rounds`) ────────────────────────────────

export async function listFundingRounds(ctx: CapTableRequestContext = {}): Promise<FundingRound[]> {
  const data = await requestJson<unknown>('/v1/captable/rounds', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['rounds', 'items', 'data']).map(normalizeRound)
}

export async function createFundingRound(
  input: CreateFundingRoundInput,
  ctx: CapTableRequestContext = {},
): Promise<FundingRound> {
  const preMoneyValuation =
    input.preMoneyValuation !== undefined
      ? input.preMoneyValuation
      : input.preMoneyValuationCents !== undefined
        ? input.preMoneyValuationCents / 100
        : 0
  const amountRaised =
    input.amountRaised !== undefined
      ? input.amountRaised
      : input.amountRaisedCents !== undefined
        ? input.amountRaisedCents / 100
        : 0
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/rounds',
    {
      method: 'POST',
      body: {
        name: input.name,
        stage: input.stage,
        shareClassId: input.shareClassId,
        preMoneyValuation,
        amountRaised,
        pricePerShare: input.pricePerShare,
        status: input.status ?? 'OPEN',
      },
    },
    ctx,
  )
  const payload = data.round && typeof data.round === 'object' ? data.round : data
  return normalizeRound(payload)
}

export async function addRoundInvestment(
  roundId: string,
  input: AddRoundInvestmentInput,
  ctx: CapTableRequestContext = {},
): Promise<RoundInvestment> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/captable/rounds/${encodeURIComponent(roundId)}/investments`,
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.investment && typeof data.investment === 'object' ? data.investment : data
  return normalizeInvestment(payload, roundId)
}

export async function closeFundingRound(
  roundId: string,
  input: CloseFundingRoundInput = {},
  ctx: CapTableRequestContext = {},
): Promise<FundingRound> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/captable/rounds/${encodeURIComponent(roundId)}/close`,
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.round && typeof data.round === 'object' ? data.round : data
  return normalizeRound(payload)
}
