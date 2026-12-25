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
import { and, eq, inArray } from "drizzle-orm";

import {
  isServiceSyncProvider,
  type ContentSyncConfig,
  type ContentSyncItem,
  type ServiceSyncProvider,
} from "@/lib/agents/content-sync/content-sync-types";
import type { ContentSyncError } from "@/lib/agents/content-sync/execute-github-content-sync";
import {
  normalizeToolConfig,
  notionSourceSchema,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationToolConfig,
} from "@/lib/agents/workspace-automation-types";
import { getProjectContentSyncAutomation } from "@/lib/agents/workspace-automations";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import {
  GOOGLE_DRIVE_PIPES_SLUG,
  GOOGLE_DRIVE_SOURCE_PATH_PREFIX,
} from "@/lib/google-drive/constants";
import { GOOGLE_DRIVE_NEEDS_REAUTHORIZATION } from "@/lib/google-drive/drive-api";
import { runImportGoogleDriveFiles } from "@/lib/google-drive/import-google-drive-files";
import { runPushGoogleDriveTranslations } from "@/lib/google-drive/push-google-drive-translations";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { NotionError } from "@/lib/notion/client";
import { NOTION_PIPES_SLUG, NOTION_SOURCE_PATH_PREFIX } from "@/lib/notion/constants";
import { runImportNotionPages } from "@/lib/notion/import-notion-pages";
import { runPushNotionTranslations } from "@/lib/notion/push-notion-translations";
import { getPipesAccountStatus } from "@/lib/pipes/accounts";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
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

type RunInput = { organizationId: string; automation: WorkspaceAutomationRecord };

type ServiceSync = {
  /** Set for a service that people connect with an account of their own. */
  pipe?: PipesProviderSlug;
  toolConfig: (config: ContentSyncConfig) => Record<string, unknown>;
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
    kept: count("changed_in_zendesk", "changed_in_notion", "translation_published"),
    remaining: count("source_changed", "push_in_progress"),
    missingLocales: [
      ...new Set(
        outcomes
          .filter(({ reason }) => reason === "target_locale_unmapped")
          .map(({ locale }) => locale),
      ),
    ],
  };
}

function idsOf(config: ContentSyncConfig, ...kinds: ContentSyncItem["kind"][]) {
  return (config.items ?? []).filter(({ kind }) => kinds.includes(kind)).map(({ id }) => id);
}

/** Every service runs with the settings that never replace what people wrote there. */
const SERVICE_SYNCS: Record<ServiceSyncProvider, ServiceSync> = {
  zendesk: {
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

const RUN_ERRORS: Record<string, ContentSyncError> = {
  zendesk_not_connected: NOT_CONNECTED_ERROR,
  notion_not_connected: NOT_CONNECTED_ERROR,
  notion_needs_reauthorization: NEEDS_RECONNECT_ERROR,
  [GOOGLE_DRIVE_NEEDS_REAUTHORIZATION.message]: NEEDS_RECONNECT_ERROR,
  zendesk_source_locale_unavailable: {
    code: "content_sync_source_locale_missing",
    message: "The service doesn't have the project's source language.",
  },
};

/** What to tell people about an import or a push that stopped, without showing its internals. */
function runError(error: unknown): ContentSyncError {
  const reason =
    error instanceof NotionError ? error.code : error instanceof Error ? error.message : "";
  return RUN_ERRORS[reason] ?? UNAVAILABLE_ERROR;
}

/** Brings in what people chose in a connected service, then sends approved translations back. */
export async function executeServiceContentSync(input: {
  organizationId: string;
  projectId: string;
  syncId: string;
  provider: ServiceSyncProvider;
}): Promise<Result<ServiceSyncSummary, ContentSyncError>> {
  const { organizationId, projectId, syncId, provider } = input;
  const service = SERVICE_SYNCS[provider];
  const automation = await getProjectContentSyncAutomation({ organizationId, syncId });
  if (!automation) {
    return err(NOT_CONNECTED_ERROR);
  }
  const warn = (error: unknown, message: string) =>
    logger.warn({ syncId, provider, err: serializeErrorForLog(error) }, message);

  let pulled: ServiceSyncSummary["pulled"];
  try {
    pulled = await service.pull({ organizationId, automation });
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
  const [project] = await db
    .select({ targetLocales: schema.projects.targetLocales })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);
  if (!project?.targetLocales?.length) {
    return ok({ pulled, pushed: nothingSent });
  }
  try {
    return ok({ pulled, pushed: await service.push({ organizationId, automation }) });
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

function hasSameItems(left: ContentSyncItem[] = [], right: ContentSyncItem[] = []) {
  return left.length === right.length && left.every(({ id }) => right.some((it) => it.id === id));
}

/** The first thing chosen, and how many more there are: "Handbook +2". */
export function nameOfItems(items: readonly ContentSyncItem[], fallback: string) {
  const first = items.find(({ title }) => title)?.title ?? fallback;
  return items.length > 1 ? `${first} +${items.length - 1}` : first;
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
  const items = config.items ?? [];
  const base = { provider: config.provider, providerFolder: "", items };

  if (config.provider === "zendesk") {
    const connection = (await listZendeskConnections(organizationId)).find(
      ({ id }) => id === config.connectionId,
    );
    if (!connection) {
      return err({
        code: "content_sync_zendesk_connection_removed",
        message: "The chosen Zendesk connection no longer exists. Choose another connection.",
      });
    }
    if (items.some(({ kind }) => kind !== "section")) {
      return err(ITEMS_MISSING_ERROR);
    }
    return ok({
      ...base,
      connectionId: connection.id,
      resourceKey: connection.displayName,
      projectFolder: `${ZENDESK_SOURCE_PATH_PREFIX}${connection.helpCenterSubdomain}`,
      includeDrafts: config.includeDrafts,
      publishTranslations: config.publishTranslations,
    });
  }

  // A colleague who only changes when it runs doesn't take the sync over to their own account.
  const keepsAccount =
    previous?.provider === config.provider && hasSameItems(previous.items, items);
  const connectionId = keepsAccount ? previous.connectionId : input.workosUserId;
  if (!keepsAccount) {
    const account = await getPipesAccountStatus({
      provider: SERVICE_SYNCS[config.provider].pipe!,
      localOrganizationId: organizationId,
      workosUserId: connectionId,
    });
    if (isErr(account)) {
      return err(UNAVAILABLE_ERROR);
    }
    if (!account.value.connected) {
      return err(account.value.needsReauthorization ? NEEDS_RECONNECT_ERROR : NOT_CONNECTED_ERROR);
    }
  }

  if (config.provider === "notion") {
    if (!items.every((item) => notionSourceSchema.safeParse(item).success)) {
      return err(ITEMS_MISSING_ERROR);
    }
    return ok({
      ...base,
      connectionId,
      resourceKey: nameOfItems(items, "Notion"),
      projectFolder: NOTION_SOURCE_PATH_PREFIX.slice(0, -1),
      includeSubpages: config.includeSubpages,
    });
  }

  const folders = schema.googleDriveFolders;
  const ids = idsOf(config, "folder", "file").filter((id) => UUID.test(id));
  const found =
    ids.length > 0
      ? await db
          .select({ id: folders.id, name: folders.name })
          .from(folders)
          .where(
            and(
              eq(folders.organizationId, organizationId),
              eq(folders.connectedByWorkosUserId, connectionId),
              inArray(folders.id, ids),
            ),
          )
      : [];
  if (found.length < items.length) {
    return err(ITEMS_MISSING_ERROR);
  }
  const named = items.map((item) => ({
    ...item,
    title: found.find(({ id }) => id === item.id)?.name ?? item.title,
  }));
  return ok({
    ...base,
    items: named,
    connectionId,
    resourceKey: nameOfItems(named, "Google Drive"),
    projectFolder: GOOGLE_DRIVE_SOURCE_PATH_PREFIX,
  });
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
  const own = async (provider: ServiceSyncProvider): Promise<SyncServiceConnection> => {
    const account = await getPipesAccountStatus({
      provider: SERVICE_SYNCS[provider].pipe!,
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
  const [zendeskConnections, notion, googleDrive] = await Promise.all([
    listZendeskConnections(input.organizationId),
    own("notion"),
    own("google_drive"),
  ]);
  return {
    zendesk: {
      status: zendeskConnections.length > 0 ? "connected" : "not_connected",
      connections: zendeskConnections.map(({ id, displayName, helpCenterSubdomain }) => ({
        id,
        name: displayName,
        detail: `${helpCenterSubdomain}.zendesk.com`,
      })),
    },
    notion,
    google_drive: googleDrive,
  };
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
