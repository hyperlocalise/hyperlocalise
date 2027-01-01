/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/**
 * The facts behind the feature matrix on the compare pages.
 *
 * Our side was checked against the code and the docs. The other six were checked against their own
 * public documentation in December 2026, and each cell links to the page it came from. A platform
 * that is missing from `cells` means we looked and did not find it, which is not proof that it is
 * missing. Never put internal test results here.
 */
export const MATRIX_REVIEWED_ON = "2026-12-29";

export const MATRIX_DOCS_URL = "https://docs.hyperlocalise.com/";

export const matrixPlatforms = [
  { id: "crowdin", name: "Crowdin" },
  { id: "phrase", name: "Phrase" },
  { id: "lokalise", name: "Lokalise" },
  { id: "smartling", name: "Smartling" },
  { id: "memoq", name: "memoQ" },
  { id: "trados", name: "Trados" },
] as const;

export type MatrixPlatformId = (typeof matrixPlatforms)[number]["id"];
export type MatrixSupport = "yes" | "partial" | "no" | "unknown";

type PlatformCell = { support: "yes" | "partial" | "no"; sourceUrl?: string; note?: MatrixNoteKey };

export type MatrixNoteKey =
  | "blogGuide"
  | "storeApp"
  | "requestedApril2024"
  | "requestedJuly2025"
  | "nineSourceLanguages"
  | "concurrentWorkflow"
  | "exportOverwrites"
  | "exportWithoutMemory"
  | "requested"
  | "javascriptCode"
  | "dubbingOnly"
  | "notifications";
export type MatrixGroupId =
  | "grow"
  | "context"
  | "editor"
  | "quality"
  | "creative"
  | "agents"
  | "cost"
  | "basics";
export type MatrixDemoId =
  | "grow"
  | "question"
  | "live"
  | "offline"
  | "filter"
  | "spelling"
  | "ignore"
  | "picture"
  | "pull"
  | "workflow"
  | "pay";

export const matrixFeatures = [
  {
    id: "seo",
    group: "grow",
    demo: "grow",
    docsPath: "platform/research/keywords-and-ranks",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://crowdin.com/blog/keyword-localization-ahrefs-mcp",
        note: "blogGuide",
      },
    },
  },
  { id: "audit", group: "grow", docsPath: "platform/research/localisation-audit", cells: {} },
  { id: "hyperlab", group: "grow", docsPath: "platform/hyperlab", cells: {} },
  { id: "agentq", group: "context", demo: "question", docsPath: "platform/cat", cells: {} },
  {
    id: "findcode",
    group: "context",
    demo: "question",
    docsPath: "platform/cat",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/context-enrichment",
        note: "storeApp",
      },
    },
  },
  {
    id: "alllang",
    group: "context",
    demo: "question",
    docsPath: "platform/cat#queries",
    cells: {
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/13578479805084",
        note: "requestedApril2024",
      },
    },
  },
  {
    id: "notes",
    group: "context",
    docsPath: "platform/cat",
    cells: {
      crowdin: {
        support: "no",
        sourceUrl:
          "https://community.crowdin.com/t/feature-request-a-way-to-display-context-in-the-list-view/15421/1",
        note: "requestedJuly2025",
      },
    },
  },
  {
    id: "shots",
    group: "context",
    docsPath: "platform/cat",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/screenshots/" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965990",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/2045882-screenshots",
        note: "nineSourceLanguages",
      },
    },
  },
  {
    id: "live",
    group: "editor",
    demo: "live",
    docsPath: "platform/cat",
    cells: {
      trados: {
        support: "partial",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/enabling-concurrent-editing-in-workflow-templates-1294769",
        note: "concurrentWorkflow",
      },
    },
  },
  {
    id: "offline",
    group: "editor",
    demo: "offline",
    docsPath: "desktop/workspace/offline",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl:
          "https://support.phrase.com/hc/en-us/articles/5709683873052-CAT-Desktop-Editor-TMS",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/check-out-online-project.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/internet-connectivity-and-offline-mode-805881",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/poedit",
        note: "storeApp",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/2561895-offline-translation",
        note: "exportOverwrites",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966385-translating-offline",
        note: "exportWithoutMemory",
      },
    },
  },
  {
    id: "dictate",
    group: "editor",
    docsPath: "platform/cat#dictate-a-translation",
    cells: {
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-cloud-capabilities-812699/dictation-in-trados-online-editor-1118426",
      },
    },
  },
  { id: "or", group: "editor", demo: "filter", docsPath: "platform/cat", cells: {} },
  {
    id: "grammar",
    group: "editor",
    demo: "spelling",
    docsPath: "platform/translation/qa-checks",
    cells: {
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/1478623-spelling-and-grammar-check",
      },
    },
  },
  {
    id: "cjk",
    group: "editor",
    demo: "spelling",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709684271516-Spellchecker-TMS",
      },
    },
  },
  {
    id: "nextqa",
    group: "editor",
    docsPath: "platform/translation/keyboard-shortcuts",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/go-to-next-segment.html",
      },
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/online-editor/" },
      phrase: {
        support: "no",
        sourceUrl: "https://support.phrase.com/hc/en-us/community/posts/12262185417372",
        note: "requested",
      },
    },
  },
  {
    id: "textsize",
    group: "editor",
    docsPath: "platform/translation/editor-layout",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/options-appearance.html",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/115003085554",
      },
    },
  },
  {
    id: "ignore",
    group: "quality",
    demo: "ignore",
    docsPath: "platform/translation/qa-checks",
    cells: {
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/ignore-all-warnings-of-this-ki.html",
      },
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/qa-checks/",
      },
    },
  },
  {
    id: "guideline",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/28818120438300",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/ai-qa-check/",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966211-style-rules-for-ai",
      },
    },
  },
  {
    id: "owncheck",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/4410203029531",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/sdl-trados-studio-783545/specifying-settings-for-qa-checker-359765",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/custom-qa-checks/",
        note: "javascriptCode",
      },
    },
  },
  {
    id: "score",
    group: "quality",
    docsPath: "platform/translation/qa-checks",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/14313477218588",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/7945761-ai-lqa",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966200",
      },
      memoq: { support: "yes" },
      trados: { support: "yes" },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/ai-qa-check/",
      },
    },
  },
  {
    id: "permarket",
    group: "creative",
    demo: "picture",
    docsPath: "desktop/localise/images",
    cells: {},
  },
  {
    id: "imgtext",
    group: "creative",
    demo: "picture",
    docsPath: "desktop/localise/images",
    cells: {
      smartling: {
        support: "yes",
        sourceUrl:
          "https://www.smartling.com/blog/media-translation-image-translation-ai-assistant",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/asset-localization/",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/image-transcriptions.html",
      },
    },
  },
  { id: "vidtext", group: "creative", docsPath: "desktop/localise/videos", cells: {} },
  {
    id: "lips",
    group: "creative",
    docsPath: "desktop/localise/subtitles-and-dubbing",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://store.crowdin.com/dubbing-studio",
        note: "storeApp",
      },
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/25452519326876-Dubbing-Studio",
        note: "dubbingOnly",
      },
      smartling: {
        support: "no",
        sourceUrl:
          "https://www.smartling.com/blog/media-translation-image-translation-ai-assistant",
      },
    },
  },
  { id: "lottie", group: "creative", docsPath: "platform/file-formats", cells: {} },
  {
    id: "prbot",
    group: "agents",
    demo: "pull",
    docsPath: "platform/connections/github",
    cells: {},
  },
  {
    id: "describe",
    group: "agents",
    demo: "workflow",
    docsPath: "platform/visual-workflows",
    cells: {
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/crowdin-assistant",
        note: "storeApp",
      },
    },
  },
  { id: "ownagent", group: "agents", docsPath: "desktop/agent/connect-agents", cells: {} },
  { id: "email", group: "agents", docsPath: "platform/automations", cells: {} },
  {
    id: "mcp",
    group: "agents",
    docsPath: "platform/mcp",
    cells: {
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/29021792139932",
      },
      lokalise: { support: "yes", sourceUrl: "https://docs.lokalise.com/en/articles/13547066" },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19754527-mcp-server",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/developer/crowdin-skills/",
      },
    },
  },
  {
    id: "slack",
    group: "agents",
    docsPath: "platform/integrations#slack",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5809166413340",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/account-notifications/",
        note: "notifications",
      },
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/1525912-slack",
      },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965964",
      },
    },
  },
  {
    id: "postedit",
    group: "cost",
    demo: "pay",
    docsPath: "platform/workspace/reports#rate-cards-and-budgets",
    cells: {
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709712007708",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      memoq: {
        support: "partial",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-distance-statistics.html",
      },
    },
  },
  {
    id: "budget",
    group: "cost",
    docsPath: "platform/workspace/reports#rate-cards-and-budgets",
    cells: {
      lokalise: {
        support: "partial",
        sourceUrl: "https://docs.lokalise.com/en/articles/5249821-team-settings",
      },
    },
  },
  {
    id: "aicost",
    group: "cost",
    docsPath: "platform/workspace/billing",
    cells: {
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/8011393-ai-translations",
      },
      crowdin: { support: "partial", sourceUrl: "https://support.crowdin.com/crowdin-ai/" },
      smartling: {
        support: "partial",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/46786573100571",
      },
    },
  },
  {
    id: "evals",
    group: "cost",
    docsPath: "platform/workspace/ai-engine",
    cells: {
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/14018423-ai-profile-evaluation-and-proof-of-value",
      },
      crowdin: {
        support: "partial",
        sourceUrl: "https://store.crowdin.com/evaluation-app",
        note: "storeApp",
      },
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/13051542465308",
      },
    },
  },
  // What every platform is expected to do, in the order people need it: people, files, jobs, the
  // editor, quality, shared words, connections and reports. Keep it honest, also when it is not special.
  {
    id: "roles",
    group: "basics",
    docsPath: "platform/workspace/roles",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/roles/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709756503196",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400449-teams-and-roles",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965746",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-server-users-and-groups.html",
      },
      trados: { support: "yes", sourceUrl: "https://trados.com/product/features" },
    },
  },
  {
    id: "signin",
    group: "basics",
    docsPath: "platform/getting-started/admins#single-sign-on-and-user-sync",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/saml/" },
      phrase: {
        support: "yes",
        sourceUrl:
          "https://support.phrase.com/hc/en-us/articles/5784117127580-Phrase-Identity-Management",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3339495-saml-based-single-sign-on-sso",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/hc/en-us/articles/360008033954-Integrating-Single-Sign-On-SSO",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Concepts/concepts-sso.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/sso-for-federated-users-1033887",
      },
    },
  },
  {
    id: "formats",
    group: "basics",
    docsPath: "platform/file-formats",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/supported-formats/" },
      phrase: {
        support: "yes",
        sourceUrl:
          "https://support.phrase.com/hc/en-us/articles/5709621471516-Supported-File-Formats-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400492-uploading-translation-files",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/hc/en-us/articles/360008000593-CSV",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Concepts/concepts-supported-source-document-form.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791601/supported-file-types-and-their-settings-748820",
      },
    },
  },
  {
    id: "tasks",
    group: "basics",
    docsPath: "platform/translation/jobs",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/tasks/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/10825587738268",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1457259-tasks",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/hc/en-us/articles/4574258483483-Assign-Work-to-Your-Translators",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/assign-selected-documents-online.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/assigning-users-and-groups-to-workflow-tasks-743481",
      },
    },
  },
  {
    id: "second",
    group: "basics",
    docsPath: "platform/translation/job-templates",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/workflows/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709717879324-Workflow-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2540766-multiple-revision-cycles",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965887",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/assign-selected-documents-online.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/default-workflow-templates-743215",
      },
    },
  },
  {
    id: "prefill",
    group: "basics",
    docsPath: "platform/projects/pre-translation",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/auto-translation/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709717749788",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/8011393-ai-translations",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966398",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/pre-translate-and-statistics.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-sr1-1076802/automated-translation-341064",
      },
    },
  },
  {
    id: "engines",
    group: "basics",
    docsPath: "platform/workspace/ai-engine",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/machine-translation/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709692009884",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5166158-machine-translation",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966112",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/mt-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/creating-translation-engines-753167",
      },
    },
  },
  {
    id: "search",
    group: "basics",
    docsPath: "platform/cat#filter-the-queue",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709720416796-Filtering-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400616-filter",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966294",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/webNext-help/memoQeditor-advanced-filters.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/editing-with-advanced-display-filter-2-0-536803",
      },
    },
  },
  {
    id: "replace",
    group: "basics",
    docsPath: "platform/cat",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709683847964",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/5432380-find-and-replace",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966318",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/advanced-find-and-replace.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2024-1145319/editing-with-find-and-replace-536795",
      },
    },
  },
  {
    id: "history",
    group: "basics",
    docsPath: "platform/cat",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      phrase: {
        support: "partial",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700120476",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2107561-translation-history",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966246",
      },
      memoq: { support: "yes", sourceUrl: "https://www.memoq.com/memoq-features-you-missed/" },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-team-795494/viewing-segment-history-1247316",
      },
    },
  },
  {
    id: "limit",
    group: "basics",
    docsPath: "platform/translation/qa-checks",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/online-editor/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1929443-character-limit",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966447",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/sdl-trados-studio-783545/specifying-settings-for-qa-checker-359765",
      },
    },
  },
  {
    id: "comments",
    group: "basics",
    docsPath: "platform/cat#comments",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/online-editor/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709700374044-Comments-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400643-comments",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966332",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/notes-and-discussions.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791605/adding-comments-505269",
      },
    },
  },
  {
    id: "qa",
    group: "basics",
    docsPath: "platform/translation/qa-checks",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-settings/qa-checks/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709703799324",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2564656-qa-checks",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965967",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-qa-settings.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/sdl-trados-studio-2021-sr1-813470/verifying-translations-359741",
      },
    },
  },
  {
    id: "glossary",
    group: "basics",
    docsPath: "platform/knowledge/glossaries",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/glossary/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709733372188",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400629-glossary",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965993",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/edit-term-base.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/termbase-entries-634330",
      },
    },
  },
  {
    id: "memory",
    group: "basics",
    docsPath: "platform/knowledge/translation-memory",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/translation-memory/" },
      phrase: {
        support: "yes",
        sourceUrl:
          "https://support.phrase.com/hc/en-us/articles/9386879736604-Create-a-Translation-Memory-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1409589-translation-memory",
      },
      smartling: {
        support: "yes",
        sourceUrl:
          "https://help.smartling.com/hc/en-us/articles/115003145013-Create-a-Translation-Memory",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/new-translation-memory.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-enterprise-accelerate-791595/translation-memories-category-920999",
      },
    },
  },
  {
    id: "takeout",
    group: "basics",
    docsPath: "platform/translation-memory-import-export",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/translation-memory/" },
      phrase: {
        support: "yes",
        sourceUrl:
          "https://support.phrase.com/hc/en-us/articles/5709739829532-Modify-or-Import-to-Translation-Memories-TMS",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1409589-translation-memory",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/17603603-smartling-mcp-server-tools",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://docs.memoq.com/current/en/Workspace/export-translation-memories-on.html",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/sdl-trados-studio-783545/exporting-tm-data-361163",
      },
    },
  },
  {
    id: "xliff",
    group: "basics",
    docsPath: "platform/translation/download",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/offline-translation/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709739992860",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/2561895-offline-translation",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966385",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/bilingual-export-wizard.html",
      },
      trados: {
        support: "yes",
        sourceUrl: "https://docs.rws.com/en-US/trados-studio-2022-980998/project-packages-332692",
      },
    },
  },
  {
    id: "github",
    group: "basics",
    docsPath: "platform/connections/github",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/github-integration/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709656771356",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1684090-github",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751284-github-connector",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://helpcenter.memoq.com/hc/en-us/articles/360019498159",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/github/" },
    },
  },
  {
    id: "figma",
    group: "basics",
    docsPath: "platform/connections/figma",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/figma-plugin/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709627523356",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3732824-figma",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/collections/19751283-figma-design-plugin",
      },
      memoq: {
        support: "yes",
        sourceUrl:
          "https://www.memoq.com/integrations/interface-design-tool/integration-with-figma/",
      },
      trados: { support: "yes", sourceUrl: "https://www.trados.com/integrations/figma/" },
    },
  },
  {
    id: "api",
    group: "basics",
    docsPath: "platform/developers/api-overview",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/user-access-tokens/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5808341130268",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/1400695-lokalise-api-v2",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16966164",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/api-docs/resapi/APIHelp.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://developers.rws.com/languagecloud-api-docs/articles/LCPublicAPI/docs/Service-users-and-custom-applications.html",
      },
    },
  },
  {
    id: "webhooks",
    group: "basics",
    docsPath: "platform/developers/webhooks",
    cells: {
      crowdin: { support: "yes", sourceUrl: "https://support.crowdin.com/enterprise/webhooks/" },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5784125630620",
      },
      lokalise: {
        support: "yes",
        sourceUrl: "https://docs.lokalise.com/en/articles/3184756-webhooks",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965819",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://developers.rws.com/languagecloud-api-docs/articles/webhooks/Webhooks-setup.html",
      },
    },
  },
  {
    id: "wordcount",
    group: "basics",
    docsPath: "platform/workspace/reports",
    cells: {
      crowdin: {
        support: "yes",
        sourceUrl: "https://support.crowdin.com/enterprise/project-reports/",
      },
      phrase: {
        support: "yes",
        sourceUrl: "https://support.phrase.com/hc/en-us/articles/5709712007708",
      },
      lokalise: {
        support: "yes",
        sourceUrl:
          "https://docs.lokalise.com/en/articles/2510074-translation-reports-and-word-count",
      },
      smartling: {
        support: "yes",
        sourceUrl: "https://help.smartling.com/en-us/articles/16965857",
      },
      memoq: {
        support: "yes",
        sourceUrl: "https://docs.memoq.com/current/en/Workspace/statistics.html",
      },
      trados: {
        support: "yes",
        sourceUrl:
          "https://docs.rws.com/en-US/trados-studio-2022-980998/analyze-files-report-651532",
      },
    },
  },
] as const satisfies readonly {
  id: string;
  group: MatrixGroupId;
  demo?: MatrixDemoId;
  docsPath: string;
  cells: Partial<Record<MatrixPlatformId, PlatformCell>>;
}[];

export type MatrixFeatureId = (typeof matrixFeatures)[number]["id"];

/** What the others have and we don't, or only partly. Always shown in full. */
export const matrixAhead = [
  { id: "order", us: "no", yes: ["phrase", "crowdin", "lokalise", "smartling"], partial: [] },
  { id: "dataRegion", us: "no", yes: ["phrase", "crowdin", "trados"], partial: [] },
  { id: "liveWebsite", us: "no", yes: ["phrase", "crowdin", "lokalise"], partial: ["smartling"] },
  { id: "mobileKits", us: "partial", yes: ["phrase", "crowdin", "lokalise"], partial: [] },
  { id: "ownServers", us: "no", yes: ["memoq", "trados"], partial: [] },
  { id: "clientPortal", us: "no", yes: ["phrase", "smartling", "memoq", "trados"], partial: [] },
  { id: "appStore", us: "no", yes: ["crowdin", "lokalise", "trados"], partial: [] },
  { id: "ownShortcuts", us: "no", yes: ["phrase", "crowdin", "smartling", "memoq"], partial: [] },
] as const satisfies readonly {
  id: string;
  us: "partial" | "no";
  yes: readonly MatrixPlatformId[];
  partial: readonly MatrixPlatformId[];
}[];

export type MatrixAheadId = (typeof matrixAhead)[number]["id"];

/** Answers to requests that have no row of their own, because we haven't compared them yet. */
export const matrixExtras = [
  { id: "why", docsPath: "platform/cat" },
  { id: "docs", docsPath: "platform/file-formats" },
  { id: "threads", docsPath: "platform/cat#queries" },
  { id: "addlang", docsPath: "platform/projects/languages" },
] as const;

export type MatrixExtraId = (typeof matrixExtras)[number]["id"];

export type MatrixVoiceRole =
  | "translator"
  | "reviewer"
  | "seniorExpert"
  | "featureRequest"
  | "linguist"
  | "productLead"
  | "smallCompanyReviewer";

/** Real requests and reviews, word for word and never translated. Each is one person's view. */
export const matrixVoices = [
  {
    feature: "offline",
    platform: "smartling",
    quote: "Smartling depends completely on a steady internet connection",
    role: "reviewer",
    month: "2026-12",
    url: "https://www.capterra.com/p/151866/Smartling/reviews/",
  },
  {
    feature: "live",
    platform: "memoq",
    quote:
      "There is no option which allows other translation work with me at a project at the same time.",
    role: "seniorExpert",
    month: "2023-03",
    url: "https://www.capterra.com/p/162762/memoQ/reviews/?page=2",
  },
  {
    feature: "live",
    platform: "phrase",
    quote: "Let multiple Linguists work on the same job at the same time, collaboratively",
    role: "featureRequest",
    month: "2023-10",
    url: "https://support.phrase.com/hc/en-us/community/posts/11073894889884",
  },
  {
    feature: "agentq",
    platform: "crowdin",
    quote:
      // eslint-disable-next-line hyperlocalise/no-em-dash-copy -- The writer's own words.
      "The most frequent blocker is not the language itself — it’s the lack of context about WHERE and HOW the string is used.",
    role: "featureRequest",
    month: "2026-06",
    url: "https://community.crowdin.com/t/feature-request-mandatory-string-type-labels-next-to-string-identifiers/16473",
  },
  {
    feature: "agentq",
    platform: "smartling",
    quote: "Sometimes one has to work on individual strings without context",
    role: "reviewer",
    url: "https://www.g2.com/products/smartling/reviews?qs=pros-and-cons",
  },
  {
    feature: "alllang",
    platform: "phrase",
    quote:
      "It’s currently not possible to add comments that are visible across all languages in the CAT Editor.",
    role: "featureRequest",
    month: "2024-04",
    url: "https://support.phrase.com/hc/en-us/community/posts/13578479805084",
  },
  {
    feature: "notes",
    platform: "crowdin",
    quote: "I would like a way to show the context in list view.",
    role: "featureRequest",
    month: "2025-07",
    url: "https://community.crowdin.com/t/feature-request-a-way-to-display-context-in-the-list-view/15421/1",
  },
  {
    feature: "ignore",
    platform: "crowdin",
    quote: "I’d like a feature where translators can dismiss QA checks.",
    role: "featureRequest",
    month: "2023-05",
    url: "https://community.crowdin.com/t/feature-request-dismissable-qa-checks/4025",
  },
  {
    feature: "ignore",
    platform: "smartling",
    quote:
      "Some automated quality checks can be repetitive or flag issues that are not actually errors",
    role: "linguist",
    month: "2026-07",
    url: "https://aws.amazon.com/marketplace/reviews/reviews-list/prodview-hwts5u22onhb2?page=9",
  },
  {
    feature: "ignore",
    platform: "phrase",
    quote: "Add option to ignore all QA checks of the same type",
    role: "featureRequest",
    month: "2024-01",
    url: "https://support.phrase.com/hc/en-us/community/posts/12262011648284",
  },
  {
    feature: "cjk",
    platform: "phrase",
    quote: "Introduce spellcheck support for CJK languages",
    role: "featureRequest",
    month: "2023-03",
    url: "https://support.phrase.com/hc/en-us/community/posts/8032566972188",
  },
  {
    feature: "grammar",
    platform: "phrase",
    quote: "Expand spellchecker to include grammar",
    role: "featureRequest",
    month: "2024-02",
    url: "https://support.phrase.com/hc/en-us/community/posts/12560580461980",
  },
  {
    feature: "or",
    platform: "phrase",
    quote: "Introduce OR possibility to filtering in Editors",
    role: "featureRequest",
    month: "2023-11",
    url: "https://support.phrase.com/hc/en-us/community/posts/11412748302364",
  },
  {
    feature: "dictate",
    platform: "phrase",
    quote: "Does not support voice commands",
    role: "translator",
    month: "2026-11",
    url: "https://www.capterra.com/p/276186/Phrase/",
  },
  {
    feature: "nextqa",
    platform: "phrase",
    quote: "Make it possible to jump to the next segment with a QA warning",
    role: "featureRequest",
    url: "https://support.phrase.com/hc/en-us/community/posts/12262185417372",
  },
] as const satisfies readonly {
  feature: MatrixFeatureId;
  platform: MatrixPlatformId;
  quote: string;
  role: MatrixVoiceRole;
  month?: string;
  url: string;
}[];

/** English words people use for each thing, so that a question in their own words finds its row. */
export const matrixAskWords: Record<MatrixFeatureId | MatrixAheadId | MatrixExtraId, string> = {
  seo: "search demand keyword keywords rank ranking rankings seo google market markets grow growth traffic where expand launch",
  audit: "check website site audit address mistakes scan",
  hyperlab: "test ab a/b experiment wording variant convert conversion visitors headline",
  agentq: "context where how string used question questions answer meaning unclear explain blocker",
  findcode: "code repository source developer component find file line",
  alllang: "comment comments every all languages once visible same question",
  notes: "note notes context list view row",
  shots: "screenshot screenshots screen image match",
  live: "same time together collaborate collaboratively multiplayer live simultaneously linguists someone else people person two",
  offline: "offline internet connection wifi plane train disconnect",
  dictate: "voice dictate dictation speak speech command commands microphone",
  or: "filter filters filtering or any match",
  grammar: "grammar mistakes grammatical",
  cjk: "spell spelling spellcheck spellchecker chinese japanese korean cjk",
  nextqa: "jump next warning segment keyboard",
  textsize: "text size bigger larger font zoom small read",
  ignore:
    "ignore dismiss false positive positives warning warnings qa checks repetitive not errors",
  guideline: "guideline guidelines style guide tone brand voice",
  owncheck: "own custom check rule regex",
  score: "score quality estimate lqa",
  permarket: "picture pictures image images ad ads creative creatives local adapt market culture",
  imgtext: "text words in image picture banner design",
  vidtext: "video videos subtitle subtitles captions screen",
  lips: "dub dubbing lip lips voiceover voice video",
  lottie: "lottie animation animations",
  prbot: "pull request review code hard-coded hardcoded merge bot",
  describe: "workflow workflows automate automation describe build steps",
  ownagent: "claude codex cursor own agent",
  email: "email mail send file",
  mcp: "mcp assistant chatgpt claude",
  slack: "slack channel",
  postedit: "pay changed edit post-edit distance rate rates price cost linguist",
  budget: "budget spend spent money forecast",
  aicost: "ai cost credits price before run estimate",
  evals: "compare model models prompt prompts test which best",
  roles: "role roles permission permissions access rights member members",
  signin: "sso saml oidc okta single sign sign-on login log scim",
  formats: "format formats json xliff yaml csv excel upload import supported",
  tasks: "assign assigned assignment task tasks job jobs due deadline translator",
  second: "reviewer proofread proofreading proofreader approve approval step steps",
  prefill: "pre-translate pretranslate pre-translation auto automatic machine translation mt bulk",
  engines: "engine engines deepl openai gemini anthropic gpt llm own key provider",
  search: "string strings untranslated status narrow",
  replace: "replace replacement everywhere",
  history: "history version versions previous undo restore revert older",
  limit: "character characters limit limits length long max maximum",
  comments: "comment comments mention discuss discussion talk reply",
  qa: "quality assurance placeholder placeholders tags numbers punctuation validate automatic",
  glossary: "glossaries term terms terminology termbase tbx brand words",
  memory: "tm memories memory reuse repeat fuzzy translated before",
  takeout: "tmx export import migrate migration move switch leave lock lock-in",
  xliff: "cat tool tools xliff xlf bilingual desktop",
  github: "git gitlab bitbucket repository repo sync commit push branch",
  figma: "design designs designer designers plugin mockup",
  api: "api rest developer token tokens programmatically script",
  webhooks: "webhook event events notify callback",
  wordcount: "words count counts wordcount report reports reporting statistics analysis volume",
  why: "why ai black box explain reason wrote trust",
  docs: "pdf powerpoint pptx word document documents scanned slides",
  threads: "miss missed comments notifications inbox",
  addlang: "add new language languages existing project",
  order: "order buy human translators linguists agency freelancers",
  dataRegion: "data region residency eu europe gdpr hosted stored",
  liveWebsite: "live website edit on page in-context overlay",
  mobileKits: "ios android mobile sdk app kit swift kotlin",
  ownServers: "on-premise premise own servers self-host self-hosted server",
  clientPortal: "client clients portal customer",
  appStore: "app store marketplace plugins apps",
  ownShortcuts: "shortcuts shortcut keys customise customize remap",
};
