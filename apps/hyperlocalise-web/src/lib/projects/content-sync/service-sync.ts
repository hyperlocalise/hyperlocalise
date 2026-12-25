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
import { dirname } from "node:path/posix";

import { and, countDistinct, desc, eq, inArray } from "drizzle-orm";

import {
  contentSyncConfigSchema,
  isSameSyncItem,
  isServiceSyncProvider,
  SERVICE_SYNC_PROVIDERS,
  SERVICE_SYNC_SETUP,
  type ContentSyncConfig,
  type ContentSyncItem,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import type { ContentSyncError } from "@/lib/agents/content-sync/execute-github-content-sync";
import {
  normalizeToolConfig,
  toolConfigSchema,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationToolConfig,
} from "@/lib/agents/workspace-automation-types";
import { BRAZE_PIPES_SLUG } from "@/lib/braze/constants";
import { runImportBrazeCampaigns } from "@/lib/braze/import-braze-campaigns";
import { runImportBrazeTemplates } from "@/lib/braze/import-braze-templates";
import { runPushBrazeCampaigns } from "@/lib/braze/push-braze-campaigns";
import { runPushBrazeTemplates } from "@/lib/braze/push-braze-templates";
import { getProjectContentSyncAutomation } from "@/lib/agents/workspace-automations";
import { CUSTOMER_IO_PIPES_SLUG } from "@/lib/customer-io/constants";
import { runImportCustomerIoCampaigns } from "@/lib/customer-io/import-customer-io-campaigns";
import { runPushCustomerIoCampaigns } from "@/lib/customer-io/push-customer-io-campaigns";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import {
  GOOGLE_DRIVE_PIPES_SLUG,
  GOOGLE_DRIVE_SOURCE_PATH_PREFIX,
} from "@/lib/google-drive/constants";
import { GOOGLE_DRIVE_NEEDS_REAUTHORIZATION } from "@/lib/google-drive/drive-api";
import { runImportGoogleDriveFiles } from "@/lib/google-drive/import-google-drive-files";
import { runPushGoogleDriveTranslations } from "@/lib/google-drive/push-google-drive-translations";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { runImportHubspotContent } from "@/lib/hubspot/import-hubspot-content";
import { runPushHubspotContent } from "@/lib/hubspot/push-hubspot-content";
import { ITERABLE_PIPES_SLUG } from "@/lib/iterable/constants";
import { runImportIterableTemplates } from "@/lib/iterable/import-iterable-templates";
import { runPushIterableTemplates } from "@/lib/iterable/push-iterable-templates";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { LOOPS_PIPES_SLUG } from "@/lib/loops/constants";
import { runImportLoopsEmails } from "@/lib/loops/import-loops-emails";
import { runPushLoopsEmails } from "@/lib/loops/push-loops-emails";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";
import { runImportMailchimpContent } from "@/lib/mailchimp/import-mailchimp-content";
import { runPushMailchimpContent } from "@/lib/mailchimp/push-mailchimp-content";
import { buildIntercomArticleSourcePath } from "@/lib/intercom/article-markdown";
import { INTERCOM_PIPES_SLUG } from "@/lib/intercom/constants";
import { loadIntercomHelpCenter } from "@/lib/intercom/help-center";
import { runImportIntercomArticles } from "@/lib/intercom/import-intercom-articles";
import { resolveIntercomLocaleKey, unionIntercomLocales } from "@/lib/intercom/intercom-locale";
import { loadIntercomPipesAccessToken } from "@/lib/intercom/pipes";
import { runPushIntercomTranslations } from "@/lib/intercom/push-intercom-translations";
import { NotionError } from "@/lib/notion/client";
import { NOTION_PIPES_SLUG, NOTION_SOURCE_PATH_PREFIX } from "@/lib/notion/constants";
import { runImportNotionPages } from "@/lib/notion/import-notion-pages";
import { runPushNotionTranslations } from "@/lib/notion/push-notion-translations";
import { getPipesAccountStatus } from "@/lib/pipes/accounts";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { loadSentTranslations } from "@/lib/projects/content-sync/sent-translations";
import type { SyncPush, SyncPushSkipReason } from "@/lib/projects/content-sync/sync-push";
import { createSanityClient } from "@/lib/sanity/client";
import { SANITY_PIPES_SLUG } from "@/lib/sanity/constants";
import { detectSanityDocumentTypes } from "@/lib/sanity/content-api";
import { SANITY_AUTOMATION_SOURCE_PATH_PREFIX } from "@/lib/sanity/document-json";
import { runImportSanityDocuments } from "@/lib/sanity/import-sanity-documents";
import { loadSanityPipesAccessToken } from "@/lib/sanity/pipes";
import { runPushSanityTranslations } from "@/lib/sanity/push-sanity-translations";
import { pickSanitySourceLocale } from "@/lib/sanity/sanity-locale";
import { runImportStoryblokStories } from "@/lib/storyblok/import-storyblok-stories";
import { runPushStoryblokTranslations } from "@/lib/storyblok/push-storyblok-translations";
import { runImportWebflowItems } from "@/lib/webflow/import-webflow-items";
import { runPushWebflowTranslations } from "@/lib/webflow/push-webflow-translations";
import { listZendeskConnections } from "@/lib/zendesk/connections";
import { runImportZendeskArticles } from "@/lib/zendesk/import-zendesk-articles";
import { runPushZendeskTranslations } from "@/lib/zendesk/push-zendesk-translations";
import { ZENDESK_SOURCE_PATH_PREFIX } from "@/lib/zendesk/zendesk-push-item";

const logger = createLogger("service-content-sync");

/** What an import or a push of a service did, in the words that a run of any sync uses. */
export type ServiceSyncSummary = {
  pulled: {
    uploaded: number;
    /** Not changed since the last run. */
    skipped: number;
    failed: number;
    /** Drafts, text in another language, and files that can't be translated. */
    leftOut: number;
    /** There is more than one run could read. The next one goes on. */
    limited: boolean;
  };
  pushed: {
    /** Translations sent, one for each file and language. */
    written: number;
    failed: number;
    /** Translations that wait until every string in them is approved. */
    heldBack: number;
    /** Translations left alone, because someone changed or published them in the service. */
    kept: number;
    /** Translations whose source changed in the service during the run. */
    remaining: number;
    /** Languages of the project that the service has no place for. */
    missingLocales: string[];
    error?: ContentSyncError;
  };
};

type RunInput = {
  syncId: string;
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  /** The run of the sync. Every version of a file that the run stores keeps it. */
  workflowRunId: string;
  /** Where the files of the sync go, as it was saved. */
  projectFolder: string;
};

/** A connection of the workspace, and the project folder that its files come in to. */
type WorkspaceConnection = { id: string; name: string; detail: string; folder: string };

type ServiceSync = {
  /** For a service that people connect with an account of their own. */
  pipe?: PipesProviderSlug;
  /** For a service that is connected for the whole workspace. */
  connections?: (organizationId: string) => Promise<WorkspaceConnection[]>;
  /** What a sync that brings in everything is called, when nothing else names it. */
  name?: string;
  /** The project folder of a service without connections of the workspace. */
  folder?: (config: ContentSyncConfig) => string;
  itemKinds: readonly ContentSyncItem["kind"][];
  containerId?: RegExp;
  toolConfig: (config: ContentSyncConfig) => Record<string, unknown>;
  /** The settings that only the service knows, such as its languages. Read before each run. */
  liveSettings?: (
    input: RunInput & { sourceLocale: string },
  ) => Promise<Partial<WorkspaceAutomationToolConfig>>;
  pull: (input: RunInput) => Promise<ServiceSyncSummary["pulled"]>;
  push: (input: RunInput) => Promise<Omit<ServiceSyncSummary["pushed"], "error">>;
};

/** Counts what became of each language of each file. */
function countOutcomes(outcomes: readonly { locale: string; status: string; reason?: string }[]) {
  const count = (...reasons: string[]) =>
    outcomes.filter(({ status, reason }) => status === "skipped" && reasons.includes(reason ?? ""))
      .length;
  return {
    written: outcomes.filter(({ status }) => status === "translated").length,
    failed: outcomes.filter(({ status }) => status === "failed").length,
    heldBack: count("incomplete_translations"),
    kept: count(
      "changed_in_zendesk",
      "changed_in_notion",
      "changed_in_webflow",
      "changed_in_storyblok",
      "translation_published",
    ),
    remaining: count("source_changed", "push_in_progress"),
    missingLocales: [
      ...new Set(
        outcomes
          .filter(
            ({ reason }) =>
              reason === "target_locale_unmapped" || reason === "target_locale_disabled",
          )
          .map(({ locale }) => locale),
      ),
    ],
  };
}

/** Counts what became of each language of each file, for a service that lists what it skipped. */
function countSkipped(result: {
  pushedLocales: number;
  failedLocales: number;
  unmappedLocales: string[];
  skipped: readonly { reason: string }[];
}) {
  const count = (wanted: string) => result.skipped.filter(({ reason }) => reason === wanted).length;
  return {
    written: result.pushedLocales,
    failed: result.failedLocales,
    heldBack: count("incomplete_translations"),
    kept: count("remote_newer"),
    remaining: count("source_changed"),
    missingLocales: result.unmappedLocales,
  };
}

/** Runs the pushes of a marketing service, and counts what became of each language of each file. */
async function pushFinished(
  ...pushes: ((sync: SyncPush) => Promise<{ pushedLocales: number; failedLocales: number }>)[]
) {
  const skipped: { reason: SyncPushSkipReason; locale: string }[] = [];
  const total = { pushedLocales: 0, failedLocales: 0 };
  for (const push of pushes) {
    const result = await push({
      onSkipped: (reason, locale) => skipped.push({ reason, locale }),
    });
    total.pushedLocales += result.pushedLocales;
    total.failedLocales += result.failedLocales;
  }
  const unmapped = skipped.filter(({ reason }) => reason === "locale_unmapped");
  return countSkipped({
    ...total,
    skipped,
    unmappedLocales: [...new Set(unmapped.map(({ locale }) => locale))],
  });
}

function countImported(result: { imported: number; skipped: number; failed: number }) {
  return {
    uploaded: result.imported,
    skipped: result.skipped,
    failed: result.failed,
    leftOut: 0,
    limited: false,
  };
}

/**
 * The same for a marketing service. Its import counts every message that it checked as imported, also
 * when the text hasn't changed, so the new versions of files tell the two apart. What it skipped is a
 * copy in another language, or can't be translated.
 */
async function countChecked(
  { workflowRunId, automation }: RunInput,
  result: { imported: number; skipped: number; failed: number },
) {
  const versions = schema.repositorySourceFileVersions;
  const [stored] = await db
    .select({ files: countDistinct(versions.repositorySourceFileId) })
    .from(versions)
    .where(
      and(eq(versions.projectId, automation.projectId!), eq(versions.workflowRunId, workflowRunId)),
    );
  const uploaded = Math.min(stored?.files ?? 0, result.imported);
  return {
    uploaded,
    skipped: result.imported - uploaded,
    failed: result.failed,
    leftOut: result.skipped,
    limited: false,
  };
}

/** Sanity: the project and the dataset that a sync reads, from an id such as `abc123/production`. */
function sanityDataset(config: ContentSyncConfig) {
  const [projectId, dataset] = (config.container?.id ?? "").split("/");
  return { projectId, dataset };
}

function idsOf(config: ContentSyncConfig, ...kinds: ContentSyncItem["kind"][]) {
  return (config.items ?? []).filter(({ kind }) => kinds.includes(kind)).map(({ id }) => id);
}

/** Braze: which of its two imports and pushes a sync needs. */
function chosenInBraze({ automation }: RunInput) {
  const { braze, brazeCampaigns } = automation.toolConfig;
  return {
    hasTemplates: Boolean(braze?.templateIds.length || braze?.contentBlockIds.length),
    hasCampaigns: Boolean(brazeCampaigns?.campaignIds.length || brazeCampaigns?.canvasIds.length),
  };
}

/** Every service runs with the settings that never replace what people wrote there. */
const SERVICE_SYNCS: Record<ServiceSyncProvider, ServiceSync> = {
  zendesk: {
    connections: async (organizationId) =>
      (await listZendeskConnections(organizationId)).map(
        ({ id, displayName, helpCenterSubdomain }) => ({
          id,
          name: displayName,
          detail: `${helpCenterSubdomain}.zendesk.com`,
          folder: `${ZENDESK_SOURCE_PATH_PREFIX}${helpCenterSubdomain}`,
        }),
      ),
    itemKinds: ["section"],
    toolConfig: (config) => ({
      zendesk: {
        enabled: true,
        connectionId: config.connectionId,
        sectionIds: idsOf(config, "section"),
        includeDrafts: config.includeDrafts === true,
        publishTranslations: config.publishTranslations === true,
      },
    }),
    pull: async (input) => {
      const result = await runImportZendeskArticles(input);
      return {
        uploaded: result.imported,
        skipped: result.skipped,
        failed: result.failed,
        leftOut: result.skippedDrafts + result.skippedOtherLanguage,
        limited: false,
      };
    },
    push: async (input) => countOutcomes((await runPushZendeskTranslations(input)).outcomes),
  },
  notion: {
    pipe: NOTION_PIPES_SLUG,
    folder: () => NOTION_SOURCE_PATH_PREFIX.slice(0, -1),
    itemKinds: ["page", "database"],
    toolConfig: (config) => ({
      notion: {
        enabled: true,
        workosUserId: config.connectionId,
        sources: config.items ?? [],
        includeSubpages: config.includeSubpages === true,
      },
    }),
    pull: async (input) => {
      const result = await runImportNotionPages(input);
      return {
        uploaded: result.imported,
        skipped: result.skipped,
        failed: result.failed + result.unavailable.length,
        leftOut: result.skippedOtherLanguage,
        limited: result.limited,
      };
    },
    push: async (input) => countOutcomes((await runPushNotionTranslations(input)).outcomes),
  },
  google_drive: {
    pipe: GOOGLE_DRIVE_PIPES_SLUG,
    folder: () => GOOGLE_DRIVE_SOURCE_PATH_PREFIX,
    itemKinds: ["folder", "file"],
    toolConfig: (config) => ({
      googleDrive: {
        enabled: true,
        workosUserId: config.connectionId,
        // A file that was added in Integrations is stored like a folder.
        folderIds: idsOf(config, "folder", "file"),
      },
    }),
    pull: async (input) => {
      const result = await runImportGoogleDriveFiles(input);
      return {
        uploaded: result.imported,
        skipped: result.skipped - result.skippedFiles.length,
        failed: result.failed,
        leftOut: result.skippedFiles.length,
        limited: result.truncated > 0,
      };
    },
    push: async (input) => {
      const result = await runPushGoogleDriveTranslations(input);
      const skipped = result.skippedFiles.flatMap(({ locales }) => locales);
      return {
        written: result.pushed,
        failed: result.failed,
        heldBack: skipped.filter(({ reason }) => reason === "no_approved_translations").length,
        kept: 0,
        remaining: 0,
        missingLocales: [],
      };
    },
  },
  intercom: {
    pipe: INTERCOM_PIPES_SLUG,
    folder: ({ container }) =>
      dirname(
        buildIntercomArticleSourcePath({
          helpCenterId: container!.id,
          helpCenterName: container!.title,
          articleId: "article",
        }),
      ),
    itemKinds: ["collection"],
    toolConfig: (config) => ({
      intercom: {
        enabled: true,
        workosUserId: config.connectionId,
        helpCenterId: config.container?.id,
        collectionIds: idsOf(config, "collection"),
        includeDrafts: config.includeDrafts === true,
        overwriteIntercomDrafts: false,
      },
    }),
    liveSettings: async ({ organizationId, automation, sourceLocale }) => {
      const settings = automation.toolConfig.intercom!;
      const token = await loadIntercomPipesAccessToken({
        localOrganizationId: organizationId,
        workosUserId: settings.workosUserId!,
      });
      if (isErr(token)) {
        throw new Error(token.error.code);
      }
      const loaded = await loadIntercomHelpCenter({
        accessToken: token.value,
        helpCenterId: settings.helpCenterId!,
      });
      if (!loaded) {
        throw new Error("intercom_help_center_missing");
      }
      const { locales, defaultLocale } = loaded.helpCenter;
      const helpCenterLocales = unionIntercomLocales(locales, defaultLocale ? [defaultLocale] : []);
      const source = resolveIntercomLocaleKey(sourceLocale, helpCenterLocales);
      if (!source) {
        throw new Error("intercom_source_locale_unmapped");
      }
      return {
        intercom: {
          ...settings,
          restEndpoint: loaded.restEndpoint,
          helpCenterLocales,
          sourceLocale: source,
        },
      };
    },
    pull: async (input) => countImported(await runImportIntercomArticles(input)),
    push: async (input) => countSkipped(await runPushIntercomTranslations(input)),
  },
  sanity: {
    pipe: SANITY_PIPES_SLUG,
    folder: ({ container }) => `${SANITY_AUTOMATION_SOURCE_PATH_PREFIX}/${container!.id}`,
    itemKinds: ["document_type"],
    containerId: /^[a-z0-9-]+\/~?[a-z0-9_-]+$/i,
    toolConfig: (config) => ({
      sanity: {
        enabled: true,
        workosUserId: config.connectionId,
        ...sanityDataset(config),
        documentTypes: idsOf(config, "document_type"),
        includeDrafts: config.includeDrafts === true,
        overwriteSanityDrafts: false,
      },
    }),
    liveSettings: async ({ organizationId, automation, sourceLocale }) => {
      const settings = automation.toolConfig.sanity!;
      const token = await loadSanityPipesAccessToken({
        localOrganizationId: organizationId,
        workosUserId: settings.workosUserId!,
      });
      if (isErr(token)) {
        throw new Error(token.error.code);
      }
      const { languages, types } = await detectSanityDocumentTypes({
        client: createSanityClient({
          token: token.value,
          projectId: settings.projectId!,
          dataset: settings.dataset!,
          includeDrafts: true,
        }),
        typeNames: settings.documentTypes,
        localeCatalog: settings.localeCatalog,
      });
      const source = pickSanitySourceLocale({
        catalog: languages,
        projectSourceLocale: sourceLocale,
      });
      if (!source) {
        throw new Error("sanity_source_locale_mismatch");
      }
      return {
        sanity: {
          ...settings,
          languages,
          languagesByType: Object.fromEntries(types.map((type) => [type.name, type.languages])),
          sourceLocale: source,
        },
      };
    },
    pull: async (input) => countImported(await runImportSanityDocuments(input)),
    push: async (input) => countSkipped(await runPushSanityTranslations(input)),
  },
  webflow: {
    connections: async (organizationId) => {
      const table = schema.webflowConnections;
      const rows = await db
        .select({ id: table.id, name: table.displayName, siteId: table.siteId })
        .from(table)
        .where(eq(table.organizationId, organizationId))
        .orderBy(desc(table.createdAt));
      return rows.map(({ id, name, siteId }) => ({
        id,
        name,
        detail: siteId,
        folder: `webflow/${siteId}`,
      }));
    },
    itemKinds: ["collection"],
    toolConfig: (config) => ({
      webflow: {
        enabled: true,
        connectionId: config.connectionId,
        collectionIds: idsOf(config, "collection"),
        publishOnPush: config.publishTranslations === true,
        overwriteRemoteChanges: false,
      },
    }),
    liveSettings: async ({ automation, sourceLocale }) => ({
      webflow: { ...automation.toolConfig.webflow!, sourceLocale },
    }),
    pull: async (input) => countImported(await runImportWebflowItems(input)),
    push: async (input) => countOutcomes((await runPushWebflowTranslations(input)).outcomes),
  },
  storyblok: {
    connections: async (organizationId) => {
      const table = schema.storyblokConnections;
      const rows = await db
        .select({ id: table.id, name: table.displayName, spaceId: table.spaceId })
        .from(table)
        .where(eq(table.organizationId, organizationId))
        .orderBy(desc(table.createdAt));
      return rows.map(({ id, name, spaceId }) => ({
        id,
        name,
        detail: spaceId,
        folder: `storyblok/${spaceId}`,
      }));
    },
    itemKinds: ["folder"],
    toolConfig: (config) => ({
      storyblok: {
        enabled: true,
        connectionId: config.connectionId,
        folderSlugs: idsOf(config, "folder"),
        overwriteRemoteChanges: false,
      },
    }),
    pull: async (input) => countImported(await runImportStoryblokStories(input)),
    push: async (input) => countOutcomes((await runPushStoryblokTranslations(input)).outcomes),
  },
  braze: {
    pipe: BRAZE_PIPES_SLUG,
    folder: () => "braze",
    itemKinds: ["template", "content_block", "campaign", "canvas"],
    toolConfig: (config) => {
      const account = {
        enabled: true,
        workosUserId: config.connectionId,
        overwriteWhenRemoteNewer: false,
      };
      return {
        braze: {
          ...account,
          templateIds: idsOf(config, "template"),
          contentBlockIds: idsOf(config, "content_block"),
        },
        brazeCampaigns: {
          ...account,
          campaignIds: idsOf(config, "campaign"),
          canvasIds: idsOf(config, "canvas"),
        },
      };
    },
    liveSettings: async ({ automation, sourceLocale }) => ({
      braze: { ...automation.toolConfig.braze!, sourceLocale },
      brazeCampaigns: { ...automation.toolConfig.brazeCampaigns!, sourceLocale },
    }),
    // Campaigns need more rights of the API key, so they are only read when somebody chose one.
    pull: async (input) => {
      const { hasTemplates, hasCampaigns } = chosenInBraze(input);
      const none = { imported: 0, skipped: 0, failed: 0 };
      const run = { ...input, onlyChosen: true };
      const templates = hasTemplates ? await runImportBrazeTemplates(run) : none;
      const campaigns = hasCampaigns ? await runImportBrazeCampaigns(run) : none;
      return countChecked(input, {
        imported: templates.imported + campaigns.imported,
        skipped: templates.skipped + campaigns.skipped,
        failed: templates.failed + campaigns.failed,
      });
    },
    push: (input) => {
      const { hasTemplates, hasCampaigns } = chosenInBraze(input);
      return pushFinished(
        ...(hasTemplates ? [(sync: SyncPush) => runPushBrazeTemplates({ ...input, sync })] : []),
        ...(hasCampaigns ? [(sync: SyncPush) => runPushBrazeCampaigns({ ...input, sync })] : []),
      );
    },
  },
  iterable: {
    pipe: ITERABLE_PIPES_SLUG,
    folder: () => "iterable",
    itemKinds: ["template", "snippet"],
    toolConfig: (config) => ({
      iterable: {
        enabled: true,
        workosUserId: config.connectionId,
        templateIds: idsOf(config, "template"),
        snippetIds: idsOf(config, "snippet"),
      },
    }),
    liveSettings: async ({ automation, sourceLocale }) => ({
      iterable: { ...automation.toolConfig.iterable!, sourceLocale },
    }),
    pull: async (input) =>
      countChecked(input, await runImportIterableTemplates({ ...input, onlyChosen: true })),
    push: (input) => pushFinished((sync) => runPushIterableTemplates({ ...input, sync })),
  },
  customer_io: {
    pipe: CUSTOMER_IO_PIPES_SLUG,
    folder: () => "customer-io",
    itemKinds: ["campaign", "broadcast", "newsletter", "transactional"],
    toolConfig: (config) => ({
      customerIo: {
        enabled: true,
        workosUserId: config.connectionId,
        campaignIds: idsOf(config, "campaign"),
        broadcastIds: idsOf(config, "broadcast"),
        newsletterIds: idsOf(config, "newsletter"),
        transactionalMessageIds: idsOf(config, "transactional"),
        overwriteWhenRemoteNewer: false,
      },
    }),
    pull: async (input) => countChecked(input, await runImportCustomerIoCampaigns(input)),
    push: async (input) => {
      const { syncId, organizationId, automation } = input;
      const projectId = automation.projectId!;
      const sent = await loadSentTranslations({ syncId, organizationId, projectId });
      return pushFinished((sync) =>
        runPushCustomerIoCampaigns({ ...input, sync: { ...sync, sent } }),
      );
    },
  },
  loops: {
    pipe: LOOPS_PIPES_SLUG,
    name: "Loops",
    folder: () => "loops",
    itemKinds: ["transactional", "campaign", "workflow"],
    toolConfig: (config) => ({
      loops: {
        enabled: true,
        workosUserId: config.connectionId,
        transactionalIds: idsOf(config, "transactional"),
        campaignIds: idsOf(config, "campaign"),
        workflowIds: idsOf(config, "workflow"),
      },
    }),
    liveSettings: async ({ automation, sourceLocale }) => ({
      loops: { ...automation.toolConfig.loops!, sourceLocale },
    }),
    pull: async (input) => countChecked(input, await runImportLoopsEmails(input)),
    push: (input) => pushFinished((sync) => runPushLoopsEmails({ ...input, sync })),
  },
  hubspot: {
    pipe: HUBSPOT_PIPES_SLUG,
    folder: () => "hubspot",
    itemKinds: ["email", "form", "blog_post"],
    toolConfig: (config) => ({
      hubspot: {
        enabled: true,
        workosUserId: config.connectionId,
        emailIds: idsOf(config, "email"),
        formIds: idsOf(config, "form"),
        blogPostIds: idsOf(config, "blog_post"),
        overwriteWhenRemoteNewer: false,
      },
    }),
    liveSettings: async ({ automation, sourceLocale }) => ({
      hubspot: { ...automation.toolConfig.hubspot!, sourceLocale },
    }),
    pull: async (input) => countChecked(input, await runImportHubspotContent(input)),
    push: (input) => pushFinished((sync) => runPushHubspotContent({ ...input, sync })),
  },
  mailchimp: {
    pipe: MAILCHIMP_PIPES_SLUG,
    name: "Mailchimp",
    folder: () => "mailchimp",
    itemKinds: ["campaign", "template"],
    toolConfig: (config) => ({
      mailchimp: {
        enabled: true,
        workosUserId: config.connectionId,
        campaignIds: idsOf(config, "campaign"),
        templateIds: idsOf(config, "template"),
        overwriteWhenRemoteNewer: false,
      },
    }),
    pull: async (input) => countChecked(input, await runImportMailchimpContent(input)),
    push: (input) => pushFinished((sync) => runPushMailchimpContent({ ...input, sync })),
  },
};

const NEEDS_RECONNECT_ERROR: ContentSyncError = {
  code: "content_sync_service_needs_reconnect",
  message: "Connect the account again in Integrations, then try again.",
};

const NOT_CONNECTED_ERROR: ContentSyncError = {
  code: "content_sync_service_not_connected",
  message: "Connect the service in Integrations first.",
};

const UNAVAILABLE_ERROR: ContentSyncError = {
  code: "content_sync_service_unavailable",
  message: "The service couldn't be reached. Try again or check Integrations.",
};

const ITEMS_MISSING_ERROR: ContentSyncError = {
  code: "content_sync_items_missing",
  message: "Some of the chosen content is no longer there. Choose it again.",
};

const SOURCE_LOCALE_MISSING_ERROR: ContentSyncError = {
  code: "content_sync_source_locale_missing",
  message: "The service doesn't have the project's source language.",
};

const RUN_ERRORS: Record<string, ContentSyncError> = {
  zendesk_not_connected: NOT_CONNECTED_ERROR,
  notion_not_connected: NOT_CONNECTED_ERROR,
  intercom_not_connected: NOT_CONNECTED_ERROR,
  sanity_not_connected: NOT_CONNECTED_ERROR,
  webflow_not_connected: NOT_CONNECTED_ERROR,
  storyblok_not_connected: NOT_CONNECTED_ERROR,
  braze_not_connected: NOT_CONNECTED_ERROR,
  iterable_not_connected: NOT_CONNECTED_ERROR,
  customer_io_not_connected: NOT_CONNECTED_ERROR,
  loops_not_connected: NOT_CONNECTED_ERROR,
  hubspot_not_connected: NOT_CONNECTED_ERROR,
  mailchimp_not_connected: NOT_CONNECTED_ERROR,
  notion_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  intercom_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  sanity_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  braze_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  iterable_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  customer_io_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  loops_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  hubspot_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  mailchimp_pipes_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  [GOOGLE_DRIVE_NEEDS_REAUTHORIZATION.message]: NEEDS_RECONNECT_ERROR,
  zendesk_source_locale_unavailable: SOURCE_LOCALE_MISSING_ERROR,
  intercom_source_locale_unmapped: SOURCE_LOCALE_MISSING_ERROR,
  sanity_source_locale_mismatch: SOURCE_LOCALE_MISSING_ERROR,
  webflow_source_locale_mismatch: SOURCE_LOCALE_MISSING_ERROR,
  braze_source_locale_unmapped: SOURCE_LOCALE_MISSING_ERROR,
  iterable_source_locale_unmapped: SOURCE_LOCALE_MISSING_ERROR,
  intercom_help_center_missing: ITEMS_MISSING_ERROR,
  storyblok_translation_export_unavailable: {
    code: "content_sync_storyblok_plan",
    message: "The plan of this Storyblok space doesn't include translation export.",
  },
};

/** What to tell people about an import or a push that stopped, without showing its internals. */
function runError(error: unknown): ContentSyncError {
  const reasons =
    error instanceof NotionError
      ? [error.code]
      : error instanceof Error
        ? [error.message, String(error.cause)]
        : [];
  const known = reasons.find((reason) => RUN_ERRORS[reason]);
  if (known) {
    return RUN_ERRORS[known];
  }
  // The service itself refused the account.
  const status =
    typeof error === "object" && error
      ? "statusCode" in error
        ? error.statusCode
        : "status" in error && error.status
      : undefined;
  return status === 401 ? NEEDS_RECONNECT_ERROR : UNAVAILABLE_ERROR;
}

/** Brings in what people chose in a connected service, then sends approved translations back. */
export async function executeServiceContentSync(input: {
  organizationId: string;
  projectId: string;
  syncId: string;
  runId: string;
  provider: ServiceSyncProvider;
  syncConfig: ContentSyncConfig;
}): Promise<Result<ServiceSyncSummary, ContentSyncError>> {
  const { organizationId, projectId, syncId, runId: workflowRunId, provider } = input;
  const run = {
    syncId,
    organizationId,
    workflowRunId,
    projectFolder: input.syncConfig.projectFolder,
  };
  const service = SERVICE_SYNCS[provider];
  const saved = await getProjectContentSyncAutomation({ organizationId, syncId });
  if (!saved) {
    return err(NOT_CONNECTED_ERROR);
  }
  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);
  const warn = (error: unknown, message: string) =>
    logger.warn({ syncId, provider, err: serializeErrorForLog(error) }, message);

  let automation = saved;
  let pulled: ServiceSyncSummary["pulled"];
  try {
    const live = await service.liveSettings?.({
      ...run,
      automation,
      sourceLocale: project?.sourceLocale?.trim() || "en",
    });
    automation = { ...saved, toolConfig: { ...saved.toolConfig, ...live } };
    pulled = await service.pull({ ...run, automation });
  } catch (error) {
    warn(error, "service content sync could not import");
    return err(runError(error));
  }
  if (pulled.failed > 0 && pulled.uploaded + pulled.skipped === 0) {
    return err({
      code: "content_sync_service_pull_failed",
      message: "Nothing could be imported. Check that the content can still be opened.",
    });
  }

  const nothingSent = {
    written: 0,
    failed: 0,
    heldBack: 0,
    kept: 0,
    remaining: 0,
    missingLocales: [],
  };
  if (!project?.targetLocales?.length) {
    return ok({ pulled, pushed: nothingSent });
  }
  try {
    return ok({
      pulled,
      pushed: await service.push({ ...run, automation }),
    });
  } catch (error) {
    warn(error, "service content sync could not send translations");
    return ok({ pulled, pushed: { ...nothingSent, error: runError(error) } });
  }
}

/**
 * Keeps the settings and the import state of a service's sync where the service's import and push
 * look for them: in an automation that belongs to the sync alone. It goes with the sync.
 */
export async function saveServiceSyncAutomation(
  tx: DatabaseTransaction,
  sync: typeof schema.projectContentSyncs.$inferSelect,
  config: ContentSyncConfig,
): Promise<void> {
  const automations = schema.workspaceAutomations;
  if (!isServiceSyncProvider(config.provider)) {
    // The sync may have been one of a service before.
    await tx.delete(automations).where(eq(automations.projectContentSyncId, sync.id));
    return;
  }
  const settings = {
    name: config.resourceKey,
    toolConfig: normalizeToolConfig(
      SERVICE_SYNCS[config.provider].toolConfig(config),
    ) satisfies WorkspaceAutomationToolConfig,
  };
  await tx
    .insert(automations)
    .values({
      ...settings,
      organizationId: sync.organizationId,
      projectId: sync.projectId,
      projectContentSyncId: sync.id,
      authorUserId: sync.updatedByUserId,
      // Nothing but the sync may run it, and it doesn't count as one of the workspace's automations.
      status: "archived",
      instructions: "",
      triggerConfig: { mode: "manual" },
    })
    .onConflictDoUpdate({ target: automations.projectContentSyncId, set: settings });
}

/** Whether two settings of a sync read the same content through the account of a person. */
function hasSameScope(left: ContentSyncConfig, right: ContentSyncConfig) {
  return (
    left.provider === right.provider &&
    left.container?.id === right.container?.id &&
    Boolean(left.includeSubpages) === Boolean(right.includeSubpages) &&
    Boolean(left.includeDrafts) === Boolean(right.includeDrafts) &&
    hasSameItems(left.items, right.items)
  );
}

function hasSameItems(left: ContentSyncItem[] = [], right: ContentSyncItem[] = []) {
  return (
    left.length === right.length &&
    left.every((item) => right.some((other) => isSameSyncItem(item, other)))
  );
}

/** The first thing chosen, and how many more there are: "Handbook +2". */
export function nameOfItems(items: readonly ContentSyncItem[], fallback: string) {
  const first = items.find(({ title }) => title)?.title ?? fallback;
  return items.length > 1 ? `${first} +${items.length - 1}` : first;
}

/** Whether a sync is named after what was chosen, because it has no connection or place to name. */
export function isNamedAfterItems(provider: ServiceSyncProvider) {
  const { account, hasContainer } = SERVICE_SYNC_SETUP[provider];
  return account === "own" && !hasContainer;
}

/** The Google Drive folders and files among these that the person added, by id. */
async function findDriveFolders(organizationId: string, workosUserId: string, ids: string[]) {
  const folders = schema.googleDriveFolders;
  const rows = await db
    .select({ id: folders.id, name: folders.name })
    .from(folders)
    .where(
      and(
        eq(folders.organizationId, organizationId),
        eq(folders.connectedByWorkosUserId, workosUserId),
        inArray(
          folders.id,
          ids.filter((id) => UUID.test(id)),
        ),
      ),
    );
  return new Map(rows.map(({ id, name }) => [id, name]));
}

/**
 * Checks what a sync of a service was given, and fills in what the server decides: the account it
 * runs with, its name and where its files go.
 */
export async function resolveServiceSync(input: {
  organizationId: string;
  /** Who saves the sync. */
  workosUserId: string;
  config: ContentSyncConfig & { provider: ServiceSyncProvider };
  previous: ContentSyncConfig | null;
}): Promise<Result<ContentSyncConfig, ContentSyncError>> {
  const { organizationId, config, previous } = input;
  const { provider } = config;
  const service = SERVICE_SYNCS[provider];
  let items = config.items ?? [];

  let connection: WorkspaceConnection | undefined;
  let { connectionId } = config;
  if (service.connections) {
    connection = (await service.connections(organizationId)).find(({ id }) => id === connectionId);
    if (!connection) {
      return err({
        code: "content_sync_service_connection_removed",
        message: "The chosen connection no longer exists. Choose another connection.",
      });
    }
  } else {
    // A colleague who only changes when it runs doesn't take the sync over to their own account.
    // One who widens what comes in does: the account's owner didn't agree to share the rest.
    const keepsAccount = previous !== null && hasSameScope(previous, config);
    connectionId = keepsAccount ? previous.connectionId : input.workosUserId;
    if (!keepsAccount) {
      const account = await getPipesAccountStatus({
        provider: service.pipe!,
        localOrganizationId: organizationId,
        workosUserId: connectionId,
      });
      if (isErr(account)) {
        return err(UNAVAILABLE_ERROR);
      }
      if (!account.value.connected) {
        return err(
          account.value.needsReauthorization ? NEEDS_RECONNECT_ERROR : NOT_CONNECTED_ERROR,
        );
      }
    }
  }

  if (provider === "google_drive") {
    const names = await findDriveFolders(
      organizationId,
      connectionId,
      items.map(({ id }) => id),
    );
    if (!items.every(({ id }) => names.has(id))) {
      return err(ITEMS_MISSING_ERROR);
    }
    items = items.map((item) => ({ ...item, title: names.get(item.id)! }));
  }

  // The folder of a Help Center has the name it was saved with, and the files that came in stay
  // there when it gets another name.
  const keepsFolder =
    previous?.provider === provider &&
    config.container !== undefined &&
    previous.container?.id === config.container.id;

  const resolved: ContentSyncConfig = {
    provider,
    connectionId,
    resourceKey:
      connection?.name ||
      config.container?.title ||
      nameOfItems(items, config.container?.id ?? service.name ?? provider),
    providerFolder: "",
    projectFolder:
      connection?.folder ?? (keepsFolder ? previous.projectFolder : service.folder!(config)),
    container: SERVICE_SYNC_SETUP[provider].hasContainer ? config.container : undefined,
    items,
    includeDrafts: config.includeDrafts,
    publishTranslations: config.publishTranslations,
    includeSubpages: config.includeSubpages,
  };
  // What the service has no such content for can't be saved.
  const isPossible =
    items.every(({ kind }) => service.itemKinds.includes(kind)) &&
    (service.containerId?.test(config.container?.id ?? "") ?? true) &&
    toolConfigSchema.safeParse(service.toolConfig(resolved)).success &&
    contentSyncConfigSchema.safeParse(resolved).success;
  return isPossible ? ok(resolved) : err(ITEMS_MISSING_ERROR);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Whether a service can be synced with now. `unknown` when its connection couldn't be checked. */
export type SyncServiceStatus = "connected" | "needs_reconnect" | "not_connected" | "unknown";

export type SyncServiceConnection = {
  status: SyncServiceStatus;
  /** The workspace's connections. Empty for a service that people connect with their own account. */
  connections: { id: string; name: string; detail: string }[];
};

/** What the person can sync with, for each connected service. */
export async function listSyncServices(input: {
  organizationId: string;
  workosUserId: string;
}): Promise<Record<ServiceSyncProvider, SyncServiceConnection>> {
  const load = async ({ connections, pipe }: ServiceSync): Promise<SyncServiceConnection> => {
    if (connections) {
      const found = await connections(input.organizationId);
      return {
        status: found.length > 0 ? "connected" : "not_connected",
        connections: found.map(({ id, name, detail }) => ({ id, name, detail })),
      };
    }
    const account = await getPipesAccountStatus({
      provider: pipe!,
      localOrganizationId: input.organizationId,
      workosUserId: input.workosUserId,
    });
    const status = isErr(account)
      ? "unknown"
      : account.value.needsReauthorization
        ? "needs_reconnect"
        : account.value.connected
          ? "connected"
          : "not_connected";
    return { status, connections: [] };
  };
  const entries = await Promise.all(
    SERVICE_SYNC_PROVIDERS.map(
      async (provider) => [provider, await load(SERVICE_SYNCS[provider])] as const,
    ),
  );
  return Object.fromEntries(entries) as Record<ServiceSyncProvider, SyncServiceConnection>;
}

/** Whose account a saved sync runs with, or null for one that runs with a shared connection. */
export async function loadServiceSyncAccount(input: {
  config: ContentSyncConfig | null;
  workosUserId: string;
}): Promise<{ name: string | null; isOwn: boolean } | null> {
  const { config } = input;
  if (!config || !isServiceSyncProvider(config.provider) || !SERVICE_SYNCS[config.provider].pipe) {
    return null;
  }
  const { users } = schema;
  const [user] = await db
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email })
    .from(users)
    .where(eq(users.workosUserId, config.connectionId))
    .limit(1);
  return {
    name: user ? [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email : null,
    isOwn: config.connectionId === input.workosUserId,
  };
}
