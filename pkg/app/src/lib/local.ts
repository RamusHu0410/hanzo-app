// A signed-out turn answered by the host (`configure({ local })`): what it is sent.

import { words } from '@hanzo/ui/chat/pure'

/** A file a part came from, as the turn's chip names it. */
export interface Source {
  id: string
  name: string
  type: string
  size: number
}

/**
 * One part of a turn that carries more than words (OpenAI's shape): text, or a picture as a data URL.
 * A part read from a file the reader attached says which (`file`), for the turn's chip; a host may ignore it.
 */
export type Part = { type: 'text'; text: string; file?: Source } | { type: 'image_url'; image_url: { url: string }; file?: Source }

/** One turn of the conversation the host's engine is asked to continue: words, or parts when files came with it. */
export interface Turn {
  role: 'user' | 'assistant'
  content: string | Part[]
}

// What a signed-out reader's own files are read as, with no workspace to hold them: a picture goes with
// the turn as itself, a text file as its text; anything else needs the workspace, so it says so.
const TEXT = /^(text\/|application\/(json|xml|javascript|x-yaml|yaml|x-sh|sql|toml)$)/
const TEXT_NAME = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|ya?ml|toml|ini|log|html?|css|js|jsx|ts|tsx|py|rb|go|rs|java|kt|swift|c|h|cpp|hpp|cs|php|sh|sql)$/i
const IMAGE_NAME = /\.(png|jpe?g|gif|webp|avif|svg)$/i
export const TEXT_MAX = 1024 * 1024
export const IMAGE_MAX = 10 * 1024 * 1024
/** The most of a text file that goes with a turn. */
const TEXT_SENT = 100_000

/** How `file` can be read with no session: 'image', 'text', or a sentence saying why not. */
export function localRead(file: { name: string; type: string; size: number }): 'image' | 'text' | string {
  if (file.type.startsWith('image/') || (!file.type && IMAGE_NAME.test(file.name)))
    return file.size <= IMAGE_MAX ? 'image' : `${file.name} is too large to attach without signing in (pictures up to 10 MB).`
  if (TEXT.test(file.type) || TEXT_NAME.test(file.name))
    return file.size <= TEXT_MAX ? 'text' : `${file.name} is too large to attach without signing in (text files up to 1 MB).`
  return `Sign in to attach ${file.name}: without an account only pictures and text files can be read here.`
}

/** The parts a held file goes with: a text file as its name and text (saying when it was cut), a picture as its data URL. */
export function partOf(file: Source, read: { text: string } | { image: string }): Part {
  if ('image' in read) return { type: 'image_url', image_url: { url: read.image }, file }
  const cut = read.text.length > TEXT_SENT
  return { type: 'text', text: `${file.name}${cut ? ` (first ${TEXT_SENT.toLocaleString('en-US')} characters)` : ''}:\n${read.text.slice(0, TEXT_SENT)}`, file }
}

/** The parts of `content` that came from attached files: what a retry or an edit sends again. */
export const filesOf = (content: unknown): Part[] => (Array.isArray(content) ? (content as Part[]).filter((p) => p?.file) : [])

/** A question's own words: its text part, with the files' parts left out. */
export const askedOf = (content: readonly Part[]): string => content.find((p): p is Extract<Part, { type: 'text' }> => p.type === 'text' && !p.file)?.text ?? ''

/**
 * The conversation so far and the new question: the turns that said something
 * (a placeholder, a stop or a failure says nothing the engine should hear), then `question` with the
 * parts of the files that came with it. An earlier question keeps its files' parts.
 */
export function conversation(held: ReadonlyArray<{ role: string; content?: unknown }>, question: string, silent: (said: string) => boolean, attached: readonly Part[] = []): Turn[] {
  const said: Turn[] = []
  for (const turn of held) {
    if (turn.role === 'user' && filesOf(turn.content).length) {
      said.push({ role: 'user', content: turn.content as Part[] })
      continue
    }
    const content = words(turn.content as Parameters<typeof words>[0]).trim()
    if ((turn.role === 'user' || turn.role === 'assistant') && content && !silent(content)) said.push({ role: turn.role, content })
  }
  return [...said, { role: 'user', content: attached.length ? [{ type: 'text', text: question }, ...attached] : question }]
}

// ---------------------------------------------------------------------------
// Unified Local Private AI — Zen 7 4-Variant Model Registry
// ---------------------------------------------------------------------------

const GIB = 1024 * 1024 * 1024

export type Zen7VariantId = 'zen7' | 'zen7-mini' | 'zen7-coder' | 'zen7-cyber'

export type LocalAccelerator = 'metal' | 'cuda' | 'rocm' | 'cpu'

export type Zen7ReleaseStage = 'ga' | 'private-alpha'

export interface LocalQuantTier {
  quantization: string
  format: 'gguf' | 'afq'
  minMemoryBytes: number
  estimatedMemoryBytes: number
  accelerators: readonly LocalAccelerator[]
  label: string
}

export interface LocalSpeculativeConfig {
  defaultMode: 'adaptive-mtp'
  drafterRevision: 'e45bb9529'
  mtpDepth: 2
  adaptiveGuard: boolean
  dflash2OptIn: boolean
  dflash2BlockSize: number
  statusLabel: string
}

export interface LocalNeuralMemoryConfig {
  format: 'ZMDB v2'
  formatVersion: 2
  persistent: boolean
  privateLocalOnly: boolean
  namespacePrefix: string
  failClosedNamespace: boolean
  sha256Verified: boolean
  indicatorLabel: string
}

export interface LocalRolloutPolicy {
  sha256RevisionPinned: boolean
  revisionPinAlgorithm: 'sha256'
  atomicUpgrade: boolean
  rollbackSupported: boolean
  channel: 'stable' | 'private-alpha'
}

export interface LocalModelCapabilities {
  streamingReasoning: boolean
  toolCalling: boolean
}

export interface LocalZen7Variant {
  id: Zen7VariantId
  name: string
  repo: string
  family: 'zen7'
  summary: string
  releaseStage: Zen7ReleaseStage
  authorizedOnly: boolean
  policyEngine?: 'kai/nio'
  capabilities: LocalModelCapabilities
  neuralMemory: LocalNeuralMemoryConfig
  speculative: LocalSpeculativeConfig
  rollout: LocalRolloutPolicy
  quantTiers: readonly LocalQuantTier[]
  defaultQuantization: string
}

const DEFAULT_SPECULATIVE: LocalSpeculativeConfig = {
  defaultMode: 'adaptive-mtp',
  drafterRevision: 'e45bb9529',
  mtpDepth: 2,
  adaptiveGuard: true,
  dflash2OptIn: true,
  dflash2BlockSize: 8,
  statusLabel: 'Adaptive MTP-2 · DFlash2 opt-in',
}

const STANDARD_QUANT_TIERS: readonly LocalQuantTier[] = [
  {
    quantization: 'PQ2_0',
    format: 'gguf',
    minMemoryBytes: 12 * GIB,
    estimatedMemoryBytes: 10 * GIB,
    accelerators: ['metal', 'cuda', 'rocm', 'cpu'],
    label: 'PQ2_0 (12 GB+)',
  },
  {
    quantization: 'Q4_K_M',
    format: 'gguf',
    minMemoryBytes: 16 * GIB,
    estimatedMemoryBytes: 14 * GIB,
    accelerators: ['metal', 'cuda', 'rocm', 'cpu'],
    label: 'Q4_K_M (16 GB+)',
  },
  {
    quantization: 'AFQ4',
    format: 'afq',
    minMemoryBytes: 24 * GIB,
    estimatedMemoryBytes: 20 * GIB,
    accelerators: ['metal'],
    label: 'AFQ4 Metal (24 GB+)',
  },
  {
    quantization: 'Q5_K_M',
    format: 'gguf',
    minMemoryBytes: 24 * GIB,
    estimatedMemoryBytes: 21 * GIB,
    accelerators: ['cuda', 'rocm', 'metal', 'cpu'],
    label: 'Q5_K_M (24 GB+)',
  },
  {
    quantization: 'AFQ8',
    format: 'afq',
    minMemoryBytes: 48 * GIB,
    estimatedMemoryBytes: 38 * GIB,
    accelerators: ['metal'],
    label: 'AFQ8 Metal (48 GB+)',
  },
  {
    quantization: 'Q8_0',
    format: 'gguf',
    minMemoryBytes: 48 * GIB,
    estimatedMemoryBytes: 40 * GIB,
    accelerators: ['cuda', 'rocm', 'metal', 'cpu'],
    label: 'Q8_0 (48 GB+)',
  },
]

const MINI_QUANT_TIERS: readonly LocalQuantTier[] = [
  {
    quantization: 'PQ2_0',
    format: 'gguf',
    minMemoryBytes: 4 * GIB,
    estimatedMemoryBytes: 3 * GIB,
    accelerators: ['metal', 'cuda', 'rocm', 'cpu'],
    label: 'PQ2_0 (4 GB+)',
  },
  {
    quantization: 'Q4_K_M',
    format: 'gguf',
    minMemoryBytes: 8 * GIB,
    estimatedMemoryBytes: 6 * GIB,
    accelerators: ['metal', 'cuda', 'rocm', 'cpu'],
    label: 'Q4_K_M (8 GB+)',
  },
  {
    quantization: 'AFQ4',
    format: 'afq',
    minMemoryBytes: 12 * GIB,
    estimatedMemoryBytes: 9 * GIB,
    accelerators: ['metal'],
    label: 'AFQ4 Metal (12 GB+)',
  },
  {
    quantization: 'Q8_0',
    format: 'gguf',
    minMemoryBytes: 16 * GIB,
    estimatedMemoryBytes: 12 * GIB,
    accelerators: ['metal', 'cuda', 'rocm', 'cpu'],
    label: 'Q8_0 (16 GB+)',
  },
]

function makeNeuralMemory(namespacePrefix: string): LocalNeuralMemoryConfig {
  return {
    format: 'ZMDB v2',
    formatVersion: 2,
    persistent: true,
    privateLocalOnly: true,
    namespacePrefix,
    failClosedNamespace: true,
    sha256Verified: true,
    indicatorLabel: 'Neural Memory · ZMDB v2',
  }
}

/**
 * Canonical 4-variant Zen 7 catalog for Local Private AI across Web, Desktop, and CLI.
 */
export const ZEN7_LOCAL_CATALOG: readonly LocalZen7Variant[] = [
  {
    id: 'zen7',
    name: 'Zen 7',
    repo: 'zenlm/zen7-35b-a3b-GGUF',
    family: 'zen7',
    summary: 'Flagship Local Private AI model with streaming reasoning, native tool calling, and persistent Neural Memory.',
    releaseStage: 'ga',
    authorizedOnly: false,
    capabilities: { streamingReasoning: true, toolCalling: true },
    neuralMemory: makeNeuralMemory('zen7/general'),
    speculative: DEFAULT_SPECULATIVE,
    rollout: {
      sha256RevisionPinned: true,
      revisionPinAlgorithm: 'sha256',
      atomicUpgrade: true,
      rollbackSupported: true,
      channel: 'stable',
    },
    quantTiers: STANDARD_QUANT_TIERS,
    defaultQuantization: 'Q4_K_M',
  },
  {
    id: 'zen7-mini',
    name: 'Zen 7 Mini',
    repo: 'zenlm/zen7-mini',
    family: 'zen7',
    summary: 'Compact Local Private AI model tuned for laptops and constrained RAM/VRAM budgets.',
    releaseStage: 'ga',
    authorizedOnly: false,
    capabilities: { streamingReasoning: true, toolCalling: true },
    neuralMemory: makeNeuralMemory('zen7/mini'),
    speculative: DEFAULT_SPECULATIVE,
    rollout: {
      sha256RevisionPinned: true,
      revisionPinAlgorithm: 'sha256',
      atomicUpgrade: true,
      rollbackSupported: true,
      channel: 'stable',
    },
    quantTiers: MINI_QUANT_TIERS,
    defaultQuantization: 'Q4_K_M',
  },
  {
    id: 'zen7-coder',
    name: 'Zen 7 Coder',
    repo: 'zenlm/zen7-coder',
    family: 'zen7',
    summary: 'Code-specialized Local Private AI model for local software engineering, refactoring, and repository tool calling.',
    releaseStage: 'ga',
    authorizedOnly: false,
    capabilities: { streamingReasoning: true, toolCalling: true },
    neuralMemory: makeNeuralMemory('zen7/coder'),
    speculative: DEFAULT_SPECULATIVE,
    rollout: {
      sha256RevisionPinned: true,
      revisionPinAlgorithm: 'sha256',
      atomicUpgrade: true,
      rollbackSupported: true,
      channel: 'stable',
    },
    quantTiers: STANDARD_QUANT_TIERS,
    defaultQuantization: 'Q4_K_M',
  },
  {
    id: 'zen7-cyber',
    name: 'Zen 7 Cyber',
    repo: 'zenlm/zen7-cyber',
    family: 'zen7',
    summary: 'Private Alpha defensive security engineering model gated by Kai/Nio policy enforcement.',
    releaseStage: 'private-alpha',
    authorizedOnly: true,
    policyEngine: 'kai/nio',
    capabilities: { streamingReasoning: true, toolCalling: true },
    neuralMemory: makeNeuralMemory('zen7/cyber-restricted'),
    speculative: DEFAULT_SPECULATIVE,
    rollout: {
      sha256RevisionPinned: true,
      revisionPinAlgorithm: 'sha256',
      atomicUpgrade: true,
      rollbackSupported: true,
      channel: 'private-alpha',
    },
    quantTiers: STANDARD_QUANT_TIERS,
    defaultQuantization: 'Q4_K_M',
  },
] as const

/** Look up a Zen 7 Local Private AI variant by id or repo slug (e.g. `zen7`, `zenlm/zen7-35b-a3b-GGUF`, `zenlm/zen7-coder`). */
export function getZen7Variant(id: string): LocalZen7Variant | undefined {
  const normalized = id.trim().toLowerCase().replace(/^zenlm\//, '').replace(/^zen:/, '')
  if (normalized === 'zen7' || normalized.startsWith('zen7-35b-a3b')) {
    return ZEN7_LOCAL_CATALOG.find((v) => v.id === 'zen7')
  }
  return ZEN7_LOCAL_CATALOG.find((v) => v.id === normalized)
}

/** Fail-closed authorization check for gated Private Alpha variants such as `zen7-cyber`. */
export function canAccessZen7Variant(variant: LocalZen7Variant, authorized = false): boolean {
  return !variant.authorizedOnly || authorized
}

/**
 * Recommend the highest-fidelity quantization tier that fits `memoryBytes` on the target accelerator.
 * Returns `null` when available memory is below the smallest supported tier.
 */
export function recommendLocalQuant(
  variant: LocalZen7Variant,
  memoryBytes: number,
  accelerator: LocalAccelerator = 'metal',
): LocalQuantTier | null {
  if (!Number.isFinite(memoryBytes) || memoryBytes <= 0) return null
  const eligible = variant.quantTiers.filter(
    (tier) => tier.minMemoryBytes <= memoryBytes && tier.accelerators.includes(accelerator),
  )
  if (eligible.length === 0) return null
  eligible.sort((a, b) => {
    if (b.minMemoryBytes !== a.minMemoryBytes) return b.minMemoryBytes - a.minMemoryBytes
    if (accelerator === 'metal') {
      if (a.format === 'afq' && b.format !== 'afq') return -1
      if (b.format === 'afq' && a.format !== 'afq') return 1
    }
    return b.estimatedMemoryBytes - a.estimatedMemoryBytes
  })
  return eligible[0]
}

export interface HardwareVariantRecommendation {
  variant: LocalZen7Variant
  recommendedQuant: LocalQuantTier | null
  fits: boolean
  accessible: boolean
}

/** Evaluate all Zen 7 variants against a machine's memory budget and accelerator backend. */
export function selectZen7VariantsForHardware(
  memoryBytes: number,
  accelerator: LocalAccelerator = 'metal',
  options: { includePrivateAlpha?: boolean; authorizedCyber?: boolean } = {},
): HardwareVariantRecommendation[] {
  const includePrivateAlpha = options.includePrivateAlpha ?? true
  const authorizedCyber = options.authorizedCyber ?? false
  return ZEN7_LOCAL_CATALOG.filter((v) => includePrivateAlpha || v.releaseStage !== 'private-alpha').map((variant) => {
    const recommendedQuant = recommendLocalQuant(variant, memoryBytes, accelerator)
    return {
      variant,
      recommendedQuant,
      fits: recommendedQuant !== null,
      accessible: canAccessZen7Variant(variant, authorizedCyber),
    }
  })
}
