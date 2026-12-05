import { Text, YStack } from '@hanzo/ui'

/**
 * Lightweight OSS fallback for optional `@hanzo/tabs` peer dependency so the
 * open-source local runner builds and runs with zero private `hanzo-inc/*` packages.
 */
export async function frameUrl(): Promise<string> {
  return ''
}

export function useFleet() {
  return {
    machines: [],
    loading: false,
    error: null,
    refresh: () => {},
  }
}

export function Workspace() {
  return (
    <YStack flex={1} items="center" justify="center" p="$6" gap="$2" bg="$background">
      <Text fontSize="$4" fontWeight="600" color="$ink">
        Remote Terminals
      </Text>
      <Text fontSize="$2" color="$soft">
        Enable the local runtime (`hanzod`) or install @hanzo/tabs to manage multi-machine terminal panes.
      </Text>
    </YStack>
  )
}
