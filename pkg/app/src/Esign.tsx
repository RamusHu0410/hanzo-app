'use client'

/**
 * Hanzo eSign (`/esign`, `/sign`, `/sign/:org/:token`) — 100% clean-room,
 * cross-platform `@hanzo/gui` + `@hanzo/ui` electronic signature workspace (HIP-1125).
 *
 * Includes:
 *   - Desktop split-pane envelope list + detail/studio workspace
 *   - Real PDF upload (`pdfBase64` + page count)
 *   - Interactive PDF Studio with click-to-place `%` fields (`SIGNATURE`, `INITIALS`, `DATE`, `TEXT`)
 *   - Draw / Type Signature Pad
 *   - Public recipient token signing mode (`/sign/:org/:token`)
 *   - Cryptographic audit trail with real action names
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import {
  Box,
  Button,
  Input,
  Separator,
  Skeleton,
  Text,
  XStack,
  YStack,
} from '@hanzo/ui'
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  FilePenLine,
  FileText,
  History,
  PenTool,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import { StateCard } from './StateCard'
import { plainly } from './failure'
import {
  addEsignField,
  addEsignRecipient,
  createEsignDocument,
  getEsignAuditTrail,
  getEsignDocument,
  getEsignDownload,
  listEsignDocuments,
  parsePublicSignPath,
  sendEsignDocument,
  voidEsignDocument,
  type CreateEsignFieldInput,
  type CreateEsignRecipientInput,
  type EsignAuditEvent,
  type EsignDocument,
  type EsignDocumentStatus,
  type EsignRequestContext,
  type EsignSigningOrder,
} from './esign/api'
import {
  FieldPlacementStudio,
  pickPdfFile,
  PublicSigningView,
  SignaturePad,
  type UploadedPdfPayload,
} from './esign/SignerStudio'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type StatusFilter = 'ALL' | 'DRAFT' | 'PENDING' | 'COMPLETED' | 'REJECTED'
type DetailTab = 'overview' | 'studio' | 'pad'

const STATUS_FILTERS: readonly { id: StatusFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'REJECTED', label: 'Rejected' },
]

function formatTimestamp(iso?: string | null, locale = 'en'): string {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return iso
  return new Date(parsed).toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function StatusChip({ status }: { status: EsignDocumentStatus | string }) {
  const done = status === 'COMPLETED' || status === 'SIGNED'
  return (
    <XStack
      data-slot="esign-status-badge"
      data-status={status}
      items="center"
      gap="$1"
      px="$2"
      py="$0.5"
      rounded="$2"
      bg={done ? '$raised' : '$sunken'}
      borderWidth={1}
      borderColor="$edge"
    >
      {done ? (
        <CheckCircle2 size={11} color="var(--foreground)" aria-hidden />
      ) : (
        <Clock size={11} color="var(--muted-foreground)" aria-hidden />
      )}
      <Text fontSize="$1" fontFamily="$mono" fontWeight="500" color={done ? '$ink' : '$soft'}>
        {status}
      </Text>
    </XStack>
  )
}

function EsignSkeleton({ label }: { label: string }) {
  return (
    <XStack
      role="status"
      aria-busy={true}
      aria-label={label}
      data-slot="esign-loading"
      flex={1}
      minH={0}
      minW={0}
      overflow="hidden"
    >
      <YStack
        display="none"
        $md={{ display: 'flex', width: 320, minW: 320, shrink: 0, borderInlineEndWidth: 1 }}
        borderColor="$edge"
        p="$3"
        gap="$2.5"
      >
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} layout="block" width="100%" height={64} rounded="$3" />
        ))}
      </YStack>
      <YStack flex={1} p="$4" gap="$3">
        <Skeleton layout="block" width="45%" height={26} rounded="$2" />
        <Skeleton layout="block" width="100%" height={120} rounded="$4" />
        <Skeleton layout="block" width="100%" height={140} rounded="$4" />
      </YStack>
    </XStack>
  )
}

export interface EsignProps {
  /** Optional request context override for tests & multi-surface hosts. */
  requestContext?: EsignRequestContext
  /** Optional sub-route (`:org/:token` for public token signing, or `:docId`). */
  routeAt?: string
  /** Optional navigation callback. */
  onNavigate?: (path: string) => void
}

export function Esign({ requestContext, routeAt = '', onNavigate }: EsignProps = {}) {
  const { t, locale } = useI18n()
  const ctx = useMemo<EsignRequestContext>(() => requestContext ?? {}, [requestContext])

  const initialPublicRoute = useMemo(() => parsePublicSignPath(routeAt), [routeAt])
  const [activePublicSign, setActivePublicSign] = useState<{ org: string; token: string } | null>(initialPublicRoute)

  useEffect(() => {
    setActivePublicSign(initialPublicRoute)
  }, [initialPublicRoute])

  const [documents, setDocuments] = useState<EsignDocument[]>([])
  const documentsRef = useRef<EsignDocument[]>([])
  documentsRef.current = documents
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<EsignDocument | null>(null)
  const [auditEvents, setAuditEvents] = useState<EsignAuditEvent[]>([])
  const [detailTab, setDetailTab] = useState<DetailTab>('overview')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<'send' | 'void' | 'download' | 'field' | 'recipient' | null>(null)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)

  // Local uploaded PDF preview per document id
  const [localPdfMap, setLocalPdfMap] = useState<Record<string, UploadedPdfPayload>>({})

  // Create envelope form
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newMessage, setNewMessage] = useState('')
  const [newSigningOrder, setNewSigningOrder] = useState<EsignSigningOrder>('PARALLEL')
  const [newPdf, setNewPdf] = useState<UploadedPdfPayload | null>(null)
  const [newRecipients, setNewRecipients] = useState<CreateEsignRecipientInput[]>([
    { name: '', email: '', role: 'SIGNER', signingOrder: 1 },
  ])
  const [submitting, setSubmitting] = useState(false)

  // Inline add-recipient form for existing draft
  const [addingRecipient, setAddingRecipient] = useState(false)
  const [extraRecName, setExtraRecName] = useState('')
  const [extraRecEmail, setExtraRecEmail] = useState('')

  // Adopted signature preview for studio quick test
  const [adoptedSignature, setAdoptedSignature] = useState<string | null>(null)

  const loadDocuments = useCallback(async () => {
    if (activePublicSign) return
    setLoading(true)
    setError(null)
    try {
      const list = await listEsignDocuments({ status: 'ALL' }, ctx)
      setDocuments(list)
      setSelectedId((prev) => {
        if (prev && list.some((d) => d.id === prev)) return prev
        return list[0]?.id ?? null
      })
    } catch (err) {
      setError(plainly(err, t('your signature requests'), t))
    } finally {
      setLoading(false)
    }
  }, [activePublicSign, ctx, t])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  const loadDetail = useCallback(
    async (docId: string) => {
      const fallback = documentsRef.current.find((d) => d.id === docId) ?? null
      try {
        const [doc, audit] = await Promise.all([
          getEsignDocument(docId, ctx),
          getEsignAuditTrail(docId, ctx).catch(() => []),
        ])
        const merged: EsignDocument = {
          ...(fallback ?? doc),
          ...doc,
          recipients: doc.recipients.length > 0 ? doc.recipients : (fallback?.recipients ?? []),
          fields: doc.fields.length > 0 ? doc.fields : (fallback?.fields ?? []),
          auditTrail:
            audit.length > 0
              ? audit
              : doc.auditTrail.length > 0
                ? doc.auditTrail
                : (fallback?.auditTrail ?? []),
        }
        setSelectedDetail(merged)
        setAuditEvents(merged.auditTrail)
      } catch {
        setSelectedDetail(fallback)
        setAuditEvents(fallback?.auditTrail ?? [])
      }
    },
    [ctx],
  )

  useEffect(() => {
    if (!selectedId || activePublicSign) {
      setSelectedDetail(null)
      setAuditEvents([])
      return
    }
    void loadDetail(selectedId)
  }, [activePublicSign, selectedId, loadDetail])

  const filteredDocuments = useMemo(() => {
    if (statusFilter === 'ALL') return documents
    if (statusFilter === 'REJECTED') {
      return documents.filter((d) => d.status === 'REJECTED' || d.status === 'VOIDED')
    }
    return documents.filter((d) => d.status === statusFilter)
  }, [documents, statusFilter])

  const activeDoc = useMemo(() => {
    if (selectedDetail && selectedDetail.id === selectedId) return selectedDetail
    return documents.find((d) => d.id === selectedId) ?? null
  }, [documents, selectedDetail, selectedId])

  const updateRecipientField = useCallback(
    (index: number, patch: Partial<CreateEsignRecipientInput>) => {
      setNewRecipients((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    },
    [],
  )

  const addRecipientRow = useCallback(() => {
    setNewRecipients((prev) => [
      ...prev,
      { name: '', email: '', role: 'SIGNER', signingOrder: prev.length + 1 },
    ])
  }, [])

  const removeRecipientRow = useCallback((index: number) => {
    setNewRecipients((prev) =>
      prev.length <= 1
        ? prev
        : prev
            .filter((_, i) => i !== index)
            .map((r, idx) => ({ ...r, signingOrder: idx + 1 })),
    )
  }, [])

  const handlePickCreatePdf = useCallback(async () => {
    const picked = await pickPdfFile()
    if (!picked) return
    setNewPdf(picked)
    if (!newTitle.trim()) {
      setNewTitle(picked.fileName.replace(/\.pdf$/i, ''))
    }
  }, [newTitle])

  const handleCreate = useCallback(async () => {
    const title = newTitle.trim()
    const validRecipients = newRecipients
      .filter((r) => r.email.trim())
      .map((r, idx) => ({
        name: r.name.trim() || r.email.trim(),
        email: r.email.trim(),
        role: r.role ?? 'SIGNER',
        signingOrder: newSigningOrder === 'SEQUENTIAL' ? idx + 1 : 1,
      }))
    if (!title || validRecipients.length === 0 || submitting) return

    setSubmitting(true)
    setBanner(null)
    try {
      const created = await createEsignDocument(
        {
          title,
          message: newMessage.trim() || undefined,
          signingOrder: newSigningOrder,
          fileName: newPdf?.fileName,
          pdfBase64: newPdf?.pdfBase64,
          pageCount: newPdf?.pageCount,
          recipients: validRecipients,
        },
        ctx,
      )
      if (newPdf) {
        setLocalPdfMap((prev) => ({ ...prev, [created.id]: newPdf }))
      }
      setDocuments((prev) => [created, ...prev])
      setSelectedId(created.id)
      setSelectedDetail(created)
      setAuditEvents(created.auditTrail)
      setNewTitle('')
      setNewMessage('')
      setNewPdf(null)
      setNewRecipients([{ name: '', email: '', role: 'SIGNER', signingOrder: 1 }])
      setCreating(false)
      setMobileDetailOpen(true)
      setBanner(t('Created envelope "{title}".', { title: created.title }))
    } catch (err) {
      setBanner(plainly(err, t('this envelope'), t))
    } finally {
      setSubmitting(false)
    }
  }, [ctx, newMessage, newPdf, newRecipients, newSigningOrder, newTitle, submitting, t])

  const handleAddExtraRecipient = useCallback(async () => {
    if (!activeDoc || !extraRecEmail.trim() || busyAction) return
    setBusyAction('recipient')
    setBanner(null)
    try {
      const added = await addEsignRecipient(
        activeDoc.id,
        {
          name: extraRecName.trim() || extraRecEmail.trim(),
          email: extraRecEmail.trim(),
          role: 'SIGNER',
          signingOrder: activeDoc.signingOrder === 'SEQUENTIAL' ? activeDoc.recipients.length + 1 : 1,
        },
        ctx,
      )
      const updatedDoc: EsignDocument = { ...activeDoc, recipients: [...activeDoc.recipients, added] }
      setSelectedDetail(updatedDoc)
      setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)))
      setExtraRecName('')
      setExtraRecEmail('')
      setAddingRecipient(false)
      setBanner(t('Added recipient "{name}".', { name: added.name || added.email }))
    } catch (err) {
      setBanner(plainly(err, t('this recipient'), t))
    } finally {
      setBusyAction(null)
    }
  }, [activeDoc, busyAction, ctx, extraRecEmail, extraRecName, t])

  const handlePlaceField = useCallback(
    async (input: CreateEsignFieldInput) => {
      if (!activeDoc || busyAction) return
      setBusyAction('field')
      setBanner(null)
      try {
        const created = await addEsignField(activeDoc.id, input, ctx)
        const updatedDoc: EsignDocument = { ...activeDoc, fields: [...activeDoc.fields, created] }
        setSelectedDetail(updatedDoc)
        setDocuments((prev) => prev.map((d) => (d.id === updatedDoc.id ? updatedDoc : d)))
        setBanner(
          t('Placed {type} field at ({x}%, {y}%) on page {page}.', {
            type: created.type,
            x: created.x.toFixed(1),
            y: created.y.toFixed(1),
            page: String(created.page),
          }),
        )
      } catch (err) {
        setBanner(plainly(err, t('this signature field'), t))
      } finally {
        setBusyAction(null)
      }
    },
    [activeDoc, busyAction, ctx, t],
  )

  const handleSend = useCallback(async () => {
    if (!activeDoc || busyAction) return
    setBusyAction('send')
    setBanner(null)
    try {
      const updated = await sendEsignDocument(activeDoc.id, ctx)
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      setSelectedDetail(updated)
      setAuditEvents(updated.auditTrail)
      setBanner(t('Sent "{title}" for signature.', { title: updated.title }))
    } catch (err) {
      setBanner(plainly(err, t('this envelope'), t))
    } finally {
      setBusyAction(null)
    }
  }, [activeDoc, busyAction, ctx, t])

  const handleVoid = useCallback(async () => {
    if (!activeDoc || busyAction) return
    setBusyAction('void')
    setBanner(null)
    try {
      const updated = await voidEsignDocument(activeDoc.id, 'Voided by sender', ctx)
      setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      setSelectedDetail(updated)
      setAuditEvents(updated.auditTrail)
      setBanner(t('Voided "{title}".', { title: updated.title }))
    } catch (err) {
      setBanner(plainly(err, t('this envelope'), t))
    } finally {
      setBusyAction(null)
    }
  }, [activeDoc, busyAction, ctx, t])

  const handleDownloadSealed = useCallback(async () => {
    if (!activeDoc || busyAction) return
    setBusyAction('download')
    setBanner(null)
    try {
      const receipt = await getEsignDownload(activeDoc.id, ctx)
      const url = receipt.url || activeDoc.sealedPdfUrl
      if (url && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
      setBanner(
        receipt.sha256
          ? t('Sealed PDF ready (SHA-256: {hash}).', { hash: receipt.sha256.slice(0, 12) })
          : t('Sealed PDF download started.'),
      )
    } catch (err) {
      setBanner(plainly(err, t('the sealed PDF'), t))
    } finally {
      setBusyAction(null)
    }
  }, [activeDoc, busyAction, ctx, t])

  // Public token signing mode (`/sign/:org/:token` or triggered via Sign Now)
  if (activePublicSign) {
    return (
      <PublicSigningView
        orgSlug={activePublicSign.org}
        signingToken={activePublicSign.token}
        requestContext={ctx}
        onBack={
          initialPublicRoute
            ? onNavigate
              ? () => onNavigate('/esign')
              : undefined
            : () => {
                setActivePublicSign(null)
                void loadDocuments()
              }
        }
      />
    )
  }

  if (loading && documents.length === 0) {
    return <EsignSkeleton label={t('Loading eSign envelopes')} />
  }

  if (error && documents.length === 0) {
    return (
      <YStack data-slot="esign-workspace" flex={1} minH={0} minW={0}>
        <StateCard
          kind="error"
          title={t('Could not load eSign documents')}
          detail={error}
          actionLabel={t('Retry')}
          onAction={() => void loadDocuments()}
          headingLevel="h1"
          dataSlot="esign-error"
        />
      </YStack>
    )
  }

  const activeLocalPdf = activeDoc ? localPdfMap[activeDoc.id] : undefined

  return (
    <YStack data-slot="esign-workspace" flex={1} minH={0} minW={0} width="100%" overflow="hidden" bg="$background">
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
        <XStack items="center" gap="$2">
          <FilePenLine size={17} color="var(--foreground)" aria-hidden />
          <Text render="h1" fontSize="$4" fontWeight="600" color="$ink">
            {t('eSign')}
          </Text>
        </XStack>
      </XStack>

      {/* Row 2: Dedicated action toolbar + status filters — zero overlap with floating chrome & clean wrap on mobile */}
      <XStack
        data-slot="esign-status-filters"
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
        <XStack items="center" gap="$1.5" flexWrap="wrap">
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.id
            return (
              <Box
                key={f.id}
                render="button"
                {...({ type: 'button', 'aria-pressed': active } as object)}
                data-slot={`esign-filter-${f.id.toLowerCase()}`}
                onClick={() => setStatusFilter(f.id)}
                px="$2.5"
                py="$1"
                rounded="$2"
                borderWidth={1}
                borderColor={active ? 'var(--border-strong)' : '$edge'}
                bg={active ? '$raised' : 'transparent'}
                hoverStyle={{ bg: active ? '$raised' : '$hover' }}
                cursor="pointer"
                focusVisibleStyle={FOCUS_RING}
              >
                <Text fontSize="$1" fontWeight={active ? '600' : '400'} color={active ? '$ink' : '$soft'}>
                  {t(f.label)}
                </Text>
              </Box>
            )
          })}
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <Button
            size="sm"
            variant="outline"
            data-slot="esign-refresh-btn"
            onClick={() => void loadDocuments()}
          >
            <RefreshCw size={13} aria-hidden />
            {t('Refresh')}
          </Button>
          <Button
            size="sm"
            data-slot="esign-new-btn"
            onClick={() => setCreating((prev) => !prev)}
          >
            <Plus size={13} aria-hidden />
            {t('New Envelope')}
          </Button>
        </XStack>
      </XStack>

      {banner ? (
        <XStack
          role="status"
          data-slot="esign-status-banner"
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

      {/* Create Envelope Form (with Real PDF Upload) */}
      {creating ? (
        <YStack
          data-slot="esign-create-form"
          p="$4"
          borderBottomWidth={1}
          borderColor="$edge"
          bg="$sunken"
          gap="$3"
        >
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <Text fontSize="$3" fontWeight="600" color="$ink">
              {t('Create Signature Envelope')}
            </Text>
            <Button
              size="sm"
              variant="outline"
              data-slot="esign-create-upload-pdf-btn"
              onClick={() => void handlePickCreatePdf()}
            >
              <Upload size={13} aria-hidden />
              {newPdf ? `${newPdf.fileName} (${newPdf.pageCount}p)` : t('Upload PDF')}
            </Button>
          </XStack>
          <XStack gap="$2.5" flexWrap="wrap">
            <Input
              aria-label={t('Document title')}
              placeholder={t('SAFE Agreement — Seed Round')}
              value={newTitle}
              onChangeText={setNewTitle}
              flex={1}
              minW={220}
              fontSize="$2"
            />
            <Input
              aria-label={t('Message to recipients')}
              placeholder={t('Optional message to signers')}
              value={newMessage}
              onChangeText={setNewMessage}
              flex={1}
              minW={220}
              fontSize="$2"
            />
          </XStack>

          <XStack items="center" gap="$2" flexWrap="wrap">
            <Text fontSize="$2" fontWeight="500" color="$soft">
              {t('Signing order')}:
            </Text>
            {(['PARALLEL', 'SEQUENTIAL'] as const).map((order) => {
              const active = newSigningOrder === order
              return (
                <Box
                  key={order}
                  render="button"
                  {...({ type: 'button', 'aria-pressed': active } as object)}
                  data-slot={`esign-order-${order.toLowerCase()}`}
                  onClick={() => setNewSigningOrder(order)}
                  px="$2.5"
                  py="$1"
                  rounded="$2"
                  borderWidth={1}
                  borderColor={active ? 'var(--border-strong)' : '$edge'}
                  bg={active ? '$raised' : '$panel'}
                  cursor="pointer"
                  focusVisibleStyle={FOCUS_RING}
                >
                  <Text fontSize="$1" fontFamily="$mono" fontWeight={active ? '600' : '400'} color="$ink">
                    {order}
                  </Text>
                </Box>
              )
            })}
          </XStack>

          <YStack gap="$2">
            <XStack items="center" justify="space-between">
              <Text fontSize="$2" fontWeight="500" color="$ink">
                {t('Recipients')}
              </Text>
              <Button size="sm" variant="outline" data-slot="esign-add-recipient-btn" onClick={addRecipientRow}>
                <Plus size={12} aria-hidden />
                {t('Add Recipient')}
              </Button>
            </XStack>
            {newRecipients.map((rec, idx) => (
              <XStack key={idx} items="center" gap="$2" flexWrap="wrap">
                {newSigningOrder === 'SEQUENTIAL' ? (
                  <Text fontSize="$1" fontFamily="$mono" color="$faint" width={24}>
                    #{idx + 1}
                  </Text>
                ) : null}
                <Input
                  aria-label={t('Recipient name')}
                  placeholder={t('Full name')}
                  value={rec.name}
                  onChangeText={(val) => updateRecipientField(idx, { name: val })}
                  flex={1}
                  minW={150}
                  fontSize="$2"
                />
                <Input
                  aria-label={t('Recipient email')}
                  placeholder="signer@company.com"
                  value={rec.email}
                  onChangeText={(val) => updateRecipientField(idx, { email: val })}
                  flex={1}
                  minW={180}
                  fontSize="$2"
                />
                {newRecipients.length > 1 ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={t('Remove recipient')}
                    onClick={() => removeRecipientRow(idx)}
                  >
                    <Trash2 size={13} aria-hidden />
                  </Button>
                ) : null}
              </XStack>
            ))}
          </YStack>

          <XStack gap="$2" justify="flex-end">
            <Button size="sm" variant="ghost" onClick={() => setCreating(false)}>
              {t('Cancel')}
            </Button>
            <Button
              size="sm"
              data-slot="esign-create-submit"
              disabled={!newTitle.trim() || !newRecipients.some((r) => r.email.trim()) || submitting}
              onClick={() => void handleCreate()}
            >
              {submitting ? t('Creating…') : t('Create Draft')}
            </Button>
          </XStack>
        </YStack>
      ) : null}

      {documents.length === 0 && !creating ? (
        <StateCard
          kind="empty"
          title={t('No signature envelopes yet')}
          detail={t('Create an envelope with parallel or sequential signers, place signature fields, send for execution, and download the sealed PDF with full audit proof.')}
          actionLabel={t('Create Envelope')}
          onAction={() => setCreating(true)}
          dataSlot="esign-empty"
        />
      ) : (
        <XStack data-slot="esign-split-pane" flex={1} minH={0} minW={0} width="100%" overflow="hidden">
          {/* Desktop Split-Pane Left Envelope List — ALWAYS visible at 320px on $md+, toggles only on $max-md */}
          <YStack
            data-slot="esign-doc-list"
            display="flex"
            width={320}
            minW={320}
            maxW={320}
            shrink={0}
            borderInlineEndWidth={1}
            $max-md={{
              display: mobileDetailOpen && activeDoc ? 'none' : 'flex',
              width: '100%',
              minW: 0,
              maxW: '100%',
              flex: 1,
              borderInlineEndWidth: 0,
            }}
            minH={0}
            borderColor="$edge"
            bg="$panel"
            overflowY="auto"
          >
            {filteredDocuments.length === 0 ? (
              <StateCard
                kind="empty"
                title={t('No matching envelopes')}
                detail={t('No envelopes match the selected status filter.')}
                actionLabel={t('Show All')}
                onAction={() => setStatusFilter('ALL')}
                dataSlot="esign-filter-empty"
              />
            ) : (
              filteredDocuments.map((doc) => {
                const active = doc.id === selectedId
                return (
                  <Box
                    key={doc.id}
                    render="button"
                    {...({ type: 'button', 'aria-current': active ? 'true' : undefined } as object)}
                    data-slot="esign-doc-row"
                    data-doc-id={doc.id}
                    width="100%"
                    onClick={() => {
                      setSelectedId(doc.id)
                      setMobileDetailOpen(true)
                    }}
                    p="$3"
                    borderBottomWidth={1}
                    borderColor="$edge"
                    bg={active ? '$raised' : 'transparent'}
                    hoverStyle={{ bg: active ? '$raised' : '$hover' }}
                    cursor="pointer"
                    focusVisibleStyle={FOCUS_RING}
                  >
                    <YStack gap="$1.5" items="flex-start">
                      <XStack width="100%" items="center" justify="space-between" gap="$2">
                        <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1} flex={1}>
                          {doc.title}
                        </Text>
                        <StatusChip status={doc.status} />
                      </XStack>
                      <XStack items="center" gap="$2" flexWrap="wrap">
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          {doc.signingOrder}
                        </Text>
                        <Text fontSize="$1" color="$faint">
                          · {doc.recipients.length} {t('recipients')}
                        </Text>
                        {doc.fields.length > 0 ? (
                          <Text fontSize="$1" fontFamily="$mono" color="$faint">
                            · {doc.fields.length} {t('fields')}
                          </Text>
                        ) : null}
                      </XStack>
                    </YStack>
                  </Box>
                )
              })
            )}
          </YStack>

          {/* Document Detail & Interactive Studio Pane */}
          <YStack
            data-slot="esign-doc-detail"
            display="flex"
            $max-md={{ display: mobileDetailOpen || !activeDoc ? 'flex' : 'none' }}
            flex={1}
            minW={0}
            minH={0}
            overflowY="auto"
            p="$4"
            gap="$4"
          >
            {!activeDoc ? (
              <StateCard
                kind="empty"
                title={t('Select an envelope')}
                detail={t('Choose an envelope from the list to review recipients, place signature fields, and verify the audit trail.')}
                dataSlot="esign-no-selection"
              />
            ) : (
              <>
                <Box display="none" $max-md={{ display: 'flex' }}>
                  <Button size="sm" variant="ghost" onClick={() => setMobileDetailOpen(false)}>
                    <ArrowLeft size={13} aria-hidden />
                    {t('All Envelopes')}
                  </Button>
                </Box>

                {/* Header + Primary Actions */}
                <XStack items="flex-start" justify="space-between" gap="$3" flexWrap="wrap">
                  <YStack gap="$1.5" flex={1} minW={220}>
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Text render="h2" fontSize="$5" fontWeight="600" color="$ink">
                        {activeDoc.title}
                      </Text>
                      <StatusChip status={activeDoc.status} />
                    </XStack>
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <XStack px="$2" py="$0.5" rounded="$2" bg="$sunken" borderWidth={1} borderColor="$edge">
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          {activeDoc.signingOrder}
                        </Text>
                      </XStack>
                      {activeDoc.sha256 ? (
                        <XStack items="center" gap="$1" px="$2" py="$0.5" rounded="$2" bg="$sunken">
                          <ShieldCheck size={11} color="var(--foreground)" aria-hidden />
                          <Text fontSize="$1" fontFamily="$mono" color="$soft">
                            SHA-256: {activeDoc.sha256.slice(0, 16)}…
                          </Text>
                        </XStack>
                      ) : null}
                    </XStack>
                    {activeDoc.message ? (
                      <Text fontSize="$2" color="$soft">
                        {activeDoc.message}
                      </Text>
                    ) : null}
                  </YStack>

                  <XStack items="center" gap="$2" flexWrap="wrap">
                    {activeDoc.status === 'DRAFT' ? (
                      <Button
                        size="sm"
                        data-slot="esign-send-btn"
                        disabled={busyAction !== null}
                        onClick={() => void handleSend()}
                      >
                        <Send size={13} aria-hidden />
                        {busyAction === 'send' ? t('Sending…') : t('Send for Signature')}
                      </Button>
                    ) : null}
                    {activeDoc.status === 'DRAFT' || activeDoc.status === 'PENDING' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        data-slot="esign-void-btn"
                        disabled={busyAction !== null}
                        onClick={() => void handleVoid()}
                      >
                        <Ban size={13} aria-hidden />
                        {busyAction === 'void' ? t('Voiding…') : t('Void')}
                      </Button>
                    ) : null}
                    {activeDoc.status === 'COMPLETED' ? (
                      <Button
                        size="sm"
                        data-slot="esign-download-btn"
                        disabled={busyAction !== null}
                        onClick={() => void handleDownloadSealed()}
                      >
                        <Download size={13} aria-hidden />
                        {busyAction === 'download' ? t('Preparing…') : t('Download Sealed PDF')}
                      </Button>
                    ) : null}
                  </XStack>
                </XStack>

                {/* Detail Sub-tabs: Overview & Audit | PDF Studio | Signature Pad */}
                <XStack data-slot="esign-detail-tabs" gap="$1.5" flexWrap="wrap">
                  {(
                    [
                      { id: 'overview', label: t('Overview & Audit'), icon: History },
                      { id: 'studio', label: `${t('PDF Studio')} (${activeDoc.fields.length})`, icon: FileText },
                      { id: 'pad', label: t('Signature Pad'), icon: PenTool },
                    ] as const
                  ).map((tab) => {
                    const active = detailTab === tab.id
                    const Icon = tab.icon
                    return (
                      <Box
                        key={tab.id}
                        render="button"
                        {...({ type: 'button', 'aria-pressed': active } as object)}
                        data-slot={`esign-detail-tab-${tab.id}`}
                        onClick={() => setDetailTab(tab.id)}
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
                        </XStack>
                      </Box>
                    )
                  })}
                </XStack>

                <Separator />

                {detailTab === 'studio' ? (
                  <FieldPlacementStudio
                    document={activeDoc}
                    localPdfUrl={activeLocalPdf?.previewUrl}
                    localPdfName={activeLocalPdf?.fileName}
                    pdfUrl={activeDoc.pdfUrl || activeDoc.fileUrl}
                    pdfBase64={activeLocalPdf?.pdfBase64 || activeDoc.pdfBase64}
                    onUploadPdf={(uploaded) => {
                      setLocalPdfMap((prev) => ({ ...prev, [activeDoc.id]: uploaded }))
                      setSelectedDetail((prev) =>
                        prev ? { ...prev, fileName: uploaded.fileName, pageCount: uploaded.pageCount } : prev,
                      )
                      setBanner(t('Loaded "{name}" ({pages} pages) into PDF Studio.', {
                        name: uploaded.fileName,
                        pages: String(uploaded.pageCount),
                      }))
                    }}
                    onPlaceField={handlePlaceField}
                    busy={busyAction !== null}
                  />
                ) : null}

                {detailTab === 'pad' ? (
                  <YStack gap="$3">
                    <SignaturePad
                      initialName={activeDoc.recipients[0]?.name ?? ''}
                      onApply={(sig) => {
                        setAdoptedSignature(sig)
                        setBanner(t('Signature adopted and ready for execution.'))
                      }}
                    />
                    {adoptedSignature ? (
                      <XStack
                        data-slot="esign-adopted-preview"
                        p="$3"
                        rounded="$3"
                        bg="$sunken"
                        borderWidth={1}
                        borderColor="$edge"
                        items="center"
                        justify="space-between"
                      >
                        <Text fontSize="$2" color="$ink">
                          {t('Adopted signature ready')}
                        </Text>
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          {adoptedSignature.startsWith('data:image/png') ? 'PNG data URL' : adoptedSignature}
                        </Text>
                      </XStack>
                    ) : null}
                  </YStack>
                ) : null}

                {detailTab === 'overview' ? (
                  <>
                    {/* Recipients Section */}
                    <YStack data-slot="esign-recipients" gap="$2.5">
                      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                        <XStack items="center" gap="$2">
                          <Users size={15} color="var(--foreground)" aria-hidden />
                          <Text fontSize="$3" fontWeight="600" color="$ink">
                            {t('Recipients')} ({activeDoc.recipients.length})
                          </Text>
                        </XStack>
                        {activeDoc.status === 'DRAFT' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            data-slot="esign-inline-add-recipient-btn"
                            onClick={() => setAddingRecipient((v) => !v)}
                          >
                            <UserPlus size={12} aria-hidden />
                            {t('Add Recipient')}
                          </Button>
                        ) : null}
                      </XStack>

                      {addingRecipient ? (
                        <XStack
                          data-slot="esign-inline-recipient-form"
                          p="$3"
                          rounded="$3"
                          bg="$sunken"
                          borderWidth={1}
                          borderColor="$edge"
                          gap="$2"
                          flexWrap="wrap"
                        >
                          <Input
                            aria-label={t('New recipient name')}
                            placeholder={t('Full name')}
                            value={extraRecName}
                            onChangeText={setExtraRecName}
                            flex={1}
                            minW={140}
                            fontSize="$2"
                          />
                          <Input
                            aria-label={t('New recipient email')}
                            placeholder="signer@company.com"
                            value={extraRecEmail}
                            onChangeText={setExtraRecEmail}
                            flex={1}
                            minW={180}
                            fontSize="$2"
                          />
                          <Button
                            size="sm"
                            data-slot="esign-inline-recipient-submit"
                            disabled={!extraRecEmail.trim() || busyAction !== null}
                            onClick={() => void handleAddExtraRecipient()}
                          >
                            {t('Add')}
                          </Button>
                        </XStack>
                      ) : null}

                      <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                        {activeDoc.recipients.map((rec, idx) => (
                          <XStack
                            key={rec.id}
                            data-slot="esign-recipient-row"
                            data-recipient-id={rec.id}
                            data-recipient-status={rec.status}
                            items="center"
                            justify="space-between"
                            gap="$2"
                            flexWrap="wrap"
                            px="$3.5"
                            py="$2.5"
                            borderBottomWidth={idx === activeDoc.recipients.length - 1 ? 0 : 1}
                            borderColor="$edge"
                          >
                            <XStack items="center" gap="$2.5" flex={1} minW={180}>
                              {activeDoc.signingOrder === 'SEQUENTIAL' ? (
                                <XStack
                                  width={24}
                                  height={24}
                                  rounded="$2"
                                  bg="$sunken"
                                  items="center"
                                  justify="center"
                                  shrink={0}
                                >
                                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                                    #{rec.signingOrder}
                                  </Text>
                                </XStack>
                              ) : null}
                              <YStack minW={0} flex={1}>
                                <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                                  {rec.name || rec.email}
                                </Text>
                                <Text fontSize="$1" fontFamily="$mono" color="$soft" numberOfLines={1}>
                                  {rec.email} · {rec.role}
                                </Text>
                              </YStack>
                            </XStack>
                            <XStack items="center" gap="$2" flexWrap="wrap">
                              {rec.signedAt ? (
                                <Text fontSize="$1" color="$faint">
                                  {formatTimestamp(rec.signedAt, locale)}
                                </Text>
                              ) : null}
                              {rec.signingToken && rec.status !== 'SIGNED' && activeDoc.status === 'PENDING' ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  data-slot={`esign-sign-now-${rec.id}`}
                                  onClick={() =>
                                    setActivePublicSign({
                                      org: activeDoc.orgSlug || 'hanzo',
                                      token: rec.signingToken!,
                                    })
                                  }
                                >
                                  <PenTool size={12} aria-hidden />
                                  {t('Sign Now')}
                                </Button>
                              ) : null}
                              <StatusChip status={rec.status} />
                            </XStack>
                          </XStack>
                        ))}
                      </YStack>
                    </YStack>

                    {/* Audit Trail Section */}
                    <YStack data-slot="esign-audit-trail" gap="$2.5">
                      <XStack items="center" gap="$2">
                        <History size={15} color="var(--foreground)" aria-hidden />
                        <Text fontSize="$3" fontWeight="600" color="$ink">
                          {t('Audit Trail')} ({auditEvents.length})
                        </Text>
                      </XStack>
                      {auditEvents.length === 0 ? (
                        <YStack p="$3.5" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge">
                          <Text fontSize="$2" color="$soft">
                            {t('Audit events will appear here as this envelope progresses.')}
                          </Text>
                        </YStack>
                      ) : (
                        <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                          {auditEvents.map((evt, idx) => (
                            <XStack
                              key={evt.id}
                              data-slot="esign-audit-row"
                              data-audit-action={evt.action || evt.type}
                              items="flex-start"
                              justify="space-between"
                              gap="$3"
                              flexWrap="wrap"
                              px="$3.5"
                              py="$2.5"
                              borderBottomWidth={idx === auditEvents.length - 1 ? 0 : 1}
                              borderColor="$edge"
                            >
                              <YStack gap="$0.5" flex={1} minW={180}>
                                <XStack items="center" gap="$2" flexWrap="wrap">
                                  <Text fontSize="$2" fontFamily="$mono" fontWeight="600" color="$ink">
                                    {evt.action || evt.type}
                                  </Text>
                                  {evt.actor || evt.actorEmail ? (
                                    <Text fontSize="$1" color="$soft">
                                      {evt.actor ?? evt.actorEmail}
                                    </Text>
                                  ) : null}
                                </XStack>
                                {evt.summary ? (
                                  <Text fontSize="$2" color="$soft">
                                    {evt.summary}
                                  </Text>
                                ) : null}
                                {evt.ipAddress ? (
                                  <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                    IP {evt.ipAddress}
                                  </Text>
                                ) : null}
                              </YStack>
                              <Text fontSize="$1" fontFamily="$mono" color="$faint" shrink={0}>
                                {formatTimestamp(evt.createdAt, locale)}
                              </Text>
                            </XStack>
                          ))}
                        </YStack>
                      )}
                    </YStack>
                  </>
                ) : null}
              </>
            )}
          </YStack>
        </XStack>
      )}
    </YStack>
  )
}

export default Esign
