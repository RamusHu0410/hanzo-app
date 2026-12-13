/**
 * Hanzo eSign (`/v1/esign/*`) clean-room typed API client (HIP-1125).
 *
 * Canonical first-party API paths only (HIP-0119 / HIP-0128):
 *   - GET  /v1/esign/documents
 *   - GET  /v1/esign/documents/:id
 *   - POST /v1/esign/documents
 *   - POST /v1/esign/documents/:id/send
 *   - POST /v1/esign/documents/:id/void
 *   - GET  /v1/esign/documents/:id/download
 *   - GET  /v1/esign/documents/:id/audit
 */

import { api } from '../lib/api'
import { bearer, org } from '../lib/session'

export interface EsignRequestContext {
  baseUrl?: string
  token?: string | null
  orgId?: string | null
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}

export class EsignApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'EsignApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export type EsignDocumentStatus = 'DRAFT' | 'PENDING' | 'COMPLETED' | 'REJECTED' | 'VOIDED'
export type EsignSigningOrder = 'PARALLEL' | 'SEQUENTIAL'
export type EsignRecipientRole = 'SIGNER' | 'APPROVER' | 'CC'
export type EsignRecipientStatus = 'PENDING' | 'SENT' | 'VIEWED' | 'SIGNED' | 'DECLINED'

export interface EsignRecipient {
  id: string
  name: string
  email: string
  role: EsignRecipientRole
  signingOrder: number
  status: EsignRecipientStatus
  signedAt?: string | null
}

export interface EsignAuditEvent {
  id: string
  type: string
  actor?: string
  actorEmail?: string
  ipAddress?: string
  summary?: string
  sha256?: string
  createdAt: string
}

export interface EsignDocument {
  id: string
  title: string
  message?: string
  status: EsignDocumentStatus
  signingOrder: EsignSigningOrder
  recipients: EsignRecipient[]
  auditTrail: EsignAuditEvent[]
  sealedPdfUrl?: string
  sha256?: string
  createdAt?: string
  updatedAt?: string
  completedAt?: string | null
}

export interface CreateEsignRecipientInput {
  name: string
  email: string
  role?: EsignRecipientRole
  signingOrder?: number
}

export interface CreateEsignDocumentInput {
  title: string
  message?: string
  signingOrder: EsignSigningOrder
  fileUrl?: string
  recipients: CreateEsignRecipientInput[]
}

export interface EsignDownloadReceipt {
  url: string
  filename?: string
  sha256?: string
}

function buildHeaders(ctx: EsignRequestContext, extra?: Record<string, string>): Record<string, string> {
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
  ctx: EsignRequestContext = {},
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
      `eSign request failed (${res.status})`
    const code =
      (typeof nested?.code === 'string' && nested.code) ||
      (typeof obj.code === 'string' && obj.code) ||
      undefined
    throw new EsignApiError(message, res.status, code, parsed)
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

function normalizeStatus(raw: unknown): EsignDocumentStatus {
  const up = String(raw ?? 'DRAFT').toUpperCase()
  if (up === 'PENDING' || up === 'SENT') return 'PENDING'
  if (up === 'COMPLETED' || up === 'SIGNED') return 'COMPLETED'
  if (up === 'REJECTED' || up === 'DECLINED') return 'REJECTED'
  if (up === 'VOIDED' || up === 'CANCELLED') return 'VOIDED'
  return 'DRAFT'
}

function normalizeSigningOrder(raw: unknown): EsignSigningOrder {
  return String(raw ?? 'PARALLEL').toUpperCase() === 'SEQUENTIAL' ? 'SEQUENTIAL' : 'PARALLEL'
}

function normalizeRecipient(raw: unknown, idx: number): EsignRecipient {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const roleRaw = String(r.role ?? 'SIGNER').toUpperCase()
  const role: EsignRecipientRole =
    roleRaw === 'APPROVER' ? 'APPROVER' : roleRaw === 'CC' ? 'CC' : 'SIGNER'
  const statusRaw = String(r.status ?? r.signingStatus ?? 'PENDING').toUpperCase()
  const status: EsignRecipientStatus =
    statusRaw === 'SIGNED'
      ? 'SIGNED'
      : statusRaw === 'VIEWED'
        ? 'VIEWED'
        : statusRaw === 'SENT'
          ? 'SENT'
          : statusRaw === 'DECLINED' || statusRaw === 'REJECTED'
            ? 'DECLINED'
            : 'PENDING'
  return {
    id: String(r.id ?? `rec_${idx + 1}`),
    name: String(r.name ?? ''),
    email: String(r.email ?? ''),
    role,
    signingOrder: Number(r.signingOrder ?? r.signing_order ?? r.order ?? idx + 1),
    status,
    signedAt: typeof (r.signedAt ?? r.signed_at) === 'string' ? String(r.signedAt ?? r.signed_at) : null,
  }
}

function normalizeAuditEvent(raw: unknown, idx: number): EsignAuditEvent {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: String(r.id ?? `evt_${idx + 1}`),
    type: String(r.type ?? r.event ?? 'EVENT').toUpperCase(),
    actor: typeof (r.actor ?? r.actorName) === 'string' ? String(r.actor ?? r.actorName) : undefined,
    actorEmail: typeof (r.actorEmail ?? r.actor_email ?? r.email) === 'string' ? String(r.actorEmail ?? r.actor_email ?? r.email) : undefined,
    ipAddress: typeof (r.ipAddress ?? r.ip_address) === 'string' ? String(r.ipAddress ?? r.ip_address) : undefined,
    summary: typeof (r.summary ?? r.message) === 'string' ? String(r.summary ?? r.message) : undefined,
    sha256: typeof (r.sha256 ?? r.hash) === 'string' ? String(r.sha256 ?? r.hash) : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at ?? r.timestamp) === 'string' ? String(r.createdAt ?? r.created_at ?? r.timestamp) : '',
  }
}

function normalizeDocument(raw: unknown): EsignDocument {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const recipientsRaw = Array.isArray(r.recipients) ? r.recipients : []
  const auditRaw = Array.isArray(r.auditTrail)
    ? r.auditTrail
    : Array.isArray(r.audit_trail)
      ? r.audit_trail
      : Array.isArray(r.auditLogs)
        ? r.auditLogs
        : []
  return {
    id: String(r.id ?? ''),
    title: String(r.title ?? r.name ?? 'Untitled Document'),
    message: typeof r.message === 'string' ? r.message : undefined,
    status: normalizeStatus(r.status),
    signingOrder: normalizeSigningOrder(r.signingOrder ?? r.signing_order),
    recipients: recipientsRaw.map(normalizeRecipient),
    auditTrail: auditRaw.map(normalizeAuditEvent),
    sealedPdfUrl: typeof (r.sealedPdfUrl ?? r.sealed_pdf_url ?? r.downloadUrl) === 'string' ? String(r.sealedPdfUrl ?? r.sealed_pdf_url ?? r.downloadUrl) : undefined,
    sha256: typeof (r.sha256 ?? r.sealHash ?? r.seal_hash) === 'string' ? String(r.sha256 ?? r.sealHash ?? r.seal_hash) : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string' ? String(r.updatedAt ?? r.updated_at) : undefined,
    completedAt: typeof (r.completedAt ?? r.completed_at) === 'string' ? String(r.completedAt ?? r.completed_at) : null,
  }
}

export async function listEsignDocuments(
  params: { status?: EsignDocumentStatus | 'ALL' } = {},
  ctx: EsignRequestContext = {},
): Promise<EsignDocument[]> {
  const q = new URLSearchParams()
  if (params.status && params.status !== 'ALL') q.set('status', params.status)
  const qs = q.toString()
  const data = await requestJson<unknown>(`/v1/esign/documents${qs ? `?${qs}` : ''}`, { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['documents', 'items', 'data']).map(normalizeDocument)
}

export async function getEsignDocument(
  id: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(id)}`,
    { method: 'GET' },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function createEsignDocument(
  input: CreateEsignDocumentInput,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/esign/documents',
    { method: 'POST', body: input },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function sendEsignDocument(
  id: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(id)}/send`,
    { method: 'POST', body: {} },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function voidEsignDocument(
  id: string,
  reason?: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(id)}/void`,
    { method: 'POST', body: reason ? { reason } : {} },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function getEsignDownload(
  id: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDownloadReceipt> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(id)}/download`,
    { method: 'GET' },
    ctx,
  )
  return {
    url: String(data.url ?? data.downloadUrl ?? data.sealedPdfUrl ?? ''),
    filename: typeof data.filename === 'string' ? data.filename : undefined,
    sha256: typeof (data.sha256 ?? data.hash) === 'string' ? String(data.sha256 ?? data.hash) : undefined,
  }
}

export async function getEsignAuditTrail(
  id: string,
  ctx: EsignRequestContext = {},
): Promise<EsignAuditEvent[]> {
  const data = await requestJson<unknown>(
    `/v1/esign/documents/${encodeURIComponent(id)}/audit`,
    { method: 'GET' },
    ctx,
  )
  return asArray<unknown>(data, ['events', 'auditTrail', 'items', 'data']).map(normalizeAuditEvent)
}
