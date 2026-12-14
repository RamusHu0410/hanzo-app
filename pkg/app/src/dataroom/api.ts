/**
 * Hanzo Dataroom (`/v1/dataroom/*`) clean-room typed API client.
 *
 * Canonical first-party API paths only (HIP-0119 / HIP-0128):
 *   - GET  /v1/dataroom/datarooms
 *   - POST /v1/dataroom/datarooms
 *   - GET  /v1/dataroom/datarooms/:id
 *   - GET  /v1/dataroom/datarooms/:id/drive
 *   - POST /v1/dataroom/datarooms/:id/drive/link
 *   - POST /v1/dataroom/datarooms/:id/drive/sync
 *   - GET  /v1/dataroom/documents
 *   - POST /v1/dataroom/datarooms/:id/documents
 *   - GET  /v1/dataroom/links
 *   - POST /v1/dataroom/links
 *   - GET  /v1/dataroom/view/:linkId
 *   - POST /v1/dataroom/view/:linkId/authenticate
 */

import { api } from '../lib/api'
import { bearer, org } from '../lib/session'

export interface DataroomRequestContext {
  baseUrl?: string
  token?: string | null
  orgId?: string | null
  fetchImpl?: typeof fetch
  signal?: AbortSignal
}

export class DataroomApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.name = 'DataroomApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface DataroomDriveLink {
  linked: boolean
  sharedDrive: boolean
  driveId?: string
  driveName?: string
  folderId?: string
  folderName?: string
  folderUrl?: string
  lastSyncedAt?: string | null
  pulled?: number
  updated?: number
  pushed?: number
  status?: 'idle' | 'syncing' | 'synced' | 'error'
  error?: string
}

export interface DataroomDriveSyncResult {
  pulled: number
  updated: number
  pushed: number
  totalFiles?: number
  lastSyncedAt: string
  status?: 'synced' | 'partial' | 'error'
  message?: string
}

export interface DataroomDocument {
  id: string
  dataroomId?: string
  name: string
  folderPath: string
  mimeType?: string
  sizeBytes?: number
  pageCount?: number
  driveFileId?: string
  driveSynced?: boolean
  driveUrl?: string
  downloadUrl?: string
  previewUrl?: string
  pdfBase64?: string
  allowDownload?: boolean
  updatedAt?: string
  createdAt?: string
}

export interface DataroomFolderNode {
  name: string
  path: string
  folders: DataroomFolderNode[]
  documents: DataroomDocument[]
}

export interface DataroomShareLink {
  id: string
  dataroomId: string
  name?: string
  url?: string
  emailRequired: boolean
  allowDownload: boolean
  enableWatermark: boolean
  passwordProtected: boolean
  viewCount: number
  expiresAt?: string | null
  active: boolean
  createdAt?: string
}

export interface DataroomSummary {
  id: string
  name: string
  slug?: string
  description?: string
  documentCount: number
  linkCount?: number
  drive?: DataroomDriveLink | null
  createdAt?: string
  updatedAt?: string
}

export interface DataroomDetail extends DataroomSummary {
  documents: DataroomDocument[]
  folders?: DataroomFolderNode[]
  links?: DataroomShareLink[]
}

export interface CreateDataroomInput {
  name: string
  description?: string
  slug?: string
  linkGoogleDrive?: boolean
  driveName?: string
  driveFolderId?: string
}

export interface LinkDataroomDriveInput {
  createSharedDrive?: boolean
  driveId?: string
  driveName?: string
  folderId?: string
  folderName?: string
}

export interface AddDataroomDocumentInput {
  name: string
  folderPath?: string
  mimeType?: string
  sizeBytes?: number
  pageCount?: number
  storageKey?: string
  downloadUrl?: string
}

export interface CreateShareLinkInput {
  dataroomId: string
  name?: string
  emailRequired?: boolean
  allowDownload?: boolean
  enableWatermark?: boolean
  password?: string
  expiresAt?: string
}

export interface DataroomLinkView {
  linkId: string
  requiresAuth: boolean
  emailRequired: boolean
  passwordRequired: boolean
  allowDownload: boolean
  enableWatermark: boolean
  viewerEmail?: string
  authenticated?: boolean
  viewerToken?: string
  dataroom?: {
    id: string
    name: string
    description?: string
  }
  documents: DataroomDocument[]
  folders?: DataroomFolderNode[]
}

export interface AuthenticateShareLinkInput {
  email?: string
  password?: string
}

function buildHeaders(ctx: DataroomRequestContext, extra?: Record<string, string>): Record<string, string> {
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
  ctx: DataroomRequestContext = {},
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
      `Dataroom request failed (${res.status})`
    const code =
      (typeof nested?.code === 'string' && nested.code) ||
      (typeof obj.code === 'string' && obj.code) ||
      undefined
    throw new DataroomApiError(message, res.status, code, parsed)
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

function normalizeDriveLink(raw: unknown): DataroomDriveLink | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const linked = Boolean(r.linked ?? r.driveId ?? r.drive_id ?? r.folderId ?? r.folder_id)
  if (!linked && r.linked === false) {
    return { linked: false, sharedDrive: Boolean(r.sharedDrive ?? r.shared_drive) }
  }
  return {
    linked,
    sharedDrive: Boolean(r.sharedDrive ?? r.shared_drive ?? (r.driveId || r.drive_id)),
    driveId: typeof (r.driveId ?? r.drive_id) === 'string' ? String(r.driveId ?? r.drive_id) : undefined,
    driveName: typeof (r.driveName ?? r.drive_name) === 'string' ? String(r.driveName ?? r.drive_name) : undefined,
    folderId: typeof (r.folderId ?? r.folder_id) === 'string' ? String(r.folderId ?? r.folder_id) : undefined,
    folderName: typeof (r.folderName ?? r.folder_name) === 'string' ? String(r.folderName ?? r.folder_name) : undefined,
    folderUrl: typeof (r.folderUrl ?? r.folder_url ?? r.url) === 'string' ? String(r.folderUrl ?? r.folder_url ?? r.url) : undefined,
    lastSyncedAt: typeof (r.lastSyncedAt ?? r.last_synced_at) === 'string' ? String(r.lastSyncedAt ?? r.last_synced_at) : null,
    pulled: typeof r.pulled === 'number' ? r.pulled : undefined,
    updated: typeof r.updated === 'number' ? r.updated : undefined,
    pushed: typeof r.pushed === 'number' ? r.pushed : undefined,
    status:
      r.status === 'syncing' || r.status === 'synced' || r.status === 'error' || r.status === 'idle'
        ? r.status
        : linked
          ? 'synced'
          : 'idle',
    error: typeof r.error === 'string' ? r.error : undefined,
  }
}

function normalizeDocument(raw: unknown): DataroomDocument {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const rawFolder = r.folderPath ?? r.folder_path ?? r.path ?? ''
  const driveFileId = typeof (r.driveFileId ?? r.drive_file_id) === 'string' ? String(r.driveFileId ?? r.drive_file_id) : undefined
  return {
    id: String(r.id ?? ''),
    dataroomId: typeof (r.dataroomId ?? r.dataroom_id) === 'string' ? String(r.dataroomId ?? r.dataroom_id) : undefined,
    name: String(r.name ?? r.title ?? 'Untitled'),
    folderPath: typeof rawFolder === 'string' ? rawFolder.replace(/^\/+|\/+$/g, '') : '',
    mimeType: typeof (r.mimeType ?? r.mime_type ?? r.contentType) === 'string' ? String(r.mimeType ?? r.mime_type ?? r.contentType) : undefined,
    sizeBytes: typeof (r.sizeBytes ?? r.size_bytes ?? r.size) === 'number' ? Number(r.sizeBytes ?? r.size_bytes ?? r.size) : undefined,
    pageCount: typeof (r.pageCount ?? r.page_count ?? r.numPages) === 'number' ? Number(r.pageCount ?? r.page_count ?? r.numPages) : undefined,
    driveFileId,
    driveSynced: Boolean(r.driveSynced ?? r.drive_synced ?? driveFileId),
    driveUrl: typeof (r.driveUrl ?? r.drive_url) === 'string' ? String(r.driveUrl ?? r.drive_url) : undefined,
    downloadUrl: typeof (r.downloadUrl ?? r.download_url ?? r.fileUrl ?? r.file_url ?? r.pdfUrl ?? r.pdf_url) === 'string'
      ? String(r.downloadUrl ?? r.download_url ?? r.fileUrl ?? r.file_url ?? r.pdfUrl ?? r.pdf_url)
      : undefined,
    previewUrl: typeof (r.previewUrl ?? r.preview_url ?? r.pdfUrl ?? r.pdf_url ?? r.fileUrl ?? r.file_url ?? r.downloadUrl ?? r.download_url) === 'string'
      ? String(r.previewUrl ?? r.preview_url ?? r.pdfUrl ?? r.pdf_url ?? r.fileUrl ?? r.file_url ?? r.downloadUrl ?? r.download_url)
      : undefined,
    pdfBase64: typeof (r.pdfBase64 ?? r.pdf_base64) === 'string' ? String(r.pdfBase64 ?? r.pdf_base64) : undefined,
    allowDownload:
      typeof (r.allowDownload ?? r.allow_download) === 'boolean'
        ? Boolean(r.allowDownload ?? r.allow_download)
        : undefined,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string' ? String(r.updatedAt ?? r.updated_at) : undefined,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

function normalizeFolderNode(raw: unknown): DataroomFolderNode {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const path = typeof r.path === 'string' ? r.path.replace(/^\/+|\/+$/g, '') : String(r.name ?? '')
  return {
    name: String(r.name ?? path.split('/').pop() ?? ''),
    path,
    folders: Array.isArray(r.folders)
      ? r.folders.map(normalizeFolderNode)
      : Array.isArray(r.children)
        ? r.children.map(normalizeFolderNode)
        : [],
    documents: Array.isArray(r.documents) ? r.documents.map(normalizeDocument) : [],
  }
}

function normalizeShareLink(raw: unknown): DataroomShareLink {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    id: String(r.id ?? ''),
    dataroomId: String(r.dataroomId ?? r.dataroom_id ?? ''),
    name: typeof r.name === 'string' ? r.name : undefined,
    url: typeof r.url === 'string' ? r.url : undefined,
    emailRequired: Boolean(r.emailRequired ?? r.email_required ?? r.emailProtected),
    allowDownload: Boolean(r.allowDownload ?? r.allow_download ?? true),
    enableWatermark: Boolean(r.enableWatermark ?? r.enable_watermark ?? r.watermark ?? false),
    passwordProtected: Boolean(r.passwordProtected ?? r.password_protected ?? r.hasPassword ?? r.password),
    viewCount: typeof (r.viewCount ?? r.view_count ?? r.views) === 'number' ? Number(r.viewCount ?? r.view_count ?? r.views) : 0,
    expiresAt: typeof (r.expiresAt ?? r.expires_at) === 'string' ? String(r.expiresAt ?? r.expires_at) : null,
    active: r.active !== false && r.isArchived !== true,
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
  }
}

function normalizeSummary(raw: unknown): DataroomSummary {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const docs = Array.isArray(r.documents) ? r.documents : []
  const count =
    typeof (r.documentCount ?? r.document_count) === 'number'
      ? Number(r.documentCount ?? r.document_count)
      : docs.length
  return {
    id: String(r.id ?? ''),
    name: String(r.name ?? 'Untitled Room'),
    slug: typeof r.slug === 'string' ? r.slug : undefined,
    description: typeof r.description === 'string' ? r.description : undefined,
    documentCount: count,
    linkCount: typeof (r.linkCount ?? r.link_count) === 'number' ? Number(r.linkCount ?? r.link_count) : undefined,
    drive: normalizeDriveLink(r.drive ?? r.googleDrive ?? r.driveLink),
    createdAt: typeof (r.createdAt ?? r.created_at) === 'string' ? String(r.createdAt ?? r.created_at) : undefined,
    updatedAt: typeof (r.updatedAt ?? r.updated_at) === 'string' ? String(r.updatedAt ?? r.updated_at) : undefined,
  }
}

export async function listDatarooms(ctx: DataroomRequestContext = {}): Promise<DataroomSummary[]> {
  const data = await requestJson<unknown>('/v1/dataroom/datarooms', { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['datarooms', 'items', 'data']).map(normalizeSummary)
}

export async function createDataroom(
  input: CreateDataroomInput,
  ctx: DataroomRequestContext = {},
): Promise<DataroomDetail> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/dataroom/datarooms',
    { method: 'POST', body: input },
    ctx,
  )
  const room = (data.dataroom && typeof data.dataroom === 'object' ? data.dataroom : data) as Record<string, unknown>
  return {
    ...normalizeSummary(room),
    documents: Array.isArray(room.documents) ? room.documents.map(normalizeDocument) : [],
    folders: Array.isArray(room.folders) ? room.folders.map(normalizeFolderNode) : undefined,
    links: Array.isArray(room.links) ? room.links.map(normalizeShareLink) : undefined,
  }
}

export async function getDataroom(
  id: string,
  ctx: DataroomRequestContext = {},
): Promise<DataroomDetail> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/datarooms/${encodeURIComponent(id)}`,
    { method: 'GET' },
    ctx,
  )
  const room = (data.dataroom && typeof data.dataroom === 'object' ? data.dataroom : data) as Record<string, unknown>
  return {
    ...normalizeSummary(room),
    documents: Array.isArray(room.documents) ? room.documents.map(normalizeDocument) : [],
    folders: Array.isArray(room.folders) ? room.folders.map(normalizeFolderNode) : undefined,
    links: Array.isArray(room.links) ? room.links.map(normalizeShareLink) : undefined,
  }
}

export async function getDataroomDrive(
  id: string,
  ctx: DataroomRequestContext = {},
): Promise<DataroomDriveLink | null> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/datarooms/${encodeURIComponent(id)}/drive`,
    { method: 'GET' },
    ctx,
  )
  const payload = data.drive && typeof data.drive === 'object' ? data.drive : data
  return normalizeDriveLink(payload)
}

export async function linkDataroomDrive(
  id: string,
  input: LinkDataroomDriveInput = { createSharedDrive: true },
  ctx: DataroomRequestContext = {},
): Promise<DataroomDriveLink> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/datarooms/${encodeURIComponent(id)}/drive/link`,
    { method: 'POST', body: input },
    ctx,
  )
  const payload = data.drive && typeof data.drive === 'object' ? data.drive : data
  return (
    normalizeDriveLink(payload) ?? {
      linked: true,
      sharedDrive: Boolean(input.createSharedDrive ?? true),
      driveName: input.driveName,
      status: 'synced',
    }
  )
}

export async function syncDataroomDrive(
  id: string,
  input: { direction?: 'bidirectional' | 'pull' | 'push' } = {},
  ctx: DataroomRequestContext = {},
): Promise<DataroomDriveSyncResult> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/datarooms/${encodeURIComponent(id)}/drive/sync`,
    { method: 'POST', body: input },
    ctx,
  )
  return {
    pulled: Number(data.pulled ?? 0),
    updated: Number(data.updated ?? 0),
    pushed: Number(data.pushed ?? 0),
    totalFiles: typeof (data.totalFiles ?? data.total_files) === 'number' ? Number(data.totalFiles ?? data.total_files) : undefined,
    lastSyncedAt:
      typeof (data.lastSyncedAt ?? data.last_synced_at) === 'string'
        ? String(data.lastSyncedAt ?? data.last_synced_at)
        : new Date().toISOString(),
    status: data.status === 'partial' || data.status === 'error' ? data.status : 'synced',
    message: typeof data.message === 'string' ? data.message : undefined,
  }
}

export async function listDocuments(
  params: { dataroomId?: string; folderPath?: string } = {},
  ctx: DataroomRequestContext = {},
): Promise<DataroomDocument[]> {
  const q = new URLSearchParams()
  if (params.dataroomId) q.set('dataroomId', params.dataroomId)
  if (params.folderPath) q.set('folderPath', params.folderPath)
  const qs = q.toString()
  const data = await requestJson<unknown>(`/v1/dataroom/documents${qs ? `?${qs}` : ''}`, { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['documents', 'items', 'data']).map(normalizeDocument)
}

export async function addDataroomDocument(
  dataroomId: string,
  input: AddDataroomDocumentInput,
  ctx: DataroomRequestContext = {},
): Promise<DataroomDocument> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/datarooms/${encodeURIComponent(dataroomId)}/documents`,
    { method: 'POST', body: input },
    ctx,
  )
  const doc = data.document && typeof data.document === 'object' ? data.document : data
  return normalizeDocument(doc)
}

export async function listShareLinks(
  params: { dataroomId?: string } = {},
  ctx: DataroomRequestContext = {},
): Promise<DataroomShareLink[]> {
  const q = new URLSearchParams()
  if (params.dataroomId) q.set('dataroomId', params.dataroomId)
  const qs = q.toString()
  const data = await requestJson<unknown>(`/v1/dataroom/links${qs ? `?${qs}` : ''}`, { method: 'GET' }, ctx)
  return asArray<unknown>(data, ['links', 'items', 'data']).map(normalizeShareLink)
}

export async function createShareLink(
  input: CreateShareLinkInput,
  ctx: DataroomRequestContext = {},
): Promise<DataroomShareLink> {
  const data = await requestJson<Record<string, unknown>>(
    '/v1/dataroom/links',
    { method: 'POST', body: input },
    ctx,
  )
  const link = data.link && typeof data.link === 'object' ? data.link : data
  return normalizeShareLink(link)
}

export async function viewShareLink(
  linkId: string,
  params: { viewerToken?: string } = {},
  ctx: DataroomRequestContext = {},
): Promise<DataroomLinkView> {
  const q = new URLSearchParams()
  if (params.viewerToken) q.set('token', params.viewerToken)
  const qs = q.toString()
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/view/${encodeURIComponent(linkId)}${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    ctx,
  )
  const dr = (data.dataroom && typeof data.dataroom === 'object' ? data.dataroom : null) as Record<string, unknown> | null
  return {
    linkId: String(data.linkId ?? data.id ?? linkId),
    requiresAuth: Boolean(data.requiresAuth ?? data.requires_auth ?? false),
    emailRequired: Boolean(data.emailRequired ?? data.email_required ?? false),
    passwordRequired: Boolean(data.passwordRequired ?? data.password_required ?? false),
    allowDownload: data.allowDownload !== false && data.allow_download !== false,
    enableWatermark: Boolean(data.enableWatermark ?? data.enable_watermark ?? data.watermark ?? false),
    viewerEmail: typeof (data.viewerEmail ?? data.viewer_email) === 'string' ? String(data.viewerEmail ?? data.viewer_email) : undefined,
    authenticated: data.authenticated !== undefined ? Boolean(data.authenticated) : !data.requiresAuth,
    viewerToken: typeof (data.viewerToken ?? data.token) === 'string' ? String(data.viewerToken ?? data.token) : undefined,
    dataroom: dr
      ? {
          id: String(dr.id ?? ''),
          name: String(dr.name ?? 'Shared Data Room'),
          description: typeof dr.description === 'string' ? dr.description : undefined,
        }
      : undefined,
    documents: Array.isArray(data.documents)
      ? data.documents.map(normalizeDocument)
      : Array.isArray(dr?.documents)
        ? (dr.documents as unknown[]).map(normalizeDocument)
        : [],
    folders: Array.isArray(data.folders)
      ? data.folders.map(normalizeFolderNode)
      : Array.isArray(dr?.folders)
        ? (dr.folders as unknown[]).map(normalizeFolderNode)
        : undefined,
  }
}

export async function authenticateShareLink(
  linkId: string,
  input: AuthenticateShareLinkInput,
  ctx: DataroomRequestContext = {},
): Promise<DataroomLinkView> {
  const data = await requestJson<Record<string, unknown>>(
    `/v1/dataroom/view/${encodeURIComponent(linkId)}/authenticate`,
    { method: 'POST', body: input },
    ctx,
  )
  const dr = (data.dataroom && typeof data.dataroom === 'object' ? data.dataroom : null) as Record<string, unknown> | null
  return {
    linkId: String(data.linkId ?? linkId),
    requiresAuth: false,
    emailRequired: Boolean(data.emailRequired ?? data.email_required ?? false),
    passwordRequired: Boolean(data.passwordRequired ?? data.password_required ?? false),
    allowDownload: data.allowDownload !== false && data.allow_download !== false,
    enableWatermark: Boolean(data.enableWatermark ?? data.enable_watermark ?? data.watermark ?? false),
    viewerEmail: typeof (data.viewerEmail ?? data.viewer_email ?? input.email) === 'string'
      ? String(data.viewerEmail ?? data.viewer_email ?? input.email)
      : undefined,
    authenticated: true,
    viewerToken: typeof (data.viewerToken ?? data.token) === 'string' ? String(data.viewerToken ?? data.token) : undefined,
    dataroom: dr
      ? {
          id: String(dr.id ?? ''),
          name: String(dr.name ?? 'Shared Data Room'),
          description: typeof dr.description === 'string' ? dr.description : undefined,
        }
      : undefined,
    documents: Array.isArray(data.documents)
      ? data.documents.map(normalizeDocument)
      : Array.isArray(dr?.documents)
        ? (dr.documents as unknown[]).map(normalizeDocument)
        : [],
    folders: Array.isArray(data.folders) ? data.folders.map(normalizeFolderNode) : undefined,
  }
}

export interface DocumentDwellEvent {
  documentId: string
  linkId?: string
  page: number
  durationMs: number
  viewerEmail?: string
}

export async function recordDocumentDwell(
  event: DocumentDwellEvent,
  ctx: DataroomRequestContext = {},
): Promise<void> {
  const path = event.linkId
    ? `/v1/dataroom/view/${encodeURIComponent(event.linkId)}/events`
    : `/v1/dataroom/documents/${encodeURIComponent(event.documentId)}/views`
  try {
    await requestJson<unknown>(path, { method: 'POST', body: event }, ctx)
  } catch {
    // Telemetry is best-effort and must never interrupt document viewing.
  }
}
