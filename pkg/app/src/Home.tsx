'use client'

// Home: one question at the top, and what to do next underneath.
//
// THE COMPOSER IS THE PAGE. Everything else is a card, and every card is a real
// affordance reading real cloud data — no placeholder feed, no invented metric,
// and no list that renders unknown as zero.
//
// The field is `@hanzo/ui/chat`'s `Composer`, the same component the browser
// extension's home mounts and the same one `Chat.tsx` and `Work.tsx` already
// use. Its `children` is the documented toolbar slot — "where a surface puts
// its ModelSelector, attachment control or mode chips" — so the source chips go
// THERE and the package needs no change to carry them. The four options above
// it are this surface's, for the same reason: a home decides what it starts.

import { ACTIVITY, app, APPROVALS, BETA, BRIEFING, design, dev, flow, go, INBOX, SCHEDULE, talk } from './lib/host'
import { phrase } from '@hanzo/i18n'
import { useI18n } from '@hanzo/i18n/react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Activity, AtSign, Blocks, BookOpen, Bot, CalendarClock, FolderGit2, Hash, Inbox as InboxIcon, LayoutGrid, ListChecks, Plus, RefreshCw, Terminal, UserPlus } from 'lucide-react'
import { useAgents, usePeople, useSessions, useThreads } from '@hanzo/ai/react'
import type { AiClient } from '@hanzo/ai'
import { Composer } from '@hanzo/ui/chat'
import { MARKS } from './icons'
import { Box, Text, View, XStack, YStack } from '@hanzo/ui'
import { tap } from './lib/tap'
import { useIam, useOrganizations } from '@hanzo/iam/react'
import { hasSession } from './lib/session'
import { useAi } from './lib/ai'
import { useHydrated } from './lib/hydrated'
import { useOpen } from './open'
import { plainly, say } from './failure'
import { failed } from './failed'
import { watch } from './watch'
import { Directory } from './Directory'
import { Bar } from './progress'
import { Go, INK, Quiet, Row, SOFT, CHOSEN } from './card'
import { Talk } from './Talk'
import { useMe } from './roster'
import { fromKey, teamKey, useChannels } from './channels'
import { invite, apps, projects } from './lib/home'
import { BAD } from './lib/mix'
import { useDevMode } from './lib/dev-mode'
import { usePromptPlus } from './lib/promptPlus'
import { pulseGreeting, usePulseData, type CounterValue } from './lib/pulse'
import { FleetInfraPanel } from './pulse/FleetInfraPanel'
import { InboxCardView } from './pulse/InboxCardView'

function HomeCard({
  kind,
  icon,
  title,
  action,
  children,
}: {
  kind: string
  icon: ReactNode
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <YStack
      data-card={kind}
      gap="$3"
      p="$4"
      borderWidth={1}
      borderColor="$edge"
      rounded="$5"
      bg="var(--surface-card)"
      minW={0}
      transition="quickest"
      hoverStyle={{ bg: 'var(--surface-card-emphasis)', borderColor: 'var(--border-strong)' }}
    >
      <XStack items="center" gap="$2.5">
        <View
          width={28}
          height={28}
          rounded="$3"
          bg="$raised"
          display="flex"
          items="center"
          justify="center"
          shrink={0}
        >
          <Text display="flex" items="center" justify="center" color="var(--foreground)">
            {icon}
          </Text>
        </View>
        <Text fontSize="$4" fontWeight="600" color={INK} flex={1} minW={0} numberOfLines={1}>
          {title}
        </Text>
        {action}
      </XStack>
      {children}
    </YStack>
  )
}

/** What a question can start here. */
const MODES = [
  { id: 'chat', label: phrase('Chat'), asks: phrase('Ask or delegate anything...') },
  { id: 'dev', label: phrase('Dev'), asks: phrase('Describe what to build') },
  { id: 'design', label: phrase('Design'), asks: phrase('Describe what to design') },
  { id: 'automate', label: phrase('Automate'), asks: phrase('Describe the workflow to automate') },
  { id: 'news', label: phrase('News'), asks: phrase('What happened?') },
  { id: 'research', label: phrase('Research'), asks: phrase('What should we dig into?') },
] as const

export type Mode = (typeof MODES)[number]['id']

/**
 * Where a grounded answer may look, as the `@source` hints the answer engine
 * already reads (`SearchOptions.sources` in `@hanzo/ai`). Chat and Dev do not
 * search, so the chips are drawn only for the two modes that do — and they live
 * in the composer's footer row, whose height the send control already sets, so
 * switching modes moves nothing.
 */
const SOURCES = ['web', 'news', 'academic', 'github', 'reddit', 'x']

const GROUNDS = (mode: Mode): boolean => mode === 'news' || mode === 'research'

/**
 * Ask, however the host answers.
 *
 * The default sends the question to /chat, which is the one app on this site
 * that reads a question off the address (`?q=`, the name every Hanzo surface
 * takes). A host that already HAS the thread — the chat pane, where this home
 * belongs — passes its own `send` instead and nothing navigates.
 */
export interface HomeProps {
  ask?: (question: string, mode: Mode, sources: string[]) => void
  onNavigate?: (href: string) => void
}

function PulseCounterTile({
  slot,
  label,
  value,
  onPress,
  onRetry,
}: {
  slot: string
  label: string
  value: CounterValue
  onPress: () => void
  onRetry: () => void
}) {
  const { t } = useI18n()
  const display =
    value.status === 'ready'
      ? String(value.count)
      : value.status === 'loading'
        ? t('Loading…')
        : value.status === 'signed_out'
          ? t('Sign in')
          : t('Unavailable')

  return (
    <Box
      render={<button type="button" />}
      data-slot={slot}
      data-counter-status={value.status}
      aria-label={`${label}: ${display}`}
      onClick={value.status === 'error' ? onRetry : onPress}
      display="flex"
      flexDirection="column"
      items="flex-start"
      gap="$1"
      p="$3.5"
      rounded="$4"
      borderWidth={1}
      borderColor="$edge"
      bg="var(--surface-card)"
      cursor="pointer"
      minW={0}
      transition="quickest"
      hoverStyle={{ bg: 'var(--surface-card-emphasis)', borderColor: 'var(--border-strong)' }}
      focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
    >
      <Text fontSize="$2" fontWeight="500" color={SOFT}>
        {label}
      </Text>
      <Text
        data-slot={`${slot}-value`}
        fontSize={value.status === 'ready' ? '$7' : '$3'}
        fontWeight="600"
        color={value.status === 'error' ? BAD : INK}
      >
        {display}
      </Text>
      {value.status === 'error' ? (
        <Text fontSize="$1" color={SOFT} numberOfLines={1}>
          {t('Tap to retry')}
        </Text>
      ) : null}
    </Box>
  )
}

/**
 * Home (`/`): synthesized Pulse dashboard + channel/workspace entry point (hanzo-inc/app issue 650).
 *
 * Renders:
 * 1. Personalized greeting + positioning line
 * 2. Honest `Needs you` / `Working` / `Completed` counters (loading / signed_out / error / ready)
 * 3. `Ask or delegate anything...` Composer prompt with launcher modes
 * 4. Prioritized Inbox (Pulse) stream with inline idempotent actions
 * 5. Lower-level destinations (`Sessions`, `Tasks`, `Agents`, `Apps`) + workspace cards
 */
export function Home({ ask, onNavigate }: HomeProps) {
  const { t } = useI18n()
  const { user } = useIam()
  const [devMode] = useDevMode()
  const [mode, setMode] = useState<Mode>('chat')
  const [draft, setDraft] = useState('')
  const { plus, carried, composeText, clearCarried, hasCarried } = usePromptPlus(setDraft)
  const [picked, setPicked] = useState<string[]>([])
  const [directory, setDirectory] = useState(false)
  const { channel, openChannel } = useOpen()
  const held = useChannels()
  const pulse = usePulseData()

  const navigate = (href: string) => {
    if (onNavigate) onNavigate(href)
    else go(href)
  }

  const greeting = useMemo(() => {
    const raw = user as { displayName?: string; name?: string } | null
    return pulseGreeting(raw?.displayName || raw?.name)
  }, [user])

  const prioritizedInbox = useMemo(
    () => pulse.cards.filter((c) => c.bucket === 'needs_you' || (c.kind === 'read' && c.unread)).slice(0, 5),
    [pulse.cards],
  )

  const here = MODES.find((m) => m.id === mode) ?? MODES[0]
  const grounded = GROUNDS(mode)

  const at = fromKey(channel)
  if (at) return <Open at={at} channels={held} back={() => openChannel(null)} />

  const send = () => {
    const question = composeText(draft)
    if (!question) return
    setDraft('')
    clearCarried()
    const hints = grounded ? picked : []
    if (ask) {
      ask(question, mode, hints)
      return
    }
    if (mode === 'dev') {
      const target = dev()
      const sep = target.includes('?') ? '&' : '?'
      window.location.href = `${target}${sep}q=${encodeURIComponent(question)}`
      return
    }
    if (mode === 'design' || mode === 'automate') {
      const target = mode === 'design' ? design('') : flow('')
      const sep = target.includes('?') ? '&' : '?'
      window.location.href = `${target}${sep}q=${encodeURIComponent(question)}`
      return
    }
    const q = hints.length ? `${question} ${hints.map((s) => `@${s}`).join(' ')}` : question
    window.location.href = `/chat?q=${encodeURIComponent(q)}`
  }

  return (
    <YStack data-home data-slot="home-pulse" flex={1} minH={0} width="100%" overflowY="auto" overflowX="hidden">
      <YStack
        width="100%"
        maxW={760}
        mx="auto"
        px="$4"
        pt="$7"
        gap="$4"
        $sm={{ pt: '$8' }}
        $max-sm={{ px: '$3', pt: '$5', gap: '$3.5' }}
      >
        <YStack gap="$1" items="center">
          <Text
            render="h1"
            data-slot="home-greeting"
            m={0}
            fontSize="$8"
            lineHeight="$8"
            fontWeight="600"
            letterSpacing={-0.5}
            color={INK}
            text="center"
          >
            {greeting}
          </Text>
          <Text fontSize="$3" color={SOFT} text="center">
            {t('Your entire world of work. One intelligent inbox.')}
          </Text>
        </YStack>

        {/* Pulse counters: honest loading / signed-out / error / ready states */}
        <View
          data-slot="pulse-counters"
          display="grid"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          gap={12}
          $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}
        >
          <PulseCounterTile
            slot="pulse-counter-needs-you"
            label={t('Needs you')}
            value={pulse.counters.needsYou}
            onPress={() => navigate(INBOX)}
            onRetry={pulse.reload}
          />
          <PulseCounterTile
            slot="pulse-counter-working"
            label={t('Working')}
            value={pulse.counters.working}
            onPress={() => navigate(ACTIVITY)}
            onRetry={pulse.reload}
          />
          <PulseCounterTile
            slot="pulse-counter-completed"
            label={t('Completed')}
            value={pulse.counters.completed}
            onPress={() => navigate(BRIEFING)}
            onRetry={pulse.reload}
          />
        </View>

        <YStack width="100%" gap="$2.5">
          <XStack justify="center">
            <XStack
              items="center"
              gap="$1"
              p={4}
              rounded="$10"
              bg="var(--surface-card)"
              borderWidth={1}
              borderColor="var(--border-strong)"
              flexWrap="wrap"
            >
              {MODES.map((one) => (
                <Box
                  key={one.id}
                  data-tab={one.id}
                  render={<button type="button" />}
                  onClick={() => setMode(one.id)}
                  aria-current={mode === one.id}
                  display="inline-flex"
                  items="center"
                  justify="center"
                  minH={32}
                  $max-sm={{ minH: 40 }}
                  px="$3.5"
                  py="$1.5"
                  rounded="$10"
                  borderWidth={0}
                  bg={mode === one.id ? CHOSEN : 'transparent'}
                  hoverStyle={{ bg: mode === one.id ? CHOSEN : '$hover' }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
                  cursor="pointer"
                  transition="quickest"
                >
                  <Text
                    fontSize="$2"
                    fontWeight={mode === one.id ? '600' : '500'}
                    color={mode === one.id ? INK : SOFT}
                  >
                    {t(one.label)}
                  </Text>
                </Box>
              ))}
            </XStack>
          </XStack>

          <YStack
            data-slot="home-composer"
            width="100%"
            rounded={17}
          >
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={send}
              ready={Boolean(draft.trim()) || hasCarried}
              plus={plus}
              carried={carried}
              placeholder={t(here.asks)}
              label={t(here.asks)}
              rows={2}
              maxHeight={240}
            >
              {grounded && devMode ? (
                <XStack gap="$1" flexWrap="wrap" shrink={1} minW={0}>
                  {SOURCES.map((s) => {
                    const on = picked.includes(s)
                    return (
                      <Box
                        key={s}
                        data-chip={s}
                        render={<button type="button" />}
                        aria-pressed={on}
                        onClick={() =>
                          setPicked((held) => (on ? held.filter((h) => h !== s) : [...held, s]))
                        }
                        display="inline-flex"
                        items="center"
                        justify="center"
                        px="$2"
                        py="$1"
                        $max-sm={{ minH: 36, px: '$2.5' }}
                        rounded="$10"
                        borderWidth={0}
                        cursor="pointer"
                        bg={on ? CHOSEN : 'transparent'}
                        hoverStyle={{ bg: '$hover' }}
                        focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
                      >
                        <Text data-i18n-ltr fontSize="$2" color={on ? INK : SOFT}>
                          @{s}
                        </Text>
                      </Box>
                    )
                  })}
                </XStack>
              ) : null}
            </Composer>
          </YStack>
        </YStack>
      </YStack>

      <YStack
        width="100%"
        maxW={960}
        mx="auto"
        px="$4"
        pt="$6"
        pb="$8"
        gap="$5"
        $max-sm={{ px: '$3', pt: '$5', pb: '$6' }}
      >
        {/* Synthesized Pulse stream: prioritized Inbox cards */}
        <YStack data-slot="home-pulse-stream" gap="$3">
          <XStack items="center" justify="space-between" gap="$2" flexWrap="wrap">
            <XStack items="center" gap="$2">
              <InboxIcon size={15} color="var(--foreground)" aria-hidden />
              <Text fontSize="$4" fontWeight="600" color={INK}>
                {t('Pulse')}
              </Text>
              <Text fontSize="$2" color={SOFT}>
                {t('Prioritized Inbox')}
              </Text>
            </XStack>
            <XStack items="center" gap="$2" flexWrap="wrap">
              <Go onPress={() => navigate(INBOX)}>{t('Open Inbox')}</Go>
              <Go onPress={() => navigate(APPROVALS)}>{t('Approvals')}</Go>
              <Go onPress={() => navigate(ACTIVITY)}>{t('Activity')}</Go>
              <Go onPress={() => navigate(BRIEFING)}>{t('Briefing')}</Go>
              <Go onPress={() => navigate(SCHEDULE)}>{t('Schedule')}</Go>
            </XStack>
          </XStack>

          {!pulse.signedIn ? (
            <YStack p="$4" rounded="$4" borderWidth={1} borderColor="$edge" bg="var(--surface-card)">
              <Quiet>{t('Sign in to see decisions, tasks, and agent digests in your Inbox.')}</Quiet>
            </YStack>
          ) : pulse.loading && prioritizedInbox.length === 0 ? (
            <YStack data-slot="home-pulse-loading" p="$4" rounded="$4" borderWidth={1} borderColor="$edge" bg="var(--surface-card)">
              <Quiet>{t('Reading your workspace pulse…')}</Quiet>
            </YStack>
          ) : pulse.error && prioritizedInbox.length === 0 ? (
            <XStack
              data-slot="home-pulse-error"
              items="center"
              justify="space-between"
              gap="$3"
              p="$4"
              rounded="$4"
              borderWidth={1}
              borderColor="$edge"
              bg="var(--surface-card)"
              flexWrap="wrap"
            >
              <Text fontSize="$2" color={BAD}>
                {pulse.error}
              </Text>
              <Box
                render={<button type="button" />}
                aria-label={t('Retry pulse')}
                onClick={pulse.reload}
                display="inline-flex"
                items="center"
                gap="$1.5"
                px="$3"
                py="$1.5"
                rounded="$3"
                borderWidth={1}
                borderColor="var(--border-strong)"
                bg="transparent"
                cursor="pointer"
                hoverStyle={{ bg: '$hover' }}
              >
                <RefreshCw size={12} aria-hidden />
                <Text fontSize="$2" color={INK}>
                  {t('Retry')}
                </Text>
              </Box>
            </XStack>
          ) : prioritizedInbox.length === 0 ? (
            <YStack data-slot="home-pulse-empty" p="$4" rounded="$4" borderWidth={1} borderColor="$edge" bg="var(--surface-card)">
              <Quiet>{t('Nothing needs you right now. Pending approvals, tasks, and unread digests surface here.')}</Quiet>
            </YStack>
          ) : (
            <YStack gap="$2.5">
              {prioritizedInbox.map((card) => (
                <InboxCardView
                  key={card.id}
                  card={card}
                  compact
                  busy={pulse.busyIds.has(card.id)}
                  error={pulse.cardErrors[card.id]}
                  onAction={pulse.act}
                  onNavigate={navigate}
                />
              ))}
            </YStack>
          )}
        </YStack>

        {/* Consolidated Agentic Team & Infrastructure Overview */}
        <FleetInfraPanel onNavigate={navigate} />

        {/* Lower-level destinations (`Where is work happening?`) */}
        <YStack data-slot="home-destinations" gap="$2">
          <Text fontSize="$2" fontWeight="600" color={SOFT}>
            {t('Where work happens')}
          </Text>
          <XStack gap="$2" flexWrap="wrap">
            {[
              { id: 'sessions', label: t('Sessions'), href: '/work', icon: <Terminal size={13} aria-hidden /> },
              { id: 'tasks', label: t('Tasks'), href: '/board', icon: <ListChecks size={13} aria-hidden /> },
              { id: 'agents', label: t('Agents'), href: app('-/customize/agents'), icon: <Bot size={13} aria-hidden /> },
              { id: 'apps', label: t('Apps'), href: BETA, icon: <LayoutGrid size={13} aria-hidden /> },
              { id: 'activity', label: t('Activity'), href: ACTIVITY, icon: <Activity size={13} aria-hidden /> },
              { id: 'briefing', label: t('Briefing'), href: BRIEFING, icon: <BookOpen size={13} aria-hidden /> },
              { id: 'schedule', label: t('Schedule'), href: SCHEDULE, icon: <CalendarClock size={13} aria-hidden /> },
            ].map((dest) => (
              <Box
                key={dest.id}
                render={<button type="button" />}
                data-slot={`home-dest-${dest.id}`}
                onClick={() => navigate(dest.href)}
                display="inline-flex"
                items="center"
                gap="$1.5"
                minH={34}
                px="$3"
                py="$1.5"
                rounded="$3"
                borderWidth={1}
                borderColor="$edge"
                bg="var(--surface-card)"
                cursor="pointer"
                transition="quickest"
                hoverStyle={{ bg: 'var(--surface-card-emphasis)', borderColor: 'var(--border-strong)' }}
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
              >
                <Text display="inline-flex" items="center" color="var(--foreground)">
                  {dest.icon}
                </Text>
                <Text fontSize="$2" fontWeight="500" color={INK}>
                  {dest.label}
                </Text>
              </Box>
            ))}
          </XStack>
        </YStack>

        <View
          data-slot="home-cards"
          display="grid"
          gridTemplateColumns="repeat(3, minmax(0, 1fr))"
          gap={16}
          $max-lg={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          $max-md={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}
          $max-sm={{ gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}
        >
          <Channels {...held} />
          <Projects />
          <Chats />
          <Next onConnect={() => setDirectory(true)} />
          <Apps onConnect={() => setDirectory(true)} />
          <Team />
        </View>
      </YStack>

      <Directory open={directory} onClose={() => setDirectory(false)} />
    </YStack>
  )
}

/**
 * The open channel, in place of the question and the cards.
 *
 * The key names a space and an id; the org's list answers which channel that
 * is. The ladder is the one every card climbs: the session first, because that
 * is the state that never resolves, then the refusal, then the read, then a key
 * no channel answers to — a shared link to a channel this reader cannot see.
 */
function Open({
  at,
  channels,
  back,
}: {
  at: { space: string; id: string }
  channels: ReturnType<typeof useChannels>
  back: () => void
}) {
  const { t } = useI18n()
  const { isAuthenticated, isLoading } = useIam()
  const found = channels.channels?.find((one) => one.space === at.space && one.id === at.id)
  if (found) return <Talk key={teamKey(found)} channel={found} />
  const reading = isLoading || (isAuthenticated && channels.channels === null && !channels.wrong)
  const line = reading
    ? t('Reading the channel.')
    : !isAuthenticated
      ? t('Sign in to read this channel.')
      : channels.wrong
        ? say(channels.wrong, t('this channel'), 'read', t)
        : t('That channel is not here.')
  return (
    <YStack flex={1} items="center" justify="center" px="$6" pt="$6" pb="$12" $max-sm={{ px: '$4', pb: '$8' }} gap="$4">
      <Text fontSize="$3" color={SOFT} text="center" maxW={460} lineHeight="$4">
        {line}
      </Text>
      {reading ? null : (
        <Box
          render={<button type="button" />}
          onClick={back}
          {...tap}
          display="inline-flex"
          items="center"
          justify="center"
          minH={36}
          $max-sm={{ minH: 44 }}
          px="$3.5"
          rounded="$3"
          bg="transparent"
          borderWidth={1}
          borderColor="var(--border-strong)"
          cursor="pointer"
          transition="quickest"
          hoverStyle={{ bg: '$hover' }}
          focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
        >
          <Text fontSize="$2" fontWeight="500" color={INK}>
            {t('Back to home')}
          </Text>
        </Box>
      )}
    </YStack>
  )
}

/* ─────────────────────────────────────────────────────────────────────────────
   The cards. Each one owns its own read, so a card that cannot answer says so
   on its own rather than emptying the grid.
   ────────────────────────────────────────────────────────────────────────── */

/**
 * The org's channels, and the way to open one.
 *
 * The list is the read the rail makes (`useChannels`), so the two cannot
 * disagree about what the org has. A new channel is posted with the reader as
 * its first member — the platform adds nobody on its own — in the space of the
 * org's first channel, which is the space an org with one has; an org with none
 * leaves it unsaid. The row the platform answers with is opened at once.
 */
function Channels({ channels, wrong, open }: ReturnType<typeof useChannels>) {
  const { t } = useI18n()
  const { openChannel } = useOpen()
  const me = useMe()
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [opening, setOpening] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)

  const make = async () => {
    const wanted = name.trim()
    if (!wanted || opening || !me) return
    setOpening(true)
    setRefused(null)
    try {
      const made = await open({ name: wanted, space: channels?.[0]?.space, members: [me] })
      setName('')
      setNaming(false)
      openChannel(teamKey(made))
    } catch (e) {
      setRefused(plainly(e, t('this channel'), t))
    } finally {
      setOpening(false)
    }
  }

  return (
    <HomeCard kind="channels" icon={<Hash size={14} aria-hidden />} title={t('Channels')}>
      {channels === null ? (
        <Waiting wrong={wrong} subject={t('your channels')} />
      ) : channels.length === 0 ? (
        <Quiet>{t('No channels yet.')}</Quiet>
      ) : (
        <YStack gap="$1.5">
          {channels.slice(0, 6).map((one) => (
            <Row
              key={teamKey(one)}
              icon={one.direct ? <AtSign size={12} aria-hidden /> : <Hash size={12} aria-hidden />}
              onPress={() => openChannel(teamKey(one))}
            >
              {one.name || t('Direct message')}
            </Row>
          ))}
        </YStack>
      )}
      {!me ? null : naming ? (
        <YStack gap="$1.5">
          <XStack gap="$1.5" items="center">
            <Text
              render={
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void make()
                    if (e.key === 'Escape') setNaming(false)
                  }}
                  placeholder={t('Name')}
                  aria-label={t('Channel name')}
                  autoFocus
                />
              }
              flex={1}
              minW={0}
              minH={34}
              $max-sm={{ minH: 44 }}
              bg="transparent"
              borderWidth={1}
              borderColor="var(--border-strong)"
              outlineStyle="none"
              focusStyle={{ borderColor: 'var(--ring)' }}
              rounded="$2"
              px={8}
              py={6}
              color="inherit"
              fontSize="$2"
            />
            <Box
              render={<button type="button" disabled={opening || !name.trim()} />}
              onClick={() => void make()}
              aria-disabled={opening || !name.trim()}
              opacity={opening || !name.trim() ? 0.5 : 1}
              display="inline-flex"
              items="center"
              justify="center"
              minH={34}
              $max-sm={{ minH: 44 }}
              px="$2.5"
              rounded="$2"
              bg="transparent"
              borderWidth={1}
              borderColor="var(--border-strong)"
              cursor={opening || !name.trim() ? 'default' : 'pointer'}
              transition="quickest"
              hoverStyle={opening || !name.trim() ? undefined : { bg: '$hover' }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' }}
            >
              <Text fontSize="$2" fontWeight="500" color={INK}>
                {t('Open it')}
              </Text>
            </Box>
          </XStack>
          {refused ? (
            <Text fontSize="$2" color={BAD}>
              {refused}
            </Text>
          ) : null}
        </YStack>
      ) : (
        <Row icon={<Plus size={12} aria-hidden />} onPress={() => setNaming(true)}>
          {t('New channel')}
        </Row>
      )}
    </HomeCard>
  )
}

/**
 * A read the SDK has no hook for.
 *
 * `null` while the answer is not in — including when the request failed, which
 * is the case a `[]` would misreport as "the org has none".
 *
 * The reader is passed by REFERENCE (`lib/home.ts`'s own functions), not built
 * in the caller, so the effect's dependency is honest and it runs once per
 * client rather than once per render.
 */
function useRead<T>(
  read: (client: AiClient, signal: AbortSignal) => Promise<T>,
): { held: T | null; wrong: unknown } {
  const { client } = useAi()
  const [held, setHeld] = useState<T | null>(null)
  // WHY THERE IS NOTHING, kept rather than swallowed. `null` alone says only
  // that no answer is held, which is equally true of a request still in flight
  // and one that came back no — and a card cannot choose its sentence without
  // knowing which.
  const [wrong, setWrong] = useState<unknown>(null)
  useEffect(() => {
    if (!client) return
    const stop = new AbortController()
    setWrong(null)
    void read(client, stop.signal)
      .then((got) => {
        if (!stop.signal.aborted) {
          setWrong(null)
          setHeld(got)
        }
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setWrong(e)
      })
    return () => stop.abort()
  }, [client, read])
  return { held, wrong }
}

/**
 * WHAT A CARD SAYS BEFORE IT HAS ANYTHING.
 *
 * Three states wore one word. "Reading." is true only while an answer is on its
 * way — a reader with no session will never be sent one, and a store that
 * refused has already answered. Measured on production: Projects, Apps and Team
 * all still said "Reading." twelve seconds after load, to a visitor nobody was
 * ever going to answer.
 *
 * The session is asked FIRST, because that is the state that never resolves.
 */
function Waiting({ wrong, subject }: { wrong?: unknown; subject: string }) {
  const { t } = useI18n()
  const { isAuthenticated } = useIam()
  const signedIn = isAuthenticated || hasSession()
  if (!signedIn) return <Quiet>{t('Sign in to see {subject}.', { subject })}</Quiet>
  if (wrong) return <Quiet>{say(wrong, subject, 'read', t)}</Quiet>
  return <Quiet>{t('Reading.')}</Quiet>
}

const useProjects = () => useRead(projects)
const useApps = () => useRead(apps)

function Projects() {
  const { t } = useI18n()
  const { held, wrong } = useProjects()
  return (
    <HomeCard kind="projects" icon={<FolderGit2 size={14} aria-hidden />} title={t('Projects')}>
      {held === null ? (
        <Waiting wrong={wrong} subject={t('your projects')} />
      ) : held.length === 0 ? (
        <Quiet>{t('Nothing deployed yet.')}</Quiet>
      ) : (
        <YStack gap="$1.5">
          {held.slice(0, 3).map((p) => (
            <Row key={p.slug} href={p.liveUrl}>
              {p.name || p.slug}
            </Row>
          ))}
        </YStack>
      )}
      <Go href={dev()}>{t('Ship one')}</Go>
    </HomeCard>
  )
}

function Chats() {
  const { t } = useI18n()
  const { threads, loading, error } = useThreads()
  const { empty } = useOpen()
  const { isAuthenticated } = useIam()
  const signedIn = isAuthenticated || hasSession()
  return (
    <HomeCard kind="chats" icon={<MARKS.chat.icon size={14} aria-hidden />} title={t('Chats')}>
      {/* "No chats yet." only once a read for this person said so: not while it reads, not when it
          failed, and not to someone signed out, whom it never asked. */}
      {(loading || error || !signedIn) && threads.length === 0 ? (
        <Waiting wrong={error} subject={t('your chats')} />
      ) : threads.length === 0 ? (
        <Quiet>{t('No chats yet.')}</Quiet>
      ) : (
        <YStack gap="$1.5">
          {/* A recent chat is resumed by its address, as the sidebar resumes one: the address decides, the selection follows it (App). */}
          {threads.slice(0, 3).map((one) => (
            <Row key={one.id} onPress={() => go(talk(one.id))}>
              {one.title || t('Untitled')}
            </Row>
          ))}
        </YStack>
      )}
      <Go
        onPress={() => {
          empty()
          go(talk())
        }}
      >
        {t('New chat')}
      </Go>
    </HomeCard>
  )
}

/**
 * What is going, then what to do next.
 *
 * Both halves are DERIVED — every line is a fact this page measured, and it
 * names the fact rather than a recommendation nobody can check. A running run
 * carries its own bar; see `progress.tsx` for why that bar is usually invisible
 * today.
 */
function Next({ onConnect }: { onConnect: () => void }) {
  const { t } = useI18n()
  const { sessions, error: unread, reload } = useSessions({ limit: 100 })
  const { agents } = useAgents()
  const { held } = useProjects()
  const { held: connected } = useApps()

  const safeSessions = Array.isArray(sessions) ? sessions : []
  const safeAgents = Array.isArray(agents) ? agents : []

  const running = useMemo(() => safeSessions.filter((s) => s && s.status === 'running'), [safeSessions])

  const rows = useMemo(() => {
    const out: { key: string; say: string; href?: string; press?: () => void }[] = []
    // The past 7 days' failures, a tree counted once (./failed): counting every
    // error in the last 100 runs kept old failures on the card indefinitely. The
    // row opens the newest of them on the Work board (./watch), not the board
    // alone. A read that failed is not "nothing failed": it says so, and
    // pressing the row reads the runs again.
    const failing = failed(safeSessions)
    if (unread) out.push({ key: 'failed', say: say(unread, t('your runs'), 'read', t), press: reload })
    else if (failing.length)
      out.push({ key: 'failed', say: t('{n} failed in the past 7 days', { n: failing.length }), href: watch(failing[0].id) })
    if (safeAgents.length === 0) out.push({ key: 'agent', say: t('Hire your first agent'), href: '/work' })
    if (held?.length === 0) out.push({ key: 'ship', say: t('Ship your first project'), href: dev() })
    if (connected && Array.isArray(connected) && !connected.some((a) => a?.connected))
      out.push({ key: 'connect', say: t('Connect an app'), press: onConnect })
    return out
  }, [safeSessions, unread, reload, safeAgents, held, connected, onConnect, t])

  return (
    <HomeCard kind="next" icon={<Bot size={14} aria-hidden />} title={t('Next')}>
      {running.length ? (
        <YStack gap="$2">
          {running.slice(0, 2).map((s) => (
            <YStack key={s.id} gap="$1">
              <Row href="/work">{s.title || s.agent || t('Run')}</Row>
              <Bar run={s} label={false} />
            </YStack>
          ))}
        </YStack>
      ) : null}

      {rows.length === 0 && running.length === 0 ? (
        <Quiet>{t('Nothing needs you.')}</Quiet>
      ) : (
        <YStack gap="$1.5">
          {rows.slice(0, 3).map((r) => (
            <Row key={r.key} href={r.href} onPress={r.press}>
              {r.say}
            </Row>
          ))}
        </YStack>
      )}
    </HomeCard>
  )
}

function Apps({ onConnect }: { onConnect: () => void }) {
  const { t } = useI18n()
  const { held, wrong } = useApps()
  const on = held?.filter((a) => a.connected) ?? []
  return (
    <HomeCard kind="apps" icon={<Blocks size={14} aria-hidden />} title={t('Apps')}>
      {held === null ? (
        <Waiting wrong={wrong} subject={t('connected apps')} />
      ) : on.length === 0 ? (
        <Quiet>{t('Nothing connected.')}</Quiet>
      ) : (
        <YStack gap="$1.5">
          {on.slice(0, 3).map((a) => (
            <Row key={a.id}>{a.name}</Row>
          ))}
        </YStack>
      )}
      <Go onPress={onConnect}>{t('Connect')}</Go>
    </HomeCard>
  )
}

function Team() {
  const { t } = useI18n()
  const hydrated = useHydrated()
  const { currentOrgId } = useOrganizations()
  if (!hydrated || !currentOrgId) {
    return (
      <HomeCard kind="team" icon={<UserPlus size={14} aria-hidden />} title={t('Team')}>
        <Waiting subject={t('your team')} />
        <Go href={invite()}>{t('Invite')}</Go>
      </HomeCard>
    )
  }
  return <Mates owner={currentOrgId} />
}

function Mates({ owner }: { owner: string }) {
  const { t } = useI18n()
  const { people, loading } = usePeople({ owner, service: false })
  return (
    <HomeCard kind="team" icon={<UserPlus size={14} aria-hidden />} title={t('Team')}>
      {loading && people.length === 0 ? (
        <Waiting subject={t('your team')} />
      ) : people.length < 2 ? (
        <Quiet>{t('Just you.')}</Quiet>
      ) : (
        <Quiet>{t('{n} people', { n: people.length })}</Quiet>
      )}
      <Go href={invite()}>{t('Invite')}</Go>
    </HomeCard>
  )
}
