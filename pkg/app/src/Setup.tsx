'use client'

// The 1-2-3 in-app onboarding: Connect GitHub, Connect Slack, Connect a plugin.
// Runs INSIDE the app as a compact card in the sidebar column and as an interactive
// popup modal dialog. Never a full-screen redirect away from the user's workspace.
//
//   1. GitHub:  Sync repositories, PRs, and team repository context
//   2. Slack:   Route notifications, agent conversations, and bot alerts
//   3. Plugin:  Give agents tools — a plugin the org builds or an MCP server it adds,
//               both in Dev's Customize, the one home of plugins and connectors.
//               Done once the org has one: GET /v1/tool/plugins/authored or
//               GET /v1/tool/mcp/servers answers a row (the lists Customize reads).
//
// Google Workspace is the private beta `workspace` (lib/betas): its connect is
// drawn only for a reader `opens('workspace')` lets in, staff included, because
// Google has not verified the app's Drive and Gmail scopes and every other
// reader would meet Google's unverified-app screen.

import { useEffect, useState } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Box, Dialog, DialogContent, DialogTitle, SizableText, Text, XStack, YStack } from '@hanzo/ui'
import { useIam } from '@hanzo/iam/react'
import { Check, ChevronDown, ChevronRight, Maximize2, Plug, Plus, Sparkles, X } from 'lucide-react'
import { ProviderMark } from './ProviderMark'
import { useBetas } from './Betas'
import { useHost } from './host'
import { useKept } from './kept'
import { usePref } from './pref'
import { api } from './lib/api'
import { app } from './lib/host'
import { scope } from './lib/session'
import { enter } from './lib/destination'
import { brand, site } from './where'
import { GOOGLE_ACCOUNTS_KEY, GOOGLE_KEY, accounts, connect, drop, keep } from './lib/gmail'
import { BAD, GOOD } from './lib/mix'
import { RETURN, awaitAnswer } from './lib/oauth'

export const LATER_KEY = 'hanzo.onboarding.later'
export const GITHUB_KEY = 'hanzo.onboarding.github'
export const SLACK_KEY = 'hanzo.onboarding.slack'
export const STEP_KEY = 'hanzo.onboarding.step'
export const OPEN_KEY = 'hanzo.onboarding.open'
export const PLUGIN_KEY = 'hanzo.onboarding.plugin'
export const SKIPPED_KEY = 'hanzo.onboarding.skipped'

/** Where plugins and connectors live: Dev's Customize. */
const PLUGINS = '-/customize/plugins'
const FOCUS_RING = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: 'var(--ring)' } as const

/** What GET /v1/provider (the org's providers) and GET /v1/connection (the reader's own) say is connected. */
export interface Linked {
  /** Provider ids connected, by either. */
  ids: Set<string>
  /** Google addresses either names. */
  google: string[]
  /** GitHub, as Projects reads it: the org's App, or the reader's own link (`github-user`). */
  github: boolean
  /** The reader's own GitHub link: theirs to drop, where the org's App is an org admin's. */
  own: boolean
  /** Both answered, so a provider missing from them is not connected. */
  whole: boolean
}

/** Null when neither answered. /v1/connection lists `connections`; nothing else is read from it. */
export function linked(providersData: unknown, connectionsData: unknown): Linked | null {
  const providers = (providersData as { providers?: unknown } | null)?.providers
  const connections = (connectionsData as { connections?: unknown } | null)?.connections
  const fromProviders = Array.isArray(providers) ? (providers as Record<string, unknown>[]) : null
  const fromConnections = Array.isArray(connections) ? (connections as Record<string, unknown>[]) : null
  if (!fromProviders && !fromConnections) return null

  const ids = new Set<string>()
  const google: string[] = []
  const address = (id: string, account: unknown) => {
    if (id === 'google' && typeof account === 'string' && account.trim()) google.push(account.trim().toLowerCase())
  }
  for (const p of fromProviders ?? []) {
    if (!p.connected) continue
    const id = String(p.id)
    ids.add(id)
    address(id, (p.connection as Record<string, unknown> | undefined)?.account)
  }
  for (const c of fromConnections ?? []) {
    const id = String(c.provider)
    ids.add(id)
    address(id, c.account)
  }
  const own = ids.has('github-user')
  return {
    ids,
    google,
    github: own || ids.has('github') || ids.has('github-copilot'),
    own,
    whole: Boolean(fromProviders && fromConnections),
  }
}

/** Where Disconnect lets go of GitHub: the reader's own link, or the org's App accounts. */
export const leaving = (own: boolean) => (own ? '/v1/provider/github/user/disconnect' : '/v1/provider/github/disconnect')

/**
 * Said on the window when GitHub's connection changes, here or on Projects and
 * Settings (@hanzo/build, which says and hears the same name), so each reads it
 * again without a reload. Setup hears its own word too.
 */
export const GITHUB_CHANGED = 'hanzo:github'

const changed = () => window.dispatchEvent(new Event(GITHUB_CHANGED))

/** Inline Slack Mark */
function SlackMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 54 54" fill="none" aria-hidden>
      <path d="M11.379 33.9993C11.379 37.1358 8.84512 39.6507 5.7276 39.6507C2.61008 39.6507 0.0572205 37.1168 0.0572205 33.9993C0.0572205 30.8817 2.5911 28.3479 5.70862 28.3479H11.36V33.9993H11.379Z" fill="#E01E5A"/>
      <path d="M14.1962 33.9997C14.1962 30.8632 16.7301 28.3483 19.8476 28.3483C22.9651 28.3483 25.499 30.8822 25.499 33.9997V48.1353C25.499 51.2718 22.9651 53.7867 19.8476 53.7867C16.7301 53.7867 14.1962 51.2718 14.1962 48.1353V33.9997Z" fill="#E01E5A"/>
      <path d="M19.8662 11.2673C16.7296 11.2673 14.2148 8.73347 14.2148 5.61594C14.2148 2.49842 16.7486 -0.0354538 19.8662 -0.0354538C22.9837 -0.0354538 25.5175 2.49842 25.5175 5.61594V11.2673H19.8662Z" fill="#36C5F0"/>
      <path d="M19.8682 14.1334C23.0047 14.1334 25.5196 16.6673 25.5196 19.7848C25.5196 22.9023 22.9857 25.4362 19.8682 25.4362H5.67566C2.53916 25.4362 0.0242615 22.9023 0.0242615 19.7848C0.0242615 16.6673 2.55814 14.1334 5.67566 14.1334H19.8682Z" fill="#36C5F0"/>
      <path d="M42.5323 19.7853C42.5323 16.6488 45.0662 14.1339 48.1837 14.1339C51.3012 14.1339 53.8351 16.6678 53.8351 19.7853C53.8351 22.9028 51.3012 25.4367 48.1837 25.4367H42.5323V19.7853Z" fill="#2EB67D"/>
      <path d="M39.7126 19.7934C39.7126 22.9299 37.1787 25.4448 34.0612 25.4448C30.9436 25.4448 28.4098 22.911 28.4098 19.7934V5.61986C28.4098 2.48336 30.9436 -0.0315399 34.0612 -0.0315399C37.1787 -0.0315399 39.7126 2.48336 39.7126 5.61986V19.7934Z" fill="#2EB67D"/>
      <path d="M34.0376 42.482C37.1741 42.482 39.689 45.0158 39.689 48.1334C39.689 51.2509 37.1552 53.7848 34.0376 53.7848C30.9201 53.7848 28.3862 51.2509 28.3862 48.1334V42.482H34.0376Z" fill="#ECB22E"/>
      <path d="M34.0381 39.6507C30.9016 39.6507 28.3867 37.1168 28.3867 33.9993C28.3867 30.8818 30.9206 28.3479 34.0381 28.3479H48.2306C51.3671 28.3479 53.882 30.8818 53.882 33.9993C53.882 37.1168 51.3482 39.6507 48.2306 39.6507H34.0381Z" fill="#ECB22E"/>
    </svg>
  )
}

export function Setup({ go }: { go?: (address: string) => void } = {}) {
  const { t } = useI18n()
  const { isAuthenticated, accessToken } = useIam()
  const { open: opens } = useBetas()
  const pathed = useHost().path !== null
  const [later, setLater, known] = usePref(LATER_KEY, false)
  const [step, setStep] = usePref(STEP_KEY, 1)
  const [skipped, setSkipped] = usePref<number[]>(SKIPPED_KEY, [])

  const [githubDone, setGithubDone] = usePref(GITHUB_KEY, false)
  const [slackDone, setSlackDone] = usePref(SLACK_KEY, false)
  const [pluginDone, setPluginDone] = usePref(PLUGIN_KEY, false)
  const [googleDone, setGoogleDone] = useKept(GOOGLE_KEY, false)
  const [googleAccounts, setGoogleAccounts] = useKept<string[]>(GOOGLE_ACCOUNTS_KEY, [])

  const [busy, setBusy] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  // One row until the person opens it; kept on the account, so it stays as they left it.
  const [open, setOpen] = usePref(OPEN_KEY, false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  // A first press on Disconnect asks; the second lets go of GitHub.
  const [dropping, setDropping] = useState(false)
  const [githubOwn, setGithubOwn] = useState(false)
  const [syncTurn, setSyncTurn] = useState(0)

  const signed = isAuthenticated && Boolean(accessToken)
  const accountList = Array.isArray(googleAccounts) ? googleAccounts : []
  const hasGoogle = googleDone || accountList.length > 0
  // Google Workspace is a private beta until Google verifies its scopes.
  const workspace = opens('workspace')

  // Customize's plugins, inside the app where the host reads the path, else Dev on the site.
  const openPlugins = () => (pathed && go ? go(app(PLUGINS)) : window.location.assign(site(app(PLUGINS))))

  // The token itself is lib/gmail's to keep; Setup lists the addresses.
  const addGoogleAccount = (rawEmail: string, tokenData?: { accessToken: string; scope?: string }) => {
    if (tokenData?.accessToken) keep(rawEmail, tokenData)
    const clean = rawEmail.trim().toLowerCase()
    const current = Array.isArray(googleAccounts) ? googleAccounts : []
    setGoogleAccounts(clean && !current.includes(clean) ? [...current, clean] : current)
    setGoogleDone(true)
  }

  const removeGoogleAccount = (targetEmail: string) => {
    drop(targetEmail)
    const next = (Array.isArray(googleAccounts) ? googleAccounts : []).filter((a) => a !== targetEmail)
    setGoogleAccounts(next)
    if (next.length === 0) setGoogleDone(false)
  }

  // Sync with remote workspace integrations & connectors (never from IAM login linked-accounts,
  // because basic IAM sign-in does not grant Google Drive/Docs/Sheets/Gmail/Calendar permissions).
  useEffect(() => {
    if (!signed) return
    let live = true
    const auth = scope()

    Promise.all([
      fetch(`${api()}/v1/provider`, { headers: auth })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${api()}/v1/connection`, { headers: auth })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${api()}/v1/tool/plugins/authored`, { headers: auth })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${api()}/v1/tool/mcp/servers`, { headers: auth })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([integrationsData, connectionsData, pluginsData, serversData]) => {
      if (!live) return
      // A plugin the org built, or an MCP server it added: Customize's own lists.
      const built = Array.isArray(pluginsData?.plugins) ? pluginsData.plugins.length : 0
      const added = Array.isArray(serversData?.servers) ? serversData.servers.length : 0
      if (built + added > 0) setPluginDone(true)

      const found = linked(integrationsData, connectionsData)
      if (!found) return
      const connectedSet = found.ids
      const discoveredGoogleAccounts = found.google

      const remoteSlack = connectedSet.has('slack')
      const remoteGoogle =
        connectedSet.has('google') ||
        connectedSet.has('gmail') ||
        connectedSet.has('google-drive') ||
        connectedSet.has('google-calendar')

      // GitHub follows what is connected, both ways, so a Disconnect on Projects
      // reads here too; a half answer only ever adds it.
      if (found.whole || found.github) setGithubDone(found.github)
      if (found.whole || found.own) setGithubOwn(found.own)
      if (remoteSlack) setSlackDone(true)
      if (remoteGoogle) setGoogleDone(true)
      if (discoveredGoogleAccounts.length > 0) {
        const merged = Array.from(new Set([...accountList, ...discoveredGoogleAccounts]))
        if (merged.length !== accountList.length) {
          setGoogleAccounts(merged)
        }
      }
    })

    return () => {
      live = false
    }
  }, [signed, syncTurn])

  // Listen for postMessage completion from /auth/callback popup, focus/visibility return,
  // and GitHub changed on this page (here, on Projects or in Settings)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return
      const data = ev.data as {
        type?: string
        email?: string
        accessToken?: string
        scope?: string
      } | null
      if (data?.type === 'hanzo-google-workspace-connected') {
        addGoogleAccount(data.email || '', {
          accessToken: data.accessToken || '',
          scope: data.scope,
        })
        setSyncTurn((n) => n + 1)
      }
    }
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        setSyncTurn((n) => n + 1)
      }
    }
    const onFocus = () => setSyncTurn((n) => n + 1)
    const onGithub = () => setSyncTurn((n) => n + 1)

    window.addEventListener('message', onMessage)
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('focus', onFocus)
    window.addEventListener(GITHUB_CHANGED, onGithub)
    return () => {
      window.removeEventListener('message', onMessage)
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener(GITHUB_CHANGED, onGithub)
    }
  }, [signed, googleAccounts])

  const totalDone = (githubDone ? 1 : 0) + (slackDone ? 1 : 0) + (pluginDone ? 1 : 0)
  const allDone = totalDone === 3
  const activeStep = step === 1 || step === 2 || step === 3 ? step : 1

  const skippedList = Array.isArray(skipped) ? skipped : []
  const clearSkipped = (n: 1 | 2 | 3) => {
    if (skippedList.includes(n)) setSkipped(skippedList.filter((s) => s !== n))
  }

  // Dismissed on another machine is dismissed here: the account answers before the card draws.
  if (!signed || !known || (later && !modalOpen)) return null

  const openOAuthPopup = (
    authorizeUrl: string,
    provider: 'github' | 'slack',
    label: string,
    onDone: () => void,
  ) => {
    const popup = window.open(authorizeUrl, `hanzo-oauth-${provider}`, 'width=600,height=700')
    if (!popup) {
      window.open(authorizeUrl, '_blank', 'noopener,noreferrer')
      return
    }
    // The return page hands the answer back and closes the popup (lib/oauth);
    // a popup closed without one still re-reads what is connected. GitHub's is
    // said on the page, so Projects reads it too.
    awaitAnswer(popup, provider, (answer) => {
      if (answer?.ok) onDone()
      else if (answer) setErrorMsg(t('Could not connect {provider} right now. Please try again.', { provider: label }))
      if (provider === 'github') changed()
      else setSyncTurn((n) => n + 1)
    })
  }

  const connectOAuthProvider = async (
    provider: 'github' | 'slack' | 'google',
    label: string,
    onDone: () => void,
  ) => {
    if (!signed) {
      enter()
      return
    }
    setBusy(provider)
    setErrorMsg(null)
    try {
      if (provider === 'google') {
        try {
          await connect()
          setGoogleAccounts(accounts())
          setGoogleDone(true)
          setSyncTurn((n) => n + 1)
          onDone()
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : t('Could not connect {provider} right now. Please try again.', { provider: label }))
        }
        return
      }
      const res = await fetch(`${api()}/v1/provider/${provider}/connect`, {
        method: 'POST',
        headers: { ...scope(), 'Content-Type': 'application/json' },
        // Without a return the callback lands on the console's /connectors,
        // where the popup stays open; RETURN is the page that closes it.
        body: JSON.stringify({ return: RETURN }),
      })
      if (!res.ok) {
        let detail = ''
        try {
          const errJson = (await res.json()) as { error?: string | { message?: string }; message?: string }
          detail =
            (typeof errJson?.error === 'string' ? errJson.error : errJson?.error?.message) ||
            errJson?.message ||
            ''
        } catch {
          // ignore
        }
        setErrorMsg(
          detail || t('Could not connect {provider} right now. Please try again.', { provider: label }),
        )
        return
      }
      const j = (await res.json()) as { authorizeUrl?: string; connected?: boolean }
      if (j.authorizeUrl) {
        openOAuthPopup(j.authorizeUrl, provider, label, onDone)
      } else if (j.connected) {
        onDone()
      }
    } catch {
      setErrorMsg(t('Could not connect {provider} right now. Please try again.', { provider: label }))
    } finally {
      setBusy(null)
    }
  }

  const notifyConnected = (provider: string) => {
    void import('@hanzo/ui').then((mod) => {
      if ('toast' in mod && typeof mod.toast?.success === 'function') {
        mod.toast.success(t('{provider} connected', { provider }))
      }
    })
  }

  const dismissSetup = () => {
    setModalOpen(false)
    setLater(true)
    void import('@hanzo/ui').then((mod) => {
      if ('toast' in mod && typeof mod.toast === 'function') {
        mod.toast(t('Quick setup hidden'), {
          id: 'hanzo:setup-dismissed',
          duration: 5000,
          action: {
            label: t('Undo'),
            onClick: () => {
              setLater(false)
            },
          },
        })
      }
    })
  }

  const skipStep = (n: 1 | 2 | 3) => {
    if (!skippedList.includes(n)) setSkipped([...skippedList, n])
    if (n === 1) setStep(2)
    else if (n === 2) setStep(3)
    else setOpen(false)
  }

  // 1. Connect GitHub
  const handleConnectGithub = () =>
    connectOAuthProvider('github', 'GitHub', () => {
      clearSkipped(1)
      setGithubDone(true)
      setStep(slackDone ? 3 : 2)
      notifyConnected('GitHub')
    })

  // Let go of GitHub, so another account can be connected, as Projects does: the
  // reader's own link first, else the org's GitHub accounts. For those the platform
  // also removes its App from an account no other organization uses, so the next
  // connect is a fresh install. An org admin's act: anyone else is told so.
  const handleDisconnectGithub = async () => {
    if (!dropping) {
      setDropping(true)
      return
    }
    setBusy('github')
    setErrorMsg(null)
    try {
      const res = await fetch(`${api()}${leaving(githubOwn)}`, {
        method: 'POST',
        headers: { ...scope(), 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (!res.ok) {
        setErrorMsg(
          res.status === 403 && !githubOwn
            ? t('Only an organization admin can disconnect GitHub.')
            : t('Could not disconnect {provider} right now. Please try again.', { provider: 'GitHub' }),
        )
        return
      }
      setGithubDone(false)
      setStep(1)
      // Projects reads it again, and so does this card.
      changed()
    } catch {
      setErrorMsg(t('Could not disconnect {provider} right now. Please try again.', { provider: 'GitHub' }))
    } finally {
      setDropping(false)
      setBusy(null)
    }
  }

  // 2. Connect Slack
  const handleConnectSlack = () =>
    connectOAuthProvider('slack', 'Slack', () => {
      clearSkipped(2)
      setSlackDone(true)
      setStep(3)
      notifyConnected('Slack')
    })

  // Google Workspace, the private beta (Drive, Docs, Sheets, Gmail & Calendar; one or many accounts)
  const handleConnectGoogle = () =>
    connectOAuthProvider('google', 'Google', () => {
      setGoogleDone(true)
      notifyConnected('Google Workspace')
    })

  return (
    <>
      <YStack
        data-slot="setup"
        role="region"
        aria-label={t('Onboarding (1-2-3)')}
        gap="$2.5"
        px="$3"
        py={open ? '$3' : '$2'}
        rounded="$4"
        borderWidth={1}
        borderColor="$borderColor"
        bg="$raised"
        width="100%"
        maxW="100%"
        minW={0}
        overflow="hidden"
      >
        {/* Header with Step Dots & Controls */}
        <XStack items="center" justify="space-between" gap="$1.5" minW={0}>
          <XStack
            render="button"
            data-slot="setup-toggle"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            items="center"
            gap="$1.5"
            minW={0}
            flex={1}
            minH={26}
            bg="transparent"
            borderWidth={0}
            cursor="pointer"
            focusVisibleStyle={FOCUS_RING}
          >
            <Sparkles size={15} color="var(--primary)" aria-hidden />
            <SizableText size="$2" fontWeight="600" color="$ink" numberOfLines={1}>
              {allDone ? t('Onboarding complete') : t('Quick setup ({n}/3)', { n: totalDone })}
            </SizableText>
            {open ? <ChevronDown size={14} aria-hidden color="var(--muted-foreground)" /> : <ChevronRight size={14} aria-hidden color="var(--muted-foreground)" data-i18n-mirror />}
          </XStack>
          <XStack items="center" gap="$1" shrink={0}>
            {open ? <Box
              render={<button type="button" title={t('Expand onboarding popup')} />}
              aria-label={t('Expand onboarding popup')}
              onClick={() => setModalOpen(true)}
              width={26}
              height={26}
              $max-sm={{ width: 44, height: 44 }}
              rounded={999}
              display="flex"
              items="center"
              justify="center"
              bg="transparent"
              borderWidth={0}
              hoverStyle={{ bg: '$hover' }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            >
              <Maximize2 size={13} aria-hidden color="var(--muted-foreground)" />
            </Box> : null}
            <Box
              render={<button type="button" title={t('Dismiss quick setup')} />}
              data-slot="setup-dismiss"
              aria-label={t('Dismiss quick setup')}
              onClick={dismissSetup}
              width={26}
              height={26}
              $max-sm={{ width: 44, height: 44 }}
              rounded={999}
              display="flex"
              items="center"
              justify="center"
              bg="transparent"
              borderWidth={0}
              hoverStyle={{ bg: '$hover' }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            >
              <X size={14} aria-hidden color="var(--muted-foreground)" />
            </Box>
          </XStack>
        </XStack>

        {open ? (
          <>
          {/* Interactive 3-slit horizontal progress bar: click any slit to jump directly to Step 1, 2, or 3 */}
          <XStack gap="$1" width="100%">
            <Box
              render="button"
              aria-label={t('Step 1: Connect GitHub')}
              aria-current={activeStep === 1 ? 'step' : undefined}
              onClick={() => setStep(1)}
              flex={1}
              height={3}
              rounded={0}
              borderWidth={0}
              bg={githubDone ? GOOD : activeStep === 1 ? '$ink' : '$edge'}
              hoverStyle={{ opacity: 0.85 }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            />
            <Box
              render="button"
              aria-label={t('Step 2: Connect Slack')}
              aria-current={activeStep === 2 ? 'step' : undefined}
              onClick={() => setStep(2)}
              flex={1}
              height={3}
              rounded={0}
              borderWidth={0}
              bg={slackDone ? GOOD : activeStep === 2 ? '$ink' : '$edge'}
              hoverStyle={{ opacity: 0.85 }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            />
            <Box
              render="button"
              aria-label={t('Step 3: Connect a plugin')}
              aria-current={activeStep === 3 ? 'step' : undefined}
              onClick={() => setStep(3)}
              flex={1}
              height={3}
              rounded={0}
              borderWidth={0}
              bg={pluginDone ? GOOD : activeStep === 3 ? '$ink' : '$edge'}
              hoverStyle={{ opacity: 0.85 }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            />
          </XStack>

          {allDone ? (
            <YStack gap="$2" pt="$1">
              <XStack items="center" gap="$2">
                <Check size={16} color={GOOD} aria-hidden />
                <Text fontSize="$2" color="$ink" fontWeight="500">
                  {t('GitHub, Slack & a plugin connected')}
                </Text>
              </XStack>
              {workspace && accountList.length > 0 ? (
                <XStack gap="$1" flexWrap="wrap">
                  {accountList.map((acct) => (
                    <XStack
                      key={acct}
                      items="center"
                      gap="$1"
                      px="$2"
                      py="$0.5"
                      rounded="$2"
                      bg="$edge"
                    >
                      <Text fontSize="$1" color="$ink" numberOfLines={1}>
                        {acct}
                      </Text>
                      <Box
                        render="button"
                        aria-label={t('Remove {account}', { account: acct })}
                        onClick={() => removeGoogleAccount(acct)}
                        rounded="$1"
                        focusVisibleStyle={FOCUS_RING}
                        cursor="pointer"
                      >
                        <X size={11} color="$soft" aria-hidden />
                      </Box>
                    </XStack>
                  ))}
                </XStack>
              ) : null}
              <XStack gap="$1.5" items="center" flexWrap="wrap">
                {workspace ? (
                    <Box
                      render="button"
                      onClick={handleConnectGoogle}
                      px="$2.5"
                      py="$1"
                      $max-sm={{ minH: 44 }}
                      rounded="$3"
                      bg="$edge"
                      hoverStyle={{ bg: '$hover' }}
                      focusVisibleStyle={FOCUS_RING}
                      cursor="pointer"
                    >
                      <XStack items="center" gap="$1">
                        <Plus size={12} color="$ink" aria-hidden />
                        <Text fontSize="$1" fontWeight="500" color="$ink">
                          {t('Add Google account')}
                        </Text>
                      </XStack>
                    </Box>
                ) : null}
                <Box
                  render="button"
                  onClick={dismissSetup}
                  px="$2.5"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="$edge"
                  hoverStyle={{ bg: '$hover' }}
                  focusVisibleStyle={FOCUS_RING}
                  items="center"
                  justify="center"
                  cursor="pointer"
                >
                  <Text fontSize="$2" fontWeight="500">{t('Done')}</Text>
                </Box>
              </XStack>
            </YStack>
          ) : activeStep === 1 ? (
            /* Step 1: GitHub */
            <YStack gap="$2" minW={0}>
              <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap" minW={0}>
                <XStack items="center" gap="$2" minW={0} flex={1}>
                  <ProviderMark org="github" size={18} />
                  <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>{t('1. Connect GitHub')}</Text>
                </XStack>
                {githubDone ? (
                  <XStack items="center" gap="$1" shrink={0}>
                    <Check size={12} color={GOOD} aria-hidden />
                    <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                  </XStack>
                ) : null}
              </XStack>
              <Text fontSize="$1" color="$soft">
                {t('Sync repositories, PRs, and team repository context.')}
              </Text>
              <XStack gap="$1.5" items="center" pt="$1" flexWrap="wrap">
                <Box
                  render="button"
                  onClick={handleConnectGithub}
                  aria-disabled={busy === 'github'}
                  px="$2.5"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                  opacity={busy === 'github' ? 0.6 : 1}
                >
                  <Text fontSize="$1" fontWeight="600" color="var(--accent-foreground)">
                    {busy === 'github' ? t('Connecting…') : githubDone ? t('Reconnect') : t('Connect GitHub')}
                  </Text>
                </Box>
                {githubDone ? (
                  <Box
                    render="button"
                    onClick={() => void handleDisconnectGithub()}
                    aria-disabled={busy === 'github'}
                    px="$2"
                    py="$1"
                    $max-sm={{ minH: 44 }}
                    rounded="$3"
                    bg="transparent"
                    hoverStyle={{ bg: '$hover' }}
                    focusVisibleStyle={FOCUS_RING}
                    cursor="pointer"
                  >
                    <Text fontSize="$1" color={dropping ? '$ink' : '$soft'}>{dropping ? t('Confirm disconnect') : t('Disconnect')}</Text>
                  </Box>
                ) : null}
                <Box
                  render="button"
                  data-slot="setup-skip-1"
                  onClick={() => skipStep(1)}
                  px="$2"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="transparent"
                  hoverStyle={{ bg: '$hover' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$1" color="$soft">{t('Skip')}</Text>
                </Box>
              </XStack>
            </YStack>
          ) : activeStep === 2 ? (
            /* Step 2: Slack */
            <YStack gap="$2" minW={0}>
              <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap" minW={0}>
                <XStack items="center" gap="$2" minW={0} flex={1}>
                  <SlackMark size={18} />
                  <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>{t('2. Connect Slack')}</Text>
                </XStack>
                {slackDone ? (
                  <XStack items="center" gap="$1" shrink={0}>
                    <Check size={12} color={GOOD} aria-hidden />
                    <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                  </XStack>
                ) : null}
              </XStack>
              <Text fontSize="$1" color="$soft">
                {t('Route agent notifications and chat in team channels.')}
              </Text>
              <XStack gap="$1.5" items="center" pt="$1" flexWrap="wrap">
                <Box
                  render="button"
                  onClick={handleConnectSlack}
                  aria-disabled={busy === 'slack'}
                  px="$2.5"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                  opacity={busy === 'slack' ? 0.6 : 1}
                >
                  <Text fontSize="$1" fontWeight="600" color="var(--accent-foreground)">
                    {busy === 'slack' ? t('Connecting…') : slackDone ? t('Reconnect') : t('Connect Slack')}
                  </Text>
                </Box>
                <Box
                  render="button"
                  data-slot="setup-skip-2"
                  onClick={() => skipStep(2)}
                  px="$2"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="transparent"
                  hoverStyle={{ bg: '$hover' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$1" color="$soft">{t('Skip')}</Text>
                </Box>
              </XStack>
            </YStack>
          ) : (
            /* Step 3: a plugin or connector, in Dev's Customize; Google Workspace below it for the private beta */
            <YStack gap="$2" minW={0}>
              <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap" minW={0}>
                <XStack items="center" gap="$2" minW={0} flex={1}>
                  <Plug size={18} color="var(--foreground)" aria-hidden />
                  <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>{t('3. Connect a plugin')}</Text>
                </XStack>
                {pluginDone ? (
                  <XStack items="center" gap="$1" shrink={0}>
                    <Check size={12} color={GOOD} aria-hidden />
                    <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                  </XStack>
                ) : null}
              </XStack>
              <Text fontSize="$1" color="$soft">
                {t('Give your agents tools: build a plugin or add an MCP server in Customize.')}
              </Text>
              <XStack gap="$1.5" items="center" pt="$1" flexWrap="wrap">
                <Box
                  render="button"
                  onClick={openPlugins}
                  px="$2.5"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$1" fontWeight="600" color="var(--accent-foreground)">
                    {pluginDone ? t('Open plugins') : t('Connect a plugin')}
                  </Text>
                </Box>
                <Box
                  render="button"
                  data-slot="setup-skip-3"
                  onClick={() => (pluginDone ? dismissSetup() : skipStep(3))}
                  px="$2"
                  py="$1"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="transparent"
                  hoverStyle={{ bg: '$hover' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$1" color="$soft">
                    {pluginDone ? t('Done') : t('Skip')}
                  </Text>
                </Box>
              </XStack>
              {workspace ? (
                <YStack gap="$2" minW={0} pt="$2" borderTopWidth={1} borderColor="$borderColor" data-slot="setup-workspace">
                  <XStack items="center" justify="space-between" gap="$1.5" flexWrap="wrap" minW={0}>
                    <XStack items="center" gap="$2" minW={0} flex={1}>
                      <ProviderMark org="google" size={18} />
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>{t('Google Workspace')}</Text>
                    </XStack>
                    {hasGoogle ? (
                      <XStack items="center" gap="$1" shrink={0}>
                        <Check size={12} color={GOOD} aria-hidden />
                        <Text fontSize="$1" color={GOOD} fontWeight="600">
                          {accountList.length > 1
                            ? t('{n} connected', { n: accountList.length })
                            : t('Connected')}
                        </Text>
                      </XStack>
                    ) : null}
                  </XStack>
                  <Text fontSize="$1" color="$soft">
                    {t('Grant Drive, Docs, Sheets, Gmail & Calendar permissions. Add personal, work, or multiple org accounts.')}
                  </Text>
                  {accountList.length > 0 ? (
                    <XStack gap="$1" flexWrap="wrap">
                      {accountList.map((acct) => (
                        <XStack
                          key={acct}
                          items="center"
                          gap="$1"
                          px="$2"
                          py="$0.5"
                          rounded="$2"
                          bg="$edge"
                        >
                          <Text fontSize="$1" color="$ink" numberOfLines={1}>
                            {acct}
                          </Text>
                          <Box
                            render="button"
                            aria-label={t('Remove {account}', { account: acct })}
                            onClick={() => removeGoogleAccount(acct)}
                            rounded="$1"
                            focusVisibleStyle={FOCUS_RING}
                            cursor="pointer"
                          >
                            <X size={11} color="var(--muted-foreground)" aria-hidden />
                          </Box>
                        </XStack>
                      ))}
                    </XStack>
                  ) : null}
                  <XStack gap="$1.5" items="center" pt="$1" flexWrap="wrap">
                    <Box
                      render="button"
                      onClick={handleConnectGoogle}
                      aria-disabled={busy === 'google'}
                      px="$2.5"
                      py="$1"
                      $max-sm={{ minH: 44 }}
                      rounded="$3"
                      bg="var(--accent)"
                      borderWidth={1}
                      borderColor="var(--border-strong)"
                      hoverStyle={{ bg: 'var(--accent-hover)' }}
                      focusVisibleStyle={FOCUS_RING}
                      cursor="pointer"
                      opacity={busy === 'google' ? 0.6 : 1}
                    >
                      <Text fontSize="$1" fontWeight="600" color="var(--accent-foreground)">
                        {busy === 'google'
                          ? t('Connecting…')
                          : hasGoogle
                            ? t('+ Add Google account')
                            : t('Connect Google')}
                      </Text>
                    </Box>
                  </XStack>
                </YStack>
              ) : null}
            </YStack>
          )}

          {errorMsg ? (
            <Text fontSize="$1" color={BAD}>
              {errorMsg}
            </Text>
          ) : null}
          </>
        ) : null}
      </YStack>

      {/* Pop-up Dialog for 1-2-3 Full View */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent maxW={520} rounded="$6" gap="$4" p="$5">
          <DialogTitle>
            <XStack items="center" gap="$2">
              <Sparkles size={20} color="var(--primary)" aria-hidden />
              <Text fontSize="$5" fontWeight="600" color="$ink">
                {t('Set up {brand} in 3 steps', { brand: brand() })}
              </Text>
            </XStack>
          </DialogTitle>
          <Text fontSize="$2" color="$soft">
            {t('Connect your code, your team chat, and the tools your agents use.', { brand: brand() })}
          </Text>

          <YStack gap="$3">
            {/* Step 1 Item */}
            <XStack
              p="$3"
              rounded="$4"
              borderWidth={1}
              borderColor={githubDone ? GOOD : '$borderColor'}
              bg="$raised"
              items="center"
              justify="space-between"
              gap="$3"
            >
              <XStack items="center" gap="$3" flex={1}>
                <ProviderMark org="github" size={24} />
                <YStack flex={1} minW={0}>
                  <Text fontSize="$3" fontWeight="600" color="$ink">{t('1. GitHub')}</Text>
                  <Text fontSize="$1" color="$soft">{t('Sync repositories, PRs, and code context')}</Text>
                </YStack>
              </XStack>
              {githubDone ? (
                <XStack items="center" gap="$2">
                  <XStack items="center" gap="$1" px="$2" py="$1" rounded="$2" bg="$hover">
                    <Check size={14} color={GOOD} />
                    <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                  </XStack>
                  <Box
                    render="button"
                    onClick={() => void handleDisconnectGithub()}
                    aria-disabled={busy === 'github'}
                    px="$2"
                    py="$1"
                    $max-sm={{ minH: 44 }}
                    rounded="$3"
                    bg="transparent"
                    hoverStyle={{ bg: '$hover' }}
                    focusVisibleStyle={FOCUS_RING}
                    cursor="pointer"
                  >
                    <Text fontSize="$1" color={dropping ? '$ink' : '$soft'}>{dropping ? t('Confirm disconnect') : t('Disconnect')}</Text>
                  </Box>
                </XStack>
              ) : (
                <Box
                  render="button"
                  onClick={handleConnectGithub}
                  px="$3"
                  py="$1.5"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$2" fontWeight="600" color="var(--accent-foreground)">
                    {busy === 'github' ? t('Connecting…') : t('Connect')}
                  </Text>
                </Box>
              )}
            </XStack>

            {/* Step 2 Item */}
            <XStack
              p="$3"
              rounded="$4"
              borderWidth={1}
              borderColor={slackDone ? GOOD : '$borderColor'}
              bg="$raised"
              items="center"
              justify="space-between"
              gap="$3"
            >
              <XStack items="center" gap="$3" flex={1}>
                <SlackMark size={24} />
                <YStack flex={1} minW={0}>
                  <Text fontSize="$3" fontWeight="600" color="$ink">{t('2. Slack')}</Text>
                  <Text fontSize="$1" color="$soft">{t('Notifications and agent bot chat in channels')}</Text>
                </YStack>
              </XStack>
              {slackDone ? (
                <XStack items="center" gap="$1" px="$2" py="$1" rounded="$2" bg="$hover">
                  <Check size={14} color={GOOD} />
                  <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                </XStack>
              ) : (
                <Box
                  render="button"
                  onClick={handleConnectSlack}
                  px="$3"
                  py="$1.5"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$2" fontWeight="600" color="var(--accent-foreground)">
                    {busy === 'slack' ? t('Connecting…') : t('Connect')}
                  </Text>
                </Box>
              )}
            </XStack>

            {/* Step 3 Item */}
            <XStack
              p="$3"
              rounded="$4"
              borderWidth={1}
              borderColor={pluginDone ? GOOD : '$borderColor'}
              bg="$raised"
              items="center"
              justify="space-between"
              gap="$3"
            >
              <XStack items="center" gap="$3" flex={1}>
                <Plug size={24} color="var(--foreground)" aria-hidden />
                <YStack flex={1} minW={0}>
                  <Text fontSize="$3" fontWeight="600" color="$ink">{t('3. Plugins')}</Text>
                  <Text fontSize="$1" color="$soft">{t('Plugins and MCP servers your agents can call')}</Text>
                </YStack>
              </XStack>
              {pluginDone ? (
                <XStack items="center" gap="$1" px="$2" py="$1" rounded="$2" bg="$hover">
                  <Check size={14} color={GOOD} />
                  <Text fontSize="$1" color={GOOD} fontWeight="600">{t('Connected')}</Text>
                </XStack>
              ) : (
                <Box
                  render="button"
                  onClick={openPlugins}
                  px="$3"
                  py="$1.5"
                  $max-sm={{ minH: 44 }}
                  rounded="$3"
                  bg="var(--accent)"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: 'var(--accent-hover)' }}
                  focusVisibleStyle={FOCUS_RING}
                  cursor="pointer"
                >
                  <Text fontSize="$2" fontWeight="600" color="var(--accent-foreground)">
                    {t('Open')}
                  </Text>
                </Box>
              )}
            </XStack>

            {/* Google Workspace, the private beta */}
            {workspace ? (
                <YStack
                  p="$3"
                  rounded="$4"
                  borderWidth={1}
                  borderColor={hasGoogle ? GOOD : '$borderColor'}
                  bg="$raised"
                  gap="$2.5"
                >
                  <XStack items="center" justify="space-between" gap="$3">
                    <XStack items="center" gap="$3" flex={1}>
                      <ProviderMark org="google" size={24} />
                      <YStack flex={1} minW={0}>
                        <Text fontSize="$3" fontWeight="600" color="$ink">
                          {t('Google Workspace · private beta')}
                        </Text>
                        <Text fontSize="$1" color="$soft">
                          {t('Edit Drive files, Docs, Sheets, Gmail & Calendar across personal and business accounts')}
                        </Text>
                      </YStack>
                    </XStack>
                    <Box
                      render="button"
                      onClick={handleConnectGoogle}
                      px="$3"
                      py="$1.5"
                      $max-sm={{ minH: 44 }}
                      rounded="$3"
                      bg="var(--accent)"
                      borderWidth={1}
                      borderColor="var(--border-strong)"
                      hoverStyle={{ bg: 'var(--accent-hover)' }}
                      focusVisibleStyle={FOCUS_RING}
                      cursor="pointer"
                    >
                      <Text fontSize="$2" fontWeight="600" color="var(--accent-foreground)">
                        {busy === 'google'
                          ? t('Connecting…')
                          : hasGoogle
                            ? t('+ Add account')
                            : t('Connect')}
                      </Text>
                    </Box>
                  </XStack>
                  {accountList.length > 0 ? (
                    <XStack gap="$1.5" flexWrap="wrap">
                      {accountList.map((acct) => (
                        <XStack
                          key={acct}
                          items="center"
                          gap="$1.5"
                          px="$2.5"
                          py="$1"
                          rounded="$2"
                          bg="$hover"
                        >
                          <Check size={12} color={GOOD} aria-hidden />
                          <Text fontSize="$1" color="$ink" fontWeight="500">
                            {acct}
                          </Text>
                          <Box
                            render="button"
                            aria-label={t('Remove {account}', { account: acct })}
                            onClick={() => removeGoogleAccount(acct)}
                            rounded="$1"
                            focusVisibleStyle={FOCUS_RING}
                            cursor="pointer"
                          >
                            <X size={12} color="var(--muted-foreground)" aria-hidden />
                          </Box>
                        </XStack>
                      ))}
                    </XStack>
                  ) : null}
                </YStack>
            ) : null}
          </YStack>

          <XStack justify="space-between" items="center" gap="$2" pt="$2" flexWrap="wrap">
            <Box
              render={<button type="button" />}
              data-slot="setup-modal-dismiss"
              onClick={dismissSetup}
              px="$3"
              py="$2"
              $max-sm={{ minH: 44 }}
              rounded="$3"
              bg="transparent"
              borderWidth={0}
              hoverStyle={{ bg: '$hover' }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            >
              <Text fontSize="$2" color="$soft">{t('Don’t show again')}</Text>
            </Box>
            <Box
              render={<button type="button" />}
              onClick={() => setModalOpen(false)}
              px="$4"
              py="$2"
              $max-sm={{ minH: 44 }}
              rounded="$3"
              bg="transparent"
              borderWidth={1}
              borderColor="var(--border-strong)"
              hoverStyle={{ bg: '$hover' }}
              focusVisibleStyle={FOCUS_RING}
              cursor="pointer"
            >
              <Text fontSize="$2" fontWeight="500" color="$ink">{t('Close')}</Text>
            </Box>
          </XStack>
        </DialogContent>
      </Dialog>
    </>
  )
}
