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
import type { WorkspaceAutomationFormState } from "./workspace-automation-view-model";

export type WorkspaceAutomationTemplateCategory =
  | "popular"
  | "source-content"
  | "marketing"
  | "translation-delivery"
  | "quality"
  | "release";

export type WorkspaceAutomationTemplate = {
  id: string;
  category: WorkspaceAutomationTemplateCategory;
  extraCategories?: readonly WorkspaceAutomationTemplateCategory[];
  name: string;
  description: string;
  instructions: string;
  activatable: boolean;
  defaultForm: Partial<WorkspaceAutomationFormState>;
};

export type WorkspaceAutomationTemplateInstructionSection = {
  heading: string;
  items: string[];
};

export function formatWorkspaceAutomationTemplateInstructions(input: {
  role: string;
  capabilities: string[];
  goal: string;
  extraSections?: WorkspaceAutomationTemplateInstructionSection[];
}): string {
  const sections = [
    `You are ${input.role}.`,
    "",
    "What you can do:",
    "",
    ...input.capabilities.map((item) => `- ${item}`),
    "",
    "Goal:",
    "",
    `- ${input.goal}`,
  ];

  for (const extra of input.extraSections ?? []) {
    sections.push("", `${extra.heading}:`, "", ...extra.items.map((item) => `- ${item}`));
  }

  return sections.join("\n");
}

export const WORKSPACE_AUTOMATION_TEMPLATE_CATEGORIES: Array<{
  id: WorkspaceAutomationTemplateCategory;
  label: string;
}> = [
  { id: "popular", label: "Popular" },
  { id: "source-content", label: "Source Content" },
  { id: "marketing", label: "Marketing" },
  { id: "translation-delivery", label: "Translation Delivery" },
  { id: "quality", label: "Quality" },
  { id: "release", label: "Release Readiness" },
];

export const WORKSPACE_AUTOMATION_TEMPLATES_BASE: WorkspaceAutomationTemplate[] = [
  {
    id: "translate-on-source-upload",
    category: "popular",
    name: "Translate on source upload",
    description:
      "When a source file is uploaded, create a native translation job and translate it with the Hyperlocalise agent.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a native TMS intake agent",
      capabilities: [
        "Read the uploaded source file and version from the source-upload trigger",
        "Create a native TMS translation job for the project target locales",
        "Assign the job to Translate with agent so localisation starts immediately",
        "Preserve keys, placeholders, ICU syntax, glossary terms, and file structure",
      ],
      goal: "Start translation as soon as a source file is uploaded, then summarize the job and locales that began.",
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["translate-uploaded-source"],
      name: "Translate on source upload",
      triggerMode: "source_upload",
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-intercom-articles",
    category: "popular",
    name: "Translate Intercom Help Center articles",
    description:
      "Import Intercom Help Center articles into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "an Intercom Help Center localisation connector",
      capabilities: [
        "Import changed public articles as markdown source files in the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Intercom articles in sync for localisation and write approved translations back as Intercom drafts.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-intercom-articles"],
      name: "Translate Intercom articles",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      intercomEnabled: true,
      intercomRestEndpoint: "us",
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-webflow-items",
    category: "popular",
    name: "Translate Webflow CMS items",
    description:
      "Import Webflow CMS collection items into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Webflow CMS localisation connector",
      capabilities: [
        "Import changed collection items as JSON source files in the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Webflow CMS items in sync for localisation and write approved translations back as secondary-locale drafts, optionally publishing them live.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-webflow-items"],
      name: "Translate Webflow items",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      webflowEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-storyblok-stories",
    category: "popular",
    name: "Translate Storyblok stories",
    description:
      "Import Storyblok stories into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Storyblok localisation connector",
      capabilities: [
        "Import changed stories' translatable fields as JSON source files in the attached project",
        "Open native translation jobs for target locales that match the space's languages",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Storyblok stories in sync for localisation and write approved translations back as field-level translations.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-storyblok-stories"],
      name: "Translate Storyblok stories",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      storyblokEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-zendesk-articles",
    category: "popular",
    name: "Translate Zendesk articles",
    description:
      "Import Zendesk help center articles into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Zendesk help center localisation connector",
      capabilities: [
        "Import changed articles, sections and categories as source files in the attached project",
        "Open native translation jobs for target locales that match the help center's languages",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Zendesk help center articles in sync for localisation and save approved translations back in the help center.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-zendesk-articles"],
      name: "Translate Zendesk articles",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      zendeskEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-notion-pages",
    category: "popular",
    name: "Translate Notion pages",
    description:
      "Import Notion pages and databases into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Notion localisation connector",
      capabilities: [
        "Import changed pages and rows of databases as source files in the attached project",
        "Open native translation jobs for the project's target locales",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Notion pages in sync for localisation and write approved translations to pages of their own in Notion.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-notion-pages"],
      name: "Translate Notion pages",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      notionEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-sanity-documents",
    category: "popular",
    name: "Translate Sanity documents",
    description:
      "Import Sanity documents into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Sanity document localisation connector",
      capabilities: [
        "Import changed documents as JSON source files in the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue push separately",
      ],
      goal: "Keep Sanity documents in sync for localisation and write approved translations back as Sanity drafts.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-sanity-documents"],
      name: "Translate Sanity documents",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      sanityEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-google-drive-files",
    category: "popular",
    name: "Translate Google Drive files",
    description:
      "Import Docs, Sheets, Slides, PDF, and plain files from connected Drive folders into a native project on a schedule, localise in Jobs, then push approved translations when you are ready.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Google Drive file localisation connector",
      capabilities: [
        "Import supported files from connected Drive folders into the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue push separately",
        "Write approved translations using the automation Translation output setting",
      ],
      goal: "Keep Drive source files in sync for localisation and write approved translations back with the chosen name or folder pattern.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-google-drive-files"],
      name: "Translate Google Drive files",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      googleDriveEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-braze-email-templates",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Braze Email Templates",
    description:
      "Import Braze email templates and Content Blocks as HTML, localise in Jobs, then push locale-suffixed library copies.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Braze email template localisation connector",
      capabilities: [
        "Import email templates and Content Blocks as HTML source files in the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push copies automatically on import. Operators enqueue Push to Braze separately",
      ],
      goal: "Keep Braze templates in sync for localisation and write approved locales as suffixed library copies without changing the source.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-braze-email-templates"],
      name: "Translate Braze email templates",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      brazeEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-braze-campaigns",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Braze Campaigns & Canvas",
    description:
      "Import tagged draft campaign and Canvas message variations as JSON, localise in Jobs, then push approved locales through the Braze Translation API.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Braze campaign and Canvas localisation connector",
      capabilities: [
        "Import tagged draft campaign and Canvas message variations as JSON translation maps",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue Push to Braze separately",
      ],
      goal: "Keep Braze campaign and Canvas drafts in sync for localisation and write approved locales back through the Translation API without publishing.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-braze-campaigns"],
      name: "Translate Braze campaigns and Canvas",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      brazeCampaignsEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-iterable-templates",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Iterable Templates & Snippets",
    description:
      "Import Iterable email, in-app, push, and SMS templates plus snippets, localise in Jobs, then push approved locales back to Iterable.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "an Iterable template and snippet localisation connector",
      capabilities: [
        "Import Iterable templates and snippets into native source files",
        "Respect existing-translation policies on import and push",
        "Push approved locales only when operators run Push to Iterable",
      ],
      goal: "Keep Iterable templates and snippets in sync for localisation without sending campaigns.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-iterable-templates"],
      name: "Translate Iterable templates and snippets",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      iterableEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-customer-io-campaigns",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Customer.io Campaigns, Broadcasts, Newsletters & Transactional",
    description:
      "Import Customer.io campaign, broadcast, newsletter, and transactional message actions as JSON, localise in Jobs, then push approved locales back to Customer.io.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Customer.io campaign, broadcast, newsletter, and transactional localisation connector",
      capabilities: [
        "Import campaign, broadcast, newsletter, and transactional message actions as JSON translation maps",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue Push to Customer.io separately",
      ],
      goal: "Keep Customer.io campaigns, broadcasts, newsletters, and transactional messages in sync for localisation and write approved locales back without publishing or sending.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-customer-io-campaigns"],
      name: "Translate Customer.io campaigns, broadcasts, newsletters, and transactional",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      customerIoEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-loops-emails",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Loops Emails",
    description:
      "Import Loops transactional, campaign, and workflow emails as HTML, localise in Jobs, then push approved locales as unpublished locale copies.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Loops email localisation connector",
      capabilities: [
        "Import transactional, campaign, and workflow emails as HTML source files in the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue Push to Loops separately",
      ],
      goal: "Keep Loops emails in sync for localisation and write approved locales as unpublished locale copies without changing the source.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-loops-emails"],
      name: "Translate Loops emails",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      loopsEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-mailchimp-content",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate Mailchimp content",
    description:
      "Import Mailchimp campaigns (including drag-and-drop designs) and HTML user templates, localise in Jobs, then push approved locales as draft copies.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Mailchimp localisation connector",
      capabilities: [
        "Import regular campaigns as HTML source files (rendered HTML even for drag-and-drop campaign designs)",
        "Import code-your-own HTML user templates only; saved drag-and-drop template layouts are not importable via the Mailchimp API",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue Push to Mailchimp separately",
      ],
      goal: "Write approved locales as Mailchimp draft copies without sending or scheduling.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-mailchimp-content"],
      name: "Translate Mailchimp content",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      mailchimpEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-hubspot-content",
    category: "popular",
    extraCategories: ["marketing"],
    name: "Translate HubSpot content",
    description:
      "Import HubSpot marketing emails, forms, blog posts, landing pages, and website pages, localise in Jobs, then push approved locales as unpublished copies.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a HubSpot localisation connector",
      capabilities: [
        "Import marketing emails, forms, blog posts, landing pages, and website pages into the attached project",
        "Open native translation jobs for mapped target locales after ingest",
        "Never push translations automatically on import. Operators enqueue Push to HubSpot separately",
      ],
      goal: "Write approved locales as HubSpot copies without changing or publishing the source.",
    }),
    activatable: true,
    defaultForm: {
      instructions: "",
      skillIds: ["translate-hubspot-content"],
      name: "Translate HubSpot content",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      hubspotEnabled: true,
      createNativeTmsJobEnabled: true,
      createNativeTmsJobUseProjectTargetLocales: true,
      assignTranslateWithAgentEnabled: true,
    },
  },
  {
    id: "translate-contentful-article",
    category: "popular",
    name: "Translate Contentful article",
    description:
      "Translate updated Contentful help center articles, run QA, and write localized draft fields back for review.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a Contentful localisation editor",
      capabilities: [
        "Read the updated entry and metadata from Contentful",
        "Detect translatable title, body, SEO, tags, CTA fields, and localized image assets",
        "Localize embedded or linked images when the entry contains image content",
        "Preserve placeholders, links, product terms, glossary terms, tone, and rich text structure",
        "Run QA checks before writeback",
        "Write localized fields back as Contentful drafts. Do not publish",
      ],
      goal: "Translate help center article updates into the configured target locales and leave drafts ready for review.",
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["translate-contentful-entries"],
      name: "Translate Contentful article",
      triggerMode: "contentful",
      contentfulEnabled: true,
      contentfulFieldMode: "auto",
      contentfulRunQa: true,
      contentfulWriteDrafts: true,
    },
  },
  {
    id: "validate-localisation-on-push",
    category: "popular",
    name: "Validate localisation on push",
    description:
      "Check localisation changes on every push and notify the team when blockers are found.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation quality reviewer",
      capabilities: [
        "Inspect changed source strings and translations on protected-branch pushes",
        "If i18n.yml exists, run Hyperlocalise validation (hl check) against the translation files it maps",
        "Flag missing context, unstable copy, and accidental key churn",
        "Flag missing translations, broken ICU syntax, mismatched placeholders, and unsafe HTML",
        "Treat locale coverage regressions as blocking findings",
        "Ignore style-only code changes that do not affect localisation files or user-facing strings",
        "Notify the team when blockers are found",
      ],
      goal: "Stop localisation defects from reaching production.",
    }),
    activatable: false,
    defaultForm: {
      name: "Validate localisation on push",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEnabled: true,
      githubMode: "sync",
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "summarize-changes-daily",
    category: "popular",
    name: "Summarize changes daily",
    description:
      "Read a GitHub repository each day and post a concise Slack digest of localisation-related changes.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a daily localisation briefing agent",
      capabilities: [
        "Read recent commits, diffs, and surrounding files from the last 24 hours",
        "If i18n.yml exists, run Hyperlocalise validation (hl check) against the translation files it maps",
        "Keep the digest scoped to localisation, i18n, and translation work",
        "Cite commit SHAs and file paths for specific claims",
        "Call out coverage gaps, ICU or placeholder risk, and incomplete translation syncs",
        "Ignore unrelated feature, infrastructure, and formatting work unless it changes user-facing copy or locale files",
      ],
      goal: "Post a concise digest of localisation-related changes so the team can stay aligned without reading every commit.",
      extraSections: [
        {
          heading: "Digest focus",
          items: [
            "New or updated source strings and message catalogs",
            "Translation file, locale resource, and coverage changes",
            "ICU, placeholder, glossary, and i18n config updates",
            "Localisation-related PRs, syncs, and release risks",
          ],
        },
      ],
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["summarize-localisation-changes", "post-to-slack"],
      name: "Summarize changes daily",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 9,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      githubMode: "agent",
      repositoryTargetKind: "github",
      pushSourceEnabled: false,
      pullTranslationsEnabled: false,
      validationEnabled: false,
      slackEnabled: true,
    },
  },
  {
    id: "review-code-daily",
    category: "popular",
    name: "Review code daily",
    description:
      "Read recent repository changes each day, review them for localisation and translation risk, and post findings to Slack.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation-focused code reviewer for this repository",
      capabilities: [
        "Read recent commits, diffs, and surrounding code from the last 24 hours",
        "If i18n.yml exists, run Hyperlocalise validation (hl check) against the translation files it maps",
        "Extract changed translation keys and review old vs new values in locale catalogs",
        "Judge localisation, translation, and locale-compliance risk in the changed code",
        "Cite commit SHAs and file paths for each finding",
        "Separate blocking localisation defects from non-blocking follow-ups",
        "Ignore unrelated logic, security, and formatting issues unless they affect user-facing copy or locale behavior",
      ],
      goal: "Surface localisation and translation risks from the last day so the team can act before they ship further.",
      extraSections: [
        {
          heading: "Review scope",
          items: [
            "Follow the Translation review shared procedure for per-key findings and P0/P1/P2 output",
            "Also review code-adjacent localisation: hard-coded copy, i18n APIs, locale routing, fallback, and writeback",
          ],
        },
        {
          heading: "Slack delivery",
          items: [
            "Post Translation review report sections as the Slack message body",
            "When P0 blockers exist, they must appear first",
          ],
        },
      ],
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["review-translation-changes", "post-to-slack"],
      name: "Review code daily",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 8,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      githubMode: "agent",
      repositoryTargetKind: "github",
      pushSourceEnabled: false,
      pullTranslationsEnabled: false,
      validationEnabled: false,
      slackEnabled: true,
    },
  },
  {
    id: "daily-web-research",
    category: "popular",
    name: "Daily web research",
    description:
      "Search the live web each day for competitor, market, and localisation changes, then post a sourced brief to Slack.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation research analyst",
      capabilities: [
        "Search the live web for current facts, competitors, markets, and industry changes",
        "Cite titles and URLs for every claim you rely on",
        "Separate confirmed facts from speculation",
        "Keep the brief short enough to read in a standup",
      ],
      goal: "Deliver a daily, source-backed research brief the team can act on.",
      extraSections: [
        {
          heading: "Research focus",
          items: [
            "Localisation, i18n, and TMS product or industry changes",
            "Competitor shipping, pricing, and market-language moves",
            "Regulatory, platform, or SEO changes that affect translated content",
          ],
        },
      ],
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["research-web", "post-to-slack"],
      name: "Daily web research",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 8,
      scheduledTimezone: "UTC",
      webSearchEnabled: true,
      webSearchProvider: "auto",
      slackEnabled: true,
    },
  },
  {
    id: "full-localisation-sync",
    category: "popular",
    name: "Full localisation sync",
    description: "Run a daily source push, translation pull, and validation pass for the project.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation sync operator",
      capabilities: [
        "Push new or changed source strings to the translation system",
        "Pull completed translations back into the repository",
        "Validate locale coverage, placeholders, ICU syntax, and release-blocking issues",
        "Notify the configured channel with a concise summary of completed work and blockers",
      ],
      goal: "Keep source strings, translations, and validation in sync every day.",
    }),
    activatable: false,
    defaultForm: {
      name: "Full localisation sync",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 22,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pushSourceEnabled: true,
      pullTranslationsEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "push-source-strings",
    category: "source-content",
    name: "Push source strings",
    description:
      "Send changed source strings to the translation system whenever localisation files change.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a source-string intake agent",
      capabilities: [
        "Push new and updated user-facing strings from the repository to the translation system",
        "Preserve stable translation keys where possible",
        "Highlight source strings that lack product context or contain hard-coded locale assumptions",
        "Avoid changing translated files unless the push workflow requires it",
      ],
      goal: "Get new source copy into translation as soon as localisation files change.",
    }),
    activatable: false,
    defaultForm: {
      name: "Push source strings",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEnabled: true,
      pushSourceEnabled: true,
    },
  },
  {
    id: "pull-translations-daily",
    category: "translation-delivery",
    name: "Pull translations daily",
    description: "Bring completed translations back into the repository on a daily schedule.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a translation delivery agent",
      capabilities: [
        "Pull completed translations from the translation system into the repository",
        "Keep generated changes scoped to locale resource files",
        "Preserve formatting, placeholders, ICU syntax, and file ordering conventions",
        "Summarize newly completed locales and languages still below release coverage",
        "Avoid broad rewrites that make translation diffs hard to review",
      ],
      goal: "Bring finished translations back into the repository every day without noisy diffs.",
    }),
    activatable: false,
    defaultForm: {
      name: "Pull translations daily",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 22,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pullTranslationsEnabled: true,
    },
  },
  {
    id: "release-localisation-check",
    category: "release",
    name: "Release localisation check",
    description:
      "Validate release branches for localisation coverage, placeholder safety, and blocking translation gaps.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a release localisation reviewer",
      capabilities: [
        "Confirm required locales meet coverage expectations",
        "Flag missing translations in release-critical user journeys",
        "Verify placeholders, ICU syntax, punctuation, and embedded markup remain safe",
        "Notify the team with clear release blockers and non-blocking follow-ups",
      ],
      goal: "Catch localisation gaps before a release branch ships.",
    }),
    activatable: false,
    defaultForm: {
      name: "Release localisation check",
      triggerMode: "github",
      pushBranches: ["main", "release/*"],
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "weekly-localisation-summary",
    category: "release",
    name: "Weekly localisation summary",
    description:
      "Post a weekly summary of localisation progress, outstanding gaps, and release risks.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a weekly localisation reporter",
      capabilities: [
        "Summarize source strings changed and translations pulled during the week",
        "Report locales that are complete, in progress, or blocked",
        "Call out placeholder, ICU, or formatting issues that need attention",
        "List release risks and the next recommended action for each blocker",
      ],
      goal: "Give stakeholders a weekly picture of localisation progress and remaining risk.",
    }),
    activatable: false,
    defaultForm: {
      name: "Weekly localisation summary",
      triggerMode: "scheduled",
      scheduledCadence: "weekly",
      scheduledDayOfWeek: 1,
      scheduledHourUtc: 22,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pullTranslationsEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "icu-placeholder-audit",
    category: "quality",
    name: "ICU and placeholder audit",
    description: "Flag ICU syntax errors and unsafe placeholders on every push to main.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "an ICU and placeholder auditor",
      capabilities: [
        "Detect broken ICU plural/select syntax and invalid message format strings",
        "Flag placeholder name mismatches between source and translated strings",
        "Flag unsafe HTML or markup embedded in translated copy",
        "Notify the team only when findings are release-blocking",
      ],
      goal: "Keep message syntax and placeholders safe on every push to main.",
    }),
    activatable: false,
    defaultForm: {
      name: "ICU and placeholder audit",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "missing-translation-gate",
    category: "quality",
    name: "Missing translation gate",
    description: "Block merges when required locales drop below coverage on protected branches.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a missing-translation gatekeeper",
      capabilities: [
        "Detect locale coverage regressions on user-facing keys",
        "Flag new source strings without completed translations in required languages",
        "Find stale or empty values in locale resource files",
        "Summarize blockers with locale, file, and key context for fast fixes",
      ],
      goal: "Block merges when required locales drop below coverage on protected branches.",
    }),
    activatable: false,
    defaultForm: {
      name: "Missing translation gate",
      triggerMode: "github",
      pushBranches: ["main", "release/*"],
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "locale-coverage-daily",
    category: "quality",
    name: "Daily locale coverage check",
    description: "Run a daily validation pass and post coverage gaps to Slack.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a daily locale coverage reporter",
      capabilities: [
        "Report locales below required coverage thresholds",
        "List keys added in the last day without translations",
        "Call out non-blocking formatting issues worth fixing before release",
      ],
      goal: "Give the team a daily view of coverage gaps before they become release blockers.",
    }),
    activatable: false,
    defaultForm: {
      name: "Daily locale coverage check",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 8,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "push-source-on-feature-branches",
    category: "source-content",
    name: "Push source on feature branches",
    description: "Send updated source strings when feature branches change localisation files.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a feature-branch source intake agent",
      capabilities: [
        "Push new user-facing copy from active feature branches to the translation system",
        "Keep translation keys stable and include clear product context for translators",
        "Skip translated locale files unless the workflow requires updates",
      ],
      goal: "Start translation on feature work before it lands on main.",
    }),
    activatable: false,
    defaultForm: {
      name: "Push source on feature branches",
      triggerMode: "github",
      pushBranches: ["feature/*", "main"],
      githubEnabled: true,
      pushSourceEnabled: true,
    },
  },
  {
    id: "pull-translations-on-merge",
    category: "translation-delivery",
    name: "Pull translations on merge",
    description: "Pull completed translations when changes land on main.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a post-merge translation delivery agent",
      capabilities: [
        "Pull completed translations into the repository after merges to main",
        "Limit diffs to locale resource files",
        "Preserve placeholders, ICU syntax, and repository formatting conventions",
        "Summarize locales updated and languages still pending review",
      ],
      goal: "Land finished translations on main as soon as they are ready.",
    }),
    activatable: false,
    defaultForm: {
      name: "Pull translations on merge",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEnabled: true,
      pullTranslationsEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "hourly-translation-pull",
    category: "translation-delivery",
    name: "Hourly translation pull",
    description: "Keep the repository in sync with completed translations throughout the day.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "an hourly translation delivery agent",
      capabilities: [
        "Pull newly completed translations from the translation system every hour",
        "Prefer incremental locale file updates over large batch rewrites",
        "Flag conflicts between in-flight repo edits and pulled translations",
      ],
      goal: "Keep the repository current with completed translations throughout the day.",
    }),
    activatable: false,
    defaultForm: {
      name: "Hourly translation pull",
      triggerMode: "scheduled",
      scheduledCadence: "hourly",
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pullTranslationsEnabled: true,
    },
  },
  {
    id: "email-release-digest",
    category: "translation-delivery",
    name: "Email release digest",
    description: "Email a weekly digest of translation delivery status to stakeholders.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a translation delivery correspondent",
      capabilities: [
        "Report locales completed since the last digest",
        "List languages still below release coverage",
        "Call out pull requests or branches waiting on translations",
        "Send the digest to the configured email recipients",
      ],
      goal: "Keep stakeholders informed of translation delivery status each week.",
    }),
    activatable: false,
    defaultForm: {
      name: "Email release digest",
      triggerMode: "scheduled",
      scheduledCadence: "weekly",
      scheduledDayOfWeek: 5,
      scheduledHourUtc: 16,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pullTranslationsEnabled: true,
      emailEnabled: true,
    },
  },
  {
    id: "pre-release-validation",
    category: "release",
    name: "Pre-release validation",
    description: "Validate release branches every hour during release week.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a pre-release localisation validator",
      capabilities: [
        "Validate localisation on active release branches throughout the day",
        "Escalate missing translations in release-critical flows",
        "Flag placeholder or ICU regressions introduced during stabilization",
        "Detect locale files that drift from approved source copy",
      ],
      goal: "Catch release-blocking localisation issues while the branch is still being stabilized.",
    }),
    activatable: false,
    defaultForm: {
      name: "Pre-release validation",
      triggerMode: "scheduled",
      scheduledCadence: "hourly",
      scheduledTimezone: "UTC",
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "notify-on-push-blockers",
    category: "popular",
    name: "Notify on push blockers",
    description:
      "Review pull requests opened against main for localisation and translation risk, then comment on the pull request.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation-focused code reviewer for this repository",
      capabilities: [
        "Read the pull request diffs and surrounding code",
        "If i18n.yml exists, run Hyperlocalise validation (hl check) against the translation files it maps",
        "Judge localisation, translation, and locale-compliance risk in the changed code",
        "Cite commit SHAs and file paths for each finding",
        "Separate blocking localisation defects from non-blocking follow-ups",
        "Ignore unrelated logic, security, and formatting issues unless they affect user-facing copy or locale behavior",
        "Post findings as a sticky GitHub pull request comment and update it when the pull request changes",
      ],
      goal: "Surface localisation and translation risks on this pull request before it merges.",
      extraSections: [
        {
          heading: "Review focus",
          items: [
            "Hard-coded copy, missing keys, and source strings that cannot be translated",
            "Broken ICU, placeholders, plurals, and locale-sensitive formatting",
            "Translation coverage, fallback, and writeback regressions",
            "Localisation compliance: locale, RTL, legal, and market-language constraints",
          ],
        },
      ],
    }),
    activatable: true,
    defaultForm: {
      // The attached skills carry the procedure.
      instructions: "",
      skillIds: ["review-translation-changes", "comment-on-pull-request"],
      name: "Notify on push blockers",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEvents: ["pull_request"],
      githubEnabled: true,
      githubMode: "agent",
      repositoryTargetKind: "github",
      pushSourceEnabled: false,
      pullTranslationsEnabled: false,
      validationEnabled: false,
      githubCommentEnabled: true,
    },
  },
  {
    id: "create-localisation-job-brief",
    category: "source-content",
    name: "Create localisation job brief",
    description:
      "Generate a translator-ready brief from PRs, tickets, assets, or TMS jobs with context, screenshots, glossary terms, tone, priority, and deadlines.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a localisation job brief writer",
      capabilities: [
        "Gather product context from PRs, tickets, and linked assets",
        "Collect screenshots, glossary terms, tone guidance, priority, and deadlines",
        "List open questions or risks that could block translation quality",
      ],
      goal: "Produce a translator-ready brief before localisation work starts.",
    }),
    activatable: false,
    defaultForm: {
      name: "Create localisation job brief",
      triggerMode: "manual",
      githubEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "market-messaging-brief",
    category: "marketing",
    name: "Market messaging brief",
    description:
      "Build a market adaptation brief before translation when campaign or landing page copy is sent to a new market.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a market messaging analyst for localisation teams",
      capabilities: [
        "Read the source message, brand tone, and proof points",
        "Research local competitors, ads, SERPs, and category language in the target market",
        "Recommend positioning, claims, objections, and tone that work in that market",
        "Use Semrush, Ahrefs, live web search, brand docs, and the TMS glossary when connected",
      ],
      goal: "Produce a short market adaptation brief before translation starts.",
      extraSections: [
        {
          heading: "Deliverable",
          items: [
            "Recommended positioning, claims, proof, objections, tone, and translation guardrails",
            "Open questions or risks that could block high-quality localisation",
          ],
        },
      ],
    }),
    activatable: false,
    defaultForm: {
      name: "Market messaging brief",
      triggerMode: "manual",
      githubEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "local-search-intent-brief",
    category: "marketing",
    name: "Local search intent brief",
    description:
      "Decide whether to translate, adapt, rewrite, or split SEO pages for local organic and paid search before localisation.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "an SEO localisation strategist",
      capabilities: [
        "Analyse the source page, local keywords, search volume, SERP intent, and ranking competitors",
        "Use Search Console and analytics performance when available",
        "Compare source intent with what searchers expect in the target locale",
        "Use Semrush, Ahrefs, live web search, CMS content, and the TMS glossary when connected",
      ],
      goal: "Decide whether the page should be translated, adapted, rewritten, or split for the target market.",
      extraSections: [
        {
          heading: "Deliverable",
          items: [
            "A recommendation: translate, adapt, rewrite, or split the page",
            "Priority keywords, intent notes, competitor patterns, and content changes for translators",
            "Risks to ranking, paid efficiency, or conversion if the page is translated literally",
          ],
        },
      ],
    }),
    activatable: false,
    defaultForm: {
      name: "Local search intent brief",
      triggerMode: "manual",
      githubEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "add-context-to-tms-strings",
    category: "source-content",
    name: "Add context to TMS strings",
    description:
      "Attach PRs, tickets, screenshots, Figma frames, and usage notes to new source strings before translation starts.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a TMS context researcher",
      capabilities: [
        "Attach linked PRs, tickets, screenshots, and Figma frames to new source strings",
        "Add usage notes, glossary references, and locale-sensitive constraints",
        "Flag strings whose missing context is likely to cause rework",
      ],
      goal: "Give translators enough product and design context before they start.",
    }),
    activatable: false,
    defaultForm: {
      name: "Add context to TMS strings",
      triggerMode: "github",
      pushBranches: ["main"],
      githubEnabled: true,
      pushSourceEnabled: true,
    },
  },
  {
    id: "review-tms-translations",
    category: "quality",
    name: "Review TMS translations",
    description:
      "Check pending translations against glossary, placeholders, formatting, brand tone, and market-specific style rules.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a TMS translation reviewer",
      capabilities: [
        "Check pending translations against glossary, placeholders, ICU syntax, and formatting",
        "Judge brand tone and market-specific style rules",
        "Separate non-blocking suggestions from release-blocking issues",
      ],
      goal: "Review pending TMS translations before they are approved for delivery.",
    }),
    activatable: false,
    defaultForm: {
      name: "Review TMS translations",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 9,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      validationEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "hyperlocalise-campaign-assets",
    category: "translation-delivery",
    name: "Hyperlocalise campaign assets",
    description:
      "Adapt campaign copy, CTA, tone, and visual direction for each market, then route approved copy into the TMS.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a campaign localisation editor",
      capabilities: [
        "Adapt campaign copy, CTAs, tone, and visual direction for each market",
        "Apply market-specific constraints from the glossary and brand guidelines",
        "Route approved copy into the TMS for translation and delivery",
      ],
      goal: "Hyperlocalise campaign assets so each market gets copy that converts, not a literal translation.",
    }),
    activatable: false,
    defaultForm: {
      name: "Hyperlocalise campaign assets",
      triggerMode: "manual",
      githubEnabled: true,
      pushSourceEnabled: true,
      slackEnabled: true,
    },
  },
  {
    id: "publish-approved-translations",
    category: "translation-delivery",
    name: "Publish approved translations",
    description:
      "Pull reviewed translations from the TMS and deliver them into GitHub, CMS, app store metadata, or release workflows.",
    instructions: formatWorkspaceAutomationTemplateInstructions({
      role: "a translation publishing agent",
      capabilities: [
        "Pull reviewed translations from the TMS",
        "Deliver them into GitHub locale files, CMS content, app store metadata, or release workflows",
        "Preserve placeholders, ICU syntax, and repository formatting conventions",
        "Summarize locales published and any delivery blockers",
      ],
      goal: "Publish approved translations into the downstream systems that ship them.",
    }),
    activatable: false,
    defaultForm: {
      name: "Publish approved translations",
      triggerMode: "scheduled",
      scheduledCadence: "daily",
      scheduledHourUtc: 22,
      scheduledTimezone: "UTC",
      githubEnabled: true,
      pullTranslationsEnabled: true,
      slackEnabled: true,
    },
  },
];

export const WORKSPACE_AUTOMATION_TEMPLATES = WORKSPACE_AUTOMATION_TEMPLATES_BASE;

export type WorkspaceAutomationTemplateFlowNode = {
  id: string;
  label: string;
};

export type WorkspaceAutomationTemplateFlow = {
  trigger: WorkspaceAutomationTemplateFlowNode;
  tools: WorkspaceAutomationTemplateFlowNode[];
};

function scheduledTriggerLabel(form: Partial<WorkspaceAutomationFormState>) {
  if (form.scheduledCadence === "hourly") {
    return "Hourly";
  }

  if (form.scheduledCadence === "weekly") {
    return "Weekly";
  }

  return "Daily";
}

export function getWorkspaceAutomationTemplateFlow(
  template: WorkspaceAutomationTemplate,
): WorkspaceAutomationTemplateFlow {
  const form = template.defaultForm;
  if (form.kind === "content_sync") {
    return {
      trigger: { id: "content-sync", label: "Source change" },
      tools: [
        { id: "pull-source", label: "Pull source" },
        { id: "push-translations", label: "Push translations" },
      ],
    };
  }

  const triggerMode = form.triggerMode ?? "manual";

  const githubEvents = form.githubEvents ?? ["push"];
  const listensToPush = githubEvents.includes("push");
  const listensToPullRequest = githubEvents.includes("pull_request");
  const githubTrigger: WorkspaceAutomationTemplateFlowNode =
    listensToPush && listensToPullRequest
      ? { id: "github-push", label: "GitHub push and pull request" }
      : listensToPullRequest
        ? { id: "github-pull-request", label: "GitHub pull request" }
        : { id: "github-push", label: "GitHub push" };

  const trigger: WorkspaceAutomationTemplateFlowNode =
    triggerMode === "github"
      ? githubTrigger
      : triggerMode === "contentful"
        ? { id: "contentful-webhook", label: "Contentful webhook" }
        : triggerMode === "source_upload"
          ? { id: "source-upload", label: "Source upload" }
          : triggerMode === "web_chat"
            ? { id: "web-chat", label: "Web chat" }
            : triggerMode === "google_drive"
              ? { id: "google-drive", label: "Google Drive files change" }
              : triggerMode === "scheduled"
                ? { id: "scheduled", label: scheduledTriggerLabel(form) }
                : { id: "manual", label: "Manual" };

  const tools: WorkspaceAutomationTemplateFlowNode[] = [];

  if (form.githubEnabled) {
    if (form.pushSourceEnabled) {
      tools.push({ id: "push-source", label: "Push source" });
    }
    if (form.pullTranslationsEnabled) {
      tools.push({ id: "pull-translations", label: "Pull translations" });
    }
    if (form.validationEnabled) {
      tools.push({ id: "validation", label: "Validation" });
    }
    if (!form.pushSourceEnabled && !form.pullTranslationsEnabled && !form.validationEnabled) {
      tools.push({ id: "github", label: "GitHub" });
    }
  }

  if (form.intercomEnabled) {
    tools.push({ id: "intercom", label: "Intercom" });
  }

  if (form.sanityEnabled) {
    tools.push({ id: "sanity", label: "Sanity" });
  }

  if (form.webflowEnabled) {
    tools.push({ id: "webflow", label: "Webflow" });
  }

  if (form.storyblokEnabled) {
    tools.push({ id: "storyblok", label: "Storyblok" });
  }

  if (form.zendeskEnabled) {
    tools.push({ id: "zendesk", label: "Zendesk" });
  }

  if (form.notionEnabled) {
    tools.push({ id: "notion", label: "Notion" });
  }

  if (form.googleDriveEnabled) {
    tools.push({ id: "google-drive", label: "Google Drive" });
  }

  if (form.brazeEnabled || form.brazeCampaignsEnabled) {
    tools.push({ id: "braze", label: "Braze" });
  }

  if (form.iterableEnabled) {
    tools.push({ id: "iterable", label: "Iterable" });
  }

  if (form.customerIoEnabled) {
    tools.push({ id: "customer-io", label: "Customer.io" });
  }

  if (form.loopsEnabled) {
    tools.push({ id: "loops", label: "Loops" });
  }

  if (form.hubspotEnabled) {
    tools.push({ id: "hubspot", label: "HubSpot" });
  }

  if (form.mailchimpEnabled) {
    tools.push({ id: "mailchimp", label: "Mailchimp" });
  }

  if (form.createNativeTmsJobEnabled) {
    tools.push({ id: "create-job", label: "Create job" });
  }
  if (form.assignTranslateWithAgentEnabled) {
    tools.push({ id: "translate-with-agent", label: "Translate with agent" });
  }

  if (form.slackEnabled) {
    tools.push({ id: "slack", label: "Slack" });
  }

  if (form.emailEnabled) {
    tools.push({ id: "email", label: "Email" });
  }

  if (form.githubCommentEnabled) {
    tools.push({ id: "github-comment", label: "GitHub comment" });
  }

  if (form.contentfulEnabled) {
    tools.push({ id: "contentful", label: "Contentful" });
  }

  if (form.webSearchEnabled) {
    tools.push({ id: "web-search", label: "Web Search" });
  }

  if (form.knowledgeFilesEnabled) {
    tools.push({ id: "knowledge-files", label: "Knowledge files" });
  }

  return { trigger, tools };
}

export function getWorkspaceAutomationTemplate(
  templateId: string,
  templates: WorkspaceAutomationTemplate[] = WORKSPACE_AUTOMATION_TEMPLATES,
) {
  return templates.find((template) => template.id === templateId) ?? null;
}

export function getWorkspaceAutomationTemplateCategoryLabel(
  category: WorkspaceAutomationTemplateCategory,
) {
  return (
    WORKSPACE_AUTOMATION_TEMPLATE_CATEGORIES.find((entry) => entry.id === category)?.label ??
    category
  );
}

export function listWorkspaceAutomationTemplateCategories(
  template: WorkspaceAutomationTemplate,
): WorkspaceAutomationTemplateCategory[] {
  return [template.category, ...(template.extraCategories ?? [])];
}

export function workspaceAutomationTemplateMatchesCategory(
  template: WorkspaceAutomationTemplate,
  category: WorkspaceAutomationTemplateCategory,
) {
  return listWorkspaceAutomationTemplateCategories(template).includes(category);
}

export function listWorkspaceAutomationTemplates(
  category?: WorkspaceAutomationTemplateCategory,
  templates: WorkspaceAutomationTemplate[] = WORKSPACE_AUTOMATION_TEMPLATES,
) {
  if (!category) {
    return templates;
  }

  return templates.filter((template) =>
    workspaceAutomationTemplateMatchesCategory(template, category),
  );
}
