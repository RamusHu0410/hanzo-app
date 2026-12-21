/**
 * Canonical Hanzo App Catalog (HIP-1418, synced from hanzoai/hips/app-catalog.json).
 *
 * Every first-party Hanzo application carries its canonical slug,
 * suite, HIP identifier, upstream/source repositories, license, URLs
 * (hanzo.app/<id>, hanzo.ai/<id>, GitHub issue), honest live/beta
 * status, tier, and research & development objectives.
 *
 * Live apps open their real workspace directly (including canonical aliases
 * such as /bot -> /bots, /terminal -> /tabs, /research -> /science, /zoo -> /science/models).
 * Beta apps open through the progressive unlock program at /beta or their hosted preview
 * once unlocked.
 */

import { phrase } from '@hanzo/i18n'

export const CATALOG_SUITES = [
  'Intelligence',
  'Office',
  'Personal',
  'Design & Photography',
  'Film & Music',
  'Development',
  'Automation',
  'Sales & Commerce',
  'Business Operations',
  'Finance & Analytics',
  'Science & Engineering',
] as const

export type CatalogSuite = (typeof CATALOG_SUITES)[number]
export type CatalogStatus = 'live' | 'beta'
export type CatalogTier = 'free' | 'founders'

export const CATALOG_SUITE_HEADING: Record<CatalogSuite, string> = {
  Intelligence: phrase('Intelligence'),
  Office: phrase('Office'),
  Personal: phrase('Personal'),
  'Design & Photography': phrase('Design & Photography'),
  'Film & Music': phrase('Film & Music'),
  Development: phrase('Development'),
  Automation: phrase('Automation'),
  'Sales & Commerce': phrase('Sales & Commerce'),
  'Business Operations': phrase('Business Operations'),
  'Finance & Analytics': phrase('Finance & Analytics'),
  'Science & Engineering': phrase('Science & Engineering'),
}

export const SUITE_OBJECTIVES: Readonly<Record<CatalogSuite, readonly string[]>> = {
  Intelligence: [
    phrase('Benchmark multi-model reasoning quality, latency, and grounding against the HIP specification.'),
    phrase('Eliminate hallucinated citations and tighten tool-sandbox safety boundaries.'),
    phrase('Improve local-first and hybrid routing parity between hanzod and Hanzo Cloud.'),
  ],
  Office: [
    phrase('Validate lossless document round-trips, layout fidelity, and offline CRDT collaboration.'),
    phrase('Reduce cold-start and large-document render latency on desktop and web.'),
    phrase('Keep AI drafting and structured edits inspectable, reversible, and privacy-preserving.'),
  ],
  Personal: [
    phrase('Preserve local-first ownership, end-to-end encryption, and fast cross-device sync.'),
    phrase('Improve keyboard-first triage, search recall, and accessibility across mobile and desktop.'),
    phrase('Eliminate silent background telemetry while maintaining seamless Hanzo IAM session continuity.'),
  ],
  'Design & Photography': [
    phrase('Advance GPU-accelerated canvas fidelity, color accuracy, and non-destructive history.'),
    phrase('Verify clean vector/raster/A2UI interchange and design-token conformance.'),
    phrase('Reduce frame drops on complex multi-layer compositions across WebGPU and native targets.'),
  ],
  'Film & Music': [
    phrase('Improve timeline scrubbing determinism, audio/video sync, and real-time playback stability.'),
    phrase('Advance non-destructive stem, compositing, and codec pipelines with verifiable output.'),
    phrase('Keep creative model generation opt-in, controllable, and attributable to source assets.'),
  ],
  Development: [
    phrase('Tighten LSP responsiveness, deterministic builds, and verifiable sandbox execution.'),
    phrase('Improve end-to-end PR, diff, debugging, and deployment ergonomics across local and cloud.'),
    phrase('Ensure zero secret leakage and reproducible provenance for every generated artifact.'),
  ],
  Automation: [
    phrase('Guarantee idempotent execution, explicit human-in-the-loop approvals, and durable retries.'),
    phrase('Provide inspectable run graphs, bounded spend ceilings, and auditable policy enforcement.'),
    phrase('Keep connector OAuth and MCP tool scopes strictly least-privilege.'),
  ],
  'Sales & Commerce': [
    phrase('Ensure org-isolated Hanzo Base persistence, audit trails, and transactional correctness.'),
    phrase('Streamline multi-channel attribution, customer resolution, and checkout reliability.'),
    phrase('Prevent fabricated pipeline states and surface real-time verifiable order and CRM events.'),
  ],
  'Business Operations': [
    phrase('Maintain cryptographic audit trails, org role separation, and compliance accuracy.'),
    phrase('Streamline cross-team workflows from onboarding and contracts to governance records.'),
    phrase('Keep sensitive HR, legal, and equity data strictly scoped to authorized organization members.'),
  ],
  'Finance & Analytics': [
    phrase('Enforce double-entry ledger invariants, deterministic reconciliation, and zero rounding drift.'),
    phrase('Deliver low-latency Arrow/SQL queries and trustworthy product metrics with clear provenance.'),
    phrase('Preserve strict tenant isolation and verifiable billing, payout, and treasury controls.'),
  ],
  'Science & Engineering': [
    phrase('Require reproducible runs, cryptographic artifact digests, and strict epistemic verdicts.'),
    phrase('Separate proven benchmark wins from inconclusive leads and preserve negative findings.'),
    phrase('Support opt-in sandboxed experimentation across local hanzod hardware and cloud fleets.'),
  ],
}

export interface CatalogApp {
  /** Canonical catalog ordinal (HIP-1418). */
  number: number
  /** Canonical lowercase slug matching hanzoai/hips/app-catalog.json. */
  id: string
  /** Display name (untranslated brand name). */
  name: string
  /** Product suite. */
  suite: CatalogSuite
  /** Normative HIP specification identifier. */
  hip: string
  /** Canonical HIP documentation URL. */
  hipUrl: string
  /** Concise one-line description written through phrase() and drawn via t(). */
  summary: string
  /** Honest availability: live workspace today vs progressive beta program. */
  status: CatalogStatus
  /** Canonical app route inside hanzo.app: `/<id>`. */
  route: string
  /** Real workspace route when live (may alias e.g. /bot -> /bots, or external https://hanzo.team). */
  workspaceRoute?: string
  /** Upstream or Hanzo source repositories from app-catalog.json. */
  source: readonly string[]
  /** License identifier from app-catalog.json. */
  license: string
  /** Canonical app URL: `https://hanzo.app/<id>`. */
  appUrl: string
  /** Canonical marketing/docs URL: `https://hanzo.ai/<id>`. */
  siteUrl: string
  /** Canonical tracking issue: `https://github.com/hanzo-inc/app/issues/<588 + number>`. */
  issueUrl: string
  /** Included free today or part of the Founders Edition ($99) / beta unlock catalog. */
  tier: CatalogTier
  /** Research & Development objectives for Co-Scientist & Evolution views. */
  objectives: readonly string[]
}

type CatalogSeed = readonly [
  number: number,
  id: string,
  name: string,
  suite: CatalogSuite,
  hip: string,
  summary: string,
  status: CatalogStatus,
  source: readonly string[],
  license: string,
  workspaceRoute?: string,
]

const ISSUE_BASE = 588

const SEEDS: readonly CatalogSeed[] = [
  // Intelligence
  [1, 'chat', 'Hanzo Chat', 'Intelligence', 'HIP-1419', phrase('Multi-model AI chat workspace with persistent threads, artifacts, and tool execution.'), 'live', ['hanzoai/chat', 'hanzoai/engine'], 'review; MIT', '/chat'],
  [2, 'bot', 'Hanzo Bot', 'Intelligence', 'HIP-1107', phrase('Autonomous AI teammates with dedicated wallets, messaging channels, and scoped permissions.'), 'live', ['hanzoai/bot'], 'Apache-2.0', '/bots'],
  [3, 'agents', 'Hanzo Agents', 'Intelligence', 'HIP-1210', phrase('Define, orchestrate, and supervise multi-agent swarms with typed tool policies.'), 'beta', ['hanzoai/gen'], 'MIT'],
  [4, 'models', 'Hanzo Models', 'Intelligence', 'HIP-1211', phrase('Unified local and hosted model hub for discovering, running, and benchmarking weights.'), 'beta', ['hanzoai/engine', 'huggingface/candle'], 'MIT; Apache-2.0'],
  [5, 'memory', 'Hanzo Memory', 'Intelligence', 'HIP-0526', phrase('Semantic long-term memory with local-first sync and scoped recall across apps.'), 'beta', ['hanzoai/memory', 'loro-dev/loro'], 'internal; MIT'],
  [6, 'search', 'Hanzo Search', 'Intelligence', 'HIP-1147', phrase('Hybrid full-text and vector search across workspaces, documents, and code.'), 'beta', ['quickwit-oss/tantivy'], 'MIT'],
  [7, 'knowledge', 'Hanzo Knowledge', 'Intelligence', 'HIP-1260', phrase('Structured org wiki and RAG knowledge bases with live collaborative editing.'), 'beta', ['loro-dev/loro', 'hanzoai/base'], 'MIT; review'],
  [8, 'voice', 'Hanzo Voice', 'Intelligence', 'HIP-1420', phrase('Real-time bidirectional speech interface with low-latency synthesis and transcription.'), 'beta', ['hanzoai/voice', 'RustAudio/cpal'], 'review; Apache-2.0'],
  [9, 'translate', 'Hanzo Translate', 'Intelligence', 'HIP-0516', phrase('Context-aware neural translation across documents, interfaces, and live conversations.'), 'beta', ['hanzoai/engine'], 'MIT engine; model license review'],

  // Office
  [10, 'docs', 'Hanzo Docs', 'Office', 'HIP-1421', phrase('Collaborative rich-text document editor with native OOXML import and export.'), 'beta', ['openooxml/betteroffice'], 'Apache-2.0'],
  [11, 'sheets', 'Hanzo Sheets', 'Office', 'HIP-1422', phrase('High-performance spreadsheet engine with formula recalculation and AI data analysis.'), 'beta', ['openooxml/betteroffice', 'ironcalc/IronCalc'], 'Apache-2.0'],
  [12, 'slides', 'Hanzo Slides', 'Office', 'HIP-1423', phrase('Presentation authoring and deck generation with shared design tokens and themes.'), 'beta', ['openooxml/betteroffice'], 'Apache-2.0'],
  [13, 'pdf', 'Hanzo PDF', 'Office', 'HIP-1424', phrase('Native PDF viewer, annotator, form filler, and cryptographic document bundler.'), 'beta', ['storytold/pdfcraft', 'LaurenzV/hayro'], 'Apache-2.0'],
  [14, 'notes', 'Hanzo Notes', 'Office', 'HIP-1425', phrase('Local-first CRDT notes for rapid capture, backlinks, and offline synchronization.'), 'beta', ['loro-dev/loro'], 'MIT'],
  [15, 'whiteboard', 'Hanzo Whiteboard', 'Office', 'HIP-1426', phrase('Infinite collaborative canvas for diagrams, sticky notes, and visual brainstorming.'), 'beta', ['GraphiteEditor/Graphite', 'linebender/vello'], 'Apache-2.0'],
  [16, 'forms', 'Hanzo Forms', 'Office', 'HIP-1427', phrase('Interactive form and survey builder connected to workspace tables and workflows.'), 'beta', ['hanzoai/app', 'hanzoai/ui'], 'Apache-2.0; MIT'],
  [17, 'publish', 'Hanzo Publish', 'Office', 'HIP-1428', phrase('Typesetting and publication studio for books, papers, and print-ready layouts.'), 'beta', ['typst/typst', 'storytold/designcraft'], 'Apache-2.0'],
  [18, 'reader', 'Hanzo Reader', 'Office', 'HIP-1429', phrase('Distraction-free reader for PDFs, papers, ebooks, and annotated research libraries.'), 'beta', ['LaurenzV/hayro', 'storytold/pdfcraft'], 'Apache-2.0'],

  // Personal
  [19, 'mail', 'Hanzo Mail', 'Personal', 'HIP-1430', phrase('End-to-end encrypted email client with AI triage, threads, and org routing.'), 'beta', ['hanzoai/mail'], 'MIT'],
  [20, 'calendar', 'Hanzo Calendar', 'Personal', 'HIP-1431', phrase('Scheduling calendar with availability links, team calendars, and automated reminders.'), 'beta', ['hanzoai/calendar'], 'MIT'],
  [21, 'contacts', 'Hanzo Contacts', 'Personal', 'HIP-1432', phrase('Unified directory for people, organizations, and agent profiles across workspaces.'), 'beta', ['hanzoai/base', 'hanzoai/ui'], 'review; MIT'],
  [22, 'tasks', 'Hanzo Tasks', 'Personal', 'HIP-1160', phrase('Personal and team task lists linked to durable workflows and issue boards.'), 'beta', ['hanzoai/tasks', 'hanzoai/base'], 'MIT; review'],
  [23, 'drive', 'Hanzo Drive', 'Personal', 'HIP-1337', phrase('Encrypted virtual filesystem and cloud drive with versioning and granular sharing.'), 'beta', ['hanzoai/vfs', 'hanzoai/s3'], 'review; Apache-2.0'],
  [24, 'browser', 'Hanzo Browser', 'Personal', 'HIP-1417', phrase('AI-native browser shell with isolated profiles, privacy controls, and agent automation.'), 'beta', ['hanzoai/app'], 'Apache-2.0 shell; browser license review'],
  [25, 'passwords', 'Hanzo Passwords', 'Personal', 'HIP-1433', phrase('Zero-knowledge credential and passkey vault backed by org KMS policies.'), 'beta', ['hanzoai/kms', 'hanzoai/app'], 'MIT; Apache-2.0'],
  [26, 'journal', 'Hanzo Journal', 'Personal', 'HIP-1434', phrase('Private encrypted daily journal with structured prompts and local-first storage.'), 'beta', ['loro-dev/loro'], 'MIT'],
  [27, 'budget', 'Hanzo Budget', 'Personal', 'HIP-1435', phrase('Personal and household budgeting with automated categorization and cash-flow projections.'), 'beta', ['ironcalc/IronCalc', 'pola-rs/polars'], 'Apache-2.0; MIT'],

  // Design & Photography
  [28, 'studio', 'Hanzo Studio', 'Design & Photography', 'HIP-0506', phrase('Multi-modal creative studio for video, audio, 3D, and AI-directed production.'), 'live', ['hanzoai/flow'], 'MIT; shared creative runtime', '/studio'],
  [29, 'design', 'Hanzo Design', 'Design & Photography', 'HIP-1416', phrase('AI-native 2D interface and vector design canvas with live component systems.'), 'live', ['storytold/designcraft', 'GraphiteEditor/Graphite'], 'Apache-2.0', '/design'],
  [30, 'image', 'Hanzo Image', 'Design & Photography', 'HIP-1407', phrase('Non-destructive raster image editor with layer compositing and generative tools.'), 'beta', ['storytold/photocraft'], 'Apache-2.0'],
  [31, 'photo', 'Hanzo Photo', 'Design & Photography', 'HIP-1436', phrase('RAW photo library, color grading, and non-destructive developing suite.'), 'beta', ['storytold/lightcraft'], 'Apache-2.0'],
  [32, 'vector', 'Hanzo Vector', 'Design & Photography', 'HIP-1437', phrase('Precision vector illustration studio with parametric paths and SVG pipelines.'), 'beta', ['storytold/vectorcraft', 'GraphiteEditor/Graphite'], 'Apache-2.0'],
  [33, 'draw', 'Hanzo Draw', 'Design & Photography', 'HIP-1438', phrase('GPU-accelerated digital painting and sketching canvas with responsive brush engines.'), 'beta', ['linebender/vello', 'image-rs/image'], 'Apache-2.0'],
  [34, 'brand', 'Hanzo Brand', 'Design & Photography', 'HIP-1439', phrase('Centralized brand kit manager for logos, typography, color systems, and guidelines.'), 'beta', ['storytold/designcraft', 'storytold/vectorcraft'], 'Apache-2.0'],
  [35, 'fonts', 'Hanzo Fonts', 'Design & Photography', 'HIP-1440', phrase('Font library, variable typography inspector, and glyph authoring utility.'), 'beta', ['harfbuzz/ttf-parser', 'linebender/kurbo'], 'Apache-2.0'],
  [36, 'assets', 'Hanzo Assets', 'Design & Photography', 'HIP-1441', phrase('Searchable digital asset management for creative media, textures, and templates.'), 'beta', ['hanzoai/s3', 'quickwit-oss/tantivy'], 'Apache-2.0; MIT'],

  // Film & Music
  [37, 'film', 'Hanzo Film', 'Film & Music', 'HIP-1408', phrase('Non-linear video editor with GPU timeline playback and AI-assisted cuts.'), 'beta', ['storytold/filmcraft'], 'Apache-2.0'],
  [38, 'effects', 'Hanzo Effects', 'Film & Music', 'HIP-1409', phrase('Node-based motion graphics, compositing, and visual effects workstation.'), 'beta', ['storytold/effectcraft'], 'Apache-2.0'],
  [39, 'clips', 'Hanzo Clips', 'Film & Music', 'HIP-1410', phrase('Fast short-form video cutter, captioner, and social aspect-ratio publisher.'), 'beta', ['1mrnewton/cutlass'], 'Apache-2.0'],
  [40, 'sound', 'Hanzo Sound', 'Film & Music', 'HIP-1411', phrase('Digital audio workstation for multitrack recording, mixing, and mastering.'), 'beta', ['storytold/soundcraft'], 'Apache-2.0'],
  [41, 'dj', 'Hanzo DJ', 'Film & Music', 'HIP-1412', phrase('Live stem mixing, beatmatching, and performance deck controller.'), 'beta', ['storytold/soundcraft', 'RustAudio/cpal'], 'Apache-2.0'],
  [42, 'animate', 'Hanzo Animate', 'Film & Music', 'HIP-1442', phrase('2D and 3D keyframe animation studio with rigging and procedural timelines.'), 'beta', ['storytold/effectcraft', 'bevyengine/bevy'], 'Apache-2.0'],
  [43, 'podcast', 'Hanzo Podcast', 'Film & Music', 'HIP-1443', phrase('Multitrack podcast recording, cleanup, chaptering, and distribution studio.'), 'beta', ['storytold/soundcraft', 'storytold/filmcraft'], 'Apache-2.0'],
  [44, 'stream', 'Hanzo Stream', 'Film & Music', 'HIP-1444', phrase('Low-latency live broadcast composer with scene switching and hardware encoding.'), 'beta', ['storytold/filmcraft', 'storytold/soundcraft', 'gfx-rs/wgpu'], 'Apache-2.0'],
  [45, 'transcribe', 'Hanzo Transcribe', 'Film & Music', 'HIP-1445', phrase('Local and cloud speech-to-text workstation with speaker diarization and subtitles.'), 'beta', ['hanzoai/engine', 'huggingface/candle'], 'MIT; Apache-2.0; model review'],

  // Development
  [46, 'dev', 'Hanzo Dev', 'Development', 'HIP-1330', phrase('Autonomous coding environment with cloud builders, sandboxes, and git integration.'), 'live', ['hanzoai/dev'], 'MIT', '/dev'],
  [47, 'editor', 'Hanzo Editor', 'Development', 'HIP-1446', phrase('Native high-speed code editor with LSP diagnostics and local-first editing.'), 'beta', ['lapce/lapce'], 'Apache-2.0'],
  [48, 'terminal', 'Hanzo Terminal', 'Development', 'HIP-1447', phrase('GPU-accelerated tiled terminal workspaces across linked machines and sandboxes.'), 'live', ['alacritty/alacritty', 'nushell/nushell'], 'Apache-2.0; MIT', '/tabs'],
  [49, 'git', 'Hanzo Git', 'Development', 'HIP-1232', phrase('Self-hosted git repository forge with code review, branches, and signed commits.'), 'beta', ['GitoxideLabs/gitoxide', 'hanzoai/git'], 'Apache-2.0; internal MIT'],
  [50, 'api', 'Hanzo API', 'Development', 'HIP-1448', phrase('Interactive HTTP, gRPC, and GraphQL client for testing and documenting endpoints.'), 'beta', ['hanzoai/app'], 'Apache-2.0'],
  [51, 'database', 'Hanzo Database', 'Development', 'HIP-1449', phrase('Visual SQL and DataFusion workbench for querying, browsing, and migrating schemas.'), 'beta', ['apache/datafusion', 'hanzoai/base'], 'Apache-2.0; review'],
  [52, 'notebook', 'Hanzo Notebook', 'Development', 'HIP-1450', phrase('Reactive computational notebooks for Python, SQL, and Arrow data exploration.'), 'beta', ['pola-rs/polars', 'apache/arrow-rs'], 'MIT; Apache-2.0'],
  [53, 'deploy', 'Hanzo Deploy', 'Development', 'HIP-1122', phrase('GitOps deployment console for previews, rollbacks, and multi-region releases.'), 'beta', ['hanzoai/visor', 'hanzoai/platform'], 'Apache-2.0; review'],
  [54, 'cloud', 'Hanzo Cloud', 'Development', 'HIP-1230', phrase('Container, VM, and GPU infrastructure control plane for Hanzo Cloud.'), 'beta', ['hanzoai/cloud'], 'review'],

  // Automation
  [55, 'flow', 'Hanzo Flow', 'Automation', 'HIP-1064', phrase('Visual agentic workflow canvas for chaining models, tools, and event triggers.'), 'live', ['hanzoai/flow'], 'MIT', '/flow'],
  [56, 'auto', 'Hanzo Auto', 'Automation', 'HIP-1063', phrase('Autonomous background flows that monitor triggers and execute recurring work.'), 'beta', ['hanzoai/auto', 'hanzoai/tasks'], 'internal; MIT'],
  [57, 'jobs', 'Hanzo Jobs', 'Automation', 'HIP-1062', phrase('Durable distributed job runner with retries, replayable histories, and queues.'), 'beta', ['hanzoai/tasks'], 'MIT'],
  [58, 'integrations', 'Hanzo Integrations', 'Automation', 'HIP-1250', phrase('Connection registry for OAuth apps, webhooks, MCP servers, and API credentials.'), 'beta', ['hanzoai/integrations'], 'review'],
  [59, 'mods', 'Hanzo Mods', 'Automation', 'HIP-0528', phrase('Sandboxed WebAssembly app extension and theme studio for customizing Hanzo OS.'), 'beta', ['hanzoai/app', 'bytecodealliance/wasmtime'], 'Apache-2.0'],
  [60, 'builder', 'Hanzo Builder', 'Automation', 'HIP-1451', phrase('Visual full-stack application builder powered by shared declarative UI primitives.'), 'beta', ['hanzoai/dev', 'hanzoai/gui'], 'MIT'],
  [61, 'monitor', 'Hanzo Monitor', 'Automation', 'HIP-1240', phrase('Unified observability console for traces, metrics, logs, and uptime alerts.'), 'beta', ['hanzoai/analytics', 'hanzoai/visor'], 'review; Apache-2.0'],
  [62, 'approvals', 'Hanzo Approvals', 'Automation', 'HIP-1452', phrase('Human-in-the-loop review and policy approval queue for sensitive agent actions.'), 'beta', ['hanzoai/tasks', 'hanzoai/kai'], 'MIT; review'],
  [63, 'scheduler', 'Hanzo Scheduler', 'Automation', 'HIP-1453', phrase('Cron and event-driven execution scheduler across workflows and calendars.'), 'beta', ['hanzoai/tasks', 'hanzoai/calendar'], 'MIT'],

  // Sales & Commerce
  [64, 'crm', 'Hanzo CRM', 'Sales & Commerce', 'HIP-1120', phrase('Customer relationship management for companies, contacts, and sales pipelines per org.'), 'beta', ['hanzoai/crm', 'Solar CRM'], 'review'],
  [65, 'commerce', 'Hanzo Commerce', 'Sales & Commerce', 'HIP-1220', phrase('Headless commerce engine for catalogs, carts, subscriptions, and order fulfillment.'), 'beta', ['hanzoai/commerce'], 'review'],
  [66, 'pos', 'Hanzo POS', 'Sales & Commerce', 'HIP-1454', phrase('Point-of-sale checkout terminal with inventory sync and hardware payment support.'), 'beta', ['hanzoai/commerce', 'hanzoai/app'], 'review; Apache-2.0'],
  [67, 'marketing', 'Hanzo Marketing', 'Sales & Commerce', 'HIP-1136', phrase('Lifecycle email, audience segmentation, and automated growth journeys.'), 'beta', ['hanzoai/marketing', 'hanzoai/flow'], 'internal; MIT'],
  [68, 'campaigns', 'Hanzo Campaigns', 'Sales & Commerce', 'HIP-1110', phrase('Multi-channel campaign planner with attribution tracking and spend controls.'), 'beta', ['hanzoai/flow', 'hanzoai/tasks'], 'MIT'],
  [69, 'social', 'Hanzo Social', 'Sales & Commerce', 'HIP-1153', phrase('Social publishing calendar for scheduling, drafting, and analyzing cross-network posts.'), 'beta', ['hanzoai/integrations', 'hanzoai/tasks'], 'review; MIT'],
  [70, 'support', 'Hanzo Support', 'Sales & Commerce', 'HIP-1131', phrase('Omnichannel customer support help desk with tickets, SLAs, and AI triage.'), 'beta', ['hanzoai/bot', 'hanzoai/team'], 'Apache-2.0'],
  [71, 'booking', 'Hanzo Booking', 'Sales & Commerce', 'HIP-1455', phrase('Client appointment scheduling with service catalogs, deposits, and reminders.'), 'beta', ['hanzoai/calendar', 'hanzoai/commerce'], 'MIT; review'],
  [72, 'sales', 'Hanzo Sales', 'Sales & Commerce', 'HIP-1456', phrase('AI-assisted sales engagement workspace for outreach, call intelligence, and deal rooms.'), 'beta', ['hanzoai/bot', 'hanzoai/crm'], 'Apache-2.0; review'],

  // Business Operations
  [73, 'team', 'Hanzo Team', 'Business Operations', 'HIP-1048', phrase('Unified organization workspace for channels, threads, issues, projects, and collaboration.'), 'live', ['hanzoai/team'], 'Apache-2.0', 'https://hanzo.team'],
  [74, 'projects', 'Hanzo Projects', 'Business Operations', 'HIP-1457', phrase('Cross-functional project tracker with milestones, sprints, timelines, and dependencies.'), 'beta', ['hanzoai/tasks', 'hanzoai/base'], 'MIT; review'],
  [75, 'hr', 'Hanzo HR', 'Business Operations', 'HIP-1458', phrase('Employee directory, onboarding checklists, time-off tracking, and org charts.'), 'beta', ['hanzoai/base', 'hanzoai/app'], 'review; Apache-2.0'],
  [76, 'recruit', 'Hanzo Recruit', 'Business Operations', 'HIP-1459', phrase('Applicant tracking pipeline for job postings, candidate reviews, and interviews.'), 'beta', ['hanzoai/base', 'hanzoai/flow'], 'review; MIT'],
  [77, 'legal', 'Hanzo Legal', 'Business Operations', 'HIP-1135', phrase('Contract drafting, clause libraries, redlining, and legal document management.'), 'beta', ['typst/typst', 'openooxml/betteroffice'], 'Apache-2.0'],
  [78, 'sign', 'Hanzo Sign', 'Business Operations', 'HIP-1125', phrase('Cryptographically verifiable electronic signatures with full document audit trails.'), 'beta', ['apache/pdfbox', 'storytold/pdfcraft', 'hanzoai/app'], 'Apache-2.0; Apache-2.0; Apache-2.0'],
  [79, 'company', 'Hanzo Company', 'Business Operations', 'HIP-1312', phrase('Entity formation, corporate filings, registered agent records, and governance workflows.'), 'beta', ['hanzoai/tasks', 'Hanzo Company'], 'MIT; review'],
  [80, 'captable', 'Hanzo CapTable', 'Business Operations', 'HIP-1111', phrase('Equity ledger for cap tables, SAFEs, option grants, and dilution modeling.'), 'beta', ['hanzoai/ledger', 'hanzoai/app'], 'MIT; Apache-2.0'],
  [81, 'fundraise', 'Hanzo Fundraise', 'Business Operations', 'HIP-1460', phrase('Investor data rooms, pitch tracking, and round management for founders.'), 'beta', ['hanzoai/app', 'Hanzo Company', 'Hanzo CRM'], 'Apache-2.0; review'],

  // Finance & Analytics
  [82, 'accounting', 'Hanzo Accounting', 'Finance & Analytics', 'HIP-1001', phrase('Double-entry bookkeeping ledger with chart of accounts and reconciliation.'), 'beta', ['pola-rs/polars', 'hanzoai/ledger'], 'MIT; internal MIT'],
  [83, 'finance', 'Hanzo Finance', 'Finance & Analytics', 'HIP-1461', phrase('Financial planning, forecasting, scenario modeling, and KPI dashboards.'), 'beta', ['ironcalc/IronCalc', 'pola-rs/polars'], 'Apache-2.0; MIT'],
  [84, 'billing', 'Hanzo Billing', 'Finance & Analytics', 'HIP-1462', phrase('Automated invoicing, usage metering, and subscription billing operations.'), 'beta', ['hanzoai/commerce', 'hanzoai/tasks'], 'review; MIT'],
  [85, 'payments', 'Hanzo Payments', 'Finance & Analytics', 'HIP-0018', phrase('Multi-rail payment processing for cards, bank transfers, and digital assets.'), 'beta', ['hanzoai/commerce'], 'review'],
  [86, 'treasury', 'Hanzo Treasury', 'Finance & Analytics', 'HIP-1221', phrase('Cash management, reserves, liquidity routing, and multi-currency payouts.'), 'beta', ['Hanzo Treasury', 'hanzoai/ledger'], 'internal; internal MIT'],
  [87, 'insights', 'Hanzo Insights', 'Finance & Analytics', 'HIP-1405', phrase('Unified product and business analytics with funnels, cohorts, and experiments.'), 'beta', ['hanzoai/analytics', 'apache/datafusion'], 'review; Apache-2.0'],
  [88, 'erp', 'Hanzo ERP', 'Finance & Analytics', 'HIP-1463', phrase('Integrated enterprise resource planning across inventory, procurement, and operations.'), 'beta', ['hanzoai/base', 'hanzoai/commerce', 'hanzoai/tasks'], 'review; MIT'],
  [89, 'supply', 'Hanzo Supply', 'Finance & Analytics', 'HIP-1464', phrase('Supply chain visibility for vendors, purchase orders, logistics, and fulfillment.'), 'beta', ['hanzoai/commerce', 'pola-rs/polars'], 'review; MIT'],
  [90, 'data', 'Hanzo Data', 'Finance & Analytics', 'HIP-1465', phrase('High-speed analytical data workbench built on Arrow, Polars, and DataFusion.'), 'beta', ['pola-rs/polars', 'apache/datafusion', 'apache/arrow-rs'], 'MIT; Apache-2.0'],

  // Science & Engineering
  [91, 'research', 'Hanzo Research', 'Science & Engineering', 'HIP-1334', phrase('Unified research runtime tracking datasets, runs, evaluations, and verifiable claims.'), 'live', ['hanzoai/research', 'hanzoai/gen'], 'review; MIT', '/science'],
  [92, 'science', 'Hanzo Science', 'Science & Engineering', 'HIP-1403', phrase('Autonomous scientific discovery console for hypotheses, studies, machines, and schedules.'), 'live', ['hanzoai/eval', 'hanzoai/visor'], 'MIT; Apache-2.0', '/science'],
  [93, 'train', 'Hanzo Train', 'Science & Engineering', 'HIP-1333', phrase('Distributed model training and fine-tuning workbench with checkpoint lineage.'), 'beta', ['hanzoai/ml', 'huggingface/candle'], 'review; Apache-2.0'],
  [94, 'eval', 'Hanzo Eval', 'Science & Engineering', 'HIP-0129', phrase('Systematic model evaluation suite with frozen gates, rubrics, and regressions.'), 'beta', ['hanzoai/eval'], 'MIT'],
  [95, '3d', 'Hanzo 3D', 'Science & Engineering', 'HIP-1466', phrase('Real-time 3D scene modeling, shading, and WebGPU asset authoring studio.'), 'beta', ['bevyengine/bevy', 'gfx-rs/wgpu'], 'Apache-2.0'],
  [96, 'cad', 'Hanzo CAD', 'Science & Engineering', 'HIP-1467', phrase('Parametric solid modeling and engineering CAD studio for manufacturing workflows.'), 'beta', ['ricosjp/truck'], 'Apache-2.0'],
  [97, 'games', 'Hanzo Games', 'Science & Engineering', 'HIP-1468', phrase('Interactive 2D and 3D game development studio with physics and live scenes.'), 'beta', ['bevyengine/bevy', 'dimforge/rapier'], 'Apache-2.0'],
  [98, 'simulate', 'Hanzo Simulate', 'Science & Engineering', 'HIP-1469', phrase('Physics and multi-agent simulation environment for testing complex systems.'), 'beta', ['dimforge/rapier', 'bevyengine/bevy'], 'Apache-2.0'],
  [99, 'maps', 'Hanzo Maps', 'Science & Engineering', 'HIP-1470', phrase('Vector cartography, geospatial layers, and offline-capable interactive mapping.'), 'beta', ['maplibre/maplibre-rs'], 'Apache-2.0'],
]

export const CATALOG: readonly CatalogApp[] = SEEDS.map(
  ([number, id, name, suite, hip, summary, status, source, license, workspaceRoute]) => ({
    number,
    id,
    name,
    suite,
    hip,
    hipUrl: `https://hips.hanzo.ai/${hip.toLowerCase()}`,
    summary,
    status,
    route: `/${id}`,
    ...(workspaceRoute ? { workspaceRoute } : {}),
    source,
    license,
    appUrl: `https://hanzo.app/${id}`,
    siteUrl: `https://hanzo.ai/${id}`,
    issueUrl: `https://github.com/hanzo-inc/app/issues/${ISSUE_BASE + number}`,
    tier: status === 'live' ? 'free' : 'founders',
    objectives: SUITE_OBJECTIVES[suite],
  }),
)

export const CATALOG_BY_ID: ReadonlyMap<string, CatalogApp> = new Map(CATALOG.map((a) => [a.id, a]))

export const LIVE_APP_IDS: ReadonlySet<string> = new Set(CATALOG.filter((a) => a.status === 'live').map((a) => a.id))

export const BETA_APP_IDS: ReadonlySet<string> = new Set(CATALOG.filter((a) => a.status === 'beta').map((a) => a.id))

/** Look up any canonical catalog app by lowercase id. */
export const catalogApp = (id: string): CatalogApp | undefined => CATALOG_BY_ID.get(id.trim().toLowerCase())

/**
 * Live workspace aliases whose canonical slug differs from the host's live
 * workspace route (e.g. /bot -> /bots, /terminal -> /tabs, /research -> /science).
 * External hosts (e.g. https://hanzo.team) are excluded from in-app pathname aliasing.
 */
export const CATALOG_LIVE_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(
  CATALOG.filter(
    (a) =>
      a.status === 'live' &&
      a.workspaceRoute &&
      a.workspaceRoute.startsWith('/') &&
      a.workspaceRoute !== a.route,
  ).map((a) => [a.route, a.workspaceRoute!]),
)

/**
 * If `pathname` is a canonical catalog live alias (e.g. `/bot`, `/terminal`,
 * `/research`, `/zoo`, `/models`) that forwards to a distinct live workspace route,
 * returns that target route; otherwise `null`.
 */
export function catalogAlias(pathname: string): string | null {
  const clean = (pathname.split(/[?#]/)[0] || '').replace(/\/+$/, '').toLowerCase() || '/'
  if (clean === '/zoo' || clean.startsWith('/zoo/') || clean === '/models' || clean.startsWith('/models/')) {
    return '/science/models'
  }
  return CATALOG_LIVE_ALIASES[clean] ?? null
}

/**
 * Resolve which canonical catalog app corresponds to an in-app route,
 * query (`?app=<id>`), or `/apps/<id>` hosted frame.
 */
export function catalogAppForRoute(pathname: string, search = ''): CatalogApp | undefined {
  const clean = (pathname.split(/[?#]/)[0] || '').replace(/\/+$/, '') || '/'
  if (clean === '/' || clean === '/chat' || clean.startsWith('/chat/')) return CATALOG_BY_ID.get('chat')
  if (clean === '/bots' || clean.startsWith('/bots/') || clean === '/bot') return CATALOG_BY_ID.get('bot')
  if (clean === '/studio' || clean.startsWith('/studio/')) return CATALOG_BY_ID.get('studio')
  if (clean === '/design' || clean.startsWith('/design/')) return CATALOG_BY_ID.get('design')
  if (clean === '/dev' || clean.startsWith('/dev/')) return CATALOG_BY_ID.get('dev')
  if (clean === '/tabs' || clean === '/terminal' || clean === '/terminals') return CATALOG_BY_ID.get('terminal')
  if (clean === '/flow' || clean.startsWith('/flow/')) return CATALOG_BY_ID.get('flow')
  if (clean === '/science/evolution' || clean.startsWith('/science/evolution/')) {
    const rest = clean.slice('/science/evolution/'.length).split('/')[0]
    if (rest) {
      const target = CATALOG_BY_ID.get(rest.toLowerCase())
      if (target) return target
    }
    return CATALOG_BY_ID.get('science')
  }
  if (clean === '/science' || clean.startsWith('/science/')) return CATALOG_BY_ID.get('science')
  if (clean === '/research' || clean.startsWith('/research/')) return CATALOG_BY_ID.get('research')
  if (clean.startsWith('/apps/')) {
    const id = clean.slice('/apps/'.length).split('/')[0]?.toLowerCase() ?? ''
    if (id) return CATALOG_BY_ID.get(id)
  }
  if (clean === '/beta') {
    const qs = search.startsWith('?') ? search.slice(1) : search
    const id = qs ? new URLSearchParams(qs).get('app')?.trim().toLowerCase() : null
    if (id) return CATALOG_BY_ID.get(id)
    return undefined
  }
  if (!clean.slice(1).includes('/')) {
    return CATALOG_BY_ID.get(clean.slice(1).toLowerCase())
  }
  return undefined
}

/**
 * Resolve where clicking Open on a catalog app navigates:
 * - Live apps open their real workspace route (e.g. /chat, /bots, /tabs, https://hanzo.team).
 * - Unlocked beta apps with an embedded hosted surface open `/apps/<id>`.
 * - Unlocked beta apps with an external/in-app href open that href.
 * - All other unlocked beta apps open their focused beta workspace `/beta?app=<id>`.
 */
export function catalogLaunchUrl(app: CatalogApp, options?: { href?: string; embed?: boolean }): string {
  if (app.status === 'live') return app.workspaceRoute ?? app.route
  if (options?.embed) return `/apps/${app.id}`
  if (options?.href) return options.href
  return `/beta?app=${encodeURIComponent(app.id)}`
}
