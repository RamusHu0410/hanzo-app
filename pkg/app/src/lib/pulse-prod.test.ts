import { describe, expect, test, vi } from 'vitest'
import type { AiClient } from '@hanzo/ai'
import { fetchTasksSource, isUnseatedForgeError } from './pulse'
import { isUnseatedTeamError } from '../channels'

describe('unseated personal org error handling', () => {
  test('isUnseatedForgeError recognizes org without forge namespace and principal without forge identity', () => {
    expect(
      isUnseatedForgeError({
        status: 403,
        body: {
          detail: 'this org has no namespace on the forge yet; open Codebase, Projects or Issues in Hanzo Dev to set it up',
        },
      }),
    ).toBe(true)

    expect(
      isUnseatedForgeError({
        status: 403,
        body: { detail: 'no forge identity for this principal' },
      }),
    ).toBe(true)

    expect(
      isUnseatedForgeError({
        status: 403,
        message: 'no forge identity for this principal yet; open Codebase',
      }),
    ).toBe(true)

    // API-key refusal must still surface as a real 403 error
    expect(
      isUnseatedForgeError({
        status: 403,
        body: { detail: "no forge identity for this principal: a seat in a code workspace is a person's" },
      }),
    ).toBe(false)

    // Non-403 or unrelated 403 errors must not be swallowed
    expect(isUnseatedForgeError({ status: 403, body: { detail: 'forbidden' } })).toBe(false)
    expect(isUnseatedForgeError({ status: 500, body: { detail: 'no namespace on the forge yet' } })).toBe(false)
  })

  test('fetchTasksSource returns empty unsupported result for unseated forge 403', async () => {
    const client = {
      http: {
        json: vi.fn().mockRejectedValue({
          status: 403,
          body: {
            detail: 'this org has no namespace on the forge yet; open Codebase, Projects or Issues in Hanzo Dev to set it up',
          },
        }),
      },
    } as unknown as AiClient

    const out = await fetchTasksSource(client, 'worringantje')
    expect(out).toEqual({ cards: [], activities: [], supported: false })
  })

  test('fetchTasksSource still throws real 500 server errors', async () => {
    const client = {
      http: {
        json: vi.fn().mockRejectedValue(Object.assign(new Error('internal error'), { status: 500 })),
      },
    } as unknown as AiClient

    await expect(fetchTasksSource(client, 'worringantje')).rejects.toThrow('internal error')
  })

  test('isUnseatedTeamError recognizes 401 signed-in team member required and rejects other 401s', () => {
    expect(
      isUnseatedTeamError({
        status: 401,
        message: 'team: a signed-in team member is required',
      }),
    ).toBe(true)

    expect(
      isUnseatedTeamError({
        status: 401,
        body: { error: 'team: a signed-in team member is required' },
      }),
    ).toBe(true)

    expect(isUnseatedTeamError({ status: 401, message: 'authentication required' })).toBe(false)
    expect(isUnseatedTeamError({ status: 403, message: 'team: a signed-in team member is required' })).toBe(false)
  })
})
