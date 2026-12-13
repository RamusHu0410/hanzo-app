"use client";

// The apps' shell. ONE of them, worn by /chat and every app. (The web app is
// `/`, whole, with a rail of its own: app/page.tsx. Dev is its door.)
//
// The two routes are the same shell with different furniture: a rail on the left,
// a pane on the right. What differs is the rail's title, its nav, and which list
// it shows — three props, not two components. Building a second shell is how the
// two surfaces drift, and they are meant to be one product.
//
// Everything here is composition. The parts come from `@hanzo/ui/chat`, which is
// where the Hanzo chat shell lives for every surface that wears one; this file
// holds arrangement and words and owns no pixels of its own. That is the whole
// architecture: a stranger with `@hanzo/ui`, `@hanzo/ai` and `@hanzo/iam` can
// assemble this shell, because nothing in it is private to hanzo.ai.

import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { phrase, type Say } from "@hanzo/i18n";
import { useI18n } from "@hanzo/i18n/react";
import {
  MessageSquare,
  Code2,
  Inbox,
  Bot,
  ListChecks,
  HardDrive,
  Settings,
  UserPlus,
  SearchIcon,
  Hash,
  AtSign,
  Lock,
  Workflow,
  Plus,
  ArrowLeft,
  ArrowRight,
  Send,
  Minus,
  Blocks,
  type LucideIcon,
  Star,
  FolderOpen,
  Activity,
  BookOpen,
  Share2,
  PanelLeft,
  PanelRight,
  Users,
  Globe,
  Cpu,
  Boxes,
  Wallet,
  Video,
  Calendar,
  LayoutGrid,
  ArrowUpLeft,
  Building2,
  ChevronDown,
  FilePenLine,
  FolderLock,
  LogOut,
  PieChart,
  Sparkles,
} from "lucide-react";
import {
  AiProvider,
  useAgents,
  useInbox,
  useModels,
  usePeople,
} from "@hanzo/ai/react";
import type { Thread } from "@hanzo/ai";
import { PINNED } from "./recent";
import { ConversationMenu, ThreadRow, useThreadList, type ThreadActions } from "./thread";
import { useKept } from "./kept";
import {
  Badge,
  Box,
  Button,
  DropdownMenu,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Progress,
  Shortcut,
  Switch,
  Text,
  toast,
  View,
  XStack,
  YStack,
  type DropdownMenuProps,
} from "@hanzo/ui";
// THE PAPER LADDER. `sheet(n)` is a fill AND the light on it, published as a
// pair by @hanzo/design, so a surface asks for a HEIGHT instead of composing a
// shadow — which is the only way three panels on one screen end up lit from one
// direction. `scrim` is the dim under anything that lifts off the page.
import { scrim, sheet } from "@hanzo/ui/glass";
import {
  Sidebar,
  SidebarIconButton,
  SidebarNewChat,
  SidebarScroll,
  SidebarSection,
  SidebarItem,
  SidebarFolder,
} from "@hanzo/ui/chat";
import {
  useIam,
  useOrganizations,
} from "@hanzo/iam/react";
import { Gutter, SideProvider, useSplit } from "@hanzo/dev/builder";
import { label as planLabel } from "@hanzo/dev/plan";
import { restoreActiveMod } from "@hanzo/mod";
import {
  HanzoMark,
} from "@hanzogui/shell";
import { BUSINESS_APPS, type BusinessAppItem } from "@hanzo/ui/product";
import { useAccounts } from "./lib/accounts";
import { useHydrated } from "./lib/hydrated";
import { useHostname } from "./lib/hostname";
import { useHost } from "./host";
import { Gate } from "./Gate";
import { link } from "./lib/tags";
import { useAi } from "./lib/ai";
import { useTiers, useHidden, type Tier } from "./lib/tiers";
import { useAccount } from "./lib/account";
import { bearer, hasSession, org as scoped, pick as choose } from "./lib/session";
import { api } from "./lib/api";
import { useSignOut } from "./lib/signout";
import { enter, LOGIN, rememberDestination } from "./lib/destination";
import { address, sharedWithMe, type SharedItem } from "./lib/share";
import { list } from "./lib/list";
import { ModelPicker } from "@hanzo/ui/models";
import { parseModels } from "@hanzo/ui/models/catalog";
import { mark } from "./lib/mark";
import { useOpen } from "./open";
import { useSpan } from "./span";
import { pane, RAIL, SIDE } from "./ground";
import { useFree } from "./Upgrade";
import { payUrl } from "./lib/pay";
import { rememberSettingsReturn, useDevMode } from "./lib/dev-mode";
import { useLimits } from "./lib/limits";
import { cents } from "./lib/org";
import { useTier } from "./lib/tier";

/** The new-agent row's fields: an outlined box in the shell's own ink. */
const FIELD = {
  bg: "transparent",
  borderWidth: 1,
  borderColor: "var(--border)",
  rounded: 6,
  py: 6,
  outlineStyle: "none",
  color: "inherit",
  fontSize: "$2",
} as const
/** The rail clears the home indicator on a phone. gui carries an `env()` to the page unchanged; its types only name
 *  custom properties. */
const HOME_INDICATOR = "env(safe-area-inset-bottom)" as `var(--${string})`
import { invite } from "./lib/home";
import { reach } from "./lib/reach";
import { say } from "./failure";
import { half } from "./half";
import { Face } from "./cast";
import { useStarred, titleOf } from "./stars";
import { channelName } from "./network";
import { useChannels, teamKey, channelHref, type Channel } from "./channels";
import { apex, app, away, chat, CHAT as TALK, dev, ENTRY, FLOW, leaves, WORKSPACE } from "./lib/host";
import { netKey } from "./conversations";
import {
  FIRST,
  SettingsList,
  type Row as SettingsRow,
} from "./Settings";
import type { Who } from "./Account";
import { Search, type Action } from "./Search";
import { tidy } from "./lib/title";
import { MAIN, SkipLink } from "./SkipLink";
import { useSidebar } from "./rail-open";
import { cyclePanel, focusSidebar, useGlobalKeys } from "./keys";
import { Shortcuts } from "./Shortcuts";
import { useDevHost } from "./dev";
import { called } from "./team";
import { checkoutUrl } from './lib/pay';
import { dragWindow, toggleWindowMaximize, WindowControls } from './WindowControls';

/** Where a plan is chosen. `lib/plans` owns the address; this is the door. */
const BILLING = checkoutUrl();

/**
 * THE FLOOR UNDER ANYTHING A FINGER PRESSES.
 *
 * 44 CSS px each way, which is the width at which a target stops being aimed at
 * and starts being pressed — the number WCAG 2.5.5 and Apple's own guidance
 * arrive at separately, and the one that does not move with the pointer, since a
 * mouse on a laptop and a thumb on the same page get the same control. Every
 * icon control in this shell's own chrome had been drawn at the size of its
 * GLYPH instead: @hanzo/ui gives its icon button 28, the mark's rule in
 * globals.css says 30, and compose padded a 16px pen out to 32.
 *
 * IT IS NOT SPREAD EVERYWHERE, and the exceptions are worth knowing before you
 * grep for why a neighbour is still small: the roster's own '+' and its
 * per-agent remove sit at ~22, and the sidebar filter input is 30. Those are a
 * list's controls rather than the shell's, and they move as that list's own
 * change — but the shell is not uniformly 44 until they do.
 *
 * A MINIMUM and not a size, which is what lets it be applied from here without
 * touching either of those. The used width is the larger of `width` and
 * `min-width`, so the mark reaches 44 while its stylesheet still says 30 and
 * nothing already bigger is disturbed — and the glyphs keep the sizes they were
 * chosen at. A larger icon would be a different drawing; this is the same
 * drawing you can hit.
 */
const TAP = { minWidth: 44, minHeight: 44 } as const;

/** The height of a control you can SEE in the top row — the search field, the
 *  sign-in pill. It is not TAP: a target is 44 so a thumb can find it, and a
 *  control is 28 so a row of them reads as one line. Stating the target on the
 *  element that also carries the border makes the target visible, which is how
 *  the sign-in button came to stand half again as tall as the field beside it. */
const CONTROL = 28;
/** The workspace shell's top bar height, px: accommodates 44px touch targets without clipping. */
const SHELL_BAR = 48;

import {
  getStoredPeople,
  getStoredAgents,
  getCustomThreads,
  createDirectChat,
  type CustomThread,
} from "./contacts-store";
import { bare } from './lib/bare'
import { BAD } from './lib/mix'
import { brand, site, where } from './where'
import { Tiles, TopOrgSelector } from './OrgSwitcher'

/** The pane while a settings row is open, loaded when one is: none of it is an app's first screen. */
const SettingsPane = lazy(() => import('./SettingsPane').then((m) => ({ default: m.SettingsPane })))

export type Mode =
  | "home"
  | "inbox"
  | "activity"
  | "briefing"
  | "schedule"
  | "chat"
  | "dev"
  | "agents"
  | "tasks"
  | "drive"
  | "dataroom"
  | "esign"
  | "captable"
  | "contacts"
  | "bots"
  | "meet"
  | "cal";

export interface Place {
  id: Mode;
  /** Where it is: a route of this export. */
  route: string;
  /** The rail's title here where it is a product's own name, drawn as it is
   *  and never translated: the brand, Hanzo Dev, Hanzo Meet. Never the workspace. */
  name?: string;
  /** The rail's title where it is a word other than the label, authored English (`phrase`). */
  title?: string;
  /** The rail's word for it, authored English (`phrase`). Shorter than the title, because it sits in a row. */
  label: string;
  icon: LucideIcon;
  /** What "new" means here, where it means anything. A destination that cannot
   *  create draws no button rather than one that fails at press. */
  create?: string;
  /** The preview tier this app is behind, or undefined for an app everyone
   *  gets. Chat and Dev carry none — they are the landing's offer. The rest are
   *  alpha or beta until they ship, opened per identity by `useTiers`. */
  tier?: Tier;
}

/**
 * The destinations, in rail order.
 *
 * ONE table. Route, title and icon were three `Record<Mode, …>` standing side by
 * side, which is a shape that lets a sixth destination arrive with two of the
 * three filled in and no error until someone navigates to it.
 */
const HOME: Place = {
  id: "home",
  // The shell's Home is the host's: /home beside the app, / on hanzo.team.
  get route() {
    return where().home;
  },
  get name() {
    return brand();
  },
  label: phrase("Home"),
  // The chat bubble. Home IS the conversation with the org — the channels it talks
  // in and the people in them — so it is drawn as one. It shared this glyph with
  // Chat once and was given a house to separate them; the two never sit in the
  // rail together (CHAT is a tile, HOME is not), so there is nothing to tell
  // apart, and a house says "a place" where the app is a conversation.
  icon: MessageSquare,
};

/**
 * CHAT LEADS THE RAIL, and Dev follows it.
 *
 * These are the two apps a person lives in — one to ask and one to build — so
 * they are the first two tiles and the switch between them is one press. The
 * rest of the rail is where you go from there.
 *
 * It was off the rail while /chat answered `invalid redirect_uri`: a tile that
 * leads to an error page offers a door that does not open. The app is this
 * export's own now, so the door opens.
 */
const CHAT: Place = {
  id: "chat",
  // Chat's own address: `/` on the app's host, /chat elsewhere (lib/host `chat`).
  get route() {
    return chat();
  },
  get name() {
    return brand();
  },
  label: phrase("Chat"),
  icon: MessageSquare,
  create: "New chat",
};

const PLACES: Place[] = [
  {
    id: "dev",
    get route() {
      return dev();
    },
    name: "Hanzo Dev",
    label: phrase("Dev"),
    icon: Code2,
    create: "New run",
  },
  {
    id: "agents",
    route: "/work",
    label: phrase("Agents"),
    icon: Bot,
    tier: "alpha",
  },
  {
    id: "bots",
    route: "/bots",
    label: phrase("Bots"),
    icon: Cpu,
  },
  {
    id: "meet",
    route: "/meet",
    name: "Hanzo Meet",
    label: phrase("Meet"),
    icon: Video,
  },
  {
    id: "cal",
    route: "/cal",
    label: phrase("Calendar"),
    icon: Calendar,
  },
  {
    id: "contacts",
    route: "/contacts",
    title: phrase("People & agents"),
    label: phrase("Contacts"),
    icon: Users,
  },
  {
    id: "inbox",
    route: "/inbox",
    label: phrase("Inbox"),
    icon: Inbox,
  },
  {
    id: "activity",
    route: "/activity",
    label: phrase("Activity"),
    icon: Activity,
  },
  {
    id: "briefing",
    route: "/briefing",
    label: phrase("Briefing"),
    icon: BookOpen,
  },
  {
    id: "schedule",
    route: "/schedule",
    label: phrase("Schedule"),
    icon: Calendar,
  },
  {
    id: "tasks",
    route: "/board",
    label: phrase("Board"),
    icon: ListChecks,
    tier: "alpha",
  },
  {
    id: "drive",
    route: "/drive",
    label: phrase("Drive"),
    icon: HardDrive,
    tier: "beta",
  },
  {
    id: "dataroom",
    route: "/dataroom",
    label: phrase("Data Room"),
    icon: FolderLock,
    tier: "beta",
  },
  {
    id: "esign",
    route: "/esign",
    label: phrase("eSign"),
    icon: FilePenLine,
    tier: "beta",
  },
  {
    id: "captable",
    route: "/captable",
    label: phrase("CapTable"),
    icon: PieChart,
    tier: "beta",
  },
];

export interface ConsoleProduct {
  id: string;
  /** Authored English (`phrase`), drawn through `t`. */
  label: string;
  icon: LucideIcon;
  href: string;
}

export const CONSOLE_PRODUCTS: ConsoleProduct[] = [
  { id: "cloud", label: phrase("Compute & VMs"), icon: Cpu, href: "https://platform.hanzo.ai/cloud" },
  { id: "storage", label: phrase("S3 Object Storage"), icon: HardDrive, href: "https://platform.hanzo.ai/storage" },
  { id: "datastore", label: phrase("Datastore"), icon: Boxes, href: "https://platform.hanzo.ai/datastore" },
  { id: "iam", label: phrase("Identity & Access"), icon: Lock, href: "https://identity.hanzo.ai" },
  { id: "observe", label: phrase("Observability"), icon: Activity, href: "https://platform.hanzo.ai/observability" },
  { id: "network", label: phrase("Zero Trust & Zap"), icon: Globe, href: "https://platform.hanzo.ai/network" },
  { id: "flow", label: phrase("Agent Flow"), icon: Workflow, href: "https://flow.hanzo.ai" },
  { id: "models", label: phrase("Foundation Models"), icon: Blocks, href: "https://models.hanzo.ai" },
  { id: "webhooks", label: phrase("Webhooks & Events"), icon: Send, href: "https://platform.hanzo.ai/webhooks" },
  { id: "billing", label: phrase("Billing & Wallet"), icon: Wallet, href: BILLING },
];

/**
 * Whether a place belongs in THIS reader's rail.
 *
 * A place with no tier is the landing's offer — Chat and Dev — and everyone gets
 * it. A tiered app shows only where two things are true: the reader's identity
 * OPENS the tier (`useTiers`: a SuperAdmin gets every tier, an alpha/beta org its
 * own, a stranger none), and the reader has not HIDDEN it in Settings. The apps
 * stay in PLACES either way — the structure is whole — so opening a tier is a
 * flag flip, not a code change. Hide, never delete.
 *
 * A rail of two is what a stranger meets, which is the landing's offer exactly.
 * The other four are dark until each ships and its tier is turned on.
 *
 * ON THE APEX THE APPS ARE hanzo.team'S. There a place shows only when its
 * route stays on the apex, which is Chat and Dev, and the rail ends in one tile
 * that opens the workspace instead.
 */
const shows = (place: Place, tiers: Set<Tier>, hidden: Set<Tier>, onApex: boolean): boolean =>
  !(onApex && leaves(place.route)) && opensPlace(place, tiers) && !(place.tier && hidden.has(place.tier));

/** Whether the reader's identity opens a place: the half of `shows` that is about who they are. */
export const opensPlace = (place: Pick<Place, "tier">, tiers: Set<Tier>): boolean => !place.tier || tiers.has(place.tier);

/** A destination by its id, for a list elsewhere that names one (Settings › Starter packs): its route, label, icon and tier. */
export const placeOf = (id: Mode): Readonly<Place> | undefined => PLACES.find((place) => place.id === id);

/**
 * The shell at one app, under the host's router, behind the gate.
 *
 * THE ROUTER LIVES HERE, and only here. The frame takes navigation as props
 * rather than importing a router, so everything under it names no framework —
 * the same shell mounts under Next, under Vite in a desktop webview, or under a
 * test that records where it was asked to go. That binding used to be written
 * in each route file, and four of six never wrote it: /board, /drive, /inbox and
 * /work mounted the frame with no `navigate`, so the rail rendered and did
 * nothing. One copy cannot be forgotten in four places.
 */
export function Shell({
  mode,
  front = false,
  children,
}: {
  mode: Mode;
  /** Home at `/` on a workspace rooted there: a stranger meets the host's Landing (`Gate`). */
  front?: boolean;
  children: ReactNode;
}) {
  const { router } = useHost();
  // A sign-in leaves for the issuer and returns to a FIXED callback that knows
  // nothing of the app the reader was in. So the address is written down here,
  // the one place the app meets the router, and the trip `Gate` starts for a
  // signed-out reader returns HERE — address, `?q=` and all — rather than to
  // the host's landing.
  useEffect(() => {
    rememberDestination();
  }, []);
  // THE APEX KEEPS THE APP AND THE WORKSPACE KEEPS ITS APPS. An app asked for
  // on hanzo.ai is the same path and query on hanzo.team, and the location is
  // replaced with it once React owns the page: the export is static, so nothing
  // earlier knows the host. The shell draws nothing while it leaves, so `Gate`
  // never starts a sign-in on the host being left.
  const host = useHostname();
  const here = host ? window.location : null;
  const to = here ? away(host, `${here.pathname}${here.search}${here.hash}`) : null;
  useEffect(() => {
    if (to) window.location.replace(link(to));
  }, [to]);
  if (to) return null;
  // A session comes first, then the organization: nothing of the workspace is
  // drawn until the reader has signed in and picked the organization they are
  // working in, and on the workspace's own host until that organization's plan
  // is live (`Gate`).
  return (
    <Gate front={front}>
      <Client
        mode={mode}
        navigate={(route) => {
          // A page of another origin — hanzo.ai's from hanzo.team — is a
          // document load, not a client route the host's router can take.
          if (/^https?:\/\//.test(route)) return window.location.assign(link(route));
          const to = away(window.location.hostname, route);
          if (to) window.location.assign(link(to));
          else router.push(route);
        }}
        back={() => router.back()}
        forward={() => router.forward()}
      >
        {children}
      </Client>
    </Gate>
  );
}

/**
 * ONE @hanzo/ai client for every app under the shell. `AiProvider` prefers the
 * `client` prop over the one it built, so a session that settles after mount
 * reaches every hook below — which is exactly what its internal `useRef` would
 * otherwise prevent. Signed out the prop is absent and the provider's own
 * anonymous client stands in, so `useAi()` never throws and the org-scoped hooks
 * simply answer nothing.
 *
 * `Frame` is a separate component because the rail READS through those hooks,
 * and a hook cannot run in the component that mounts its provider. The
 * SELECTION is deliberately not provided here. It lives in `open.ts`, outside
 * React, because this component is what the router mounts — holding it in state
 * here is what emptied the conversation on every route change.
 */
function Client({
  mode,
  children,
  navigate,
  back,
  forward,
}: {
  mode: Mode;
  children: ReactNode;
  /** Take the reader to a route. */
  navigate: (route: string) => void;
  /** Step back through this reader's own history. */
  back: () => void;
  /** And forward again. */
  forward: () => void;
}) {
  const { client } = useAi();
  return (
    <AiProvider client={client ?? undefined}>
      <Frame mode={mode} navigate={navigate} back={back} forward={forward}>
        {children}
      </Frame>
    </AiProvider>
  );
}

/**
 * The conversations, for /chat only.
 *
 * It owns its hook so the request is made by the surface that draws it —
 * mounted from `Frame` this ran on /dev too, one authenticated read per page
 * load whose answer was never rendered. Remounting it (a changed `key`) is the
 * refresh, so nothing has to hand a `reload` back up the tree.
 */
/**
 * WHEN a conversation was last spoken in, as a heading.
 *
 * Time is the only thing the platform says about a thread besides its title —
 * `Thread` is `{id, title, updatedAt}` — so it is the only grouping that can be
 * true. A folder per project would be an invention: nothing files a thread
 * under anything, and headings a reader could not have caused are worse than no
 * headings.
 *
 * The bands are the ones a person actually reasons in. "Today" and "Yesterday"
 * are named because someone remembers those; past that a date is a better
 * answer than a count of days, and past a month the month alone is enough.
 */
function when(iso: string | undefined, now: Date, t: Say, locale: string): string {
  if (!iso) return t("Earlier");
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return t("Earlier");
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86400000);
  if (days <= 0) return t("Today");
  if (days === 1) return t("Yesterday");
  if (days < 7) return t("Previous 7 days");
  if (days < 30) return t("Previous 30 days");
  // The month in the reader's language, as every other word in the column.
  if (at.getFullYear() === now.getFullYear())
    return at.toLocaleDateString(locale, { month: "long" });
  return at.toLocaleDateString(locale, { month: "long", year: "numeric" });
}

/**
 * WHEN A CONVERSATION STARTED, from its own id.
 *
 * `Thread` publishes a title and `updatedAt` and no created time — but the id
 * is `<nanoseconds>-<seq>`, and that leading number IS the instant it was
 * minted. Verified against the live store: id 1787970910036802961 and
 * updatedAt 2026-08-28T19:35:10.036806065 name the same moment, to the
 * nanosecond. So the pair a reader wants — when it began and when it was last
 * touched — is already on the wire and needs no new field.
 */
function born(id: string): Date | null {
  const ns = Number(id.split("-")[0]);
  if (!Number.isFinite(ns) || ns <= 0) return null;
  const at = new Date(ns / 1e6);
  return Number.isNaN(at.getTime()) ? null : at;
}

/** A day and a clock, in the reader's own locale. */
const moment = (at: Date, locale: string): string =>
  at.toLocaleString(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * The two ends of a conversation, on one line.
 *
 * Started AND last used, because they answer different questions — which one is
 * the old thread, and which one is still alive. Where a conversation was used
 * on the day it began, the second half would repeat the first, so it says the
 * one moment instead of the same moment twice.
 */
function Span({ id, updatedAt }: { id: string; updatedAt?: string }) {
  const { t, locale } = useI18n();
  const from = born(id);
  const to = updatedAt ? new Date(updatedAt) : null;
  if (!from) return null;
  const moved = to && !Number.isNaN(to.getTime()) && to.getTime() - from.getTime() > 60_000;
  return (
    <Text fontSize="$1" color="$soft" numberOfLines={1}>
      {moved ? t("{from} — {to}", { from: moment(from, locale), to: moment(to, locale) }) : moment(from, locale)}
    </Text>
  );
}

function Chats({
  filter = "",
  onPick,
}: {
  filter?: string;
  onPick?: () => void;
}) {
  const { t, dir, locale } = useI18n();
  const { thread, open } = useOpen();
  // RECENTS ARE THE READER'S OWN, or there are none.
  //
  // An empty list was replaced with ten invented conversation titles carrying
  // manufactured timestamps — "Composer display and UI styling fixes", "Office-
  // lease-agreement file search" — banded under Today and Yesterday like a
  // history somebody had. A visitor's first sight of the app was ten chats they
  // had never had, and every one of them opened nothing.
  const { threads, loading, error: wrong } = useThreadList(false, thread);
  const [customThreads, setCustomThreads] = useState<CustomThread[]>([]);

  useEffect(() => {
    setCustomThreads(getCustomThreads());
    const handleThreadChange = () => setCustomThreads(getCustomThreads());
    window.addEventListener("hanzo_threads_changed", handleThreadChange);
    return () => window.removeEventListener("hanzo_threads_changed", handleThreadChange);
  }, []);

  const { isAuthenticated, user } = useIam();
  const { user: account } = useAccount();
  const { current: currentBrowserAccount } = useAccounts();
  const signedIn = isAuthenticated || Boolean(user) || Boolean(account) || hasSession();
  const free = useFree(signedIn);

  const mergedThreads = useMemo(() => {
    const list: Array<{ id: string; title: string; updatedAt: any; kind?: "call" | "group"; thread?: Thread }> = threads.map((t) => ({
      id: t.id,
      title: tidy(t.title),
      updatedAt: t.updatedAt,
      thread: t,
    }));
    for (const ct of customThreads) {
      if (!list.some((t) => t.id === ct.id)) {
        list.push({
          id: ct.id,
          title: ct.title,
          updatedAt: ct.updatedAt,
          ...(ct.type === "call" || ct.type === "group" ? { kind: ct.type } : {}),
        });
      }
    }
    return list;
  }, [threads, customThreads]);

  const found = mergedThreads.filter((t) => matches(tidy(t.title), filter));
  const byId = useMemo(() => new Map(threads.map((t) => [t.id, t])), [threads]);

  // PINNED FIRST, by the server's pin (thread.tsx), then the days.
  const shown = found.filter((t) => !t.thread?.pinned);
  const kept = found.filter((t) => t.thread?.pinned);

  // A band is keyed by what it is (`pinned`, or the day's heading) and drawn in the reader's words.
  const bands: { key: string; label: string; rows: typeof shown }[] = [];
  if (kept.length) bands.push({ key: PINNED, label: t("Pinned"), rows: kept });
  const now = new Date();
  for (const one of shown) {
    const label = when(one.updatedAt, now, t, locale);
    const last = bands[bands.length - 1];
    if (last && last.label === label && last.key !== PINNED) last.rows.push(one);
    else bands.push({ key: label, label, rows: [one] });
  }

  if (!signedIn) return <Note>{t("Sign in to see your recent chats.")}</Note>;

  const mine = wrong ? (
    <Note>{say(wrong, t("your chats"), "read", t)}</Note>
  ) : loading && threads.length === 0 ? (
    <Note>{t("Reading your chats.")}</Note>
  ) : found.length === 0 && filter ? (
    <Note>{t("No chat matches “{filter}”.", { filter })}</Note>
  ) : threads.length === 0 ? (
    <Note>{t("No chats yet. Say something and it lands here.")}</Note>
  ) : null;

  return (
    <>
      {/* One menu for every stored conversation here (thread.tsx), whichever band it is in. */}
      <ConversationMenu threads={byId} active={thread}>
        <YStack>
          {mine}
          {mine ? null : bands.map((band) => (
            <SidebarSection key={band.key} label={band.label}>
              {band.rows.map((row) => {
                const item = (
                <SidebarItem
                  key={row.id}
                  active={row.id === thread}
                  // A stored conversation's ⋯ stands at the row's end: its title and dates stop short of it,
                  // a thumb's width short on a touch screen. The end is the left in a right-to-left
                  // language; the side is the row's own physical padding, so it overrides the kit's `px`.
                  {...(row.thread ? (dir === "rtl" ? { pl: "$8", $touchable: { pl: 52 } } : { pr: "$8", $touchable: { pr: 52 } }) : null)}
                  onPress={() => {
                    open(row.id);
                    onPick?.();
                  }}
                >
                  <YStack minW={0}>
                    {/* A call or a group says so with the shell's own monochrome glyph, never a colour emoji. */}
                    <XStack items="center" gap="$1.5" minW={0}>
                      {row.kind === "call" ? <Video size={13} color="var(--muted-foreground)" aria-label={t("Call")} /> : null}
                      {row.kind === "group" ? <Users size={13} color="var(--muted-foreground)" aria-label={t("Group")} /> : null}
                      <Text fontSize="$2" color="$ink" numberOfLines={1}>
                        {tidy(row.title)}
                      </Text>
                    </XStack>
                    <Span id={row.id} updatedAt={row.updatedAt} />
                  </YStack>
                </SidebarItem>
                );
                // A stored conversation carries its menu; a call or a group is no conversation of the store's.
                return row.thread ? (
                  <ThreadRow key={row.id} t={row.thread} active={row.id === thread} listed={false}>
                    {item}
                  </ThreadRow>
                ) : (
                  item
                );
              })}
            </SidebarSection>
          ))}
        </YStack>
      </ConversationMenu>
      <SharedWithYou filter={filter} onPick={onPick} />
    </>
  );
}

/**
 * The chats other people shared with this reader, and who shared each: every
 * link they opened signed in, still live and still open to them (lib/share.ts).
 * Pressing one reads it at /chat/shared, by its share id — no token is held for
 * it.
 */
function SharedWithYou({ filter, onPick }: { filter: string; onPick?: () => void }) {
  const { t } = useI18n();
  const [items, setItems] = useState<SharedItem[] | null>(null);
  useEffect(() => {
    let on = true;
    sharedWithMe()
      .then((got) => on && setItems(got))
      .catch(() => on && setItems([]));
    return () => {
      on = false;
    };
  }, []);
  const shown = (items ?? []).filter((one) => matches(tidy(one.title), filter));
  if (shown.length === 0) return null;
  return (
    <SidebarSection label={t("Shared with you")}>
      {shown.map((one) => (
        <SidebarItem
          key={one.share}
          onPress={() => {
            onPick?.();
            window.location.assign(address(one.share));
          }}
        >
          <YStack minW={0}>
            <Text fontSize="$2" color="$ink" numberOfLines={1}>
              {tidy(one.title)}
            </Text>
            {one.by ? (
              <Text fontSize="$1" color="$soft" numberOfLines={1}>
                {t("From {name}", { name: one.by })}
              </Text>
            ) : null}
          </YStack>
        </SidebarItem>
      ))}
    </SidebarSection>
  );
}

/**
 * The projects. A run is something that happened, a project is the thing it
 * happened TO, and the reader picks the second to see the first — pressing a
 * name opens that project's workspace in the app, at `/`.
 *
 * IT OWNS ITS READ, like every other list in this column — mounted from the
 * frame it would fetch on every page load for every reader, including one whose
 * org answers 403.
 */
function Projects({
  filter,
  onPick,
}: {
  filter: string;
  onPick?: (slug: string) => void;
}) {
  const { t, dir } = useI18n();
  const { client } = useAi();
  const [starred, toggleStar] = useStarred('projects');
  const [meta, setMeta] = useKept<Record<string, { title?: string; archived?: boolean; deleted?: boolean }>>('hanzo.projects.meta', {});
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const patchMeta = (id: string, patch: { title?: string; archived?: boolean; deleted?: boolean }) => {
    const next = { ...(metaRef.current ?? {}), [id]: { ...(metaRef.current?.[id] ?? {}), ...patch } };
    metaRef.current = next;
    setMeta(next);
  };
  const [rows, setRows] = useState<{ id: string; name: string; slug?: string }[] | null>(null);
  // A REFUSAL IS NOT A PROJECT LIST. The catch below wrote `hanzo`, `zoolabs`
  // and `lux` into the rail — three orgs this reader may have nothing to do
  // with — and the same three covered "not asked yet" and "genuinely none". So
  // a 403 drew the same column as a healthy org, and pressing one of those rows
  // opened a project that does not exist for the person who pressed it.
  const [wrong, setWrong] = useState<unknown>(null);

  useEffect(() => {
    if (!client) return;
    let live = true;
    setWrong(null);
    client.http
      .json<{ id: string; name: string; slug?: string }[]>({ path: "/v1/project" })
      .then((found) => live && setRows(Array.isArray(found) ? found : []))
      .catch((e: unknown) => {
        if (!live) return;
        setRows(null);
        setWrong(e);
      });
    return () => {
      live = false;
    };
  }, [client]);

  const list = (Array.isArray(rows) ? rows : []).filter((r) => !meta?.[r.id]?.deleted && !meta?.[r.id]?.archived);
  const found = list.filter((r) => matches(meta?.[r.id]?.title || r.name, filter));
  const shown = [
    ...found.filter((r) => starred.has(r.id)),
    ...found.filter((r) => !starred.has(r.id)),
  ];
  const byId = useMemo(
    () =>
      new Map<string, Thread>(
        shown.map((r) => [
          r.id,
          {
            id: r.id,
            title: meta?.[r.id]?.title || r.name,
            updatedAt: new Date().toISOString(),
            pinned: starred.has(r.id),
            archived: Boolean(meta?.[r.id]?.archived),
          },
        ]),
      ),
    [shown, meta, starred],
  );
  const bySlug = useMemo(() => new Map(shown.map((r) => [r.id, r.slug || r.name])), [shown]);
  const projectActions = useMemo<ThreadActions>(
    () => ({
      pin: async (th: Thread) => {
        toggleStar(th.id);
        return true;
      },
      archive: async (th: Thread) => {
        patchMeta(th.id, { archived: !th.archived });
        return true;
      },
      rename: async (th: Thread, title: string) => {
        if (title.trim()) patchMeta(th.id, { title: title.trim() });
        return true;
      },
      remove: async (th: Thread) => {
        patchMeta(th.id, { deleted: true });
        return true;
      },
    }),
    [toggleStar],
  );

  return (
    <>
      {wrong ? (
        <Note>{say(wrong, t("your projects"), "read", t)}</Note>
      ) : rows === null ? (
        <Note>{t("Reading your projects.")}</Note>
      ) : list.length === 0 ? (
        <Note>{t("Nothing deployed yet.")}</Note>
      ) : shown.length === 0 ? (
        <Note>{t("No project matches “{filter}”.", { filter })}</Note>
      ) : null}

      <ConversationMenu
        threads={byId}
        customActions={projectActions}
        hrefOf={(id) => new URL(dev(bySlug.get(id) || id), window.location.href).href}
        primary={false}
      >
        <YStack>
          {shown.map((one) => {
            const th = byId.get(one.id);
            const item = (
              <SidebarItem
                data-project={one.slug || one.name}
                {...(dir === "rtl" ? { pl: "$8", $touchable: { pl: 52 } } : { pr: "$8", $touchable: { pr: 52 } })}
                icon={
                  starred.has(one.id) ? (
                    <Star size={13} fill="currentColor" aria-hidden />
                  ) : (
                    <FolderOpen size={13} aria-hidden />
                  )
                }
                onPress={() => onPick?.(one.slug || one.name)}
              >
                {meta?.[one.id]?.title || one.name}
              </SidebarItem>
            );
            return th ? (
              <ThreadRow key={one.id} t={th} listed={false}>
                {item}
              </ThreadRow>
            ) : (
              <YStack key={one.id} gap="$0.5">
                {item}
              </YStack>
            );
          })}
        </YStack>
      </ConversationMenu>
    </>
  );
}


/**
 * The channels the inbox holds, under the transport that carried each one.
 *
 * The transport is the section because that is how a person holds it: Slack
 * here, iMessage there. The same display name can appear under both without
 * being one person — `senderUser` is declared by the schema and omitted by every
 * measured message, so a handle is a handle and a name would be a guess.
 *
 * `useInbox` groups the page it fetched; the server has no route that lists
 * them. So this is the channels in what has ARRIVED, and it grows as the page
 * does.
 */
function Channels({
  onPick,
  navigate,
}: {
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { channel, openChannel } = useOpen();
  const { channels } = useInbox({ limit: 100 });
  if (channels.length === 0) return null;

  const carried = new Map<string, typeof channels>();
  for (const one of channels) {
    const held = carried.get(one.transport);
    if (held) held.push(one);
    else carried.set(one.transport, [one]);
  }

  return (
    <>
      {[...carried].map(([transport, held]) => (
        <SidebarFolder key={transport} name={transport} defaultOpen>
          {held.map((one) => (
            <SidebarItem
              key={one.key}
              active={netKey(one) === channel}
              onPress={() => {
                // ONE NAMESPACE. This wrote the bare inbox key while the team
                // rows wrote a bare channel id, into the SAME slot — so whichever
                // pane was open looked the value up in its own list, missed,
                // and drew nothing. `conversations.ts` holds the one key.
                openChannel(netKey(one));
                navigate?.("/inbox");
                onPick?.();
              }}
            >
              {channelName(one)}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ))}
    </>
  );
}

/** Whether a name answers what was typed. Case-folded substring: three letters
 *  of a half-remembered name is not a pattern, and should not have to be. */
const matches = (name: string, filter: string): boolean =>
  !filter || name.toLowerCase().includes(filter.toLowerCase());

/**
 * WHAT A SECTION SAYS WHEN IT HAS NO ROWS.
 *
 * Every folder in this rail drew only when it had something, so a list that was
 * still loading, a list that was empty and a list whose service had refused all
 * came out as the same blank — and blank was indistinguishable from an org that
 * owns nothing. That is precisely the gap the invented rosters were filling.
 * One line, in the sidebar's own quiet type, and the three states read apart.
 */
function Note({ children }: { children: ReactNode }) {
  return (
    <YStack paddingInlineStart="$4" paddingInlineEnd="$3" py="$1.5">
      <Text fontSize="$1" color="$soft">
        {children}
      </Text>
    </YStack>
  );
}

function Team({
  filter = "",
  onPick,
  navigate,
}: {
  filter?: string;
  onPick?: () => void;
  /** A channel opens in the ONE place every conversation is read, at the address
   *  that names it, so the host can carry it to hanzo.team from the apex. */
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const { channel, openChannel } = useOpen();
  const { channels, wrong } = useChannels();
  const { isAuthenticated, user } = useIam();
  const { user: account } = useAccount();
  const { current: currentBrowserAccount } = useAccounts();
  const signedIn = isAuthenticated || Boolean(user) || Boolean(account) || hasSession();
  const free = useFree(signedIn);

  const [starred] = useStarred();

  const shown = list<Channel>(channels).filter((r) => matches(r.name, filter));

  const favourites = shown.filter((r) => starred.has(titleOf(r.name, r.direct)));
  const publicChannels = shown.filter((r) => !r.direct && r.visibility === "public");
  const orgChannels = shown.filter((r) => !r.direct && (r.visibility === "org" || (!r.visibility && !r.private)));
  const privateChannels = shown.filter((r) => !r.direct && (r.visibility === "private" || r.private));
  const directs = shown.filter((r) => r.direct);

  // THE ORDER IS SESSION, THEN REFUSAL, THEN SILENCE — the ladder every app in
  // this shell climbs (see Home's `Waiting`). "Reading." never resolves for a
  // reader nobody is going to answer, so the session is asked first.
  if (!signedIn) return <Note>{t("Sign in to see your org's channels.")}</Note>;
  if (wrong) return <Note>{say(wrong, t("your channels"), "read", t)}</Note>;
  if (channels === null) return <Note>{t("Reading your channels.")}</Note>;
  if (channels.length === 0)
    return <Note>{t("No channels yet.")}</Note>;
  if (shown.length === 0) return <Note>{t("No channel matches “{filter}”.", { filter })}</Note>;

  return (
    <>
      {favourites.length > 0 ? (
        <SidebarFolder name={t("Favorites")} defaultOpen>
          {favourites.map((one) => (
            <SidebarItem
              key={one.id}
              active={teamKey(one) === channel}
              icon={<Star size={13} aria-hidden />}
              onPress={() => {
                openChannel(teamKey(one));
                navigate?.(channelHref(teamKey(one)));
                onPick?.();
              }}
            >
              {one.name}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ) : null}

      {publicChannels.length > 0 ? (
        <SidebarFolder name={t("Public channels")} defaultOpen>
          {publicChannels.map((one) => (
            <SidebarItem
              key={one.id}
              active={teamKey(one) === channel}
              icon={<Globe size={13} aria-hidden />}
              onPress={() => {
                openChannel(teamKey(one));
                navigate?.(channelHref(teamKey(one)));
                onPick?.();
              }}
            >
              {one.name}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ) : null}

      {orgChannels.length > 0 ? (
        <SidebarFolder name={t("Org channels")} defaultOpen>
          {orgChannels.map((one) => (
            <SidebarItem
              key={one.id}
              active={teamKey(one) === channel}
              icon={<Hash size={13} aria-hidden />}
              onPress={() => {
                openChannel(teamKey(one));
                navigate?.(channelHref(teamKey(one)));
                onPick?.();
              }}
            >
              {one.name}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ) : null}

      {privateChannels.length > 0 ? (
        <SidebarFolder name={t("Private channels")} defaultOpen>
          {privateChannels.map((one) => (
            <SidebarItem
              key={one.id}
              active={teamKey(one) === channel}
              icon={<Lock size={13} aria-hidden />}
              onPress={() => {
                openChannel(teamKey(one));
                navigate?.(channelHref(teamKey(one)));
                onPick?.();
              }}
            >
              {one.name}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ) : null}

      {directs.length > 0 ? (
        <SidebarFolder name={t("Direct messages")} defaultOpen>
          {directs.map((one) => (
            <SidebarItem
              key={one.id}
              active={teamKey(one) === channel}
              icon={<AtSign size={13} aria-hidden />}
              onPress={() => {
                openChannel(teamKey(one));
                navigate?.(channelHref(teamKey(one)));
                onPick?.();
              }}
            >
              {one.name}
            </SidebarItem>
          ))}
        </SidebarFolder>
      ) : null}
    </>
  );
}

/**
 * The teammates, as a directory.
 *
 * IAM knows who is in the org, which is why these rows are real. It publishes no
 * route that sends one of them a message, so a row here IDENTIFIES rather than
 * opens — a name that looks like a conversation and starts nothing is worse than
 * a name that is plainly a name.
 */
/**
 * The bots, which ARE openable: an agent has runs, and a run is a thing to
 * watch. Picking one selects it; Agents is where it works.
 */
/**
 * AGENTS & APPS — the org's agents, and the two things you can do to one.
 *
 * IT IS DRAWN EVEN WHEN EMPTY. It used to return null on an empty list, which
 * is the state a new org is in — so the one section that can ADD an agent was
 * absent exactly while there were none, and the way in existed only after
 * somebody had already found another way in.
 *
 * The header carries the `+` because that is where the section's own verb
 * belongs; `@hanzo/ui`'s `SidebarFolder` publishes no slot for one, so the
 * header is composed here against the same tokens. When that prop exists this
 * goes back to being a folder — Channels wants the same button.
 *
 * REMOVING ASKS ONCE. An agent is a definition somebody wrote and there is no
 * undo, so the minus arms and the second press does it. Not a dialog: a dialog
 * over a sidebar row is a bigger interruption than the thing it guards.
 */
/**
 * PEOPLE & AGENTS — one list, because it is one question.
 *
 * They were two sections, Direct messages and Agents & apps, and the split was
 * about what a name IS rather than about what a reader is looking for: you come
 * to this column to find whoever you are about to talk to, and whether they run
 * on a model is a property of the row, not a reason to look somewhere else. The
 * count in the header is the whole roster, which is the number a person means
 * when they ask how big the team is.
 *
 * The order is people, then agents. Not a ranking — the org's people are the
 * shorter and more stable list, so putting them first keeps the rows a reader
 * already knows in the same place as agents come and go.
 */
function Bots({
  show,
  owner,
  filter = "",
  onPick,
  navigate,
}: {
  /** Which half of the roster this draws: the agents under Bots, or the people under Contacts. */
  show: "agents" | "people";
  owner?: string;
  filter?: string;
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const { agents: cast, openAgent, withAgents, openSession, open: openThread } = useOpen();
  const { agents, create, remove, loading: agentsLoading, error: agentsWrong } = useAgents();
  const {
    people,
    loading: peopleLoading,
    error: peopleWrong,
  } = usePeople({ owner: owner ?? "", service: false });
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sortMode, setSortMode] = useState<"alpha" | "recent">("alpha");
  const [arming, setArming] = useState<string | null>(null);

  const [storedPeople, setStoredPeople] = useState<any[]>([]);
  const [storedAgents, setStoredAgents] = useState<any[]>([]);

  useEffect(() => {
    setStoredPeople(getStoredPeople());
    setStoredAgents(getStoredAgents());
    const onChange = () => {
      setStoredPeople(getStoredPeople());
      setStoredAgents(getStoredAgents());
    };
    window.addEventListener("hanzo_contacts_changed", onChange);
    window.addEventListener("hanzo_agents_changed", onChange);
    return () => {
      window.removeEventListener("hanzo_contacts_changed", onChange);
      window.removeEventListener("hanzo_agents_changed", onChange);
    };
  }, []);

  const [making, setMaking] = useState(false);
  const [name, setName] = useState("");
  const [model, setModel] = useState("enso");
  const [emoji, setEmoji] = useState("");
  const [avatar, setAvatar] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const picking = useRef<HTMLInputElement | null>(null);
  const { models } = useModels();
  const listed = useMemo(() => parseModels(models), [models]);

  const allPeopleMap = new Map<string, any>();
  for (const p of (Array.isArray(storedPeople) ? storedPeople : [])) if (p?.id) allPeopleMap.set(p.id, p);
  for (const p of (Array.isArray(people) ? people : [])) if (p?.id) allPeopleMap.set(p.id, p);
  const allPeople = Array.from(allPeopleMap.values());

  const allAgentsMap = new Map<string, any>();
  for (const a of (Array.isArray(storedAgents) ? storedAgents : [])) if (a?.id) allAgentsMap.set(a.id, a);
  for (const a of (Array.isArray(agents) ? agents : [])) if (a?.id) allAgentsMap.set(a.id, a);
  const allAgents = Array.from(allAgentsMap.values());

  let shown = allAgents.filter((a) => a && a.name && matches(a.name, filter));
  let folk = allPeople.filter((one) => one && matches(one.displayName || one.name, filter));
  if (show === "agents") folk = [];
  else shown = [];

  if (sortMode === "alpha") {
    shown = [...shown].sort((a, b) => a.name.localeCompare(b.name));
    folk = [...folk].sort((a, b) => (a.displayName || a.name).localeCompare(b.displayName || b.name));
  }
  const empty = folk.length + shown.length === 0;
  // Each half answers for its own read. IAM refuses the people read to a member
  // who is not an org admin, so reporting either read's failure put "cannot open
  // this org's roster" over agents that had loaded (half.ts).
  const { loading: waiting, error: broke } = half(show, {
    agents: { loading: agentsLoading, error: agentsWrong },
    people: { loading: peopleLoading, error: peopleWrong },
  });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setWrong(null);
    try {
      // The same crop-and-encode a person's photo goes through: square, 256px,
      // quality lowered until it is inside the store's bound. One contract for
      // every face, so an agent's picture is not a second kind of picture.
      setAvatar(await mark(file));
      setEmoji("");
    } catch (e) {
      setWrong(reach(e));
    }
  };

  const add = async () => {
    const called = name.trim();
    if (!called) return;
    setBusy(true);
    setWrong(null);
    try {
      const made = await create({
        name: called,
        model: model || "enso",
        // At most one half, which is what the store keeps anyway — sending both
        // would leave the server to break a tie this side already decided.
        ...(avatar ? { avatar } : emoji.trim() ? { emoji: emoji.trim() } : {}),
      });
      setMaking(false);
      setName("");
      setEmoji("");
      setAvatar("");
      openSession(made.id);
      onPick?.();
    } catch (e) {
      // The form stays open holding what was typed, which is the only state
      // from which trying again is one press rather than three.
      setWrong(reach(e));
    } finally {
      setBusy(false);
    }
  };

  const drop = async (id: string, name: string) => {
    setBusy(true);
    try {
      await remove(id);
      if (cast.includes(name)) openAgent(name);
    } catch {
      // Left in the list, which is the truth if the delete did not land.
    } finally {
      setArming(null);
      setBusy(false);
    }
  };

  return (
    <YStack>
      <XStack
        items="center"
        gap="$1.5"
        px="$3"
        py="$1"
        rounded="$2"
        hoverStyle={{ bg: "$hover" }}
      >
        <Box
          render={<button type="button" />}
          onClick={() => navigate?.(show === "agents" ? "/bots" : "/contacts")}
          flex={1}
          minW={0}
          minH={28}
          $touchable={{ minH: 44 }}
          $max-sm={{ minH: 44 }}
          borderWidth={0}
          bg="transparent"
          cursor="pointer"
          focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
        >
          <XStack items="center" gap="$1.5">
            <Text fontSize="$1" fontWeight="500" color="$soft" numberOfLines={1}>
              {t(show === "agents" ? "Agents" : "People")}
            </Text>
            {folk.length + shown.length > 0 ? (
              <Text fontSize="$1" color="$hint" fontVariant={["tabular-nums"]} data-i18n-ltr="">
                {folk.length + shown.length}
              </Text>
            ) : null}
          </XStack>
        </Box>
        <Box
          render={<button type="button" />}
          onClick={(e) => {
            e.stopPropagation();
            setSortMode((m) => (m === "alpha" ? "recent" : "alpha"));
          }}
          title={t(sortMode === "alpha" ? "Sorting A-Z (Click for Recent)" : "Sorting Recent (Click for A-Z)")}
          px="$1.5"
          py="$0.5"
          rounded="$1"
          borderWidth={0}
          bg="$raised"
          cursor="pointer"
          hoverStyle={{ opacity: 0.8 }}
          focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
          display="flex"
          items="center"
          justify="center"
          $touchable={{ minH: 44, minW: 44 }}
          $max-sm={{ minH: 44, minW: 44 }}
        >
          <Text fontSize="$1" fontWeight="600" color="$soft">
            {t(sortMode === "alpha" ? "A-Z" : "Recent")}
          </Text>
        </Box>
        {show === "agents" ? (
        <Box
          render={<button type="button" />}
          onClick={() => {
            if (busy) return;
            setOpen(true);
            setMaking((v) => !v);
          }}
          aria-disabled={busy}
          aria-expanded={making}
          aria-label={t("New agent")}
          p="$1"
          rounded="$2"
          borderWidth={0}
          bg="transparent"
          cursor="pointer"
          display="flex"
          items="center"
          justify="center"
          $touchable={{ minH: 44, minW: 44 }}
          $max-sm={{ minH: 44, minW: 44 }}
          hoverStyle={{ bg: "$raised" }}
          focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
        >
          <Plus size={14} aria-hidden />
        </Box>
        ) : null}
      </XStack>

      {open && making ? (
        <YStack
          paddingInlineStart="$4"
          paddingInlineEnd="$3"
          py="$2"
          gap="$2"
        >
          <XStack items="center" gap="$2">
            {/* The face is the control that sets it — press the picture to
                change the picture, which is where a reader looks for it. */}
            <Box
              render={<button type="button" />}
              onClick={() => picking.current?.click()}
              aria-label={t("Pick a picture")}
              rounded={9999}
              borderWidth={0}
              bg="transparent"
              cursor="pointer"
              $touchable={{ minW: 44, minH: 44 }}
              $max-sm={{ minW: 44, minH: 44 }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
            >
              <Face src={avatar} emoji={emoji} name={name || "?"} size={32} person />
            </Box>
            <input
              ref={picking}
              type="file"
              hidden
              accept="image/png,image/jpeg,image/gif,image/webp"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Text
              render={
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !busy) void add();
                    if (e.key === "Escape") setMaking(false);
                  }}
                  placeholder={t("Name")}
                  aria-label={t("Agent name")}
                  autoFocus
                />
              }
              {...FIELD}
              flex={1}
              minW={0}
              px={8}
            />
          </XStack>

          <XStack items="center" gap="$2">
            <Text
              render={
                <input
                  value={emoji}
                  onChange={(e) => {
                    setEmoji(e.target.value);
                    if (e.target.value) setAvatar("");
                  }}
                  placeholder="🙂"
                  aria-label={t("Emoji")}
                />
              }
              {...FIELD}
              width={44}
              text="center"
              px={4}
            />
            {/* WHICH MIND. The catalog is the org's own, so this offers what
                actually answers rather than a name that has to match one. */}
            <YStack flex={1} minW={0}>
              <ModelPicker models={listed} scope="chat" value={model} onChange={setModel} size="sm" placeholder={t("Choose a model")} name={t("Model")} />
            </YStack>
            <Box
              render={<button type="button" />}
              onClick={() => {
                if (!busy) void add();
              }}
              aria-disabled={busy || !name.trim()}
              opacity={busy || !name.trim() ? 0.5 : 1}
              px="$2.5"
              py="$1.5"
              minH={32}
              $touchable={{ minH: 44 }}
              $max-sm={{ minH: 44 }}
              rounded="$2"
              borderWidth={1}
              borderColor="$borderColor"
              bg="transparent"
              cursor="pointer"
              hoverStyle={{ bg: "$raised" }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
            >
              <Text fontSize="$1" color="$ink">
                {t(busy ? "Adding" : "Add")}
              </Text>
            </Box>
          </XStack>

          {wrong ? (
            <Text fontSize="$1" color={BAD} numberOfLines={2}>
              {wrong}
            </Text>
          ) : null}
        </YStack>
      ) : null}

      {open ? (
        <YStack paddingInlineStart="$4" gap="$0.5">
          {/* The section keeps its `+` and its way into the directory in every
              state — those are how a roster STOPS being empty, and hiding them
              while it is empty is what made an empty org a dead end. */}
          {broke ? (
            <Note>{say(broke, t("this org's roster"), "read", t)}</Note>
          ) : waiting && empty ? (
            <Note>{t("Reading the roster.")}</Note>
          ) : empty ? (
            <Note>{t(show === "agents" ? "No agents yet. Add one with +." : "No one here yet. Invite a teammate.")}</Note>
          ) : null}

          {folk.map((person) => {
            const called = person.displayName || person.name;
            return (
              <SidebarItem
                key={person.id}
                icon={<Face name={called} src={person.avatar} size={20} person />}
                onPress={() => {
                  const threadId = createDirectChat({
                    id: person.id,
                    name: called,
                    avatar: person.avatar,
                  });
                  openThread(threadId);
                  navigate?.("/chat");
                  onPick?.();
                }}
              >
                <YStack minW={0}>
                  <Text fontSize="$2" color="$ink" numberOfLines={1}>
                    {called}
                  </Text>
                  {person.email ? (
                    <Text fontSize="$1" color="$soft" numberOfLines={1}>
                      {person.email}
                    </Text>
                  ) : null}
                </YStack>
              </SidebarItem>
            );
          })}

          {shown.map((agent) => (
            <XStack key={agent.id} items="center" gap="$1">
              <YStack flex={1} minW={0}>
                <SidebarItem
                  active={cast.includes(called(agent.name))}
                  icon={
                    <Face
                      src={(agent as any).avatar}
                      emoji={(agent as any).emoji}
                      name={agent.name}
                      size={18}
                    />
                  }
                  onPress={() => {
                    setArming(null);
                    const threadId = createDirectChat({
                      id: agent.id,
                      name: called(agent.name),
                      isAgent: true,
                      avatar: (agent as any).avatar || (agent as any).emoji,
                    });
                    openThread(threadId);
                    withAgents([called(agent.name)]);
                    navigate?.("/chat");
                    onPick?.();
                  }}
                >
                  {called(agent.name)}
                </SidebarItem>
              </YStack>
              <Box
                render={<button type="button" />}
                onClick={() => {
                  if (busy) return;
                  if (arming === agent.id) void drop(agent.id, called(agent.name));
                  else setArming(agent.id);
                }}
                aria-label={
                  arming === agent.id
                    ? t("Remove {name}", { name: called(agent.name) })
                    : t("Remove {name}?", { name: called(agent.name) })
                }
                p="$1"
                $touchable={{ minW: 44, minH: 44 }}
                $max-sm={{ minW: 44, minH: 44 }}
                rounded="$2"
                borderWidth={0}
                bg="transparent"
                cursor="pointer"
                opacity={arming === agent.id ? 1 : 0.45}
                hoverStyle={{ opacity: 1, bg: "$raised" }}
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
              >
                {arming === agent.id ? (
                  <Text fontSize="$1" color={BAD}>
                    {t("Remove")}
                  </Text>
                ) : (
                  <Minus size={13} aria-hidden />
                )}
              </Box>
            </XStack>
          ))}

          {/* The other way an agent arrives: somebody else already wrote it. */}
          <SidebarItem
            icon={<Blocks size={13} aria-hidden />}
            onPress={() => {
              setArming(null);
              onPick?.();
              navigate?.("/contacts");
            }}
          >
            {t("Browse the directory")}
          </SidebarItem>
        </YStack>
      ) : null}
    </YStack>
  );
}

/** A phone's tab bar: the rail along the foot, above the home indicator. */
const TABS_HEIGHT = "calc(56px + env(safe-area-inset-bottom))"

/** The sidebar's width, px: the floor a drag holds, the ceiling, and the default a double-click returns to. */
const FLOOR = 200
const CEIL = 420
/** Per-reader, per-browser. A width that resets is a width you set every load. */
const SPAN = "hanzo.app.column"
/** The shell's sidebar: its default width, px (unified with ground.ts SIDE). */
export const SIDEBAR_WIDTH = SIDE

/**
 * Where an app's own column goes, when it has one.
 *
 * The frame owns the COLUMN — its width, its edge, whether it is open — and the
 * app owns what is IN it, which is the only split that lets the shell stay
 * ignorant of sources and previews and whatever an app grows next. A slot rather
 * than a prop because the content belongs to the app's own state: passed up
 * through the router as a prop, the sources of an answer would have to live
 * somewhere both the route and the pane can see, and that is the conversation
 * itself moved out of the component holding it.
 */
const Slot = createContext<HTMLElement | null>(null)

/** Whether the pane is drawn in the app's frame (`Split framed`), where what
 *  floats on the frame's ground is cut as a pane. */
export const Framed = createContext(false)

/** Puts its children in the column beside the pane. Draws nothing where the
 *  frame has no column open. */
export function Side({ children }: { children: ReactNode }) {
  const slot = useContext(Slot)
  if (!slot) return null
  // WHAT IS BESIDE THE PANE CANNOT PUT SOMETHING BESIDE THE PANE. A portal
  // keeps the REACT tree it was written in, so a view rendered in this column
  // still sees this slot and would draw its own column into the column it is
  // already in. Handing its contents an empty slot ends that by construction
  // rather than by a rule somebody has to remember.
  return createPortal(<Slot.Provider value={null}>{children}</Slot.Provider>, slot)
}

/**
 * A PANE AND THE COLUMN BESIDE IT. The app draws the pane; the column is open
 * while `useOpen().aside` names one, and `Side` fills it. The shell and
 * the app at `/` lay an app out with this, so an app's column is one mechanism.
 * `swap` stands in the pane in the app's place (a chosen Settings row).
 *
 * The column is @hanzo/build's (`useSplit`), the one Dev's runs stand their
 * panel in: its edge, the width the person drags (kept in their preferences
 * where a `PrefsProvider` is above, as in the app), the pane hidden while the
 * column is pulled over it until Show chat, and full screen from the panel's
 * strip. The pane is hidden, never unmounted, so the conversation keeps its
 * state.
 *
 * `framed` is the app at `/`: both are panes floating on the frame's ground
 * (app/_web.tsx), filled with `--pane-fill` and cut by `pane()`, and the edge
 * that sizes the column sits in the gutter between them. Unframed they lie on
 * the paper ladder instead. In the shell the two are its `pane` and
 * `side` grid areas. `bare` leaves the framed pane uncut, for a view that floats
 * panes of its own: a Dev run, which @hanzo/build draws as two.
 */
export function Split({
  children,
  swap,
  framed = false,
  bare = false,
}: {
  children: ReactNode;
  swap?: ReactNode;
  framed?: boolean;
  bare?: boolean;
}) {
  const { t } = useI18n();
  const { aside, showAside } = useOpen();
  const split = useSplit(Boolean(aside), "chat", () => showAside(null));
  // State and not a ref: a ref set during commit does not re-render, so the
  // portal would have nowhere to go on the pass that created its target.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!aside) setSlot(null);
  }, [aside]);
  return (
    <>
      <YStack
        {...MAIN}
        data-slot="pane"
        gridArea="pane"
        position="relative"
        {...(framed
          ? bare
            ? null
            : { ...pane(), overflow: "hidden" as const }
          : {
              ...sheet(0),
              backgroundColor: "var(--pane-fill, var(--card))",
              // The edge the pane shares with the column before it: the left, or the right in a right-to-left language.
              borderInlineStartWidth: 1,
              borderInlineStartStyle: "solid" as const,
              borderColor: "var(--pane-edge, var(--edge, var(--border)))",
            })}
        ref={split.main}
        width="100%"
        height="100%"
        minW={0}
        minH={0}
      >
        {swap ?? (
          <Framed.Provider value={framed}>
            <SideProvider value={split.side}>
              <Slot.Provider value={slot}>{children}</Slot.Provider>
            </SideProvider>
          </Framed.Provider>
        )}
        {!aside && !swap ? (
          <YStack
            data-slot="side-pull"
            aria-hidden
            {...({ title: t("Drag to open split browser") } as object)}
            position="absolute"
            t={0}
            b={0}
            insetInlineEnd={0}
            width={10}
            z={10}
            items="center"
            justify="center"
            cursor="col-resize"
            display="none"
            $lg={{ display: "flex" }}
            // gui carries the web-only touch action to the page; its types lack it. A drag here pulls the split.
            {...({ touchAction: "none" } as object)}
            onDoubleClick={() => showAside("tasks")}
            onPointerDown={(e: React.PointerEvent<HTMLElement>) => {
              if (e.button !== 0) return;
              e.preventDefault();
              const target = e.currentTarget;
              target.setPointerCapture?.(e.pointerId);
              const startX = e.clientX;
              const isRtl = document.documentElement.dir === "rtl";
              let opened = false;
              const onMove = (ev: PointerEvent) => {
                if (opened) return;
                const delta = isRtl ? ev.clientX - startX : startX - ev.clientX;
                if (delta >= 16) {
                  opened = true;
                  cleanup();
                  showAside("tasks");
                }
              };
              const cleanup = () => {
                target.removeEventListener("pointermove", onMove);
                target.removeEventListener("pointerup", cleanup);
                target.removeEventListener("pointercancel", cleanup);
              };
              target.addEventListener("pointermove", onMove);
              target.addEventListener("pointerup", cleanup);
              target.addEventListener("pointercancel", cleanup);
            }}
          />
        ) : null}
      </YStack>
      {aside ? (
        <YStack
          render="aside"
          data-slot="side"
          gridArea="side"
          {...pane(framed ? undefined : sheet(1).backgroundColor)}
          // In the frame the gutter stands between the pane and this column.
          marginInlineStart={framed ? "var(--pane-gap)" : undefined}
          ref={split.aside}
          position="relative"
          shrink={0}
          minH={0}
          display="none"
          $lg={{ display: "flex" }}
        >
          {split.grip ? (
            // In the gutter the frame leaves between the panes (an unframed split has none), measured inside the column's 1px edge.
            <Gutter
              {...split.grip}
              label={t("Resize side panel")}
              gap={split.side.hidden ? 0 : undefined}
              inset={split.side.hidden ? -4 : 1}
            />
          ) : null}
          {/* The column above is the landmark; this is the box a view
              projects into, a container and not a second region. It carries the
              corner, so what scrolls in it is cut to the pane. */}
          <YStack
            flex={1}
            minH={0}
            overflowY="auto" overflowX="hidden"
            rounded="var(--pane-round)"
            ref={(el) => setSlot(el instanceof HTMLElement ? el : null)}
          />
        </YStack>
      ) : null}
    </>
  );
}

/**
 * THE RAIL: where you can go, as marks with their names under them. It is the
 * sidebar's collapsed form on a laptop — drawn only while the sidebar is shut,
 * because an open sidebar lists the same places at its top — and the tab bar
 * along the bottom of a phone. It carries no organization: the workspace
 * switcher is the one at the top of the sidebar.
 */
/**
 * A row that LEAVES this app for another address, in this tab.
 *
 * Its arrow points up and to the left at rest and turns up and to the right —
 * the way every row that opens somewhere else points — as the reader reaches for
 * it: hovered, focused, or pressed. A press also holds the turn, so the arrow
 * stays pointed while the page leaves. Reduced motion turns it at once, by the
 * site-wide rule that shortens every transition.
 */
function Leave({ href, children }: { href: string; children: ReactNode }) {
  const { dir } = useI18n();
  const [turned, setTurned] = useState(false);
  const [near, setNear] = useState(false);
  return (
    <SidebarItem
      data-leave=""
      onMouseEnter={() => setNear(true)}
      onMouseLeave={() => setNear(false)}
      onFocus={() => setNear(true)}
      onBlur={() => setNear(false)}
      onPressIn={() => setNear(true)}
      icon={
        // Right to left the arrow is mirrored, up and to the right at rest, and turns the other way.
        <YStack data-arrow="" transition="quickest" rotate={turned || near ? (dir === "rtl" ? "-90deg" : "90deg") : "0deg"}>
          <ArrowUpLeft size={15} aria-hidden data-i18n-mirror="" />
        </YStack>
      }
      onPress={() => {
        setTurned(true);
        window.location.assign(href);
      }}
    >
      {children}
    </SidebarItem>
  );
}

function ShellProfileHover({
  name,
  email,
  avatar,
  orgId,
  signedIn,
  onSettings,
  onSignOut,
  children,
}: {
  name: string;
  email?: string;
  avatar?: string;
  orgId: string;
  signedIn: boolean;
  onSettings: () => void;
  onSignOut?: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [devMode, setDevMode] = useDevMode();
  const { limits } = useLimits(signedIn, orgId || null);
  const { tier } = useTier(signedIn && Boolean(orgId), orgId || null);

  const planInfo = limits?.plan
    ? planLabel(limits.plan)
    : tier?.plan
      ? planLabel(tier.plan)
      : null;
  const planName = planInfo
    ? `${planInfo.name}${planInfo.tag ? ` ${planInfo.tag}` : ""}`
    : tier?.tier?.displayName || t("Free");

  const classEntries = limits ? Object.values(limits.classes).filter(Boolean) : [];
  const highestUsage = classEntries.length
    ? Math.round(
        Math.max(
          0,
          ...classEntries.flatMap((c) => (c ? [c.percent, ...(c.window ? [c.window.percent] : [])] : [])),
        ),
      )
    : null;

  const hasCredits = typeof tier?.balance?.effectiveAvailable === "number";
  const creditsLabel = hasCredits
    ? cents(tier!.balance.effectiveAvailable, tier!.balance.currency || "usd")
    : null;

  return (
    <HoverCard openDelay={120} closeDelay={150}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="start"
        sideOffset={8}
        width={264}
        p="$3.5"
        rounded="$5"
        bg="var(--popover)"
        borderWidth={1}
        borderColor="var(--border-strong)"
        z="var(--z-popover)"
      >
        <YStack gap="$3" minW={0}>
          <XStack items="center" gap="$2.5" minW={0}>
            <Face src={avatar} name={name || "You"} size={32} person />
            <YStack flex={1} minW={0} gap={1}>
              <Text fontFamily="$body" fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1}>
                {name || t("You")}
              </Text>
              {email && email !== name ? (
                <Text fontFamily="$body" fontSize="$1" color="$hint" numberOfLines={1}>
                  {email}
                </Text>
              ) : null}
            </YStack>
            <Badge variant="secondary" size="sm">
              {planName}
            </Badge>
          </XStack>

          <YStack gap="$1.5">
            <XStack justify="space-between" items="baseline" gap="$2">
              <Text fontFamily="$body" fontSize="$1" color="$aside">
                {t("Plan usage")}
              </Text>
              <Text fontFamily="$body" fontSize="$1" color="$ink" fontVariant={["tabular-nums"]}>
                {highestUsage !== null ? `${highestUsage}%` : t("Included")}
              </Text>
            </XStack>
            <Progress
              value={Math.min(100, highestUsage ?? 0)}
              height={4}
              indicatorColor={
                (highestUsage ?? 0) >= 90
                  ? "var(--state-error)"
                  : "var(--state-success)"
              }
              aria-label={t("Plan usage")}
            />
            {creditsLabel ? (
              <XStack justify="space-between" items="center" pt="$0.5">
                <Text fontFamily="$body" fontSize="$1" color="$aside">
                  {t("Extra credits")}
                </Text>
                <Text fontFamily="$body" fontSize="$1" fontWeight="600" color="$ink" fontVariant={["tabular-nums"]}>
                  {creditsLabel}
                </Text>
              </XStack>
            ) : null}
          </YStack>

          <View height={1} bg="$edge" />

          <XStack justify="space-between" items="center" gap="$2">
            <Text fontFamily="$body" fontSize="$2" color="$ink">
              {t("Developer mode")}
            </Text>
            <Switch checked={devMode} onCheckedChange={setDevMode} size="sm" aria-label={t("Developer mode")} />
          </XStack>

          <XStack gap="$2">
            <Button
              type="button"
              size="xs"
              variant="outline"
              borderColor="var(--border-strong)"
              flex={1}
              onClick={() => {
                rememberSettingsReturn();
                onSettings();
              }}
            >
              <Text fontFamily="$body" fontSize="$1" fontWeight="500" color="$ink">
                {t("Settings")}
              </Text>
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              borderColor="var(--border-strong)"
              flex={1}
              onClick={() => {
                window.location.assign(payUrl("/cart", { returnUrl: window.location.href }));
              }}
            >
              <Sparkles size={12} aria-hidden />
              <Text fontFamily="$body" fontSize="$1" fontWeight="600" color="$ink">
                {t("Upgrade")}
              </Text>
            </Button>
          </XStack>
          {onSignOut ? (
            <XStack
              render={<button type="button" />}
              onClick={onSignOut}
              items="center"
              gap="$2"
              px="$2"
              py="$1.5"
              minH={32}
              $touchable={{ minH: 44 }}
              $max-sm={{ minH: 44 }}
              rounded="$3"
              borderWidth={0}
              cursor="pointer"
              bg="transparent"
              hoverStyle={{ bg: "$hover" }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
            >
              <LogOut size={13} color="var(--state-error)" aria-hidden />
              <Text fontFamily="$body" fontSize="$1" fontWeight="500" color="var(--state-error)">
                {t("Sign out")}
              </Text>
            </XStack>
          ) : null}
        </YStack>
      </HoverCardContent>
    </HoverCard>
  );
}

function Rail({
  mode,
  places,
  team,
  open,
  hiddenOnDesktop = false,
  navigate,
  onMore,
  avatarSlot,
}: {
  mode: Mode;
  places: Place[];
  /** The sidebar is open, and lists the places itself: from a tablet up the rail steps aside. */
  open: boolean;
  /** Hide the entire rail column on desktop when the sidebar is open and there is only one org. */
  hiddenOnDesktop?: boolean;
  /** The workspace's address, drawn as one tile after the places where the
   *  apps live on another host. A link, so it opens in this tab. */
  team?: string;
  navigate?: (route: string) => void;
  onMore: () => void;
  avatarSlot?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <YStack
      data-slot="rail"
      render="nav"
      aria-label={t("Places")}
      {...sheet(0)}
      bg="var(--side-fill, var(--background))"
      gridArea="rail"
      minH={0}
      borderInlineEndWidth={1}
      borderInlineEndStyle="solid"
      borderColor="var(--pane-edge, var(--edge, var(--white-08)))"
      $md={hiddenOnDesktop ? { display: "none" } : undefined}
      $max-md={{
        flexDirection: "row",
        items: "center",
        borderInlineEndWidth: 0,
        borderTopWidth: 1,
        borderTopColor: "var(--pane-edge, var(--white-08))",
      }}
      // Clear of the home indicator on a phone; zero on a flat screen.
      pb={HOME_INDICATOR}
    >

        {/* The organizations, far left as a team chat draws them, and there with
            the sidebar open too; a phone keeps its tab bar of places. */}
        <YStack $max-md={{ display: "none" }} borderBottomWidth={1} borderColor="var(--pane-edge, var(--white-08))" mx="$2">
          <Tiles />
        </YStack>
        {/* A phone lays the places out as equal tabs, four and More; the rest
            wait in the finder. An open sidebar lists the places itself, so from
            a tablet up they step aside and the rail keeps the organizations. */}
        <YStack
          data-slot="places"
          {...bare}
          items="center"
          gap="$0.5"
          flex={1}
          minW={0}
          minH={0}
          overflowY="auto"
          overflowX="hidden"
          pt="$2"
          $md={open ? { display: "none" } : undefined}
          $max-md={{
            display: "grid",
            gridAutoFlow: "column",
            gridAutoColumns: "minmax(0, 1fr)",
            justifyItems: "stretch",
            overflow: "hidden",
            pt: 0,
            px: "$1",
          }}
        >
          {places.map((place, i) => {
            const here = place.id === mode;
            return (
              <Box
                key={place.id}
                render={<button type="button" />}
                onClick={() => navigate?.(place.route)}
                aria-label={t(place.label)}
                aria-current={here ? "page" : undefined}
                title={place.name ?? (place.title ? t(place.title) : t(place.label))}
                display="flex"
                $max-md={{ display: i < 4 ? "flex" : "none", width: "auto", minW: 0 }}
                flexDirection="column"
                width={40}
                minH={44}
                py="$1"
                rounded="$2"
                borderWidth={0}
                items="center"
                justify="center"
                gap={2}
                cursor="pointer"
                bg={here ? "$raised" : "transparent"}
                hoverStyle={{ bg: here ? "$raised" : "$hover" }}
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
              >
                <place.icon size={18} aria-hidden />
                <Text fontSize="$1" lineHeight={14} fontWeight={here ? "500" : "400"} color={here ? "$ink" : "$quiet"} numberOfLines={1}>
                  {t(place.label)}
                </Text>
              </Box>
            );
          })}
          {team ? (
            <XStack $max-md={{ display: places.length < 4 ? "flex" : "none", width: "auto", minW: 0 }}>
            <Text render={<a href={team} aria-label={t("Workspace")} title="Hanzo Team" />} display="flex" width={RAIL} color="inherit">
              {/* `Box` is a block until told otherwise. */}
              <Box
                display="flex"
                flex={1}
                flexDirection="column"
                minH={44}
                py="$1"
                rounded="$2"
                items="center"
                justify="center"
                gap={2}
                hoverStyle={{ bg: "$hover" }}
              >
                <LayoutGrid size={18} aria-hidden />
                <Text fontSize="$1" lineHeight={14} color="$quiet" numberOfLines={1}>
                  {t("Workspace")}
                </Text>
              </Box>
            </Text>
            </XStack>
          ) : null}
          <Box
            data-slot="more"
            render={<button type="button" />}
            onClick={onMore}
            aria-label={t("More places")}
            title={t("More")}
            display="none"
            $max-md={{ display: "flex", width: "auto", minW: 0 }}
            flexDirection="column"
            width={RAIL}
            minH={44}
            py="$1"
            rounded="$2"
            borderWidth={0}
            bg="transparent"
            cursor="pointer"
            items="center"
            justify="center"
            gap={2}
            hoverStyle={{ bg: "$hover" }}
            focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
          >
            <SearchIcon size={18} aria-hidden />
            <Text fontSize="$1" lineHeight={14} color="$quiet">
              {t("More")}
            </Text>
          </Box>
        </YStack>

      {avatarSlot ? (
        <YStack items="center" pb="$2" $max-md={{ display: "none" }} $md={open ? { display: "none" } : undefined}>
          {avatarSlot}
        </YStack>
      ) : null}
    </YStack>
  );
}

/**
 * Chat's column: start a chat, the projects, then every conversation. The app
 * is `/`, whole, with a rail of its own (app/page.tsx), so a project pressed
 * here opens there, through Dev's door.
 */
function App({
  filter,
  onPick,
  navigate,
}: {
  filter: string;
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const { empty } = useOpen();
  const open = (slug: string) => {
    navigate?.(dev(slug));
    onPick?.();
  };
  return (
    <>
      <SidebarNewChat
        label={t("New chat")}
        gap="$2.5"
        minH={34}
        $touchable={{ minH: 44 }}
        $max-sm={{ minH: 44 }}
        onPress={() => {
          empty();
          onPick?.();
        }}
      />
      <SidebarFolder name={t("Projects")} open={filter ? true : undefined}>
        <Projects filter={filter} onPick={open} />
      </SidebarFolder>
      <Chats filter={filter} onPick={onPick} />
    </>
  );
}

/**
 * Dev's column: start a thread, projects first, then threads. Keeps Dev
 * composable on the canonical shell without falling through to generic Chats.
 */
function DevIndex({
  filter,
  onPick,
  navigate,
}: {
  filter: string;
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const { empty } = useOpen();
  const openProject = (slug: string) => {
    navigate?.(dev(slug));
    onPick?.();
  };
  return (
    <YStack data-slot="dev-index">
      <SidebarNewChat
        label={t("New thread")}
        onPress={() => {
          empty();
          navigate?.(dev(""));
          onPick?.();
        }}
      />
      <YStack data-slot="dev-projects">
        <SidebarFolder name={t("Projects")} defaultOpen open={filter ? true : undefined}>
          <Projects filter={filter} onPick={openProject} />
        </SidebarFolder>
      </YStack>
      <YStack data-slot="dev-threads">
        <SidebarFolder name={t("Threads")} defaultOpen open={filter ? true : undefined}>
          <Chats filter={filter} onPick={onPick} />
        </SidebarFolder>
      </YStack>
    </YStack>
  );
}

/**
 * Bots' column: the agents roster with a subtle `/flow` Workflows entry below
 * a monochrome hairline divider.
 */
function BotsIndex({
  owner,
  filter,
  onPick,
  navigate,
}: {
  owner: string;
  filter: string;
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const showWorkflows = matches(t("Workflows"), filter) || matches("flow", filter);
  return (
    <YStack data-slot="bots-index">
      <Bots show="agents" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />
      {showWorkflows ? (
        <YStack
          data-slot="bots-workflows"
          pt="$2"
          mt="$2"
          borderTopWidth={1}
          borderColor="var(--pane-edge, var(--white-08))"
        >
          <SidebarSection label={t("Automation")}>
            <SidebarItem
              data-slot="bots-workflows-link"
              icon={<Workflow size={15} aria-hidden />}
              onPress={() => {
                if (navigate) navigate(FLOW);
                else if (typeof window !== "undefined") window.location.assign(FLOW);
                onPick?.();
              }}
            >
              {t("Workflows")}
            </SidebarItem>
          </SidebarSection>
        </YStack>
      ) : null}
    </YStack>
  );
}

/** What a place holds, for the list column. */
export function ShellIndex({
  mode,
  owner,
  filter,
  onPick,
  navigate,
}: {
  mode: Mode;
  owner: string;
  filter: string;
  onPick?: () => void;
  navigate?: (route: string) => void;
}) {
  const { t } = useI18n();
  const channels = (
    <>
      <Channels onPick={onPick} navigate={navigate} />
      <Team filter={filter} onPick={onPick} navigate={navigate} />
    </>
  );
  if (mode === "chat") return <App filter={filter} onPick={onPick} navigate={navigate} />;
  if (mode === "dev") return <DevIndex filter={filter} onPick={onPick} navigate={navigate} />;
  if (mode === "home")
    return (
      <>
        <Chats filter={filter} onPick={onPick} />
        {channels}
        <Bots show="people" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />
        <Bots show="agents" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />
      </>
    );
  if (mode === "bots") return <BotsIndex owner={owner} filter={filter} onPick={onPick} navigate={navigate} />;
  if (mode === "agents")
    return <Bots show="agents" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />;
  if (mode === "contacts") return <Bots show="people" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />;
  if (mode === "inbox") return channels;
  if (mode === "tasks") return <Projects filter={filter} onPick={onPick} />;
  if (mode === "drive")
    return (
      <SidebarSection label={t("Storage")}>
        <Note>{t("Browse cloud buckets, project files, and local folders in Drive.")}</Note>
      </SidebarSection>
    );
  if (mode === "cal")
    return (
      <SidebarSection label={t("Schedule")}>
        <Note>{t("Upcoming events and team availability appear in Calendar.")}</Note>
      </SidebarSection>
    );
  if (mode === "meet")
    return (
      <>
        <SidebarSection label={t("Rooms")}>
          <Note>{t("Start or join an instant video room in Meet.")}</Note>
        </SidebarSection>
        <Bots show="people" owner={owner} filter={filter} onPick={onPick} navigate={navigate} />
      </>
    );
  return <Chats filter={filter} onPick={onPick} />;
}

function Frame({
  mode,
  children,
  navigate,
  back,
  forward,
}: {
  mode: Mode;
  children: ReactNode;
  navigate?: (route: string) => void;
  back?: () => void;
  forward?: () => void;
}) {
  const { t, dir } = useI18n();
  const { user, isAuthenticated, isLoading } = useIam();
  // Bumping this REMOUNTS whichever list is drawn, and a fresh mount re-reads.
  // It is how "New" refreshes without this component holding a `reload` for a
  // hook it no longer runs.
  const hydrated = useHydrated();
  const [finding, setFinding] = useState(false);
  const found = useCallback(() => setFinding(false), []);
  /**
   * WHICH SETTINGS ROW IS OPEN, and null for none. ONE value, not two.
   *
   * The rail swaps its lists for the settings list while this holds a row, and
   * the shell draws that row's pane. Both read the same answer, so a pane deep in
   * the tree asking for Channels and the column's own Settings row are the same
   * act — which is why there is no second `panel` state beside this one.
   */
  const { settings: settingsPane, showSettings } = useOpen();
  /**
   * The sidebar is open by default on desktop and stays open.
   *
   * WHAT THE READER KEPT ARRIVES AFTER MOUNT, for the reason `useSpan` reads
   * its width there: this page is prerendered, so an initializer that reads
   * localStorage or the window's width renders one tree on the server and a
   * different one on the first client pass. React answered that by throwing the
   * server's tree away — hydration error #418, measured on /dev at 390 where
   * the server sent "Close sidebar" and the client drew "Open sidebar" — and a
   * regenerated tree came back with the rail at zero width.
   */
  const [asked, setAsked, setAway] = useSidebar();
  const [peeking, setPeeking] = useState(false);

  /**
   * How wide the reader keeps the sidebar.
   *
   * The stored value is read after mount and not during render, for the reason
   * `asked` starts null: this page is prerendered, and a render that reads
   * localStorage produces different HTML on the server and the client.
   */
  const side = useSpan(SPAN, SIDEBAR_WIDTH, FLOOR, CEIL);
  const { aside, showAside } = useOpen();
  // The whole org state, because the account control at the foot takes it as
  // one value — the switcher is @hanzo/iam's and it reads what it needs.
  const orgState = useOrganizations();
  const { currentOrg, currentOrgId } = orgState;
  const [filter, setFilter] = useState("");

  useEffect(() => {
    restoreActiveMod(currentOrgId ?? undefined);
  }, [currentOrgId]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const a = new URLSearchParams(window.location.search).get("aside");
      if (a && a !== aside) showAside(a);
    }
  }, [aside, showAside]);


  // WHAT THE SEARCH OPENS ONTO. The threads this reader has and the channels the
  // org keeps, in one list, because "recent" is a question about where you have
  // been rather than about which store the answer came from. Both hooks already
  // run for the sidebar, so this costs no request of its own.
  // Which apps this reader's rail carries: Chat and Dev for everyone, the tiered
  // apps only where the identity opens the tier and the reader has not hidden it.
  const tiers = useTiers();
  const [hidden] = useHidden();

  const shown = asked || peeking;
  const toggle = useCallback(() => {
    setPeeking(false);
    setAsked((open) => {
      const next = !open;
      try {
        localStorage.setItem("hanzo:sidebar:open", String(next));
      } catch {
        // No storage still toggles the sidebar in memory.
      }
      return next;
    });
  }, []);
  const dismiss = () => {
    setPeeking(false);
    if (typeof window !== "undefined" && window.innerWidth < 1024) setAway();
  };
  const onPick = typeof window !== "undefined" && window.innerWidth < 1024 ? dismiss : undefined;
  const { empty: emptyChat } = useOpen();
  const dev = useDevHost();
  const [listing, setListing] = useState(false);
  useGlobalKeys({
    find: () => setFinding((open) => !open),
    shortcuts: () => setListing((open) => !open),
    focusList: () => void focusSidebar(),
    panel: (step) => cyclePanel(step),
    newChat: () => {
      emptyChat();
      navigate?.(chat());
    },
    sidebar: toggle,
    settings: () => {
      rememberSettingsReturn();
      showSettings(FIRST);
    },
    chooseTheme: dev.chooseTheme,
    say: (message) => toast.success(message),
  });

  /**
   * THE SURFACES THAT ARE NOT APPS, said once.
   *
   * Customize is Dev's page, Usage a pane of Settings, Terminals another
   * product at its own host, Docs a page. The column draws each as a
   * row of its own under the quiet label Setup, right under the apps — nothing
   * waits behind a More — and the palette offers the same set, so this says
   * WHAT they are and each surface says only how it draws them. Written twice
   * they had already parted: Settings was in one list and not the other.
   *
   * ONE VERB PER ROW, and no href beside it. A row that carried both would be
   * two ways to reach one place, and the two would answer differently the day
   * one of them learned to close the sheet behind it.
   */
  const [devMode] = useDevMode();
  const showDesktopRail = !asked;
  const tools = useMemo(
    () => [
      // CUSTOMIZE is the one home of what an agent brings to a run — skills,
      // connectors, plugins, agents — in Dev (@hanzo/build). One row leads
      // there; a second list here would be the second copy that drifts.
      {
        id: "customize",
        label: t("Customize"),
        icon: Blocks,
        go: () => {
          navigate?.(site(app("-/customize")));
          dismiss();
        },
      },
      {
        id: "usage",
        label: t("Usage"),
        icon: Activity,
        go: () => showSettings("usage"),
      },
      {
        id: "docs",
        label: t("Docs"),
        icon: BookOpen,
        go: () => {
          navigate?.(site("/docs"));
          dismiss();
        },
      },
      {
        id: "settings",
        label: t("Settings"),
        icon: Settings,
        go: () => showSettings(FIRST),
      },
    ],
    [navigate, dismiss, showSettings, t],
  );

  /**
   * A SETTINGS ROW, PRESSED.
   *
   * A row that names a destination goes there and closes the list behind it; a
   * row that names a pane opens it and, on a phone, puts the drawer away —
   * the sheet covers the space the pane is about to fill.
   */
  const pick = (row: SettingsRow) => {
    if (!row.href) {
      showSettings(row.id);
      dismiss();
      return;
    }
    if (row.href.startsWith("http")) {
      window.open(row.href, "_blank", "noopener");
      return;
    }
    showSettings(null);
    navigate?.(row.href);
    dismiss();
  };

  /**
   * WHERE THE PALETTE CAN GO WITHOUT ASKING ANYONE.
   *
   * The apps this identity may open, and the surfaces above, as the palette's
   * Actions; this Settings and Customize stand in for the palette's own. The
   * lists that have to be read — conversations, projects, agents, skills — are
   * the palette's, which is why they are not here.
   */
  const onApex = apex(useHostname());
  const places = useMemo(
    () => [CHAT, ...PLACES].filter((place) => shows(place, tiers, hidden, onApex)),
    [tiers, hidden, onApex],
  );
  const doors: Action[] = useMemo(
    () => [
      // HOME LEADS, and the palette is the only way to it: it is off the rail
      // by design and no control anywhere else points at it, which left 400
      // lines of dashboard reading live data that nobody could reach.
      ...[HOME, CHAT, ...PLACES]
        .filter((place) => shows(place, tiers, hidden, onApex))
        .map((place) => ({
          // The LABEL, not the title: `title` is what a browser tab says, and
          // Home's is the brand — one row reading "Hanzo" among Chat, Dev and
          // Drive names the company rather than the app.
          id: place.id,
          label: t(place.label),
          icon: <place.icon size={16} aria-hidden />,
          run: () => navigate?.(place.route),
        })),
      ...tools.map((tool) => ({
        id: tool.id,
        label: tool.label,
        icon: <tool.icon size={16} aria-hidden />,
        run: tool.go,
      })),
    ],
    [tiers, hidden, onApex, tools, navigate, t],
  );

  // The org IS the workspace. Naming it twice is how the bar and the rail come
  // to disagree about which one you are standing in.
  const workspace = currentOrg?.displayName || currentOrg?.name || "Hanzo";
  const owner = currentOrgId ?? "";

  // The folder's rows and Setup's, narrowed by the column's filter like every other list.
  const products = CONSOLE_PRODUCTS.filter((prod) => matches(t(prod.label), filter));
  const more = tools.filter((tool) => matches(tool.label, filter));

  // The static export prerenders the signed-out shell, so the rail's identity
  // half stays quiet until React owns the page. `isLoading` alone is not enough:
  // during prerender it is already false and `user` is already null, which would
  // ship "Sign in" baked into HTML a signed-in reader then sees flash.
  const settled = hydrated && !isLoading;

  const { user: account } = useAccount();
  const { current: currentBrowserAccount } = useAccounts();
  const signedIn = isAuthenticated || Boolean(user) || Boolean(account) || hasSession();
  const free = useFree(signedIn);
  const logout = useSignOut();
  const face = account?.avatar ?? user?.avatar;
  // The account menu's reading of this host: who, in which organization, and how they leave.
  const who: Who = {
    api: api(),
    token: bearer,
    org: scoped(),
    person: {
      name: account?.name || user?.displayName || user?.name || user?.email || "",
      email: user?.email || "",
      avatar: typeof face === "string" && face.startsWith("https://") ? face : "",
    },
    signOut: () => void logout(),
  };


  const list = (
    // THE SIDEBAR IS A SHEET, and the rail underneath it is the desk. Its own
    // default is `$panel` with a hairline down its right side, which is the
    // wireframe look design's ladder exists to end: a raised surface that is
    // ALSO outlined is drawn twice, and a screen of those reads as one flat
    // field with lines ruled across it. Raise it and drop the line — the tint
    // step and the lit top edge say the same thing without the ruling.
    <Sidebar
      ref={side.ref}
      // A phone's sheet is never wider than 280, whatever the laptop kept.
      {...side.props}
      $md={{ width: "var(--span)" }}
      $max-md={{ width: "100%", maxW: 280 }}
      {...sheet(0)}
      // The kit draws the sidebar's edge on its right, a physical side, so the edge is
      // traded here: the left in a right-to-left language, where the sidebar stands at the right.
      bg="var(--side-fill, var(--background))"
      rounded="var(--pane-round)"
      borderWidth={1}
      borderColor="var(--pane-edge, var(--edge, var(--white-08)))"
      overflowX="hidden"
      position="relative"
    >
      <Gutter
        // The edge the sidebar is pinned to (Grip's, physical): its free edge is the other one.
        side={dir === "rtl" ? "right" : "left"}
        span={side.span}
        floor={FLOOR}
        ceil={CEIL}
        reset={SIDEBAR_WIDTH}
        onSpan={side.move}
        onKeep={side.keep}
        onShut={() => setAsked(false)}
        label={t("Resize sidebar")}
      />
      {/* Top workspace bar above already renders the mark, app switcher, and org switcher on desktop. */}
      <XStack data-slot="workspace-switcher" items="center" gap="$2" px="$2" pt="$2" pb="$1" minW={0} display="none" $max-md={{ display: "flex" }}>
        <Text
          render={
            <a
              href="/"
              onClick={(e) => {
                if (!navigate || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                navigate("/");
              }}
              aria-label={t("{brandName} home", { brandName: brand() })}
              title={t("Home")}
            />
          }
          data-slot="home"
          display="flex"
          items="center"
          justify="center"
          width={28}
          height={28}
          $touchable={{ width: 44, height: 44, minW: 44, minH: 44 }}
          color="inherit"
        >
          <HanzoMark size={18} />
        </Text>
        {settled && isAuthenticated ? (
          <XStack shrink={1} minW={0}>
            <TopOrgSelector />
          </XStack>
        ) : null}
      </XStack>
      {/* WHERE YOU CAN GO, as rows. The rail draws these as marks only while the
          sidebar is shut; open, they lead the sidebar the way claude.ai lists
          chats and code. */}
      {/* On a phone the tab bar below already lists the places. */}
      <YStack data-slot="places-list" px="$2" pt="$2" pb="$2" gap={1} $max-md={{ display: "none" }}>
        {places.filter((place) => matches(t(place.label), filter)).map((place) => (
          <SidebarItem
            key={place.id}
            gap="$2.5"
            minH={34}
            $touchable={{ minH: 44 }}
            $max-sm={{ minH: 44 }}
            bg={place.id === mode ? "$raised" : "transparent"}
            hoverStyle={{ bg: place.id === mode ? "$raised" : "$hover" }}
            icon={
              <XStack width={18} height={18} items="center" justify="center" shrink={0} opacity={place.id === mode ? 1 : 0.78}>
                <place.icon size={16} aria-hidden />
              </XStack>
            }
            active={place.id === mode}
            onPress={() => {
              navigate?.(place.route);
              onPick?.();
            }}
          >
            {t(place.label)}
          </SidebarItem>
        ))}
      </YStack>
      {/* SETUP, every row in view. It sat in a "More" folder at the foot of the
          list, under every conversation, where a first visit never found it. */}
      {more.length ? (
        <YStack data-slot="setup-list" px="$2" pb="$2">
          <SidebarSection label={t("Setup")} mt="$1">
            {more.map((tool) => (
              <SidebarItem
                key={tool.id}
                gap="$2.5"
                minH={32}
                $touchable={{ minH: 44 }}
                $max-sm={{ minH: 44 }}
                icon={
                  <XStack width={18} height={18} items="center" justify="center" shrink={0} opacity={0.78}>
                    <tool.icon size={15} aria-hidden />
                  </XStack>
                }
                onPress={tool.go}
              >
                {tool.label}
              </SidebarItem>
            ))}
          </SidebarSection>
        </YStack>
      ) : null}
      {/* The local filter stays at the top, where the list it narrows begins. */}
      <XStack px="$3" pb="$2">
        <XStack
          flex={1}
          minW={0}
          height={30}
          $touchable={{ minH: 44 }}
          items="center"
          gap="$2"
          px="$2"
          rounded="$2"
          borderWidth={1}
          borderColor="var(--border-strong)"
        >
          <XStack shrink={0} items="center" justify="center" pointerEvents="none" aria-hidden>
            <SearchIcon size={13} aria-hidden />
          </XStack>
          <Text
            render={
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setFilter("");
                }}
                // FILTER, not Search. Two controls that both said Search did two
                // different things: this one narrows the list beside you, and the
                // bar above opens the palette that finds anything anywhere.
                placeholder={t("Filter")}
                aria-label={t("Filter sidebar")}
              />
            }
            flex={1}
            minW={0}
            bg="transparent"
            borderWidth={0}
            outlineStyle="none"
            color="inherit"
            fontSize="$2"
          />
        </XStack>
      </XStack>

      {/* THE COLUMN HAS TWO LEVELS, and only one is drawn.

          The app's lists are the first; a chosen settings row makes the second stand
          in its place. A swap rather than an overlay: the pane a row opens fills
          the app, so a column still listing channels would name one place while
          the page showed another. The filter above and the account below belong
          to the column itself and stay through both. */}
      {settingsPane ? (
        <SidebarScroll>
          <SettingsList
            active={settingsPane}
            filter={filter}
            onPick={pick}
            onBack={() => showSettings(null)}
          />
        </SidebarScroll>
      ) : (
        <>
        <SidebarScroll>
          <>
            {/* WHAT THIS PLACE HOLDS. Chat lists everyone you can talk to —
                recent conversations, channels, people, agents — so a person or
                an agent is one press away; every other place lists its own
                things: runs, projects, channels. */}
            {settled ? (
              <ShellIndex mode={mode} owner={owner} filter={filter} onPick={onPick} navigate={navigate} />
            ) : null}

              {/* A folder narrows with the column: while filtering it opens on its
                  matches, and one with none is not drawn at all. */}
              {devMode && products.length ? (
              <SidebarFolder name={t("Cloud & Platform")} open={filter ? true : undefined}>
                {products.map((prod) => (
                  <SidebarItem
                    key={prod.id}
                    icon={<prod.icon size={13} aria-hidden />}
                    onPress={() => window.open(prod.href, "_blank", "noopener")}
                  >
                    {t(prod.label)}
                  </SidebarItem>
                ))}
              </SidebarFolder>
              ) : null}

          </>
        </SidebarScroll>
        </>
      )}

      {/* THE FOOT BELONGS TO THE CREDENTIAL, NOT TO THE USERINFO RESPONSE.
          It was gated on `user`, which is the PROFILE — so a reader holding a
          live session whose userinfo had not come back (or had failed) lost the
          whole foot: no invite, no billing, and no account row at all. Holding
          a token is what makes somebody signed in; what they are called arrives
          after, and `Account` already says "You" until it does. */}
      {settled && onApex ? <Leave href={signedIn ? ENTRY : WORKSPACE}>{t("Workspace")}</Leave> : null}
      {settled ? (
        signedIn ? (
          <>
            {free ? (
              <SidebarItem
                gap="$2.5"
                minH={34}
                $touchable={{ minH: 44 }}
                $max-sm={{ minH: 44 }}
                icon={<Sparkles size={15} aria-hidden color="var(--foreground)" />}
                onPress={() => {
                  window.location.assign(payUrl("/cart", { returnUrl: window.location.href }));
                  dismiss();
                }}
              >
                {t("Upgrade plan")}
              </SidebarItem>
            ) : null}
            <SidebarItem
              gap="$2.5"
              minH={34}
              $touchable={{ minH: 44 }}
              $max-sm={{ minH: 44 }}
              icon={<UserPlus size={15} aria-hidden />}
              onPress={() => window.open(invite(), "_blank", "noopener")}
            >
              {t("Invite teammates")}
            </SidebarItem>
            <SidebarItem
              gap="$2.5"
              minH={34}
              $touchable={{ minH: 44 }}
              $max-sm={{ minH: 44 }}
              icon={<Share2 size={15} aria-hidden />}
              onPress={() => {
                navigate?.(site("/referral"));
                dismiss();
              }}
            >
              {t("Share Hanzo")}
            </SidebarItem>
            <XStack items="center" justify="space-between" gap="$2" px="$2" py="$2" borderTopWidth={1} borderColor="$edge">
              <ShellProfileHover
                name={who.person.name || who.person.email || t("You")}
                email={who.person.email}
                avatar={who.person.avatar}
                orgId={owner || scoped() || ""}
                signedIn={signedIn}
                onSettings={() => showSettings(FIRST)}
                onSignOut={() => void logout()}
              >
                <XStack
                  render={<button type="button" />}
                  data-slot="shell-profile"
                  aria-label={t("Account: {name}", { name: who.person.name || who.person.email || t("You") })}
                  onClick={() => {
                    rememberSettingsReturn();
                    showSettings(FIRST);
                  }}
                  items="center"
                  gap="$2.5"
                  flex={1}
                  minW={0}
                  minH={40}
                  $touchable={{ minH: 44 }}
                  $max-sm={{ minH: 44 }}
                  px="$1.5"
                  py="$1"
                  rounded="$3"
                  borderWidth={0}
                  bg="transparent"
                  hoverStyle={{ bg: "$hover" }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
                  cursor="pointer"
                >
                  <Face
                    src={who.person.avatar}
                    name={who.person.name || who.person.email || "You"}
                    size={26}
                    person
                  />
                  <Text fontSize="$2" fontWeight="500" color="$ink" numberOfLines={1} flex={1} minW={0} text="start">
                    {who.person.name || who.person.email || t("You")}
                  </Text>
                </XStack>
              </ShellProfileHover>
            </XStack>
          </>
        ) : null
      ) : null}
    </Sidebar>
  );

  const activeAppId = onApex ? (mode === "dev" ? "dev" : "chat") : "team";
  const activeAppTitle = onApex ? (mode === "dev" ? "Hanzo Dev" : "Hanzo Chat") : "Hanzo Team";
  const launchBusinessApp = (item: BusinessAppItem) => {
    if (typeof window === "undefined") return;
    try {
      const target = new URL(item.href, window.location.origin);
      if (target.origin === window.location.origin) {
        navigate?.(target.pathname + target.search);
        return;
      }
      const activeOrg = currentOrgId || scoped() || "";
      if (activeOrg) target.searchParams.set("org", activeOrg);
      const sub =
        currentBrowserAccount?.sub ||
        (user as { sub?: string; id?: string } | null)?.sub ||
        (user as { id?: string } | null)?.id ||
        "";
      const isConsoleSibling =
        target.hostname.startsWith("crm.") ||
        target.hostname.startsWith("console.") ||
        target.hostname.startsWith("platform.") ||
        target.hostname.startsWith("marketing.") ||
        target.hostname.startsWith("ads.") ||
        target.hostname.startsWith("social.");
      if (isConsoleSibling && sub) {
        const fresh = new URL("/auth/fresh", target.origin);
        fresh.searchParams.set("next", target.pathname + target.search);
        fresh.searchParams.set("who", sub);
        window.location.assign(fresh.toString());
        return;
      }
      window.location.assign(target.toString());
    } catch {
      window.location.assign(item.href);
    }
  };
  const appMenuItems: NonNullable<DropdownMenuProps["items"]> = [
    { type: "label", key: "suite", label: t("Hanzo apps") },
    ...BUSINESS_APPS.map((item) => ({
      key: item.id,
      label: item.label,
      description: item.description,
      selected: item.id === activeAppId,
      onSelect: () => launchBusinessApp(item),
    })),
  ];
  const orgList =
    orgState.organizations && orgState.organizations.length > 0
      ? orgState.organizations
      : [{ name: currentOrgId || scoped() || "hanzo", displayName: workspace }];
  const orgMenuItems: NonNullable<DropdownMenuProps["items"]> = [
    { type: "label", key: "orgs", label: t("Switch organization") },
    ...orgList.map((o) => ({
      key: o.name,
      label: o.displayName || o.name,
      selected: o.name === (currentOrgId || scoped() || "hanzo"),
      onSelect: () => {
        if (o.name === (currentOrgId || scoped())) return;
        choose(o.name);
        window.location.reload();
      },
    })),
  ];

  return (
    <YStack width="100%" height="100dvh" overflow="hidden" bg="$background" position="relative">
      <SkipLink />
    {/* THE SHELL IS A GRID: the rail down the left, the bar across the top, and
        under it the list, the pane and the side, each placed by its area. On a
        phone the grid turns — bar, pane, and the rail along the bottom as the tab
        bar — and the list is a sheet between them. The rail's column stays from a
        tablet up, its organizations at the top as a team chat draws them; an open
        sidebar lists the places itself, so then the rail keeps only the orgs. */}
    <YStack
      data-slot="workspace"
      data-hydrated={settled ? "true" : undefined}
      data-sidebar={asked ? "open" : "shut"}
      display="grid"
      gridTemplateColumns={showDesktopRail ? `${RAIL}px auto minmax(0, 1fr) auto` : "0px auto minmax(0, 1fr) auto"}
      gridTemplateRows={`${SHELL_BAR}px minmax(0, 1fr)`}
      gridTemplateAreas={'"bar bar bar bar" "rail list pane side"'}
      $max-md={{
        gridTemplateColumns: "minmax(0, 1fr)",
        gridTemplateRows: `${SHELL_BAR}px minmax(0, 1fr) ${TABS_HEIGHT}`,
        gridTemplateAreas: '"bar" "pane" "rail"',
      }}
      position="relative"
      width="100%"
      flex={1}
      minH={0}
      overflow="hidden"
      bg="var(--pane-floor, var(--background))"
      backgroundImage="var(--pane-ground)"
    >
      <Rail
        mode={mode}
        places={places}
        open={asked}
        hiddenOnDesktop={!showDesktopRail}
        team={onApex ? (signedIn ? ENTRY : WORKSPACE) : undefined}
        navigate={navigate}
        onMore={() => setFinding(true)}
        avatarSlot={
          settled && signedIn ? (
            <ShellProfileHover
              name={who.person.name || who.person.email || t("You")}
              email={who.person.email}
              avatar={who.person.avatar}
              orgId={owner || scoped() || ""}
              signedIn={signedIn}
              onSettings={() => {
                setAsked(true);
                showSettings(FIRST);
              }}
              onSignOut={() => void logout()}
            >
              <XStack
                render={<button type="button" />}
                data-slot="rail-profile"
                aria-label={t("Account: {name}", { name: who.person.name || who.person.email || t("You") })}
                onClick={() => {
                  rememberSettingsReturn();
                  setAsked(true);
                  showSettings(FIRST);
                }}
                width={40}
                height={40}
                $touchable={{ minW: 44, minH: 44 }}
                $max-sm={{ minW: 44, minH: 44 }}
                rounded="$10"
                borderWidth={0}
                bg="transparent"
                items="center"
                justify="center"
                hoverStyle={{ bg: "$hover" }}
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
                cursor="pointer"
              >
                <Face
                  src={who.person.avatar}
                  name={who.person.name || who.person.email || "You"}
                  size={28}
                  person
                />
              </XStack>
            </ShellProfileHover>
          ) : null
        }
      />
        <XStack
          render="header"
          gridArea="bar"
          data-slot="bar"
          data-testid="hanzo-business-header"
          data-tauri-drag-region="deep"
          onMouseDown={dragWindow}
          onDoubleClick={toggleWindowMaximize}
          height={SHELL_BAR}
          px="$2.5"
          gap="$2"
          items="center"
          justify="space-between"
          borderBottomWidth={1}
          borderColor="$borderColor"
          bg="$background"
          shrink={0}
          minW={0}
          overflow="hidden"
        >
          {/* Left: sidebar toggle, history, app switcher, organization switcher */}
          <XStack items="center" gap="$1" minW={0} shrink={1} data-tauri-drag-region="false" data-no-drag="true">
            <SidebarIconButton
              {...TAP}
              label={t(shown ? "Close sidebar" : "Open sidebar")}
              onPress={toggle}
              onMouseEnter={() => setPeeking(true)}
            >
              <PanelLeft size={16} aria-hidden data-i18n-mirror="" />
            </SidebarIconButton>
            {back || forward ? (
              <XStack display="none" $md={{ display: "flex" }} items="center" gap="$1" shrink={0}>
                <SidebarIconButton {...TAP} label={t("Back")} onPress={() => back?.()}>
                  <ArrowLeft size={16} aria-hidden data-i18n-mirror="" />
                </SidebarIconButton>
                <SidebarIconButton {...TAP} label={t("Forward")} onPress={() => forward?.()}>
                  <ArrowRight size={16} aria-hidden data-i18n-mirror="" />
                </SidebarIconButton>
              </XStack>
            ) : null}

            <DropdownMenu
              placement="bottom-start"
              minWidth={280}
              items={appMenuItems}
              trigger={
                <XStack
                  render={<button type="button" />}
                  data-testid="business-app-switcher-trigger"
                  aria-label={t("{app} — switch application", { app: activeAppTitle })}
                  items="center"
                  justify="center"
                  gap="$1"
                  px="$2"
                  minH={32}
                  $touchable={{ minH: 44, minW: 44 }}
                  $max-sm={{ minH: 44, minW: 44 }}
                  rounded="$3"
                  borderWidth={0}
                  cursor="pointer"
                  bg="transparent"
                  hoverStyle={{ bg: "$hover" }}
                  focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
                  shrink={0}
                >
                  <HanzoMark size={18} />
                  <ChevronDown size={13} color="var(--muted-foreground)" aria-hidden />
                </XStack>
              }
            />

            {settled && signedIn ? (
              <XStack display="none" $sm={{ display: "flex" }} minW={0} shrink={1}>
                <DropdownMenu
                  placement="bottom-start"
                  minWidth={240}
                  items={orgMenuItems}
                  trigger={
                    <XStack
                      render={<button type="button" />}
                      data-testid="business-org-subtitle-trigger"
                      aria-label={t("Organization: {workspace}", { workspace })}
                      items="center"
                      gap="$1.5"
                      px="$2"
                      minH={32}
                      $touchable={{ minH: 44 }}
                      $max-sm={{ minH: 44 }}
                      maxW={200}
                      minW={0}
                      rounded="$3"
                      borderWidth={0}
                      cursor="pointer"
                      bg="transparent"
                      hoverStyle={{ bg: "$hover" }}
                      focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
                    >
                      <Building2 size={14} color="var(--muted-foreground)" aria-hidden />
                      <Text fontSize="$2" fontWeight="600" color="$ink" numberOfLines={1} flex={1} minW={0}>
                        {workspace}
                      </Text>
                      <ChevronDown size={12} color="var(--muted-foreground)" aria-hidden />
                    </XStack>
                  }
                />
              </XStack>
            ) : null}
          </XStack>

          {/* Center: command search */}
          <YStack flex={1} minW={0} maxW={420} items="center" justify="center" px="$1" data-tauri-drag-region="">
            <Box
              render={<button type="button" />}
              data-tauri-drag-region="false"
              data-no-drag="true"
              onClick={() => setFinding(true)}
              display="flex"
              flexDirection="row"
              data-slot="find"
              aria-label={t("Search {workspace}", { workspace })}
              items="center"
              gap="$2"
              width="100%"
              height={CONTROL}
              px="$2.5"
              rounded="$2"
              borderWidth={1}
              borderColor="var(--border-strong)"
              bg="transparent"
              hoverStyle={{ bg: "$hover" }}
              focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
              cursor="pointer"
              $max-md={{
                width: 44,
                minW: 44,
                minH: 44,
                height: 44,
                px: 0,
                justify: "center",
                borderWidth: 0,
                rounded: "$3",
              }}
            >
              <SearchIcon size={14} aria-hidden color="var(--soft, var(--muted-foreground))" />
              <Text fontSize="$1" color="$soft" numberOfLines={1} $max-md={{ display: "none" }}>
                {t("Search {workspace}", { workspace })}
              </Text>
              <Shortcut keys={["Mod", "K"]} marginInlineStart="auto" data-i18n-ltr="" $max-md={{ display: "none" }} />
            </Box>
          </YStack>

          {/* Right: sign in / upgrade / side toggles / window controls (profile lives solely in sidebar foot & folded rail) */}
          <XStack shrink={0} minW={0} justify="flex-end" items="center" gap="$1.5" data-tauri-drag-region="false" data-no-drag="true">
            {settled && !signedIn ? (
              <Box
                {...TAP}
                render={<button type="button" />}
                onClick={() => enter(LOGIN)}
                display="flex"
                items="center"
                justify="center"
                borderWidth={0}
                bg="transparent"
                cursor="pointer"
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
              >
                <XStack
                  items="center"
                  justify="center"
                  height={CONTROL}
                  px="$2.5"
                  rounded="$2"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  hoverStyle={{ bg: "$hover" }}
                >
                  <Text fontSize="$1" fontWeight="600" color="$ink">
                    {t("Sign in")}
                  </Text>
                </XStack>
              </Box>
            ) : null}

            {settled && signedIn && free ? (
              <Box
                {...TAP}
                render={<button type="button" />}
                onClick={() => window.location.assign(payUrl("/cart", { returnUrl: window.location.href }))}
                display="flex"
                items="center"
                justify="center"
                borderWidth={0}
                bg="transparent"
                cursor="pointer"
                aria-label={t("Upgrade")}
                data-slot="bar-upgrade"
                focusVisibleStyle={{ outlineWidth: 2, outlineStyle: "solid", outlineColor: "var(--ring)" }}
              >
                <XStack
                  items="center"
                  justify="center"
                  height={CONTROL}
                  px="$2.5"
                  rounded="$2"
                  borderWidth={1}
                  borderColor="var(--border-strong)"
                  gap="$1.5"
                  hoverStyle={{ bg: "$hover" }}
                >
                  <Sparkles size={13} aria-hidden color="var(--foreground)" />
                  <Text fontSize="$1" fontWeight="600" color="$ink">
                    {t("Upgrade")}
                  </Text>
                </XStack>
              </Box>
            ) : null}

            <XStack display="none" $lg={{ display: "flex" }} items="center" gap="$1">
              <SidebarIconButton
                {...TAP}
                label={t(aside === "roster" ? "Hide directory & roster" : "Show directory & roster")}
                onPress={() => showAside(aside === "roster" ? null : "roster")}
              >
                <Users size={16} aria-hidden />
              </SidebarIconButton>
              <SidebarIconButton
                {...TAP}
                label={t(aside === "tasks" ? "Close side panel" : "Open side panel")}
                onPress={() => showAside(aside === "tasks" ? null : "tasks")}
              >
                <PanelRight size={16} aria-hidden data-i18n-mirror="" />
              </SidebarIconButton>
            </XStack>

            <WindowControls />
          </XStack>
        </XStack>
      {/* THE PAGE UNDER A SHEET THAT LIFTED — a phone only; on a laptop the
          list is a column and dims nothing. */}
      {shown ? (
        <Box
          render={<button type="button" />}
          aria-label={t("Close sidebar")}
          onClick={dismiss}
          {...scrim}
          borderWidth={0}
          data-slot="scrim"
          position="absolute"
          t={SHELL_BAR}
          r={0}
          b={TABS_HEIGHT}
          l={0}
          z="var(--z-scrim)"
          $md={{ display: "none" }}
        />
      ) : null}
      {/* ONE list column, in the grid when asked for and laid over the pane
          while the reader only peeks. */}
      {shown ? (
        <XStack
          data-slot="list"
          gridArea="list"
          position={asked ? "relative" : "absolute"}
          // Peeking, it stands past the rail, which is at the start edge.
          {...(asked ? {} : { top: SHELL_BAR, bottom: 0, insetInlineStart: RAIL })}
          // A phone's list is a sheet between the bar and the tab bar, keeping the scrim tappable beside it.
          $max-md={{ position: "fixed", t: SHELL_BAR, b: TABS_HEIGHT, insetInlineStart: 0, width: 280, maxW: "85vw" }}
          z="var(--z-drawer)"
          bg="$background"
          onMouseEnter={() => setPeeking(true)}
          onMouseLeave={() => {
            if (!asked) setPeeking(false);
          }}
        >
          {list}
        </XStack>
      ) : null}
        {/* A CHOSEN SETTINGS ROW IS WHAT THE PANE SHOWS, and the app is put
            away while it does. Not drawn over it: a pane that covered the app
            would be the takeover this replaced, and an app left mounted under
            it would go on running its lists for a reader who is reading
            something else. What the workspace is holding — which thread, which
            run — lives in `open.ts`, above every component, so coming back
            opens the same work. */}
        <Split swap={settingsPane ? <Suspense fallback={null}><SettingsPane id={settingsPane} /></Suspense> : undefined}>{children}</Split>

        {finding ? (
          <Search
            actions={doors}
            onClose={found}
            // A chat opens in this workspace's Chat, the palette having picked it; the rest is the app's.
            go={(to) => navigate?.(to.startsWith(TALK) ? chat() : site(to))}
          />
        ) : null}
        {listing ? <Shortcuts onClose={() => setListing(false)} /> : null}

    </YStack>
    </YStack>
  );
}
