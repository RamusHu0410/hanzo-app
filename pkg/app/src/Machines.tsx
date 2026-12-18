'use client'

// Settings → Linked machines: @hanzo/machines' view, given this host's gateway,
// IAM bearer and organization.

import { useMemo } from 'react'
import { administers } from '@hanzo/dev/builder'
import { createClient } from '@hanzo/machines'
import { MachinesView } from '@hanzo/machines/view'
import { YStack } from '@hanzo/ui'
import { api } from './lib/api'
import { bearer, org } from './lib/session'
import { OpenNetworkPanel } from './OpenNetworkPanel'

export function Machines() {
  const client = useMemo(() => createClient({ apiBase: api(), token: bearer, org }), [])
  return (
    <YStack gap="$4">
      <MachinesView client={client} surface="web" admin={administers(bearer(), org())} />
      <OpenNetworkPanel />
    </YStack>
  )
}
