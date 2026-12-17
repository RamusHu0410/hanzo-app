'use client'

/**
 * The parts every Flow operations screen is made of, once: how a screen waits,
 * shows nothing, fails, and says a control is unavailable; how it reads from the
 * platform and how it keeps a second press from sending a second request.
 *
 * A screen composes these and adds no state frame of its own, so loading, empty,
 * error and unavailable read the same on every screen.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import type { Say } from '@hanzo/i18n'
import { XStack, YStack } from '@hanzo/gui'
import { Button, Skeleton, Text } from '@hanzo/ui'
import { Ban, CheckCircle2, CircleDashed, CircleHelp, Clock, Hourglass, Loader2, RefreshCw, SkipForward, TriangleAlert, XCircle, type LucideIcon } from 'lucide-react'
import { GAPS, type GapId, type Outcome, type Problem, type Reply } from '../contract'

// ── Reading ─────────────────────────────────────────────────────────────────

export type Loaded<T> =
  | { state: 'loading'; data: undefined; problem: undefined }
  | { state: 'ready'; data: T; problem: undefined }
  | { state: 'failed'; data: undefined; problem: Problem }

export type Load<T> = Loaded<T> & {
  /** Reads again, keeping what is on screen until the new answer lands. */
  reload: () => void
  /** True while a reload is in flight over data already shown. */
  refreshing: boolean
}

/**
 * Reads one thing from the platform and keeps the answer. A read that is
 * superseded or unmounted is aborted, and its answer is dropped, so a slow
 * response can never overwrite a newer one. `key` names what is being read:
 * when it changes, the screen goes back to loading rather than showing the
 * previous subject's data under the new one's name.
 */
export function useLoad<T>(read: (signal: AbortSignal) => Promise<Reply<T>>, key: string): Load<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ state: 'loading', data: undefined, problem: undefined })
  const [refreshing, setRefreshing] = useState(false)
  const [turn, setTurn] = useState(0)
  const reader = useRef(read)
  reader.current = read
  const shown = useRef('')

  useEffect(() => {
    const stop = new AbortController()
    if (shown.current !== key) {
      shown.current = key
      setLoaded({ state: 'loading', data: undefined, problem: undefined })
    } else setRefreshing(true)
    reader
      .current(stop.signal)
      .then((reply) => {
        if (stop.signal.aborted) return
        if (reply.ok) setLoaded({ state: 'ready', data: reply.data, problem: undefined })
        else setLoaded({ state: 'failed', data: undefined, problem: reply.problem })
        setRefreshing(false)
      })
      .catch((err: unknown) => {
        if (stop.signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') return
        setLoaded({ state: 'failed', data: undefined, problem: { status: 0, code: '', detail: '' } })
        setRefreshing(false)
      })
    return () => stop.abort()
  }, [key, turn])

  const reload = useCallback(() => setTurn((n) => n + 1), [])
  return { ...loaded, reload, refreshing }
}

/**
 * One action at a time. `run` ignores a press while another action is in flight,
 * so a double click sends one request; `busy` is the key of the action running,
 * for the control to show it and for its siblings to disable themselves.
 */
export function useAct(): { busy: string | null; run: (key: string, act: () => Promise<void>) => Promise<void> } {
  const lock = useRef(false)
  const alive = useRef(true)
  const [busy, setBusy] = useState<string | null>(null)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const run = useCallback(async (key: string, act: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(key)
    try {
      await act()
    } finally {
      lock.current = false
      if (alive.current) setBusy(null)
    }
  }, [])
  return { busy, run }
}

/** Whether the reader asked the system for less motion. */
export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia(query)
    const on = () => setReduced(media.matches)
    on()
    media.addEventListener?.('change', on)
    return () => media.removeEventListener?.('change', on)
  }, [])
  return reduced
}

// ── Saying ──────────────────────────────────────────────────────────────────

/** Why a call failed, as a sentence: the platform's own where it sent one. */
export function explain(problem: Problem, t: Say): string {
  if (problem.status === 0) return t('Hanzo Cloud did not answer. Check your connection and try again.')
  if (problem.status === 401) return t('Sign in to see this.')
  if (problem.code === 'malformed_answer') return t('Hanzo Cloud answered with something this screen cannot read.')
  if (problem.detail) return problem.detail
  if (problem.status === 403) return t('Your role in this organization does not allow this.')
  if (problem.status === 404) return t('This was not found in your organization.')
  if (problem.status === 402) return t('Your balance does not cover this.')
  if (problem.status === 429) return t('Too many requests. Wait a moment and try again.')
  if (problem.status === 501) return t('This deployment does not serve this yet.')
  return t('Hanzo Cloud refused this (HTTP {status}).', { status: problem.status })
}

const OUTCOME: Record<Outcome, { icon: LucideIcon; tone: string }> = {
  queued: { icon: Clock, tone: 'var(--muted-foreground)' },
  running: { icon: Loader2, tone: 'var(--foreground)' },
  waiting: { icon: Hourglass, tone: 'var(--foreground)' },
  succeeded: { icon: CheckCircle2, tone: 'var(--state-online)' },
  failed: { icon: XCircle, tone: 'var(--state-error)' },
  canceled: { icon: Ban, tone: 'var(--muted-foreground)' },
  timed_out: { icon: TriangleAlert, tone: 'var(--state-error)' },
  skipped: { icon: SkipForward, tone: 'var(--muted-foreground)' },
  refused: { icon: Ban, tone: 'var(--state-error)' },
  unknown: { icon: CircleHelp, tone: 'var(--foreground)' },
}

/** An outcome, in words. */
export function outcomeLabel(outcome: Outcome, t: Say): string {
  switch (outcome) {
    case 'queued':
      return t('Queued')
    case 'running':
      return t('Running')
    case 'waiting':
      return t('Waiting for approval')
    case 'succeeded':
      return t('Succeeded')
    case 'failed':
      return t('Failed')
    case 'canceled':
      return t('Canceled')
    case 'timed_out':
      return t('Timed out')
    case 'skipped':
      return t('Skipped')
    case 'refused':
      return t('Refused')
    case 'unknown':
      return t('Unknown')
  }
}

// ── Drawing ─────────────────────────────────────────────────────────────────

/** A screen: its title, one line on what it is, its actions, and its body. */
export function Screen({ slot, title, lede, actions, children }: { slot: string; title: string; lede?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <YStack data-slot={slot} flex={1} minH={0} minW={0} overflowY="auto" overflowX="hidden" p="$5" gap="$4" $max-md={{ p: '$3', gap: '$3' }}>
      <XStack items="flex-start" justify="space-between" gap="$3" flexWrap="wrap">
        <YStack gap="$1" flex={1} minW={220}>
          <Text render="h2" fontSize="$5" fontWeight="600" color="$ink" m={0}>
            {title}
          </Text>
          {lede ? (
            <Text fontSize="$2" color="$quiet">
              {lede}
            </Text>
          ) : null}
        </YStack>
        {actions ? (
          <XStack gap="$2" items="center" flexWrap="wrap">
            {actions}
          </XStack>
        ) : null}
      </XStack>
      {children}
    </YStack>
  )
}

/** A bordered block: one row of a list, or one section of a screen. */
export function Panel({ slot, tone, children, label }: { slot?: string; tone?: 'plain' | 'attention' | 'error'; children: ReactNode; label?: string }) {
  return (
    <YStack
      data-slot={slot}
      role={label ? 'group' : undefined}
      aria-label={label}
      p="$3.5"
      rounded="$4"
      borderWidth={1}
      borderColor={tone === 'error' ? 'var(--state-error)' : tone === 'attention' ? 'var(--border-strong)' : '$edge'}
      bg="var(--card)"
      gap="$2"
      minW={0}
    >
      {children}
    </YStack>
  )
}

/** A section's heading inside a screen. */
export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text render="h3" fontSize="$3" fontWeight="600" color="$ink" m={0}>
      {children}
    </Text>
  )
}

/** The screen is reading. Says so to a screen reader; holds still when motion is reduced. */
export function Loading({ label, rows = 3 }: { label: string; rows?: number }) {
  const still = useReducedMotion()
  return (
    <YStack data-slot="flow-ops-loading" role="status" aria-busy aria-label={label} gap="$2.5">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} size="xl" layout="block" animated={!still} rounded="$4" />
      ))}
    </YStack>
  )
}

/** There is nothing to show, and that is the truth, not a failure. */
export function Nothing({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <YStack data-slot="flow-ops-empty" p="$5" rounded="$4" borderWidth={1} borderColor="$edge" gap="$2" items="flex-start">
      <XStack gap="$2" items="center">
        <CircleDashed size={15} aria-hidden />
        <Text fontSize="$3" fontWeight="500" color="$ink">
          {title}
        </Text>
      </XStack>
      {body ? (
        <Text fontSize="$2" color="$quiet">
          {body}
        </Text>
      ) : null}
      {action}
    </YStack>
  )
}

/** The read failed. Says why, in the platform's words, and offers the read again. */
export function Failed({ problem, onRetry, what }: { problem: Problem; onRetry?: () => void; what?: string }) {
  const { t } = useI18n()
  return (
    <YStack data-slot="flow-ops-failed" role="alert" p="$4" rounded="$4" borderWidth={1} borderColor="var(--state-error)" gap="$2" items="flex-start">
      <XStack gap="$2" items="center">
        <TriangleAlert size={15} color="var(--state-error)" aria-hidden />
        <Text fontSize="$3" fontWeight="500" color="$ink">
          {what ?? t('This could not be loaded')}
        </Text>
      </XStack>
      <Text fontSize="$2" color="$soft">
        {explain(problem, t)}
      </Text>
      {onRetry ? (
        <Button size="sm" variant="outline" onPress={onRetry}>
          <RefreshCw size={14} aria-hidden />
          {t('Try again')}
        </Button>
      ) : null}
    </YStack>
  )
}

/**
 * A control the platform cannot serve yet. It is drawn as what it is: the
 * control's name, marked unavailable, the reason, and the issue that owns it.
 * It is never a button, so nothing can be pressed that would do nothing.
 */
export function Unavailable({ gap, inline }: { gap: GapId; inline?: boolean }) {
  const { t } = useI18n()
  const g = GAPS[gap]
  return (
    <YStack
      data-slot={`flow-ops-unavailable-${gap}`}
      role="note"
      aria-label={t('{control}: unavailable', { control: t(g.control) })}
      p={inline ? '$2' : '$3'}
      rounded="$3"
      borderWidth={1}
      borderStyle="dashed"
      borderColor="$edge"
      gap="$1"
      minW={0}
    >
      <XStack gap="$2" items="center" flexWrap="wrap">
        <Ban size={13} aria-hidden />
        <Text fontSize="$2" fontWeight="500" color="$ink">
          {t(g.control)}
        </Text>
        <Text fontSize="$1" color="$quiet" data-slot="flow-ops-unavailable-mark">
          {t('Unavailable')}
        </Text>
      </XStack>
      <Text fontSize="$1" color="$soft">
        {t(g.reason)}
      </Text>
      <Text fontSize="$1" color="$quiet">
        <bdi dir="ltr">{g.issue}</bdi>
      </Text>
    </YStack>
  )
}

/** An outcome as an icon and a word together, so it never depends on colour alone. */
export function OutcomeMark({ outcome, said }: { outcome: Outcome; said?: string }) {
  const { t } = useI18n()
  const still = useReducedMotion()
  const { icon: Icon, tone } = OUTCOME[outcome]
  const spinning = outcome === 'running' && !still
  return (
    <XStack data-slot="flow-ops-outcome" data-outcome={outcome} gap="$1.5" items="center" shrink={0}>
      <Icon size={14} color={tone} aria-hidden className={spinning ? 'animate-spin' : undefined} />
      <Text fontSize="$2" fontWeight="500" color="$ink">
        {outcomeLabel(outcome, t)}
      </Text>
      {outcome === 'unknown' && said ? (
        <Text fontSize="$1" color="$quiet">
          <bdi dir="ltr">{said}</bdi>
        </Text>
      ) : null}
    </XStack>
  )
}

/** A moment, in the reader's locale: the date and time, and how long ago. Says when the platform reported none. */
export function Stamp({ at, label }: { at: number | string | null | undefined; label?: string }) {
  const { t, format } = useI18n()
  const moment = typeof at === 'number' ? at : at ? Date.parse(at) : Number.NaN
  const known = Number.isFinite(moment) && moment > 0
  return (
    <Text fontSize="$1" color="$quiet" data-slot="flow-ops-stamp">
      {label ? `${label} ` : ''}
      {known ? (
        <time dateTime={new Date(moment).toISOString()} title={format.date(moment, { dateStyle: 'medium', timeStyle: 'medium' })}>
          {format.date(moment, { dateStyle: 'medium', timeStyle: 'short' })}
        </time>
      ) : (
        t('not reported')
      )}
    </Text>
  )
}

/** A label and its value on one line, wrapping on a narrow screen. A value the platform did not send says so. */
export function Fact({ label, children, mono }: { label: string; children?: ReactNode; mono?: boolean }) {
  const { t } = useI18n()
  const empty = children === undefined || children === null || children === ''
  return (
    <XStack gap="$2" flexWrap="wrap" items="baseline" minW={0}>
      <Text fontSize="$1" color="$quiet" shrink={0}>
        {label}
      </Text>
      <Text fontSize="$1" color={empty ? '$quiet' : '$soft'} fontFamily={mono && !empty ? '$mono' : undefined} minW={0} $platform-web={{ overflowWrap: 'anywhere' }}>
        {empty ? t('not reported') : children}
      </Text>
    </XStack>
  )
}

/** A value shown verbatim, as the platform sent it. */
export function Raw({ value, label }: { value: unknown; label: string }) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return (
    <Text
      data-slot="flow-ops-raw"
      aria-label={label}
      fontSize="$1"
      fontFamily="$mono"
      color="$soft"
      p="$2"
      rounded="$2"
      bg="$background"
      borderWidth={1}
      borderColor="$edge"
      maxH={260}
      overflowY="auto"
      overflowX="hidden"
      tabIndex={0}
      $platform-web={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      {text}
    </Text>
  )
}

/** What an action did, said once, politely, to sighted and screen-reader users alike. */
export function Notice({ tone, children }: { tone: 'done' | 'error'; children: ReactNode }) {
  return (
    <XStack data-slot="flow-ops-notice" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'} gap="$2" items="center" p="$2.5" rounded="$3" borderWidth={1} borderColor={tone === 'error' ? 'var(--state-error)' : '$edge'}>
      {tone === 'error' ? <TriangleAlert size={14} color="var(--state-error)" aria-hidden /> : <CheckCircle2 size={14} color="var(--state-online)" aria-hidden />}
      <Text fontSize="$2" color="$ink" flex={1} minW={0}>
        {children}
      </Text>
    </XStack>
  )
}
