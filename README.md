# hanzoai/app

[![Open in Hanzo](https://hanzo.app/badges/open-in-hanzo.svg)](https://hanzo.app/dev/open?repo=github.com/hanzoai/app&ref=main&action=open) [![Edit with Hanzo](https://hanzo.app/badges/edit-with-hanzo.svg)](https://hanzo.app/dev/open?repo=github.com/hanzoai/app&ref=main&action=edit) [![Deploy with Hanzo](https://hanzo.app/badges/deploy-with-hanzo.svg)](https://hanzo.app/dev/open?repo=github.com/hanzoai/app&ref=main&action=deploy)

Hanzo's app SDK, one package per directory under `pkg/`:

- `pkg/app` — **@hanzo/app**, the shell and the first-party apps every Hanzo
  host draws (hanzo.ai, hanzo.team, Hanzo Desktop).
- `pkg/mod` — **@hanzo/mod**, the App Mod contract (`Mod`, `registerMod`) and
  the look/theme mods.
- `examples/status-mod` — a reference App Mod (Cluster Status), mounted by the
  standalone runner in `web/`.

`pnpm install`, then `pnpm typecheck`, `pnpm lint:design`, `pnpm test` and
`pnpm build` run over every package. A package ships to npm when its
`package.json` names a version npm does not serve (`.github/workflows/publish.yml`).

## Getting started

Node ≥ 22.18 and pnpm 11 (`packageManager` in `package.json`).

```sh
git clone https://github.com/hanzoai/app.git && cd app
pnpm install && pnpm build
pnpm dev          # the standalone runner (web/) on http://127.0.0.1:3000
```

Node 25 and later ship without Corepack, so `corepack enable` is not there to
provide pnpm. Run it through npx instead: `npx pnpm@11.24.0 install`, and the
same for every other `pnpm` command. The build scripts are plain Node and work
in `cmd.exe` and PowerShell as well as in a POSIX shell.

## Writing an App Mod

An App Mod is a package that exports a `Mod` descriptor. The shell draws its
mark on the rail, answers its path with its `Pane`, and puts its `Bar` at the
end of the pane's top bar. It needs no backend: it renders under the shell's
`IamProvider` and `AiProvider`, so it reads the reader's session and calls
`/v1` with it.

```tsx
import { defineMod, type ModProps } from '@hanzo/mod'
import { useAi } from '@hanzo/ai/react'
import { useIam, useOrganizations } from '@hanzo/iam/react'
import { Button, Text, YStack } from '@hanzo/ui'
import { Activity } from 'lucide-react'

function Pane({ at, go }: ModProps) {
  const { isAuthenticated, user } = useIam()   // the person
  const { currentOrg } = useOrganizations()      // the organization in scope
  const client = useAi()                         // an AiClient with their token
  const run = async () => console.log(await client.machines.list()) // GET /v1/agents/targets
  // Any other /v1 path: client.http.raw({ path: '/v1/platform/capabilities' })
  return (
    <YStack p="$4" gap="$3">
      <Text>{isAuthenticated ? `${user?.name} in ${currentOrg?.name}` : 'Signed out'}</Text>
      <Button onPress={run}>List machines</Button>
    </YStack>
  )
}

export default defineMod({ id: 'status', title: 'Status', icon: Activity, path: '/status', Pane })
```

The host registers it once, at module scope, beside `configure()`:

```ts
import { registerMod } from '@hanzo/mod'
import status from '@hanzo/example-status-mod'
registerMod(status)
```

- `path` is one lowercase segment. The mod owns it and every path under it; the
  part after the mod's path arrives as `at` (`/status/nodes` → `'nodes'`), and
  `modHref(mod, at)` writes one.
- The shell's own places always come first. `registerMod` refuses a path the
  shell answers (`RESERVED`: `/chat`, `/dev`, `/settings`, …), an id or path
  another mod holds, and a descriptor that is not one (`validateMod` lists why).
- A mod's `Bar` and `Pane` render inside an error boundary of their own. What
  one throws is reported, the pane offers Try again, and the rest of the shell
  keeps working.
- Declare `@hanzo/ai`, `@hanzo/iam`, `@hanzo/ui`, `react` and `lucide-react` as
  **peer** dependencies. A second copy of `@hanzo/ai` or `@hanzo/iam` brings
  its own React context, so `useAi()` and `useIam()` would read an empty
  provider instead of the shell's.
- A host may compile the mod's source with its own tsconfig, which may not be
  strict. Narrow a union with `'error' in read`, not `!read.ok`, since `ok`
  only narrows under `strictNullChecks`.

- Top-right controls (a mod's `Bar` included) keep clear of anything the host
  floats over the pane through `<App topRightInset>`. Pass the floating
  chrome's measured width, not a guess: `web/` measures its placement bar with
  a `ResizeObserver` because its labels change width.

`examples/status-mod` is the complete reference. It makes three authenticated
reads (machines, models, runtime capabilities), shares one reading between its
Pane and Bar, and refreshes from the top bar. Run `pnpm dev` and open
`/status`.

To check it end to end in a headless browser, with a stub session and `/v1`
answered at the network, keep `pnpm dev` running and run:

```sh
pnpm --filter @hanzo/example-status-mod exec playwright install chromium   # once
pnpm --filter @hanzo/example-status-mod e2e
```

The check opens the rail mark from `/chat` and deep-links `/status/nodes`. It
confirms that all three `/v1` reads carried the session's bearer and that the
pane drew their answers, then clicks Refresh in the top bar.
