/**
 * Hanzo CapTable (`/v1/captable/*`) clean-room typed API client (HIP-1111).
 *
 * Canonical first-party API paths only (HIP-0119 / HIP-0128):
 *   - GET  /v1/captable/summary
 *   - GET  /v1/captable/stakeholders
 *   - POST /v1/captable/stakeholders
 *   - GET  /v1/captable/share-classes
 *   - POST /v1/captable/share-classes
 *   - GET  /v1/captable/certificates
 *   - POST /v1/captable/certificates
 *   - GET  /v1/captable/convertibles
 *   - POST /v1/captable/convertibles
 *   - GET  /v1/captable/rounds
 *   - POST /v1/captable/rounds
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

export type StakeholderType = 'FOUNDER' | 'INVESTOR' | 'EMPLOYEE' | 'ADVISOR' | 'ENTITY'
export type ShareClassType = 'COMMON' | 'PREFERRED' | 'OPTION_POOL'
export type CertificateKind = 'SHARE_CERTIFICATE' | 'OPTION_GRANT' | 'RSU' | 'WARRANT'
export type ConvertibleKind = 'SAFE_POST_MONEY' | 'SAFE_PRE_MONEY' | 'CONVERTIBLE_NOTE'

export interface ShareClassOwnership {
  shareClassId: string
  name: string
  type: ShareClassType
  shares: number
  ownershipPct: number
}

export interface CapTableSummary {
  companyName?: string
  totalAuthorizedShares: number
  totalIssuedShares: number
  fullyDilutedShares: number
  optionPoolAuthorized: number
  optionPoolAvailable: number
  totalRaisedCents: number
  latestValuationCents: number
  pricePerShareCents: number
  ownershipByClass: ShareClassOwnership[]
}

export interface Stakeholder {
  id: string
  name: string
  email?: string
  type: StakeholderType
  shares: number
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
  seniority?: number
}

export interface EquityCertificate {
  id: string
  certificateNumber: string
  kind: CertificateKind
  stakeholderId: string
  stakeholderName: string
  shareClassId?: string
  shareClassName: string
  shares: number
  vestedShares?: number
  exercisePriceCents?: number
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

export interface FundingRound {
  id: string
  name: string
  stage?: string
  preMoneyValuationCents: number
  amountRaisedCents: number
  postMoneyValuationCents: number
  pricePerShareCents?: number
  newSharesIssued?: number
  closedAt?: string | null
  status: 'OPEN' | 'CLOSED' | 'MODELED'
}

export interface CreateStakeholderInput {
  name: string
  email?: string
  type: StakeholderType
}

export interface CreateFundingRoundInput {
  name: string
  stage?: string
  preMoneyValuationCents: number
  amountRaisedCents: number
  status?: 'OPEN' | 'CLOSED' | 'MODELED'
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
  init: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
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
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function normalizeSummary(raw: unknown): CapTableSummary {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const byClassRaw = Array.isArray(r.ownershipByClass)
    ? r.ownershipByClass
    : Array.isArray(r.ownership_by_class)
      ? r.ownership_by_class
      : []
  return {
    companyName: typeof (r.companyName ?? r.company_name) === 'string' ? String(r.companyName ?? r.company_name) : undefined,
    totalAuthorizedShares: num(r.totalAuthorizedShares ?? r.total_authorized_shares),
    totalIssuedShares: num(r.totalIssuedShares ?? r.total_issued_shares),
    fullyDilutedShares: num(r.fullyDilutedShares ?? r.fully_diluted_shares ?? r.totalIssuedShares),
    optionPoolAuthorized: num(r.optionPoolAuthorized ?? r.option_pool_authorized),
    optionPoolAvailable: num(r.optionPoolAvailable ?? r.option_pool_available),
    totalRaisedCents: num(r.totalRaisedCents ?? r.total_raised_cents),
    latestValuationCents: num(r.latestValuationCents ?? r.latest_valuation_cents),
    pricePerShareCents: num(r.pricePerShareCents ?? r.price_per_share_cents),
    ownershipByClass: byClassRaw.map((entry) => {
      const e = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>
      const typeRaw = String(e.type ?? 'COMMON').toUpperCase()
      const type: ShareClassType =
        typeRaw === 'PREFERRED' ? 'PREFERRED' : typeRaw === 'OPTION_POOL' ? 'OPTION_POOL' : 'COMMON'
      return {
        shareClassId: String(e.shareClassId ?? e.share_class_id ?? e.id ?? e.name ?? ''),
        name: String(e.name ?? 'Common'),
        type,
        shares: num(e.shares),
        ownershipPct: num(e.ownershipPct ?? e.ownership_pct),
      }
    }),
  }
}

function normalizeStakeholder(raw: unknown): Stakeholder {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const typeRaw = String(r.type ?? 'INVESTOR').toUpperCase()
  const type: StakeholderType =
    typeRaw === 'FOUNDER' || typeRaw === 'EMPLOYEE' || typeRaw === 'ADVISOR' || typeRaw === 'ENTITY'
      ? typeRaw
      : 'INVESTOR'
  const shares = num(r.shares)
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    email: typeof r.email === 'string' ? r.email : undefined,
    type,
    shares,
    fullyDilutedShares: num(r.fullyDilutedShares ?? r.fully_diluted_shares, shares),
    ownershipPct: num(r.ownershipPct ?? r.ownership_pct),
    fullyDilutedPct: num(r.fullyDilutedPct ?? r.fully_diluted_pct ?? r.ownershipPct ?? r.ownership_pct),
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

function normalizeShareClass(raw: unknown): ShareClass {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const typeRaw = String(r.type ?? 'COMMON').toUpperCase()
  const type: ShareClassType =
    typeRaw === 'PREFERRED' ? 'PREFERRED' : typeRaw === 'OPTION_POOL' ? 'OPTION_POOL' : 'COMMON'
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    type,
    authorizedShares: num(r.authorizedShares ?? r.authorized_shares),
    issuedShares: num(r.issuedShares ?? r.issued_shares),
    parValueCents: r.parValueCents !== undefined || r.par_value_cents !== undefined ? num(r.parValueCents ?? r.par_value_cents) : undefined,
    pricePerShareCents: r.pricePerShareCents !== undefined || r.price_per_share_cents !== undefined ? num(r.pricePerShareCents ?? r.price_per_share_cents) : undefined,
    liquidationPreference: typeof (r.liquidationPreference ?? r.liquidation_preference) === 'string' ? String(r.liquidationPreference ?? r.liquidation_preference) : undefined,
    seniority: r.seniority !== undefined ? num(r.seniority) : undefined,
  }
}

function normalizeCertificate(raw: unknown): EquityCertificate {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const kindRaw = String(r.kind ?? 'SHARE_CERTIFICATE').toUpperCase()
  const kind: CertificateKind =
    kindRaw === 'OPTION_GRANT' || kindRaw === 'RSU' || kindRaw === 'WARRANT' ? kindRaw : 'SHARE_CERTIFICATE'
  const statusRaw = String(r.status ?? 'ACTIVE').toUpperCase()
  const status: EquityCertificate['status'] =
    statusRaw === 'EXERCISED' || statusRaw === 'CANCELLED' || statusRaw === 'PENDING' ? statusRaw : 'ACTIVE'
  return {
    id: String(r.id ?? ''),
    certificateNumber: String(r.certificateNumber ?? r.certificate_number ?? r.id ?? ''),
    kind,
    stakeholderId: String(r.stakeholderId ?? r.stakeholder_id ?? ''),
    stakeholderName: String(r.stakeholderName ?? r.stakeholder_name ?? ''),
    shareClassId: typeof (r.shareClassId ?? r.share_class_id) === 'string' ? String(r.shareClassId ?? r.share_class_id) : undefined,
    shareClassName: String(r.shareClassName ?? r.share_class_name ?? ''),
    shares: num(r.shares),
    vestedShares: r.vestedShares !== undefined || r.vested_shares !== undefined ? num(r.vestedShares ?? r.vested_shares) : undefined,
    exercisePriceCents: r.exercisePriceCents !== undefined || r.exercise_price_cents !== undefined ? num(r.exercisePriceCents ?? r.exercise_price_cents) : undefined,
    issuedAt: typeof (r.issuedAt ?? r.issued_at) === 'string' ? String(r.issuedAt ?? r.issued_at) : undefined,
    status,
  }
}

function normalizeConvertible(raw: unknown): ConvertibleInstrument {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const kindRaw = String(r.kind ?? 'SAFE_POST_MONEY').toUpperCase()
  const kind: ConvertibleKind =
    kindRaw === 'SAFE_PRE_MONEY' || kindRaw === 'CONVERTIBLE_NOTE' ? kindRaw : 'SAFE_POST_MONEY'
  const statusRaw = String(r.status ?? 'OUTSTANDING').toUpperCase()
  const status: ConvertibleInstrument['status'] =
    statusRaw === 'CONVERTED' || statusRaw === 'REPAID' ? statusRaw : 'OUTSTANDING'
  return {
    id: String(r.id ?? ''),
    kind,
    stakeholderId: typeof (r.stakeholderId ?? r.stakeholder_id) === 'string' ? String(r.stakeholderId ?? r.stakeholder_id) : undefined,
    stakeholderName: String(r.stakeholderName ?? r.stakeholder_name ?? ''),
    principalCents: num(r.principalCents ?? r.principal_cents),
    valuationCapCents: r.valuationCapCents !== undefined || r.valuation_cap_cents !== undefined ? num(r.valuationCapCents ?? r.valuation_cap_cents) : undefined,
    discountPct: r.discountPct !== undefined || r.discount_pct !== undefined ? num(r.discountPct ?? r.discount_pct) : undefined,
    interestRatePct: r.interestRatePct !== undefined || r.interest_rate_pct !== undefined ? num(r.interestRatePct ?? r.interest_rate_pct) : undefined,
    maturityDate: typeof (r.maturityDate ?? r.maturity_date) === 'string' ? String(r.maturityDate ?? r.maturity_date) : null,
    issuedAt: typeof (r.issuedAt ?? r.issued_at) === 'string' ? String(r.issuedAt ?? r.issued_at) : undefined,
    status,
  }
}

function normalizeRound(raw: unknown): FundingRound {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pre = num(r.preMoneyValuationCents ?? r.pre_money_valuation_cents)
  const raised = num(r.amountRaisedCents ?? r.amount_raised_cents)
  const post = num(r.postMoneyValuationCents ?? r.post_money_valuation_cents, pre + raised)
  const statusRaw = String(r.status ?? 'OPEN').toUpperCase()
  const status: FundingRound['status'] =
    statusRaw === 'CLOSED' || statusRaw === 'MODELED' ? statusRaw : 'OPEN'
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? ''),
    stage: typeof r.stage === 'string' ? r.stage : undefined,
    preMoneyValuationCents: pre,
    amountRaisedCents: raised,
    postMoneyValuationCents: post,
    pricePerShareCents: r.pricePerShareCents !== undefined || r.price_per_share_cents !== undefined ? num(r.pricePerShareCents ?? r.price_per_share_cents) : undefined,
    newSharesIssued: r.newSharesIssued !== undefined || r.new_shares_issued !== undefined ? num(r.newSharesIssued ?? r.new_shares_issued) : undefined,
    closedAt: typeof (r.closedAt ?? r.closed_at) === 'string' ? String(r.closedAt ?? r.closed_at) : null,
    status,
  }
}

export async function getCapTableSummary(ctx: CapTableRequestContext = {}): Promise<CapTableSummary> {
  const data = await requestJson<Record<string, unknown>>('/v1/captable/summary', { method: 'GET' }, ctx)
  const payload = data.summary && typeof data.summary === 'object' ? data.summary : data
  return normalizeSummary(payload)
}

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

export async function listShareClasses(ctx: CapTableRequestContext = {}): Promise<ShareClass[]> {
  const data = await requestJson<unknown>('/v1/captable/share-classes', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['shareClasses', 'share_classes', 'items', 'data']).map(normalizeShareClass)
}

export async function listCertificates(ctx: CapTableRequestContext = {}): Promise<EquityCertificate[]> {
  const data = await requestJson<unknown>('/v1/captable/certificates', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['certificates', 'grants', 'items', 'data']).map(normalizeCertificate)
}

export async function listConvertibles(ctx: CapTableRequestContext = {}): Promise<ConvertibleInstrument[]> {
  const data = await requestJson<unknown>('/v1/captable/convertibles', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['convertibles', 'safes', 'notes', 'items', 'data']).map(normalizeConvertible)
}

export async function listFundingRounds(ctx: CapTableRequestContext = {}): Promise<FundingRound[]> {
  const data = await requestJson<unknown>('/v1/captable/rounds', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['rounds', 'items', 'data']).map(normalizeRound)
}

export async function createFundingRound(
  input: CreateFundingRoundInput,
  ctx: CapTableRequestContext = {},
): Promise<FundingRound> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/captable/rounds',
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.round && typeof data.round === 'object' ? data.round : data
  return normalizeRound(payload)
}
