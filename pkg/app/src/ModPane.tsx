'use client'

// A registered App Mod (@hanzo/mod) drawn in the shell's pane, at its own path.
//
// The pane's top bar holds the mod's title and, at its end, the mod's own Bar
// (its top bar controls); below it the mod's Pane takes the rest. Both get the
// address under the mod's path (`at`) and the shell's `go`.
//
// A MOD CANNOT TAKE THE SHELL DOWN. Its Bar and Pane render inside a boundary of
// their own: what one throws is filed with the report listener (fault.ts, as
// Report's `Catch` files it) and the pane says so with Try again, while the rail,
// the sidebar and every other place keep working. Moving to another address
// inside the mod, or to another mod, clears it.
//
// It renders under the shell's IamProvider and AiProvider, so a mod's
// `useIam()` and `useAi()` read the reader's session with no setup of its own.

import { Component, Suspense, type ReactNode } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { Button, Spinner, Text, XStack, YStack } from '@hanzo/ui'
import type { Mod } from '@hanzo/mod'
import { catches } from './fault'
import { HEAD, TOUCH_HEAD } from './ground'

export function ModPane({ mod, at, go }: { mod: Mod; at: string; go: (address: string, replace?: boolean) => void }) {
  const { Pane, Bar, icon: Icon } = mod
  const reset = `${mod.id}:${at}`
  return (
    <YStack data-slot="mod" data-mod={mod.id} flex={1} minW={0} minH={0} height="100%">
      <XStack
        data-slot="mod-bar"
        height={HEAD}
        shrink={0}
        items="center"
        gap="$2"
        paddingInlineStart="$4"
        paddingInlineEnd="calc(12px + var(--hanzo-shell-top-right-inset, 0px))"
        borderBottomWidth={1}
        borderColor="$edge"
        $touchable={{ height: TOUCH_HEAD }}
      >
        <Icon size={16} aria-hidden />
        <Text fontSize="$3" fontWeight="600" color="$ink" numberOfLines={1} flex={1} minW={0}>
          {mod.title}
        </Text>
        {Bar ? (
          <XStack data-slot="mod-controls" items="center" gap="$1.5" shrink={0}>
            <Guard mod={mod} reset={reset} quiet>
              <Bar at={at} go={go} />
            </Guard>
          </XStack>
        ) : null}
      </XStack>
      <YStack data-slot="mod-pane" flex={1} minW={0} minH={0} overflowY="auto" overflowX="hidden">
        <Guard mod={mod} reset={reset}>
          <Suspense fallback={<Waiting />}>
            <Pane at={at} go={go} />
          </Suspense>
        </Guard>
      </YStack>
    </YStack>
  )
}

function Waiting() {
  return (
    <YStack flex={1} items="center" justify="center" data-slot="mod-loading">
      <Spinner size={24} />
    </YStack>
  )
}

interface GuardProps {
  mod: Mod
  /** A new value clears a caught error: the mod's id and address. */
  reset: string
  /** The Bar's boundary: on an error it draws nothing, and the Pane's says what broke. */
  quiet?: boolean
  children: ReactNode
}

/** The boundary around a mod's Bar and Pane. */
class Guard extends Component<GuardProps, { broke: Error | null; at: string }> {
  state: { broke: Error | null; at: string } = { broke: null, at: this.props.reset }

  static getDerivedStateFromError(error: Error) {
    return { broke: error }
  }

  static getDerivedStateFromProps(props: GuardProps, state: { broke: Error | null; at: string }) {
    return props.reset === state.at ? null : { broke: null, at: props.reset }
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    const stack = `${error.stack ?? ''}\n${info.componentStack ?? ''}`
    catches('render', Object.assign(new Error(`mod ${this.props.mod.id}: ${error.message}`), { stack }))
  }

  render() {
    if (!this.state.broke) return this.props.children
    if (this.props.quiet) return null
    return <Broke title={this.props.mod.title} error={this.state.broke} onRetry={() => this.setState({ broke: null })} />
  }
}

function Broke({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  const { t } = useI18n()
  return (
    <YStack role="alert" data-slot="mod-broke" flex={1} items="center" justify="center" gap="$3" p="$6">
      <Text fontSize="$5" fontWeight="600" color="$ink" text="center">
        {t('{name} hit an error.', { name: title })}
      </Text>
      <Text fontSize="$2" color="$soft" text="center" maxW={420}>
        {error.message}
      </Text>
      <Button size="sm" variant="outline" onPress={onRetry}>
        {t('Try again')}
      </Button>
    </YStack>
  )
}
