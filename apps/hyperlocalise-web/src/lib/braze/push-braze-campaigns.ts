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

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { waitsForApproval, type SyncPush } from "@/lib/projects/content-sync/sync-push";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import {
  BrazeApiError,
  brazePermissionNameFromError,
  type BrazeLocaleTranslation,
  type BrazeTemplatesClient,
} from "./client";
import { loadBrazeAutomationClient } from "./credentials";
import { selectInScopeBrazeCampaignMappings } from "./discover-locale-copies";
import { mapProjectLocalesToBraze } from "./locale";
import { createBrazeRunWarnings } from "./run-warnings";
import {
  readBrazePushSourcePaths,
  selectBrazePushMappings,
  shouldSkipUnchangedBrazePush,
} from "./push-braze-templates";
import {
  hashBrazeTranslationMap,
  parseBrazeTranslationMapJson,
  readBrazeTranslationMap,
  translatedBrazeTexts,
  type BrazeTranslationMap,
} from "./translation-map";

const logger = createLogger("push-braze-campaigns");

function isNoMultiLanguage(error: unknown): boolean {
  return error instanceof BrazeApiError && error.code === "braze_no_multi_language";
}

export function shouldTreatBrazeRemoteTranslationAsEmpty(error: unknown): boolean {
  return isNoMultiLanguage(error) || (error instanceof BrazeApiError && error.status === 404);
}

export async function loadBrazeCampaignRemoteTranslation(input: {
  localeId: string;
  load: (postLaunchDraftVersion: boolean) => Promise<BrazeLocaleTranslation[]>;
}): Promise<{ translationMap: BrazeTranslationMap; updatedAt?: string }> {
  const pick = (translations: BrazeLocaleTranslation[]) => {
    const match = translations.find((entry) => entry.locale.uuid === input.localeId);
    return {
      translationMap: readBrazeTranslationMap(match?.translation_map),
      updatedAt: match?.updatedAt,
    };
  };

  try {
    const draft = pick(await input.load(true));
    if (Object.keys(draft.translationMap).length > 0) {
      return draft;
    }
  } catch (error) {
    if (!shouldTreatBrazeRemoteTranslationAsEmpty(error)) {
      throw error;
    }
  }

  try {
    return pick(await input.load(false));
  } catch (error) {
    if (shouldTreatBrazeRemoteTranslationAsEmpty(error)) {
      return { translationMap: {} };
    }
    throw error;
  }
}

export type PushBrazeCampaignsResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  itemsProcessed: number;
  warnings: string[];
};

export { readBrazePushSourcePaths, selectBrazePushMappings, selectInScopeBrazeCampaignMappings };

export function mergeBrazeCampaignTranslationMap(input: {
  source: BrazeTranslationMap;
  remote: BrazeTranslationMap;
  approved: Record<string, string>;
}): BrazeTranslationMap {
  // Braze refuses a text that the message no longer has.
  return Object.fromEntries(
    Object.entries(input.source).map(([key, text]) => [
      key,
      input.approved[key] ?? input.remote[key] ?? text,
    ]),
  );
}

/**
 * Whether somebody changed the language in Braze since we last saw it. A translation that neither a
 * push nor an import has seen is somebody's work, too. Without a hash, Braze has no translation.
 */
export function isBrazeCampaignRemoteNewer(input: {
  lastSeenHash?: string;
  remoteHash?: string;
}): boolean {
  return input.remoteHash != null && input.lastSeenHash !== input.remoteHash;
}

export function shouldSkipBrazeCampaignLocalePush(input: {
  lastPushHash?: string;
  contentHash: string;
  overwriteWhenRemoteNewer: boolean;
  lastSeenHash?: string;
  remoteHash?: string;
}): boolean {
  const remoteNewer = isBrazeCampaignRemoteNewer(input);
  if (shouldSkipUnchangedBrazePush(input.lastPushHash, input.contentHash)) {
    return !input.overwriteWhenRemoteNewer || !remoteNewer;
  }
  return !input.overwriteWhenRemoteNewer && remoteNewer;
}

function permissionErrorMessage(error: unknown): string {
  const permission = brazePermissionNameFromError(error);
  if (permission) {
    return `This API key is missing Braze permission ${permission}.`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

export async function runPushBrazeCampaigns(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
  /** Set when a sync runs the push. */
  sync?: SyncPush;
}): Promise<PushBrazeCampaignsResult> {
  const config = input.automation.toolConfig.brazeCampaigns;
  if (!config?.enabled) {
    return {
      pushedLocales: 0,
      skippedLocales: 0,
      failedLocales: 0,
      itemsProcessed: 0,
      warnings: [],
    };
  }
  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    return {
      pushedLocales: 0,
      skippedLocales: 0,
      failedLocales: 0,
      itemsProcessed: 0,
      warnings: [],
    };
  }

  const loaded = await loadBrazeAutomationClient({
    localOrganizationId: input.organizationId,
    workosUserId: config.workosUserId,
  });
  if (isErr(loaded)) {
    throw new Error(loaded.error.message, { cause: loaded.error.code });
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    return {
      pushedLocales: 0,
      skippedLocales: 0,
      failedLocales: 0,
      itemsProcessed: 0,
      warnings: [],
    };
  }

  const projectTargetLocales = Array.isArray(project.targetLocales)
    ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
    : [];
  const localeMapping = mapProjectLocalesToBraze({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales,
    configuredSourceLocale: config.sourceLocale,
  });
  for (const locale of localeMapping.unmappedProjectTargets) {
    input.sync?.onSkipped("locale_unmapped", locale);
  }

  const mappings = selectBrazePushMappings(
    selectInScopeBrazeCampaignMappings(
      await db
        .select()
        .from(schema.brazeCampaignSyncStates)
        .where(
          and(
            eq(schema.brazeCampaignSyncStates.organizationId, input.organizationId),
            eq(schema.brazeCampaignSyncStates.automationId, input.automation.id),
            inArray(schema.brazeCampaignSyncStates.status, ["active", "push_failed"]),
          ),
        ),
      {
        campaignIds: config.campaignIds,
        canvasIds: config.canvasIds,
        onlyChosen: Boolean(input.sync),
      },
    ),
    input.sourcePaths,
  );

  const translationService = new ProjectTranslationService();
  let pushedLocales = 0;
  let skippedLocales = 0;
  let failedLocales = 0;
  let itemsProcessed = 0;
  const warnings: string[] = [];
  const warn = createBrazeRunWarnings(warnings);

  for (const mapping of mappings) {
    itemsProcessed += 1;
    const lastPushHashes = { ...mapping.lastPushContentHash };
    const importedHashes = { ...mapping.importedTranslationHashes };
    let mappingPushedLocales = 0;
    let lastError: Record<string, unknown> | null = null;
    let status: "active" | "push_failed" = "active";

    for (const projectLocale of localeMapping.jobTargetLocales) {
      const label = `${mapping.sourceName} [${projectLocale}]`;
      const localeId = mapping.localeIds[projectLocale];
      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
          targetLocale: projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        if (
          waitsForApproval(input.sync, approved, projectLocale) ||
          approved.translatedKeyCount === 0
        ) {
          skippedLocales += 1;
          continue;
        }
        if (!localeId) {
          skippedLocales += 1;
          input.sync?.onSkipped("locale_unmapped", projectLocale);
          warn(
            `${label}: the message does not have this language in Braze. Add it there, run the import again, then push.`,
          );
          continue;
        }

        const latest = await getLatestRepositorySourceFileVersion({
          organizationId: input.organizationId,
          projectId,
          sourcePath: mapping.sourcePath,
        });
        const stored =
          latest == null
            ? null
            : await getStoredFileContent({
                organizationId: input.organizationId,
                projectId,
                fileId: latest.storedFileId,
              });
        const sourceMap = parseBrazeTranslationMapJson(stored?.content.toString("utf8") ?? "");
        const remote = await loadRemoteTranslation({
          mapping,
          localeId,
          client: loaded.value.client,
        });
        const translationMap = mergeBrazeCampaignTranslationMap({
          source: sourceMap,
          remote: remote.translationMap,
          approved: approved.prefilled,
        });
        const remoteTexts = translatedBrazeTexts(sourceMap, remote.translationMap);
        const remoteHash =
          Object.keys(remoteTexts).length > 0 ? hashBrazeTranslationMap(remoteTexts) : undefined;
        const pushedTexts = translatedBrazeTexts(sourceMap, translationMap);
        const pushedHash = hashBrazeTranslationMap(pushedTexts);
        if (remoteHash === pushedHash) {
          skippedLocales += 1;
          continue;
        }
        if (
          shouldSkipBrazeCampaignLocalePush({
            lastPushHash: lastPushHashes[projectLocale],
            contentHash: pushedHash,
            overwriteWhenRemoteNewer: config.overwriteWhenRemoteNewer !== false,
            lastSeenHash: importedHashes[projectLocale] ?? lastPushHashes[projectLocale],
            remoteHash,
          })
        ) {
          if (lastPushHashes[projectLocale] !== pushedHash) {
            input.sync?.onSkipped("remote_newer", projectLocale);
            warn(
              `${label}: left as it is, because its translation was changed in Braze after the last push.`,
            );
          }
          skippedLocales += 1;
          continue;
        }

        if (mapping.resourceKind === "campaign" && mapping.campaignId) {
          await loaded.value.client.updateCampaignTranslation({
            campaignId: mapping.campaignId,
            messageVariationId: mapping.messageVariationId,
            localeId,
            translationMap,
          });
        } else if (mapping.workflowId && mapping.stepId) {
          await loaded.value.client.updateCanvasTranslation({
            workflowId: mapping.workflowId,
            stepId: mapping.stepId,
            messageVariationId: mapping.messageVariationId,
            localeId,
            translationMap,
          });
        } else {
          skippedLocales += 1;
          continue;
        }
        lastPushHashes[projectLocale] = pushedHash;
        importedHashes[projectLocale] = pushedHash;
        mappingPushedLocales += 1;
        pushedLocales += 1;
      } catch (error) {
        logger.warn({ error: permissionErrorMessage(error) }, "braze campaign push failed");
        failedLocales += 1;
        warn(`${label}: ${permissionErrorMessage(error)}`);
        status = "push_failed";
        lastError = { message: permissionErrorMessage(error) };
      }
    }

    await db
      .update(schema.brazeCampaignSyncStates)
      .set({
        lastPushContentHash: lastPushHashes,
        importedTranslationHashes: importedHashes,
        lastPushedAt: mappingPushedLocales > 0 ? new Date() : mapping.lastPushedAt,
        status,
        lastError,
        updatedAt: new Date(),
      })
      .where(eq(schema.brazeCampaignSyncStates.id, mapping.id));
  }

  return { pushedLocales, skippedLocales, failedLocales, itemsProcessed, warnings };
}

async function loadRemoteTranslation(input: {
  mapping: typeof schema.brazeCampaignSyncStates.$inferSelect;
  localeId: string;
  client: BrazeTemplatesClient;
}): Promise<{ translationMap: BrazeTranslationMap; updatedAt?: string }> {
  return loadBrazeCampaignRemoteTranslation({
    localeId: input.localeId,
    load: (postLaunchDraftVersion) => {
      if (input.mapping.resourceKind === "campaign" && input.mapping.campaignId) {
        return input.client.getCampaignTranslations({
          campaignId: input.mapping.campaignId,
          messageVariationId: input.mapping.messageVariationId,
          localeId: input.localeId,
          postLaunchDraftVersion,
        });
      }
      if (input.mapping.workflowId && input.mapping.stepId) {
        return input.client.getCanvasTranslations({
          workflowId: input.mapping.workflowId,
          stepId: input.mapping.stepId,
          messageVariationId: input.mapping.messageVariationId,
          localeId: input.localeId,
          postLaunchDraftVersion,
        });
      }
      return Promise.resolve([]);
    },
  });
}
