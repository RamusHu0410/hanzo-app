'use client'

/**
 * Hanzo eSign Interactive PDF Studio, Signature Pad, and Public Recipient Signer (HIP-1125).
 *
 * 100% clean-room Apache-2.0/MIT built exclusively on `@hanzo/gui` + `@hanzo/ui`
 * + `@hanzo/design` tokens (zero inline styles, zero raw colors, cross-platform safe).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Box, Button, Input, Progress, Separator, Skeleton, Text, XStack, YStack } from '@hanzo/ui'
import {
  ArrowLeft,
  Ban,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileText,
  PenTool,
  ShieldCheck,
  Type,
  Undo2,
  Upload,
} from 'lucide-react'
import { StateCard } from '../StateCard'
import { plainly } from '../failure'
import {
  completePublicSigning,
  getPublicSigningSession,
  rejectPublicSigning,
  submitPublicFieldValue,
  type CreateEsignFieldInput,
  type EsignDocument,
  type EsignField,
  type EsignFieldType,
  type EsignRecipient,
  type EsignRequestContext,
  type PublicSigningSession,
} from './api'

const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

export interface UploadedPdfPayload {
  fileName: string
  pdfBase64: string
  pageCount: number
  sizeBytes: number
  previewUrl?: string
}

const FIELD_DIMENSIONS: Record<EsignFieldType, { width: number; height: number; label: string }> = {
  SIGNATURE: { width: 24, height: 8, label: 'Signature' },
  INITIALS: { width: 12, height: 6, label: 'Initials' },
  DATE: { width: 18, height: 5, label: 'Date Signed' },
  TEXT: { width: 26, height: 6, label: 'Text' },
}

const FIELD_TYPES: readonly EsignFieldType[] = ['SIGNATURE', 'INITIALS', 'DATE', 'TEXT']

/** Estimate PDF page count from raw bytes without external dependencies. */
export function estimatePdfPageCount(bytes: Uint8Array): number {
  try {
    const text = new TextDecoder('latin1').decode(bytes)
    const matches = text.match(/\/Type\s*\/Page\b(?!s)/g)
    if (matches && matches.length > 0) return Math.min(200, matches.length)
  } catch {
    // ignore decode issues
  }
  return 1
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk)
    binary += String.fromCharCode(...slice)
  }
  return typeof btoa === 'function' ? btoa(binary) : ''
}

/** Cross-platform safe PDF file picker (uses browser file dialog on web; no-ops gracefully on native). */
export function pickPdfFile(): Promise<UploadedPdfPayload | null> {
  if (typeof document === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/pdf,.pdf'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        resolve(null)
        return
      }
      try {
        const buffer = await file.arrayBuffer()
        const bytes = new Uint8Array(buffer)
        const pdfBase64 = bytesToBase64(bytes)
        const pageCount = estimatePdfPageCount(bytes)
        const previewUrl =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(file)
            : undefined
        resolve({
          fileName: file.name,
          pdfBase64,
          pageCount,
          sizeBytes: file.size,
          previewUrl,
        })
      } catch {
        resolve(null)
      }
    }
    input.click()
  })
}

// ── Draw / Type Signature Pad ─────────────────────────────────────────────

interface StrokePoint {
  x: number
  y: number
}

export interface SignaturePadProps {
  initialName?: string
  modeLabel?: string
  onApply: (dataUrlOrText: string) => void
  onCancel?: () => void
}

function resolveCanvasInkColor(canvas: HTMLCanvasElement): string {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 'currentColor'
  }
  const computed = window.getComputedStyle(canvas).getPropertyValue('--foreground').trim()
  if (computed) return computed
  const color = window.getComputedStyle(canvas).color.trim()
  return color || 'currentColor'
}

function renderTypedSignaturePng(text: string, fontStyle: 'serif' | 'sans' | 'mono'): string {
  if (typeof document === 'undefined') return `typed:${text}`
  const canvas = document.createElement('canvas')
  canvas.width = 440
  canvas.height = 120
  const ctx = canvas.getContext?.('2d')
  if (!ctx) return `typed:${text}`
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const family =
    fontStyle === 'serif'
      ? 'italic 38px Georgia, serif'
      : fontStyle === 'mono'
        ? '600 28px monospace'
        : 'italic 34px system-ui, sans-serif'
  ctx.font = family
  ctx.fillStyle = resolveCanvasInkColor(canvas)
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 20, 62, 400)
  try {
    return canvas.toDataURL('image/png')
  } catch {
    return `typed:${text}`
  }
}

export function SignaturePad({ initialName = '', modeLabel, onApply, onCancel }: SignaturePadProps) {
  const { t } = useI18n()
  const [padMode, setPadMode] = useState<'draw' | 'type'>('draw')
  const [typedText, setTypedText] = useState(initialName)
  const [fontStyle, setFontStyle] = useState<'serif' | 'sans' | 'mono'>('serif')
  const [strokes, setStrokes] = useState<StrokePoint[][]>([])
  const drawingRef = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const setCanvasNode = useCallback((node: unknown) => {
    canvasRef.current = typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement ? node : null
  }, [])

  const redraw = useCallback((allStrokes: StrokePoint[][]) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext?.('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = resolveCanvasInkColor(canvas)
    for (const stroke of allStrokes) {
      if (stroke.length < 2) continue
      ctx.beginPath()
      ctx.moveTo(stroke[0]!.x, stroke[0]!.y)
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i]!.x, stroke[i]!.y)
      }
      ctx.stroke()
    }
  }, [])

  useEffect(() => {
    redraw(strokes)
  }, [redraw, strokes])

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const rect = canvas.getBoundingClientRect()
    const scaleX = rect.width > 0 ? canvas.width / rect.width : 1
    const scaleY = rect.height > 0 ? canvas.height / rect.height : 1
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = true
    const pt = pointFromEvent(e)
    setStrokes((prev) => [...prev, [pt, { x: pt.x + 0.5, y: pt.y + 0.5 }]])
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return
    const pt = pointFromEvent(e)
    setStrokes((prev) => {
      if (prev.length === 0) return [[pt]]
      const next = prev.slice(0, -1)
      next.push([...prev[prev.length - 1]!, pt])
      return next
    })
  }

  const handlePointerUp = () => {
    drawingRef.current = false
  }

  const handleApply = () => {
    if (padMode === 'type') {
      const cleaned = typedText.trim()
      if (!cleaned) return
      onApply(renderTypedSignaturePng(cleaned, fontStyle))
      return
    }
    const canvas = canvasRef.current
    if (strokes.length === 0) return
    try {
      const png = canvas?.toDataURL?.('image/png')
      onApply(png || 'data:image/png;base64,drawn')
    } catch {
      onApply('data:image/png;base64,drawn')
    }
  }

  const canApply = padMode === 'draw' ? strokes.length > 0 : typedText.trim().length > 0

  return (
    <YStack
      data-slot="esign-signature-pad"
      p="$3.5"
      rounded="$4"
      bg="$panel"
      borderWidth={1}
      borderColor="$edge"
      gap="$3"
    >
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <Text fontSize="$3" fontWeight="600" color="$ink">
          {modeLabel || t('Adopt Your Signature')}
        </Text>
        <XStack gap="$1.5">
          <Button
            size="sm"
            variant={padMode === 'draw' ? 'default' : 'outline'}
            data-slot="esign-pad-mode-draw"
            onClick={() => setPadMode('draw')}
          >
            <PenTool size={12} aria-hidden />
            {t('Draw')}
          </Button>
          <Button
            size="sm"
            variant={padMode === 'type' ? 'default' : 'outline'}
            data-slot="esign-pad-mode-type"
            onClick={() => setPadMode('type')}
          >
            <Type size={12} aria-hidden />
            {t('Type')}
          </Button>
        </XStack>
      </XStack>

      {padMode === 'draw' ? (
        <YStack gap="$2">
          <YStack
            rounded="$3"
            bg="$sunken"
            borderWidth={1}
            borderColor="$edge"
            overflow="hidden"
            items="center"
            justify="center"
            p="$2"
          >
            {typeof document !== 'undefined' ? (
              <Box
                render="canvas"
                ref={setCanvasNode}
                data-slot="esign-signature-canvas"
                aria-label={t('Draw signature canvas')}
                width="100%"
                height={140}
                cursor="crosshair"
                {...({
                  onPointerDown: handlePointerDown,
                  onPointerMove: handlePointerMove,
                  onPointerUp: handlePointerUp,
                  onPointerLeave: handlePointerUp,
                } as object)}
              />
            ) : (
              <Text fontSize="$2" color="$soft">
                {t('Switch to Type mode on non-canvas surfaces.')}
              </Text>
            )}
          </YStack>
          <XStack items="center" justify="space-between" gap="$2">
            <Text fontSize="$1" color="$faint">
              {t('Draw with mouse, trackpad, or touch')}
            </Text>
            <XStack gap="$1.5">
              <Button
                size="sm"
                variant="ghost"
                data-slot="esign-pad-undo"
                disabled={strokes.length === 0}
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
              >
                <Undo2 size={12} aria-hidden />
                {t('Undo')}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                data-slot="esign-pad-clear"
                disabled={strokes.length === 0}
                onClick={() => setStrokes([])}
              >
                <Eraser size={12} aria-hidden />
                {t('Clear')}
              </Button>
            </XStack>
          </XStack>
        </YStack>
      ) : (
        <YStack gap="$2.5">
          <Input
            aria-label={t('Typed signature')}
            placeholder={t('Type your full legal name')}
            value={typedText}
            onChangeText={setTypedText}
            fontSize="$3"
          />
          <XStack gap="$1.5" flexWrap="wrap">
            {(['serif', 'sans', 'mono'] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={fontStyle === st ? 'default' : 'outline'}
                onClick={() => setFontStyle(st)}
              >
                {st === 'serif' ? t('Serif Italic') : st === 'sans' ? t('Clean Sans') : t('Monospace')}
              </Button>
            ))}
          </XStack>
          <YStack
            data-slot="esign-typed-preview"
            p="$3.5"
            rounded="$3"
            bg="$sunken"
            borderWidth={1}
            borderColor="$edge"
            items="center"
            justify="center"
            minH={84}
          >
            <Text
              fontSize="$6"
              fontFamily={fontStyle === 'mono' ? '$mono' : '$body'}
              fontStyle={fontStyle === 'mono' ? 'normal' : 'italic'}
              color="$ink"
            >
              {typedText.trim() || t('Signature preview')}
            </Text>
          </YStack>
        </YStack>
      )}

      <XStack gap="$2" justify="flex-end">
        {onCancel ? (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t('Cancel')}
          </Button>
        ) : null}
        <Button
          size="sm"
          data-slot="esign-pad-apply"
          disabled={!canApply}
          onClick={handleApply}
        >
          <CheckCircle2 size={13} aria-hidden />
          {t('Apply Signature')}
        </Button>
      </XStack>
    </YStack>
  )
}

/** Build a renderable PDF preview URL from a remote/blob URL or base64 payload. */
function usePdfPreviewUrl(rawUrl?: string, rawBase64?: string, page = 1): string | undefined {
  const [blobUrl, setBlobUrl] = useState<string | undefined>(undefined)

  useEffect(() => {
    if (rawUrl || !rawBase64) {
      setBlobUrl(undefined)
      return
    }
    const cleaned = rawBase64.replace(/^data:application\/pdf;base64,/i, '').trim()
    if (!cleaned) {
      setBlobUrl(undefined)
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
        setBlobUrl(url)
        return () => {
          URL.revokeObjectURL?.(url)
        }
      } catch {
        // Fall through to inline data URI
      }
    }
    setBlobUrl(`data:application/pdf;base64,${cleaned}`)
    return undefined
  }, [rawBase64, rawUrl])

  return useMemo(() => {
    const base = rawUrl || blobUrl
    if (!base) return undefined
    if (base.startsWith('data:')) return base
    const sep = base.includes('#') ? '&' : '#'
    return `${base}${sep}page=${page}&toolbar=0&navpanes=0`
  }, [blobUrl, page, rawUrl])
}

// ── Interactive PDF Field Placement Studio ────────────────────────────────

export interface FieldPlacementStudioProps {
  document: EsignDocument
  localPdfUrl?: string
  localPdfName?: string
  pdfUrl?: string
  pdfBase64?: string
  onUploadPdf?: (pdf: UploadedPdfPayload) => void
  onPlaceField: (input: CreateEsignFieldInput) => Promise<void>
  busy?: boolean
}

export function FieldPlacementStudio({
  document: doc,
  localPdfUrl,
  localPdfName,
  pdfUrl,
  pdfBase64,
  onUploadPdf,
  onPlaceField,
  busy = false,
}: FieldPlacementStudioProps) {
  const { t } = useI18n()
  const [activeTool, setActiveTool] = useState<EsignFieldType>('SIGNATURE')
  const [activeRecipientId, setActiveRecipientId] = useState<string>(doc.recipients[0]?.id ?? '')
  const [page, setPage] = useState(1)
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null)
  const [fieldOverrides, setFieldOverrides] = useState<Record<string, { x: number; y: number }>>({})
  const stageRef = useRef<HTMLElement | null>(null)
  const setStageNode = useCallback((node: unknown) => {
    stageRef.current = typeof HTMLElement !== 'undefined' && node instanceof HTMLElement ? node : null
  }, [])

  useEffect(() => {
    if (!doc.recipients.some((r) => r.id === activeRecipientId)) {
      setActiveRecipientId(doc.recipients[0]?.id ?? '')
    }
  }, [activeRecipientId, doc.recipients])

  const totalPages = Math.max(1, doc.pageCount)
  const pageFields = useMemo(
    () =>
      doc.fields
        .filter((f) => f.page === page)
        .map((f) => {
          const ov = fieldOverrides[f.id]
          return ov ? { ...f, x: ov.x, y: ov.y } : f
        }),
    [doc.fields, fieldOverrides, page],
  )

  const selectedField = pageFields.find((f) => f.id === selectedFieldId) ?? null
  const canEdit = doc.status === 'DRAFT'

  const handleStageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canEdit || busy) return
    const recipientId = activeRecipientId || doc.recipients[0]?.id
    if (!recipientId) return

    const el = stageRef.current
    let xPct = 18
    let yPct = 68
    if (el && typeof el.getBoundingClientRect === 'function') {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1))
        yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1))
      }
    }
    const dims = FIELD_DIMENSIONS[activeTool]
    const clampedX = Math.max(2, Math.min(98 - dims.width, xPct))
    const clampedY = Math.max(2, Math.min(98 - dims.height, yPct))

    await onPlaceField({
      recipientId,
      type: activeTool,
      page,
      x: clampedX,
      y: clampedY,
      width: dims.width,
      height: dims.height,
      label: dims.label,
      required: true,
    })
  }

  const nudgeSelected = (dx: number, dy: number) => {
    if (!selectedField) return
    const nextX = Math.max(0, Math.min(98 - selectedField.width, Number((selectedField.x + dx).toFixed(1))))
    const nextY = Math.max(0, Math.min(98 - selectedField.height, Number((selectedField.y + dy).toFixed(1))))
    setFieldOverrides((prev) => ({ ...prev, [selectedField.id]: { x: nextX, y: nextY } }))
  }

  const handleUploadClick = async () => {
    const uploaded = await pickPdfFile()
    if (uploaded && onUploadPdf) {
      onUploadPdf(uploaded)
    }
  }

  const pdfSourceUrl = usePdfPreviewUrl(
    localPdfUrl || pdfUrl || doc.pdfUrl || doc.fileUrl,
    pdfBase64 || doc.pdfBase64,
    page,
  )
  const pdfLabel = localPdfName || doc.fileName || `${doc.title}.pdf`

  return (
    <YStack data-slot="esign-pdf-studio" gap="$3">
      {/* Studio Toolbar */}
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$1.5" flexWrap="wrap">
          {FIELD_TYPES.map((ft) => {
            const active = activeTool === ft
            return (
              <Box
                key={ft}
                render="button"
                {...({ type: 'button', 'aria-pressed': active } as object)}
                data-slot={`esign-field-tool-${ft.toLowerCase()}`}
                onClick={() => setActiveTool(ft)}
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
                  {FIELD_DIMENSIONS[ft].label}
                </Text>
              </Box>
            )
          })}
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          {onUploadPdf ? (
            <Button size="sm" variant="outline" data-slot="esign-upload-pdf-btn" onClick={() => void handleUploadClick()}>
              <Upload size={12} aria-hidden />
              {t('Upload PDF')}
            </Button>
          ) : null}
          <XStack items="center" gap="$1">
            <Button
              size="sm"
              variant="outline"
              aria-label={t('Previous page')}
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={13} aria-hidden />
            </Button>
            <Text fontSize="$1" fontFamily="$mono" color="$soft" px="$1.5">
              {t('Page {page} / {total}', { page: String(page), total: String(totalPages) })}
            </Text>
            <Button
              size="sm"
              variant="outline"
              aria-label={t('Next page')}
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight size={13} aria-hidden />
            </Button>
          </XStack>
        </XStack>
      </XStack>

      {/* Active Recipient Assignment Bar */}
      {doc.recipients.length > 0 ? (
        <XStack items="center" gap="$1.5" flexWrap="wrap">
          <Text fontSize="$1" color="$soft">
            {t('Assign field to')}:
          </Text>
          {doc.recipients.map((rec) => {
            const active = rec.id === activeRecipientId
            return (
              <Box
                key={rec.id}
                render="button"
                {...({ type: 'button', 'aria-pressed': active } as object)}
                data-slot={`esign-assign-recipient-${rec.id}`}
                onClick={() => setActiveRecipientId(rec.id)}
                px="$2"
                py="$1"
                rounded="$2"
                borderWidth={1}
                borderColor={active ? 'var(--border-strong)' : '$edge'}
                bg={active ? '$raised' : '$panel'}
                cursor="pointer"
                focusVisibleStyle={FOCUS_RING}
              >
                <Text fontSize="$1" color="$ink">
                  {rec.name || rec.email}
                </Text>
              </Box>
            )
          })}
        </XStack>
      ) : null}

      {/* Interactive PDF Page Canvas */}
      {pdfSourceUrl ? (
        <XStack items="center" justify="space-between" gap="$2" maxW={680} width="100%">
          <XStack items="center" gap="$1.5" minW={0} flex={1}>
            <FileText size={13} color="var(--muted-foreground)" aria-hidden />
            <Text fontSize="$1" fontWeight="600" color="$ink" numberOfLines={1}>
              {pdfLabel}
            </Text>
          </XStack>
          <Text fontSize="$1" color="$soft" numberOfLines={1}>
            {canEdit
              ? t('Click on the document to place {tool}', { tool: FIELD_DIMENSIONS[activeTool].label })
              : t('Envelope {status}', { status: doc.status })}
          </Text>
        </XStack>
      ) : null}

      <YStack
        ref={setStageNode}
        data-slot="esign-pdf-canvas"
        data-has-pdf={pdfSourceUrl ? 'true' : 'false'}
        position="relative"
        width="100%"
        maxW={680}
        minH={420}
        aspectRatio={8.5 / 11}
        rounded="$4"
        bg="$panel"
        borderWidth={1}
        borderColor="$edge"
        overflow="hidden"
        cursor={canEdit ? 'crosshair' : 'default'}
        onClick={(e: unknown) => void handleStageClick(e as React.MouseEvent<HTMLDivElement>)}
      >
        {/* Underlying embedded PDF preview beneath the interactive field-placement canvas */}
        {pdfSourceUrl ? (
          <Box
            render="object"
            data-slot="esign-pdf-embed"
            {...({ data: pdfSourceUrl, type: 'application/pdf', 'aria-label': pdfLabel } as object)}
            position="absolute"
            t={0}
            l={0}
            r={0}
            b={0}
            width="100%"
            height="100%"
            pointerEvents="none"
          />
        ) : (
          <YStack p="$5" gap="$3" pointerEvents="none">
            <XStack items="center" justify="space-between" gap="$2">
              <XStack items="center" gap="$2">
                <FileText size={16} color="var(--muted-foreground)" aria-hidden />
                <Text fontSize="$2" fontWeight="600" color="$ink">
                  {pdfLabel}
                </Text>
              </XStack>
              <Text fontSize="$1" fontFamily="$mono" color="$faint">
                {t('Page {page}', { page: String(page) })}
              </Text>
            </XStack>
            <Separator />
            <Text fontSize="$2" color="$soft">
              {canEdit
                ? t('Click anywhere on this page to place a {tool} field with live percentage coordinates.', {
                    tool: FIELD_DIMENSIONS[activeTool].label,
                  })
                : t('Envelope is locked ({status}). Placed fields are shown below.', { status: doc.status })}
            </Text>
          </YStack>
        )}

        {/* Placed Field Overlays (exact % x/y/w/h via @hanzo/gui props) */}
        {pageFields.map((field) => {
          const rec = doc.recipients.find((r) => r.id === field.recipientId)
          const isSelected = field.id === selectedFieldId
          return (
            <Box
              key={field.id}
              render="button"
              {...({ type: 'button' } as object)}
              data-slot="esign-placed-field"
              data-field-id={field.id}
              data-field-type={field.type}
              position="absolute"
              z="var(--z-raised)"
              l={`${field.x}%`}
              t={`${field.y}%`}
              width={`${field.width}%`}
              height={`${field.height}%`}
              px="$2"
              py="$1"
              rounded="$2"
              borderWidth={isSelected ? 2 : 1}
              borderColor={isSelected ? 'var(--foreground)' : 'var(--border-strong)'}
              bg="$raised"
              cursor="pointer"
              focusVisibleStyle={FOCUS_RING}
              onClick={(ev: unknown) => {
                ;(ev as React.MouseEvent)?.stopPropagation?.()
                setSelectedFieldId(field.id)
              }}
            >
              <YStack items="flex-start" justify="center" height="100%" overflow="hidden">
                <Text fontSize="$1" fontFamily="$mono" fontWeight="600" color="$ink" numberOfLines={1}>
                  {field.label || field.type}
                </Text>
                <Text fontSize="$1" color="$faint" numberOfLines={1}>
                  {rec?.name || rec?.email || field.recipientId}
                </Text>
              </YStack>
            </Box>
          )
        })}
      </YStack>

      {/* Selected Field Live % Readout & Reposition Controls */}
      {selectedField ? (
        <XStack
          data-slot="esign-field-inspector"
          p="$2.5"
          rounded="$3"
          bg="$sunken"
          borderWidth={1}
          borderColor="$edge"
          items="center"
          justify="space-between"
          gap="$2"
          flexWrap="wrap"
        >
          <Text fontSize="$1" fontFamily="$mono" color="$ink">
            {selectedField.type} · x={selectedField.x.toFixed(1)}% y={selectedField.y.toFixed(1)}% w={selectedField.width}% h={selectedField.height}%
          </Text>
          {canEdit ? (
            <XStack gap="$1">
              <Button size="sm" variant="outline" onClick={() => nudgeSelected(-2, 0)}>←</Button>
              <Button size="sm" variant="outline" onClick={() => nudgeSelected(2, 0)}>→</Button>
              <Button size="sm" variant="outline" onClick={() => nudgeSelected(0, -2)}>↑</Button>
              <Button size="sm" variant="outline" onClick={() => nudgeSelected(0, 2)}>↓</Button>
            </XStack>
          ) : null}
        </XStack>
      ) : null}
    </YStack>
  )
}

// ── Public Recipient Token Signing View (`/sign/:org/:token`) ─────────────

export interface PublicSigningViewProps {
  orgSlug: string
  signingToken: string
  requestContext?: EsignRequestContext
  onBack?: () => void
}

export function PublicSigningView({ orgSlug, signingToken, requestContext, onBack }: PublicSigningViewProps) {
  const { t } = useI18n()
  const ctx = useMemo<EsignRequestContext>(() => requestContext ?? {}, [requestContext])

  const [session, setSession] = useState<PublicSigningSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [banner, setBanner] = useState<string | null>(null)
  const [activeFieldId, setActiveFieldId] = useState<string | null>(null)
  const [textDraft, setTextDraft] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const loadSession = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await getPublicSigningSession(orgSlug, signingToken, ctx)
      setSession(data)
    } catch (err) {
      setError(plainly(err, t('this signing link'), t))
    } finally {
      setLoading(false)
    }
  }, [ctx, orgSlug, signingToken, t])

  useEffect(() => {
    void loadSession()
  }, [loadSession])

  const activeField = useMemo<EsignField | null>(() => {
    if (!session || !activeFieldId) return null
    return session.fields.find((f) => f.id === activeFieldId) ?? null
  }, [activeFieldId, session])

  const requiredFields = useMemo(
    () => (session?.fields ?? []).filter((f) => f.required),
    [session?.fields],
  )
  const filledRequiredCount = useMemo(
    () => requiredFields.filter((f) => Boolean(f.value)).length,
    [requiredFields],
  )
  const progressPct = requiredFields.length > 0 ? (filledRequiredCount / requiredFields.length) * 100 : 100
  const publicPdfUrl = usePdfPreviewUrl(
    session?.document.pdfUrl || session?.document.fileUrl,
    session?.document.pdfBase64,
    1,
  )

  const handleFieldSubmit = useCallback(
    async (fieldId: string, value: string) => {
      if (!session || submitting) return
      setSubmitting(true)
      setBanner(null)
      try {
        const updated = await submitPublicFieldValue(orgSlug, signingToken, fieldId, value, ctx)
        setSession((prev) =>
          prev
            ? {
                ...prev,
                fields: prev.fields.map((f) =>
                  f.id === fieldId ? { ...f, value: updated.value ?? value, filledAt: updated.filledAt ?? new Date().toISOString() } : f,
                ),
              }
            : prev,
        )
        setActiveFieldId(null)
        setTextDraft('')
        setBanner(t('Saved field value.'))
      } catch (err) {
        setBanner(plainly(err, t('this signature field'), t))
      } finally {
        setSubmitting(false)
      }
    },
    [ctx, orgSlug, session, signingToken, submitting, t],
  )

  const handleComplete = useCallback(async () => {
    if (!session || submitting) return
    setSubmitting(true)
    setBanner(null)
    try {
      const updatedDoc = await completePublicSigning(orgSlug, signingToken, ctx)
      setSession((prev) =>
        prev
          ? {
              ...prev,
              document: updatedDoc,
              completed: true,
            }
          : prev,
      )
      setBanner(t('Document signed and sealed.'))
    } catch (err) {
      setBanner(plainly(err, t('completing signature'), t))
    } finally {
      setSubmitting(false)
    }
  }, [ctx, orgSlug, session, signingToken, submitting, t])

  const handleReject = useCallback(async () => {
    if (!session || submitting) return
    setSubmitting(true)
    setBanner(null)
    try {
      const updatedDoc = await rejectPublicSigning(
        orgSlug,
        signingToken,
        rejectReason.trim() || 'Declined by recipient',
        ctx,
      )
      setSession((prev) =>
        prev
          ? {
              ...prev,
              document: updatedDoc,
              rejected: true,
            }
          : prev,
      )
      setRejecting(false)
      setBanner(t('Signature request declined.'))
    } catch (err) {
      setBanner(plainly(err, t('declining signature'), t))
    } finally {
      setSubmitting(false)
    }
  }, [ctx, orgSlug, rejectReason, session, signingToken, submitting, t])

  if (loading && !session) {
    return (
      <YStack data-slot="esign-public-loading" p="$4" gap="$3" flex={1}>
        <Skeleton layout="block" width="45%" height={28} rounded="$2" />
        <Skeleton layout="block" width="100%" height={240} rounded="$4" />
      </YStack>
    )
  }

  if (error || !session) {
    return (
      <YStack data-slot="esign-public-error" flex={1}>
        <StateCard
          kind="error"
          title={t('Unable to open signing session')}
          detail={error || t('This signing link may have expired or been voided.')}
          actionLabel={t('Retry')}
          onAction={() => void loadSession()}
          headingLevel="h1"
          dataSlot="esign-public-error-card"
        />
      </YStack>
    )
  }

  const allRequiredComplete = filledRequiredCount >= requiredFields.length

  return (
    <YStack data-slot="esign-public-signer" flex={1} minH={0} overflowY="auto" bg="$background" p="$4" gap="$4">
      <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
        <XStack items="center" gap="$2">
          {onBack ? (
            <Button size="sm" variant="ghost" onClick={onBack}>
              <ArrowLeft size={13} aria-hidden />
              {t('Back')}
            </Button>
          ) : null}
          <ShieldCheck size={17} color="var(--foreground)" aria-hidden />
          <YStack gap="$0.5">
            <Text render="h1" fontSize="$4" fontWeight="600" color="$ink">
              {session.document.title}
            </Text>
            <Text fontSize="$1" fontFamily="$mono" color="$soft">
              {t('Signing as {name} ({email})', {
                name: session.recipient.name || session.recipient.email,
                email: session.recipient.email,
              })}
            </Text>
          </YStack>
        </XStack>

        {!session.completed && !session.rejected ? (
          <XStack items="center" gap="$2" flexWrap="wrap">
            <Button
              size="sm"
              variant="outline"
              data-slot="esign-public-decline-btn"
              disabled={submitting}
              onClick={() => setRejecting((v) => !v)}
            >
              <Ban size={13} aria-hidden />
              {t('Decline')}
            </Button>
            <Button
              size="sm"
              data-slot="esign-public-complete-btn"
              disabled={!allRequiredComplete || submitting}
              onClick={() => void handleComplete()}
            >
              <CheckCircle2 size={13} aria-hidden />
              {submitting ? t('Sealing…') : t('Complete & Sign')}
            </Button>
          </XStack>
        ) : null}
      </XStack>

      {banner ? (
        <XStack role="status" data-slot="esign-public-banner" p="$2.5" rounded="$3" bg="$sunken" borderWidth={1} borderColor="$edge">
          <Text fontSize="$2" color="$ink">{banner}</Text>
        </XStack>
      ) : null}

      {session.completed ? (
        <YStack data-slot="esign-public-completed" p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$2">
          <XStack items="center" gap="$2">
            <CheckCircle2 size={18} color="var(--foreground)" aria-hidden />
            <Text fontSize="$4" fontWeight="600" color="$ink">
              {t('Execution Completed')}
            </Text>
          </XStack>
          <Text fontSize="$2" color="$soft">
            {t('Your electronic signature has been cryptographically recorded in the document audit trail.')}
          </Text>
        </YStack>
      ) : session.rejected ? (
        <YStack data-slot="esign-public-rejected" p="$4" rounded="$4" bg="$panel" borderWidth={1} borderColor="$edge" gap="$2">
          <Text fontSize="$4" fontWeight="600" color="$ink">
            {t('Envelope Declined')}
          </Text>
          <Text fontSize="$2" color="$soft">
            {t('The sender has been notified that you declined to execute this document.')}
          </Text>
        </YStack>
      ) : (
        <>
          {rejecting ? (
            <YStack data-slot="esign-public-reject-form" p="$3.5" rounded="$4" bg="$sunken" borderWidth={1} borderColor="$edge" gap="$2.5">
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('Decline to sign')}
              </Text>
              <Input
                aria-label={t('Decline reason')}
                placeholder={t('Optional reason for declining')}
                value={rejectReason}
                onChangeText={setRejectReason}
                fontSize="$2"
              />
              <XStack gap="$2" justify="flex-end">
                <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                  {t('Cancel')}
                </Button>
                <Button size="sm" data-slot="esign-public-reject-submit" onClick={() => void handleReject()}>
                  {t('Confirm Decline')}
                </Button>
              </XStack>
            </YStack>
          ) : null}

          <YStack gap="$1.5">
            <XStack items="center" justify="space-between">
              <Text fontSize="$2" color="$soft">
                {t('{done} of {total} required fields completed', {
                  done: String(filledRequiredCount),
                  total: String(requiredFields.length),
                })}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$ink">
                {Math.round(progressPct)}%
              </Text>
            </XStack>
            <Progress value={progressPct} />
          </YStack>

          {publicPdfUrl ? (
            <YStack
              data-slot="esign-public-pdf-preview"
              position="relative"
              width="100%"
              maxW={720}
              minH={320}
              rounded="$4"
              bg="$panel"
              borderWidth={1}
              borderColor="$edge"
              overflow="hidden"
            >
              <Box
                render="object"
                data-slot="esign-public-pdf-embed"
                {...({
                  data: publicPdfUrl,
                  type: 'application/pdf',
                  'aria-label': session.document.fileName || session.document.title,
                } as object)}
                width="100%"
                height={320}
              />
            </YStack>
          ) : null}

          {/* Interactive Signer Fields */}
          <YStack gap="$2.5" data-slot="esign-public-fields">
            {session.fields.map((field) => {
              const filled = Boolean(field.value)
              const isEditing = field.id === activeFieldId
              return (
                <YStack
                  key={field.id}
                  data-slot="esign-public-field-card"
                  data-field-id={field.id}
                  p="$3.5"
                  rounded="$4"
                  bg="$panel"
                  borderWidth={1}
                  borderColor={isEditing ? 'var(--border-strong)' : '$edge'}
                  gap="$2.5"
                >
                  <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                    <XStack items="center" gap="$2">
                      {field.type === 'DATE' ? (
                        <Calendar size={14} color="var(--foreground)" aria-hidden />
                      ) : (
                        <PenTool size={14} color="var(--foreground)" aria-hidden />
                      )}
                      <Text fontSize="$2" fontWeight="600" color="$ink">
                        {field.label || FIELD_DIMENSIONS[field.type].label}
                      </Text>
                      <Text fontSize="$1" fontFamily="$mono" color="$faint">
                        p.{field.page} · ({field.x.toFixed(0)}%, {field.y.toFixed(0)}%)
                      </Text>
                    </XStack>
                    <XStack items="center" gap="$2">
                      {filled ? (
                        <XStack items="center" gap="$1" px="$2" py="$0.5" rounded="$2" bg="$raised">
                          <CheckCircle2 size={11} color="var(--foreground)" aria-hidden />
                          <Text fontSize="$1" fontFamily="$mono" color="$ink">
                            {t('Signed')}
                          </Text>
                        </XStack>
                      ) : null}
                      <Button
                        size="sm"
                        variant={filled ? 'outline' : 'default'}
                        data-slot={`esign-fill-field-${field.id}`}
                        onClick={() => {
                          if (field.type === 'DATE') {
                            const today = new Date().toISOString().slice(0, 10)
                            void handleFieldSubmit(field.id, today)
                          } else {
                            setActiveFieldId(isEditing ? null : field.id)
                            setTextDraft(field.value && !field.value.startsWith('data:') ? field.value : '')
                          }
                        }}
                      >
                        {field.type === 'DATE'
                          ? t('Stamp Today')
                          : filled
                            ? t('Update')
                            : field.type === 'TEXT'
                              ? t('Fill')
                              : t('Sign')}
                      </Button>
                    </XStack>
                  </XStack>

                  {isEditing && activeField ? (
                    activeField.type === 'SIGNATURE' || activeField.type === 'INITIALS' ? (
                      <SignaturePad
                        initialName={
                          activeField.type === 'INITIALS'
                            ? (session.recipient.name || 'S')
                                .split(/\s+/)
                                .map((w) => w[0] ?? '')
                                .join('')
                                .toUpperCase()
                            : session.recipient.name
                        }
                        modeLabel={activeField.type === 'INITIALS' ? t('Adopt Your Initials') : t('Adopt Your Signature')}
                        onApply={(val) => void handleFieldSubmit(activeField.id, val)}
                        onCancel={() => setActiveFieldId(null)}
                      />
                    ) : (
                      <XStack gap="$2" flexWrap="wrap">
                        <Input
                          aria-label={activeField.label || t('Field text')}
                          placeholder={t('Enter value')}
                          value={textDraft}
                          onChangeText={setTextDraft}
                          flex={1}
                          minW={180}
                          fontSize="$2"
                        />
                        <Button
                          size="sm"
                          data-slot="esign-text-field-submit"
                          disabled={!textDraft.trim() || submitting}
                          onClick={() => void handleFieldSubmit(activeField.id, textDraft.trim())}
                        >
                          {t('Save')}
                        </Button>
                      </XStack>
                    )
                  ) : null}
                </YStack>
              )
            })}
          </YStack>
        </>
      )}
    </YStack>
  )
}
