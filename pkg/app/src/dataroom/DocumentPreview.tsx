'use client'

/**
 * Hanzo Dataroom In-Browser Document Preview Drawer with Dynamic Per-Viewer
 * Diagonal Watermark Overlay, Download Gating, Page Navigation, and Dwell-Time Telemetry.
 *
 * 100% clean-room Apache-2.0/MIT built exclusively on `@hanzo/gui` + `@hanzo/ui`
 * + `@hanzo/design` tokens (zero inline styles, zero raw colors).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Box, Button, Separator, Text, XStack, YStack } from '@hanzo/ui'
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react'
import type { DataroomDocument, DocumentDwellEvent } from './api'
import { formatBytes } from './tree'

const WATERMARK_ROWS = [0, 1, 2, 3] as const

export interface DocumentPreviewProps {
  document: DataroomDocument
  viewerEmail?: string
  enableWatermark: boolean
  allowDownload: boolean
  linkId?: string
  onDownload?: (doc: DataroomDocument) => void
  onDwellEvent?: (event: DocumentDwellEvent) => void
  onClose: () => void
}

function formatDwell(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function buildWatermarkStamp(viewerEmail?: string, nowIso?: string): string {
  const identity = viewerEmail?.trim() || 'Authorized Viewer'
  const stamp = (nowIso ?? new Date().toISOString()).replace('T', ' ').slice(0, 16) + ' UTC'
  return `${identity} · ${stamp} · CONFIDENTIAL — DO NOT DISTRIBUTE`
}

export function DocumentPreview({
  document: doc,
  viewerEmail,
  enableWatermark,
  allowDownload,
  linkId,
  onDownload,
  onDwellEvent,
  onClose,
}: DocumentPreviewProps) {
  const { t } = useI18n()
  const totalPages = Math.max(1, doc.pageCount ?? 1)
  const [page, setPage] = useState(1)
  const [dwellSeconds, setDwellSeconds] = useState(0)
  const pageStartRef = useRef<number>(Date.now())
  const pageRef = useRef<number>(1)
  const [openedAtIso] = useState(() => new Date().toISOString())

  // Reset page when document changes
  useEffect(() => {
    setPage(1)
    pageRef.current = 1
    pageStartRef.current = Date.now()
    setDwellSeconds(0)
  }, [doc.id])

  // Dwell-time clock + telemetry emission on page transition / unmount
  useEffect(() => {
    pageStartRef.current = Date.now()
    pageRef.current = page
    const timer = setInterval(() => {
      setDwellSeconds((s) => s + 1)
    }, 1000)

    return () => {
      clearInterval(timer)
      const durationMs = Math.max(0, Date.now() - pageStartRef.current)
      if (onDwellEvent && durationMs > 0) {
        onDwellEvent({
          documentId: doc.id,
          linkId,
          page: pageRef.current,
          durationMs,
          viewerEmail,
        })
      }
    }
  }, [doc.id, linkId, onDwellEvent, page, viewerEmail])

  const watermarkText = useMemo(
    () => buildWatermarkStamp(viewerEmail, openedAtIso),
    [openedAtIso, viewerEmail],
  )

  const [blobPdfUrl, setBlobPdfUrl] = useState<string | undefined>(undefined)

  useEffect(() => {
    const directUrl = doc.previewUrl || doc.downloadUrl
    if (directUrl || !doc.pdfBase64) {
      setBlobPdfUrl(undefined)
      return
    }
    const cleaned = doc.pdfBase64.replace(/^data:application\/pdf;base64,/i, '').trim()
    if (!cleaned) {
      setBlobPdfUrl(undefined)
      return
    }
    if (
      typeof atob === 'function' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      try {
        const bin = atob(cleaned)
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        setBlobPdfUrl(url)
        return () => {
          URL.revokeObjectURL?.(url)
        }
      } catch {
        // Fall through to data URI
      }
    }
    setBlobPdfUrl(`data:application/pdf;base64,${cleaned}`)
    return undefined
  }, [doc.downloadUrl, doc.pdfBase64, doc.previewUrl])

  const pagePdfUrl = useMemo(() => {
    const baseUrl = doc.previewUrl || doc.downloadUrl || blobPdfUrl
    if (!baseUrl) return undefined
    if (baseUrl.startsWith('data:')) return baseUrl
    const sep = baseUrl.includes('#') ? '&' : '#'
    const suffix = allowDownload ? `page=${page}` : `page=${page}&toolbar=0&navpanes=0`
    return `${baseUrl}${sep}${suffix}`
  }, [allowDownload, blobPdfUrl, doc.downloadUrl, doc.previewUrl, page])

  return (
    <YStack
      data-slot="dataroom-doc-preview"
      data-doc-id={doc.id}
      data-watermarked={enableWatermark ? 'true' : 'false'}
      data-allow-download={allowDownload ? 'true' : 'false'}
      data-has-pdf={pagePdfUrl ? 'true' : 'false'}
      p="$4"
      rounded="$4"
      bg="$panel"
      borderWidth={1}
      borderColor="var(--border-strong)"
      gap="$3"
    >
      {/* Preview Drawer Header */}
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$2" flex={1} minW={180}>
          <FileText size={16} color="var(--foreground)" aria-hidden />
          <YStack minW={0} flex={1}>
            <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1}>
              {doc.name}
            </Text>
            <Text fontSize="$1" fontFamily="$mono" color="$faint" numberOfLines={1}>
              /{doc.folderPath || 'root'} · {formatBytes(doc.sizeBytes)}
            </Text>
          </YStack>
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <XStack items="center" gap="$1" px="$2" py="$1" rounded="$2" bg="$sunken">
            <Clock size={12} color="var(--muted-foreground)" aria-hidden />
            <Text fontSize="$1" fontFamily="$mono" color="$soft" data-slot="dataroom-preview-dwell">
              {formatDwell(dwellSeconds)}
            </Text>
          </XStack>

          {enableWatermark ? (
            <XStack
              data-slot="dataroom-preview-watermark-badge"
              items="center"
              gap="$1"
              px="$2"
              py="$1"
              rounded="$2"
              bg="$raised"
              borderWidth={1}
              borderColor="$edge"
            >
              <ShieldCheck size={12} color="var(--foreground)" aria-hidden />
              <Text fontSize="$1" color="$ink">
                {t('Watermarked')}
              </Text>
            </XStack>
          ) : null}

          {allowDownload ? (
            <Button
              size="sm"
              variant="outline"
              data-slot="dataroom-preview-download-btn"
              disabled={!doc.downloadUrl}
              onClick={() => {
                if (allowDownload) onDownload?.(doc)
              }}
            >
              <Download size={13} aria-hidden />
              {t('Download')}
            </Button>
          ) : (
            <XStack
              data-slot="dataroom-preview-download-locked"
              items="center"
              gap="$1"
              px="$2"
              py="$1"
              rounded="$2"
              bg="$sunken"
              borderWidth={1}
              borderColor="$edge"
            >
              <Lock size={12} color="var(--muted-foreground)" aria-hidden />
              <Text fontSize="$1" color="$soft">
                {t('Downloads disabled')}
              </Text>
            </XStack>
          )}

          <Button
            size="sm"
            variant="ghost"
            aria-label={t('Close preview')}
            data-slot="dataroom-preview-close-btn"
            onClick={onClose}
          >
            <X size={14} aria-hidden />
          </Button>
        </XStack>
      </XStack>

      <Separator />

      {/* Page Navigation Bar */}
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$1.5">
          <Button
            size="sm"
            variant="outline"
            aria-label={t('Previous page')}
            data-slot="dataroom-preview-prev-page"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={13} aria-hidden />
          </Button>
          <Text fontSize="$2" fontFamily="$mono" color="$ink" px="$2" data-slot="dataroom-preview-page-indicator">
            {t('Page {page} of {total}', { page: String(page), total: String(totalPages) })}
          </Text>
          <Button
            size="sm"
            variant="outline"
            aria-label={t('Next page')}
            data-slot="dataroom-preview-next-page"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            <ChevronRight size={13} aria-hidden />
          </Button>
        </XStack>

        {viewerEmail ? (
          <Text fontSize="$1" fontFamily="$mono" color="$soft">
            {t('Viewer')}: {viewerEmail}
          </Text>
        ) : null}
      </XStack>

      {/* PDF Viewport + Diagonal Dynamic Watermark Overlay */}
      <YStack
        data-slot="dataroom-preview-stage"
        position="relative"
        width="100%"
        minH={380}
        rounded="$3"
        bg="$sunken"
        borderWidth={1}
        borderColor="$edge"
        overflow="hidden"
        p="$5"
        gap="$3"
        {...(!allowDownload
          ? ({ onContextMenu: (e: React.MouseEvent) => e.preventDefault() } as object)
          : {})}
      >
        {pagePdfUrl ? (
          <Box
            render="object"
            data-slot="dataroom-preview-pdf-embed"
            {...({ data: pagePdfUrl, type: 'application/pdf', 'aria-label': doc.name } as object)}
            position="absolute"
            t={0}
            l={0}
            r={0}
            b={0}
            width="100%"
            height="100%"
          />
        ) : (
          <YStack gap="$2.5" maxW={620}>
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {doc.name}
            </Text>
            <Text fontSize="$2" color="$soft">
              {t('Secure Data Room Viewer · Page {page} of {total}', {
                page: String(page),
                total: String(totalPages),
              })}
            </Text>
            <Separator />
            <Text fontSize="$2" color="$soft">
              {allowDownload
                ? t('Protected viewer active. Document downloads are permitted for this session.')
                : t('View-only protection active. Copying and direct file downloads are disabled by room policy.')}
            </Text>
          </YStack>
        )}

        {/* Dynamic Diagonal Per-Viewer Watermark Overlay */}
        {enableWatermark ? (
          <YStack
            data-slot="dataroom-watermark-overlay"
            position="absolute"
            t={0}
            l={0}
            r={0}
            b={0}
            pointerEvents="none"
            overflow="hidden"
            justify="space-around"
            items="center"
            gap="$6"
            z="var(--z-raised)"
          >
            {WATERMARK_ROWS.map((row) => (
              <XStack
                key={row}
                rotate="-24deg"
                opacity={0.22}
                items="center"
                justify="center"
                gap="$6"
                width="140%"
              >
                <Text
                  fontSize="$2"
                  fontFamily="$mono"
                  fontWeight="600"
                  color="$ink"
                  numberOfLines={1}
                >
                  {watermarkText}
                </Text>
              </XStack>
            ))}
          </YStack>
        ) : null}
      </YStack>
    </YStack>
  )
}
