/**
 * The apps and models in beta: every Hanzo app or model that exists or is
 * announced and that the Hanzo app does not offer everyone yet, once, for every
 * list that names them —
 * the app's Betas list (Betas.tsx) and hanzo.ai/beta's.
 *
 * Covers the complete HIP-1418 99-app catalog beta roster (all 89 beta apps),
 * plus platform, security (including Cyber Alpha), creative model, and research
 * model previews.
 *
 * Each is a principal switch on the cloud, `beta.<id>` (hanzoai/cloud
 * apps/flags/betas.go carries the same ids), decided per caller: a SuperAdmin
 * grants one to a person from their CRM record, or an admitted beta member
 * unlocks it progressively via POST /v1/marketing/beta/unlock. `opens` is the
 * one predicate a caller asks of that answer.
 *
 * `href` is where the app opens once granted: its own host, or its page on the
 * developer platform. An app with none is not built yet as an app; asking for
 * or unlocking it records your priority and enables it as soon as it ships.
 *
 * Only what no one has today: nothing hanzo.ai or platform.hanzo.ai already
 * offers every user is listed here, so no switch hides anything a person has.
 *
 * A `line` is authored English, written through phrase() and drawn through `t`;
 * a `name` is the app's name and is never translated.
 */

import { phrase } from '@hanzo/i18n'
import { CHANGED } from './optin'
import { home, named, orgs, superAdmin } from './session'

export {
  BETA_APP_IDS,
  CATALOG_99,
  CATALOG_BY_ID,
  CATALOG_LIVE_ALIASES,
  CATALOG_SUITE_HEADING,
  CATALOG_SUITES,
  LIVE_APP_IDS,
  SUITE_OBJECTIVES,
  catalogAlias,
  catalogApp,
  catalogAppForRoute,
  catalogLaunchUrl,
  type CatalogApp,
  type CatalogStatus,
  type CatalogSuite,
  type CatalogTier,
} from './catalog99'

export const GROUPS = [
  'Intelligence',
  'Office',
  'Personal',
  'Design & Photo',
  'Film & Music',
  'Business',
  'Data',
  'Agents',
  'Build & run',
  'Security',
  'Science & Eng',
  'Creative',
  'Models',
] as const

export type Group = (typeof GROUPS)[number]

/** A group's heading as the list draws it: authored English, drawn through `t`. */
export const HEADING: Record<Group, string> = {
  Intelligence: phrase('Intelligence'),
  Office: phrase('Office'),
  Personal: phrase('Personal'),
  'Design & Photo': phrase('Design & Photography'),
  'Film & Music': phrase('Film & Music'),
  Business: phrase('Business'),
  Data: phrase('Data'),
  Agents: phrase('Agents'),
  'Build & run': phrase('Build & run'),
  Security: phrase('Security'),
  'Science & Eng': phrase('Science & Engineering'),
  Creative: phrase('Creative'),
  Models: phrase('Models'),
}

/**
 * How an app draws inside the Hanzo app, at /apps/<id>: its own live host in a
 * frame (`href`, with `?embed=1`), so a deploy of the standalone app reaches
 * hanzo.ai with no release here. A row may later name a module the app exports
 * instead (`mount`); nothing reads it yet.
 */
export type Embed = 'frame' | { mount: string }

export interface Beta {
  /** Stable, lowercase, one word: the switch is `beta.<id>`. */
  id: string
  name: string
  /** What it is, in one line: authored English, drawn through `t`. */
  line: string
  group: Group
  /** Where it opens once granted; absent while it is not built as an app. */
  href?: string
  /** Drawn inside the app as well, once granted (lib/hosted). */
  embed?: Embed
  /** HIP specification identifier when part of the HIP-1418 99-app catalog. */
  hip?: string
  /** Canonical hanzo.ai product page URL. */
  siteUrl?: string
}

/** The developer platform, where a module in beta opens at its own address for anyone who has it. */
const PLATFORM = 'https://platform.hanzo.ai'
/** The Next.js App Router console, where live cloud/ERP/company/search/models modules run. */
const CONSOLE = 'https://console.hanzo.ai'
const SITE = 'https://hanzo.ai'

export const BETAS: readonly Beta[] = [
  // Intelligence (HIP-1418)
  { id: 'agents', name: 'Agents', line: phrase('Multi-agent orchestration studio with tools, memory, and delegation'), group: 'Intelligence', hip: 'HIP-1210', siteUrl: `${SITE}/agents` },
  { id: 'models', name: 'Models', line: phrase('Model playground, benchmarks, fine-tuning, and routing across 400+ models'), group: 'Intelligence', href: `${CONSOLE}/models`, hip: 'HIP-1422', siteUrl: `${SITE}/models` },
  { id: 'memory', name: 'Memory', line: phrase('Persistent personal and organizational memory graph shared across all Hanzo apps'), group: 'Intelligence', hip: 'HIP-0526', siteUrl: `${SITE}/memory` },
  { id: 'knowledge', name: 'Knowledge', line: phrase('Citation-backed knowledge base, wiki, and RAG corpus workspace'), group: 'Intelligence', hip: 'HIP-1260', siteUrl: `${SITE}/knowledge` },
  { id: 'voice', name: 'Voice', line: phrase('Real-time duplex voice assistant, speech synthesis, and live conversation'), group: 'Intelligence', hip: 'HIP-1420', siteUrl: `${SITE}/voice` },
  { id: 'translate', name: 'Translate', line: phrase('Document, live speech, and application translation across 100+ languages'), group: 'Intelligence', hip: 'HIP-0516', siteUrl: `${SITE}/translate` },

  // Office (HIP-1418)
  { id: 'docs', name: 'Docs', line: phrase('Collaborative AI-native document editor with live co-authoring and citations'), group: 'Office', hip: 'HIP-1421', siteUrl: `${SITE}/docs` },
  { id: 'sheets', name: 'Sheets', line: phrase('Intelligent spreadsheet with formulas, pivot analysis, Python/SQL cells, and data links'), group: 'Office', hip: 'HIP-1422', siteUrl: `${SITE}/sheets` },
  { id: 'slides', name: 'Slides', line: phrase('AI presentation designer with deck generation, themes, and presenter mode'), group: 'Office', hip: 'HIP-1423', siteUrl: `${SITE}/slides` },
  { id: 'pdf', name: 'PDF', line: phrase('PDF viewer, editor, annotator, form filler, OCR, and redaction studio'), group: 'Office', hip: 'HIP-1424', siteUrl: `${SITE}/pdf` },
  { id: 'notes', name: 'Notes', line: phrase('Local-first personal and team notes with bidirectional links and Markdown'), group: 'Office', hip: 'HIP-1425', siteUrl: `${SITE}/notes` },
  { id: 'whiteboard', name: 'Whiteboard', line: phrase('Infinite collaborative canvas for diagrams, mind maps, and workshops'), group: 'Office', hip: 'HIP-1426', siteUrl: `${SITE}/whiteboard` },
  { id: 'forms', name: 'Forms', line: phrase('Surveys, intake forms, quizzes, and structured data collection'), group: 'Office', hip: 'HIP-1427', siteUrl: `${SITE}/forms` },
  { id: 'publish', name: 'Publish', line: phrase('Desktop publishing and page layout for books, magazines, and brochures'), group: 'Office', hip: 'HIP-1428', siteUrl: `${SITE}/publish` },
  { id: 'reader', name: 'Reader', line: phrase('Distraction-free reader for articles, RSS feeds, newsletters, and papers'), group: 'Office', hip: 'HIP-1429', siteUrl: `${SITE}/reader` },

  // Personal (HIP-1418)
  { id: 'mail', name: 'Mail', line: phrase('Private AI-assisted email client with triage, drafting, and threading'), group: 'Personal', href: '/mail', hip: 'HIP-1430', siteUrl: `${SITE}/mail` },
  { id: 'calendar', name: 'Calendar', line: phrase('Smart calendar with natural-language scheduling and availability links'), group: 'Personal', href: '/cal', hip: 'HIP-1431', siteUrl: `${SITE}/calendar` },
  { id: 'contacts', name: 'Contacts', line: phrase('Unified address book with relationship context synced across personal and business'), group: 'Personal', href: '/contacts', hip: 'HIP-1432', siteUrl: `${SITE}/contacts` },
  { id: 'drive', name: 'Drive', line: phrase('Encrypted cloud file storage, sync, and team sharing across all devices'), group: 'Personal', href: '/drive', hip: 'HIP-1337', siteUrl: `${SITE}/drive` },
  { id: 'browser', name: 'Browser', line: phrase('Agent-native web browser with built-in AI assistant and privacy controls'), group: 'Personal', hip: 'HIP-1417', siteUrl: `${SITE}/browser` },
  { id: 'passwords', name: 'Passwords', line: phrase('End-to-end encrypted password, passkey, and personal secret vault'), group: 'Personal', hip: 'HIP-1433', siteUrl: `${SITE}/passwords` },
  { id: 'journal', name: 'Journal', line: phrase('Private daily journal, reflection, and habit tracker stored locally'), group: 'Personal', hip: 'HIP-1434', siteUrl: `${SITE}/journal` },
  { id: 'budget', name: 'Budget', line: phrase('Personal budgeting, spending insights, and net-worth tracker'), group: 'Personal', hip: 'HIP-1435', siteUrl: `${SITE}/budget` },

  // Design & Photography (HIP-1418)
  { id: 'image', name: 'Image', line: phrase('Raster image editor with layers, masks, retouching, and generative fill'), group: 'Design & Photo', hip: 'HIP-1407', siteUrl: `${SITE}/image` },
  { id: 'photo', name: 'Photo', line: phrase('Non-destructive RAW photo library, color grading, and management'), group: 'Design & Photo', hip: 'HIP-1436', siteUrl: `${SITE}/photo` },
  { id: 'vector', name: 'Vector', line: phrase('Precision vector illustration, SVG authoring, and icon design'), group: 'Design & Photo', hip: 'HIP-1437', siteUrl: `${SITE}/vector` },
  { id: 'draw', name: 'Draw', line: phrase('Digital painting, brush engine, and illustration studio'), group: 'Design & Photo', hip: 'HIP-1438', siteUrl: `${SITE}/draw` },
  { id: 'brand', name: 'Brand', line: phrase('Brand kit manager for logos, color tokens, typography, and guidelines'), group: 'Design & Photo', hip: 'HIP-1439', siteUrl: `${SITE}/brand` },
  { id: 'fonts', name: 'Fonts', line: phrase('Typeface browser, font pairing, variable font inspector, and subsetting'), group: 'Design & Photo', hip: 'HIP-1440', siteUrl: `${SITE}/fonts` },
  { id: 'assets', name: 'Assets', line: phrase('Digital asset management with semantic search and automatic tagging'), group: 'Design & Photo', hip: 'HIP-1441', siteUrl: `${SITE}/assets` },

  // Film & Music (HIP-1418)
  { id: 'film', name: 'Film', line: phrase('Non-linear multi-track video editor with timeline, color, and AI assembly'), group: 'Film & Music', hip: 'HIP-1408', siteUrl: `${SITE}/film` },
  { id: 'effects', name: 'Effects', line: phrase('Motion graphics, compositing, VFX, and programmatic animation studio'), group: 'Film & Music', hip: 'HIP-1409', siteUrl: `${SITE}/effects` },
  { id: 'clips', name: 'Clips', line: phrase('Fast short-form video cutter, auto-captions, and social reframing'), group: 'Film & Music', hip: 'HIP-1410', siteUrl: `${SITE}/clips` },
  { id: 'sound', name: 'Sound', line: phrase('Digital audio workstation for multitrack recording, MIDI, mixing, and mastering'), group: 'Film & Music', hip: 'HIP-1411', siteUrl: `${SITE}/sound` },
  { id: 'dj', name: 'DJ', line: phrase('Live mixing decks, beatmatching, stem separation, and performance effects'), group: 'Film & Music', hip: 'HIP-1412', siteUrl: `${SITE}/dj` },
  { id: 'animate', name: 'Animate', line: phrase('2D keyframe, frame-by-frame, and character rigging animation studio'), group: 'Film & Music', hip: 'HIP-1442', siteUrl: `${SITE}/animate` },
  { id: 'podcast', name: 'Podcast', line: phrase('Podcast recording, text-based editing, mastering, and distribution'), group: 'Film & Music', hip: 'HIP-1443', siteUrl: `${SITE}/podcast` },
  { id: 'stream', name: 'Stream', line: phrase('Live streaming, screen capture, scene switching, and studio broadcasting'), group: 'Film & Music', hip: 'HIP-1444', siteUrl: `${SITE}/stream` },
  { id: 'transcribe', name: 'Transcribe', line: phrase('Fast audio/video transcription, diarization, subtitles, and dubbing'), group: 'Film & Music', hip: 'HIP-1445', siteUrl: `${SITE}/transcribe` },

  // Business (existing + HIP-1418 Sales, Commerce, Ops & Finance)
  { id: 'crm', name: 'CRM', line: phrase('Companies, contacts and deals, per org'), group: 'Business', href: 'https://crm.hanzo.ai/', embed: 'frame', hip: 'HIP-1120', siteUrl: `${SITE}/crm` },
  { id: 'erp', name: 'ERP', line: phrase('Items, sales, purchasing, accounting and HR'), group: 'Business', href: `${CONSOLE}/erp`, hip: 'HIP-1506', siteUrl: `${SITE}/erp` },
  { id: 'commerce', name: 'Commerce', line: phrase('Catalog, cart, checkout and orders'), group: 'Business', href: 'https://commerce-admin.hanzo.ai/admin/', embed: 'frame', hip: 'HIP-1220', siteUrl: `${SITE}/commerce` },
  { id: 'pos', name: 'POS', line: phrase('Point-of-sale checkout, receipts, and inventory sync for physical retail'), group: 'Business', hip: 'HIP-1454', siteUrl: `${SITE}/pos` },
  { id: 'books', name: 'Books', line: phrase('Chart of accounts, ledger and bank reconciliation'), group: 'Business' },
  { id: 'accounting', name: 'Accounting', line: phrase('Double-entry bookkeeping, general ledger, invoicing, and tax reports'), group: 'Business', hip: 'HIP-1001', siteUrl: `${SITE}/accounting` },
  { id: 'finance', name: 'Finance', line: phrase('One ledger for your money operations'), group: 'Business', href: 'https://finance.hanzo.ai', hip: 'HIP-1461', siteUrl: `${SITE}/finance` },
  { id: 'billing', name: 'Billing', line: phrase('Subscription, metered usage, and invoice billing for your customers'), group: 'Business', href: '/billing', hip: 'HIP-1462', siteUrl: `${SITE}/billing` },
  { id: 'payments', name: 'Payments', line: phrase('Payment acceptance, payouts, and reconciliation across fiat and crypto'), group: 'Business', hip: 'HIP-0018', siteUrl: `${SITE}/payments` },
  { id: 'treasury', name: 'Treasury & Ledger', line: phrase('Reserves, payouts and a double-entry journal'), group: 'Business', hip: 'HIP-1221', siteUrl: `${SITE}/treasury` },
  { id: 'supply', name: 'Supply', line: phrase('Inventory, warehouses, fulfillment, and supplier management'), group: 'Business', hip: 'HIP-1464', siteUrl: `${SITE}/supply` },
  { id: 'dataroom', name: 'Data Room', line: phrase('Share documents and see who opened them'), group: 'Business', href: 'https://dataroom.hanzo.ai' },
  { id: 'sign', name: 'eSign', line: phrase('Send a PDF, get it signed, keep the record'), group: 'Business', href: 'https://esign.hanzo.ai', hip: 'HIP-1125', siteUrl: `${SITE}/sign` },
  { id: 'company', name: 'Company', line: phrase('Formation, documents and filings'), group: 'Business', href: `${CONSOLE}/company`, hip: 'HIP-1497', siteUrl: `${SITE}/company` },
  { id: 'projects', name: 'Projects', line: phrase('Issue tracking, sprints, roadmaps, and milestone delivery'), group: 'Business', hip: 'HIP-1457', siteUrl: `${SITE}/projects` },
  { id: 'hr', name: 'HR', line: phrase('People directory, onboarding, time off, and payroll coordination'), group: 'Business', hip: 'HIP-1458', siteUrl: `${SITE}/hr` },
  { id: 'recruit', name: 'Recruit', line: phrase('Applicant tracking, candidate pipelines, and interview scorecards'), group: 'Business', hip: 'HIP-1459', siteUrl: `${SITE}/recruit` },
  { id: 'legal', name: 'Legal', line: phrase('Contract templates, redlining, compliance tracking, and legal review'), group: 'Business', hip: 'HIP-1135', siteUrl: `${SITE}/legal` },
  { id: 'captable', name: 'CapTable', line: phrase('Equity management, SAFEs, option pools, and 409A tracking'), group: 'Business', hip: 'HIP-1111', siteUrl: `${SITE}/captable` },
  { id: 'fundraise', name: 'Fundraise', line: phrase('Investor CRM, secure data rooms, deck analytics, and round closing'), group: 'Business', hip: 'HIP-1460', siteUrl: `${SITE}/fundraise` },
  { id: 'cms', name: 'CMS', line: phrase('Pages, posts, media and navigation'), group: 'Business', href: 'https://cms.hanzo.ai/admin', embed: 'frame' },
  { id: 'helpdesk', name: 'Help Center', line: phrase('Tickets, teams and SLAs'), group: 'Business', href: 'https://hanzo.help' },
  { id: 'support', name: 'Support', line: phrase('Omnichannel helpdesk, ticketing, live chat, and AI resolution'), group: 'Business', hip: 'HIP-1131', siteUrl: `${SITE}/support` },
  { id: 'booking', name: 'Booking', line: phrase('Appointment scheduling, reservations, and resource booking'), group: 'Business', hip: 'HIP-1455', siteUrl: `${SITE}/booking` },
  { id: 'sales', name: 'Sales', line: phrase('Quotes, proposals, CPQ, deal rooms, and revenue forecasting'), group: 'Business', hip: 'HIP-1456', siteUrl: `${SITE}/sales` },
  { id: 'marketing', name: 'Marketing', line: phrase('Campaigns, audiences and email sequences'), group: 'Business', href: 'https://marketing.hanzo.ai', hip: 'HIP-1136', siteUrl: `${SITE}/marketing` },
  { id: 'campaigns', name: 'Campaigns', line: phrase('Email, SMS, and drip marketing campaigns with attribution'), group: 'Business', hip: 'HIP-1110', siteUrl: `${SITE}/campaigns` },
  { id: 'ads', name: 'Ads', line: phrase('Paid campaigns, launched and paused in one place'), group: 'Business', href: 'https://ads.hanzo.ai' },
  { id: 'social', name: 'Social', line: phrase('Schedule posts across your social accounts'), group: 'Business', href: 'https://social.hanzo.ai', hip: 'HIP-1153', siteUrl: `${SITE}/social` },
  { id: 'tel', name: 'Telecom', line: phrase('Phone numbers, calls and messages'), group: 'Business', href: `${PLATFORM}/tel` },
  { id: 'risk', name: 'Risk', line: phrase('AML monitoring and fraud on one engine'), group: 'Business', href: 'https://aml.hanzo.ai' },
  { id: 'idv', name: 'Identity Verification', line: phrase('KYC, KYB and AML vendors behind one interface'), group: 'Business' },

  // Data (existing + HIP-1418)
  { id: 'base', name: 'Base', line: phrase('Data, users, files and live updates per org'), group: 'Data', href: 'https://base.hanzo.ai' },
  { id: 'analytics', name: 'Analytics', line: phrase('Privacy-first product analytics'), group: 'Data', href: 'https://analytics.hanzo.ai', embed: 'frame' },
  { id: 'insights', name: 'Insights', line: phrase('Funnels, session replay, flags and experiments'), group: 'Data', href: 'https://insights.hanzo.ai', embed: 'frame', hip: 'HIP-1405', siteUrl: `${SITE}/insights` },
  { id: 'data', name: 'Data', line: phrase('Data warehouse, ETL pipelines, SQL workspace, and semantic metrics'), group: 'Data', hip: 'HIP-1465', siteUrl: `${SITE}/data` },
  { id: 'search', name: 'Search', line: phrase('Keyword and meaning in one query'), group: 'Data', href: `${CONSOLE}/search`, hip: 'HIP-1424', siteUrl: `${SITE}/search` },
  { id: 'world', name: 'World', line: phrase('A live map of every model and AI workload'), group: 'Data', href: 'https://world.hanzo.ai' },
  { id: 'crawl', name: 'Crawl', line: phrase('Turn a website into clean Markdown'), group: 'Data', href: `${PLATFORM}/crawl` },
  { id: 'notebook', name: 'Notebook', line: phrase('Shared live Python, R and SQL notebooks connected to Hanzo Science agents'), group: 'Data', href: '/science?view=notebook', hip: 'HIP-1450', siteUrl: `${SITE}/notebook` },
  { id: 'workspace', name: 'Google Workspace', line: phrase('Drive, Docs, Sheets, Gmail and Calendar for the assistant, read and write'), group: 'Data' },

  // Agents & Automation (existing + HIP-1418)
  { id: 'science', name: 'Science', line: phrase('Research, discovery, experimentation and autonomous evolution'), group: 'Agents', href: '/science', hip: 'HIP-1403', siteUrl: `${SITE}/science` },
  { id: 'operative', name: 'Operative', line: phrase('A desktop in a container, driven by a model'), group: 'Agents' },
  { id: 'tasks', name: 'Tasks', line: phrase('Durable execution for long-running work'), group: 'Agents', href: '/board', hip: 'HIP-1160', siteUrl: `${SITE}/tasks` },
  { id: 'auto', name: 'Auto', line: phrase('Event-driven automation rules connecting apps, webhooks, and schedules'), group: 'Agents', hip: 'HIP-1063', siteUrl: `${SITE}/auto` },
  { id: 'jobs', name: 'Jobs', line: phrase('Durable background job queues, cron schedules, and retry workflows'), group: 'Agents', hip: 'HIP-1062', siteUrl: `${SITE}/jobs` },
  { id: 'integrations', name: 'Integrations', line: phrase('Unified connector directory for OAuth, MCP servers, and third-party APIs'), group: 'Agents', hip: 'HIP-1250', siteUrl: `${SITE}/integrations` },
  { id: 'mods', name: 'Mods', line: phrase('User-programmable app extensions, scripts, and safe UI modifications'), group: 'Agents', hip: 'HIP-0528', siteUrl: `${SITE}/mods` },
  { id: 'builder', name: 'Builder', line: phrase('Visual internal tool and micro-app builder backed by Hanzo data'), group: 'Agents', hip: 'HIP-1451', siteUrl: `${SITE}/builder` },
  { id: 'monitor', name: 'Monitor', line: phrase('Uptime checks, logs, traces, metrics, and alert routing'), group: 'Agents', hip: 'HIP-1240', siteUrl: `${SITE}/monitor` },
  { id: 'approvals', name: 'Approvals', line: phrase('Human-in-the-loop review queues for agent actions, spend, and releases'), group: 'Agents', href: '/approvals', hip: 'HIP-1452', siteUrl: `${SITE}/approvals` },
  { id: 'scheduler', name: 'Scheduler', line: phrase('Autonomous recurring agent schedules and timed workflows'), group: 'Agents', hip: 'HIP-1453', siteUrl: `${SITE}/scheduler` },

  // Build & run (existing + HIP-1418 Development)
  { id: 'editor', name: 'Editor', line: phrase('Fast native code editor with LSP, AI inline edits, and multi-file diffs'), group: 'Build & run', hip: 'HIP-1446', siteUrl: `${SITE}/editor` },
  { id: 'git', name: 'Git', line: phrase('Git hosting, pull requests, code review, issues, and CI pipelines'), group: 'Build & run', hip: 'HIP-1232', siteUrl: `${SITE}/git` },
  { id: 'api', name: 'API', line: phrase('HTTP, GraphQL, gRPC, and MCP client, mock server, and schema tester'), group: 'Build & run', hip: 'HIP-1448', siteUrl: `${SITE}/api` },
  { id: 'database', name: 'Database', line: phrase('Visual SQL, document, and vector database explorer and query runner'), group: 'Build & run', hip: 'HIP-1449', siteUrl: `${SITE}/database` },
  { id: 'deploy', name: 'Deploy', line: phrase('One-click app, container, and static site deployments with preview URLs'), group: 'Build & run', hip: 'HIP-1122', siteUrl: `${SITE}/deploy` },
  { id: 'cloud', name: 'Cloud', line: phrase('Compute, GPU, storage, networking, and managed infrastructure console'), group: 'Build & run', href: CONSOLE, hip: 'HIP-1230', siteUrl: `${SITE}/cloud` },
  { id: 'functions', name: 'Functions', line: phrase('Serverless functions, no servers to run'), group: 'Build & run', href: `${PLATFORM}/functions` },
  { id: 'visor', name: 'Visor', line: phrase('Provision and watch VMs and bare metal'), group: 'Build & run', href: 'https://visor.hanzo.ai' },
  { id: 'edge', name: 'Edge', line: phrase('Compute close to your users'), group: 'Build & run', href: `${PLATFORM}/edge` },
  { id: 'registry', name: 'Registry', line: phrase('A container registry signed in with Hanzo'), group: 'Build & run', href: `${PLATFORM}/registry` },
  { id: 'ci', name: 'CI', line: phrase('From source to a signed image'), group: 'Build & run', href: 'https://ci.hanzo.ai' },

  // Security (existing + Cyber)
  { id: 'kms', name: 'KMS', line: phrase('Secrets held per org, never in code'), group: 'Security', href: 'https://kms.hanzo.ai' },
  { id: 'guard', name: 'Guard', line: phrase('Stops prompt injection and leaks in model calls'), group: 'Security' },
  { id: 'sentinel', name: 'Sentinel', line: phrase('Errors and slow requests, caught early'), group: 'Security', href: 'https://sentry.hanzo.ai' },
  { id: 'authz', name: 'Authz', line: phrase('Fine-grained authorization, Zanzibar style'), group: 'Security', href: `${PLATFORM}/authz` },
  { id: 'hsm', name: 'HSM', line: phrase('Hardware-backed keys across cloud KMSs'), group: 'Security', href: `${PLATFORM}/hsm` },
  { id: 'cyber', name: 'Cyber', line: phrase('Autonomous cyber operations, verbatim proof verification, and Kai risk governance (Alpha)'), group: 'Security', href: '/cyber' },

  // Science & Engineering (HIP-1418)
  { id: 'train', name: 'Train', line: phrase('Fine-tuning, LoRA, RL, and distributed model training studio'), group: 'Science & Eng', hip: 'HIP-1333', siteUrl: `${SITE}/train` },
  { id: 'eval', name: 'Eval', line: phrase('Automated model, prompt, and agent evaluation benchmarks'), group: 'Science & Eng', hip: 'HIP-0129', siteUrl: `${SITE}/eval` },
  { id: '3d', name: '3D', line: phrase('3D modeling, sculpting, shaders, and real-time scene rendering'), group: 'Science & Eng', hip: 'HIP-1466', siteUrl: `${SITE}/3d` },
  { id: 'cad', name: 'CAD', line: phrase('Parametric 2D/3D mechanical and architectural CAD modeling'), group: 'Science & Eng', hip: 'HIP-1467', siteUrl: `${SITE}/cad` },
  { id: 'games', name: 'Games', line: phrase('2D/3D game editor, physics sandbox, and AI asset pipeline'), group: 'Science & Eng', hip: 'HIP-1468', siteUrl: `${SITE}/games` },
  { id: 'simulate', name: 'Simulate', line: phrase('Physics, circuit, systems, and multi-agent simulation studio'), group: 'Science & Eng', hip: 'HIP-1469', siteUrl: `${SITE}/simulate` },
  { id: 'maps', name: 'Maps', line: phrase('Interactive GIS, geospatial analysis, and custom map styling'), group: 'Science & Eng', hip: 'HIP-1470', siteUrl: `${SITE}/maps` },

  // Creative models (exact 6 creative models)
  { id: 'koma', name: 'Koma', line: phrase('Cinematic video with character continuity and shot-level control'), group: 'Creative' },
  { id: 'iro', name: 'Iro', line: phrase('High-fidelity images, creative direction and consistent visual assets'), group: 'Creative' },
  { id: 'mori', name: 'Mori', line: phrase('3D assets, materials, environments and spatially consistent scenes'), group: 'Creative' },
  { id: 'oto', name: 'Oto', line: phrase('Sound effects and Foley for film and games'), group: 'Creative' },
  { id: 'koe', name: 'Koe', line: phrase('Directable speech, character performances and dubbing'), group: 'Creative' },
  { id: 'uta', name: 'Uta', line: phrase('Soundtracks, original songs and cue-driven scoring'), group: 'Creative' },

  // Models
  { id: 'zen7', name: 'Zen 7', line: phrase('Zen 7 35B-A3B open-weight frontier model (Apache-2.0)'), group: 'Models' },
]

/** The switch of one app in beta. */
export const key = (id: string): string => `beta.${id}`

/**
 * THE predicate: whether a reader may open the app `id`. `flags` is what
 * GET /v1/flag/platform answered for them; `sudo` is a SuperAdmin (who sees every
 * app) or a page served off a developer's own machine. Nothing else opens one.
 */
export const opens = (id: string, flags: Record<string, boolean>, sudo: boolean, local = false): boolean => {
  const override = getAdminBetaFlag(id)
  if (override !== null) return override
  const all = getAdminBetaAll()
  if (all === 'on') return true
  if (all === 'off') return false
  if (flags?.[key(id)] === true) return true
  if (local) return true
  if ((id === 'science' || id === 'notebook') && hanzoAdmin()) return true
  // Studio (Design) and Flow are primary apps open to every signed-in reader, not beta-gated.
  return Boolean(sudo || hanzoAdmin())
}

const ADMIN_BETA_ALL_KEY = 'hz_beta_admin_all'
const ADMIN_BETA_FLAG_PREFIX = 'hz_beta_admin_flag_'
const HANZO_ADMIN_ORGS = new Set(['admin', 'hanzo', 'hanzoai', 'hanzo-inc', 'hanzo-apps', 'platform'])

export function hanzoAdmin(): boolean {
  if (typeof window === 'undefined') return false
  if (superAdmin()) return true
  const h = home()
  if (h && HANZO_ADMIN_ORGS.has(h.toLowerCase())) return true
  for (const o of orgs()) {
    if (HANZO_ADMIN_ORGS.has(o.toLowerCase())) return true
  }
  const email = (named()?.email ?? '').trim().toLowerCase()
  if (email.endsWith('@hanzo.ai') || email.endsWith('@hanzo.team') || email.endsWith('@hanzo.inc')) return true
  return false
}

export function getAdminBetaAll(): 'on' | 'off' | null {
  if (typeof window === 'undefined') return null
  try {
    const v = window.localStorage.getItem(ADMIN_BETA_ALL_KEY)
    return v === 'on' || v === 'off' ? v : null
  } catch {
    return null
  }
}

export function setAdminBetaAll(val: 'on' | 'off' | null): void {
  if (typeof window === 'undefined') return
  try {
    if (val === null) window.localStorage.removeItem(ADMIN_BETA_ALL_KEY)
    else window.localStorage.setItem(ADMIN_BETA_ALL_KEY, val)
    for (const b of BETAS) {
      window.localStorage.removeItem(`${ADMIN_BETA_FLAG_PREFIX}${b.id}`)
    }
    window.dispatchEvent(new CustomEvent(CHANGED))
  } catch {}
}

export function getAdminBetaFlag(id: string): boolean | null {
  if (typeof window === 'undefined') return null
  try {
    const v = window.localStorage.getItem(`${ADMIN_BETA_FLAG_PREFIX}${id}`)
    return v === '1' ? true : v === '0' ? false : null
  } catch {
    return null
  }
}

export function setAdminBetaFlag(id: string, enabled: boolean | null): void {
  if (typeof window === 'undefined') return
  try {
    if (enabled === null) window.localStorage.removeItem(`${ADMIN_BETA_FLAG_PREFIX}${id}`)
    else window.localStorage.setItem(`${ADMIN_BETA_FLAG_PREFIX}${id}`, enabled ? '1' : '0')
    window.dispatchEvent(new CustomEvent(CHANGED))
  } catch {}
}
