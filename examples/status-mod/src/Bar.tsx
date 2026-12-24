// The Status mod's top bar controls, drawn by the shell at the end of the
// pane's top bar: when the reading came back, and Refresh.

import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useAi } from '@hanzo/ai/react'
import { useIam } from '@hanzo/iam/react'
import { Button, Spinner, Text, XStack } from '@hanzo/ui'
import type { ModProps } from '@hanzo/mod'
import { ago } from './status'
import { load, useStatus } from './store'

export function Bar(_: ModProps) {
  const { isAuthenticated } = useIam()
  const client = useAi()
  const { status, loading } = useStatus()
  // Re-render every few seconds so "12s ago" keeps counting.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000)
    return () => clearInterval(timer)
  }, [])

  if (!isAuthenticated) return null
  return (
    <XStack items="center" gap="$2">
      {status ? (
        <Text fontSize="$2" color="$soft" data-slot="status-updated">
          {`Updated ${ago(status.at, Math.max(now, status.at))}`}
        </Text>
      ) : null}
      <Button size="sm" variant="ghost" aria-label="Refresh" disabled={loading} onPress={() => void load(client)}>
        {loading ? <Spinner size={14} /> : <RefreshCw size={14} aria-hidden />}
      </Button>
    </XStack>
  )
}
