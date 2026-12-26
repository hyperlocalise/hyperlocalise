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
import { z } from "zod";

import { matchVercelAiGatewayModelId } from "@/lib/providers/shared/vercel-ai-gateway-model-id";
import { OPENAI_WORKSPACE_AUTOMATION_GATEWAY_MODELS } from "@/lib/providers/shared/vercel-ai-gateway-openai-models";

import {
  contentSyncConfigSchema,
  resolveWorkspaceAutomationKind,
  workspaceAutomationKindSchema,
  type ContentSyncConfig,
  type WorkspaceAutomationKind,
} from "@/lib/agents/content-sync/content-sync-types";
import { EMAIL_PROVIDER_SLUGS } from "@/lib/email/constants";
import { optionalProjectIdSchema } from "@/lib/projects/identity/project-id";

import {
  DEFAULT_GOOGLE_DRIVE_TRANSLATION_OUTPUT,
  GOOGLE_DRIVE_TRANSLATION_OUTPUTS,
} from "@/lib/google-drive/translation-filename";

import { MAX_WORKSPACE_AUTOMATION_SKILLS } from "./workspace-automation-skills";

export {
  contentSyncConfigSchema,
  contentSyncProviderSchema,
  DEFAULT_WORKSPACE_AUTOMATION_KIND,
  resolveWorkspaceAutomationKind,
  workspaceAutomationKindSchema,
  type ContentSyncConfig,
  type ContentSyncProvider,
  type WorkspaceAutomationKind,
} from "@/lib/agents/content-sync/content-sync-types";

export const workspaceAutomationStatusSchema = z.enum(["active", "paused", "archived"]);

export const WORKSPACE_AUTOMATION_MODELS = [
  ...OPENAI_WORKSPACE_AUTOMATION_GATEWAY_MODELS,
  "anthropic/claude-sonnet-5",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-opus-5",
  "google/gemini-4-neon",
  "google/gemini-4-carbon",
  "google/gemini-4-argon",
  "google/gemini-4-hydrogen",
  "google/gemini-3.8-flash",
  "google/gemini-3.7-flash",
  "google/gemini-3.6-flash",
  "google/gemini-3.5-flash",
  "google/gemini-3.1-pro-preview",
] as const;

export type WorkspaceAutomationModel = (typeof WORKSPACE_AUTOMATION_MODELS)[number];

const legacyWorkspaceAutomationGatewayModelIds = {
  "openai/gpt-5.6-luna": "openai/gpt-6-luna",
} as const satisfies Record<string, WorkspaceAutomationModel>;

export const DEFAULT_WORKSPACE_AUTOMATION_MODEL: WorkspaceAutomationModel = "openai/gpt-6-luna";

export const workspaceAutomationModelSchema = z.enum(WORKSPACE_AUTOMATION_MODELS);

export function resolveWorkspaceAutomationModel(model: unknown): WorkspaceAutomationModel {
  const parsed = workspaceAutomationModelSchema.safeParse(model);
  if (parsed.success) {
    return parsed.data;
  }

  if (typeof model === "string") {
    const legacy =
      legacyWorkspaceAutomationGatewayModelIds[
        model as keyof typeof legacyWorkspaceAutomationGatewayModelIds
      ];
    if (legacy) {
      return legacy;
    }

    const matched = matchVercelAiGatewayModelId(model, WORKSPACE_AUTOMATION_MODELS);
    if (matched) {
      return matched;
    }
  }

  return DEFAULT_WORKSPACE_AUTOMATION_MODEL;
}

export const workspaceAutomationRunStatusSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
  "cancelled",
  "skipped",
]);
export const workspaceAutomationRunTriggerSourceSchema = z.enum([
  "manual",
  "scheduled",
  "github",
  "contentful",
  "source_upload",
  "web_chat",
  "google_drive",
]);

export const WORKSPACE_AUTOMATION_NAME_MAX_CHARS = 120;
export const WORKSPACE_AUTOMATION_INSTRUCTIONS_MAX_CHARS = 20_000;

export const branchPatternSchema = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .regex(/^[A-Za-z0-9._\-/*?]+$/, "invalid_branch_pattern");

export const workspaceAutomationGithubTriggerEventSchema = z.enum(["push", "pull_request"]);
export type WorkspaceAutomationGithubTriggerEvent = z.infer<
  typeof workspaceAutomationGithubTriggerEventSchema
>;
export const DEFAULT_WORKSPACE_AUTOMATION_GITHUB_EVENTS: WorkspaceAutomationGithubTriggerEvent[] = [
  "push",
];

export function resolveWorkspaceAutomationGithubEvents(
  events?: readonly WorkspaceAutomationGithubTriggerEvent[] | null,
): WorkspaceAutomationGithubTriggerEvent[] {
  if (!events || events.length === 0) {
    return [...DEFAULT_WORKSPACE_AUTOMATION_GITHUB_EVENTS];
  }

  return [...new Set(events)];
}

export function workspaceAutomationGithubEventsInclude(
  events: readonly WorkspaceAutomationGithubTriggerEvent[] | undefined,
  event: WorkspaceAutomationGithubTriggerEvent,
): boolean {
  return resolveWorkspaceAutomationGithubEvents(events).includes(event);
}

export const triggerConfigSchema = z
  .object({
    mode: z
      .enum([
        "manual",
        "scheduled",
        "github",
        "contentful",
        "source_upload",
        "web_chat",
        "google_drive",
      ])
      .default("manual"),
    schedule: z
      .object({
        cadence: z.enum(["hourly", "daily", "weekly"]),
        hourUtc: z.number().int().min(0).max(23).optional(),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        timezone: z.string().trim().min(1).max(64).default("UTC"),
      })
      .optional(),
    branches: z.array(branchPatternSchema).min(1).max(32).optional(),
    events: z.array(workspaceAutomationGithubTriggerEventSchema).min(1).max(2).optional(),
  })
  .default({ mode: "manual" });

export const repositoryTargetSchema = z
  .object({
    kind: z.enum(["none", "github", "gitlab", "bitbucket"]).default("none"),
    githubInstallationRepositoryId: z.string().uuid().optional(),
    gitlabPathWithNamespace: z.string().trim().min(1).max(512).optional(),
    /** `workspace/repo-slug` on Bitbucket Cloud. */
    bitbucketRepositoryFullName: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)
      .max(255)
      .optional(),
  })
  .default({ kind: "none" });

const githubToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    mode: z.enum(["agent", "sync"]).default("sync"),
    pushSource: z.boolean().default(false),
    pullTranslations: z.boolean().default(false),
    validation: z.boolean().default(false),
  })
  .default({
    enabled: false,
    mode: "sync",
    pushSource: false,
    pullTranslations: false,
    validation: false,
  });

export type WorkspaceAutomationGithubToolMode = z.infer<typeof githubToolConfigSchema>["mode"];

const slackToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    channelId: z.string().trim().min(1).max(64).optional(),
  })
  .default({ enabled: false });

const emailToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    provider: z.enum(EMAIL_PROVIDER_SLUGS).default("resend"),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    from: z.string().email().optional(),
    recipients: z.array(z.string().email()).min(1).max(10).optional(),
  })
  .default({ enabled: false, provider: "resend" });

const githubCommentToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const contentfulToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    entryId: z.string().trim().min(1).max(256).optional(),
    contentTypeIds: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    fieldMode: z.enum(["auto", "configured"]).default("auto"),
    overwriteDraftLocales: z.boolean().default(false),
    runQa: z.boolean().default(true),
    writeDrafts: z.boolean().default(true),
  })
  .default({
    enabled: false,
    sourceLocale: "en",
    contentTypeIds: [],
    targetLocales: [],
    fieldMode: "auto",
    overwriteDraftLocales: false,
    runQa: true,
    writeDrafts: true,
  });

const createNativeTmsJobToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    useProjectTargetLocales: z.boolean().default(true),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
  })
  .default({ enabled: false, useProjectTargetLocales: true, targetLocales: [] });

const assignTranslateWithAgentToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const listIssuesToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const createIssueToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const knowledgeToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const knowledgeFilesToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const mcpToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
  })
  .default({ enabled: false });

const semrushToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
  })
  .default({ enabled: false });

const zernioToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
  })
  .default({ enabled: false });

const ahrefsToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    /** @deprecated Ignored. Ahrefs credentials come from WorkOS Pipes. */
    connectionId: z.string().uuid().optional(),
  })
  .default({ enabled: false });

const gitlabToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
  })
  .default({ enabled: false });

/** The workspace's one shared Bitbucket connection is used; nothing is kept per member. */
const bitbucketToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
  })
  .default({ enabled: false });

const intercomRestEndpointSchema = z.enum(["us", "eu", "au"]);

const brazeToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    templateIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    contentBlockIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    sourceLocale: "en",
    templateIds: [],
    contentBlockIds: [],
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const brazeCampaignsToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    campaignIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    canvasIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    sourceLocale: "en",
    campaignIds: [],
    canvasIds: [],
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const customerIoResourceActionsSchema = z
  .record(z.string().trim().min(1).max(128), z.array(z.string().trim().min(1).max(128)).max(100))
  .default({});

const iterableToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).optional(),
    templateIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    snippetIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
  })
  .default({
    enabled: false,
    templateIds: [],
    snippetIds: [],
    existingTranslationPolicy: "seed_empty",
  });

const customerIoToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).optional(),
    broadcastIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    campaignIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    newsletterIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    transactionalMessageIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    broadcastActions: customerIoResourceActionsSchema,
    campaignActions: customerIoResourceActionsSchema,
    newsletterActions: customerIoResourceActionsSchema,
    transactionalMessageActions: customerIoResourceActionsSchema,
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    broadcastIds: [],
    campaignIds: [],
    newsletterIds: [],
    transactionalMessageIds: [],
    broadcastActions: {},
    campaignActions: {},
    newsletterActions: {},
    transactionalMessageActions: {},
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const hubspotToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    emailIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    formIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    blogPostIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    landingPageIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    websitePageIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    messageTemplateIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    sourceLocale: "en",
    emailIds: [],
    formIds: [],
    blogPostIds: [],
    landingPageIds: [],
    websitePageIds: [],
    messageTemplateIds: [],
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const loopsToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    transactionalIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    campaignIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    workflowIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    sourceLocale: "en",
    transactionalIds: [],
    campaignIds: [],
    workflowIds: [],
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const mailchimpToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sourceLocale: z.string().trim().min(1).max(32).optional(),
    campaignIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    templateIds: z.array(z.string().trim().min(1).max(128)).max(200).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    overwriteWhenRemoteNewer: z.boolean().default(true),
  })
  .default({
    enabled: false,
    campaignIds: [],
    templateIds: [],
    existingTranslationPolicy: "seed_empty",
    overwriteWhenRemoteNewer: true,
  });

const sanityDocumentTypeModeSchema = z.enum(["document", "field"]);

const sanityDocumentTypeModesSchema = z
  .record(z.string().trim().min(1).max(128), sanityDocumentTypeModeSchema)
  .default({})
  .superRefine((value, ctx) => {
    if (Object.keys(value).length > 50) {
      ctx.addIssue({
        code: "custom",
        message: "At most 50 document type mode overrides are allowed.",
      });
    }
  });

const sanityLanguagesByTypeSchema = z
  .record(z.string().trim().min(1).max(128), z.array(z.string().trim().min(1).max(32)).max(50))
  .default({})
  .superRefine((value, ctx) => {
    if (Object.keys(value).length > 50) {
      ctx.addIssue({
        code: "custom",
        message: "At most 50 document type language lists are allowed.",
      });
    }
  });

const sanityLocaleCatalogSchema = z
  .object({
    documentType: z.string().trim().min(1).max(128).default("locale"),
    tagField: z.string().trim().min(1).max(64).default("tag"),
    titleField: z.string().trim().min(1).max(64).default("name"),
  })
  .default({
    documentType: "locale",
    tagField: "tag",
    titleField: "name",
  });

const webflowToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    siteId: z.string().trim().min(1).max(128).optional(),
    collectionIds: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    runQa: z.boolean().default(true),
    // When false (default), approved translations are written as staged
    // secondary-locale drafts. When true, pushed locales go live immediately.
    publishOnPush: z.boolean().default(false),
    // When false, a push leaves text alone that somebody wrote or changed in Webflow. Automations
    // leave it out and replace that text.
    overwriteRemoteChanges: z.boolean().optional(),
  })
  .default({
    enabled: false,
    collectionIds: [],
    sourceLocale: "en",
    targetLocales: [],
    existingTranslationPolicy: "seed_empty",
    runQa: true,
    publishOnPush: false,
  });

const storyblokToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    // Folder full slugs to import. Empty falls back to the connection's folders.
    folderSlugs: z.array(z.string().trim().min(1).max(512)).max(50).default([]),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    runQa: z.boolean().default(true),
    // When false, a push leaves text alone that somebody wrote or changed in Storyblok. Automations
    // leave it out and replace that text.
    overwriteRemoteChanges: z.boolean().optional(),
  })
  .default({
    enabled: false,
    folderSlugs: [],
    targetLocales: [],
    existingTranslationPolicy: "seed_empty",
    runQa: true,
  });

const zendeskToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    connectionId: z.string().uuid().optional(),
    // Sections to import, with the sections inside them. Empty means the whole help center.
    sectionIds: z.array(z.string().trim().min(1).max(64)).max(100).default([]),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    includeDrafts: z.boolean().default(false),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
    // When false, pushed translations are saved as drafts and published ones stay as they are.
    publishTranslations: z.boolean().default(false),
    // When true, a push replaces text that somebody changed in Zendesk since.
    overwriteRemoteChanges: z.boolean().default(false),
  })
  .default({
    enabled: false,
    sectionIds: [],
    targetLocales: [],
    includeDrafts: false,
    existingTranslationPolicy: "seed_empty",
    publishTranslations: false,
    overwriteRemoteChanges: false,
  });

const sanityToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    projectId: z.string().trim().min(1).max(128).optional(),
    dataset: z.string().trim().min(1).max(128).optional(),
    documentTypes: z.array(z.string().trim().min(1).max(128)).max(50).default([]),
    documentTypeModes: sanityDocumentTypeModesSchema,
    localeCatalog: sanityLocaleCatalogSchema,
    languages: z.array(z.string().trim().min(1).max(32)).max(50).default([]),
    languagesByType: sanityLanguagesByTypeSchema,
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    includeDrafts: z.boolean().default(true),
    overwriteSanityDrafts: z.boolean().default(true),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
  })
  .default({
    enabled: false,
    documentTypes: [],
    documentTypeModes: {},
    localeCatalog: {
      documentType: "locale",
      tagField: "tag",
      titleField: "name",
    },
    languages: [],
    languagesByType: {},
    sourceLocale: "en",
    targetLocales: [],
    includeDrafts: true,
    overwriteSanityDrafts: true,
    existingTranslationPolicy: "seed_empty",
  });

/** A page or a database that an automation translates. */
export const notionSourceSchema = z.object({
  kind: z.enum(["page", "database"]),
  // Not every id in Notion has the version digit that `uuid` checks for.
  id: z.guid(),
  // As it was when it was chosen, to name it when Notion doesn't answer.
  title: z.string().trim().max(500).default(""),
});

/** The most pages and databases that are chosen by name. */
export const NOTION_MAX_SOURCES = 200;

export const notionSourcesSchema = z.array(notionSourceSchema).max(NOTION_MAX_SOURCES);

const notionToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    // Whose Notion account reads and writes the pages.
    workosUserId: z.string().trim().min(1).max(128).optional(),
    sources: notionSourcesSchema.default([]),
    includeSubpages: z.boolean().default(false),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    // When true, a push replaces text that somebody changed on a translated page since.
    overwriteRemoteChanges: z.boolean().default(false),
  })
  .default({
    enabled: false,
    sources: [],
    includeSubpages: false,
    targetLocales: [],
    overwriteRemoteChanges: false,
  });

const googleDriveToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    folderIds: z.array(z.string().uuid()).max(50).default([]),
    fileIds: z.array(z.string().trim().min(1).max(128)).max(500).default([]),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    includeTranslatedFiles: z.boolean().default(false),
    translationOutput: z.enum(GOOGLE_DRIVE_TRANSLATION_OUTPUTS).default("folder"),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
  })
  .default({
    enabled: false,
    folderIds: [],
    fileIds: [],
    targetLocales: [],
    includeTranslatedFiles: false,
    translationOutput: DEFAULT_GOOGLE_DRIVE_TRANSLATION_OUTPUT,
    existingTranslationPolicy: "seed_empty",
  });

const intercomToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    workosUserId: z.string().trim().min(1).max(128).optional(),
    restEndpoint: intercomRestEndpointSchema.default("us"),
    helpCenterId: z.string().trim().min(1).max(64).optional(),
    helpCenterLocales: z.array(z.string().trim().min(1).max(32)).max(50).default([]),
    collectionIds: z.array(z.string().trim().min(1).max(64)).max(50).default([]),
    sourceLocale: z.string().trim().min(1).max(32).default("en"),
    targetLocales: z.array(z.string().trim().min(1).max(32)).max(40).default([]),
    includeDrafts: z.boolean().default(true),
    overwriteIntercomDrafts: z.boolean().default(true),
    existingTranslationPolicy: z
      .enum(["seed_empty", "refresh_imported", "overwrite_all"])
      .default("seed_empty"),
  })
  .default({
    enabled: false,
    restEndpoint: "us",
    helpCenterLocales: [],
    collectionIds: [],
    sourceLocale: "en",
    targetLocales: [],
    includeDrafts: true,
    overwriteIntercomDrafts: true,
    existingTranslationPolicy: "seed_empty",
  });

const crowdinToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    projectId: z.string().trim().min(1).max(128).optional(),
  })
  .default({ enabled: false });

export const workspaceAutomationWebSearchProviderSchema = z.enum(["auto", "perplexity", "exa"]);

const webSearchToolConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    provider: workspaceAutomationWebSearchProviderSchema.default("auto"),
  })
  .default({ enabled: false, provider: "auto" });

function migrateLegacyTranslationToolConfig(
  value: Record<string, unknown>,
): Record<string, unknown> {
  const { translation: legacyTranslation, ...rest } = value;
  if (!legacyTranslation || typeof legacyTranslation !== "object") {
    return rest;
  }

  const legacy = legacyTranslation as {
    enabled?: unknown;
    useProjectTargetLocales?: unknown;
    targetLocales?: unknown;
  };
  if (!legacy.enabled) {
    return rest;
  }

  const hasCreateNativeTmsJob =
    rest.createNativeTmsJob && typeof rest.createNativeTmsJob === "object";
  const hasAssignTranslateWithAgent =
    rest.assignTranslateWithAgent && typeof rest.assignTranslateWithAgent === "object";

  return {
    ...rest,
    ...(hasCreateNativeTmsJob
      ? {}
      : {
          createNativeTmsJob: {
            enabled: true,
            useProjectTargetLocales: legacy.useProjectTargetLocales ?? true,
            targetLocales: Array.isArray(legacy.targetLocales) ? legacy.targetLocales : [],
          },
        }),
    ...(hasAssignTranslateWithAgent
      ? {}
      : {
          assignTranslateWithAgent: {
            enabled: true,
          },
        }),
  };
}

const toolConfigObjectSchema = z
  .object({
    github: githubToolConfigSchema.optional(),
    slack: slackToolConfigSchema.optional(),
    email: emailToolConfigSchema.optional(),
    githubComment: githubCommentToolConfigSchema.optional(),
    contentful: contentfulToolConfigSchema.optional(),
    createNativeTmsJob: createNativeTmsJobToolConfigSchema.optional(),
    assignTranslateWithAgent: assignTranslateWithAgentToolConfigSchema.optional(),
    listIssues: listIssuesToolConfigSchema.optional(),
    createIssue: createIssueToolConfigSchema.optional(),
    knowledge: knowledgeToolConfigSchema.optional(),
    knowledgeFiles: knowledgeFilesToolConfigSchema.optional(),
    mcp: mcpToolConfigSchema.optional(),
    semrush: semrushToolConfigSchema.optional(),
    zernio: zernioToolConfigSchema.optional(),
    ahrefs: ahrefsToolConfigSchema.optional(),
    gitlab: gitlabToolConfigSchema.optional(),
    bitbucket: bitbucketToolConfigSchema.optional(),
    intercom: intercomToolConfigSchema.optional(),
    googleDrive: googleDriveToolConfigSchema.optional(),
    sanity: sanityToolConfigSchema.optional(),
    webflow: webflowToolConfigSchema.optional(),
    storyblok: storyblokToolConfigSchema.optional(),
    zendesk: zendeskToolConfigSchema.optional(),
    notion: notionToolConfigSchema.optional(),
    braze: brazeToolConfigSchema.optional(),
    brazeCampaigns: brazeCampaignsToolConfigSchema.optional(),
    customerIo: customerIoToolConfigSchema.optional(),
    iterable: iterableToolConfigSchema.optional(),
    loops: loopsToolConfigSchema.optional(),
    hubspot: hubspotToolConfigSchema.optional(),
    mailchimp: mailchimpToolConfigSchema.optional(),
    crowdin: crowdinToolConfigSchema.optional(),
    webSearch: webSearchToolConfigSchema.optional(),
  })
  .default({});

export const toolConfigSchema = z.preprocess((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return migrateLegacyTranslationToolConfig(value as Record<string, unknown>);
}, toolConfigObjectSchema);

export const workspaceAutomationSkillIdsSchema = z
  .array(z.string().trim().min(1).max(64))
  .max(MAX_WORKSPACE_AUTOMATION_SKILLS);

export function normalizeSkillIds(value: unknown): string[] {
  const parsed = workspaceAutomationSkillIdsSchema.safeParse(value);
  return parsed.success ? [...new Set(parsed.data)] : [];
}

export const workspaceAutomationConfigSchema = z.object({
  projectId: optionalProjectIdSchema,
  triggerConfig: triggerConfigSchema,
  repositoryTarget: repositoryTargetSchema,
  toolConfig: toolConfigSchema,
  kind: workspaceAutomationKindSchema.optional(),
  syncConfig: contentSyncConfigSchema.optional(),
});

export type WorkspaceAutomationStatus = z.infer<typeof workspaceAutomationStatusSchema>;
export type WorkspaceAutomationRunStatus = z.infer<typeof workspaceAutomationRunStatusSchema>;
export type WorkspaceAutomationRunTriggerSource = z.infer<
  typeof workspaceAutomationRunTriggerSourceSchema
>;
export type WorkspaceAutomationTriggerConfig = z.infer<typeof triggerConfigSchema>;
export type WorkspaceAutomationRepositoryTarget = z.infer<typeof repositoryTargetSchema>;
export type WorkspaceAutomationSlackToolConfig = z.infer<typeof slackToolConfigSchema>;
export type WorkspaceAutomationEmailToolConfig = z.infer<typeof emailToolConfigSchema>;
export type WorkspaceAutomationGithubCommentToolConfig = z.infer<
  typeof githubCommentToolConfigSchema
>;
export type WorkspaceAutomationContentfulToolConfig = z.infer<typeof contentfulToolConfigSchema>;
export type WorkspaceAutomationCreateNativeTmsJobToolConfig = z.infer<
  typeof createNativeTmsJobToolConfigSchema
>;
export type WorkspaceAutomationAssignTranslateWithAgentToolConfig = z.infer<
  typeof assignTranslateWithAgentToolConfigSchema
>;
export type WorkspaceAutomationListIssuesToolConfig = z.infer<typeof listIssuesToolConfigSchema>;
export type WorkspaceAutomationCreateIssueToolConfig = z.infer<typeof createIssueToolConfigSchema>;
export type WorkspaceAutomationKnowledgeToolConfig = z.infer<typeof knowledgeToolConfigSchema>;
export type WorkspaceAutomationKnowledgeFilesToolConfig = z.infer<
  typeof knowledgeFilesToolConfigSchema
>;
export type WorkspaceAutomationMcpToolConfig = z.infer<typeof mcpToolConfigSchema>;
export type WorkspaceAutomationSemrushToolConfig = z.infer<typeof semrushToolConfigSchema>;
export type WorkspaceAutomationZernioToolConfig = z.infer<typeof zernioToolConfigSchema>;
export type WorkspaceAutomationAhrefsToolConfig = z.infer<typeof ahrefsToolConfigSchema>;
export type WorkspaceAutomationGitlabToolConfig = z.infer<typeof gitlabToolConfigSchema>;
export type WorkspaceAutomationIntercomToolConfig = z.infer<typeof intercomToolConfigSchema>;
export type WorkspaceAutomationGoogleDriveToolConfig = z.infer<typeof googleDriveToolConfigSchema>;
export type WorkspaceAutomationSanityToolConfig = z.infer<typeof sanityToolConfigSchema>;
export type WorkspaceAutomationWebflowToolConfig = z.infer<typeof webflowToolConfigSchema>;
export type WorkspaceAutomationStoryblokToolConfig = z.infer<typeof storyblokToolConfigSchema>;
export type WorkspaceAutomationZendeskToolConfig = z.infer<typeof zendeskToolConfigSchema>;
export type WorkspaceAutomationNotionToolConfig = z.infer<typeof notionToolConfigSchema>;
export type NotionSource = z.infer<typeof notionSourceSchema>;
export type WorkspaceAutomationBrazeToolConfig = z.infer<typeof brazeToolConfigSchema>;
export type WorkspaceAutomationBrazeCampaignsToolConfig = z.infer<
  typeof brazeCampaignsToolConfigSchema
>;
export type WorkspaceAutomationCustomerIoToolConfig = z.infer<typeof customerIoToolConfigSchema>;
export type WorkspaceAutomationIterableToolConfig = z.infer<typeof iterableToolConfigSchema>;
export type WorkspaceAutomationLoopsToolConfig = z.infer<typeof loopsToolConfigSchema>;
export type WorkspaceAutomationHubspotToolConfig = z.infer<typeof hubspotToolConfigSchema>;
export type WorkspaceAutomationMailchimpToolConfig = z.infer<typeof mailchimpToolConfigSchema>;
export type WorkspaceAutomationCrowdinToolConfig = z.infer<typeof crowdinToolConfigSchema>;
export type WorkspaceAutomationWebSearchProvider = z.infer<
  typeof workspaceAutomationWebSearchProviderSchema
>;
export type WorkspaceAutomationWebSearchToolConfig = z.infer<typeof webSearchToolConfigSchema>;
export type WorkspaceAutomationToolConfig = z.infer<typeof toolConfigObjectSchema>;

export type WorkspaceAutomationVersionConflictError = {
  code: "version_conflict";
  message: "Automation changed. Reload before saving.";
};

export type UpdateWorkspaceAutomationError =
  | WorkspaceAutomationConfigValidationError
  | WorkspaceAutomationVersionConflictError;

export type WorkspaceAutomationConfigValidationError =
  | {
      code: "github_repository_target_required";
      message: "Enabled GitHub tools require a GitHub repository target.";
    }
  | {
      code: "gitlab_repository_target_required";
      message: "Enabled GitLab tools require a GitLab project target.";
    }
  | {
      code: "gitlab_github_exclusive";
      message: "GitHub and GitLab cannot be enabled on the same automation.";
    }
  | {
      code: "gitlab_agent_trigger_required";
      message: "GitLab repo agent automations support scheduled or manual triggers only.";
    }
  | {
      code: "gitlab_not_connected";
      message: "Connect GitLab in Integrations before using it.";
    }
  | {
      code: "gitlab_pipes_needs_reauthorization";
      message: "Reconnect GitLab in Integrations, then try again.";
    }
  | {
      code: "gitlab_pipes_unavailable";
      message: "GitLab isn't available right now. Contact support if this continues.";
    }
  | {
      code: "bitbucket_repository_target_required";
      message: "Enabled Bitbucket tools require a Bitbucket repository target.";
    }
  | {
      code: "bitbucket_repository_exclusive";
      message: "Bitbucket can't be enabled with GitHub or GitLab on the same automation.";
    }
  | {
      code: "bitbucket_agent_trigger_required";
      message: "Bitbucket repo agent automations support scheduled or manual triggers only.";
    }
  | {
      code: "bitbucket_not_connected";
      message: "Connect Bitbucket in Integrations before using it.";
    }
  | {
      code: "intercom_not_connected";
      message: "Connect Intercom in Integrations before using it.";
    }
  | {
      code: "intercom_pipes_needs_reauthorization";
      message: "Reconnect Intercom in Integrations, then try again.";
    }
  | {
      code: "intercom_pipes_unavailable";
      message: "Intercom isn't available right now. Contact support if this continues.";
    }
  | {
      code: "intercom_help_center_required";
      message: "Choose an Intercom Help Center for this automation.";
    }
  | {
      code: "intercom_target_locales_unmapped";
      message: "One or more selected Intercom target locales do not exist on this Help Center.";
    }
  | {
      code: "intercom_source_locale_unmapped";
      message: "The source locale does not match an Intercom Help Center locale.";
    }
  | {
      code: "intercom_source_locale_mismatch";
      message: "The Intercom source locale must be the same language as the project source locale.";
    }
  | {
      code: "google_drive_not_connected";
      message: "Connect Google Drive in Integrations before using it.";
    }
  | {
      code: "google_drive_pipes_needs_reauthorization";
      message: "Reconnect Google Drive in Integrations, then try again.";
    }
  | {
      code: "google_drive_pipes_unavailable";
      message: "Google Drive isn't available right now. Contact support if this continues.";
    }
  | {
      code: "google_drive_folders_required";
      message: "Choose at least one connected Google Drive folder or file for this automation.";
    }
  | {
      code: "google_drive_folders_invalid";
      message: "One or more Google Drive folders are not connected for this workspace.";
    }
  | {
      code: "google_drive_target_locales_invalid";
      message: "Target locales must be a subset of the project target locales.";
    }
  | {
      code: "sanity_not_connected";
      message: "Connect Sanity in Integrations before using it.";
    }
  | {
      code: "sanity_pipes_needs_reauthorization";
      message: "Reconnect Sanity in Integrations, then try again.";
    }
  | {
      code: "sanity_pipes_unavailable";
      message: "Sanity isn't available right now. Contact support if this continues.";
    }
  | {
      code: "sanity_project_required";
      message: "Choose a Sanity project and dataset for this automation.";
    }
  | {
      code: "sanity_document_types_required";
      message: "Choose at least one Sanity document type to import.";
    }
  | {
      code: "sanity_target_locales_unmapped";
      message: "One or more selected Sanity target locales do not exist on this dataset.";
    }
  | {
      code: "sanity_source_locale_unmapped";
      message: "The source locale does not match a Sanity language tag.";
    }
  | {
      code: "sanity_source_locale_mismatch";
      message: "The Sanity source locale must be the same language as the project source locale.";
    }
  | {
      code: "webflow_not_connected";
      message: string;
    }
  | {
      code: "webflow_connection_required";
      message: "Choose a Webflow connection.";
    }
  | {
      code: "webflow_collection_ids_required";
      message: "Choose at least one Webflow collection.";
    }
  | {
      code: "webflow_source_locale_mismatch";
      message: string;
    }
  | {
      code: "storyblok_not_connected";
      message: string;
    }
  | {
      code: "storyblok_connection_required";
      message: "Choose a Storyblok connection.";
    }
  | {
      code: "zendesk_not_connected";
      message: string;
    }
  | {
      code: "zendesk_connection_required";
      message: "Choose a Zendesk connection.";
    }
  | {
      code: "notion_not_connected";
      message: "Connect Notion in Integrations before using it.";
    }
  | {
      code: "notion_needs_reauthorization";
      message: "Reconnect Notion in Integrations, then try again.";
    }
  | {
      code: "notion_unavailable";
      message: "Notion isn't available right now. Contact support if this continues.";
    }
  | {
      code: "notion_sources_required";
      message: "Choose at least one Notion page or database.";
    }
  | {
      code: "braze_not_connected";
      message: "Connect Braze in Integrations before using it.";
    }
  | {
      code: "braze_pipes_needs_reauthorization";
      message: "Reconnect Braze in Integrations, then try again.";
    }
  | {
      code: "braze_pipes_unavailable";
      message: "Braze isn't available right now. Contact support if this continues.";
    }
  | {
      code: "braze_endpoint_missing";
      message: "Save a Braze REST cluster in Integrations before using it.";
    }
  | {
      code: "braze_source_locale_mismatch";
      message: "The Braze source locale must be the same language as the project source locale.";
    }
  | {
      code: "braze_skills_exclusive";
      message: "Choose either Braze Email Templates or Braze Campaigns & Canvas, not both.";
    }
  | {
      code: "customer_io_not_connected";
      message: "Connect Customer.io in Integrations before using it.";
    }
  | {
      code: "customer_io_pipes_needs_reauthorization";
      message: "Reconnect Customer.io in Integrations, then try again.";
    }
  | {
      code: "customer_io_pipes_unavailable";
      message: "Customer.io isn't available right now. Contact support if this continues.";
    }
  | {
      code: "loops_not_connected";
      message: "Connect Loops in Integrations before using it.";
    }
  | {
      code: "loops_pipes_needs_reauthorization";
      message: "Reconnect Loops in Integrations, then try again.";
    }
  | {
      code: "loops_pipes_unavailable";
      message: "Loops isn't available right now. Contact support if this continues.";
    }
  | {
      code: "hubspot_not_connected";
      message: "Connect HubSpot in Integrations before using it.";
    }
  | {
      code: "hubspot_pipes_needs_reauthorization";
      message: "Reconnect HubSpot in Integrations, then try again.";
    }
  | {
      code: "hubspot_pipes_unavailable";
      message: "HubSpot isn't available right now. Contact support if this continues.";
    }
  | {
      code: "mailchimp_not_connected";
      message: "Connect Mailchimp in Integrations before using it.";
    }
  | {
      code: "mailchimp_pipes_needs_reauthorization";
      message: "Reconnect Mailchimp in Integrations, then try again.";
    }
  | {
      code: "mailchimp_pipes_unavailable";
      message: "Mailchimp isn't available right now. Contact support if this continues.";
    }
  | {
      code: "iterable_not_connected";
      message: "Connect Iterable in Integrations before using it.";
    }
  | {
      code: "iterable_pipes_needs_reauthorization";
      message: "Reconnect Iterable in Integrations, then try again.";
    }
  | {
      code: "iterable_pipes_unavailable";
      message: "Iterable isn't available right now. Contact support if this continues.";
    }
  | {
      code: "cms_translation_skills_exclusive";
      message: "Choose one CMS translation skill per automation.";
    }
  | {
      code: "skill_not_found";
      message: "A selected skill is no longer available. Remove it and try again.";
    }
  | {
      code: "skill_trigger_incompatible";
      message: "A selected skill does not work with this trigger.";
    }
  | {
      code: "skill_tools_required";
      message: "A selected skill needs a tool that is not enabled.";
    }
  | {
      code: "instructions_or_skill_required";
      message: "Add a skill or write instructions.";
    }
  | {
      code: "author_not_found";
      message: "Choose an active admin or localisation manager in this workspace.";
    }
  | {
      code: "project_required";
      message: "Choose a Hyperlocalise project for this automation.";
    }
  | {
      code: "github_trigger_required";
      message: "Enabled GitHub tools require a scheduled or GitHub push trigger.";
    }
  | {
      code: "github_agent_trigger_required";
      message: "GitHub repo agent automations support scheduled or manual triggers only.";
    }
  | {
      code: "github_push_branches_required";
      message: "GitHub triggers require at least one branch pattern.";
    }
  | {
      code: "github_events_required";
      message: "GitHub triggers require at least one event.";
    }
  | {
      code: "scheduled_workflow_required";
      message: "Scheduled automations require at least one GitHub, GitLab, Contentful, Intercom, Sanity, Webflow, Google Drive, Braze, Customer.io, Queries, Web Search, or Crowdin workflow tool.";
    }
  | {
      code: "invalid_automation_timezone";
      message: "Choose a valid timezone for the schedule.";
    }
  | {
      code: "contentful_connection_required";
      message: "Enabled Contentful tools require a Contentful connection.";
    }
  | {
      code: "contentful_target_locales_required";
      message: "Enabled Contentful tools require at least one target locale.";
    }
  | {
      code: "contentful_entry_id_required";
      message: "Scheduled Contentful automations require an entry ID.";
    }
  | {
      code: "slack_not_connected";
      message: "Enable the Slack integration before using Slack notifications.";
    }
  | {
      code: "slack_channel_required";
      message: "Choose a Slack channel for automation notifications.";
    }
  | {
      code: "email_provider_not_connected";
      message: "Connect an email provider in Integrations before using email notifications.";
    }
  | {
      code: "email_pipes_needs_reauthorization";
      message: "Reconnect your email provider in Integrations, then try again.";
    }
  | {
      code: "email_pipes_unavailable";
      message: "email providers isn't available right now. Contact support if this continues.";
    }
  | {
      code: "email_from_required";
      message: "Add a verified sender address for email notifications.";
    }
  | {
      code: "email_recipients_required";
      message: "Add at least one email recipient for automation notifications.";
    }
  | {
      code: "create_native_tms_job_target_locales_required";
      message: "Create job requires at least one target locale.";
    }
  | {
      code: "assign_translate_with_agent_requires_create_job";
      message: "Translate with agent requires Create job to be enabled.";
    }
  | {
      code: "source_upload_workflow_required";
      message: "Source upload triggers require Create job to be enabled.";
    }
  | {
      code: "google_drive_trigger_requires_files";
      message: "The Google Drive trigger needs Google Drive folders or files to watch.";
    }
  | {
      code: "mcp_connection_required";
      message: "Enabled MCP Server tools require an MCP server connection.";
    }
  | {
      code: "mcp_connection_not_found";
      message: "The selected MCP server connection was not found. Choose another connection.";
    }
  | {
      code: "mcp_not_connected";
      message: "Enable the selected MCP server connection in Integrations before using it.";
    }
  | {
      code: "semrush_connection_required";
      message: "Enabled Semrush tools require a Semrush connection.";
    }
  | {
      code: "semrush_connection_not_found";
      message: "The selected Semrush connection was not found. Choose another connection.";
    }
  | {
      code: "semrush_not_connected";
      message: "Enable the selected Semrush connection in Integrations before using it.";
    }
  | {
      code: "zernio_connection_required";
      message: "Enabled Zernio tools require a Zernio connection.";
    }
  | {
      code: "zernio_connection_not_found";
      message: "The selected Zernio connection was not found. Choose another connection.";
    }
  | {
      code: "zernio_not_connected";
      message: "Enable the selected Zernio connection in Integrations before using it.";
    }
  | {
      code: "ahrefs_not_connected";
      message: "Connect Ahrefs in Integrations before using it.";
    }
  | {
      code: "ahrefs_pipes_needs_reauthorization";
      message: "Reconnect Ahrefs in Integrations, then try again.";
    }
  | {
      code: "ahrefs_pipes_unavailable";
      message: "Ahrefs isn't available right now. Contact support if this continues.";
    }
  | {
      code: "crowdin_project_required";
      message: "Enabled Crowdin tools require a Crowdin-linked project.";
    }
  | {
      code: "crowdin_project_not_found";
      message: "The selected Crowdin project was not found. Choose another project.";
    }
  | {
      code: "crowdin_project_not_linked";
      message: "The selected project is not linked to Crowdin. Choose a Crowdin project.";
    }
  | {
      code: "crowdin_not_connected";
      message: "Connect Crowdin in Integrations before using Crowdin review tools.";
    }
  | {
      code: "content_sync_config_required";
      message: "Content sync requires a provider, resource, and project folder.";
    }
  | {
      code: "content_sync_provider_folder_required";
      message: "Git content sync requires a provider folder.";
    }
  | {
      code: "content_sync_folder_invalid";
      message: "Choose a safe relative folder path.";
    }
  | {
      code: "content_sync_items_required";
      message: "Choose what to bring in.";
    }
  | {
      code: "content_sync_content_types_required";
      message: "Choose which content types to bring in.";
    }
  | {
      code: "content_sync_path_template_required";
      message: "Say where each language's files are, for example {{locale}}.json.";
    }
  | {
      code: "content_sync_path_template_invalid";
      message: "The language file paths need {{locale}}, with ** only as a whole folder (twice at most), at most two * or {{locale}} in a name, and at most eight in all.";
    }
  | {
      code: "content_sync_provider_not_ready";
      message: "Content sync runs with GitHub, GitLab or Bitbucket. Use the connector in Integrations for other sources.";
    }
  | {
      code: "content_sync_duplicate";
      message: "This project already syncs that source folder.";
    }
  | {
      code: "content_sync_connection_required";
      message: "Connect this provider in Integrations before enabling content sync.";
    };

export function hasWorkspaceAutomationContentfulWorkflow(
  toolConfig: WorkspaceAutomationToolConfig,
) {
  return Boolean(toolConfig.contentful?.enabled);
}

export function hasWorkspaceAutomationCreateNativeTmsJobTool(
  toolConfig: WorkspaceAutomationToolConfig,
) {
  return Boolean(toolConfig.createNativeTmsJob?.enabled);
}

export function hasWorkspaceAutomationAssignTranslateWithAgentTool(
  toolConfig: WorkspaceAutomationToolConfig,
) {
  return Boolean(toolConfig.assignTranslateWithAgent?.enabled);
}

export function hasWorkspaceAutomationListIssuesTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.listIssues?.enabled);
}

export function hasWorkspaceAutomationCreateIssueTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.createIssue?.enabled);
}

export function hasWorkspaceAutomationKnowledgeTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.knowledge?.enabled);
}

export function hasWorkspaceAutomationKnowledgeFilesTool(
  toolConfig: WorkspaceAutomationToolConfig,
) {
  return Boolean(toolConfig.knowledgeFiles?.enabled);
}

export function hasWorkspaceAutomationMcpTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.mcp?.enabled);
}

export function hasWorkspaceAutomationSemrushTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.semrush?.enabled);
}

export function hasWorkspaceAutomationZernioTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.zernio?.enabled);
}

export function hasWorkspaceAutomationAhrefsTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.ahrefs?.enabled);
}

export function hasWorkspaceAutomationGitlabTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.gitlab?.enabled);
}

export function hasWorkspaceAutomationIntercomTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.intercom?.enabled);
}

export function hasWorkspaceAutomationSanityTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.sanity?.enabled);
}

export function hasWorkspaceAutomationWebflowTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.webflow?.enabled);
}

export function hasWorkspaceAutomationStoryblokTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.storyblok?.enabled);
}

export function hasWorkspaceAutomationZendeskTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.zendesk?.enabled);
}

export function hasWorkspaceAutomationNotionTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.notion?.enabled);
}

export function hasWorkspaceAutomationGoogleDriveTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.googleDrive?.enabled);
}

export function hasWorkspaceAutomationBrazeTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.braze?.enabled);
}

export function hasWorkspaceAutomationBrazeCampaignsTool(
  toolConfig: WorkspaceAutomationToolConfig,
) {
  return Boolean(toolConfig.brazeCampaigns?.enabled);
}

export function hasWorkspaceAutomationCustomerIoTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.customerIo?.enabled);
}

export function hasWorkspaceAutomationIterableTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.iterable?.enabled);
}

export function hasWorkspaceAutomationLoopsTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.loops?.enabled);
}

export function hasWorkspaceAutomationHubspotTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.hubspot?.enabled);
}

export function hasWorkspaceAutomationMailchimpTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.mailchimp?.enabled);
}

export function hasWorkspaceAutomationCrowdinTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.crowdin?.enabled);
}

export function hasWorkspaceAutomationWebSearchTool(toolConfig: WorkspaceAutomationToolConfig) {
  return Boolean(toolConfig.webSearch?.enabled);
}

export type WorkspaceAutomationRecord = {
  id: string;
  organizationId: string;
  authorUserId: string | null;
  authorName?: string | null;
  status: WorkspaceAutomationStatus;
  kind?: WorkspaceAutomationKind;
  name: string;
  instructions: string;
  model: WorkspaceAutomationModel;
  projectId: string | null;
  triggerConfig: WorkspaceAutomationTriggerConfig;
  repositoryTarget: WorkspaceAutomationRepositoryTarget;
  toolConfig: WorkspaceAutomationToolConfig;
  skillIds?: string[];
  syncConfig?: ContentSyncConfig | null;
  configVersion: number;
  nextRunAt: string | null;
  lastRunStatus?: WorkspaceAutomationRunStatus | null;
  lastRunError?: string | null;
  lastRunAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export function isContentSyncAutomation(
  automation: Pick<WorkspaceAutomationRecord, "kind">,
): boolean {
  return resolveWorkspaceAutomationKind(automation.kind) === "content_sync";
}

type AutomationAuthor = {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
};

export function formatWorkspaceAutomationAuthorName(
  author: AutomationAuthor | null | undefined,
): string | null {
  if (!author) {
    return null;
  }

  const name = [author.firstName, author.lastName].filter(Boolean).join(" ").trim();
  if (name.length > 0) {
    return name;
  }

  const email = author.email?.trim();
  return email && email.length > 0 ? email : null;
}

export function readOptionalProjectId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function hoistLegacyWorkspaceAutomationProjectId(
  toolConfig: Record<string, unknown> | WorkspaceAutomationToolConfig,
): string | null {
  const rawToolConfig = toolConfig as Record<string, unknown>;
  const contentful =
    rawToolConfig.contentful && typeof rawToolConfig.contentful === "object"
      ? (rawToolConfig.contentful as { projectId?: unknown }).projectId
      : undefined;
  const translation =
    rawToolConfig.translation && typeof rawToolConfig.translation === "object"
      ? (rawToolConfig.translation as { projectId?: unknown }).projectId
      : undefined;
  const github =
    rawToolConfig.github && typeof rawToolConfig.github === "object"
      ? (rawToolConfig.github as { projectId?: unknown }).projectId
      : undefined;

  // Only hoist when every non-empty legacy tool projectId agrees. The pre-header
  // UI let Contentful diverge from the header-owned GitHub/translation pickers;
  // preferring one winner would silently run those tools against the wrong project.
  const distinctProjectIds = [
    ...new Set(
      [contentful, translation, github]
        .map((value) => readOptionalProjectId(value))
        .filter((value): value is string => value !== null),
    ),
  ];
  return distinctProjectIds.length === 1 ? (distinctProjectIds[0] ?? null) : null;
}

export type WorkspaceAutomationRunRecord = {
  id: string;
  automationId: string;
  organizationId: string;
  triggerSource: WorkspaceAutomationRunTriggerSource;
  status: WorkspaceAutomationRunStatus;
  idempotencyKey: string | null;
  inputSnapshot: Record<string, unknown>;
  outputSummary: Record<string, unknown>;
  error: Record<string, unknown> | null;
  githubRepositoryAutomationJobId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function normalizeTriggerConfig(
  value: Record<string, unknown>,
): WorkspaceAutomationTriggerConfig {
  return triggerConfigSchema.parse(value);
}

export function normalizeRepositoryTarget(
  value: Record<string, unknown>,
): WorkspaceAutomationRepositoryTarget {
  return repositoryTargetSchema.parse(value);
}

export function normalizeToolConfig(value: Record<string, unknown>): WorkspaceAutomationToolConfig {
  return toolConfigSchema.parse(value);
}
