/**
 * 100% Local Client-Side Privacy Sanitizer for Hierarchical Memory (HMEM) Programmable Memory Banks (`.hmem`).
 *
 * Pure TypeScript with zero Node-only or DOM-only dependencies — runs identically in
 * `hanzo.app` (Web), Hanzo Desktop (Tauri v2), and Mobile before a single byte ever
 * leaves the user's device.
 *
 * Capabilities:
 * - Secret detection & redaction: API keys (`sk-`, `ghp_`, `gho_`, `AKIA`, `hf_`, `hnz_`, `AIza`),
 *   PEM private key blocks, JWTs, and Bearer tokens.
 * - PII detection & redaction: SSNs, Luhn-verified credit cards, emails, phone numbers,
 *   IPv4 addresses, and user-supplied custom org/client/patient terms.
 * - Exact duplicate line/passage deduplication (anti-regurgitation).
 * - Second-pass fail-closed verification audit (`shareSafe: remainingSecrets === 0 && remainingPii === 0`).
 * - Canonical Web Crypto SHA-256 (`sanitizationSha256`) over sanitized output + report
 *   with zero raw PII ever written into the report.
 */

export interface SanitizeCorpusOptions {
  /** Custom org, client, patient, or project terms to redact (case-insensitive). */
  customTerms?: string[]
  /** Redact PII (SSNs, Luhn credit cards, emails, phones, IPv4, custom terms). Default: true. */
  redactPii?: boolean
  /** Redact secrets (API keys, PEM private keys, JWTs, Bearer tokens). Default: true. */
  redactSecrets?: boolean
  /** Deduplicate exact duplicate non-empty lines/passages (anti-regurgitation). Default: true. */
  dedupLines?: boolean
}

export interface SanitizationCategoryCounts {
  secrets: number
  pii: number
  custom: number
  duplicates: number
}

export interface SanitizationDetailCounts {
  pemPrivateKeys: number
  apiKeys: number
  jwts: number
  bearerTokens: number
  ssns: number
  creditCards: number
  emails: number
  phones: number
  ipv4Addresses: number
  customTerms: number
  duplicateLines: number
}

export interface SanitizationVerificationAudit {
  remainingSecrets: number
  remainingPii: number
  remainingCustomTerms: number
  shareSafe: boolean
}

export interface SanitizationReport {
  version: 1
  inputChars: number
  outputChars: number
  inputLines: number
  outputLines: number
  counts: SanitizationCategoryCounts
  details: SanitizationDetailCounts
  verification: SanitizationVerificationAudit
  shareSafe: boolean
  sanitizationSha256: string
}

export interface SanitizeCorpusResult {
  sanitizedText: string
  sanitizationSha256: string
  shareSafe: boolean
  counts: SanitizationCategoryCounts
  details: SanitizationDetailCounts
  verification: SanitizationVerificationAudit
  report: SanitizationReport
}

// ── Placeholder Tokens (never match any secret or PII detector) ───────────────

const REDACT_PEM = '[REDACTED_PEM_PRIVATE_KEY]'
const REDACT_JWT = '[REDACTED_JWT]'
const REDACT_API_KEY = '[REDACTED_API_KEY]'
const REDACT_BEARER = '[REDACTED_BEARER_TOKEN]'
const REDACT_EMAIL = '[REDACTED_EMAIL]'
const REDACT_SSN = '[REDACTED_SSN]'
const REDACT_CC = '[REDACTED_CREDIT_CARD]'
const REDACT_PHONE = '[REDACTED_PHONE]'
const REDACT_IPV4 = '[REDACTED_IPV4]'
const REDACT_TERM = '[REDACTED_TERM]'

const PLACEHOLDER_SPAN_RE = /\[REDACTED_[A-Z0-9_]+\]/g

// ── Secret Patterns ───────────────────────────────────────────────────────────

const PEM_PRIVATE_KEY_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY[A-Z0-9 ]*-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY[A-Z0-9 ]*-----/g

const JWT_RE =
  /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}(?![A-Za-z0-9_-])/g

const API_KEY_RE =
  /(?<![A-Za-z0-9_-])(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|(?:AKIA|ASIA)[0-9A-Z]{16}|hf_[A-Za-z0-9]{16,}|hnz_[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,})(?![A-Za-z0-9_-])/g

const BEARER_TOKEN_RE =
  /(?<![A-Za-z0-9])(Bearer)([ \t]+)([A-Za-z0-9._~+/=-]{16,})(?![A-Za-z0-9._~+/=-])/gi

// ── PII Patterns ──────────────────────────────────────────────────────────────

const EMAIL_RE =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![A-Za-z0-9.-])/g

const SSN_DASHED_RE = /(?<![A-Za-z0-9-])\d{3}-\d{2}-\d{4}(?![A-Za-z0-9-])/g
const SSN_LABELED_RE = /\b(SSN\s*[:#]?\s*)(\d{9})(?![A-Za-z0-9-])/gi

const CREDIT_CARD_CANDIDATE_RE = /(?<![A-Za-z0-9])(?:\d[ -]?){12,18}\d(?![A-Za-z0-9])/g

const PHONE_INTL_RE =
  /(?<![A-Za-z0-9+])\+[1-9]\d{0,2}(?:[ \t.-]?\(?\d{1,4}\)?){2,5}(?![A-Za-z0-9])/g

const PHONE_NA_RE =
  /(?<![A-Za-z0-9.])(?:1[ \t.-])?(?:\(\d{3}\)[ \t.-]?|\d{3}[ \t.-])\d{3}[ \t.-]\d{4}(?![A-Za-z0-9.])/g

const IPV4_RE =
  /(?<![A-Za-z0-9.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![A-Za-z0-9.])/g

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Luhn checksum verification for 13–19 digit payment card numbers.
 * Rejects non-digits (after stripping spaces/dashes), out-of-range lengths, and all-zero strings.
 */
export function isValidLuhn(input: string): boolean {
  const digits = input.replace(/[\s-]/g, '')
  if (!/^\d{13,19}$/.test(digits)) return false
  if (/^0+$/.test(digits)) return false

  let sum = 0
  let doubleDigit = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (doubleDigit) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    doubleDigit = !doubleDigit
  }
  return sum % 10 === 0
}

/**
 * Parse comma-, semicolon-, or newline-separated custom terms into a deduplicated,
 * longest-first array suitable for `sanitizeCorpusText({ customTerms })`.
 */
export function parseCustomTerms(raw: string): string[] {
  return normalizeCustomTerms(raw.split(/[\n,;]+/))
}

function normalizeCustomTerms(terms?: string[]): string[] {
  if (!terms || terms.length === 0) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of terms) {
    const trimmed = item.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(trimmed)
  }
  // Match longer phrases first (e.g. "Acme Medical Group" before "Acme").
  out.sort((a, b) => b.length - a.length)
  return out
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildCustomTermRegExp(term: string): RegExp {
  const escaped = escapeRegExp(term)
  const startsWord = /^[A-Za-z0-9_]/.test(term)
  const endsWord = /[A-Za-z0-9_]$/.test(term)
  const prefix = startsWord ? '(?<![A-Za-z0-9_])' : ''
  const suffix = endsWord ? '(?![A-Za-z0-9_])' : ''
  return new RegExp(`${prefix}${escaped}${suffix}`, 'gi')
}

function countDigits(value: string): number {
  let n = 0
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    if (c >= 48 && c <= 57) n++
  }
  return n
}

function getPlaceholderSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  const re = new RegExp(PLACEHOLDER_SPAN_RE.source, 'g')
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    spans.push([match.index, match.index + match[0].length])
  }
  return spans
}

function overlapsSpan(start: number, end: number, spans: Array<[number, number]>): boolean {
  for (let i = 0; i < spans.length; i++) {
    const [s, e] = spans[i]
    if (start < e && end > s) return true
  }
  return false
}

function replaceWithCount(
  text: string,
  pattern: RegExp,
  replacement: string | ((...args: string[]) => string),
): { text: string; count: number } {
  let count = 0
  const re = new RegExp(pattern.source, pattern.flags)
  const next = text.replace(re, (...args: unknown[]) => {
    count++
    if (typeof replacement === 'function') {
      return replacement(...(args.slice(0, -2) as string[]))
    }
    return replacement
  })
  return { text: next, count }
}

function redactCreditCards(text: string): { text: string; count: number } {
  let count = 0
  const re = new RegExp(CREDIT_CARD_CANDIDATE_RE.source, CREDIT_CARD_CANDIDATE_RE.flags)
  const next = text.replace(re, (match) => {
    if (!isValidLuhn(match)) return match
    count++
    return REDACT_CC
  })
  return { text: next, count }
}

function redactPhones(text: string): { text: string; count: number } {
  let count = 0
  const intlRe = new RegExp(PHONE_INTL_RE.source, PHONE_INTL_RE.flags)
  let next = text.replace(intlRe, (match) => {
    const digits = countDigits(match)
    if (digits < 10 || digits > 15) return match
    count++
    return REDACT_PHONE
  })
  const naRe = new RegExp(PHONE_NA_RE.source, PHONE_NA_RE.flags)
  next = next.replace(naRe, () => {
    count++
    return REDACT_PHONE
  })
  return { text: next, count }
}

function redactCustomTerms(text: string, terms: string[]): { text: string; count: number } {
  if (terms.length === 0) return { text, count: 0 }
  let current = text
  let count = 0
  for (const term of terms) {
    const spans = getPlaceholderSpans(current)
    const re = buildCustomTermRegExp(term)
    current = current.replace(re, (match, offset: number) => {
      if (overlapsSpan(offset, offset + match.length, spans)) return match
      count++
      return REDACT_TERM
    })
  }
  return { text: current, count }
}

function deduplicateLines(text: string): { text: string; removed: number } {
  const lines = text.split('\n')
  const seen = new Set<string>()
  const kept: string[] = []
  let removed = 0

  for (const line of lines) {
    const key = line.trim()
    if (key === '') {
      // Avoid creating consecutive blank lines when a duplicate line between blanks is dropped.
      if (kept.length > 0 && kept[kept.length - 1].trim() === '') continue
      kept.push(line)
      continue
    }
    if (seen.has(key)) {
      removed++
      continue
    }
    seen.add(key)
    kept.push(line)
  }

  return { text: kept.join('\n'), removed }
}

function auditSanitizedText(text: string, customTerms: string[]): SanitizationVerificationAudit {
  let cursor = text
  let remainingSecrets = 0
  for (const [re, token] of [
    [PEM_PRIVATE_KEY_RE, REDACT_PEM],
    [JWT_RE, REDACT_JWT],
    [API_KEY_RE, REDACT_API_KEY],
    [BEARER_TOKEN_RE, REDACT_BEARER],
  ] as const) {
    const res = replaceWithCount(cursor, re, token)
    cursor = res.text
    remainingSecrets += res.count
  }

  let remainingPii = 0
  const emailRes = replaceWithCount(cursor, EMAIL_RE, REDACT_EMAIL)
  cursor = emailRes.text
  remainingPii += emailRes.count

  const ssnDashedRes = replaceWithCount(cursor, SSN_DASHED_RE, REDACT_SSN)
  cursor = ssnDashedRes.text
  remainingPii += ssnDashedRes.count

  const ssnLabeledRes = replaceWithCount(cursor, SSN_LABELED_RE, REDACT_SSN)
  cursor = ssnLabeledRes.text
  remainingPii += ssnLabeledRes.count

  const ccRes = redactCreditCards(cursor)
  cursor = ccRes.text
  remainingPii += ccRes.count

  const phoneRes = redactPhones(cursor)
  cursor = phoneRes.text
  remainingPii += phoneRes.count

  const ipv4Res = replaceWithCount(cursor, IPV4_RE, REDACT_IPV4)
  cursor = ipv4Res.text
  remainingPii += ipv4Res.count

  const customRes = redactCustomTerms(cursor, customTerms)
  const remainingCustomTerms = customRes.count
  remainingPii += remainingCustomTerms

  return {
    remainingSecrets,
    remainingPii,
    remainingCustomTerms,
    shareSafe: remainingSecrets === 0 && remainingPii === 0,
  }
}

async function computeSha256Hex(payload: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto subtle.digest is unavailable in this environment')
  }
  const bytes = new TextEncoder().encode(payload)
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const digest = await subtle.digest('SHA-256', copy.buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Locally detect and redact secrets, PII, custom terms, and duplicate lines before
 * any corpus leaves the user's device, run a second-pass verification audit, and
 * compute a deterministic Web Crypto `sanitizationSha256` over the canonical
 * sanitized output + report (zero raw PII ever placed in the report).
 */
export async function sanitizeCorpusText(
  text: string,
  options: SanitizeCorpusOptions = {},
): Promise<SanitizeCorpusResult> {
  const shouldRedactSecrets = options.redactSecrets !== false
  const shouldRedactPii = options.redactPii !== false
  const shouldDedupLines = options.dedupLines !== false
  const normalizedTerms = normalizeCustomTerms(options.customTerms)

  const normalizedInput = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const inputLines = normalizedInput.length === 0 ? 0 : normalizedInput.split('\n').length

  let current = normalizedInput
  const details: SanitizationDetailCounts = {
    pemPrivateKeys: 0,
    apiKeys: 0,
    jwts: 0,
    bearerTokens: 0,
    ssns: 0,
    creditCards: 0,
    emails: 0,
    phones: 0,
    ipv4Addresses: 0,
    customTerms: 0,
    duplicateLines: 0,
  }

  // Pass 1a: Secrets
  if (shouldRedactSecrets) {
    const pem = replaceWithCount(current, PEM_PRIVATE_KEY_RE, REDACT_PEM)
    current = pem.text
    details.pemPrivateKeys = pem.count

    const jwt = replaceWithCount(current, JWT_RE, REDACT_JWT)
    current = jwt.text
    details.jwts = jwt.count

    const apiKey = replaceWithCount(current, API_KEY_RE, REDACT_API_KEY)
    current = apiKey.text
    details.apiKeys = apiKey.count

    const bearer = replaceWithCount(
      current,
      BEARER_TOKEN_RE,
      (_match, scheme, space) => `${scheme}${space}${REDACT_BEARER}`,
    )
    current = bearer.text
    details.bearerTokens = bearer.count
  }

  // Pass 1b: PII & Custom Terms
  if (shouldRedactPii) {
    const email = replaceWithCount(current, EMAIL_RE, REDACT_EMAIL)
    current = email.text
    details.emails = email.count

    const ssnDashed = replaceWithCount(current, SSN_DASHED_RE, REDACT_SSN)
    current = ssnDashed.text
    const ssnLabeled = replaceWithCount(
      current,
      SSN_LABELED_RE,
      (_match, label) => `${label}${REDACT_SSN}`,
    )
    current = ssnLabeled.text
    details.ssns = ssnDashed.count + ssnLabeled.count

    const cc = redactCreditCards(current)
    current = cc.text
    details.creditCards = cc.count

    const phone = redactPhones(current)
    current = phone.text
    details.phones = phone.count

    const ipv4 = replaceWithCount(current, IPV4_RE, REDACT_IPV4)
    current = ipv4.text
    details.ipv4Addresses = ipv4.count

    const custom = redactCustomTerms(current, normalizedTerms)
    current = custom.text
    details.customTerms = custom.count
  }

  // Pass 1c: Exact duplicate line / passage deduplication (anti-regurgitation)
  if (shouldDedupLines) {
    const dedup = deduplicateLines(current)
    current = dedup.text
    details.duplicateLines = dedup.removed
  }

  const sanitizedText = current
  const outputLines = sanitizedText.length === 0 ? 0 : sanitizedText.split('\n').length

  const counts: SanitizationCategoryCounts = {
    secrets: details.pemPrivateKeys + details.apiKeys + details.jwts + details.bearerTokens,
    pii: details.ssns + details.creditCards + details.emails + details.phones + details.ipv4Addresses,
    custom: details.customTerms,
    duplicates: details.duplicateLines,
  }

  // Pass 2: Independent fail-closed verification audit over final output
  const verification = auditSanitizedText(sanitizedText, normalizedTerms)

  // Canonical Web Crypto SHA-256 over sanitized output + report (zero raw PII in report)
  const canonicalForHash = JSON.stringify({
    version: 1,
    inputChars: normalizedInput.length,
    outputChars: sanitizedText.length,
    inputLines,
    outputLines,
    counts,
    details,
    verification,
    sanitizedText,
  })
  const sanitizationSha256 = await computeSha256Hex(canonicalForHash)

  const report: SanitizationReport = {
    version: 1,
    inputChars: normalizedInput.length,
    outputChars: sanitizedText.length,
    inputLines,
    outputLines,
    counts,
    details,
    verification,
    shareSafe: verification.shareSafe,
    sanitizationSha256,
  }

  return {
    sanitizedText,
    sanitizationSha256,
    shareSafe: verification.shareSafe,
    counts,
    details,
    verification,
    report,
  }
}
