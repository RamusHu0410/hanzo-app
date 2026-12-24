// The Status mod's main view: who is signed in and where, the runtime's lanes,
// and the org's machines. Everything it shows comes from the shell's session:
// `useIam()` for the person and organization, `useAi()` for the client that
// calls /v1 with their token. The mod holds no credential of its own.

import { useEffect, type ReactNode } from 'react'
import { useAi } from '@hanzo/ai/react'
import { useIam, useOrganizations } from '@hanzo/iam/react'
import { Spinner, Text, XStack, YStack } from '@hanzo/ui'
import type { Machine } from '@hanzo/ai'
import type { ModProps } from '@hanzo/mod'
import { health, summarize, type Health, type Read } from './status'
import { load, reset, useStatus } from './store'

/** How often an open pane reads again on its own, ms. */
export const EVERY = 30_000

const HUE: Record<Health, string> = {
  online: 'var(--state-online)',
  busy: 'var(--state-warning)',
  stale: 'var(--state-warning)',
  offline: 'var(--state-error)',
  unknown: 'var(--muted-foreground)',
}

export function Pane(_: ModProps) {
  const { isAuthenticated, isLoading, user } = useIam()
  const { currentOrg, currentRole } = useOrganizations()
  const client = useAi()
  const { status } = useStatus()

  useEffect(() => {
    if (!isAuthenticated) {
      reset()
      return
    }
    void load(client)
    const timer = setInterval(() => void load(client), EVERY)
    return () => clearInterval(timer)
  }, [client, isAuthenticated])

  if (isLoading) return <Centered><Spinner size={24} /></Centered>
  if (!isAuthenticated) {
    return (
      <Centered>
        <Text fontSize="$5" fontWeight="600" color="$ink">Sign in to see your cluster</Text>
        <Text fontSize="$3" color="$soft" text="center" maxW={420}>
          The Status mod reads your organization's machines, models and runtime from api.hanzo.ai/v1 with your session.
        </Text>
      </Centered>
    )
  }

  return (
    <YStack data-slot="status-mod" gap="$5" p="$5" maxW={960} width="100%" self="center">
      <Section title="Session">
        <Row label="Signed in as" value={user?.displayName || user?.name || '—'} />
        {user?.email ? <Row label="Email" value={user.email} /> : null}
        <Row label="Organization" value={currentOrg?.displayName || currentOrg?.name || '—'} />
        {currentRole ? <Row label="Role" value={currentRole} /> : null}
      </Section>

      <Section title="Runtime" read={status?.runtime}>
        {status?.runtime.ok ? (
          <>
            <Row label="Placement" value={status.runtime.value.placement} />
            {Object.entries(status.runtime.value.lanes).map(([name, lane]) => (
              <Row
                key={name}
                label={name}
                value={lane.available ? (lane.streaming ? 'available, streaming' : 'available') : 'unavailable'}
                hue={lane.available ? HUE.online : HUE.unknown}
              />
            ))}
          </>
        ) : null}
      </Section>

      <Section title="Models" read={status?.models}>
        {status?.models.ok ? (
          <Row label="Served" value={`${status.models.value.length}`} />
        ) : null}
      </Section>

      <Section title="Machines" read={status?.machines}>
        {status?.machines.ok ? <Machines list={status.machines.value} at={status.at} /> : null}
      </Section>
    </YStack>
  )
}

function Machines({ list, at }: { list: Machine[]; at: number }) {
  if (list.length === 0) {
    return (
      <Text fontSize="$3" color="$soft">
        No machines yet. Run `hanzo link` on a computer to add it to your organization.
      </Text>
    )
  }
  const sum = summarize(list, at)
  return (
    <YStack gap="$2">
      <Text fontSize="$2" color="$soft">
        {`${sum.total} machines · ${sum.byHealth.online} online · ${sum.byHealth.busy} busy · ${sum.byHealth.stale} stale · ${sum.byHealth.offline} offline · ${sum.running} sessions running`}
      </Text>
      {list.map((m) => {
        const h = health(m, at)
        return (
          <XStack key={m.id} data-slot="status-machine" data-health={h} items="center" gap="$3" py="$2" borderTopWidth={1} borderColor="$edge">
            <Dot hue={HUE[h]} />
            <YStack flex={1} minW={0}>
              <Text fontSize="$3" fontWeight="500" color="$ink" numberOfLines={1}>
                {m.label || m.host || m.id}
              </Text>
              <Text fontSize="$2" color="$soft" numberOfLines={1}>
                {[m.kind, m.capacity, m.host].filter(Boolean).join(' · ') || m.id}
              </Text>
            </YStack>
            <Text fontSize="$2" color="$soft" shrink={0}>
              {`${h}${m.running ? ` · ${m.running} running` : ''}`}
            </Text>
          </XStack>
        )
      })}
    </YStack>
  )
}

function Section({ title, read, children }: { title: string; read?: Read<unknown>; children?: ReactNode }) {
  return (
    <YStack gap="$2" p="$4" rounded="$4" borderWidth={1} borderColor="$edge" bg="$panel">
      <Text fontSize="$4" fontWeight="600" color="$ink">{title}</Text>
      {read === undefined && title !== 'Session' ? <Spinner size={16} /> : null}
      {/* `in`, not `!read.ok`: a host compiling this source without strictNullChecks does not narrow on a boolean. */}
      {read && 'error' in read ? (
        <Text fontSize="$2" color="var(--state-error)">{`Could not read: ${read.error}`}</Text>
      ) : null}
      {children}
    </YStack>
  )
}

function Row({ label, value, hue }: { label: string; value: string; hue?: string }) {
  return (
    <XStack items="center" gap="$3">
      {/* The dot sits inside the label's column, so every value starts at the same edge. */}
      <XStack items="center" gap="$2" width={140} shrink={0}>
        {hue ? <Dot hue={hue} /> : null}
        <Text fontSize="$3" color="$soft" numberOfLines={1}>{label}</Text>
      </XStack>
      <Text fontSize="$3" color="$ink" flex={1} minW={0} numberOfLines={1}>{value}</Text>
    </XStack>
  )
}

function Dot({ hue }: { hue: string }) {
  return <YStack width={8} height={8} rounded={999} bg={hue as never} shrink={0} aria-hidden />
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <YStack flex={1} items="center" justify="center" gap="$3" p="$6">
      {children}
    </YStack>
  )
}
