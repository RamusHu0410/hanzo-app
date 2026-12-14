'use client'

/**
 * Hanzo Dataroom (`/dataroom`) — 100% clean-room, cross-platform `@hanzo/gui` +
 * `@hanzo/ui` workspace for secure investor & deal data rooms, Google Shared
 * Drive bidirectional sync, hierarchical folder/file browsing, gated share
 * links, and native visitor link preview.
 *
 * Canonical first-party API only (`/v1/dataroom/*`).
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import {
  Box,
  Button,
  Input,
  Separator,
  Skeleton,
  Switch,
  Text,
  XStack,
  YStack,
} from '@hanzo/ui'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderLock,
  FolderOpen,
  HardDrive,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react'
import { StateCard } from './StateCard'
import { plainly } from './failure'
import {
  addDataroomDocument,
  authenticateShareLink,
  createDataroom,
  createShareLink,
  getDataroom,
  getDataroomDrive,
  linkDataroomDrive,
  listDatarooms,
  listShareLinks,
  recordDocumentDwell,
  syncDataroomDrive,
  viewShareLink,
  type DataroomDetail,
  type DataroomDocument,
  type DataroomDriveLink,
  type DataroomDriveSyncResult,
  type DataroomFolderNode,
  type DataroomLinkView,
  type DataroomRequestContext,
  type DataroomShareLink,
  type DataroomSummary,
  type DocumentDwellEvent,
} from './dataroom/api'
import { DocumentPreview } from './dataroom/DocumentPreview'
import {
  buildFolderTree,
  countTreeDocuments,
  findFolderNode,
  folderBreadcrumbs,
  formatBytes,
  normalizeFolderPath,
} from './dataroom/tree'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

type WorkspaceTab = 'files' | 'links' | 'preview'

function formatStamp(iso?: string | null, locale = 'en'): string {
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

function FolderTreeItem({
  node,
  depth,
  selectedPath,
  expanded,
  onToggle,
  onSelect,
}: {
  node: DataroomFolderNode
  depth: number
  selectedPath: string
  expanded: ReadonlySet<string>
  onToggle: (path: string) => void
  onSelect: (path: string) => void
}) {
  const isSelected = selectedPath === node.path
  const isExpanded = expanded.has(node.path)
  const hasChildren = node.folders.length > 0
  const totalDocs = countTreeDocuments(node)

  return (
    <YStack gap="$0.5">
      <XStack
        items="center"
        gap="$1"
        pl={depth * 14 + 6}
        pr="$2"
        py="$1.5"
        rounded="$2"
        bg={isSelected ? '$raised' : 'transparent'}
        hoverStyle={{ bg: isSelected ? '$raised' : '$hover' }}
      >
        {hasChildren ? (
          <Box
            render="button"
            {...({ type: 'button', 'aria-label': isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}` } as object)}
            data-slot="dataroom-folder-toggle"
            data-folder-path={node.path}
            onClick={() => onToggle(node.path)}
            p="$0.5"
            rounded="$1"
            bg="transparent"
            cursor="pointer"
            focusVisibleStyle={FOCUS_RING}
          >
            {isExpanded ? (
              <ChevronDown size={13} color="var(--muted-foreground)" aria-hidden />
            ) : (
              <ChevronRight size={13} color="var(--muted-foreground)" aria-hidden />
            )}
          </Box>
        ) : (
          <Box width={18} shrink={0} />
        )}
        <Box
          render="button"
          {...({ type: 'button', 'aria-current': isSelected ? 'true' : undefined } as object)}
          data-slot="dataroom-folder-node"
          data-folder-path={node.path}
          onClick={() => onSelect(node.path)}
          flex={1}
          minW={0}
          bg="transparent"
          cursor="pointer"
          focusVisibleStyle={FOCUS_RING}
        >
          <XStack items="center" justify="space-between" gap="$1.5" minW={0}>
            <XStack items="center" gap="$1.5" flex={1} minW={0}>
              {isSelected ? (
                <FolderOpen size={14} color="var(--foreground)" aria-hidden />
              ) : (
                <Folder size={14} color="var(--muted-foreground)" aria-hidden />
              )}
              <Text fontSize="$2" fontWeight={isSelected ? '600' : '400'} color={isSelected ? '$ink' : '$soft'} numberOfLines={1}>
                {node.name}
              </Text>
            </XStack>
            <Text fontSize="$1" fontFamily="$mono" color="$faint" shrink={0}>
              {totalDocs}
            </Text>
          </XStack>
        </Box>
      </XStack>
      {hasChildren && isExpanded
        ? node.folders.map((child) => (
            <FolderTreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              expanded={expanded}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ))
        : null}
    </YStack>
  )
}

function DataroomSkeleton({ label }: { label: string }) {
  return (
    <XStack
      role="status"
      aria-busy={true}
      aria-label={label}
      data-slot="dataroom-loading"
      flex={1}
      minH={0}
      minW={0}
      overflow="hidden"
    >
      <YStack
        display="none"
        $md={{ display: 'flex', width: 268, shrink: 0, borderInlineEndWidth: 1 }}
        borderColor="$edge"
        p="$3"
        gap="$3"
      >
        <Skeleton layout="block" width="60%" height={22} rounded="$2" />
        <Skeleton layout="block" width="100%" height={36} rounded="$3" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} layout="block" width="100%" height={54} rounded="$3" />
        ))}
      </YStack>
      <YStack flex={1} p="$4" gap="$3">
        <Skeleton layout="block" width="42%" height={24} rounded="$2" />
        <Skeleton layout="block" width="100%" height={68} rounded="$4" />
        <Skeleton layout="block" width="100%" height={180} rounded="$4" />
      </YStack>
    </XStack>
  )
}

export interface DataroomProps {
  /** Optional request context override (baseUrl, token, orgId, fetchImpl) for multi-surface hosts & tests. */
  requestContext?: DataroomRequestContext
  /** Optional initial dataroom ID to select. */
  initialDataroomId?: string
  /** Optional navigation callback to other Hanzo routes. */
  onNavigate?: (path: string) => void
}

export function Dataroom({ requestContext, initialDataroomId }: DataroomProps = {}) {
  const { t, locale } = useI18n()
  const ctx = useMemo<DataroomRequestContext>(() => requestContext ?? {}, [requestContext])

  const [rooms, setRooms] = useState<DataroomSummary[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(initialDataroomId ?? null)
  const [detail, setDetail] = useState<DataroomDetail | null>(null)
  const [drive, setDrive] = useState<DataroomDriveLink | null>(null)
  const [lastSync, setLastSync] = useState<DataroomDriveSyncResult | null>(null)
  const [links, setLinks] = useState<DataroomShareLink[]>([])

  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('files')

  // Create room form state
  const [creatingRoom, setCreatingRoom] = useState(false)
  const [newRoomName, setNewRoomName] = useState('')
  const [newRoomDescription, setNewRoomDescription] = useState('')
  const [newRoomLinkDrive, setNewRoomLinkDrive] = useState(true)
  const [submittingRoom, setSubmittingRoom] = useState(false)

  // Drive actions state
  const [linkingDrive, setLinkingDrive] = useState(false)
  const [syncingDrive, setSyncingDrive] = useState(false)

  // Folder browser state
  const [selectedFolderPath, setSelectedFolderPath] = useState('')
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set())
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null)

  // Add document form state
  const [addingDoc, setAddingDoc] = useState(false)
  const [docName, setDocName] = useState('')
  const [docFolderPath, setDocFolderPath] = useState('')
  const [submittingDoc, setSubmittingDoc] = useState(false)

  // Share link form state
  const [creatingLink, setCreatingLink] = useState(false)
  const [linkName, setLinkName] = useState('')
  const [linkEmailRequired, setLinkEmailRequired] = useState(true)
  const [linkAllowDownload, setLinkAllowDownload] = useState(false)
  const [linkEnableWatermark, setLinkEnableWatermark] = useState(true)
  const [linkPassword, setLinkPassword] = useState('')
  const [submittingLink, setSubmittingLink] = useState(false)

  // In-browser document preview drawer state
  const [previewDoc, setPreviewDoc] = useState<{
    doc: DataroomDocument
    enableWatermark: boolean
    allowDownload: boolean
    viewerEmail?: string
    linkId?: string
  } | null>(null)

  // Native link preview state
  const [previewLinkId, setPreviewLinkId] = useState<string | null>(null)
  const [previewData, setPreviewData] = useState<DataroomLinkView | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewEmail, setPreviewEmail] = useState('')
  const [previewPassword, setPreviewPassword] = useState('')
  const [authenticatingPreview, setAuthenticatingPreview] = useState(false)

  const loadRooms = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listDatarooms(ctx)
      setRooms(list)
      setSelectedRoomId((prev) => {
        if (prev && list.some((r) => r.id === prev)) return prev
        if (initialDataroomId && list.some((r) => r.id === initialDataroomId)) return initialDataroomId
        return list[0]?.id ?? null
      })
    } catch (err) {
      setError(plainly(err, t('your data rooms'), t))
    } finally {
      setLoading(false)
    }
  }, [ctx, initialDataroomId, t])

  useEffect(() => {
    void loadRooms()
  }, [loadRooms])

  const loadRoomDetail = useCallback(
    async (roomId: string) => {
      setDetailLoading(true)
      try {
        const [roomDetail, roomDrive, roomLinks] = await Promise.all([
          getDataroom(roomId, ctx),
          getDataroomDrive(roomId, ctx).catch(() => null),
          listShareLinks({ dataroomId: roomId }, ctx).catch(() => []),
        ])
        setDetail(roomDetail)
        setDrive(roomDrive ?? roomDetail.drive ?? null)
        setLinks(roomLinks.length > 0 ? roomLinks : roomDetail.links ?? [])
        setSelectedFolderPath('')
        setSelectedDocId(null)
        setPreviewDoc(null)

        // Auto-expand top-level folders so nested hierarchy is immediately browsable
        const tree = buildFolderTree(roomDetail.documents, roomDetail.folders)
        setExpandedFolders(new Set(tree.folders.map((f) => f.path)))
      } catch (err) {
        setBanner(plainly(err, t('this data room'), t))
      } finally {
        setDetailLoading(false)
      }
    },
    [ctx, t],
  )

  useEffect(() => {
    if (!selectedRoomId) {
      setDetail(null)
      setDrive(null)
      setLinks([])
      return
    }
    void loadRoomDetail(selectedRoomId)
  }, [selectedRoomId, loadRoomDetail])

  const folderTree = useMemo(
    () => buildFolderTree(detail?.documents ?? [], detail?.folders),
    [detail?.documents, detail?.folders],
  )

  const currentFolderNode = useMemo(
    () => findFolderNode(folderTree, selectedFolderPath),
    [folderTree, selectedFolderPath],
  )

  const breadcrumbs = useMemo(() => folderBreadcrumbs(selectedFolderPath), [selectedFolderPath])

  const selectedDoc = useMemo<DataroomDocument | null>(() => {
    if (!selectedDocId || !detail) return null
    return detail.documents.find((d) => d.id === selectedDocId) ?? null
  }, [detail, selectedDocId])

  const handleCreateRoom = useCallback(async () => {
    const trimmed = newRoomName.trim()
    if (!trimmed || submittingRoom) return
    setSubmittingRoom(true)
    setBanner(null)
    try {
      const created = await createDataroom(
        {
          name: trimmed,
          description: newRoomDescription.trim() || undefined,
          linkGoogleDrive: newRoomLinkDrive,
        },
        ctx,
      )
      setRooms((prev) => [created, ...prev.filter((r) => r.id !== created.id)])
      setSelectedRoomId(created.id)
      setDetail(created)
      setDrive(created.drive ?? null)
      setLinks(created.links ?? [])
      setNewRoomName('')
      setNewRoomDescription('')
      setCreatingRoom(false)
      setMobileMenuOpen(false)
      setBanner(
        newRoomLinkDrive
          ? t('Created "{name}" with Google Shared Drive enabled.', { name: created.name })
          : t('Created "{name}".', { name: created.name }),
      )
    } catch (err) {
      setBanner(plainly(err, t('this data room'), t))
    } finally {
      setSubmittingRoom(false)
    }
  }, [ctx, newRoomDescription, newRoomLinkDrive, newRoomName, submittingRoom, t])

  const handleLinkSharedDrive = useCallback(async () => {
    if (!selectedRoomId || linkingDrive) return
    setLinkingDrive(true)
    setBanner(null)
    try {
      const linked = await linkDataroomDrive(
        selectedRoomId,
        { createSharedDrive: true, driveName: detail?.name },
        ctx,
      )
      setDrive(linked)
      setBanner(t('Linked Google Shared Drive "{name}".', { name: linked.driveName ?? detail?.name ?? 'Shared Drive' }))
    } catch (err) {
      setBanner(plainly(err, t('Google Shared Drive'), t))
    } finally {
      setLinkingDrive(false)
    }
  }, [ctx, detail?.name, linkingDrive, selectedRoomId, t])

  const handleSyncDrive = useCallback(async () => {
    if (!selectedRoomId || syncingDrive) return
    setSyncingDrive(true)
    setBanner(null)
    try {
      const result = await syncDataroomDrive(selectedRoomId, { direction: 'bidirectional' }, ctx)
      setLastSync(result)
      setDrive((prev) =>
        prev
          ? {
              ...prev,
              linked: true,
              lastSyncedAt: result.lastSyncedAt,
              pulled: result.pulled,
              updated: result.updated,
              pushed: result.pushed,
              status: 'synced',
            }
          : prev,
      )
      await loadRoomDetail(selectedRoomId)
      setBanner(
        t('Drive synced: {pulled} pulled, {updated} updated, {pushed} pushed.', {
          pulled: String(result.pulled),
          updated: String(result.updated),
          pushed: String(result.pushed),
        }),
      )
    } catch (err) {
      setBanner(plainly(err, t('Google Shared Drive sync'), t))
    } finally {
      setSyncingDrive(false)
    }
  }, [ctx, loadRoomDetail, selectedRoomId, syncingDrive, t])

  const handleAddDocument = useCallback(async () => {
    if (!selectedRoomId || !docName.trim() || submittingDoc) return
    setSubmittingDoc(true)
    setBanner(null)
    try {
      const created = await addDataroomDocument(
        selectedRoomId,
        {
          name: docName.trim(),
          folderPath: normalizeFolderPath(docFolderPath || selectedFolderPath),
        },
        ctx,
      )
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              documentCount: prev.documentCount + 1,
              documents: [...prev.documents, created],
            }
          : prev,
      )
      setDocName('')
      setDocFolderPath('')
      setAddingDoc(false)
      setBanner(t('Added "{name}".', { name: created.name }))
    } catch (err) {
      setBanner(plainly(err, t('this document'), t))
    } finally {
      setSubmittingDoc(false)
    }
  }, [ctx, docFolderPath, docName, selectedFolderPath, selectedRoomId, submittingDoc, t])

  const handleCreateLink = useCallback(async () => {
    if (!selectedRoomId || submittingLink) return
    setSubmittingLink(true)
    setBanner(null)
    try {
      const created = await createShareLink(
        {
          dataroomId: selectedRoomId,
          name: linkName.trim() || undefined,
          emailRequired: linkEmailRequired,
          allowDownload: linkAllowDownload,
          enableWatermark: linkEnableWatermark,
          password: linkPassword.trim() || undefined,
        },
        ctx,
      )
      setLinks((prev) => [created, ...prev])
      setLinkName('')
      setLinkPassword('')
      setCreatingLink(false)
      setBanner(t('Created share link "{name}".', { name: created.name || created.id }))
    } catch (err) {
      setBanner(plainly(err, t('this share link'), t))
    } finally {
      setSubmittingLink(false)
    }
  }, [ctx, linkAllowDownload, linkEmailRequired, linkEnableWatermark, linkName, linkPassword, selectedRoomId, submittingLink, t])

  const openLinkPreview = useCallback(
    async (linkId: string) => {
      setPreviewLinkId(linkId)
      setActiveTab('preview')
      setPreviewLoading(true)
      setPreviewError(null)
      try {
        const view = await viewShareLink(linkId, {}, ctx)
        setPreviewData(view)
      } catch (err) {
        setPreviewError(plainly(err, t('this shared link'), t))
      } finally {
        setPreviewLoading(false)
      }
    },
    [ctx, t],
  )

  const handleAuthenticatePreview = useCallback(async () => {
    if (!previewLinkId || authenticatingPreview) return
    setAuthenticatingPreview(true)
    setPreviewError(null)
    try {
      const unlocked = await authenticateShareLink(
        previewLinkId,
        {
          email: previewEmail.trim() || undefined,
          password: previewPassword.trim() || undefined,
        },
        ctx,
      )
      setPreviewData(unlocked)
      setPreviewPassword('')
    } catch (err) {
      setPreviewError(plainly(err, t('link verification'), t))
    } finally {
      setAuthenticatingPreview(false)
    }
  }, [authenticatingPreview, ctx, previewEmail, previewLinkId, previewPassword, t])

  const toggleFolder = useCallback((path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }, [])

  const copyLinkUrl = useCallback(
    (link: DataroomShareLink) => {
      const target = link.url || `https://dataroom.hanzo.ai/view/${link.id}`
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(target)
      }
      setBanner(t('Copied link URL to clipboard.'))
    },
    [t],
  )

  const openExternal = useCallback((url?: string) => {
    if (!url || typeof window === 'undefined') return
    window.open(url, '_blank', 'noopener,noreferrer')
  }, [])

  const handleDwellEvent = useCallback(
    (evt: DocumentDwellEvent) => {
      void recordDocumentDwell(evt, ctx)
    },
    [ctx],
  )

  if (loading && rooms.length === 0) {
    return <DataroomSkeleton label={t('Loading data rooms')} />
  }

  if (error && rooms.length === 0) {
    return (
      <YStack data-slot="dataroom-workspace" flex={1} minH={0} minW={0}>
        <StateCard
          kind="error"
          title={t('Could not load data rooms')}
          detail={error}
          actionLabel={t('Retry')}
          onAction={() => void loadRooms()}
          headingLevel="h1"
          dataSlot="dataroom-error"
        />
      </YStack>
    )
  }

  const roomListSidebar = (
    <YStack flex={1} minH={0} gap="$2" p="$3">
      <XStack items="center" justify="space-between" gap="$2">
        <Text fontSize="$2" fontWeight="600" color="$soft">
          {t('Rooms')} ({rooms.length})
        </Text>
        <Button
          size="sm"
          variant="outline"
          data-slot="dataroom-new-room-btn"
          onClick={() => setCreatingRoom((prev) => !prev)}
        >
          <Plus size={13} aria-hidden />
          {t('New Room')}
        </Button>
      </XStack>

      {creatingRoom ? (
        <YStack
          data-slot="dataroom-create-room-form"
          p="$3"
          rounded="$3"
          bg="$sunken"
          borderWidth={1}
          borderColor="$edge"
          gap="$2.5"
        >
          <Text fontSize="$2" fontWeight="600" color="$ink">
            {t('Create Data Room')}
          </Text>
          <Input
            aria-label={t('Room name')}
            placeholder={t('Series A Investor Room')}
            value={newRoomName}
            onChangeText={setNewRoomName}
            fontSize="$2"
          />
          <Input
            aria-label={t('Room description')}
            placeholder={t('Description (optional)')}
            value={newRoomDescription}
            onChangeText={setNewRoomDescription}
            fontSize="$2"
          />
          <XStack items="center" justify="space-between" gap="$2">
            <XStack items="center" gap="$1.5" flex={1} minW={0}>
              <HardDrive size={13} color="var(--muted-foreground)" aria-hidden />
              <Text fontSize="$2" color="$ink" numberOfLines={1}>
                {t('Link Google Shared Drive')}
              </Text>
            </XStack>
            <Switch
              checked={newRoomLinkDrive}
              onCheckedChange={setNewRoomLinkDrive}
              size="sm"
              aria-label={t('Link Google Shared Drive')}
              data-slot="dataroom-create-link-drive-toggle"
            />
          </XStack>
          <XStack gap="$2" justify="flex-end">
            <Button size="sm" variant="ghost" onClick={() => setCreatingRoom(false)}>
              {t('Cancel')}
            </Button>
            <Button
              size="sm"
              data-slot="dataroom-create-room-submit"
              disabled={!newRoomName.trim() || submittingRoom}
              onClick={() => void handleCreateRoom()}
            >
              {submittingRoom ? t('Creating…') : t('Create')}
            </Button>
          </XStack>
        </YStack>
      ) : null}

      <YStack flex={1} minH={0} overflowY="auto" gap="$1.5">
        {rooms.map((room) => {
          const active = room.id === selectedRoomId
          return (
            <Box
              key={room.id}
              render="button"
              {...({ type: 'button', 'aria-current': active ? 'true' : undefined } as object)}
              data-slot="dataroom-room-row"
              data-room-id={room.id}
              onClick={() => {
                setSelectedRoomId(room.id)
                setActiveTab('files')
                setMobileMenuOpen(false)
              }}
              p="$2.5"
              rounded="$3"
              borderWidth={1}
              borderColor={active ? 'var(--border-strong)' : '$edge'}
              bg={active ? '$raised' : '$panel'}
              hoverStyle={{ bg: active ? '$raised' : '$hover' }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            >
              <YStack gap="$1" items="flex-start">
                <XStack width="100%" items="center" justify="space-between" gap="$2">
                  <XStack items="center" gap="$1.5" flex={1} minW={0}>
                    <FolderLock size={14} color="var(--foreground)" aria-hidden />
                    <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                      {room.name}
                    </Text>
                  </XStack>
                  <Text fontSize="$1" fontFamily="$mono" color="$faint" shrink={0}>
                    {room.documentCount}
                  </Text>
                </XStack>
                {room.description ? (
                  <Text fontSize="$1" color="$soft" numberOfLines={2}>
                    {room.description}
                  </Text>
                ) : null}
                {room.drive?.linked ? (
                  <XStack items="center" gap="$1" px="$1.5" py="$0.5" rounded="$2" bg="$sunken">
                    <Cloud size={11} color="var(--muted-foreground)" aria-hidden />
                    <Text fontSize="$1" color="$soft">
                      {room.drive.sharedDrive ? t('Shared Drive') : t('Drive linked')}
                    </Text>
                  </XStack>
                ) : null}
              </YStack>
            </Box>
          )
        })}
      </YStack>
    </YStack>
  )

  const syncPulled = lastSync?.pulled ?? drive?.pulled
  const syncUpdated = lastSync?.updated ?? drive?.updated
  const syncPushed = lastSync?.pushed ?? drive?.pushed
  const syncedStamp = lastSync?.lastSyncedAt ?? drive?.lastSyncedAt

  return (
    <YStack data-slot="dataroom-workspace" flex={1} minH={0} minW={0} overflow="hidden" bg="$background">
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
        <XStack items="center" gap="$2" minW={0}>
          <Box
            render="button"
            {...({ type: 'button', 'aria-label': t('Toggle data rooms') } as object)}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            display="flex"
            $md={{ display: 'none' }}
            p="$1.5"
            rounded="$2"
            borderWidth={1}
            borderColor="$edge"
            bg="transparent"
            cursor="pointer"
            focusVisibleStyle={FOCUS_RING}
          >
            <SlidersHorizontal size={14} color="var(--foreground)" aria-hidden />
          </Box>
          <FolderLock size={17} color="var(--foreground)" aria-hidden />
          <Text render="h1" fontSize="$4" fontWeight="600" color="$ink" numberOfLines={1}>
            {t('Data Room')}
          </Text>
        </XStack>
      </XStack>

      {/* Row 2: Dedicated action toolbar — zero collision with floating chrome on desktop & clean wrap on mobile */}
      <XStack
        data-slot="dataroom-toolbar"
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
          <Button
            size="sm"
            variant="outline"
            data-slot="dataroom-refresh-btn"
            onClick={() => void loadRooms()}
            aria-label={t('Refresh data rooms')}
          >
            <RefreshCw size={13} aria-hidden />
            {t('Refresh')}
          </Button>
          <Button
            size="sm"
            data-slot="dataroom-header-create-btn"
            onClick={() => {
              setCreatingRoom(true)
              setMobileMenuOpen(true)
            }}
          >
            <Plus size={13} aria-hidden />
            {t('New Room')}
          </Button>
        </XStack>
      </XStack>

      {banner ? (
        <XStack
          role="status"
          data-slot="dataroom-status-banner"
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

      {/* Mobile collapsible rooms drawer */}
      {mobileMenuOpen ? (
        <YStack
          display="flex"
          $md={{ display: 'none' }}
          maxH={360}
          borderBottomWidth={1}
          borderColor="$edge"
          bg="$panel"
        >
          {roomListSidebar}
        </YStack>
      ) : null}

      {rooms.length === 0 && !creatingRoom ? (
        <StateCard
          kind="empty"
          title={t('No data rooms yet')}
          detail={t('Create a data room to organize investor documents, sync a Google Shared Drive, and issue gated share links.')}
          actionLabel={t('Create Data Room')}
          onAction={() => {
            setCreatingRoom(true)
            setMobileMenuOpen(true)
          }}
          dataSlot="dataroom-empty"
        />
      ) : (
        <XStack flex={1} minH={0} minW={0} overflow="hidden">
          {/* Desktop left rooms column */}
          <YStack
            display="none"
            $md={{ display: 'flex', width: 276, shrink: 0, borderInlineEndWidth: 1 }}
            minH={0}
            borderColor="$edge"
            bg="$panel"
          >
            {roomListSidebar}
          </YStack>

          {/* Main selected dataroom workspace */}
          <YStack flex={1} minW={0} minH={0} overflowY="auto" p="$4" gap="$4">
            {detailLoading && !detail ? (
              <YStack gap="$3" role="status" aria-busy={true}>
                <Skeleton layout="block" width="40%" height={24} rounded="$2" />
                <Skeleton layout="block" width="100%" height={72} rounded="$4" />
                <Skeleton layout="block" width="100%" height={180} rounded="$4" />
              </YStack>
            ) : !detail ? (
              <StateCard
                kind="empty"
                title={t('Select a data room')}
                detail={t('Choose a room from the sidebar or create a new one.')}
                dataSlot="dataroom-no-selection"
              />
            ) : (
              <>
                {/* Room header + tabs */}
                <XStack items="flex-start" justify="space-between" gap="$3" flexWrap="wrap">
                  <YStack gap="$1" flex={1} minW={200}>
                    <Text render="h2" fontSize="$5" fontWeight="600" color="$ink">
                      {detail.name}
                    </Text>
                    {detail.description ? (
                      <Text fontSize="$2" color="$soft">
                        {detail.description}
                      </Text>
                    ) : null}
                  </YStack>
                  <XStack gap="$1.5" flexWrap="wrap">
                    <Button
                      size="sm"
                      variant={activeTab === 'files' ? 'default' : 'outline'}
                      data-slot="dataroom-tab-files"
                      onClick={() => setActiveTab('files')}
                    >
                      <Folder size={13} aria-hidden />
                      {t('Files')} ({detail.documents.length})
                    </Button>
                    <Button
                      size="sm"
                      variant={activeTab === 'links' ? 'default' : 'outline'}
                      data-slot="dataroom-tab-links"
                      onClick={() => setActiveTab('links')}
                    >
                      <Link2 size={13} aria-hidden />
                      {t('Share Links')} ({links.length})
                    </Button>
                    {previewLinkId ? (
                      <Button
                        size="sm"
                        variant={activeTab === 'preview' ? 'default' : 'outline'}
                        data-slot="dataroom-tab-preview"
                        onClick={() => setActiveTab('preview')}
                      >
                        <Eye size={13} aria-hidden />
                        {t('Link Preview')}
                      </Button>
                    ) : null}
                  </XStack>
                </XStack>

                {/* Google Shared Drive Sync Banner */}
                <YStack
                  data-slot="dataroom-drive-banner"
                  p="$3.5"
                  rounded="$4"
                  bg="$panel"
                  borderWidth={1}
                  borderColor="$edge"
                  gap="$2.5"
                >
                  <XStack items="center" justify="space-between" gap="$3" flexWrap="wrap">
                    <XStack items="center" gap="$2.5" flex={1} minW={220}>
                      <YStack
                        width={36}
                        height={36}
                        rounded="$3"
                        bg="$sunken"
                        borderWidth={1}
                        borderColor="$edge"
                        items="center"
                        justify="center"
                        shrink={0}
                      >
                        <HardDrive size={17} color="var(--foreground)" aria-hidden />
                      </YStack>
                      <YStack gap="$0.5" flex={1} minW={0}>
                        <XStack items="center" gap="$2" flexWrap="wrap">
                          <Text fontSize="$3" fontWeight="600" color="$ink">
                            {t('Google Shared Drive')}
                          </Text>
                          {drive?.linked ? (
                            <XStack
                              data-slot="dataroom-drive-badge"
                              items="center"
                              gap="$1"
                              px="$2"
                              py="$0.5"
                              rounded="$2"
                              bg="$raised"
                              borderWidth={1}
                              borderColor="$edge"
                            >
                              <Cloud size={11} color="var(--foreground)" aria-hidden />
                              <Text fontSize="$1" fontWeight="500" color="$ink">
                                {drive.driveName || drive.folderName || (drive.sharedDrive ? t('Shared Drive Linked') : t('Drive Folder Linked'))}
                              </Text>
                            </XStack>
                          ) : (
                            <XStack px="$2" py="$0.5" rounded="$2" bg="$sunken">
                              <Text fontSize="$1" color="$faint">
                                {t('Not linked')}
                              </Text>
                            </XStack>
                          )}
                        </XStack>
                        <Text fontSize="$1" color="$soft">
                          {drive?.linked
                            ? syncedStamp
                              ? t('Last synced {when}', { when: formatStamp(syncedStamp, locale) })
                              : t('Connected for two-way folder & document sync.')
                            : t('Provision a dedicated Google Shared Drive and mirror folders & files automatically.')}
                        </Text>
                      </YStack>
                    </XStack>

                    <XStack items="center" gap="$2" flexWrap="wrap">
                      {!drive?.linked ? (
                        <Button
                          size="sm"
                          data-slot="dataroom-drive-link-btn"
                          disabled={linkingDrive}
                          onClick={() => void handleLinkSharedDrive()}
                        >
                          <HardDrive size={13} aria-hidden />
                          {linkingDrive ? t('Linking…') : t('Create & Link Shared Drive')}
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            data-slot="dataroom-drive-sync-btn"
                            disabled={syncingDrive}
                            onClick={() => void handleSyncDrive()}
                          >
                            <RefreshCw size={13} aria-hidden />
                            {syncingDrive ? t('Syncing…') : t('Sync Drive Now')}
                          </Button>
                          {drive.folderUrl ? (
                            <Button
                              size="sm"
                              variant="outline"
                              data-slot="dataroom-drive-open-btn"
                              onClick={() => openExternal(drive.folderUrl)}
                            >
                              <ExternalLink size={13} aria-hidden />
                              {t('Open in Drive')}
                            </Button>
                          ) : null}
                        </>
                      )}
                    </XStack>
                  </XStack>

                  {drive?.linked && (syncPulled !== undefined || syncUpdated !== undefined || syncPushed !== undefined) ? (
                    <XStack
                      data-slot="dataroom-drive-sync-counts"
                      items="center"
                      gap="$3"
                      flexWrap="wrap"
                      pt="$1"
                      borderTopWidth={1}
                      borderColor="$edge"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {t('Pulled')}: {syncPulled ?? 0}
                      </Text>
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {t('Updated')}: {syncUpdated ?? 0}
                      </Text>
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        {t('Pushed')}: {syncPushed ?? 0}
                      </Text>
                    </XStack>
                  ) : null}
                </YStack>

                {/* Tab: Files & Hierarchical Folder Tree */}
                {activeTab === 'files' ? (
                  <YStack gap="$3" data-slot="dataroom-files-view">
                    <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                      {/* Breadcrumbs */}
                      <XStack data-slot="dataroom-breadcrumbs" items="center" gap="$1" flexWrap="wrap">
                        <Box
                          render="button"
                          {...({ type: 'button' } as object)}
                          data-slot="dataroom-breadcrumb-root"
                          onClick={() => setSelectedFolderPath('')}
                          px="$2"
                          py="$1"
                          rounded="$2"
                          bg={selectedFolderPath === '' ? '$raised' : 'transparent'}
                          hoverStyle={{ bg: '$hover' }}
                          cursor="pointer"
                          focusVisibleStyle={FOCUS_RING}
                        >
                          <Text fontSize="$2" fontWeight="500" color="$ink">
                            {t('All Files')}
                          </Text>
                        </Box>
                        {breadcrumbs.map((crumb) => (
                          <XStack key={crumb.path} items="center" gap="$1">
                            <ChevronRight size={12} color="var(--muted-foreground)" aria-hidden />
                            <Box
                              render="button"
                              {...({ type: 'button' } as object)}
                              onClick={() => setSelectedFolderPath(crumb.path)}
                              px="$2"
                              py="$1"
                              rounded="$2"
                              bg={selectedFolderPath === crumb.path ? '$raised' : 'transparent'}
                              hoverStyle={{ bg: '$hover' }}
                              cursor="pointer"
                              focusVisibleStyle={FOCUS_RING}
                            >
                              <Text fontSize="$2" fontWeight="500" color="$ink">
                                {crumb.label}
                              </Text>
                            </Box>
                          </XStack>
                        ))}
                      </XStack>

                      <Button
                        size="sm"
                        variant="outline"
                        data-slot="dataroom-add-doc-btn"
                        onClick={() => setAddingDoc((prev) => !prev)}
                      >
                        <Plus size={13} aria-hidden />
                        {t('Add Document')}
                      </Button>
                    </XStack>

                    {addingDoc ? (
                      <YStack
                        data-slot="dataroom-add-doc-form"
                        p="$3"
                        rounded="$3"
                        bg="$sunken"
                        borderWidth={1}
                        borderColor="$edge"
                        gap="$2.5"
                      >
                        <Text fontSize="$2" fontWeight="600" color="$ink">
                          {t('Add Document to Room')}
                        </Text>
                        <XStack gap="$2" flexWrap="wrap">
                          <Input
                            aria-label={t('Document name')}
                            placeholder={t('Executive_Deck_Q4.pdf')}
                            value={docName}
                            onChangeText={setDocName}
                            flex={1}
                            minW={180}
                            fontSize="$2"
                          />
                          <Input
                            aria-label={t('Folder path')}
                            placeholder={selectedFolderPath || t('00_Executive_Deck')}
                            value={docFolderPath}
                            onChangeText={setDocFolderPath}
                            flex={1}
                            minW={180}
                            fontSize="$2"
                          />
                        </XStack>
                        <XStack gap="$2" justify="flex-end">
                          <Button size="sm" variant="ghost" onClick={() => setAddingDoc(false)}>
                            {t('Cancel')}
                          </Button>
                          <Button
                            size="sm"
                            data-slot="dataroom-add-doc-submit"
                            disabled={!docName.trim() || submittingDoc}
                            onClick={() => void handleAddDocument()}
                          >
                            {submittingDoc ? t('Adding…') : t('Add Document')}
                          </Button>
                        </XStack>
                      </YStack>
                    ) : null}

                    {/* Responsive split: Folder tree + file list */}
                    <XStack
                      flexDirection="column"
                      $lg={{ flexDirection: 'row', items: 'flex-start' }}
                      gap="$3"
                    >
                      {/* Folder Tree Card */}
                      <YStack
                        data-slot="dataroom-folder-tree"
                        width="100%"
                        $lg={{ width: 256, shrink: 0 }}
                        p="$2.5"
                        rounded="$4"
                        bg="$panel"
                        borderWidth={1}
                        borderColor="$edge"
                        gap="$1"
                      >
                        <Text fontSize="$1" fontWeight="600" color="$faint" px="$2" py="$1">
                          {t('FOLDERS')}
                        </Text>
                        <Box
                          render="button"
                          {...({ type: 'button', 'aria-current': selectedFolderPath === '' ? 'true' : undefined } as object)}
                          data-slot="dataroom-folder-root"
                          onClick={() => setSelectedFolderPath('')}
                          px="$2"
                          py="$1.5"
                          rounded="$2"
                          bg={selectedFolderPath === '' ? '$raised' : 'transparent'}
                          hoverStyle={{ bg: selectedFolderPath === '' ? '$raised' : '$hover' }}
                          cursor="pointer"
                          focusVisibleStyle={FOCUS_RING}
                        >
                          <XStack items="center" justify="space-between" gap="$2">
                            <XStack items="center" gap="$1.5">
                              <FolderOpen size={14} color="var(--foreground)" aria-hidden />
                              <Text fontSize="$2" fontWeight={selectedFolderPath === '' ? '600' : '400'} color="$ink">
                                {t('Root')}
                              </Text>
                            </XStack>
                            <Text fontSize="$1" fontFamily="$mono" color="$faint">
                              {countTreeDocuments(folderTree)}
                            </Text>
                          </XStack>
                        </Box>
                        {folderTree.folders.map((node) => (
                          <FolderTreeItem
                            key={node.path}
                            node={node}
                            depth={0}
                            selectedPath={selectedFolderPath}
                            expanded={expandedFolders}
                            onToggle={toggleFolder}
                            onSelect={setSelectedFolderPath}
                          />
                        ))}
                      </YStack>

                      {/* Current Folder Contents */}
                      <YStack flex={1} minW={0} gap="$3">
                        <YStack
                          data-slot="dataroom-file-list"
                          rounded="$4"
                          bg="$panel"
                          borderWidth={1}
                          borderColor="$edge"
                          overflow="hidden"
                        >
                          {currentFolderNode.folders.length === 0 && currentFolderNode.documents.length === 0 ? (
                            <StateCard
                              kind="empty"
                              title={t('This folder is empty')}
                              detail={t('Add a document or sync from Google Shared Drive to populate this folder.')}
                              dataSlot="dataroom-folder-empty"
                            />
                          ) : (
                            <>
                              {currentFolderNode.folders.map((sub, idx) => (
                                <Box
                                  key={sub.path}
                                  render="button"
                                  {...({ type: 'button' } as object)}
                                  data-slot="dataroom-subfolder-row"
                                  data-folder-path={sub.path}
                                  onClick={() => {
                                    setSelectedFolderPath(sub.path)
                                    setExpandedFolders((prev) => new Set([...prev, sub.path]))
                                  }}
                                  px="$3.5"
                                  py="$2.5"
                                  borderBottomWidth={
                                    idx === currentFolderNode.folders.length - 1 && currentFolderNode.documents.length === 0 ? 0 : 1
                                  }
                                  borderColor="$edge"
                                  bg="transparent"
                                  hoverStyle={{ bg: '$hover' }}
                                  cursor="pointer"
                                  focusVisibleStyle={FOCUS_RING}
                                >
                                  <XStack items="center" justify="space-between" gap="$2">
                                    <XStack items="center" gap="$2" flex={1} minW={0}>
                                      <Folder size={15} color="var(--foreground)" aria-hidden />
                                      <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                                        {sub.name}/
                                      </Text>
                                    </XStack>
                                    <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                      {countTreeDocuments(sub)} {t('files')}
                                    </Text>
                                  </XStack>
                                </Box>
                              ))}

                              {currentFolderNode.documents.map((doc, idx) => {
                                const isDocSelected = doc.id === selectedDocId
                                return (
                                  <Box
                                    key={doc.id}
                                    render="button"
                                    {...({ type: 'button' } as object)}
                                    data-slot="dataroom-file-row"
                                    data-doc-id={doc.id}
                                    onClick={() => setSelectedDocId(doc.id)}
                                    px="$3.5"
                                    py="$2.5"
                                    borderBottomWidth={idx === currentFolderNode.documents.length - 1 ? 0 : 1}
                                    borderColor="$edge"
                                    bg={isDocSelected ? '$raised' : 'transparent'}
                                    hoverStyle={{ bg: isDocSelected ? '$raised' : '$hover' }}
                                    cursor="pointer"
                                    focusVisibleStyle={FOCUS_RING}
                                  >
                                    <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                                      <XStack items="center" gap="$2" flex={1} minW={160}>
                                        <FileText size={15} color="var(--muted-foreground)" aria-hidden />
                                        <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1}>
                                          {doc.name}
                                        </Text>
                                      </XStack>
                                      <XStack items="center" gap="$2" shrink={0}>
                                        {doc.driveSynced ? (
                                          <XStack
                                            data-slot="dataroom-file-drive-badge"
                                            items="center"
                                            gap="$1"
                                            px="$1.5"
                                            py="$0.5"
                                            rounded="$2"
                                            bg="$sunken"
                                          >
                                            <Cloud size={11} color="var(--muted-foreground)" aria-hidden />
                                            <Text fontSize="$1" color="$soft">
                                              {t('Drive synced')}
                                            </Text>
                                          </XStack>
                                        ) : null}
                                        {doc.pageCount ? (
                                          <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                            {doc.pageCount}p
                                          </Text>
                                        ) : null}
                                        <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                          {formatBytes(doc.sizeBytes)}
                                        </Text>
                                      </XStack>
                                    </XStack>
                                  </Box>
                                )
                              })}
                            </>
                          )}
                        </YStack>

                        {/* Selected Document Inspector */}
                        {selectedDoc ? (
                          <YStack
                            data-slot="dataroom-doc-inspector"
                            p="$3.5"
                            rounded="$4"
                            bg="$panel"
                            borderWidth={1}
                            borderColor="$edge"
                            gap="$2"
                          >
                            <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                              <Text fontSize="$3" fontWeight="600" color="$ink">
                                {selectedDoc.name}
                              </Text>
                              <XStack gap="$2" flexWrap="wrap">
                                <Button
                                  size="sm"
                                  data-slot="dataroom-doc-open-preview-btn"
                                  onClick={() =>
                                    setPreviewDoc({
                                      doc: selectedDoc,
                                      enableWatermark: true,
                                      allowDownload: selectedDoc.allowDownload !== false,
                                      viewerEmail: 'owner@hanzo.ai',
                                    })
                                  }
                                >
                                  <Eye size={13} aria-hidden />
                                  {t('Preview PDF')}
                                </Button>
                                {selectedDoc.downloadUrl && selectedDoc.allowDownload !== false ? (
                                  <Button size="sm" variant="outline" onClick={() => openExternal(selectedDoc.downloadUrl)}>
                                    <Download size={13} aria-hidden />
                                    {t('Download')}
                                  </Button>
                                ) : null}
                                {selectedDoc.driveUrl ? (
                                  <Button size="sm" variant="outline" onClick={() => openExternal(selectedDoc.driveUrl)}>
                                    <ExternalLink size={13} aria-hidden />
                                    {t('Drive')}
                                  </Button>
                                ) : null}
                              </XStack>
                            </XStack>
                            <XStack gap="$3" flexWrap="wrap">
                              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                {t('Path')}: /{selectedDoc.folderPath || 'root'}
                              </Text>
                              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                {t('Size')}: {formatBytes(selectedDoc.sizeBytes)}
                              </Text>
                              {selectedDoc.pageCount ? (
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {t('Pages')}: {selectedDoc.pageCount}
                                </Text>
                              ) : null}
                              {selectedDoc.driveSynced ? (
                                <Text fontSize="$1" fontFamily="$mono" color="$soft">
                                  {t('Source')}: Google Shared Drive
                                </Text>
                              ) : null}
                            </XStack>
                          </YStack>
                        ) : null}
                      </YStack>
                    </XStack>
                  </YStack>
                ) : null}

                {/* Tab: Share Links Manager */}
                {activeTab === 'links' ? (
                  <YStack gap="$3" data-slot="dataroom-links-view">
                    <XStack items="center" justify="space-between" gap="$2">
                      <Text fontSize="$3" fontWeight="600" color="$ink">
                        {t('Gated Share Links')}
                      </Text>
                      <Button
                        size="sm"
                        data-slot="dataroom-new-link-btn"
                        onClick={() => setCreatingLink((prev) => !prev)}
                      >
                        <Plus size={13} aria-hidden />
                        {t('Create Share Link')}
                      </Button>
                    </XStack>

                    {creatingLink ? (
                      <YStack
                        data-slot="dataroom-create-link-form"
                        p="$3.5"
                        rounded="$4"
                        bg="$sunken"
                        borderWidth={1}
                        borderColor="$edge"
                        gap="$3"
                      >
                        <Input
                          aria-label={t('Link name')}
                          placeholder={t('Series A Lead Investors')}
                          value={linkName}
                          onChangeText={setLinkName}
                          fontSize="$2"
                        />
                        <Input
                          aria-label={t('Passcode (optional)')}
                          placeholder={t('Optional passcode')}
                          value={linkPassword}
                          onChangeText={setLinkPassword}
                          fontSize="$2"
                        />
                        <XStack items="center" justify="space-between" gap="$2">
                          <Text fontSize="$2" color="$ink">
                            {t('Require visitor email')}
                          </Text>
                          <Switch
                            checked={linkEmailRequired}
                            onCheckedChange={setLinkEmailRequired}
                            size="sm"
                            aria-label={t('Require visitor email')}
                          />
                        </XStack>
                        <XStack items="center" justify="space-between" gap="$2">
                          <Text fontSize="$2" color="$ink">
                            {t('Allow file downloads')}
                          </Text>
                          <Switch
                            checked={linkAllowDownload}
                            onCheckedChange={setLinkAllowDownload}
                            size="sm"
                            aria-label={t('Allow file downloads')}
                          />
                        </XStack>
                        <XStack items="center" justify="space-between" gap="$2">
                          <Text fontSize="$2" color="$ink">
                            {t('Dynamic viewer watermark')}
                          </Text>
                          <Switch
                            checked={linkEnableWatermark}
                            onCheckedChange={setLinkEnableWatermark}
                            size="sm"
                            aria-label={t('Dynamic viewer watermark')}
                            data-slot="dataroom-link-watermark-toggle"
                          />
                        </XStack>
                        <XStack gap="$2" justify="flex-end">
                          <Button size="sm" variant="ghost" onClick={() => setCreatingLink(false)}>
                            {t('Cancel')}
                          </Button>
                          <Button
                            size="sm"
                            data-slot="dataroom-create-link-submit"
                            disabled={submittingLink}
                            onClick={() => void handleCreateLink()}
                          >
                            {submittingLink ? t('Creating…') : t('Create Link')}
                          </Button>
                        </XStack>
                      </YStack>
                    ) : null}

                    {links.length === 0 ? (
                      <StateCard
                        kind="empty"
                        title={t('No share links yet')}
                        detail={t('Create a gated link to share this data room with investors or partners.')}
                        actionLabel={t('Create Share Link')}
                        onAction={() => setCreatingLink(true)}
                        dataSlot="dataroom-links-empty"
                      />
                    ) : (
                      <YStack gap="$2">
                        {links.map((link) => (
                          <YStack
                            key={link.id}
                            data-slot="dataroom-link-row"
                            data-link-id={link.id}
                            p="$3.5"
                            rounded="$4"
                            bg="$panel"
                            borderWidth={1}
                            borderColor="$edge"
                            gap="$2"
                          >
                            <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                              <YStack gap="$0.5" flex={1} minW={160}>
                                <Text fontSize="$3" fontWeight="600" color="$ink">
                                  {link.name || link.id}
                                </Text>
                                <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                  {link.url || `/v1/dataroom/view/${link.id}`}
                                </Text>
                              </YStack>
                              <XStack items="center" gap="$2">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  data-slot="dataroom-link-copy"
                                  onClick={() => copyLinkUrl(link)}
                                >
                                  <Copy size={12} aria-hidden />
                                  {t('Copy')}
                                </Button>
                                <Button
                                  size="sm"
                                  data-slot="dataroom-link-preview-btn"
                                  onClick={() => void openLinkPreview(link.id)}
                                >
                                  <Eye size={12} aria-hidden />
                                  {t('Preview')}
                                </Button>
                              </XStack>
                            </XStack>
                            <XStack items="center" gap="$2" flexWrap="wrap">
                              {link.emailRequired ? (
                                <XStack px="$2" py="$0.5" rounded="$2" bg="$sunken">
                                  <Text fontSize="$1" color="$soft">
                                    {t('Email required')}
                                  </Text>
                                </XStack>
                              ) : null}
                              {link.passwordProtected ? (
                                <XStack items="center" gap="$1" px="$2" py="$0.5" rounded="$2" bg="$sunken">
                                  <Lock size={10} color="var(--muted-foreground)" aria-hidden />
                                  <Text fontSize="$1" color="$soft">
                                    {t('Passcode')}
                                  </Text>
                                </XStack>
                              ) : null}
                              <XStack px="$2" py="$0.5" rounded="$2" bg="$sunken">
                                <Text fontSize="$1" color="$soft">
                                  {link.allowDownload ? t('Downloads enabled') : t('View only')}
                                </Text>
                              </XStack>
                              {link.enableWatermark ? (
                                <XStack px="$2" py="$0.5" rounded="$2" bg="$raised">
                                  <Text fontSize="$1" color="$ink">
                                    {t('Watermarked')}
                                  </Text>
                                </XStack>
                              ) : null}
                              <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                {link.viewCount} {t('views')}
                              </Text>
                            </XStack>
                          </YStack>
                        ))}
                      </YStack>
                    )}
                  </YStack>
                ) : null}

                {/* Tab: Native Link Preview Mode */}
                {activeTab === 'preview' ? (
                  <YStack data-slot="dataroom-link-preview" gap="$3">
                    <XStack items="center" justify="space-between" gap="$2">
                      <Button size="sm" variant="ghost" onClick={() => setActiveTab('links')}>
                        <ArrowLeft size={13} aria-hidden />
                        {t('Back to Links')}
                      </Button>
                      <XStack items="center" gap="$1.5" px="$2" py="$1" rounded="$2" bg="$sunken">
                        <ShieldCheck size={13} color="var(--foreground)" aria-hidden />
                        <Text fontSize="$1" color="$soft">
                          {t('Visitor Preview')}
                        </Text>
                      </XStack>
                    </XStack>

                    {previewLoading ? (
                      <YStack gap="$2.5" role="status" aria-busy={true}>
                        <Skeleton layout="block" width="50%" height={22} rounded="$2" />
                        <Skeleton layout="block" width="100%" height={120} rounded="$4" />
                      </YStack>
                    ) : previewError ? (
                      <StateCard
                        kind="error"
                        title={t('Could not load share preview')}
                        detail={previewError}
                        actionLabel={t('Retry')}
                        onAction={() => previewLinkId && void openLinkPreview(previewLinkId)}
                        dataSlot="dataroom-preview-error"
                      />
                    ) : previewData?.requiresAuth ? (
                      <YStack
                        data-slot="dataroom-preview-gate"
                        p="$4"
                        rounded="$4"
                        bg="$panel"
                        borderWidth={1}
                        borderColor="$edge"
                        gap="$3"
                        maxW={420}
                      >
                        <XStack items="center" gap="$2">
                          <Lock size={16} color="var(--foreground)" aria-hidden />
                          <Text fontSize="$3" fontWeight="600" color="$ink">
                            {t('Verify access to view data room')}
                          </Text>
                        </XStack>
                        {previewData.emailRequired ? (
                          <Input
                            aria-label={t('Visitor email')}
                            placeholder="investor@fund.com"
                            value={previewEmail}
                            onChangeText={setPreviewEmail}
                            fontSize="$2"
                          />
                        ) : null}
                        {previewData.passwordRequired ? (
                          <Input
                            aria-label={t('Link passcode')}
                            placeholder={t('Enter passcode')}
                            value={previewPassword}
                            onChangeText={setPreviewPassword}
                            fontSize="$2"
                          />
                        ) : null}
                        <Button
                          size="sm"
                          data-slot="dataroom-preview-unlock-btn"
                          disabled={authenticatingPreview}
                          onClick={() => void handleAuthenticatePreview()}
                        >
                          {authenticatingPreview ? t('Verifying…') : t('Unlock Data Room')}
                        </Button>
                      </YStack>
                    ) : previewData ? (
                      <YStack
                        data-slot="dataroom-preview-content"
                        p="$4"
                        rounded="$4"
                        bg="$panel"
                        borderWidth={1}
                        borderColor="$edge"
                        gap="$3"
                      >
                        <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                          <Text fontSize="$4" fontWeight="600" color="$ink">
                            {previewData.dataroom?.name ?? detail.name}
                          </Text>
                          <Text fontSize="$1" color="$soft">
                            {previewData.allowDownload ? t('Downloads allowed') : t('View only')}
                          </Text>
                        </XStack>
                        <Separator />
                        {previewData.documents.length === 0 ? (
                          <Text fontSize="$2" color="$soft">
                            {t('No documents published on this share link.')}
                          </Text>
                        ) : (
                          previewData.documents.map((doc) => (
                            <XStack key={doc.id} items="center" justify="space-between" gap="$2" py="$1" flexWrap="wrap">
                              <XStack items="center" gap="$2" flex={1} minW={0}>
                                <FileText size={14} color="var(--muted-foreground)" aria-hidden />
                                <Text fontSize="$2" color="$ink" numberOfLines={1}>
                                  {doc.folderPath ? `${doc.folderPath}/${doc.name}` : doc.name}
                                </Text>
                              </XStack>
                              <XStack items="center" gap="$2">
                                <Text fontSize="$1" fontFamily="$mono" color="$faint">
                                  {formatBytes(doc.sizeBytes)}
                                </Text>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  data-slot={`dataroom-preview-open-doc-${doc.id}`}
                                  onClick={() =>
                                    setPreviewDoc({
                                      doc,
                                      enableWatermark: previewData.enableWatermark,
                                      allowDownload: previewData.allowDownload,
                                      viewerEmail: previewEmail.trim() || previewData.viewerEmail || 'visitor@investor.vc',
                                      linkId: previewData.linkId,
                                    })
                                  }
                                >
                                  <Eye size={12} aria-hidden />
                                  {t('Open')}
                                </Button>
                              </XStack>
                            </XStack>
                          ))
                        )}
                      </YStack>
                    ) : null}
                  </YStack>
                ) : null}

                {/* Inline Watermarked Document Preview Drawer */}
                {previewDoc ? (
                  <DocumentPreview
                    document={previewDoc.doc}
                    viewerEmail={previewDoc.viewerEmail}
                    enableWatermark={previewDoc.enableWatermark}
                    allowDownload={previewDoc.allowDownload}
                    linkId={previewDoc.linkId}
                    onDownload={(d) => openExternal(d.downloadUrl)}
                    onDwellEvent={handleDwellEvent}
                    onClose={() => setPreviewDoc(null)}
                  />
                ) : null}
              </>
            )}
          </YStack>
        </XStack>
      )}
    </YStack>
  )
}

export default Dataroom
