'use client'

/**
 * SERVICE MARK — what `GET /v1/flow/status` answers, said in the Flow toolbar.
 *
 * Four things can be true and each is drawn as itself: the answer has not come
 * yet, the service is reachable, the service is not reachable, or the answer
 * could not be read at all. Green is drawn for the second one only.
 */

import { useMemo } from 'react'
import { useI18n } from '@hanzo/i18n/react'
import { XStack, YStack } from '@hanzo/gui'
import { Text } from '@hanzo/ui'
import { flowClient, send as appSend, type Send } from '../contract'
import { explain, useLoad } from './kit'

export function ServiceMark({ send = appSend }: { send?: Send }) {
  const { t } = useI18n()
  const client = useMemo(() => flowClient(send), [send])
  const status = useLoad((signal) => client.canvasStatus(signal), 'status')

  const state =
    status.state === 'loading' ? 'checking' : status.state === 'failed' ? 'unknown' : status.data.reachable ? 'reachable' : 'unreachable'
  const said =
    state === 'checking'
      ? t('Checking the Flow service')
      : state === 'unknown'
        ? t('Flow service status unknown: {why}', { why: explain(status.problem, t) })
        : state === 'unreachable'
          ? t('Flow service not reachable')
          : status.data.version
            ? t('Flow service reachable, version {version}', { version: status.data.version })
            : t('Flow service reachable')

  return (
    <XStack
      data-slot="flow-cloud-status"
      data-state={state}
      role="status"
      items="center"
      gap="$1.5"
      px="$2.5"
      py="$1"
      rounded="$10"
      bg="var(--surface-card)"
      borderWidth={1}
      borderColor="$edge"
      maxW="100%"
      minW={0}
    >
      <YStack
        aria-hidden
        width={7}
        height={7}
        rounded={999}
        shrink={0}
        bg={state === 'reachable' ? 'var(--state-online)' : state === 'checking' ? '$quiet' : 'var(--state-error)'}
      />
      <Text fontSize="$1" color="$soft" numberOfLines={1}>
        {said}
      </Text>
    </XStack>
  )
}
