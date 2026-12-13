'use client'

/**
 * Hanzo eSign (`/esign`, `/sign`) — 100% clean-room, cross-platform `@hanzo/gui`
 * + `@hanzo/ui` electronic signature workspace (HIP-1125).
 *
 * Canonical first-party API only (`/v1/esign/*`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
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
  History,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { StateCard } from './StateCard'
import { plainly } from './failure'
import {
  createEsignDocument,
  getEsignAuditTrail,
  getEsignDocument,
  getEsignDownload,
  listEsignDocuments,
  sendEsignDocument,
  voidEsignDocument,
  type CreateEsignRecipientInput,
  type EsignAuditEvent,
  type EsignDocument,
  type EsignDocumentStatus,
  type EsignRequestContext,
  type EsignSigningOrder,
} from './esign/api'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type StatusFilter = 'ALL' | 'DRAFT' | 'PENDING' | 'COMPLETED' | 'REJECTED'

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
  return (
    <XStack
      data-slot="esign-status-badge"
      data-status={status}
      items="center"
      gap="$1"
      px="$2"
      py="$0.5"
      rounded="$2"
      bg={status === 'COMPLETED' ? '$raised' : '$sunken'}
      borderWidth={1}
      borderColor="$edge"
    >
      {status === 'COMPLETED' ? (
        <CheckCircle2 size={11} color="var(--foreground)" aria-hidden />
      ) : (
        <Clock size={11} color="var(--muted-foreground)" aria-hidden />
      )}
      <Text fontSize="$1" fontFamily="$mono" fontWeight="500" color={status === 'COMPLETED' ? '$ink' : '$soft'}>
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
        $md={{ display: 'flex', width: 320, shrink: 0, borderInlineEndWidth: 1 }}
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
  /** Optional navigation callback. */
  onNavigate?: (path: string) => void
}

export function Esign({ requestContext }: EsignProps = {}) {
  const { t, locale } = useI18n()
  const ctx = useMemo<EsignRequestContext>(() => requestContext ?? {}, [requestContext])

  const [documents, setDocuments] = useState<EsignDocument[]>([])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedDetail, setSelectedDetail] = useState<EsignDocument | null>(null)
  const [auditEvents, setAuditEvents] = useState<EsignAuditEvent[]>([])

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<'send' | 'void' | 'download' | null>(null)
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false)

  // Create envelope form
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newMessage, setNewMessage] = useState('')
  const [newSigningOrder, setNewSigningOrder] = useState<EsignSigningOrder>('PARALLEL')
  const [newRecipients, setNewRecipients] = useState<CreateEsignRecipientInput[]>([
    { name: '', email: '', role: 'SIGNER', signingOrder: 1 },
  ])
  const [submitting, setSubmitting] = useState(false)

  const loadDocuments = useCallback(async () => {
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
  }, [ctx, t])

  useEffect(() => {
    void loadDocuments()
  }, [loadDocuments])

  const loadDetail = useCallback(
    async (docId: string) => {
      try {
        const [doc, audit] = await Promise.all([
          getEsignDocument(docId, ctx),
          getEsignAuditTrail(docId, ctx).catch(() => []),
        ])
        setSelectedDetail(doc)
        setAuditEvents(audit.length > 0 ? audit : doc.auditTrail)
      } catch {
        const fallback = documents.find((d) => d.id === docId) ?? null
        setSelectedDetail(fallback)
        setAuditEvents(fallback?.auditTrail ?? [])
      }
    },
    [ctx, documents],
  )

  useEffect(() => {
    if (!selectedId) {
      setSelectedDetail(null)
      setAuditEvents([])
      return
    }
    void loadDetail(selectedId)
  }, [selectedId, loadDetail])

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
          recipients: validRecipients,
        },
        ctx,
      )
      setDocuments((prev) => [created, ...prev])
      setSelectedId(created.id)
      setSelectedDetail(created)
      setAuditEvents(created.auditTrail)
      setNewTitle('')
      setNewMessage('')
      setNewRecipients([{ name: '', email: '', role: 'SIGNER', signingOrder: 1 }])
      setCreating(false)
      setMobileDetailOpen(true)
      setBanner(t('Created envelope "{title}".', { title: created.title }))
    } catch (err) {
      setBanner(plainly(err, t('this envelope'), t))
    } finally {
      setSubmitting(false)
    }
  }, [ctx, newMessage, newRecipients, newSigningOrder, newTitle, submitting, t])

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

  return (
    <YStack data-slot="esign-workspace" flex={1} minH={0} minW={0} overflow="hidden" bg="$background">
      {/* Top header */}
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
          <FilePenLine size={17} color="var(--foreground)" aria-hidden />
          <Text render="h1" fontSize="$4" fontWeight="600" color="$ink">
            {t('eSign')}
          </Text>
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

      {/* Status Filter Bar */}
      <XStack
        data-slot="esign-status-filters"
        px="$3"
        py="$2"
        gap="$1.5"
        flexWrap="wrap"
        borderBottomWidth={1}
        borderColor="$edge"
        bg="$panel"
      >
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

      {/* Create Envelope Form */}
      {creating ? (
        <YStack
          data-slot="esign-create-form"
          p="$4"
          borderBottomWidth={1}
          borderColor="$edge"
          bg="$sunken"
          gap="$3"
        >
          <Text fontSize="$3" fontWeight="600" color="$ink">
            {t('Create Signature Envelope')}
          </Text>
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
          detail={t('Create an envelope with parallel or sequential signers, send it for execution, and download the sealed PDF with full audit proof.')}
          actionLabel={t('Create Envelope')}
          onAction={() => setCreating(true)}
          dataSlot="esign-empty"
        />
      ) : (
        <XStack flex={1} minH={0} minW={0} overflow="hidden">
          {/* Document List */}
          <YStack
            data-slot="esign-doc-list"
            display={mobileDetailOpen && activeDoc ? 'none' : 'flex'}
            $md={{ display: 'flex', width: 340, flex: 0, shrink: 0, borderInlineEndWidth: 1 }}
            flex={1}
            minW={0}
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
                      </XStack>
                    </YStack>
                  </Box>
                )
              })
            )}
          </YStack>

          {/* Document Detail Pane */}
          <YStack
            data-slot="esign-doc-detail"
            display={mobileDetailOpen || !activeDoc ? 'flex' : 'none'}
            $md={{ display: 'flex' }}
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
                detail={t('Choose an envelope from the list to review recipients, status, and audit trail.')}
                dataSlot="esign-no-selection"
              />
            ) : (
              <>
                <Box display="flex" $md={{ display: 'none' }}>
                  <Button size="sm" variant="ghost" onClick={() => setMobileDetailOpen(false)}>
                    <ArrowLeft size={13} aria-hidden />
                    {t('All Envelopes')}
                  </Button>
                </Box>

                {/* Header + Actions */}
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

                <Separator />

                {/* Recipients Section */}
                <YStack data-slot="esign-recipients" gap="$2.5">
                  <XStack items="center" gap="$2">
                    <Users size={15} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$3" fontWeight="600" color="$ink">
                      {t('Recipients')} ({activeDoc.recipients.length})
                    </Text>
                  </XStack>
                  <YStack rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" overflow="hidden">
                    {activeDoc.recipients.map((rec, idx) => (
                      <XStack
                        key={rec.id}
                        data-slot="esign-recipient-row"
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
                        <XStack items="center" gap="$2">
                          {rec.signedAt ? (
                            <Text fontSize="$1" color="$faint">
                              {formatTimestamp(rec.signedAt, locale)}
                            </Text>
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
                                {evt.type}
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
            )}
          </YStack>
        </XStack>
      )}
    </YStack>
  )
}

export default Esign
