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
import { and, eq } from "drizzle-orm";

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { isKnownRemoteText, recordRemoteText } from "@/lib/translation/remote-text";
import { sourceKeysMissingApprovedTranslations } from "@/lib/sanity/push-sanity-translations";

import { WebflowDataClient } from "./client";
import { WEBFLOW_PUSH_CONCURRENCY } from "./constants";
import {
  buildWebflowItemSourcePath,
  hashWebflowTranslationMap,
  parseWebflowTranslationMapJson,
} from "./document-json";
import { extractWebflowFieldStrings, listTranslatableWebflowFields } from "./field-detector";
import type { WebflowCollectionItem } from "./types";
import { loadWebflowConnectionWithToken } from "./webflow-connection-access";
import { mapProjectLocalesToWebflow } from "./webflow-locale";
import { buildWebflowLocalePatch } from "./webflow-locale-patch";

const logger = createLogger("push-webflow-translations");

export type PushWebflowTranslationsResult = {
  pushedLocales: number;
  failedLocales: number;
  skippedLocales: number;
  outcomes: Array<{
    itemId: string;
    locale: string;
    status: "translated" | "skipped" | "failed";
    reason?: string;
  }>;
};

export function readWebflowPushSourcePaths(
  inputSnapshot: object | null | undefined,
): string[] | undefined {
  if (!inputSnapshot || !("sourcePaths" in inputSnapshot)) {
    return undefined;
  }
  const raw = (inputSnapshot as { sourcePaths?: unknown }).sourcePaths;
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

function selectWebflowPushSyncStates<
  T extends { siteId: string; collectionId: string; slug: string },
>(syncStates: T[], sourcePaths?: readonly string[]): T[] {
  if (!sourcePaths) {
    return syncStates;
  }
  const selected = new Set(sourcePaths.filter((path) => path.trim().length > 0));
  return syncStates.filter((state) =>
    selected.has(
      buildWebflowItemSourcePath({
        siteId: state.siteId,
        collectionId: state.collectionId,
        slug: state.slug,
      }),
    ),
  );
}

function hasFieldData(current: Record<string, unknown>, wanted: Record<string, string>): boolean {
  return Object.entries(wanted).every(([slug, value]) => current[slug] === value);
}

function isPublished({ lastPublished, lastUpdated }: WebflowCollectionItem): boolean {
  return Boolean(
    lastPublished && lastUpdated && Date.parse(lastPublished) >= Date.parse(lastUpdated),
  );
}

/** The fields of an item that hold something else than the source text in this language. */
function translatedFields(
  item: WebflowCollectionItem,
  fields: ReturnType<typeof listTranslatableWebflowFields>,
  sourceMap: Record<string, string>,
) {
  return Object.fromEntries(
    Object.entries(extractWebflowFieldStrings({ fields, fieldData: item.fieldData })).filter(
      ([slug, text]) => sourceMap[slug] !== text,
    ),
  );
}

export async function runPushWebflowTranslations(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: readonly string[];
  sourceFileId?: string;
}): Promise<PushWebflowTranslationsResult> {
  const webflow = input.automation.toolConfig.webflow;
  const result: PushWebflowTranslationsResult = {
    pushedLocales: 0,
    failedLocales: 0,
    skippedLocales: 0,
    outcomes: [],
  };

  if (!webflow?.enabled || !webflow.connectionId) {
    throw new Error("push_webflow_translations_not_configured");
  }

  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("push_webflow_translations_project_required");
  }

  const loaded = await loadWebflowConnectionWithToken({
    organizationId: input.organizationId,
    connectionId: webflow.connectionId,
  });
  if (!loaded?.token) {
    throw new Error("webflow_not_connected");
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, projectId),
      ),
    )
    .limit(1);

  if (!project) {
    throw new Error("push_webflow_translations_project_required");
  }

  const client = new WebflowDataClient({ accessToken: loaded.token });
  const siteResult = await client.getSite(webflow.siteId || loaded.connection.siteId);
  if (isErr(siteResult)) {
    throw new Error(siteResult.error.message);
  }

  const localeMapping = mapProjectLocalesToWebflow({
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales: Array.isArray(project.targetLocales)
      ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
      : [],
    webflowLocales: siteResult.value.locales,
    configuredSourceLocale: webflow.sourceLocale,
    configuredTargetLocales: webflow.targetLocales,
  });

  const syncStates = selectWebflowPushSyncStates(
    await db
      .select()
      .from(schema.webflowItemSyncStates)
      .where(eq(schema.webflowItemSyncStates.automationId, input.automation.id)),
    input.sourcePaths,
  );

  const translationService = new ProjectTranslationService();

  await mapWithConcurrency(syncStates, WEBFLOW_PUSH_CONCURRENCY, async (syncState) => {
    const reportItem = (status: "skipped" | "failed", reason: string) => {
      for (const target of localeMapping.targets) {
        if (!target.webflowLocale) {
          continue;
        }
        result[status === "failed" ? "failedLocales" : "skippedLocales"] += 1;
        result.outcomes.push({
          itemId: syncState.itemId,
          locale: target.projectLocale,
          status,
          reason,
        });
      }
    };

    const collectionResult = await client.getCollection(syncState.collectionId);
    if (isErr(collectionResult)) {
      reportItem("failed", collectionResult.error.message);
      return;
    }
    const translatableFields = listTranslatableWebflowFields(collectionResult.value);

    const sourcePath = buildWebflowItemSourcePath({
      siteId: syncState.siteId,
      collectionId: syncState.collectionId,
      slug: syncState.slug,
    });
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId: input.organizationId,
      projectId,
      sourcePath,
    });
    if (!latestVersion?.storedFileId) {
      reportItem("skipped", "source_file_missing");
      return;
    }

    const sourceContent = await getStoredFileContent({
      organizationId: input.organizationId,
      projectId,
      fileId: latestVersion.storedFileId,
    });
    // A file from an earlier import can hold a field that is not translated any more.
    const translatableSlugs = new Set(translatableFields.map((field) => field.slug));
    const sourceMap = Object.fromEntries(
      Object.entries(parseWebflowTranslationMapJson(sourceContent.content.toString("utf8"))).filter(
        ([slug]) => translatableSlugs.has(slug),
      ),
    );
    const liveSource = await client.getCollectionItem({
      collectionId: syncState.collectionId,
      itemId: syncState.itemId,
      cmsLocaleId: localeMapping.sourceCmsLocaleId!,
    });
    if (isErr(liveSource)) {
      reportItem(
        "failed",
        liveSource.error.status === 404 ? "item_deleted" : liveSource.error.message,
      );
      return;
    }
    const liveMap = extractWebflowFieldStrings({
      fields: translatableFields,
      fieldData: liveSource.value.fieldData,
    });
    if (hashWebflowTranslationMap(liveMap) !== hashWebflowTranslationMap(sourceMap)) {
      reportItem("skipped", "source_changed");
      return;
    }

    const pushRecords = { ...syncState.pushRecords };
    let pushedForItem = 0;
    for (const target of localeMapping.targets) {
      if (!target.webflowLocale) {
        result.skippedLocales += 1;
        result.outcomes.push({
          itemId: syncState.itemId,
          locale: target.projectLocale,
          status: "skipped",
          reason: target.skippedReason ?? "target_locale_unmapped",
        });
        continue;
      }

      const recordPushed = (item: WebflowCollectionItem) => {
        pushRecords[target.projectLocale] = recordRemoteText(
          extractWebflowFieldStrings({ fields: translatableFields, fieldData: item.fieldData }),
        );
      };

      try {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId: input.organizationId,
          projectId,
          sourcePath,
          targetLocale: target.projectLocale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        const approvedMap = approved.prefilled as Record<string, string>;
        if (sourceKeysMissingApprovedTranslations(Object.keys(sourceMap), approvedMap) > 0) {
          result.skippedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "skipped",
            reason: "incomplete_translations",
          });
          continue;
        }

        // One unsafe RichText field fails the whole locale: patching the other
        // fields would leave the customer's item half translated.
        const patch = buildWebflowLocalePatch({
          fields: translatableFields,
          approvedMap,
          sourceMap,
        });
        if (!patch.ok) {
          result.failedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "failed",
            reason: patch.code,
          });
          continue;
        }
        const patchFieldData = patch.fieldData;

        if (Object.keys(patchFieldData).length === 0) {
          result.skippedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "skipped",
            reason: "unchanged",
          });
          continue;
        }

        // PATCH cannot create a secondary-locale variant. When the item has
        // no variant in the target locale yet, create it with the translated
        // content in the same request instead of failing the push.
        const targetVariant = await client.getCollectionItem({
          collectionId: syncState.collectionId,
          itemId: syncState.itemId,
          cmsLocaleId: target.webflowLocale.cmsLocaleId,
        });
        if (isErr(targetVariant) && targetVariant.error.status !== 404) {
          result.failedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "failed",
            reason: targetVariant.error.message,
          });
          continue;
        }
        if (isErr(targetVariant)) {
          const createResult = await client.createCollectionItemVariant({
            collectionId: syncState.collectionId,
            itemId: syncState.itemId,
            cmsLocaleId: target.webflowLocale.cmsLocaleId,
            fieldData: {
              name: liveSource.value.fieldData.name,
              slug: liveSource.value.fieldData.slug,
              ...patchFieldData,
            },
          });
          if (isErr(createResult)) {
            result.failedLocales += 1;
            result.outcomes.push({
              itemId: syncState.itemId,
              locale: target.projectLocale,
              status: "failed",
              reason: createResult.error.message,
            });
            continue;
          }
          recordPushed(createResult.value);
        } else if (hasFieldData(targetVariant.value.fieldData, patchFieldData)) {
          recordPushed(targetVariant.value);
          // Written by an earlier push. That one may have failed before it published.
          if (!webflow.publishOnPush || isPublished(targetVariant.value)) {
            result.skippedLocales += 1;
            result.outcomes.push({
              itemId: syncState.itemId,
              locale: target.projectLocale,
              status: "skipped",
              reason: "unchanged",
            });
            continue;
          }
        } else if (
          webflow.overwriteRemoteChanges === false &&
          !isKnownRemoteText(
            translatedFields(targetVariant.value, translatableFields, sourceMap),
            pushRecords[target.projectLocale],
          )
        ) {
          result.skippedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "skipped",
            reason: "changed_in_webflow",
          });
          continue;
        } else {
          const patchResult = await client.patchCollectionItem({
            collectionId: syncState.collectionId,
            itemId: syncState.itemId,
            cmsLocaleId: target.webflowLocale.cmsLocaleId,
            fieldData: patchFieldData,
          });
          if (isErr(patchResult)) {
            result.failedLocales += 1;
            result.outcomes.push({
              itemId: syncState.itemId,
              locale: target.projectLocale,
              status: "failed",
              reason: patchResult.error.message,
            });
            continue;
          }
          recordPushed(patchResult.value);
        }

        const publishResult = webflow.publishOnPush
          ? await client.publishCollectionItem({
              collectionId: syncState.collectionId,
              itemId: syncState.itemId,
              cmsLocaleIds: [target.webflowLocale.cmsLocaleId],
            })
          : null;
        if (publishResult && isErr(publishResult)) {
          result.failedLocales += 1;
          result.outcomes.push({
            itemId: syncState.itemId,
            locale: target.projectLocale,
            status: "failed",
            reason: publishResult.error.message,
          });
          continue;
        }

        pushedForItem += 1;
        result.pushedLocales += 1;
        result.outcomes.push({
          itemId: syncState.itemId,
          locale: target.projectLocale,
          status: "translated",
        });
      } catch (error) {
        logger.warn({ error, itemId: syncState.itemId }, "webflow_push_locale_failed");
        result.failedLocales += 1;
        result.outcomes.push({
          itemId: syncState.itemId,
          locale: target.projectLocale,
          status: "failed",
          reason: "push_failed",
        });
      }
    }

    // Remembered so that the next import does not take the pushed text for a change made in Webflow.
    await db
      .update(schema.webflowItemSyncStates)
      .set({ pushRecords, ...(pushedForItem > 0 ? { lastPushedAt: new Date() } : {}) })
      .where(eq(schema.webflowItemSyncStates.id, syncState.id));
  });

  return result;
}
