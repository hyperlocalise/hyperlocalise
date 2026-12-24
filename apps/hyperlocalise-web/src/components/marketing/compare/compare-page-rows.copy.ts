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
import { defineMessage, type MessageDescriptor } from "@formatjs/intl";

import type {
  CompareCategory,
  ComparePillarKey,
  CompareSlug,
  CompareTextSlug,
} from "@/components/marketing/compare/compare-page-content.copy";
import {
  COMPARE_VIDEO_PILLAR_ROWS,
  compareVideoCompetitorCells,
  compareVideoRowCopy,
  type CompareVideoRowKey,
} from "@/components/marketing/compare/compare-video-dubbing.copy";

/**
 * Feature rows for the /compare tables, grouped by pillar, with a support level
 * and a short note for each competitor. Competitor cells describe what their
 * public product pages list (reviewed on the date shown on each page). "Not
 * listed" means we did not find it on those pages, not that it can't be done.
 * The research behind these cells is in
 * docs/plans/2026-11-29-compare-feature-inventory.md.
 */

export type CompareTextRowKey =
  | "fullTms"
  | "branches"
  | "repoContext"
  | "qualityScoring"
  | "reviewWorkflow"
  | "costReports"
  | "developerDelivery"
  | "worksOnTop"
  | "guidelines"
  | "marketResearch"
  | "aiVisibility"
  | "siteAudit"
  | "experiments"
  | "creative"
  | "domainPresets"
  | "policyChecks"
  | "scheduledAudits"
  | "approvalGates"
  | "auditTrail";

export type CompareRowKey = CompareTextRowKey | CompareVideoRowKey;

const COMPARE_TEXT_PILLAR_ROWS: Record<ComparePillarKey, readonly CompareTextRowKey[]> = {
  language: [
    "fullTms",
    "branches",
    "repoContext",
    "qualityScoring",
    "reviewWorkflow",
    "costReports",
    "developerDelivery",
    "worksOnTop",
  ],
  culture: ["guidelines", "marketResearch", "aiVisibility", "siteAudit", "experiments", "creative"],
  regulation: ["domainPresets", "policyChecks", "scheduledAudits", "approvalGates", "auditTrail"],
};

/** Rows shown for each category. Video pages compare video, voice and creative work. */
export const COMPARE_PILLAR_ROWS_BY_CATEGORY: Record<
  CompareCategory,
  Record<ComparePillarKey, readonly CompareRowKey[]>
> = {
  tms: COMPARE_TEXT_PILLAR_ROWS,
  "machine-translation": COMPARE_TEXT_PILLAR_ROWS,
  "video-dubbing": COMPARE_VIDEO_PILLAR_ROWS,
};

/** How fully a product covers a row. Hyperlocalise rows are always "yes". */
export type CompareSupport = "yes" | "partial" | "no";

export type CompareCell = { support: CompareSupport; note: MessageDescriptor };

/** Row labels and the Hyperlocalise column. The same on every comparison. */
export const compareRowCopy: Record<
  CompareRowKey,
  { label: MessageDescriptor; hyperlocalise: MessageDescriptor }
> = {
  ...compareVideoRowCopy,
  fullTms: {
    label: defineMessage({
      defaultMessage: "Full translation management",
      id: "XPy6cCIKZa",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Projects, an editor, translation memory, glossaries, spellcheck and project templates, across 39 file formats plus Office and PDF.",
      id: "QN7obkkWAy",
      description: "Compare table Hyperlocalise cell for full translation management",
    }),
  },
  branches: {
    label: defineMessage({
      defaultMessage: "Version branches",
      id: "XUHwwWGd5C",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Branch any project for a release line, then sync, merge and protect it. Each branch is served over the CDN.",
      id: "SrFUY3Zdjn",
      description: "Compare table Hyperlocalise cell for version branches",
    }),
  },
  repoContext: {
    label: defineMessage({
      defaultMessage: "Ask about any string, with code context",
      id: "tgs0qbPMcK",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Translators ask the AI what a string means. It reads your GitHub, GitLab or Bitbucket repository to explain where and how the string is used.",
      id: "UsR7fJkjne",
      description: "Compare table Hyperlocalise cell for asking about a string with code context",
    }),
  },
  qualityScoring: {
    label: defineMessage({
      defaultMessage: "Quality checks and scoring",
      id: "1qs2SpLI5Y",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Rule-based QA plus MQM scoring. AI marks each error by type and severity, reviewers add or reclassify errors, and the score updates as you review.",
      id: "wzPJWqUJTS",
      description: "Compare table Hyperlocalise cell for quality checks and scoring",
    }),
  },
  reviewWorkflow: {
    label: defineMessage({
      defaultMessage: "Review workflow and vendors",
      id: "VYeHKH8Fkt",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Translate, proofread and post-edit tasks that run in order, translator queries, an issue board, and vendors limited to their own languages.",
      id: "8LSn/806wV",
      description: "Compare table Hyperlocalise cell for review workflow and vendors",
    }),
  },
  costReports: {
    label: defineMessage({
      defaultMessage: "Cost and vendor reports",
      id: "wMa2S70Sx8",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Word counts, memory match bands, time and AI spend, with rate cards that can pay vendors by how much they edited.",
      id: "owPtD7mb83",
      description: "Compare table Hyperlocalise cell for cost and vendor reports",
    }),
  },
  developerDelivery: {
    label: defineMessage({
      defaultMessage: "Developer workflow and delivery",
      id: "GJ6v0l+DaJ",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "API, CLI, MCP server, pull request checks, signed webhooks, and a web OTA SDK served from our CDN or your own S3 bucket.",
      id: "HqbH6ipzkZ",
      description: "Compare table Hyperlocalise cell for developer workflow and delivery",
    }),
  },
  worksOnTop: {
    label: defineMessage({
      defaultMessage: "Works with your existing TMS",
      id: "PjqA3xH6SI",
      description: "Compare table row label under Language",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Connect Crowdin, Lokalise or Smartling and work in Hyperlocalise on top, with no migration. Phrase connects for term bases, memories and workflow jobs.",
      id: "Xe3NG/iR/G",
      description: "Compare table Hyperlocalise cell for working with an existing TMS",
    }),
  },
  guidelines: {
    label: defineMessage({
      defaultMessage: "Guidelines from the docs you already have",
      id: "VQCooX94Bi",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Reads market notes and brand rules from Google Drive, Notion or SharePoint, and checks copy against them before it ships.",
      id: "6E4INkEgt1",
      description: "Compare table Hyperlocalise cell for guidelines from existing docs",
    }),
  },
  marketResearch: {
    label: defineMessage({
      defaultMessage: "Search research for each market",
      id: "h/KluNeqKq",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Keyword research, rank tracking and Search Console for every target market. Use the words people actually search for in your glossary.",
      id: "slo7A5XdiF",
      description: "Compare table Hyperlocalise cell for search research for each market",
    }),
  },
  aiVisibility: {
    label: defineMessage({
      defaultMessage: "AI visibility in each market",
      id: "fNEwAIoRFl",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "See how AI assistants answer questions about you in each market, and turn the gaps into guidance.",
      id: "sILRUvEv5r",
      description: "Compare table Hyperlocalise cell for AI visibility in each market",
    }),
  },
  siteAudit: {
    label: defineMessage({
      defaultMessage: "Live-site localisation audit",
      id: "aJn2l8YIF4",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Checks your live site in a real browser for right-to-left layout, CJK typography, text overflow, local formats and cultural misses.",
      id: "nlK/tu0yaB",
      description: "Compare table Hyperlocalise cell for the live-site localisation audit",
    }),
  },
  experiments: {
    label: defineMessage({
      defaultMessage: "Market experiments",
      id: "wyQwcLJqbm",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Ship a different feature or flow to one market with Hyperlab, measure it, then roll it out.",
      id: "JmQcGELejY",
      description: "Compare table Hyperlocalise cell for market experiments",
    }),
  },
  creative: {
    label: defineMessage({
      defaultMessage: "Images, video and voice",
      id: "Bge+NKaxJL",
      description: "Compare table row label under Culture",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Iris rewrites copy in images, subtitles and dubs video, and makes creative for each market. No add-on needed.",
      id: "e1dhzn7JhH",
      description: "Compare table Hyperlocalise cell for images, video and voice",
    }),
  },
  domainPresets: {
    label: defineMessage({
      defaultMessage: "Presets for regulated content",
      id: "rMW2QLhEnY",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Medical, legal and financial presets treat changed doses, terms and amounts as severe, raise the score bar, and send results to human review.",
      id: "nclJzSwdH2",
      description: "Compare table Hyperlocalise cell for presets for regulated content",
    }),
  },
  policyChecks: {
    label: defineMessage({
      defaultMessage: "Checks against your own policies",
      id: "4YSvx9wxE1",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Every draft is checked against the policy files legal already keeps, with the passage behind each finding.",
      id: "Yq6t3ilpG+",
      description: "Compare table Hyperlocalise cell for checks against your own policies",
    }),
  },
  scheduledAudits: {
    label: defineMessage({
      defaultMessage: "Scheduled compliance audits",
      id: "I3R57Zy/GW",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Automations audit your product and website on a schedule and raise an issue for anything off-policy.",
      id: "r+tNI1zCc2",
      description: "Compare table Hyperlocalise cell for scheduled compliance audits",
    }),
  },
  approvalGates: {
    label: defineMessage({
      defaultMessage: "Approval gates",
      id: "weZLX6e0Gt",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Critical findings hold publishing until an owner resolves them. Only the roles you choose can approve.",
      id: "TEj0Lz/u96",
      description: "Compare table Hyperlocalise cell for approval gates",
    }),
  },
  auditTrail: {
    label: defineMessage({
      defaultMessage: "Audit trail",
      id: "zEU4pogVWw",
      description: "Compare table row label under Regulation",
    }),
    hyperlocalise: defineMessage({
      defaultMessage:
        "Activity logs, revision history and segment locks show who changed what, and when.",
      id: "SGw0weKVAb",
      description: "Compare table Hyperlocalise cell for audit trail",
    }),
  },
};

const compareTextCompetitorCells: Record<
  CompareTextSlug,
  Record<CompareTextRowKey, CompareCell>
> = {
  crowdin: {
    fullTms: {
      support: "yes",
      note: defineMessage({
        defaultMessage:
          "Projects, an editor, translation memory and glossaries, across 50 formats.",
        id: "3NNIIgGO12",
        description: "Compare table Crowdin cell for full translation management",
      }),
    },
    branches: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Branches and string version history.",
        id: "neWkpSwiZQ",
        description: "Compare table Crowdin cell for version branches",
      }),
    },
    repoContext: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Screenshots and in-context editing. Developers can add code context with the CLI and coding agents.",
        id: "n1M6Sk3Nqd",
        description: "Compare table Crowdin cell for asking about a string with code context",
      }),
    },
    qualityScoring: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "50+ rule-based checks. MQM scoring needs the LQA marketplace app.",
        id: "hgGTRV1TBj",
        description: "Compare table Crowdin cell for quality checks and scoring",
      }),
    },
    reviewWorkflow: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Proofreading and tasks. Multi-step workflows and vendors are on Enterprise.",
        id: "255bCOVs8S",
        description: "Compare table Crowdin cell for review workflow and vendors",
      }),
    },
    costReports: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Cost estimates and contributor reports. Paying by edit distance isn't listed.",
        id: "UaWnQvLuHn",
        description: "Compare table Crowdin cell for cost and vendor reports",
      }),
    },
    developerDelivery: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "API, CLI, webhooks, and OTA SDKs for iOS and Android.",
        id: "L8FZEwA9Vx",
        description: "Compare table Crowdin cell for developer workflow and delivery",
      }),
    },
    worksOnTop: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Replaces your current TMS rather than working on top of it.",
        id: "avGbes68sd",
        description: "Compare table Crowdin cell for working with an existing TMS",
      }),
    },
    guidelines: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Style guides kept inside Crowdin. Docs in Drive or Notion aren't read.",
        id: "JgqwchmgRt",
        description: "Compare table Crowdin cell for guidelines from existing docs",
      }),
    },
    marketResearch: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "OtEc1KRK1p",
        description: "Compare table Crowdin cell for search research for each market",
      }),
    },
    aiVisibility: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "BdxNK9Z6Ta",
        description: "Compare table Crowdin cell for AI visibility in each market",
      }),
    },
    siteAudit: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "/V+pwbP4s9",
        description: "Compare table Crowdin cell for the live-site localisation audit",
      }),
    },
    experiments: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "5PQv1NwdB8",
        description: "Compare table Crowdin cell for market experiments",
      }),
    },
    creative: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Images are imported as files. Dubbing comes through third-party marketplace apps.",
        id: "8gpVEAY09s",
        description: "Compare table Crowdin cell for images, video and voice",
      }),
    },
    domainPresets: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "+0eFGBvsDG",
        description: "Compare table Crowdin cell for presets for regulated content",
      }),
    },
    policyChecks: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "AI flags harmful content on Enterprise. Checks against your own policy files aren't listed.",
        id: "L8eNSGa0D8",
        description: "Compare table Crowdin cell for checks against your own policies",
      }),
    },
    scheduledAudits: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "UgYPHikYr8",
        description: "Compare table Crowdin cell for scheduled compliance audits",
      }),
    },
    approvalGates: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Approval steps and roles. Custom workflows are on Enterprise.",
        id: "Yo1it6uVBH",
        description: "Compare table Crowdin cell for approval gates",
      }),
    },
    auditTrail: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "String history and activity reports.",
        id: "IXBhWaOf0Y",
        description: "Compare table Crowdin cell for audit trail",
      }),
    },
  },
  lokalise: {
    fullTms: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Keys, an editor, translation memory, glossaries and AI translation.",
        id: "NTpgmSoZI7",
        description: "Compare table Lokalise cell for full translation management",
      }),
    },
    branches: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Project branching with merge.",
        id: "80q2Tu4cAP",
        description: "Compare table Lokalise cell for version branches",
      }),
    },
    repoContext: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Screenshots and design tool context. Reading your code isn't listed.",
        id: "eDKhBXtZ7g",
        description: "Compare table Lokalise cell for asking about a string with code context",
      }),
    },
    qualityScoring: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "QA checks for placeholders, spelling and length.",
        id: "OeAnMUXiSx",
        description: "Compare table Lokalise cell for quality checks and scoring",
      }),
    },
    reviewWorkflow: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Tasks with review steps, and vendor teams.",
        id: "+agqEG7T3i",
        description: "Compare table Lokalise cell for review workflow and vendors",
      }),
    },
    costReports: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Usage and contributor statistics.",
        id: "veervHDXqT",
        description: "Compare table Lokalise cell for cost and vendor reports",
      }),
    },
    developerDelivery: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "API, CLI, webhooks and OTA SDKs for mobile.",
        id: "OOlG2swleR",
        description: "Compare table Lokalise cell for developer workflow and delivery",
      }),
    },
    worksOnTop: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Replaces your current TMS rather than working on top of it.",
        id: "QO1DkK5BJT",
        description: "Compare table Lokalise cell for working with an existing TMS",
      }),
    },
    guidelines: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Style guides and descriptions kept inside Lokalise.",
        id: "LEc+VOx5cP",
        description: "Compare table Lokalise cell for guidelines from existing docs",
      }),
    },
    marketResearch: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "fI6ezhpbbd",
        description: "Compare table Lokalise cell for search research for each market",
      }),
    },
    aiVisibility: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "PWCNw/zCAk",
        description: "Compare table Lokalise cell for AI visibility in each market",
      }),
    },
    siteAudit: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "YrElvKZJJV",
        description: "Compare table Lokalise cell for the live-site localisation audit",
      }),
    },
    experiments: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "nhJ7xjMr8G",
        description: "Compare table Lokalise cell for market experiments",
      }),
    },
    creative: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Design tool plugins. Video and voice aren't listed.",
        id: "nmlvgGq05l",
        description: "Compare table Lokalise cell for images, video and voice",
      }),
    },
    domainPresets: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "zxfci5tamc",
        description: "Compare table Lokalise cell for presets for regulated content",
      }),
    },
    policyChecks: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "wk0IYo8oA7",
        description: "Compare table Lokalise cell for checks against your own policies",
      }),
    },
    scheduledAudits: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "KX2sg1Vg+7",
        description: "Compare table Lokalise cell for scheduled compliance audits",
      }),
    },
    approvalGates: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Review tasks and roles.",
        id: "iplL7N7Khr",
        description: "Compare table Lokalise cell for approval gates",
      }),
    },
    auditTrail: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Translation history for each key.",
        id: "J3+Nl8EaXA",
        description: "Compare table Lokalise cell for audit trail",
      }),
    },
  },
  phrase: {
    fullTms: {
      support: "yes",
      note: defineMessage({
        defaultMessage:
          "Phrase TMS and Phrase Strings: a CAT editor, translation memory and term bases, across 50+ formats.",
        id: "LGrzkkYeHf",
        description: "Compare table Phrase cell for full translation management",
      }),
    },
    branches: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Branching in Phrase Strings, on Business plans and above.",
        id: "UIVDFeShi4",
        description: "Compare table Phrase cell for version branches",
      }),
    },
    repoContext: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Screenshots and in-context preview. Reading your code isn't listed.",
        id: "vnzuIxwAXx",
        description: "Compare table Phrase cell for asking about a string with code context",
      }),
    },
    qualityScoring: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Rule-based QA plus QPS, an AI score for each segment based on MQM.",
        id: "6XkJOaVaum",
        description: "Compare table Phrase cell for quality checks and scoring",
      }),
    },
    reviewWorkflow: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Custom workflows, vendor management and job bidding.",
        id: "vRvhe9jCjZ",
        description: "Compare table Phrase cell for review workflow and vendors",
      }),
    },
    costReports: {
      support: "yes",
      note: defineMessage({
        defaultMessage:
          "Dashboards for cost, savings and leverage. Exporting to a data warehouse is an add-on.",
        id: "e296qwjEWW",
        description: "Compare table Phrase cell for cost and vendor reports",
      }),
    },
    developerDelivery: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "API, CLI, webhooks, and OTA for mobile and web in Phrase Strings.",
        id: "FaT8iwYWcg",
        description: "Compare table Phrase cell for developer workflow and delivery",
      }),
    },
    worksOnTop: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Replaces your current TMS rather than working on top of it.",
        id: "UBWIDq1vXb",
        description: "Compare table Phrase cell for working with an existing TMS",
      }),
    },
    guidelines: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Style guides and quality profiles kept inside Phrase.",
        id: "a9FmM9DKyu",
        description: "Compare table Phrase cell for guidelines from existing docs",
      }),
    },
    marketResearch: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "BikZtX8jpt",
        description: "Compare table Phrase cell for search research for each market",
      }),
    },
    aiVisibility: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "g5NhKKeEVm",
        description: "Compare table Phrase cell for AI visibility in each market",
      }),
    },
    siteAudit: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "aOEtKu9kX1",
        description: "Compare table Phrase cell for the live-site localisation audit",
      }),
    },
    experiments: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "hbaIlBY7cG",
        description: "Compare table Phrase cell for market experiments",
      }),
    },
    creative: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Subtitles and AI dubbing in Phrase Studio, a paid add-on. Image localisation isn't listed.",
        id: "ypjSNIJ6Gu",
        description: "Compare table Phrase cell for images, video and voice",
      }),
    },
    domainPresets: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "BEgYM3yo9I",
        description: "Compare table Phrase cell for presets for regulated content",
      }),
    },
    policyChecks: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Mentions market compliance rules. Checks against your own policy files aren't listed.",
        id: "16RLOUd9ss",
        description: "Compare table Phrase cell for checks against your own policies",
      }),
    },
    scheduledAudits: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "F4KVVOC5JT",
        description: "Compare table Phrase cell for scheduled compliance audits",
      }),
    },
    approvalGates: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Role-based access, review steps and QPS score thresholds.",
        id: "u/rAFnngqs",
        description: "Compare table Phrase cell for approval gates",
      }),
    },
    auditTrail: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Audit logging and login history.",
        id: "BgXPuTvy6Z",
        description: "Compare table Phrase cell for audit trail",
      }),
    },
  },
  smartling: {
    fullTms: {
      support: "yes",
      note: defineMessage({
        defaultMessage:
          "A CAT tool, translation memory and glossary. Memory is kept for 180 days on the Core plan.",
        id: "zTBpH29pk9",
        description: "Compare table Smartling cell for full translation management",
      }),
    },
    branches: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "lmVyC3xsy3",
        description: "Compare table Smartling cell for version branches",
      }),
    },
    repoContext: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Visual context previews. Reading your code isn't listed.",
        id: "J6hM1xxJng",
        description: "Compare table Smartling cell for asking about a string with code context",
      }),
    },
    qualityScoring: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Real-time QA checks plus an AI quality agent that scores against MQM.",
        id: "9OGxdNM8MA",
        description: "Compare table Smartling cell for quality checks and scoring",
      }),
    },
    reviewWorkflow: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Standard workflows on Core. Custom workflows and your own translators are on Enterprise.",
        id: "jXMpujpnlZ",
        description: "Compare table Smartling cell for review workflow and vendors",
      }),
    },
    costReports: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Workflow speed, memory savings and cost estimates.",
        id: "kc6CYEleqs",
        description: "Compare table Smartling cell for cost and vendor reports",
      }),
    },
    developerDelivery: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "API, SDKs, a CLI and signed webhooks. OTA delivery isn't listed.",
        id: "CKz3KVWEJL",
        description: "Compare table Smartling cell for developer workflow and delivery",
      }),
    },
    worksOnTop: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Replaces your current TMS rather than working on top of it.",
        id: "SrpEqloLh0",
        description: "Compare table Smartling cell for working with an existing TMS",
      }),
    },
    guidelines: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Style guides and AI style rules kept inside Smartling.",
        id: "89nTHWt4qP",
        description: "Compare table Smartling cell for guidelines from existing docs",
      }),
    },
    marketResearch: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Multilingual SEO is sold as a service.",
        id: "+970pfpcNm",
        description: "Compare table Smartling cell for search research for each market",
      }),
    },
    aiVisibility: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "mDXBFEUSHi",
        description: "Compare table Smartling cell for AI visibility in each market",
      }),
    },
    siteAudit: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed. Its website proxy translates pages rather than auditing them.",
        id: "8YN7sKwtsY",
        description: "Compare table Smartling cell for the live-site localisation audit",
      }),
    },
    experiments: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "l+7NlLyT9G",
        description: "Compare table Smartling cell for market experiments",
      }),
    },
    creative: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Subtitling and voice-over are human services. Adobe and Figma connectors handle design files.",
        id: "fJsJ6erjDq",
        description: "Compare table Smartling cell for images, video and voice",
      }),
    },
    domainPresets: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Regulated content is handled through its human translation services.",
        id: "qJSRQEx3zu",
        description: "Compare table Smartling cell for presets for regulated content",
      }),
    },
    policyChecks: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "G9wAZ+12JK",
        description: "Compare table Smartling cell for checks against your own policies",
      }),
    },
    scheduledAudits: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "2jIB5wMsaT",
        description: "Compare table Smartling cell for scheduled compliance audits",
      }),
    },
    approvalGates: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Standard roles on Core. Fully custom roles are on Enterprise.",
        id: "m4bPLwPU5r",
        description: "Compare table Smartling cell for approval gates",
      }),
    },
    auditTrail: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Issue tracking and reporting. Audit logs aren't listed.",
        id: "N20qXYVAnr",
        description: "Compare table Smartling cell for audit trail",
      }),
    },
  },
  deepl: {
    fullTms: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Machine translation, glossaries and document translation. No projects, memory or review workflow.",
        id: "nQJgQf1U1u",
        description: "Compare table DeepL cell for full translation management",
      }),
    },
    branches: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not part of a translation engine.",
        id: "k5DqDzZ/V3",
        description: "Compare table DeepL cell for version branches",
      }),
    },
    repoContext: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "extxz4pls8",
        description: "Compare table DeepL cell for asking about a string with code context",
      }),
    },
    qualityScoring: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Returns translations without QA checks or a quality score.",
        id: "fbDRVz3ymz",
        description: "Compare table DeepL cell for quality checks and scoring",
      }),
    },
    reviewWorkflow: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not part of a translation engine.",
        id: "oyjndEHhzt",
        description: "Compare table DeepL cell for review workflow and vendors",
      }),
    },
    costReports: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Usage reporting for the API and team accounts.",
        id: "D24Wd1WJmm",
        description: "Compare table DeepL cell for cost and vendor reports",
      }),
    },
    developerDelivery: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "A fast translation API. No CDN or OTA delivery.",
        id: "IqMg2t+f0f",
        description: "Compare table DeepL cell for developer workflow and delivery",
      }),
    },
    worksOnTop: {
      support: "yes",
      note: defineMessage({
        defaultMessage: "Available as an engine inside most TMSs, including Hyperlocalise.",
        id: "QHms2fj719",
        description: "Compare table DeepL cell for working with an existing TMS",
      }),
    },
    guidelines: {
      support: "partial",
      note: defineMessage({
        defaultMessage: "Glossaries and formality settings. Docs in Drive or Notion aren't read.",
        id: "pvn9n3RsYF",
        description: "Compare table DeepL cell for guidelines from existing docs",
      }),
    },
    marketResearch: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "Vlzz9eu5Qq",
        description: "Compare table DeepL cell for search research for each market",
      }),
    },
    aiVisibility: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "GsAIULtxKF",
        description: "Compare table DeepL cell for AI visibility in each market",
      }),
    },
    siteAudit: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "qmG3DpLGwn",
        description: "Compare table DeepL cell for the live-site localisation audit",
      }),
    },
    experiments: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "x9Q8Ink2Bq",
        description: "Compare table DeepL cell for market experiments",
      }),
    },
    creative: {
      support: "partial",
      note: defineMessage({
        defaultMessage:
          "Translates text in documents and images, and live speech with DeepL Voice. Dubbing isn't listed.",
        id: "GYW+xcIv0o",
        description: "Compare table DeepL cell for images, video and voice",
      }),
    },
    domainPresets: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "eKnRyo86h9",
        description: "Compare table DeepL cell for presets for regulated content",
      }),
    },
    policyChecks: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "wUoXbOnY9u",
        description: "Compare table DeepL cell for checks against your own policies",
      }),
    },
    scheduledAudits: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "+rt+dY7w3h",
        description: "Compare table DeepL cell for scheduled compliance audits",
      }),
    },
    approvalGates: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not part of a translation engine.",
        id: "bcP3Vc3lOc",
        description: "Compare table DeepL cell for approval gates",
      }),
    },
    auditTrail: {
      support: "no",
      note: defineMessage({
        defaultMessage: "Not listed.",
        id: "VgAxqMVcbt",
        description: "Compare table DeepL cell for audit trail",
      }),
    },
  },
};

/** Each competitor's cells, for the rows of its own category. */
export const compareCompetitorCells: Record<
  CompareSlug,
  Partial<Record<CompareRowKey, CompareCell>>
> = {
  ...compareTextCompetitorCells,
  ...compareVideoCompetitorCells,
};
