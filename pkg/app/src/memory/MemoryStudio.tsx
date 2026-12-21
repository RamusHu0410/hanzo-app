'use client'

/**
 * Hierarchical Memory (HMEM) Studio & Marketplace (`/memory`) — unified across `hanzo.app` (Web)
 * and Hanzo Desktop (Tauri v2 + embedded `hanzod` on `:36900`).
 *
 * Pure `@hanzo/ui` & `@hanzo/gui` tokens, single-header layout, zero hardcoded
 * banks or metrics. Every bank, MVCC revision, earnings figure, and A/B mastery
 * probe is live-fetched from `/v1/memory/banks`, `gpu-jobs`, and local `hanzod`.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Input, Spinner, Text, Textarea } from '@hanzo/ui'
import {
  Brain,
  Building2,
  CheckCircle2,
  Cloud,
  Coins,
  Cpu,
  Download,
  ExternalLink,
  EyeOff,
  FlaskConical,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { useHost } from '../host'
import { go } from '../lib/host'
import { useWindowed } from '../windowed'
import {
  DEFAULT_LOCAL_MEMORY_ENGINE_URL,
  downloadBank,
  formatMemoryBytes,
  getEarnings,
  getLocalMemoryEngineUrl,
  HANZO_MEMORY_MARKET_URL,
  HMEM_HEADER_BYTES,
  listBanks,
  listMountedLocalBanks,
  MAX_RESALE_ROYALTY_PCT,
  MEMORY_DOMAIN_SLUGS,
  MEMORY_LICENSES,
  MEMORY_PUBLIC_LICENSES,
  MEMORY_QUANTIZATIONS,
  MEMORY_RESALE_ROYALTY_PRESETS,
  MEMORY_REVENUE_SPLIT,
  MEMORY_TAB_LABELS,
  MEMORY_TABS,
  MEMORY_VISIBILITY_MODES,
  memoryTabPath,
  mountLocalBank,
  parseMemoryTab,
  publishBank,
  purchaseBank,
  queueBankTraining,
  queueLocalPrivateTraining,
  resaleRoyaltyPctToBps,
  rollbackLocalBanks,
  runMasteryAndControlProbe,
  setLocalMemoryEngineUrl,
  sha256Hex,
  shortDigest,
  unmountLocalBank,
  validateHmemHeader,
  type HmemHeaderValidation,
  type LocalMemoryBanksStatus,
  type LocalPrivateTrainingResult,
  type MasteryComparisonResult,
  type MemoryBankListing,
  type MemoryEarningsSummary,
  type MemoryEncryptionEnvelope,
  type MemoryPricingMode,
  type MemoryQuantization,
  type MemoryTab,
  type MemoryVisibilityMode,
  type QueuedMemoryTrainingJob,
} from './api'
import {
  parseCustomTerms,
  sanitizeCorpusText,
  type SanitizeCorpusResult,
} from './sanitizer'
import { ResearchCurvePanel } from './ResearchCurvePanel'

const OFFLINE_LOCAL_STATUS = (engineUrl: string): LocalMemoryBanksStatus => ({
  online: false,
  engine_url: engineUrl,
  model_id: '',
  supported: false,
  overlay_rev: 0,
  mvcc_rev: 0,
  active: false,
  head_width: 0,
  ple_hash_fingerprint: '',
  top_k_banks: null,
  total_sparse_rows: 0,
  total_estimated_bytes: 0,
  content_digest_sha256: '',
  banks: [],
})

function Badge({
  label,
  strong = false,
  slot,
}: {
  label: string
  strong?: boolean
  slot?: string
}) {
  return (
    <XStack
      data-slot={slot}
      px="$2"
      py={2}
      rounded="$2"
      borderWidth={1}
      borderColor={strong ? '$ink' : '$edge'}
      bg={strong ? '$raised' : 'var(--card)'}
      items="center"
      shrink={0}
    >
      <Text
        fontSize="$1"
        fontFamily="$mono"
        fontWeight={strong ? '600' : '500'}
        color={strong ? '$ink' : '$soft'}
        numberOfLines={1}
      >
        {label}
      </Text>
    </XStack>
  )
}

function StatTile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <YStack
      flex={1}
      minW={140}
      p="$3"
      rounded="$3"
      borderWidth={1}
      borderColor="$edge"
      bg="var(--card)"
      gap="$1"
    >
      <Text fontSize="$1" fontFamily="$mono" color="$soft" textTransform="uppercase" numberOfLines={1}>
        {label}
      </Text>
      <Text fontSize="$5" fontWeight="600" color="$ink" fontFamily="$mono" numberOfLines={1}>
        {value}
      </Text>
      {sub ? (
        <Text fontSize="$1" color="$quiet" numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </YStack>
  )
}

export interface MemoryStudioProps {
  onNavigate?: (to: string) => void
  initialTab?: MemoryTab
  /** Optional explicit local engine URL override (defaults to `http://127.0.0.1:36900`). */
  localEngineUrl?: string
  /** Optional desktop hint (auto-detected from Windowed context when omitted). */
  desktopHint?: boolean
}

export function MemoryStudio({
  onNavigate,
  initialTab,
  localEngineUrl: initialEngineOverride,
  desktopHint,
}: MemoryStudioProps = {}) {
  const { t } = useI18n()
  const hostCtx = useHost()
  const windowed = useWindowed()
  const isDesktop = desktopHint ?? windowed

  const currentPathname =
    hostCtx?.path ?? (typeof window !== 'undefined' ? window.location.pathname : '/memory')
  const currentSearch = typeof window !== 'undefined' ? window.location.search : ''
  const routeTab = useMemo(
    () => parseMemoryTab(currentPathname, currentSearch),
    [currentPathname, currentSearch],
  )
  const [activeTab, setActiveTab] = useState<MemoryTab>(initialTab ?? routeTab)

  useEffect(() => {
    if (!initialTab) setActiveTab(routeTab)
  }, [initialTab, routeTab])

  const selectTab = useCallback(
    (tab: MemoryTab) => {
      setActiveTab(tab)
      const dest = memoryTabPath(tab)
      if (onNavigate) onNavigate(dest)
      else if (typeof window !== 'undefined' && window.location.pathname.startsWith('/memory')) {
        go(dest)
      }
    },
    [onNavigate],
  )

  // Local engine configuration (admin token stays in memory only — never written to storage)
  const [engineUrl, setEngineUrl] = useState<string>(() =>
    getLocalMemoryEngineUrl(initialEngineOverride),
  )
  const [adminToken, setAdminToken] = useState<string>('')

  // Live data states — strictly initialized empty (zero fake banks or metrics)
  const [banks, setBanks] = useState<MemoryBankListing[]>([])
  const [banksTotal, setBanksTotal] = useState<number>(0)
  const [banksLoading, setBanksLoading] = useState<boolean>(true)
  const [banksError, setBanksError] = useState<string | null>(null)
  const [earnings, setEarnings] = useState<MemoryEarningsSummary | null>(null)

  const [localStatus, setLocalStatus] = useState<LocalMemoryBanksStatus>(() =>
    OFFLINE_LOCAL_STATUS(getLocalMemoryEngineUrl(initialEngineOverride)),
  )
  const [localLoading, setLocalLoading] = useState<boolean>(false)

  // Discover filters & feedback
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [domainFilter, setDomainFilter] = useState<string>('')
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busyBankId, setBusyBankId] = useState<string | null>(null)

  // Mounted tab controls
  const [mountPath, setMountPath] = useState<string>('')
  const [rollbackRevInput, setRollbackRevInput] = useState<string>('0')
  const [mutatingLocal, setMutatingLocal] = useState<boolean>(false)

  // Create & Train tab state
  const [createMode, setCreateMode] = useState<'train' | 'publish'>('train')
  const [createVisibility, setCreateVisibility] = useState<MemoryVisibilityMode>('private')
  const [createName, setCreateName] = useState<string>('')
  const [createDescription, setCreateDescription] = useState<string>('')
  const [createDomain, setCreateDomain] = useState<string>('science.chemistry')
  const [createQuant, setCreateQuant] = useState<MemoryQuantization>('int4')
  const [createLicense, setCreateLicense] = useState<string>('apache-2.0')
  const [createPricePerCallAi, setCreatePricePerCallAi] = useState<string>('0.005')
  const [createLicensePriceAi, setCreateLicensePriceAi] = useState<string>('49')
  const [createBuyoutPriceAi, setCreateBuyoutPriceAi] = useState<string>('2500')
  const [createResaleRoyaltyPct, setCreateResaleRoyaltyPct] = useState<string>('5')
  const [createBlindMeteredServing, setCreateBlindMeteredServing] = useState<boolean>(true)
  const [createBaseModel, setCreateBaseModel] = useState<string>('zen7')
  const [selectedFileName, setSelectedFileName] = useState<string>('')
  const [selectedFileBytes, setSelectedFileBytes] = useState<Uint8Array | null>(null)
  const [selectedFileSha256, setSelectedFileSha256] = useState<string>('')
  const [selectedHmemCheck, setSelectedHmemCheck] = useState<HmemHeaderValidation | null>(null)
  const [hashingFile, setHashingFile] = useState<boolean>(false)

  // Local Pre-Flight Privacy Sanitizer state (100% client-side, fail-closed for non-private modes)
  const [corpusText, setCorpusText] = useState<string>('')
  const [customTermsInput, setCustomTermsInput] = useState<string>('')
  const [redactSecrets, setRedactSecrets] = useState<boolean>(true)
  const [redactPii, setRedactPii] = useState<boolean>(true)
  const [dedupLines, setDedupLines] = useState<boolean>(true)
  const [sanitizing, setSanitizing] = useState<boolean>(false)
  const [sanitizationResult, setSanitizationResult] = useState<SanitizeCorpusResult | null>(null)
  const [sanitizedBytes, setSanitizedBytes] = useState<Uint8Array | null>(null)
  const [sanitizedFileSha256, setSanitizedFileSha256] = useState<string>('')

  const [submittingCreate, setSubmittingCreate] = useState<boolean>(false)
  const [queuedJob, setQueuedJob] = useState<QueuedMemoryTrainingJob | null>(null)
  const [publishedBank, setPublishedBank] = useState<MemoryBankListing | null>(null)
  const [localPrivateReceipt, setLocalPrivateReceipt] = useState<LocalPrivateTrainingResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const requiresSanitization = createVisibility !== 'private'
  const sanitizationPassed = Boolean(
    sanitizationResult &&
      sanitizationResult.shareSafe &&
      sanitizationResult.verification.remainingSecrets === 0 &&
      sanitizationResult.verification.remainingPii === 0,
  )
  const submitBlockedBySanitizer = requiresSanitization && !sanitizationPassed

  const invalidateSanitization = useCallback(() => {
    setSanitizationResult(null)
    setSanitizedBytes(null)
    setSanitizedFileSha256('')
  }, [])

  // Test & Mastery (A/B Transfer Lab) state
  const [probeBankId, setProbeBankId] = useState<string>('')
  const [probeModel, setProbeModel] = useState<string>('')
  const [domainPrompt, setDomainPrompt] = useState<string>('')
  const [controlPrompt, setControlPrompt] = useState<string>('')
  const [probing, setProbing] = useState<boolean>(false)
  const [probeError, setProbeError] = useState<string | null>(null)
  const [probeResult, setProbeResult] = useState<MasteryComparisonResult | null>(null)

  const refreshCloud = useCallback(async () => {
    setBanksLoading(true)
    setBanksError(null)
    try {
      const res = await listBanks({
        q: searchQuery.trim() || undefined,
        domain: domainFilter || undefined,
      })
      setBanks(res.banks)
      setBanksTotal(res.total)
    } catch (err) {
      setBanks([])
      setBanksTotal(0)
      setBanksError(err instanceof Error ? err.message : 'Unable to reach Cloud Memory Registry')
    } finally {
      setBanksLoading(false)
    }

    try {
      const earn = await getEarnings()
      setEarnings(earn)
    } catch {
      setEarnings(null)
    }
  }, [searchQuery, domainFilter])

  const refreshLocal = useCallback(
    async (targetUrl = engineUrl) => {
      setLocalLoading(true)
      try {
        const status = await listMountedLocalBanks(targetUrl, { adminToken: adminToken || undefined })
        setLocalStatus(status)
        if (status.online && status.model_id && !probeModel) {
          setProbeModel(status.model_id)
        }
        if (status.banks.length > 0 && !probeBankId) {
          setProbeBankId(status.banks[0].bank_id)
        }
      } finally {
        setLocalLoading(false)
      }
    },
    [engineUrl, adminToken, probeModel, probeBankId],
  )

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshCloud(), refreshLocal()])
  }, [refreshCloud, refreshLocal])

  useEffect(() => {
    void refreshCloud()
  }, [refreshCloud])

  useEffect(() => {
    void refreshLocal()
  }, [refreshLocal])

  // Selectable banks for A/B Lab (mounted local banks first, then cloud banks)
  const availableProbeBanks = useMemo(() => {
    const seen = new Set<string>()
    const items: Array<{ id: string; label: string; source: 'local' | 'cloud' }> = []
    for (const b of localStatus.banks) {
      if (!seen.has(b.bank_id)) {
        seen.add(b.bank_id)
        items.push({ id: b.bank_id, label: `${b.bank_id} (mounted · ${b.quant})`, source: 'local' })
      }
    }
    for (const b of banks) {
      if (!seen.has(b.bank_id)) {
        seen.add(b.bank_id)
        items.push({ id: b.bank_id, label: `${b.bank_id} (${b.domain})`, source: 'cloud' })
      }
    }
    return items
  }, [localStatus.banks, banks])

  const handleMountFromMarketplace = async (bank: MemoryBankListing) => {
    setActionError(null)
    setActionNotice(null)
    setBusyBankId(bank.bank_id)
    try {
      if (bank.local_path) {
        const res = await mountLocalBank(
          engineUrl,
          { path: bank.local_path, bank_id: bank.bank_id, namespace: bank.namespace },
          { adminToken: adminToken || undefined },
        )
        setActionNotice(
          t('Mounted {id} on local Zen 7 (overlay rev {rev}).', {
            id: bank.bank_id,
            rev: String(res.overlay_rev),
          }),
        )
        await refreshLocal()
        return
      }
      const dl = await downloadBank(bank.bank_id)
      if (dl.url) {
        if (typeof window !== 'undefined') window.open(dl.url, '_blank', 'noopener,noreferrer')
        setActionNotice(
          t('Resolved verified artifact for {id} ({sha}). Place the .hmem file locally and mount on the Mounted tab.', {
            id: bank.bank_id,
            sha: shortDigest(dl.content_sha256),
          }),
        )
      } else {
        setActionNotice(
          t('Verified .hmem download for {id} ({size}, sha256 {sha}).', {
            id: bank.bank_id,
            size: formatMemoryBytes(dl.size_bytes),
            sha: shortDigest(dl.content_sha256),
          }),
        )
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to mount bank in local Zen 7')
    } finally {
      setBusyBankId(null)
    }
  }

  const handlePurchaseBank = async (bank: MemoryBankListing) => {
    setActionError(null)
    setActionNotice(null)
    setBusyBankId(bank.bank_id)
    const mode = bank.pricing_mode === 'license' ? 'license' : 'metered'
    try {
      const res = await purchaseBank(bank.bank_id, {
        mode,
        return_url: typeof window !== 'undefined' ? window.location.href : undefined,
      })
      if (res.checkout_url && typeof window !== 'undefined') {
        window.open(res.checkout_url, '_blank', 'noopener,noreferrer')
      }
      setActionNotice(
        res.metered_enabled
          ? t('Enabled metered billing for {id} via hanzo.network/memory.', { id: bank.bank_id })
          : t('Purchase initiated for {id} ({mode}).', { id: bank.bank_id, mode: res.mode }),
      )
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to enable bank entitlement')
    } finally {
      setBusyBankId(null)
    }
  }

  const handleMountLocalPath = async () => {
    setActionError(null)
    setActionNotice(null)
    setMutatingLocal(true)
    try {
      const res = await mountLocalBank(
        engineUrl,
        { path: mountPath, model: localStatus.model_id || undefined },
        { adminToken: adminToken || undefined },
      )
      setMountPath('')
      setActionNotice(
        t('Mounted {id} (overlay rev {rev}, {count} active banks).', {
          id: res.bank_id ?? 'bank',
          rev: String(res.overlay_rev),
          count: String(res.active_banks),
        }),
      )
      await refreshLocal()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Local mount failed')
    } finally {
      setMutatingLocal(false)
    }
  }

  const handleUnmountLocal = async (bankId: string, namespace?: string) => {
    setActionError(null)
    setActionNotice(null)
    setMutatingLocal(true)
    try {
      const res = await unmountLocalBank(
        engineUrl,
        { bank_id: bankId, namespace, model: localStatus.model_id || undefined },
        { adminToken: adminToken || undefined },
      )
      setActionNotice(
        t('Unmounted {id} (overlay rev {rev}).', { id: bankId, rev: String(res.overlay_rev) }),
      )
      await refreshLocal()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unmount failed')
    } finally {
      setMutatingLocal(false)
    }
  }

  const handleRollbackLocal = async () => {
    setActionError(null)
    setActionNotice(null)
    const targetRev = Number(rollbackRevInput.trim())
    if (!Number.isInteger(targetRev) || targetRev < 0) {
      setActionError(t('Target MVCC revision must be a non-negative integer (0 = pure base E_0).'))
      return
    }
    setMutatingLocal(true)
    try {
      const res = await rollbackLocalBanks(engineUrl, targetRev, {
        adminToken: adminToken || undefined,
        model: localStatus.model_id || undefined,
      })
      setActionNotice(
        t('Rolled back MVCC overlay to rev {rev} ({count} active banks).', {
          rev: String(res.overlay_rev),
          count: String(res.active_banks),
        }),
      )
      await refreshLocal()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'MVCC rollback failed')
    } finally {
      setMutatingLocal(false)
    }
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setActionError(null)
    setActionNotice(null)
    setHashingFile(true)
    setSelectedFileName(file.name)
    setSelectedHmemCheck(null)
    invalidateSanitization()
    try {
      const buf = new Uint8Array(await file.arrayBuffer())
      setSelectedFileBytes(buf)
      const digest = await sha256Hex(buf)
      setSelectedFileSha256(digest)
      if (file.name.toLowerCase().endsWith('.hmem')) {
        const validation = validateHmemHeader(buf)
        setSelectedHmemCheck(validation)
        if (validation.valid && validation.declaredPayloadBytes) {
          const payloadSlice = buf.subarray(
            HMEM_HEADER_BYTES,
            HMEM_HEADER_BYTES + validation.declaredPayloadBytes,
          )
          setCorpusText(new TextDecoder('utf-8', { fatal: false }).decode(payloadSlice))
        }
        if (validation.valid && validation.metadata) {
          setCreateMode('publish')
          if (!createName.trim()) setCreateName(validation.metadata.bank_id)
          if (
            validation.metadata.quant === 'int4' ||
            validation.metadata.quant === 'int8' ||
            validation.metadata.quant === 'f32'
          ) {
            setCreateQuant(validation.metadata.quant)
          }
        }
      } else {
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(buf)
        setCorpusText(decoded)
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to hash selected file')
    } finally {
      setHashingFile(false)
    }
  }

  const handleRunSanitizer = async () => {
    setActionError(null)
    setActionNotice(null)
    const sourceText = corpusText.trim()
      ? corpusText
      : selectedFileBytes
        ? new TextDecoder('utf-8', { fatal: false }).decode(selectedFileBytes)
        : ''
    if (!sourceText.trim()) {
      setActionError(
        t('Select a corpus/.hmem file or paste sample corpus text before running the local privacy sanitizer.'),
      )
      return
    }
    setSanitizing(true)
    try {
      const customTerms = parseCustomTerms(customTermsInput)
      const result = await sanitizeCorpusText(sourceText, {
        customTerms,
        redactSecrets,
        redactPii,
        dedupLines,
      })
      setSanitizationResult(result)
      if (!selectedFileName.toLowerCase().endsWith('.hmem')) {
        const cleanBytes = new TextEncoder().encode(result.sanitizedText)
        const cleanSha = await sha256Hex(cleanBytes)
        setSanitizedBytes(cleanBytes)
        setSanitizedFileSha256(cleanSha)
      } else {
        setSanitizedBytes(selectedFileBytes)
        setSanitizedFileSha256(selectedFileSha256)
      }
      if (result.shareSafe) {
        setActionNotice(
          t(
            'Local privacy audit passed (shareSafe=true · secrets={s}, pii={p}, custom={c}, duplicates={d} · sha256 {sha}).',
            {
              s: String(result.counts.secrets),
              p: String(result.counts.pii),
              c: String(result.counts.custom),
              d: String(result.counts.duplicates),
              sha: shortDigest(result.sanitizationSha256, 16),
            },
          ),
        )
      } else {
        setActionError(
          t(
            'Fail-closed privacy gate blocked sharing: {s} unredacted secret(s) and {p} unredacted PII item(s) remain. Enable redaction and re-run.',
            {
              s: String(result.verification.remainingSecrets),
              p: String(result.verification.remainingPii),
            },
          ),
        )
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Local privacy sanitization failed')
    } finally {
      setSanitizing(false)
    }
  }

  const handleSelectVisibility = (mode: MemoryVisibilityMode) => {
    setCreateVisibility(mode)
    if (
      mode === 'public' &&
      !(MEMORY_PUBLIC_LICENSES as readonly string[]).includes(createLicense)
    ) {
      setCreateLicense('apache-2.0')
    }
  }

  const handleCreateSubmit = async () => {
    setActionError(null)
    setActionNotice(null)
    setQueuedJob(null)
    setPublishedBank(null)
    setLocalPrivateReceipt(null)

    if (!createName.trim()) {
      setActionError(t('Bank name is required.'))
      return
    }
    if (!createDomain.trim()) {
      setActionError(t('Domain slug is required (e.g. science.chemistry or enterprise.docs).'))
      return
    }

    // Fail-closed privacy gate for Org, Public Commons, and Sell / Resell / Metered modes
    if (createVisibility !== 'private' && !sanitizationPassed) {
      setActionError(
        t(
          'Fail-closed privacy gate: run the Local Privacy Sanitizer and pass with 0 remaining secrets/PII before submitting non-private banks.',
        ),
      )
      return
    }

    const effectiveBytes =
      createMode === 'train'
        ? sanitizedBytes ??
          selectedFileBytes ??
          (corpusText.trim() ? new TextEncoder().encode(corpusText) : null)
        : selectedFileBytes
    const effectiveFileName =
      selectedFileName || (createMode === 'train' ? `${createDomain.trim() || 'corpus'}.jsonl` : '')

    if (!effectiveBytes || effectiveBytes.byteLength === 0) {
      setActionError(
        createMode === 'publish'
          ? t('Select a .hmem file to validate and publish.')
          : t('Select a JSONL/document file or enter corpus text to hash and compile.'),
      )
      return
    }

    setSubmittingCreate(true)
    try {
      const effectiveSha =
        (createMode === 'train' && sanitizedFileSha256) ||
        selectedFileSha256 ||
        (await sha256Hex(effectiveBytes))

      // Tier 1: Private (Local Only) — stays strictly on local Hanzo Desktop (hanzod :36900), zero cloud upload
      if (createVisibility === 'private') {
        if (createMode === 'publish') {
          const check = validateHmemHeader(effectiveBytes)
          setSelectedHmemCheck(check)
          if (!check.valid) {
            throw new Error(check.error ?? 'Fail-closed: invalid .hmem header')
          }
          const receipt: LocalPrivateTrainingResult = {
            ok: true,
            local_only: true,
            engine_url: engineUrl,
            job_id: `local-hmem-${effectiveSha.slice(0, 12)}`,
            status: 'verified_local_only',
            command: `hanzo memory mount --local "${effectiveFileName}"`,
            domain: createDomain.trim(),
            dataset_sha256: effectiveSha,
            sanitization_sha256: sanitizationResult?.sanitizationSha256,
            note: 'Verified locally on device (0 bytes uploaded to cloud). Mount this .hmem on the Mounted tab via hanzod :36900.',
          }
          setLocalPrivateReceipt(receipt)
          setActionNotice(
            t('Verified private .hmem locally (sha256 {sha}, 0 bytes uploaded to cloud).', {
              sha: shortDigest(effectiveSha),
            }),
          )
        } else {
          const isJsonl = effectiveFileName.toLowerCase().endsWith('.jsonl')
          const localJob = await queueLocalPrivateTraining(
            engineUrl,
            {
              name: createName.trim(),
              description: createDescription.trim(),
              domain: createDomain.trim(),
              quantization: createQuant,
              base_model: createBaseModel.trim() || 'zen7',
              dataset_name: effectiveFileName,
              dataset_sha256: effectiveSha,
              dataset_bytes: effectiveBytes.byteLength,
              dataset_format: isJsonl ? 'jsonl' : 'documents',
              sanitization_sha256: sanitizationResult?.sanitizationSha256,
            },
            { adminToken: adminToken || undefined },
          )
          setLocalPrivateReceipt(localJob)
          setActionNotice(
            t('Private local-only training staged on {url} (0 bytes uploaded to cloud).', {
              url: localJob.engine_url,
            }),
          )
        }
        return
      }

      // Non-private tiers: Org Encrypted, Public Commons, or Sell / Resell / Metered ($AI on Market.sol)
      const sanitizationSha = sanitizationResult?.sanitizationSha256
      let pricingMode: MemoryPricingMode = 'free'
      let pricePerCallAi: number | null = null
      let licensePriceAi: number | null = null
      let buyoutPriceAi: number | null = null
      let resaleRoyaltyBps: number | undefined
      let encryptionEnvelope: MemoryEncryptionEnvelope = 'none'
      let blindMeteredServing: boolean | undefined

      if (createVisibility === 'org') {
        pricingMode = 'free'
        encryptionEnvelope = 'iam-pq-wrap'
      } else if (createVisibility === 'public') {
        pricingMode = 'free'
        encryptionEnvelope = 'none'
      } else if (createVisibility === 'market') {
        const royaltyNum = Number(createResaleRoyaltyPct.trim())
        resaleRoyaltyBps = resaleRoyaltyPctToBps(royaltyNum)
        const parsedCall = Number(createPricePerCallAi.trim())
        const parsedLicense = Number(createLicensePriceAi.trim())
        const parsedBuyout = Number(createBuyoutPriceAi.trim())
        pricePerCallAi = Number.isFinite(parsedCall) && parsedCall >= 0 ? parsedCall : null
        licensePriceAi = Number.isFinite(parsedLicense) && parsedLicense >= 0 ? parsedLicense : null
        buyoutPriceAi = Number.isFinite(parsedBuyout) && parsedBuyout >= 0 ? parsedBuyout : null
        pricingMode = pricePerCallAi && pricePerCallAi > 0 ? 'metered' : 'license'
        blindMeteredServing = createBlindMeteredServing
        encryptionEnvelope = createBlindMeteredServing ? 'poai-enclave' : 'none'
      }

      if (createMode === 'publish') {
        const check = validateHmemHeader(effectiveBytes)
        setSelectedHmemCheck(check)
        if (!check.valid) {
          throw new Error(check.error ?? 'Fail-closed: invalid .hmem header')
        }
        const published = await publishBank({
          name: createName.trim(),
          description: createDescription.trim(),
          domain: createDomain.trim(),
          quantization: createQuant,
          spdx_license: createLicense,
          visibility: createVisibility,
          sanitization_sha256: sanitizationSha,
          encryption_envelope: encryptionEnvelope,
          pricing_mode: pricingMode,
          price_per_call_usd: null,
          license_price_usd: null,
          price_per_call_ai: pricePerCallAi,
          license_price_ai: licensePriceAi,
          buyout_price_ai: buyoutPriceAi,
          resale_royalty_bps: resaleRoyaltyBps,
          blind_metered_serving: blindMeteredServing,
          base_model: createBaseModel.trim() || 'zen7',
          content_sha256: effectiveSha,
          hmem_bytes: effectiveBytes,
          filename: effectiveFileName,
        })
        setPublishedBank(published)
        setActionNotice(
          t('Published .hmem bank {id} ({vis} · sanitization {sha}).', {
            id: published.bank_id,
            vis: createVisibility,
            sha: shortDigest(sanitizationSha ?? effectiveSha),
          }),
        )
        void refreshCloud()
      } else {
        const isJsonl = effectiveFileName.toLowerCase().endsWith('.jsonl')
        const job = await queueBankTraining({
          name: createName.trim(),
          description: createDescription.trim(),
          domain: createDomain.trim(),
          quantization: createQuant,
          spdx_license: createLicense,
          visibility: createVisibility,
          sanitization_sha256: sanitizationSha,
          encryption_envelope: encryptionEnvelope,
          pricing_mode: pricingMode,
          price_per_call_usd: null,
          license_price_usd: null,
          price_per_call_ai: pricePerCallAi,
          license_price_ai: licensePriceAi,
          buyout_price_ai: buyoutPriceAi,
          resale_royalty_bps: resaleRoyaltyBps,
          blind_metered_serving: blindMeteredServing,
          dataset_name: effectiveFileName,
          dataset_sha256: effectiveSha,
          dataset_bytes: effectiveBytes.byteLength,
          dataset_format: isJsonl ? 'jsonl' : 'documents',
          base_model: createBaseModel.trim() || 'zen7',
        })
        setQueuedJob(job)
        setActionNotice(
          t('Queued hanzo memory train on gpu-jobs ({id}, visibility: {vis}, status: {status}).', {
            id: job.id || job.workflow_id || 'submitted',
            vis: createVisibility,
            status: job.status,
          }),
        )
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Submission failed')
    } finally {
      setSubmittingCreate(false)
    }
  }

  const handleRunABProbe = async () => {
    setProbeError(null)
    setProbeResult(null)
    const targetBank = probeBankId.trim()
    if (!targetBank) {
      setProbeError(t('Select or enter a bank ID to probe.'))
      return
    }
    if (!domainPrompt.trim()) {
      setProbeError(t('Enter a subject-domain prompt to evaluate mastery transfer.'))
      return
    }
    setProbing(true)
    try {
      const result = await runMasteryAndControlProbe(
        engineUrl,
        domainPrompt.trim(),
        controlPrompt.trim() || null,
        targetBank,
        {
          model: probeModel.trim() || localStatus.model_id || 'zen7',
          adminToken: adminToken || undefined,
        },
      )
      setProbeResult(result)
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : 'A/B probe request failed')
    } finally {
      setProbing(false)
    }
  }

  return (
    <YStack
      data-slot="memory-studio"
      flex={1}
      minW={0}
      minH={0}
      height="100%"
      overflowY="auto"
      overflowX="hidden"
      p="$4"
      $md={{ p: '$5' }}
      gap="$4"
    >
      {/* Single Clean Header (zero double headers) */}
      <XStack
        data-slot="memory-header"
        items="center"
        justify="space-between"
        flexWrap="wrap"
        gap="$3"
      >
        <XStack items="center" gap="$2.5" minW={0}>
          <XStack
            width={34}
            height={34}
            rounded="$3"
            bg="$raised"
            borderWidth={1}
            borderColor="$edge"
            items="center"
            justify="center"
            shrink={0}
          >
            <Brain size={18} aria-hidden />
          </XStack>
          <YStack minW={0}>
            <Text fontSize="$5" fontWeight="600" color="$ink" numberOfLines={1}>
              {t('Memory')}
            </Text>
            <Text fontSize="$2" color="$quiet" numberOfLines={1}>
              {t('Programmable .hmem Memory Banks for Zen 7 — create, mount, verify & trade')}
            </Text>
          </YStack>
        </XStack>

        <XStack items="center" gap="$2" flexWrap="wrap">
          <XStack
            data-slot="memory-cloud-pill"
            px="$2.5"
            py="$1"
            rounded="$2"
            borderWidth={1}
            borderColor="$edge"
            bg="var(--card)"
            items="center"
            gap="$1.5"
          >
            <Cloud size={12} aria-hidden />
            <Text fontSize="$1" fontFamily="$mono" color="$soft">
              /v1/memory/banks
            </Text>
          </XStack>

          <XStack
            data-slot="memory-local-pill"
            px="$2.5"
            py="$1"
            rounded="$2"
            borderWidth={1}
            borderColor={localStatus.online ? '$ink' : '$edge'}
            bg={localStatus.online ? '$raised' : 'var(--card)'}
            items="center"
            gap="$1.5"
          >
            <Cpu size={12} aria-hidden />
            <Text fontSize="$1" fontFamily="$mono" color={localStatus.online ? '$ink' : '$soft'}>
              {localStatus.online
                ? `hanzod rev ${localStatus.overlay_rev} · ${localStatus.banks.length} mounted`
                : isDesktop
                  ? 'hanzod :36900 (offline)'
                  : 'Local engine (not detected)'}
            </Text>
          </XStack>

          <Button
            size="sm"
            variant="outline"
            data-slot="memory-refresh"
            disabled={banksLoading && localLoading}
            onClick={() => void refreshAll()}
          >
            <RefreshCw size={13} aria-hidden />
            {t('Refresh')}
          </Button>
        </XStack>
      </XStack>

      {/* 4 Primary Studio Tabs */}
      <XStack
        data-slot="memory-tabs"
        role="tablist"
        aria-label={t('Memory Studio sections')}
        items="center"
        gap="$1"
        flexWrap="wrap"
        borderBottomWidth={1}
        borderColor="$edge"
        pb="$2"
      >
        {MEMORY_TABS.map((id) => {
          const on = activeTab === id
          const count =
            id === 'discover'
              ? banks.length
              : id === 'mounted'
                ? localStatus.banks.length
                : undefined
          return (
            <XStack
              key={id}
              render="button"
              role="tab"
              aria-selected={on}
              data-slot={`memory-tab-${id}`}
              onClick={() => selectTab(id)}
              px="$3"
              py="$1.5"
              rounded="$3"
              bg={on ? '$raised' : 'transparent'}
              cursor="pointer"
              items="center"
              gap="$1.5"
              hoverStyle={{ bg: on ? '$raised' : '$hover' }}
            >
              <Text fontSize="$2" fontWeight={on ? '600' : '400'} color={on ? '$ink' : '$quiet'}>
                {t(MEMORY_TAB_LABELS[id])}
              </Text>
              {typeof count === 'number' ? (
                <Text fontSize="$1" color="$quiet" fontFamily="$mono">
                  {count}
                </Text>
              ) : null}
            </XStack>
          )
        })}
      </XStack>

      {/* Global Action Feedback Banners */}
      {actionNotice ? (
        <XStack
          data-slot="memory-notice"
          p="$3"
          rounded="$3"
          borderWidth={1}
          borderColor="$edge"
          bg="$raised"
          items="center"
          justify="space-between"
          gap="$2"
        >
          <XStack items="center" gap="$2" flex={1} minW={0}>
            <CheckCircle2 size={15} aria-hidden />
            <Text fontSize="$2" color="$ink" flex={1}>
              {actionNotice}
            </Text>
          </XStack>
          <Button size="sm" variant="ghost" onClick={() => setActionNotice(null)}>
            {t('Dismiss')}
          </Button>
        </XStack>
      ) : null}

      {actionError ? (
        <XStack
          data-slot="memory-error"
          role="alert"
          p="$3"
          rounded="$3"
          borderWidth={1}
          borderColor="var(--border-strong)"
          bg="$hover"
          items="center"
          justify="space-between"
          gap="$2"
        >
          <XStack items="center" gap="$2" flex={1} minW={0}>
            <ShieldAlert size={15} aria-hidden />
            <Text fontSize="$2" color="$ink" flex={1}>
              {actionError}
            </Text>
          </XStack>
          <Button size="sm" variant="ghost" onClick={() => setActionError(null)}>
            {t('Dismiss')}
          </Button>
        </XStack>
      ) : null}

      {/* ── TAB 1: DISCOVER & TRADE ─────────────────────────────────────────── */}
      {activeTab === 'discover' ? (
        <YStack data-slot="memory-panel-discover" gap="$4">
          {/* Live Creator Earnings Strip (only rendered when cloud returns live earnings) */}
          {earnings ? (
            <XStack data-slot="memory-earnings-strip" gap="$3" flexWrap="wrap">
              <StatTile
                label={t('Creator Earnings')}
                value={`$${earnings.total_usd.toFixed(2)}`}
                sub={`$${earnings.pending_usd.toFixed(2)} pending · $${earnings.paid_usd.toFixed(2)} paid`}
              />
              <StatTile
                label={t('Metered Calls')}
                value={earnings.total_calls.toLocaleString()}
                sub={`${earnings.split.creator}/${earnings.split.validator}/${earnings.split.protocol} split`}
              />
              <StatTile
                label={t('Licenses Sold')}
                value={earnings.total_licenses.toLocaleString()}
                sub={t('Verified via hanzo.network/memory')}
              />
            </XStack>
          ) : null}

          {/* Search & Dynamic Domain Filter Pills */}
          <YStack gap="$2.5">
            <XStack items="center" gap="$2" flexWrap="wrap">
              <XStack
                flex={1}
                minW={240}
                items="center"
                gap="$2"
                px="$2.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="var(--card)"
              >
                <Search size={14} color="var(--muted-foreground)" aria-hidden />
                <Input
                  aria-label={t('Search memory banks')}
                  data-slot="memory-search-input"
                  placeholder={t('Search .hmem banks by subject, domain, creator, or SHA-256…')}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  flex={1}
                  borderWidth={0}
                  bg="transparent"
                  fontSize="$2"
                />
              </XStack>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.open(HANZO_MEMORY_MARKET_URL, '_blank', 'noopener,noreferrer')
                  }
                }}
              >
                <ExternalLink size={13} aria-hidden />
                hanzo.network/memory
              </Button>
            </XStack>

            <XStack data-slot="memory-domain-filters" items="center" gap="$1.5" flexWrap="wrap">
              <XStack
                render="button"
                data-slot="memory-domain-all"
                onClick={() => setDomainFilter('')}
                px="$2.5"
                py="$1"
                rounded={999}
                borderWidth={1}
                borderColor={domainFilter === '' ? '$ink' : '$edge'}
                bg={domainFilter === '' ? '$raised' : 'transparent'}
                cursor="pointer"
                hoverStyle={{ bg: '$hover' }}
              >
                <Text fontSize="$1" fontFamily="$mono" color={domainFilter === '' ? '$ink' : '$soft'}>
                  {t('All domains')}
                </Text>
              </XStack>
              {MEMORY_DOMAIN_SLUGS.map((slug) => {
                const active = domainFilter === slug
                return (
                  <XStack
                    key={slug}
                    render="button"
                    data-slot={`memory-domain-${slug}`}
                    onClick={() => setDomainFilter(active ? '' : slug)}
                    px="$2.5"
                    py="$1"
                    rounded={999}
                    borderWidth={1}
                    borderColor={active ? '$ink' : '$edge'}
                    bg={active ? '$raised' : 'transparent'}
                    cursor="pointer"
                    hoverStyle={{ bg: '$hover' }}
                  >
                    <Text fontSize="$1" fontFamily="$mono" color={active ? '$ink' : '$soft'}>
                      {slug}
                    </Text>
                  </XStack>
                )
              })}
            </XStack>
          </YStack>

          {/* Bank Catalog Grid */}
          {banksLoading ? (
            <YStack py="$8" items="center" justify="center" gap="$2">
              <Spinner size={22} />
              <Text fontSize="$2" color="$quiet">
                {t('Loading memory banks from Cloud Registry…')}
              </Text>
            </YStack>
          ) : banksError ? (
            <YStack
              data-slot="memory-registry-error"
              p="$5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              gap="$2.5"
            >
              <XStack items="center" gap="$2">
                <ShieldAlert size={16} aria-hidden />
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Cloud Memory Registry unavailable')}
                </Text>
              </XStack>
              <Text fontSize="$2" color="$quiet">
                {banksError}
              </Text>
              <XStack gap="$2" flexWrap="wrap">
                <Button size="sm" variant="outline" onClick={() => void refreshCloud()}>
                  {t('Retry')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => selectTab('mounted')}>
                  {t('Manage Local Banks')}
                </Button>
              </XStack>
            </YStack>
          ) : banks.length === 0 ? (
            <YStack
              data-slot="memory-empty-catalog"
              p="$6"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              items="center"
              gap="$2.5"
            >
              <Layers size={24} color="var(--muted-foreground)" aria-hidden />
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('No memory banks match this filter')}
              </Text>
              <Text fontSize="$2" color="$quiet" text="center" maxW={480}>
                {t(
                  'Publish an existing .hmem bank or queue compilation from JSONL or documents on gpu-jobs to list your bank in the registry.',
                )}
              </Text>
              <XStack gap="$2" pt="$1">
                {domainFilter || searchQuery ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDomainFilter('')
                      setSearchQuery('')
                    }}
                  >
                    {t('Clear filters')}
                  </Button>
                ) : null}
                <Button size="sm" onClick={() => selectTab('create')}>
                  <Upload size={13} aria-hidden />
                  {t('Create & Train Bank')}
                </Button>
              </XStack>
            </YStack>
          ) : (
            <YStack gap="$2.5">
              <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                {t('Showing {shown} of {total} verified registry entries', {
                  shown: String(banks.length),
                  total: String(banksTotal),
                })}
              </Text>
              <XStack gap="$3" flexWrap="wrap">
                {banks.map((bank) => {
                  const busy = busyBankId === bank.bank_id
                  const priceLabel =
                    bank.pricing_mode === 'free'
                      ? 'Free · Public'
                      : bank.pricing_mode === 'license'
                        ? `$${(bank.license_price_usd ?? 0).toFixed(2)} license`
                        : `$${(bank.price_per_call_usd ?? 0).toFixed(4)} / call`
                  return (
                    <YStack
                      key={bank.id || bank.bank_id}
                      data-slot={`memory-bank-card-${bank.bank_id}`}
                      flex={1}
                      minW={300}
                      maxW={520}
                      p="$4"
                      rounded="$3"
                      borderWidth={1}
                      borderColor="$edge"
                      bg="var(--card)"
                      gap="$2.5"
                    >
                      <XStack items="flex-start" justify="space-between" gap="$2">
                        <YStack flex={1} minW={0} gap={2}>
                          <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1}>
                            {bank.name}
                          </Text>
                          <Text fontSize="$1" fontFamily="$mono" color="$quiet" numberOfLines={1}>
                            {bank.namespace}/{bank.bank_id} · v{bank.version} · {bank.creator}
                          </Text>
                        </YStack>
                        <Badge
                          label={bank.qualification_status}
                          strong={bank.qualification_status === 'qualified'}
                          slot="bank-qualification-badge"
                        />
                      </XStack>

                      {bank.description ? (
                        <Text fontSize="$2" color="$soft" numberOfLines={2}>
                          {bank.description}
                        </Text>
                      ) : null}

                      {/* Verification & Metadata Badges */}
                      <XStack items="center" gap="$1.5" flexWrap="wrap">
                        <Badge label={bank.domain} slot="bank-domain-badge" />
                        <Badge label={bank.spdx_license} slot="bank-license-badge" />
                        <Badge
                          label={`${bank.quantization} · ${bank.sparse_rows.toLocaleString()} rows · ${formatMemoryBytes(bank.size_bytes)}`}
                        />
                        <Badge label={priceLabel} />
                      </XStack>

                      <XStack items="center" gap="$1.5" flexWrap="wrap">
                        <ShieldCheck size={12} color="var(--muted-foreground)" aria-hidden />
                        <Text
                          fontSize="$1"
                          fontFamily="$mono"
                          color="$quiet"
                          data-slot="bank-decontam-proof"
                        >
                          decontam: {shortDigest(bank.decontam_proof_sha256, 16)}
                        </Text>
                        {bank.content_sha256 ? (
                          <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                            · sha256: {shortDigest(bank.content_sha256, 12)}
                          </Text>
                        ) : null}
                      </XStack>

                      <XStack items="center" gap="$2" flexWrap="wrap" pt="$1">
                        <Button
                          size="sm"
                          data-slot={`mount-local-${bank.bank_id}`}
                          disabled={busy}
                          onClick={() => void handleMountFromMarketplace(bank)}
                        >
                          <Download size={13} aria-hidden />
                          {t('Mount in Local Zen 7')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          data-slot={`buy-bank-${bank.bank_id}`}
                          disabled={busy}
                          onClick={() => void handlePurchaseBank(bank)}
                        >
                          <ShoppingBag size={13} aria-hidden />
                          {bank.pricing_mode === 'free'
                            ? t('Enable in Cloud')
                            : t('Buy / Enable Metered')}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setProbeBankId(bank.bank_id)
                            selectTab('test')
                          }}
                        >
                          <FlaskConical size={13} aria-hidden />
                          {t('Test A/B')}
                        </Button>
                      </XStack>
                    </YStack>
                  )
                })}
              </XStack>
            </YStack>
          )}
        </YStack>
      ) : null}

      {/* ── TAB 2: MOUNTED (LOCAL & CLOUD) ──────────────────────────────────── */}
      {activeTab === 'mounted' ? (
        <YStack data-slot="memory-panel-mounted" gap="$4">
          {/* Local Engine Endpoint Controls */}
          <YStack
            p="$3.5"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="var(--card)"
            gap="$2.5"
          >
            <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
              <XStack items="center" gap="$2">
                <HardDrive size={15} aria-hidden />
                <Text fontSize="$3" fontWeight="600" color="$ink">
                  {t('Local Hanzo Desktop Engine (hanzod)')}
                </Text>
              </XStack>
              <Badge
                label={localStatus.online ? `online · rev ${localStatus.overlay_rev}` : 'offline'}
                strong={localStatus.online}
              />
            </XStack>

            <XStack items="center" gap="$2" flexWrap="wrap">
              <YStack flex={1} minW={220} gap="$1">
                <Text fontSize="$1" color="$quiet">
                  {t('Engine URL')}
                </Text>
                <Input
                  aria-label={t('Local engine URL')}
                  data-slot="memory-engine-url-input"
                  value={engineUrl}
                  onChangeText={setEngineUrl}
                  placeholder={DEFAULT_LOCAL_MEMORY_ENGINE_URL}
                  fontSize="$2"
                />
              </YStack>
              <YStack flex={1} minW={200} gap="$1">
                <Text fontSize="$1" color="$quiet">
                  {t('Admin Bearer Token (optional, memory-only)')}
                </Text>
                <Input
                  aria-label={t('Local admin bearer token')}
                  data-slot="memory-admin-token-input"
                  type="password"
                  value={adminToken}
                  onChangeText={setAdminToken}
                  placeholder={t('HANZO_MEMORY_ADMIN_TOKEN')}
                  fontSize="$2"
                />
              </YStack>
              <XStack pt="$4" gap="$2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setLocalMemoryEngineUrl(engineUrl)
                    void refreshLocal(engineUrl)
                  }}
                >
                  <RefreshCw size={13} aria-hidden />
                  {t('Connect')}
                </Button>
              </XStack>
            </XStack>
          </YStack>

          {/* Live MVCC Summary */}
          <XStack gap="$3" flexWrap="wrap">
            <StatTile
              label={t('MVCC Overlay Rev')}
              value={localStatus.online ? `rev ${localStatus.overlay_rev}` : '—'}
              sub={localStatus.model_id || t('No local model loaded')}
            />
            <StatTile
              label={t('Mounted Banks')}
              value={localStatus.banks.length}
              sub={localStatus.supported ? t('Overlay supported') : t('Engine offline or unsupported')}
            />
            <StatTile
              label={t('Sparse Rows')}
              value={localStatus.total_sparse_rows.toLocaleString()}
              sub={`head_width=${localStatus.head_width || 0}`}
            />
            <StatTile
              label={t('Estimated Memory')}
              value={formatMemoryBytes(localStatus.total_estimated_bytes)}
              sub={
                localStatus.content_digest_sha256
                  ? `sha256 ${shortDigest(localStatus.content_digest_sha256, 12)}`
                  : t('Pure base E_0')
              }
            />
          </XStack>

          {/* Mount & MVCC Rollback Action Bar */}
          <XStack gap="$3" flexWrap="wrap">
            <YStack
              flex={2}
              minW={280}
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              gap="$2"
            >
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('Hot-Mount Local .hmem Bank')}
              </Text>
              <XStack items="center" gap="$2">
                <Input
                  aria-label={t('Local .hmem file path')}
                  data-slot="memory-mount-path-input"
                  value={mountPath}
                  onChangeText={setMountPath}
                  placeholder="/path/to/chemistry-v1.hmem"
                  flex={1}
                  fontSize="$2"
                />
                <Button
                  size="sm"
                  data-slot="memory-mount-submit"
                  disabled={!mountPath.trim() || mutatingLocal}
                  onClick={() => void handleMountLocalPath()}
                >
                  {t('Mount')}
                </Button>
              </XStack>
            </YStack>

            <YStack
              flex={1}
              minW={240}
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              gap="$2"
            >
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('MVCC Rollback (0 = Base E_0)')}
              </Text>
              <XStack items="center" gap="$2">
                <Input
                  aria-label={t('Target MVCC revision')}
                  data-slot="memory-rollback-rev-input"
                  value={rollbackRevInput}
                  onChangeText={setRollbackRevInput}
                  placeholder="0"
                  width={92}
                  fontSize="$2"
                />
                <Button
                  size="sm"
                  variant="outline"
                  data-slot="memory-rollback-submit"
                  disabled={mutatingLocal}
                  onClick={() => void handleRollbackLocal()}
                >
                  <RotateCcw size={13} aria-hidden />
                  {t('Rollback')}
                </Button>
              </XStack>
            </YStack>
          </XStack>

          {/* Mounted Banks Table */}
          {!localStatus.online ? (
            <YStack
              data-slot="memory-local-offline"
              p="$5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              gap="$2"
            >
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('Local Zen 7 engine not reachable at {url}', { url: localStatus.engine_url })}
              </Text>
              <Text fontSize="$2" color="$quiet">
                {localStatus.error ||
                  t(
                    'Launch Hanzo Desktop or start `hanzod` / `hanzo-engine serve --port 36900` to hot-mount .hmem banks locally.',
                  )}
              </Text>
            </YStack>
          ) : localStatus.banks.length === 0 ? (
            <YStack
              data-slot="memory-local-empty"
              p="$5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--card)"
              gap="$2"
            >
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('No .hmem banks mounted (running pure base E_0)')}
              </Text>
              <Text fontSize="$2" color="$quiet">
                {t(
                  'Mount a local .hmem path above or install a bank from Discover & Trade to compose sparse overlays without altering base weights.',
                )}
              </Text>
            </YStack>
          ) : (
            <YStack gap="$2.5">
              {localStatus.banks.map((bank) => (
                <XStack
                  key={`${bank.namespace}:${bank.bank_id}`}
                  data-slot={`mounted-bank-row-${bank.bank_id}`}
                  p="$3.5"
                  rounded="$3"
                  borderWidth={1}
                  borderColor="$edge"
                  bg="var(--card)"
                  items="center"
                  justify="space-between"
                  flexWrap="wrap"
                  gap="$3"
                >
                  <YStack flex={1} minW={240} gap="$1">
                    <XStack items="center" gap="$2" flexWrap="wrap">
                      <Text fontSize="$3" fontWeight="600" color="$ink" fontFamily="$mono">
                        {bank.bank_id}
                      </Text>
                      <Badge label={bank.namespace} />
                      <Badge label={bank.quant} strong />
                      <Badge label={`v${bank.version}`} />
                    </XStack>
                    <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                      {bank.sparse_rows.toLocaleString()} sparse rows · {bank.symbol_entries.toLocaleString()} symbols ·{' '}
                      {formatMemoryBytes(bank.estimated_bytes)} · sha256 {shortDigest(bank.content_sha256, 14)}
                    </Text>
                  </YStack>

                  <XStack items="center" gap="$2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setProbeBankId(bank.bank_id)
                        selectTab('test')
                      }}
                    >
                      <FlaskConical size={13} aria-hidden />
                      {t('Probe A/B')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      data-slot={`unmount-bank-${bank.bank_id}`}
                      disabled={mutatingLocal}
                      onClick={() => void handleUnmountLocal(bank.bank_id, bank.namespace)}
                    >
                      <Trash2 size={13} aria-hidden />
                      {t('Unmount')}
                    </Button>
                  </XStack>
                </XStack>
              ))}
            </YStack>
          )}
        </YStack>
      ) : null}

      {/* ── TAB 3: CREATE & TRAIN ───────────────────────────────────────────── */}
      {activeTab === 'create' ? (
        <YStack data-slot="memory-panel-create" gap="$4" maxW={900}>
          {/* Mode Switcher */}
          <XStack items="center" gap="$2" flexWrap="wrap">
            <Button
              size="sm"
              variant={createMode === 'train' ? 'default' : 'outline'}
              data-slot="create-mode-train"
              onClick={() => setCreateMode('train')}
            >
              <Cpu size={13} aria-hidden />
              {createVisibility === 'private'
                ? t('Compile Locally (hanzod :36900)')
                : t('Compile via Cloud Queue (gpu-jobs)')}
            </Button>
            <Button
              size="sm"
              variant={createMode === 'publish' ? 'default' : 'outline'}
              data-slot="create-mode-publish"
              onClick={() => setCreateMode('publish')}
            >
              <Upload size={13} aria-hidden />
              {createVisibility === 'private'
                ? t('Verify Local .hmem')
                : t('Publish Existing .hmem')}
            </Button>
          </XStack>

          <YStack
            p="$4"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="var(--card)"
            gap="$4"
          >
            {/* 1. 4-Tier Privacy & Commerce Mode Selector */}
            <YStack data-slot="memory-visibility-selector" gap="$2">
              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                <Text fontSize="$2" fontWeight="600" color="$ink">
                  {t('1. Privacy Tier & Commerce Mode')}
                </Text>
                <Badge
                  label={
                    createVisibility === 'private'
                      ? '0 bytes uploaded · Local hanzod :36900'
                      : createVisibility === 'org'
                        ? 'Hanzo IAM / PQ key wrap'
                        : createVisibility === 'public'
                          ? 'Open Standard · sanitization_sha256 required'
                          : '$AI on Market.sol · 0–10% resale royalty'
                  }
                  strong={createVisibility === 'private' || createVisibility === 'market'}
                />
              </XStack>

              <XStack gap="$2.5" flexWrap="wrap">
                {MEMORY_VISIBILITY_MODES.map((mode) => {
                  const active = createVisibility === mode
                  const meta =
                    mode === 'private'
                      ? {
                          title: t('Private (Local Only)'),
                          desc: t('Stays strictly on local Hanzo Desktop (hanzod :36900). Zero cloud upload.'),
                          icon: <Lock size={14} aria-hidden />,
                          tag: 'local-only',
                        }
                      : mode === 'org'
                        ? {
                            title: t('Org Encrypted'),
                            desc: t('Encrypted envelope scoped to org members via Hanzo IAM / PQ key wrap.'),
                            icon: <Building2 size={14} aria-hidden />,
                            tag: 'iam-pq-wrap',
                          }
                        : mode === 'public'
                          ? {
                              title: t('Public Commons'),
                              desc: t('Free open standard (Apache-2.0 / CC-BY-4.0) with verified sanitization_sha256.'),
                              icon: <Globe size={14} aria-hidden />,
                              tag: 'commons',
                            }
                          : {
                              title: t('Sell / Resell / Metered ($AI on Market.sol)'),
                              desc: t('Native $AI per-call, transferable license, 1-of-1 buyout, 0–10% creator resale royalty & PoAI enclave.'),
                              icon: <Coins size={14} aria-hidden />,
                              tag: 'Market.sol',
                            }
                  return (
                    <YStack
                      key={mode}
                      render="button"
                      data-slot={`create-visibility-${mode}`}
                      aria-pressed={active}
                      onClick={() => handleSelectVisibility(mode)}
                      flex={1}
                      minW={220}
                      p="$3"
                      rounded="$3"
                      borderWidth={1}
                      borderColor={active ? '$ink' : '$edge'}
                      bg={active ? '$raised' : 'transparent'}
                      cursor="pointer"
                      gap="$1.5"
                      hoverStyle={{ bg: active ? '$raised' : '$hover' }}
                    >
                      <XStack items="center" justify="space-between" gap="$2">
                        <XStack items="center" gap="$1.5" flex={1} minW={0}>
                          {meta.icon}
                          <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                            {meta.title}
                          </Text>
                        </XStack>
                        <Badge label={meta.tag} strong={active} />
                      </XStack>
                      <Text fontSize="$1" color="$soft" text="left">
                        {meta.desc}
                      </Text>
                    </YStack>
                  )
                })}
              </XStack>
            </YStack>

            {/* 2. File Upload + Web Crypto SHA-256 + Fail-Closed .hmem Validation */}
            <YStack gap="$2">
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {createMode === 'publish'
                  ? t('2. Select .hmem Artifact (fail-closed header validation + SHA-256)')
                  : t('2. Select Training Dataset (JSONL or Documents — hashed locally via Web Crypto)')}
              </Text>
              <XStack items="center" gap="$2" flexWrap="wrap">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={createMode === 'publish' ? '.hmem' : '.jsonl,.json,.txt,.md,.hmem'}
                  aria-label={t('Select dataset or .hmem file')}
                  data-slot="memory-file-input"
                  onChange={(e) => void handleFileChange(e)}
                  hidden
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} aria-hidden />
                  {selectedFileName ? t('Change file') : t('Choose file')}
                </Button>
                {hashingFile ? <Spinner size={16} /> : null}
                {selectedFileName ? (
                  <Text fontSize="$2" fontFamily="$mono" color="$ink">
                    {selectedFileName} ({formatMemoryBytes(selectedFileBytes?.byteLength ?? 0)})
                  </Text>
                ) : (
                  <Text fontSize="$2" color="$quiet">
                    {t('No file selected yet (or paste corpus text below)')}
                  </Text>
                )}
              </XStack>

              {selectedFileSha256 ? (
                <XStack
                  data-slot="memory-file-sha256"
                  px="$2.5"
                  py="$1.5"
                  rounded="$2"
                  bg="$sunken"
                  borderWidth={1}
                  borderColor="$edge"
                  items="center"
                  gap="$2"
                >
                  <Lock size={12} aria-hidden />
                  <Text fontSize="$1" fontFamily="$mono" color="$soft">
                    {sanitizedFileSha256
                      ? `Sanitized SHA-256: ${sanitizedFileSha256}`
                      : `Local File SHA-256: ${selectedFileSha256}`}
                  </Text>
                </XStack>
              ) : null}

              {selectedHmemCheck ? (
                <XStack
                  data-slot="memory-hmem-validation"
                  px="$2.5"
                  py="$1.5"
                  rounded="$2"
                  borderWidth={1}
                  borderColor={selectedHmemCheck.valid ? '$edge' : 'var(--border-strong)'}
                  bg={selectedHmemCheck.valid ? '$raised' : '$hover'}
                  items="center"
                  gap="$2"
                >
                  {selectedHmemCheck.valid ? (
                    <ShieldCheck size={14} aria-hidden />
                  ) : (
                    <ShieldAlert size={14} aria-hidden />
                  )}
                  <Text fontSize="$1" fontFamily="$mono" color="$ink">
                    {selectedHmemCheck.valid && selectedHmemCheck.metadata
                      ? `Valid HMEM v${selectedHmemCheck.version} · bank_id=${selectedHmemCheck.metadata.bank_id} · quant=${selectedHmemCheck.metadata.quant} · head_width=${selectedHmemCheck.metadata.head_width} · rows=${selectedHmemCheck.metadata.sparse_rows}`
                      : selectedHmemCheck.error}
                  </Text>
                </XStack>
              ) : null}
            </YStack>

            {/* 3. Live Pre-Flight Local Privacy Sanitizer Panel */}
            <YStack
              data-slot="memory-privacy-sanitizer-panel"
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor={
                sanitizationPassed
                  ? '$ink'
                  : submitBlockedBySanitizer
                    ? 'var(--border-strong)'
                    : '$edge'
              }
              bg="$sunken"
              gap="$3"
            >
              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                <XStack items="center" gap="$2">
                  {sanitizationPassed ? (
                    <ShieldCheck size={15} aria-hidden />
                  ) : (
                    <ShieldAlert size={15} aria-hidden />
                  )}
                  <YStack gap={1}>
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {t('3. Live Pre-Flight Privacy Sanitizer (100% Local On-Device)')}
                    </Text>
                    <Text fontSize="$1" color="$quiet">
                      {t(
                        'Redacts secrets, PII, custom terms, and duplicate passages before a single byte leaves this device.',
                      )}
                    </Text>
                  </YStack>
                </XStack>

                <Badge
                  slot="sanitizer-gate-status"
                  label={
                    sanitizationPassed
                      ? 'shareSafe=true · Verified'
                      : requiresSanitization
                        ? 'Required before Org / Public / Market'
                        : 'Optional for Private Local'
                  }
                  strong={sanitizationPassed}
                />
              </XStack>

              <YStack gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Corpus Text to Audit & Sanitize (auto-loaded from file or paste directly)')}
                </Text>
                <Textarea
                  aria-label={t('Corpus text for local privacy sanitization')}
                  data-slot="memory-sanitizer-corpus-input"
                  value={corpusText}
                  onChangeText={(next) => {
                    setCorpusText(next)
                    invalidateSanitization()
                  }}
                  rows={4}
                  placeholder={t(
                    'Paste JSONL or document text here, or select a file above to scan locally for keys, PEMs, JWTs, SSNs, credit cards, emails, phones, IPv4, and custom terms…',
                  )}
                  fontSize="$2"
                />
              </YStack>

              <YStack gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Custom Redaction Terms (comma or newline separated — company, client, or patient names)')}
                </Text>
                <Input
                  aria-label={t('Custom redaction terms')}
                  data-slot="memory-sanitizer-custom-terms"
                  value={customTermsInput}
                  onChangeText={(next) => {
                    setCustomTermsInput(next)
                    invalidateSanitization()
                  }}
                  placeholder={t('Acme Corp, Jane Doe, Project Apollo, Patient-402')}
                  fontSize="$2"
                />
              </YStack>

              <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                <XStack items="center" gap="$1.5" flexWrap="wrap">
                  {(
                    [
                      {
                        key: 'secrets',
                        label: t('Redact Secrets'),
                        on: redactSecrets,
                        toggle: () => {
                          setRedactSecrets((v) => !v)
                          invalidateSanitization()
                        },
                      },
                      {
                        key: 'pii',
                        label: t('Redact PII'),
                        on: redactPii,
                        toggle: () => {
                          setRedactPii((v) => !v)
                          invalidateSanitization()
                        },
                      },
                      {
                        key: 'dedup',
                        label: t('Dedup Lines'),
                        on: dedupLines,
                        toggle: () => {
                          setDedupLines((v) => !v)
                          invalidateSanitization()
                        },
                      },
                    ] as const
                  ).map((opt) => (
                    <XStack
                      key={opt.key}
                      render="button"
                      data-slot={`sanitizer-toggle-${opt.key}`}
                      aria-pressed={opt.on}
                      onClick={opt.toggle}
                      px="$2.5"
                      py="$1"
                      rounded="$2"
                      borderWidth={1}
                      borderColor={opt.on ? '$ink' : '$edge'}
                      bg={opt.on ? '$raised' : 'transparent'}
                      cursor="pointer"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color={opt.on ? '$ink' : '$soft'}>
                        {opt.on ? `✓ ${opt.label}` : opt.label}
                      </Text>
                    </XStack>
                  ))}
                </XStack>

                <Button
                  size="sm"
                  variant={sanitizationPassed ? 'outline' : 'default'}
                  data-slot="memory-run-sanitizer"
                  disabled={sanitizing || hashingFile}
                  onClick={() => void handleRunSanitizer()}
                >
                  {sanitizing ? <Spinner size={14} /> : <Sparkles size={13} aria-hidden />}
                  {sanitizing ? t('Sanitizing Locally…') : t('Run Local Privacy Sanitizer')}
                </Button>
              </XStack>

              {/* Exact Redaction Counts & sanitization_sha256 Badge */}
              {sanitizationResult ? (
                <YStack data-slot="memory-sanitizer-results" gap="$2.5">
                  <XStack gap="$2" flexWrap="wrap">
                    <StatTile
                      label={t('Secrets Redacted')}
                      value={sanitizationResult.counts.secrets}
                      sub={`${sanitizationResult.verification.remainingSecrets} remaining`}
                    />
                    <StatTile
                      label={t('PII Redacted')}
                      value={sanitizationResult.counts.pii}
                      sub={`${sanitizationResult.verification.remainingPii} remaining`}
                    />
                    <StatTile
                      label={t('Custom Terms')}
                      value={sanitizationResult.counts.custom}
                      sub={`${sanitizationResult.verification.remainingCustomTerms} remaining`}
                    />
                    <StatTile
                      label={t('Duplicates Removed')}
                      value={sanitizationResult.counts.duplicates}
                      sub={`${sanitizationResult.report.outputLines} output lines`}
                    />
                  </XStack>

                  <XStack items="center" gap="$2" flexWrap="wrap">
                    <Badge
                      slot="memory-sanitization-sha256"
                      label={`sanitization_sha256: ${shortDigest(sanitizationResult.sanitizationSha256, 20)}`}
                      strong={sanitizationResult.shareSafe}
                    />
                    <Badge
                      slot="memory-sanitization-audit"
                      label={
                        sanitizationResult.shareSafe
                          ? 'Audit PASS · 0 unredacted secrets/PII'
                          : `Audit BLOCKED · ${sanitizationResult.verification.remainingSecrets} secrets / ${sanitizationResult.verification.remainingPii} PII remaining`
                      }
                      strong={sanitizationResult.shareSafe}
                    />
                  </XStack>
                </YStack>
              ) : null}

              {submitBlockedBySanitizer ? (
                <XStack
                  data-slot="memory-fail-closed-gate"
                  px="$2.5"
                  py="$2"
                  rounded="$2"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  bg="$hover"
                  items="center"
                  gap="$2"
                >
                  <ShieldAlert size={14} aria-hidden />
                  <Text fontSize="$1" color="$ink" flex={1}>
                    {t(
                      'Fail-closed gate active: Org Encrypted, Public Commons, and Sell / Resell submission is disabled until Local Privacy Sanitizer passes with shareSafe=true and 0 unredacted secrets/PII.',
                    )}
                  </Text>
                </XStack>
              ) : null}
            </YStack>

            {/* 4. Name, Base Model & Description */}
            <XStack gap="$3" flexWrap="wrap">
              <YStack flex={1} minW={240} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Bank Name')}
                </Text>
                <Input
                  aria-label={t('Bank name')}
                  data-slot="memory-create-name"
                  value={createName}
                  onChangeText={setCreateName}
                  placeholder="Organic Chemistry Synthesis v1"
                  fontSize="$2"
                />
              </YStack>
              <YStack flex={1} minW={200} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Target Base Model')}
                </Text>
                <Input
                  aria-label={t('Target base model')}
                  value={createBaseModel}
                  onChangeText={setCreateBaseModel}
                  placeholder="zen7"
                  fontSize="$2"
                />
              </YStack>
            </XStack>

            <YStack gap="$1">
              <Text fontSize="$1" color="$soft">
                {t('Description')}
              </Text>
              <Textarea
                aria-label={t('Bank description')}
                value={createDescription}
                onChangeText={setCreateDescription}
                rows={2}
                placeholder={t('Concise scope of knowledge encoded in this .hmem bank…')}
                fontSize="$2"
              />
            </YStack>

            {/* Domain Slug */}
            <YStack gap="$1.5">
              <Text fontSize="$1" color="$soft">
                {t('Domain Slug (pick preset or enter custom slug e.g. enterprise.docs)')}
              </Text>
              <XStack items="center" gap="$1.5" flexWrap="wrap">
                {MEMORY_DOMAIN_SLUGS.map((slug) => {
                  const on = createDomain === slug
                  return (
                    <XStack
                      key={slug}
                      render="button"
                      onClick={() => setCreateDomain(slug)}
                      px="$2"
                      py="$1"
                      rounded="$2"
                      borderWidth={1}
                      borderColor={on ? '$ink' : '$edge'}
                      bg={on ? '$raised' : 'transparent'}
                      cursor="pointer"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color={on ? '$ink' : '$soft'}>
                        {slug}
                      </Text>
                    </XStack>
                  )
                })}
              </XStack>
              <Input
                aria-label={t('Custom domain slug')}
                data-slot="memory-create-domain"
                value={createDomain}
                onChangeText={setCreateDomain}
                placeholder="science.chemistry"
                fontSize="$2"
              />
            </YStack>

            {/* Quantization & SPDX License */}
            <XStack gap="$4" flexWrap="wrap">
              <YStack gap="$1.5">
                <Text fontSize="$1" color="$soft">
                  {t('Quantization')}
                </Text>
                <XStack gap="$1.5">
                  {MEMORY_QUANTIZATIONS.map((q) => {
                    const on = createQuant === q
                    return (
                      <XStack
                        key={q}
                        render="button"
                        data-slot={`create-quant-${q}`}
                        onClick={() => setCreateQuant(q)}
                        px="$2.5"
                        py="$1"
                        rounded="$2"
                        borderWidth={1}
                        borderColor={on ? '$ink' : '$edge'}
                        bg={on ? '$raised' : 'transparent'}
                        cursor="pointer"
                      >
                        <Text fontSize="$1" fontFamily="$mono" color={on ? '$ink' : '$soft'}>
                          {q}
                        </Text>
                      </XStack>
                    )
                  })}
                </XStack>
              </YStack>

              <YStack gap="$1.5" flex={1} minW={240}>
                <Text fontSize="$1" color="$soft">
                  {createVisibility === 'public'
                    ? t('SPDX Open Standard License (Public Commons)')
                    : t('SPDX License')}
                </Text>
                <XStack gap="$1.5" flexWrap="wrap">
                  {(createVisibility === 'public' ? MEMORY_PUBLIC_LICENSES : MEMORY_LICENSES).map(
                    (lic) => {
                      const on = createLicense === lic
                      return (
                        <XStack
                          key={lic}
                          render="button"
                          data-slot={`create-license-${lic}`}
                          onClick={() => setCreateLicense(lic)}
                          px="$2.5"
                          py="$1"
                          rounded="$2"
                          borderWidth={1}
                          borderColor={on ? '$ink' : '$edge'}
                          bg={on ? '$raised' : 'transparent'}
                          cursor="pointer"
                        >
                          <Text fontSize="$1" fontFamily="$mono" color={on ? '$ink' : '$soft'}>
                            {lic}
                          </Text>
                        </XStack>
                      )
                    },
                  )}
                </XStack>
              </YStack>
            </XStack>

            {/* 5. Market.sol $AI Pricing, Secondary Resale Royalty (0-10%) & Blind Metered Serving */}
            {createVisibility === 'market' ? (
              <YStack
                data-slot="memory-market-commerce-panel"
                p="$3.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="$sunken"
                gap="$3"
              >
                <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                  <XStack items="center" gap="$1.5">
                    <Coins size={14} aria-hidden />
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {t('Market.sol Native $AI Pricing & Secondary Resale Controls')}
                    </Text>
                  </XStack>
                  <Badge
                    label={`Split ${MEMORY_REVENUE_SPLIT.creator}% Creator / ${MEMORY_REVENUE_SPLIT.validator}% Validator / ${MEMORY_REVENUE_SPLIT.protocol}% Protocol`}
                  />
                </XStack>

                <XStack gap="$3" flexWrap="wrap">
                  <YStack flex={1} minW={180} gap="$1">
                    <Text fontSize="$1" color="$soft">
                      {t('Per-Call Price ($AI)')}
                    </Text>
                    <Input
                      aria-label={t('Per-call price in $AI')}
                      data-slot="create-price-per-call-ai"
                      value={createPricePerCallAi}
                      onChangeText={setCreatePricePerCallAi}
                      placeholder="0.005"
                      fontSize="$2"
                    />
                  </YStack>

                  <YStack flex={1} minW={180} gap="$1">
                    <Text fontSize="$1" color="$soft">
                      {t('Transferable License ($AI)')}
                    </Text>
                    <Input
                      aria-label={t('Transferable license price in $AI')}
                      data-slot="create-license-price-ai"
                      value={createLicensePriceAi}
                      onChangeText={setCreateLicensePriceAi}
                      placeholder="49"
                      fontSize="$2"
                    />
                  </YStack>

                  <YStack flex={1} minW={180} gap="$1">
                    <Text fontSize="$1" color="$soft">
                      {t('1-of-1 Buyout Price ($AI)')}
                    </Text>
                    <Input
                      aria-label={t('1-of-1 buyout price in $AI')}
                      data-slot="create-buyout-price-ai"
                      value={createBuyoutPriceAi}
                      onChangeText={setCreateBuyoutPriceAi}
                      placeholder="2500"
                      fontSize="$2"
                    />
                  </YStack>
                </XStack>

                {/* Secondary Creator Resale Royalty (0-10%) */}
                <YStack gap="$1.5">
                  <XStack items="center" justify="space-between" flexWrap="wrap" gap="$2">
                    <Text fontSize="$1" color="$soft">
                      {t('Secondary Creator Resale Royalty (0–{max}% on Market.sol transfers)', {
                        max: String(MAX_RESALE_ROYALTY_PCT),
                      })}
                    </Text>
                    <Badge
                      slot="create-resale-royalty-badge"
                      label={
                        Number.isFinite(Number(createResaleRoyaltyPct)) &&
                        Number(createResaleRoyaltyPct) >= 0 &&
                        Number(createResaleRoyaltyPct) <= MAX_RESALE_ROYALTY_PCT
                          ? `${Number(createResaleRoyaltyPct).toFixed(1)}% (${Math.round(Number(createResaleRoyaltyPct) * 100)} bps)`
                          : `Invalid (must be 0–${MAX_RESALE_ROYALTY_PCT}%)`
                      }
                      strong
                    />
                  </XStack>

                  <XStack items="center" gap="$1.5" flexWrap="wrap">
                    {MEMORY_RESALE_ROYALTY_PRESETS.map((pct) => {
                      const on = Number(createResaleRoyaltyPct) === pct
                      return (
                        <XStack
                          key={pct}
                          render="button"
                          data-slot={`create-royalty-${pct}`}
                          onClick={() => setCreateResaleRoyaltyPct(String(pct))}
                          px="$2.5"
                          py="$1"
                          rounded="$2"
                          borderWidth={1}
                          borderColor={on ? '$ink' : '$edge'}
                          bg={on ? '$raised' : 'transparent'}
                          cursor="pointer"
                        >
                          <Text fontSize="$1" fontFamily="$mono" color={on ? '$ink' : '$soft'}>
                            {pct}%
                          </Text>
                        </XStack>
                      )
                    })}
                    <Input
                      aria-label={t('Secondary creator resale royalty percentage')}
                      data-slot="create-resale-royalty-input"
                      value={createResaleRoyaltyPct}
                      onChangeText={setCreateResaleRoyaltyPct}
                      placeholder="5"
                      width={88}
                      fontSize="$2"
                    />
                  </XStack>
                </YStack>

                {/* Blind Metered Serving Toggle */}
                <XStack
                  render="button"
                  data-slot="create-blind-metered-toggle"
                  aria-pressed={createBlindMeteredServing}
                  onClick={() => setCreateBlindMeteredServing((v) => !v)}
                  p="$3"
                  rounded="$2"
                  borderWidth={1}
                  borderColor={createBlindMeteredServing ? '$ink' : '$edge'}
                  bg={createBlindMeteredServing ? '$raised' : 'transparent'}
                  cursor="pointer"
                  items="center"
                  justify="space-between"
                  gap="$3"
                >
                  <XStack items="center" gap="$2" flex={1} minW={0}>
                    <EyeOff size={15} aria-hidden />
                    <YStack gap={1} flex={1} minW={0}>
                      <Text fontSize="$2" fontWeight="600" color="$ink" text="left">
                        {t('Blind Metered Serving (PoAI Enclave)')}
                      </Text>
                      <Text fontSize="$1" color="$soft" text="left">
                        {t(
                          'Keep weights encrypted inside a PoAI enclave — buyers pay per-call in $AI without downloading .hmem weights.',
                        )}
                      </Text>
                    </YStack>
                  </XStack>
                  <Badge
                    label={createBlindMeteredServing ? 'Enabled' : 'Disabled'}
                    strong={createBlindMeteredServing}
                  />
                </XStack>
              </YStack>
            ) : createVisibility === 'org' ? (
              <XStack
                data-slot="memory-org-envelope-note"
                px="$3"
                py="$2.5"
                rounded="$2"
                borderWidth={1}
                borderColor="$edge"
                bg="$sunken"
                items="center"
                gap="$2"
              >
                <Building2 size={14} aria-hidden />
                <Text fontSize="$1" color="$soft" flex={1}>
                  {t(
                    'Org Encrypted mode wraps this .hmem bank in a Hanzo IAM post-quantum key envelope accessible only to authenticated members of your organization.',
                  )}
                </Text>
              </XStack>
            ) : null}

            <XStack items="center" justify="flex-end" gap="$2" pt="$1">
              <Button
                size="sm"
                data-slot="memory-create-submit"
                disabled={submittingCreate || hashingFile || sanitizing || submitBlockedBySanitizer}
                onClick={() => void handleCreateSubmit()}
              >
                {submittingCreate
                  ? t('Submitting…')
                  : createVisibility === 'private'
                    ? createMode === 'publish'
                      ? t('Verify Local .hmem (Zero Upload)')
                      : t('Compile Locally on hanzod :36900')
                    : createMode === 'publish'
                      ? createVisibility === 'market'
                        ? t('List .hmem on Market.sol ($AI)')
                        : createVisibility === 'org'
                          ? t('Publish Org Encrypted .hmem')
                          : t('Publish to Public Commons')
                      : createVisibility === 'market'
                        ? t('Queue & List on Market.sol ($AI)')
                        : t('Queue Compilation on gpu-jobs')}
              </Button>
            </XStack>
          </YStack>

          {/* Live Receipt Cards */}
          {localPrivateReceipt ? (
            <YStack
              data-slot="memory-local-private-receipt"
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="$ink"
              bg="$raised"
              gap="$1.5"
            >
              <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
                <Text fontSize="$2" fontWeight="600" color="$ink">
                  {t('Private Local-Only Receipt (0 Bytes Uploaded to Cloud)')}
                </Text>
                <Badge label={`local_only · ${localPrivateReceipt.status}`} strong />
              </XStack>
              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                engine={localPrivateReceipt.engine_url} · job={localPrivateReceipt.job_id} · domain={localPrivateReceipt.domain}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                command={localPrivateReceipt.command}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                dataset_sha256={localPrivateReceipt.dataset_sha256}
                {localPrivateReceipt.sanitization_sha256
                  ? ` · sanitization_sha256=${localPrivateReceipt.sanitization_sha256}`
                  : ''}
              </Text>
              {localPrivateReceipt.note ? (
                <Text fontSize="$1" color="$soft">
                  {localPrivateReceipt.note}
                </Text>
              ) : null}
            </YStack>
          ) : null}

          {queuedJob ? (
            <YStack
              data-slot="memory-queued-job-receipt"
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="$raised"
              gap="$1.5"
            >
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('Training Job Queued')}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                command={queuedJob.command} · namespace={queuedJob.namespace} · id={queuedJob.id} · status={queuedJob.status}
                {queuedJob.visibility ? ` · visibility=${queuedJob.visibility}` : ''}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$quiet">
                dataset_sha256={queuedJob.dataset_sha256}
                {queuedJob.sanitization_sha256
                  ? ` · sanitization_sha256=${queuedJob.sanitization_sha256}`
                  : ''}
              </Text>
            </YStack>
          ) : null}

          {publishedBank ? (
            <YStack
              data-slot="memory-published-bank-receipt"
              p="$3.5"
              rounded="$3"
              borderWidth={1}
              borderColor="$edge"
              bg="$raised"
              gap="$1.5"
            >
              <Text fontSize="$2" fontWeight="600" color="$ink">
                {t('Bank Published to Cloud Registry')}
              </Text>
              <Text fontSize="$1" fontFamily="$mono" color="$soft">
                {publishedBank.namespace}/{publishedBank.bank_id} · {publishedBank.domain} · {publishedBank.spdx_license}
              </Text>
            </YStack>
          ) : null}
        </YStack>
      ) : null}

      {/* ── TAB 4: TEST & MASTERY (A/B TRANSFER LAB) ────────────────────────── */}
      {activeTab === 'test' ? (
        <YStack data-slot="memory-panel-test" gap="$4">
          <YStack
            p="$4"
            rounded="$3"
            borderWidth={1}
            borderColor="$edge"
            bg="var(--card)"
            gap="$3"
          >
            <YStack gap={2}>
              <Text fontSize="$3" fontWeight="600" color="$ink">
                {t('A/B Knowledge Transfer & Zero-Forgetting Lab')}
              </Text>
              <Text fontSize="$2" color="$quiet">
                {t(
                  'Runs each prompt twice against {url}/v1/chat/completions: Base Zen 7 (E_0) vs Zen 7 with memory_banks: [bankId].',
                  { url: engineUrl },
                )}
              </Text>
            </YStack>

            {/* Quick Bank Selector Pills */}
            {availableProbeBanks.length > 0 ? (
              <XStack items="center" gap="$1.5" flexWrap="wrap">
                {availableProbeBanks.slice(0, 10).map((b) => {
                  const on = probeBankId === b.id
                  return (
                    <XStack
                      key={b.id}
                      render="button"
                      onClick={() => setProbeBankId(b.id)}
                      px="$2"
                      py="$1"
                      rounded="$2"
                      borderWidth={1}
                      borderColor={on ? '$ink' : '$edge'}
                      bg={on ? '$raised' : 'transparent'}
                      cursor="pointer"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color={on ? '$ink' : '$soft'}>
                        {b.label}
                      </Text>
                    </XStack>
                  )
                })}
              </XStack>
            ) : null}

            <XStack gap="$3" flexWrap="wrap">
              <YStack flex={1} minW={220} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Memory Bank ID (memory_banks: [bankId])')}
                </Text>
                <Input
                  aria-label={t('Probe bank ID')}
                  data-slot="memory-probe-bank-input"
                  value={probeBankId}
                  onChangeText={setProbeBankId}
                  placeholder="chemistry-v1"
                  fontSize="$2"
                />
              </YStack>
              <YStack flex={1} minW={200} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Model ID')}
                </Text>
                <Input
                  aria-label={t('Probe model ID')}
                  data-slot="memory-probe-model-input"
                  value={probeModel}
                  onChangeText={setProbeModel}
                  placeholder={localStatus.model_id || 'zen7'}
                  fontSize="$2"
                />
              </YStack>
            </XStack>

            <XStack gap="$3" flexWrap="wrap">
              <YStack flex={1} minW={280} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Domain Question (tests knowledge transfer)')}
                </Text>
                <Textarea
                  aria-label={t('Domain prompt')}
                  data-slot="memory-probe-domain-prompt"
                  value={domainPrompt}
                  onChangeText={setDomainPrompt}
                  rows={3}
                  placeholder={t('Ask a specific question covered by this .hmem bank…')}
                  fontSize="$2"
                />
              </YStack>

              <YStack flex={1} minW={280} gap="$1">
                <Text fontSize="$1" color="$soft">
                  {t('Unrelated Control Prompt (optional — verifies zero forgetting / zero drift)')}
                </Text>
                <Textarea
                  aria-label={t('Unrelated control prompt')}
                  data-slot="memory-probe-control-prompt"
                  value={controlPrompt}
                  onChangeText={setControlPrompt}
                  rows={3}
                  placeholder={t('Ask an unrelated question to verify zero drift on Base E_0…')}
                  fontSize="$2"
                />
              </YStack>
            </XStack>

            <XStack items="center" justify="flex-end" gap="$2">
              <Button
                size="sm"
                data-slot="memory-probe-run"
                disabled={probing || !probeBankId.trim() || !domainPrompt.trim()}
                onClick={() => void handleRunABProbe()}
              >
                {probing ? <Spinner size={14} /> : <Play size={13} aria-hidden />}
                {probing ? t('Running A/B Probe…') : t('Run A/B Mastery Probe')}
              </Button>
            </XStack>

            {probeError ? (
              <XStack
                role="alert"
                p="$2.5"
                rounded="$2"
                borderWidth={1}
                borderColor="var(--border-strong)"
                bg="$hover"
                items="center"
                gap="$2"
              >
                <ShieldAlert size={14} aria-hidden />
                <Text fontSize="$2" color="$ink">
                  {probeError}
                </Text>
              </XStack>
            ) : null}
          </YStack>

          {/* Live Side-by-Side A/B Diff Results */}
          {probeResult ? (
            <YStack data-slot="memory-probe-results" gap="$3">
              {/* Verification Banner */}
              <XStack gap="$3" flexWrap="wrap">
                <StatTile
                  label={t('Knowledge Transfer')}
                  value={probeResult.transfer_detected ? t('Delta Detected') : t('Identical')}
                  sub={`+${probeResult.domain.diff.added_words.length} / -${probeResult.domain.diff.removed_words.length} words`}
                />
                <StatTile
                  label={t('Control Drift')}
                  value={
                    probeResult.zero_drift_verified === null
                      ? t('Not Run')
                      : probeResult.zero_drift_verified
                        ? t('Zero Drift (Exact)')
                        : t('Drift Detected')
                  }
                  sub={probeResult.control ? t('Unrelated control prompt') : t('Add a control prompt above')}
                />
                <StatTile
                  label={t('Overlay Rev')}
                  value={probeResult.domain.overlay_rev !== null ? `rev ${probeResult.domain.overlay_rev}` : 'n/a'}
                  sub={`bank: ${probeResult.domain.bank_id}`}
                />
                <StatTile
                  label={t('Memory Usage')}
                  value={
                    probeResult.domain.x_hanzo_memory_usage?.sparse_rows_hit !== undefined
                      ? `${probeResult.domain.x_hanzo_memory_usage.sparse_rows_hit} rows hit`
                      : probeResult.domain.x_hanzo_memory_usage
                        ? t('Active')
                        : '—'
                  }
                  sub={
                    probeResult.domain.x_hanzo_memory_usage?.metered_cost_usd !== undefined
                      ? `$${probeResult.domain.x_hanzo_memory_usage.metered_cost_usd.toFixed(6)}`
                      : `latency ${probeResult.domain.with_bank.latency_ms}ms`
                  }
                />
              </XStack>

              {/* Domain Prompt Side-by-Side */}
              <YStack gap="$2">
                <Text fontSize="$2" fontWeight="600" color="$ink">
                  {t('Domain Prompt Comparison')}
                </Text>
                <XStack gap="$3" flexWrap="wrap">
                  <YStack
                    flex={1}
                    minW={280}
                    p="$3.5"
                    rounded="$3"
                    borderWidth={1}
                    borderColor="$edge"
                    bg="var(--card)"
                    gap="$2"
                  >
                    <XStack items="center" justify="space-between">
                      <Text fontSize="$2" fontWeight="600" color="$ink">
                        {t('Base Zen 7 (E_0)')}
                      </Text>
                      <Badge label={`${probeResult.domain.base.latency_ms}ms`} />
                    </XStack>
                    <Text fontSize="$2" color="$ink" whiteSpace="pre-wrap">
                      {probeResult.domain.base.content || t('(empty response)')}
                    </Text>
                  </YStack>

                  <YStack
                    flex={1}
                    minW={280}
                    p="$3.5"
                    rounded="$3"
                    borderWidth={1}
                    borderColor="$ink"
                    bg="$raised"
                    gap="$2"
                  >
                    <XStack items="center" justify="space-between" flexWrap="wrap" gap="$1.5">
                      <Text fontSize="$2" fontWeight="600" color="$ink">
                        {t('Zen 7 + {bank}', { bank: probeResult.domain.bank_id })}
                      </Text>
                      <XStack gap="$1.5">
                        {probeResult.domain.overlay_rev !== null ? (
                          <Badge label={`rev ${probeResult.domain.overlay_rev}`} strong />
                        ) : null}
                        <Badge label={`${probeResult.domain.with_bank.latency_ms}ms`} />
                      </XStack>
                    </XStack>
                    <Text fontSize="$2" color="$ink" whiteSpace="pre-wrap">
                      {probeResult.domain.with_bank.content || t('(empty response)')}
                    </Text>
                    {probeResult.domain.x_hanzo_memory_usage ? (
                      <YStack
                        mt="$1"
                        p="$2"
                        rounded="$2"
                        bg="$sunken"
                        borderWidth={1}
                        borderColor="$edge"
                      >
                        <Text fontSize="$1" fontFamily="$mono" color="$soft">
                          x_hanzo_memory_usage:{' '}
                          {JSON.stringify(probeResult.domain.x_hanzo_memory_usage.raw)}
                        </Text>
                      </YStack>
                    ) : null}
                  </YStack>
                </XStack>
              </YStack>

              {/* Control Prompt Side-by-Side (when provided) */}
              {probeResult.control ? (
                <YStack gap="$2">
                  <XStack items="center" gap="$2">
                    <Text fontSize="$2" fontWeight="600" color="$ink">
                      {t('Unrelated Control Prompt Comparison')}
                    </Text>
                    <Badge
                      label={
                        probeResult.control.diff.exact_match
                          ? t('Exact Match — Zero Drift')
                          : t('Response Differed')
                      }
                      strong={probeResult.control.diff.exact_match}
                    />
                  </XStack>
                  <XStack gap="$3" flexWrap="wrap">
                    <YStack
                      flex={1}
                      minW={280}
                      p="$3.5"
                      rounded="$3"
                      borderWidth={1}
                      borderColor="$edge"
                      bg="var(--card)"
                      gap="$1.5"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        Base Zen 7 (E_0)
                      </Text>
                      <Text fontSize="$2" color="$ink" whiteSpace="pre-wrap">
                        {probeResult.control.base.content || t('(empty response)')}
                      </Text>
                    </YStack>
                    <YStack
                      flex={1}
                      minW={280}
                      p="$3.5"
                      rounded="$3"
                      borderWidth={1}
                      borderColor="$edge"
                      bg="var(--card)"
                      gap="$1.5"
                    >
                      <Text fontSize="$1" fontFamily="$mono" color="$soft">
                        Zen 7 + {probeResult.control.bank_id}
                      </Text>
                      <Text fontSize="$2" color="$ink" whiteSpace="pre-wrap">
                        {probeResult.control.with_bank.content || t('(empty response)')}
                      </Text>
                    </YStack>
                  </XStack>
                </YStack>
              ) : null}
            </YStack>
          ) : null}
        </YStack>
      ) : null}

      {activeTab === 'research' ? (
        <ResearchCurvePanel
          engineUrl={engineUrl}
          localOverlayRev={localStatus.online ? localStatus.overlay_rev : null}
        />
      ) : null}
    </YStack>
  )
}

export default MemoryStudio
