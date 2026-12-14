/**
 * Hanzo eSign (`/v1/esign/*`) clean-room typed API client (HIP-1125).
 *
 * Canonical first-party API paths only (HIP-0119 / HIP-0128):
 *   - GET  /v1/esign/documents
 *   - POST /v1/esign/documents
 *   - GET  /v1/esign/documents/:id
 *   - POST /v1/esign/documents/:id/recipients
 *   - POST /v1/esign/documents/:id/fields
 *   - POST /v1/esign/documents/:id/send
 *   - POST /v1/esign/documents/:id/void
 *   - GET  /v1/esign/documents/:id/download
 *   - GET  /v1/esign/documents/:id/audit
 *   - GET  /v1/esign/o/:org/sign/:token
 *   - POST /v1/esign/o/:org/sign/:token/fields/:fieldId
 *   - POST /v1/esign/o/:org/sign/:token/complete
 *   - POST /v1/esign/o/:org/sign/:token/reject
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
export type EsignFieldType = 'SIGNATURE' | 'INITIALS' | 'DATE' | 'TEXT'

export interface EsignRecipient {
  id: string
  name: string
  email: string
  role: EsignRecipientRole
  signingOrder: number
  status: EsignRecipientStatus
  signedAt?: string | null
  signingToken?: string
  signingUrl?: string
}

export interface EsignField {
  id: string
  documentId?: string
  recipientId: string
  type: EsignFieldType
  page: number
  /** Percentage 0..100 from left edge of page. */
  x: number
  /** Percentage 0..100 from top edge of page. */
  y: number
  /** Percentage 0..100 of page width. */
  width: number
  /** Percentage 0..100 of page height. */
  height: number
  label?: string
  required: boolean
  value?: string | null
  filledAt?: string | null
}

export interface EsignAuditEvent {
  id: string
  type: string
  action: string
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
  orgSlug?: string
  fileName?: string
  fileUrl?: string
  pdfUrl?: string
  pdfBase64?: string
  pageCount: number
  recipients: EsignRecipient[]
  fields: EsignField[]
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

export interface CreateEsignFieldInput {
  recipientId: string
  type: EsignFieldType
  page: number
  x: number
  y: number
  width: number
  height: number
  label?: string
  required?: boolean
}

export interface CreateEsignDocumentInput {
  title: string
  message?: string
  signingOrder: EsignSigningOrder
  fileUrl?: string
  fileName?: string
  pdfBase64?: string
  pageCount?: number
  recipients: CreateEsignRecipientInput[]
}

export interface EsignDownloadReceipt {
  url: string
  filename?: string
  sha256?: string
}

export interface PublicSigningSession {
  org: string
  token: string
  document: EsignDocument
  recipient: EsignRecipient
  fields: EsignField[]
  completed: boolean
  rejected: boolean
}

export function parsePublicSignPath(raw: string): { org: string; token: string } | null {
  const cleaned = raw.replace(/^\/+|\/+$/g, '')
  if (!cleaned) return null
  const parts = cleaned.split('/').filter(Boolean)
  // Support: `/sign/:org/:token`, `:org/:token`, `o/:org/sign/:token`
  if (parts.length === 4 && parts[0] === 'o' && parts[2] === 'sign') {
    return { org: decodeURIComponent(parts[1]!), token: decodeURIComponent(parts[3]!) }
  }
  if (parts.length === 3 && (parts[0] === 'sign' || parts[0] === 'esign')) {
    return { org: decodeURIComponent(parts[1]!), token: decodeURIComponent(parts[2]!) }
  }
  if (parts.length === 2) {
    return { org: decodeURIComponent(parts[0]!), token: decodeURIComponent(parts[1]!) }
  }
  return null
}

function buildHeaders(
  ctx: EsignRequestContext,
  extra?: Record<string, string>,
  opts: { publicRoute?: boolean } = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...extra,
  }
  if (!opts.publicRoute) {
    const token = ctx.token !== undefined ? ctx.token : bearer()
    const orgId = ctx.orgId !== undefined ? ctx.orgId : org()
    if (token) headers.Authorization = `Bearer ${token}`
    if (orgId) headers['X-Org-Id'] = orgId
  }
  return headers
}

async function requestJson<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; publicRoute?: boolean } = {},
  ctx: EsignRequestContext = {},
): Promise<T> {
  const base = (ctx.baseUrl ?? api()).replace(/\/+$/, '')
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`
  const fetcher = ctx.fetchImpl ?? fetch
  const extra: Record<string, string> = {}
  if (init.body !== undefined) extra['Content-Type'] = 'application/json'

  const res = await fetcher(url, {
    method: init.method ?? 'GET',
    headers: buildHeaders(ctx, extra, { publicRoute: init.publicRoute }),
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
  const signedAt =
    typeof (r.signedAt ?? r.signed_at) === 'string' && String(r.signedAt ?? r.signed_at).trim()
      ? String(r.signedAt ?? r.signed_at)
      : null
  const statusRaw = String(
    r.status ?? r.signingStatus ?? r.signing_status ?? (signedAt ? 'SIGNED' : 'PENDING'),
  ).toUpperCase()
  const status: EsignRecipientStatus =
    statusRaw === 'SIGNED' || statusRaw === 'COMPLETED'
      ? 'SIGNED'
      : statusRaw === 'VIEWED' || statusRaw === 'OPENED'
        ? 'VIEWED'
        : statusRaw === 'SENT'
          ? 'SENT'
          : statusRaw === 'DECLINED' || statusRaw === 'REJECTED'
            ? 'DECLINED'
            : 'PENDING'
  const tokenRaw = r.signingToken ?? r.signing_token ?? r.token
  const urlRaw = r.signingUrl ?? r.signing_url ?? r.signUrl
  return {
    id: String(r.id ?? `rec_${idx + 1}`),
    name: String(r.name ?? ''),
    email: String(r.email ?? ''),
    role,
    signingOrder: Number(r.signingOrder ?? r.signing_order ?? r.order ?? idx + 1),
    status,
    signedAt,
    signingToken: typeof tokenRaw === 'string' && tokenRaw.trim() ? tokenRaw : undefined,
    signingUrl: typeof urlRaw === 'string' && urlRaw.trim() ? urlRaw : undefined,
  }
}

function normalizeFieldType(raw: unknown): EsignFieldType {
  const up = String(raw ?? 'SIGNATURE').toUpperCase()
  if (up === 'INITIALS' || up === 'INITIAL') return 'INITIALS'
  if (up === 'DATE' || up === 'DATE_SIGNED') return 'DATE'
  if (up === 'TEXT' || up === 'NAME' || up === 'EMAIL') return 'TEXT'
  return 'SIGNATURE'
}

export function normalizeField(raw: unknown, idx = 0): EsignField {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const numOr = (v: unknown, fb: number) => {
    const n = Number(v)
    return Number.isFinite(n) ? n : fb
  }
  return {
    id: String(r.id ?? `fld_${idx + 1}`),
    documentId: typeof (r.documentId ?? r.document_id) === 'string' ? String(r.documentId ?? r.document_id) : undefined,
    recipientId: String(r.recipientId ?? r.recipient_id ?? ''),
    type: normalizeFieldType(r.type ?? r.fieldType ?? r.field_type),
    page: Math.max(1, Math.round(numOr(r.page ?? r.pageNumber ?? r.page_number, 1))),
    x: Math.max(0, Math.min(95, numOr(r.x ?? r.positionX ?? r.position_x, 12))),
    y: Math.max(0, Math.min(95, numOr(r.y ?? r.positionY ?? r.position_y, 70))),
    width: Math.max(4, Math.min(80, numOr(r.width ?? r.w, 22))),
    height: Math.max(3, Math.min(40, numOr(r.height ?? r.h, 7))),
    label: typeof r.label === 'string' ? r.label : undefined,
    required: r.required !== false,
    value: typeof (r.value ?? r.customText ?? r.signatureData) === 'string'
      ? String(r.value ?? r.customText ?? r.signatureData)
      : null,
    filledAt: typeof (r.filledAt ?? r.filled_at ?? r.signedAt) === 'string'
      ? String(r.filledAt ?? r.filled_at ?? r.signedAt)
      : null,
  }
}

export function normalizeAuditEvent(raw: unknown, idx = 0): EsignAuditEvent {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const rawAction =
    r.action ??
    r.actionType ??
    r.action_type ??
    r.eventType ??
    r.event_type ??
    r.type ??
    r.event ??
    'DOCUMENT_EVENT'
  const normalizedAction = String(rawAction).trim().toUpperCase() || 'DOCUMENT_EVENT'
  const actorRaw = r.actor ?? r.actorName ?? r.actor_name ?? r.userName
  const emailRaw = r.actorEmail ?? r.actor_email ?? r.email
  return {
    id: String(r.id ?? `evt_${idx + 1}`),
    type: normalizedAction,
    action: normalizedAction,
    actor: typeof actorRaw === 'string' && actorRaw.trim() ? actorRaw : undefined,
    actorEmail: typeof emailRaw === 'string' && emailRaw.trim() ? emailRaw : undefined,
    ipAddress: typeof (r.ipAddress ?? r.ip_address ?? r.ip) === 'string' ? String(r.ipAddress ?? r.ip_address ?? r.ip) : undefined,
    summary: typeof (r.summary ?? r.message ?? r.details ?? r.description) === 'string'
      ? String(r.summary ?? r.message ?? r.details ?? r.description)
      : undefined,
    sha256: typeof (r.sha256 ?? r.hash ?? r.documentHash) === 'string' ? String(r.sha256 ?? r.hash ?? r.documentHash) : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at ?? r.timestamp) === 'string' ? String(r.createdAt ?? r.created_at ?? r.timestamp) : '',
  }
}

function normalizeDocument(raw: unknown): EsignDocument {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const recipientsRaw = Array.isArray(r.recipients) ? r.recipients : []
  const fieldsRaw = Array.isArray(r.fields) ? r.fields : []
  const auditRaw = Array.isArray(r.auditTrail)
    ? r.auditTrail
    : Array.isArray(r.audit_trail)
      ? r.audit_trail
      : Array.isArray(r.auditLogs)
        ? r.auditLogs
        : Array.isArray(r.events)
          ? r.events
          : []
  const pageCountNum = Number(r.pageCount ?? r.page_count ?? r.numPages ?? 1)
  return {
    id: String(r.id ?? ''),
    title: String(r.title ?? r.name ?? 'Untitled Document'),
    message: typeof r.message === 'string' ? r.message : undefined,
    status: normalizeStatus(r.status),
    signingOrder: normalizeSigningOrder(r.signingOrder ?? r.signing_order),
    orgSlug: typeof (r.orgSlug ?? r.org_slug ?? r.orgId ?? r.org) === 'string'
      ? String(r.orgSlug ?? r.org_slug ?? r.orgId ?? r.org)
      : undefined,
    fileName: typeof (r.fileName ?? r.file_name ?? r.filename) === 'string'
      ? String(r.fileName ?? r.file_name ?? r.filename)
      : undefined,
    fileUrl: typeof (r.fileUrl ?? r.file_url ?? r.pdfUrl ?? r.pdf_url ?? r.documentUrl ?? r.document_url) === 'string'
      ? String(r.fileUrl ?? r.file_url ?? r.pdfUrl ?? r.pdf_url ?? r.documentUrl ?? r.document_url)
      : undefined,
    pdfUrl: typeof (r.pdfUrl ?? r.pdf_url ?? r.fileUrl ?? r.file_url ?? r.documentUrl ?? r.document_url) === 'string'
      ? String(r.pdfUrl ?? r.pdf_url ?? r.fileUrl ?? r.file_url ?? r.documentUrl ?? r.document_url)
      : undefined,
    pdfBase64: typeof (r.pdfBase64 ?? r.pdf_base64 ?? r.documentData ?? r.document_data) === 'string'
      ? String(r.pdfBase64 ?? r.pdf_base64 ?? r.documentData ?? r.document_data)
      : undefined,
    pageCount: Number.isFinite(pageCountNum) && pageCountNum > 0 ? Math.round(pageCountNum) : 1,
    recipients: recipientsRaw.map(normalizeRecipient),
    fields: fieldsRaw.map(normalizeField),
    auditTrail: auditRaw.map(normalizeAuditEvent),
    sealedPdfUrl: typeof (r.sealedPdfUrl ?? r.sealed_pdf_url ?? r.downloadUrl) === 'string'
      ? String(r.sealedPdfUrl ?? r.sealed_pdf_url ?? r.downloadUrl)
      : undefined,
    sha256: typeof (r.sha256 ?? r.sealHash ?? r.seal_hash) === 'string'
      ? String(r.sha256 ?? r.sealHash ?? r.seal_hash)
      : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string' ? String(r.updatedAt ?? r.updated_at) : undefined,
    completedAt: typeof (r.completedAt ?? r.completed_at) === 'string' ? String(r.completedAt ?? r.completed_at) : null,
  }
}

// ── Authenticated Envelope Management ─────────────────────────────────────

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

export async function addEsignRecipient(
  documentId: string,
  input: CreateEsignRecipientInput,
  ctx: EsignRequestContext = {},
): Promise<EsignRecipient> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(documentId)}/recipients`,
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.recipient && typeof data.recipient === 'object' ? data.recipient : data
  return normalizeRecipient(payload, 0)
}

export async function addEsignField(
  documentId: string,
  input: CreateEsignFieldInput,
  ctx: EsignRequestContext = {},
): Promise<EsignField> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/documents/${encodeURIComponent(documentId)}/fields`,
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.field && typeof data.field === 'object' ? data.field : data
  return normalizeField(payload, 0)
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
  return asArray<unknown>(data, [
    'events',
    'auditTrail',
    'audit_trail',
    'auditLogs',
    'audit_logs',
    'logs',
    'items',
    'data',
  ]).map(normalizeAuditEvent)
}

// ── Public Recipient Token Signing (`/v1/esign/o/:org/sign/:token`) ───────

export async function getPublicSigningSession(
  orgSlug: string,
  signingToken: string,
  ctx: EsignRequestContext = {},
): Promise<PublicSigningSession> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/o/${encodeURIComponent(orgSlug)}/sign/${encodeURIComponent(signingToken)}`,
    { method: 'GET', publicRoute: true },
    ctx,
  )
  const docRaw = data.document && typeof data.document === 'object' ? data.document : data
  const document = normalizeDocument(docRaw)
  const recRaw = data.recipient && typeof data.recipient === 'object' ? data.recipient : document.recipients[0] ?? {}
  const recipient = normalizeRecipient(recRaw, 0)
  const fieldsRaw = Array.isArray(data.fields) ? data.fields : document.fields
  const fields = fieldsRaw.map(normalizeField)
  return {
    org: orgSlug,
    token: signingToken,
    document,
    recipient,
    fields,
    completed: Boolean(data.completed) || recipient.status === 'SIGNED' || document.status === 'COMPLETED',
    rejected: Boolean(data.rejected) || recipient.status === 'DECLINED' || document.status === 'REJECTED',
  }
}

export async function submitPublicFieldValue(
  orgSlug: string,
  signingToken: string,
  fieldId: string,
  value: string,
  ctx: EsignRequestContext = {},
): Promise<EsignField> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/o/${encodeURIComponent(orgSlug)}/sign/${encodeURIComponent(signingToken)}/fields/${encodeURIComponent(fieldId)}`,
    { method: 'POST', body: { value }, publicRoute: true },
    ctx,
  )
  const payload = data.field && typeof data.field === 'object' ? data.field : { id: fieldId, value, ...data }
  return normalizeField(payload, 0)
}

export async function completePublicSigning(
  orgSlug: string,
  signingToken: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/o/${encodeURIComponent(orgSlug)}/sign/${encodeURIComponent(signingToken)}/complete`,
    { method: 'POST', body: {}, publicRoute: true },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function rejectPublicSigning(
  orgSlug: string,
  signingToken: string,
  reason: string,
  ctx: EsignRequestContext = {},
): Promise<EsignDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/esign/o/${encodeURIComponent(orgSlug)}/sign/${encodeURIComponent(signingToken)}/reject`,
    { method: 'POST', body: { reason }, publicRoute: true },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}
