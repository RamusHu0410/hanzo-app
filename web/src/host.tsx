import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { ORG_KEY } from '@hanzo/event'
import { GuiProvider, Theme } from '@hanzo/gui'
import { I18nProvider } from '@hanzo/i18n/react'
import { IamProvider, useIam } from '@hanzo/iam/react'
import { configure, Look, Rooms, type Link, type Router } from '@hanzo/app'
import { App } from '@hanzo/app/App'
import { DevOpenRoute, isDevOpenPath } from '@hanzo/app/DevOpen'
import { AppErrorBoundary } from '@hanzo/app/FeedbackDialog'
import { OAuthReturnRoute } from '@hanzo/app/OAuthReturnRoute'
import { resolveI18nAccount, resolveI18nUserId } from '@hanzo/app/lib/i18n-account'
import { parseOAuthReturn } from '@hanzo/app/lib/oauth-return'
import { seedPromptFromAddress, seedPromptFromWindow } from '@hanzo/app/lib/seed-prompt'
import { useSidebarResizer } from '@hanzo/app/lib/sidebar-resizer'
import { useScheme } from '@hanzo/appearance'
import { Button, Text, XStack, YStack } from '@hanzo/ui'
import { Cloud, Cpu, LogIn } from 'lucide-react'

import config from '../gui.config.ts'
import {
  fetchCapabilities,
  readStoredPlacement,
  resolveOssEndpoints,
  sendChatCompletion,
  writeStoredPlacement,
  type CapabilitiesSnapshot,
  type PlacementPolicy,
} from './runtime.ts'

seedPromptFromWindow()

const initialStoredPlacement = readStoredPlacement()
const endpoints = resolveOssEndpoints({
  config: typeof window !== 'undefined' ? window.__HANZO_OSS_CONFIG__ : undefined,
  locationOrigin: typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000',
  locationHostname: typeof window !== 'undefined' ? window.location.hostname : '127.0.0.1',
  storedPlacement: initialStoredPlacement,
})

let activePlacement: PlacementPolicy = endpoints.placement

async function probeLocalRuntimeCapability() {
  const caps = await fetchCapabilities({
    apiOrigin: endpoints.apiOrigin,
    placement: activePlacement,
  })
  if (!caps.capabilities.agents.available && !caps.capabilities.chat.available) {
    return null
  }
  return {
    kind: 'machine' as const,
    id: 'local-runtime',
    label: caps.placement === 'sovereign' ? 'Sovereign Runtime' : 'Local Runtime',
    zap: endpoints.apiOrigin,
    token: async () => '',
  }
}

configure({
  site: endpoints.siteOrigin,
  home: '/chat',
  signUp: '/signup',
  api: endpoints.apiOrigin,
  iam: endpoints.iamOrigin,
  brand: 'Hanzo',
  key: ORG_KEY.hanzo,
  runtime: probeLocalRuntimeCapability,
  ...(activePlacement !== 'cloud'
    ? {
        local: {
          chat: ({ messages, model, signal }) =>
            sendChatCompletion({
              messages,
              model,
              placement: activePlacement,
              apiOrigin: endpoints.apiOrigin,
              signal,
            }),
        },
      }
    : {}),
})

const listeners = new Set<() => void>()
const notify = () => {
  for (const fn of listeners) fn()
}
const snapshot = () => `${window.location.pathname}${window.location.search}${window.location.hash}`

const origPush = window.history.pushState.bind(window.history)
const origReplace = window.history.replaceState.bind(window.history)
window.history.pushState = (...args) => {
  const prev = snapshot()
  origPush(...args)
  if (snapshot() !== prev) notify()
}
window.history.replaceState = (...args) => {
  const prev = snapshot()
  origReplace(...args)
  if (snapshot() !== prev) notify()
}
window.addEventListener('popstate', notify)
window.addEventListener('hashchange', notify)

const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

const router: Router = {
  push: (url: string) => window.history.pushState(null, '', url),
  replace: (url: string) => window.history.replaceState(null, '', url),
  back: () => window.history.back(),
  forward: () => window.history.forward(),
}

const Anchor: Link = ({ href, onClick, children, ...rest }) => (
  <a
    href={href}
    onClick={(e: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(e)
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
      if (href.startsWith('/')) {
        e.preventDefault()
        router.push(href)
      }
    }}
    {...rest}
  >
    {children}
  </a>
)

const IAM = {
  serverUrl: endpoints.iamOrigin,
  clientId: endpoints.clientId,
  redirectUri: `${window.location.origin}/auth/callback`,
  organization: 'hanzo',
  application: 'hanzo-app',
}

function OssI18nProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, accessToken } = useIam()
  const userId = useMemo(
    () => resolveI18nUserId(isAuthenticated, user, accessToken),
    [isAuthenticated, user, accessToken],
  )
  const account = useMemo(
    () => resolveI18nAccount(isAuthenticated, endpoints.apiOrigin, accessToken),
    [isAuthenticated, accessToken],
  )
  return (
    <I18nProvider userId={userId} account={account}>
      {children}
    </I18nProvider>
  )
}

function OssAuthStart({ mode }: { mode: 'login' | 'signup' }) {
  const { sdk, isAuthenticated, isLoading } = useIam()
  const [error, setError] = useState('')

  useEffect(() => {
    if (isLoading) return
    if (isAuthenticated) {
      router.replace('/chat')
      return
    }
    let cancelled = false
    const next = new URLSearchParams(window.location.search).get('next')
    if (next) {
      try {
        sessionStorage.setItem('hanzo:oss:next', next)
      } catch {
        // ignore
      }
    }
    sdk
      .getSigninUrl()
      .then((url) => {
        if (cancelled) return
        const target = mode === 'signup' && url.includes('/login') ? url.replace('/login', '/signup') : url
        window.location.replace(target)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [sdk, isAuthenticated, isLoading, mode])

  return (
    <YStack flex={1} height="100dvh" items="center" justify="center" bg="$background" gap="$3" p="$5">
      <Text fontSize="$4" fontWeight="600" color="$ink">
        {error ? 'Unable to reach Hanzo sign-in (https://hanzo.ai)' : 'Opening Hanzo sign-in (https://hanzo.ai)…'}
      </Text>
      {error ? (
        <Text fontSize="$2" color="$soft">
          {error}
        </Text>
      ) : null}
      <Button size="sm" variant="outline" onClick={() => router.replace('/chat')}>
        Back to Private Workspace
      </Button>
    </YStack>
  )
}

function OssAuthCallback() {
  const { sdk } = useIam()
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    sdk
      .handleCallback(window.location.search)
      .then(() => {
        if (cancelled) return
        let next = '/chat'
        try {
          const saved = sessionStorage.getItem('hanzo:oss:next')
          sessionStorage.removeItem('hanzo:oss:next')
          if (saved && saved.startsWith('/')) next = saved
        } catch {
          // ignore
        }
        const seeded = seedPromptFromAddress(next)
        router.replace(seeded ? seeded.cleaned : next)
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [sdk])

  return (
    <YStack flex={1} height="100dvh" items="center" justify="center" bg="$background" gap="$3" p="$5">
      <Text fontSize="$4" fontWeight="600" color="$ink">
        {error ? 'Sign-in could not be completed' : 'Completing Hanzo sign-in…'}
      </Text>
      {error ? (
        <Text fontSize="$2" color="$soft">
          {error}
        </Text>
      ) : null}
      {error ? (
        <Button size="sm" variant="outline" onClick={() => router.replace('/chat')}>
          Continue in Private Mode
        </Button>
      ) : null}
    </YStack>
  )
}

function OssPlacementBar({
  placement,
  caps,
  onSwitchPlacement,
}: {
  placement: PlacementPolicy
  caps: CapabilitiesSnapshot | null
  onSwitchPlacement: (next: PlacementPolicy) => void
}) {
  const { isAuthenticated } = useIam()
  const isPrivate = placement === 'private' || placement === 'sovereign'
  const chatReady = Boolean(caps?.capabilities.chat.available)
  const privateLabel = chatReady
    ? placement === 'sovereign'
      ? 'Sovereign'
      : 'Private'
    : 'Private (offline)'

  return (
    <XStack
      data-slot="oss-runtime-bar"
      position="fixed"
      t={8}
      r={12}
      z={60}
      items="center"
      gap="$1.5"
      px="$2"
      py="$1"
      rounded="$3"
      borderWidth={1}
      borderColor="$borderColor"
      bg="$panel"
    >
      <Button
        size="sm"
        variant={isPrivate ? 'primary' : 'ghost'}
        onClick={() => onSwitchPlacement('private')}
        title="Private local placement (no remote fallback)"
      >
        <XStack items="center" gap="$1">
          <Cpu size={13} aria-hidden />
          <Text fontSize="$1" color="inherit">
            {isPrivate ? privateLabel : 'Private'}
          </Text>
        </XStack>
      </Button>
      {placement !== 'sovereign' ? (
        <Button
          size="sm"
          variant={placement === 'cloud' ? 'primary' : 'ghost'}
          onClick={() => onSwitchPlacement('cloud')}
          title="Explicit cloud placement (Hanzo Cloud)"
        >
          <XStack items="center" gap="$1">
            <Cloud size={13} aria-hidden />
            <Text fontSize="$1" color="inherit">
              {isAuthenticated ? 'Cloud (signed in)' : 'Cloud'}
            </Text>
          </XStack>
        </Button>
      ) : null}
      {!isAuthenticated && placement === 'cloud' ? (
        <Button size="sm" variant="outline" onClick={() => router.push('/login')}>
          <XStack items="center" gap="$1">
            <LogIn size={12} aria-hidden />
            <Text fontSize="$1" color="inherit">
              Sign in
            </Text>
          </XStack>
        </Button>
      ) : null}
    </XStack>
  )
}

function OssShell() {
  useSidebarResizer()
  const here = useSyncExternalStore(subscribe, snapshot, () => '/chat')
  const [placement, setPlacement] = useState<PlacementPolicy>(activePlacement)
  const [caps, setCaps] = useState<CapabilitiesSnapshot | null>(null)

  useEffect(() => {
    let live = true
    const refresh = () => {
      void fetchCapabilities({ apiOrigin: endpoints.apiOrigin, placement: activePlacement }).then((snap) => {
        if (live) setCaps(snap)
      })
    }
    refresh()
    const timer = window.setInterval(refresh, 15_000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [])

  const handleSwitchPlacement = useCallback((next: PlacementPolicy) => {
    if (next === activePlacement || activePlacement === 'sovereign') return
    activePlacement = next
    setPlacement(next)
    writeStoredPlacement(next)
    window.location.reload()
  }, [])

  const hashIdx = here.indexOf('#')
  const withoutHash = hashIdx >= 0 ? here.slice(0, hashIdx) : here
  const [rawPath, rawQuery = ''] = withoutHash.split('?')
  const pathname = rawPath || '/'
  const search = rawQuery ? `?${rawQuery}` : ''

  if (pathname === '/auth/callback') {
    return <OssAuthCallback />
  }
  if (pathname === '/login') {
    return <OssAuthStart mode="login" />
  }
  if (pathname === '/signup') {
    return <OssAuthStart mode="signup" />
  }

  const oauthReturn = parseOAuthReturn(search)
  if (oauthReturn) {
    return (
      <OAuthReturnRoute
        apiBase={endpoints.apiOrigin}
        parsed={oauthReturn}
        pathname={pathname}
        search={search}
        onNavigate={(to) => router.replace(to)}
      />
    )
  }

  if (isDevOpenPath(pathname)) {
    return (
      <DevOpenRoute
        pathname={pathname}
        search={search}
        apiBase={endpoints.apiOrigin}
        onNavigate={(to) => router.push(to)}
      />
    )
  }

  return (
    <AppErrorBoundary
      apiBase={endpoints.apiOrigin}
      resetKey={pathname}
      onHome={() => router.replace('/chat')}
    >
      <Rooms router={router} path={pathname} route={pathname} Link={Anchor}>
        <OssPlacementBar placement={placement} caps={caps} onSwitchPlacement={handleSwitchPlacement} />
        <App topRightInset={230} />
      </Rooms>
    </AppErrorBoundary>
  )
}

function ThemedRoot() {
  const scheme = useScheme() === 'light' ? 'light' : 'dark'
  return (
    <GuiProvider config={config} defaultTheme={scheme}>
      <Theme name={scheme}>
        <IamProvider config={IAM}>
          <OssI18nProvider>
            <Look />
            <OssShell />
          </OssI18nProvider>
        </IamProvider>
      </Theme>
    </GuiProvider>
  )
}

export function OssHost() {
  return <ThemedRoot />
}
