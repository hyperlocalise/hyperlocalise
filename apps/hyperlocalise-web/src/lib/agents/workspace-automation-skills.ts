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
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import type {
  WorkspaceAutomationToolConfig,
  WorkspaceAutomationTriggerConfig,
} from "./workspace-automation-types";

export const WORKSPACE_AUTOMATION_SKILL_TOOLS = [
  "use_github_repository",
  "use_crowdin",
  "use_web_search",
  "run_contentful_translation",
  "import_intercom_articles",
  "push_intercom_translations",
  "import_sanity_documents",
  "push_sanity_translations",
  "import_webflow_items",
  "push_webflow_translations",
  "import_storyblok_stories",
  "push_storyblok_translations",
  "import_zendesk_articles",
  "push_zendesk_translations",
  "import_notion_pages",
  "push_notion_translations",
  "import_google_drive_files",
  "push_google_drive_translations",
  "import_braze_templates",
  "push_braze_templates",
  "import_braze_campaigns",
  "push_braze_campaigns",
  "import_customer_io_campaigns",
  "push_customer_io_campaigns",
  "import_iterable_templates",
  "push_iterable_templates",
  "import_loops_emails",
  "push_loops_emails",
  "import_hubspot_content",
  "push_hubspot_content",
  "import_mailchimp_content",
  "push_mailchimp_content",
  "create_native_tms_job",
  "assign_translate_with_agent",
  "list_issues",
  "create_issue",
  "notify_slack",
  "notify_email",
  "notify_github_comment",
] as const;

export type WorkspaceAutomationSkillTool = (typeof WORKSPACE_AUTOMATION_SKILL_TOOLS)[number];

export type WorkspaceAutomationSkillTrigger = WorkspaceAutomationTriggerConfig["mode"];

/** One term, or alternatives for the same idea that count as a single match. */
export type WorkspaceAutomationKeywordTerm = string | readonly string[];

/**
 * Terms matched as whole words against what the user typed. A strong term suggests the item on
 * its own; weak terms only count when two different ones match.
 */
export type WorkspaceAutomationKeywords = {
  strong: readonly WorkspaceAutomationKeywordTerm[];
  weak: readonly WorkspaceAutomationKeywordTerm[];
  /** Strong signals that are not plain words, such as an email address. */
  patterns?: readonly RegExp[];
};

/**
 * A suggestion is only an offer, so a wrong one costs less than a missing one: naming a pull
 * request suggests both reading it and commenting on it.
 */
const PULL_REQUEST_KEYWORDS = ["pull request", "pr"] as const;

/** Shared by everything that reads a repository, so naming a repository alone suggests nothing. */
export const REPOSITORY_KEYWORDS = ["github", "repo", "repository"] as const;

export const WORKSPACE_AUTOMATION_SKILL_CATEGORIES = [
  "review",
  "research",
  "translate",
  "report",
] as const;
/** What the skill does for the run: check your content, look outside it, translate, or send results out. */
export type WorkspaceAutomationSkillCategory =
  (typeof WORKSPACE_AUTOMATION_SKILL_CATEGORIES)[number];

export type WorkspaceAutomationSkill = {
  /** Also the file name of the procedure under the workspace agent's skills folder. */
  id: string;
  name: string;
  category: WorkspaceAutomationSkillCategory;
  description: string;
  /** Plain statement of what attaching the skill lets the automation touch. */
  grants: string;
  tools: readonly WorkspaceAutomationSkillTool[];
  triggers: readonly WorkspaceAutomationSkillTrigger[];
  sharedSkills: readonly string[];
  keywords: WorkspaceAutomationKeywords;
  /** What the skill does that cannot be undone. The user confirms this before it is attached. */
  risk?: string;
};

const REPOSITORY_TRIGGERS = ["manual", "scheduled", "github"] as const;
/** Every trigger whose runs go through the orchestrator. Web chat runs a different agent. */
const ORCHESTRATED_TRIGGERS = [
  "manual",
  "scheduled",
  "github",
  "contentful",
  "source_upload",
  "google_drive",
] as const;

export const WORKSPACE_AUTOMATION_SKILLS: readonly WorkspaceAutomationSkill[] = [
  {
    id: "review-translation-changes",
    name: "Review translation changes",
    category: "review",
    description:
      "Review recent repository changes key by key for localisation and translation risk.",
    grants: "Reads the connected GitHub repository. Changes nothing.",
    tools: ["use_github_repository"],
    triggers: REPOSITORY_TRIGGERS,
    sharedSkills: ["translation-review"],
    keywords: {
      strong: [
        "translation review",
        ["localisation review", "localization review"],
        ["code review", "review code", "review changes"],
        ["hard coded", "hardcoded"],
        "missing translation",
        "placeholder",
        "icu",
        PULL_REQUEST_KEYWORDS,
      ],
      weak: [["review", "audit"], ["commit", "diff"], "i18n", "risk", REPOSITORY_KEYWORDS],
    },
  },
  {
    id: "summarize-localisation-changes",
    name: "Summarise localisation changes",
    category: "review",
    description: "Write a short digest of localisation-related changes in the repository.",
    grants: "Reads the connected GitHub repository. Changes nothing.",
    tools: ["use_github_repository"],
    triggers: REPOSITORY_TRIGGERS,
    sharedSkills: [],
    keywords: {
      strong: [
        "changelog",
        "what changed",
        ["summarise changes", "summarize changes", "summary of changes"],
        ["localisation changes", "localization changes"],
      ],
      weak: [
        ["summarise", "summarize", "summary", "digest", "recap", "briefing"],
        ["commit", "change"],
        REPOSITORY_KEYWORDS,
      ],
    },
  },
  {
    id: "check-crowdin-concordance",
    name: "Check against Crowdin",
    category: "review",
    description:
      "Check strings under review against the Crowdin glossary, translation memory and style guide.",
    grants: "Reads your Crowdin project. Changes nothing.",
    tools: ["use_crowdin"],
    triggers: ORCHESTRATED_TRIGGERS,
    sharedSkills: ["crowdin-concordance-review"],
    keywords: {
      strong: ["crowdin", "concordance"],
      weak: [
        ["glossary", "glossaries", "terminology"],
        ["translation memory", "tm"],
        "style guide",
      ],
    },
  },
  {
    id: "research-web",
    name: "Research the web",
    category: "research",
    description:
      "Search the live web for competitor, market and localisation changes, with sources.",
    grants: "Searches the public web. Changes nothing.",
    tools: ["use_web_search"],
    triggers: ORCHESTRATED_TRIGGERS,
    sharedSkills: [],
    keywords: {
      strong: [
        ["web search", "search the web", "search the internet"],
        "research",
        "competitor",
        "news",
      ],
      weak: ["market", "pricing", "trend", "industry", ["source", "citation"], "latest"],
    },
  },
  {
    id: "translate-uploaded-source",
    name: "Translate uploaded source files",
    category: "translate",
    description:
      "Create a translation job for each uploaded source file and translate it with the Hyperlocalise agent.",
    grants: "Creates translation jobs in the project and assigns them to the Hyperlocalise agent.",
    tools: ["create_native_tms_job", "assign_translate_with_agent"],
    triggers: ["source_upload"],
    sharedSkills: [],
    keywords: {
      strong: [
        ["source upload", "uploaded file", "uploaded source", "source file"],
        "translation job",
        ["create job", "create a job"],
        "translate with agent",
      ],
      weak: [["upload", "uploaded"], "translate", "target locale"],
    },
  },
  {
    id: "translate-webflow-items",
    name: "Translate Webflow CMS items",
    category: "translate",
    description:
      "Import Webflow CMS collection items into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads Webflow CMS items, writes JSON source files and native jobs. Push writes staged localized variants when you run Push to Webflow.",
    tools: ["import_webflow_items", "push_webflow_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["webflow", "cms"],
      weak: ["collection", "items", "import", "translate"],
    },
  },
  {
    id: "translate-storyblok-stories",
    name: "Translate Storyblok stories",
    category: "translate",
    description:
      "Import Storyblok stories into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads Storyblok stories through translation export, writes JSON source files and native jobs. Push writes field-level translations when you run Push to Storyblok.",
    tools: ["import_storyblok_stories", "push_storyblok_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["storyblok"],
      weak: ["stories", "story", "cms", "import", "translate"],
    },
  },
  {
    id: "translate-zendesk-articles",
    name: "Translate Zendesk articles",
    category: "translate",
    description:
      "Import Zendesk help center articles into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads help center articles, sections and categories, writes source files and native jobs. Push saves translations in the help center when you run Push to Zendesk.",
    tools: ["import_zendesk_articles", "push_zendesk_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["zendesk"],
      weak: ["help center", "articles", "article", "support", "help", "import", "translate"],
    },
  },
  {
    id: "translate-notion-pages",
    name: "Translate Notion pages",
    category: "translate",
    description:
      "Import Notion pages and the rows of databases into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads the chosen pages and databases, writes source files and native jobs. Push writes each translation to a page of its own in Notion when you run Push to Notion.",
    tools: ["import_notion_pages", "push_notion_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["notion"],
      weak: ["page", "pages", "wiki", "database", "docs", "import", "translate"],
    },
  },
  {
    id: "translate-sanity-documents",
    name: "Translate Sanity documents",
    category: "translate",
    description:
      "Import Sanity documents into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads Sanity documents, writes JSON source files and native jobs. Push writes Sanity drafts when you run Push to Sanity.",
    tools: ["import_sanity_documents", "push_sanity_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["sanity", "headless cms"],
      weak: ["document", "documents", "cms", "import", "translate"],
    },
  },
  {
    id: "translate-google-drive-files",
    name: "Translate Google Drive files",
    category: "translate",
    description:
      "Import Google Docs, Sheets, Slides, and other Hyperlocalise source files from connected Drive folders or files into a project and push translations back using the chosen Translation output.",
    grants:
      "Reads and writes Google Drive files for connected folders. Imports source files into the Content editor and writes copies as [vi-VN] overview.docx, overview [vi-VN].docx, overview_vi-VN.docx, or vi-VN/overview.docx.",
    tools: ["import_google_drive_files", "push_google_drive_translations"],
    triggers: ["google_drive", "manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["google drive", "drive folder", "google docs"],
      weak: ["docx", "sheet", "slides", "import", "translate"],
    },
  },
  {
    id: "translate-intercom-articles",
    name: "Translate Intercom Help Center articles",
    category: "translate",
    description:
      "Import Intercom Help Center articles into a project, open native translation jobs, and push approved translations on demand.",
    grants:
      "Reads Intercom articles, writes markdown source files and native jobs. Push writes Intercom drafts when you run Push to Intercom.",
    tools: ["import_intercom_articles", "push_intercom_translations"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["intercom", "help center", "help centre"],
      weak: ["article", "articles", "knowledge base", "import", "translate"],
    },
  },
  {
    id: "translate-braze-email-templates",
    name: "Translate Braze Email Templates",
    category: "translate",
    description:
      "Import Braze email templates and Content Blocks into a native project, translate HTML, and push locale-suffixed library copies.",
    grants:
      "Reads Braze templates, writes HTML source files and native jobs. Push creates locale-suffixed copies and never changes the source template.",
    tools: ["import_braze_templates", "push_braze_templates"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["braze", "email template", "content block"],
      weak: ["template", "email", "import", "translate"],
    },
  },
  {
    id: "translate-braze-campaigns",
    name: "Translate Braze Campaigns & Canvas",
    category: "translate",
    description:
      "Import tagged draft campaign and Canvas message variations as JSON, then push approved locales through the Braze Translation API.",
    grants:
      "Reads Braze campaigns and Canvas, writes JSON translation maps and native jobs. Push writes approved locales only and never publishes.",
    tools: ["import_braze_campaigns", "push_braze_campaigns"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["braze campaign", "braze canvas", "translation tag", "canvas step"],
      weak: ["campaign", "canvas", "import", "translate"],
    },
  },
  {
    id: "translate-iterable-templates",
    name: "Translate Iterable Templates & Snippets",
    category: "translate",
    description:
      "Import Iterable email, in-app, push, and SMS templates plus snippets, then push approved locales back to Iterable.",
    grants:
      "Reads Iterable templates, writes source files and native jobs. Push updates template locales or locale-suffixed snippets and never sends campaigns.",
    tools: ["import_iterable_templates", "push_iterable_templates"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["iterable", "snippet", "in-app template"],
      weak: ["email template", "push template", "sms", "import", "translate"],
    },
  },
  {
    id: "translate-customer-io-campaigns",
    name: "Translate Customer.io Campaigns, Broadcasts, Newsletters & Transactional",
    category: "translate",
    description:
      "Import Customer.io campaign, broadcast, newsletter, and transactional message actions as JSON, then push approved locales back to Customer.io.",
    grants:
      "Reads Customer.io campaigns, broadcasts, newsletters, and transactional messages, writes JSON translation maps and native jobs. Push writes approved locales only and never publishes or sends.",
    tools: ["import_customer_io_campaigns", "push_customer_io_campaigns"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["customer.io", "customerio", "broadcast", "newsletter"],
      weak: ["campaign", "transactional", "import", "translate"],
    },
  },
  {
    id: "translate-loops-emails",
    name: "Translate Loops Emails",
    category: "translate",
    description:
      "Import Loops transactional, campaign, and workflow emails as HTML, then push approved locales as unpublished locale copies.",
    grants:
      "Reads Loops emails, writes HTML source files and native jobs. Push creates unpublished locale copies and never changes the source email.",
    tools: ["import_loops_emails", "push_loops_emails"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["loops", "loops email", "transactional email"],
      weak: ["campaign", "workflow", "email", "import", "translate"],
    },
  },
  {
    id: "translate-mailchimp-content",
    name: "Translate Mailchimp content",
    category: "translate",
    description:
      "Import Mailchimp campaigns and HTML user templates, then push approved locales as draft copies.",
    grants:
      "Reads Mailchimp campaigns and importable HTML templates, writes HTML source files and native jobs. Drag-and-drop saved templates are skipped (use campaign import). Push creates draft campaigns or HTML templates named with the locale suffix and never sends or schedules.",
    tools: ["import_mailchimp_content", "push_mailchimp_content"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["mailchimp", "mailchimp campaign", "mailchimp template"],
      weak: ["email", "newsletter", "import", "translate"],
    },
  },
  {
    id: "translate-hubspot-content",
    name: "Translate HubSpot content",
    category: "translate",
    description:
      "Import HubSpot marketing emails, forms, blog posts, landing pages, and website pages, then push approved locales as unpublished copies.",
    grants:
      "Reads HubSpot emails, forms, blog posts, landing pages, and website pages, writes source files and native jobs. Push creates locale copies and never changes or publishes the source.",
    tools: ["import_hubspot_content", "push_hubspot_content"],
    triggers: ["manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: [
        "hubspot",
        "hubspot email",
        "hubspot form",
        "hubspot blog",
        "landing page",
        "website page",
        "message template",
      ],
      weak: ["email", "form", "blog", "import", "translate"],
    },
  },
  {
    id: "translate-contentful-entries",
    name: "Translate Contentful entries",
    category: "translate",
    description: "Translate Contentful entries, run QA and write localized drafts for review.",
    grants: "Reads Contentful entries and writes localized drafts. Never publishes.",
    tools: ["run_contentful_translation"],
    triggers: ["contentful", "manual", "scheduled"],
    sharedSkills: [],
    keywords: {
      strong: ["contentful"],
      weak: [
        "cms",
        ["entry", "entries"],
        ["article", "help center", "help centre"],
        "rich text",
        "draft",
        "translate",
      ],
    },
  },
  {
    id: "file-issues-for-findings",
    name: "File issues for findings",
    category: "report",
    description:
      "Check the project's open Queries issues, then file one issue for each new finding.",
    grants: "Reads and creates Queries issues in the project, up to 20 in a run.",
    tools: ["list_issues", "create_issue"],
    triggers: ORCHESTRATED_TRIGGERS,
    sharedSkills: [],
    keywords: {
      strong: [["open issue", "existing issue", "list issues"]],
      weak: ["queries", "ticket", "issue", ["backlog", "triage"], ["track", "follow up"]],
      // "open a new issue", "file tickets", "raise a query": a verb, a few filler words, the noun.
      patterns: [
        /(?<![\p{L}\p{N}])(?:open(?:s|ing)?|creat(?:e|es|ing)|fil(?:e|es|ing)|rais(?:e|es|ing)|log(?:s|ging)?|submit(?:s|ting)?)[\s-]+(?:(?:a|an|the|new|one|another|separate)[\s-]+){0,3}(?:issues?|tickets?|query|queries)(?![\p{L}\p{N}])/iu,
      ],
    },
  },
  {
    id: "post-to-slack",
    name: "Post results to Slack",
    category: "report",
    description: "Post the outcome of each run to a Slack channel.",
    grants: "Posts messages to the Slack channel you choose.",
    tools: ["notify_slack"],
    triggers: ORCHESTRATED_TRIGGERS,
    sharedSkills: [],
    keywords: {
      strong: ["slack"],
      weak: ["channel", ["notify", "alert", "ping"]],
      patterns: [/(?<![\p{L}\p{N}])#[a-z][a-z0-9_-]+/iu],
    },
  },
  {
    id: "email-results",
    name: "Email results",
    category: "report",
    description: "Email the outcome of each run to the people you list.",
    grants: "Sends email from your connected sender to the recipients you list.",
    tools: ["notify_email"],
    triggers: ORCHESTRATED_TRIGGERS,
    sharedSkills: [],
    keywords: {
      strong: [["email", "e-mail"], "inbox"],
      weak: ["recipient", ["notify", "alert"]],
      patterns: [/[\w.+-]+@[\w-]+\.[\w.-]+/u],
    },
    risk: "Emails are sent as soon as a run finishes and cannot be recalled. They go from your connected sender to every recipient you list, and the agent writes the text.",
  },
  {
    id: "comment-on-pull-request",
    name: "Comment on the pull request",
    category: "report",
    description: "Post findings as one pull request comment and keep it up to date.",
    grants: "Posts one comment on the pull request and updates it in place.",
    tools: ["notify_github_comment"],
    triggers: ["github"],
    sharedSkills: [],
    keywords: {
      strong: [PULL_REQUEST_KEYWORDS, "sticky comment"],
      weak: ["comment", "merge"],
    },
  },
];

export const MAX_WORKSPACE_AUTOMATION_SKILLS = WORKSPACE_AUTOMATION_SKILLS.length;

/** Document/CMS translation skills that each take over the orchestrator plan. */
export const CMS_TRANSLATION_SKILL_IDS = [
  "translate-webflow-items",
  "translate-storyblok-stories",
  "translate-zendesk-articles",
  "translate-notion-pages",
  "translate-sanity-documents",
  "translate-google-drive-files",
  "translate-intercom-articles",
  "translate-braze-email-templates",
  "translate-braze-campaigns",
  "translate-customer-io-campaigns",
  "translate-iterable-templates",
  "translate-hubspot-content",
  "translate-mailchimp-content",
  "translate-loops-emails",
  "translate-contentful-entries",
] as const;

export function isCmsTranslationSkillId(skillId: string): boolean {
  return (CMS_TRANSLATION_SKILL_IDS as readonly string[]).includes(skillId);
}

export function hasConflictingCmsTranslationSkills(skillIds: readonly string[]): boolean {
  return new Set(skillIds.filter(isCmsTranslationSkillId)).size > 1;
}

export function cmsTranslationSkillConflictsWith(
  skillIds: readonly string[],
  skillId: string,
): boolean {
  if (!isCmsTranslationSkillId(skillId)) {
    return false;
  }
  return skillIds.some((attached) => attached !== skillId && isCmsTranslationSkillId(attached));
}

export function getWorkspaceAutomationSkill(skillId: string): WorkspaceAutomationSkill | null {
  return WORKSPACE_AUTOMATION_SKILLS.find((skill) => skill.id === skillId) ?? null;
}

/** Known skills for the given ids, in the order given, without duplicates. */
export function resolveWorkspaceAutomationSkills(
  skillIds: readonly string[],
): WorkspaceAutomationSkill[] {
  return [...new Set(skillIds)]
    .map((skillId) => getWorkspaceAutomationSkill(skillId))
    .filter((skill): skill is WorkspaceAutomationSkill => skill !== null);
}

/** Integrations a skill's tools reach. A tool with none needs nothing connected. */
export type WorkspaceAutomationSkillIntegration =
  | "github"
  | "crowdin"
  | "contentful"
  | "intercom"
  | "google_drive"
  | "sanity"
  | "webflow"
  | "storyblok"
  | "zendesk"
  | "notion"
  | "braze"
  | "customer_io"
  | "iterable"
  | "loops"
  | "hubspot"
  | "mailchimp"
  | "slack"
  | "email";

const SKILL_TOOL_INTEGRATIONS: Record<
  WorkspaceAutomationSkillTool,
  WorkspaceAutomationSkillIntegration | null
> = {
  use_github_repository: "github",
  use_crowdin: "crowdin",
  use_web_search: null,
  run_contentful_translation: "contentful",
  import_intercom_articles: "intercom",
  push_intercom_translations: "intercom",
  import_sanity_documents: "sanity",
  push_sanity_translations: "sanity",
  import_webflow_items: "webflow",
  push_webflow_translations: "webflow",
  import_storyblok_stories: "storyblok",
  push_storyblok_translations: "storyblok",
  import_zendesk_articles: "zendesk",
  push_zendesk_translations: "zendesk",
  import_notion_pages: "notion",
  push_notion_translations: "notion",
  import_google_drive_files: "google_drive",
  push_google_drive_translations: "google_drive",
  import_braze_templates: "braze",
  push_braze_templates: "braze",
  import_braze_campaigns: "braze",
  push_braze_campaigns: "braze",
  import_customer_io_campaigns: "customer_io",
  push_customer_io_campaigns: "customer_io",
  import_iterable_templates: "iterable",
  push_iterable_templates: "iterable",
  import_loops_emails: "loops",
  push_loops_emails: "loops",
  import_hubspot_content: "hubspot",
  push_hubspot_content: "hubspot",
  import_mailchimp_content: "mailchimp",
  push_mailchimp_content: "mailchimp",
  create_native_tms_job: null,
  assign_translate_with_agent: null,
  list_issues: null,
  create_issue: null,
  notify_slack: "slack",
  notify_email: "email",
  notify_github_comment: "github",
};

/**
 * Whether each integration is connected. Only an explicit `false` counts as not connected, so a
 * status that is still loading, or failed to load, does not block anything.
 */
export type WorkspaceAutomationSkillConnections = Partial<
  Record<WorkspaceAutomationSkillIntegration, boolean>
>;

/** Integrations the skill needs that are known to be disconnected. */
export function listMissingWorkspaceAutomationSkillIntegrations(
  skill: WorkspaceAutomationSkill,
  connections: WorkspaceAutomationSkillConnections,
): WorkspaceAutomationSkillIntegration[] {
  const needed = skill.tools
    .map((tool) => SKILL_TOOL_INTEGRATIONS[tool])
    .filter(
      (integration): integration is WorkspaceAutomationSkillIntegration => integration !== null,
    );
  return [...new Set(needed)].filter((integration) => connections[integration] === false);
}

/** Names of the attached skills that declare each tool. */
export function listWorkspaceAutomationSkillNamesByTool(
  skillIds: readonly string[],
): Map<WorkspaceAutomationSkillTool, string[]> {
  const namesByTool = new Map<WorkspaceAutomationSkillTool, string[]>();
  for (const skill of resolveWorkspaceAutomationSkills(skillIds)) {
    for (const tool of skill.tools) {
      namesByTool.set(tool, [...(namesByTool.get(tool) ?? []), skill.name]);
    }
  }
  return namesByTool;
}

export function workspaceAutomationSkillSupportsTrigger(
  skill: WorkspaceAutomationSkill,
  trigger: WorkspaceAutomationSkillTrigger,
): boolean {
  return skill.triggers.includes(trigger);
}

export function listWorkspaceAutomationSkillTools(
  skillIds: readonly string[],
): WorkspaceAutomationSkillTool[] {
  return [
    ...new Set(resolveWorkspaceAutomationSkills(skillIds).flatMap((skill) => [...skill.tools])),
  ];
}

export type WorkspaceAutomationSkillValidationCode =
  | "skill_not_found"
  | "skill_trigger_incompatible"
  | "skill_tools_required"
  | "cms_translation_skills_exclusive";

/** First problem with the attached skills, or null when they fit the trigger and tool config. */
export function validateWorkspaceAutomationSkills(input: {
  skillIds: readonly string[];
  triggerMode: WorkspaceAutomationSkillTrigger;
  toolConfig: WorkspaceAutomationToolConfig;
}): WorkspaceAutomationSkillValidationCode | null {
  if (hasConflictingCmsTranslationSkills(input.skillIds)) {
    return "cms_translation_skills_exclusive";
  }

  for (const skillId of input.skillIds) {
    const skill = getWorkspaceAutomationSkill(skillId);
    if (!skill) {
      return "skill_not_found";
    }
    if (!workspaceAutomationSkillSupportsTrigger(skill, input.triggerMode)) {
      return "skill_trigger_incompatible";
    }
    if (!skill.tools.every((tool) => workspaceAutomationSkillToolEnabled(tool, input.toolConfig))) {
      return "skill_tools_required";
    }
  }

  return null;
}

export function workspaceAutomationSkillToolEnabled(
  tool: WorkspaceAutomationSkillTool,
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  switch (tool) {
    case "use_github_repository":
      return Boolean(toolConfig.github?.enabled && toolConfig.github.mode === "agent");
    case "use_crowdin":
      return Boolean(toolConfig.crowdin?.enabled);
    case "use_web_search":
      return Boolean(toolConfig.webSearch?.enabled);
    case "run_contentful_translation":
      return Boolean(toolConfig.contentful?.enabled);
    case "import_intercom_articles":
    case "push_intercom_translations":
      return Boolean(toolConfig.intercom?.enabled);
    case "import_sanity_documents":
    case "push_sanity_translations":
      return Boolean(toolConfig.sanity?.enabled);
    case "import_webflow_items":
    case "push_webflow_translations":
      return Boolean(toolConfig.webflow?.enabled);
    case "import_storyblok_stories":
    case "push_storyblok_translations":
      return Boolean(toolConfig.storyblok?.enabled);
    case "import_zendesk_articles":
    case "push_zendesk_translations":
      return Boolean(toolConfig.zendesk?.enabled);
    case "import_notion_pages":
    case "push_notion_translations":
      return Boolean(toolConfig.notion?.enabled);
    case "import_google_drive_files":
    case "push_google_drive_translations":
      return Boolean(toolConfig.googleDrive?.enabled);
    case "import_braze_templates":
    case "push_braze_templates":
      return Boolean(toolConfig.braze?.enabled);
    case "import_braze_campaigns":
    case "push_braze_campaigns":
      return Boolean(toolConfig.brazeCampaigns?.enabled);
    case "import_customer_io_campaigns":
    case "push_customer_io_campaigns":
      return Boolean(toolConfig.customerIo?.enabled);
    case "import_iterable_templates":
    case "push_iterable_templates":
      return Boolean(toolConfig.iterable?.enabled);
    case "import_loops_emails":
    case "push_loops_emails":
      return Boolean(toolConfig.loops?.enabled);
    case "import_hubspot_content":
    case "push_hubspot_content":
      return Boolean(toolConfig.hubspot?.enabled);
    case "import_mailchimp_content":
    case "push_mailchimp_content":
      return Boolean(toolConfig.mailchimp?.enabled);
    case "create_native_tms_job":
      return Boolean(toolConfig.createNativeTmsJob?.enabled);
    case "assign_translate_with_agent":
      return Boolean(toolConfig.assignTranslateWithAgent?.enabled);
    case "list_issues":
      return Boolean(toolConfig.listIssues?.enabled);
    case "create_issue":
      return Boolean(toolConfig.createIssue?.enabled);
    case "notify_slack":
      return Boolean(toolConfig.slack?.enabled);
    case "notify_email":
      return Boolean(toolConfig.email?.enabled);
    case "notify_github_comment":
      return Boolean(toolConfig.githubComment?.enabled);
    default:
      return assertNever(tool);
  }
}
