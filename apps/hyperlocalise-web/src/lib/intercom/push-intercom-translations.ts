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

import { db, schema } from "@/lib/database/client";
import type { DatabaseTransaction } from "@/lib/database/client";
import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";

import {
  encodeIntercomLastPushRecord,
  hashIntercomArticleContent,
  isKnownIntercomText,
  mergeIntercomLocalePushPayload,
  parseIntercomLastPushRecord,
  toIntercomArticleFields,
} from "./article-markdown";
import {
  createIntercomArticlesClient,
  getIntercomArticle,
  getIntercomArticleDraft,
  intercomArticleToImportPayload,
  intercomErrorMessage,
  isIntercomTranslationPublished,
  saveIntercomTranslationDraft,
  type IntercomArticleSummary,
} from "./articles-api";
import {
  buildIntercomArticleLocaleMapping,
  isIntercomTargetContentImportable,
  mapProjectLocalesToIntercom,
  normalizeIntercomLocaleTag,
  readIntercomLocaleContent,
  unionIntercomLocales,
} from "./intercom-locale";
import {
  assertLiveIntercomAutomationConfigVersion,
  loadLiveIntercomPushSettings,
  withCurrentIntercomAutomationConfig,
} from "./intercom-sync-current";
import {
  INTERCOM_PUSH_STALE_CONFIG,
  buildIntercomImportScopeKey,
  intercomArticleInConfiguredCollections,
  intercomMappingMatchesTarget,
  isIntercomSyncStaleConfigError,
} from "./intercom-sync-scope";
import { loadIntercomPipesAccessToken } from "./pipes";
import { loadApprovedIntercomArticleValuesByPath } from "./push-eligibility";

const logger = createLogger("push-intercom-translations");
const PUSH_CONCURRENCY = 3;

type IntercomPushSkipReason =
  | "article_deleted"
  | "source_changed"
  | "incomplete_translations"
  | "unchanged"
  | "remote_newer";

export type PushIntercomTranslationsResult = {
  pushedLocales: number;
  skippedLocales: number;
  failedLocales: number;
  articlesProcessed: number;
  /** The project's languages that the Help Center does not have. */
  unmappedLocales: string[];
  skipped: Array<{ articleId: string; locale: string; reason: IntercomPushSkipReason }>;
  failures: Array<{ articleId: string; locale: string | null; message: string }>;
};

export function readIntercomPushSourcePaths(
  inputSnapshot: Record<string, unknown> | null | undefined,
): string[] | undefined {
  const raw = inputSnapshot?.sourcePaths;
  if (!Array.isArray(raw)) {
    return undefined;
  }
  return raw.filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
}

export function selectIntercomPushMappings<T extends { sourcePath: string }>(
  mappings: T[],
  sourcePaths?: readonly string[],
): T[] {
  if (!sourcePaths) {
    return mappings;
  }
  const selectedSourcePaths = new Set(
    sourcePaths.filter((sourcePath) => sourcePath.trim().length > 0),
  );
  return mappings.filter((mapping) => selectedSourcePaths.has(mapping.sourcePath));
}

export async function runPushIntercomTranslations(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: string[];
}): Promise<PushIntercomTranslationsResult> {
  const intercom = input.automation.toolConfig.intercom;
  if (!intercom?.enabled || !intercom.workosUserId) {
    throw new Error("intercom_not_configured");
  }

  const projectId = input.automation.projectId?.trim();
  if (!projectId) {
    throw new Error("intercom_project_required");
  }
  const helpCenterId = intercom.helpCenterId?.trim();
  if (!helpCenterId) {
    throw new Error("intercom_help_center_required");
  }

  const pushScopeKey = buildIntercomImportScopeKey({
    projectId,
    helpCenterId,
    collectionIds: intercom.collectionIds,
  });
  const writeIfCurrent = <T>(write: (tx: DatabaseTransaction) => Promise<T>) =>
    withCurrentIntercomAutomationConfig(
      {
        organizationId: input.organizationId,
        automationId: input.automation.id,
        configVersion: input.automation.configVersion,
        scopeKey: pushScopeKey,
        staleErrorCode: INTERCOM_PUSH_STALE_CONFIG,
        compare: "scope",
      },
      write,
    );

  await assertLiveIntercomAutomationConfigVersion(db, {
    organizationId: input.organizationId,
    automationId: input.automation.id,
    configVersion: input.automation.configVersion,
    scopeKey: pushScopeKey,
    staleErrorCode: INTERCOM_PUSH_STALE_CONFIG,
    compare: "scope",
  });

  const tokenResult = await loadIntercomPipesAccessToken({
    localOrganizationId: input.organizationId,
    workosUserId: intercom.workosUserId,
  });
  if (isErr(tokenResult)) {
    throw new Error(tokenResult.error.code);
  }

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!project) {
    throw new Error("intercom_project_not_found");
  }

  const helpCenterLocales =
    intercom.helpCenterLocales.length > 0 ? intercom.helpCenterLocales : intercom.targetLocales;

  const localeMappingInput = {
    projectSourceLocale: project.sourceLocale ?? "en",
    projectTargetLocales: Array.isArray(project.targetLocales)
      ? project.targetLocales.filter((locale): locale is string => typeof locale === "string")
      : [],
    configuredSourceLocale: intercom.sourceLocale,
    configuredTargetLocales: intercom.targetLocales.length > 0 ? intercom.targetLocales : undefined,
  };

  const localeMapping = mapProjectLocalesToIntercom({
    ...localeMappingInput,
    intercomLocales: helpCenterLocales,
  });

  const client = createIntercomArticlesClient({
    accessToken: tokenResult.value,
    restEndpoint: intercom.restEndpoint,
  });

  const mappings = selectIntercomPushMappings(
    await db
      .select()
      .from(schema.intercomArticleSyncStates)
      .where(
        and(
          eq(schema.intercomArticleSyncStates.organizationId, input.organizationId),
          eq(schema.intercomArticleSyncStates.automationId, input.automation.id),
          inArray(schema.intercomArticleSyncStates.status, ["active", "push_failed"]),
        ),
      ),
    input.sourcePaths,
  );

  const result: PushIntercomTranslationsResult = {
    pushedLocales: 0,
    skippedLocales: 0,
    failedLocales: 0,
    articlesProcessed: mappings.length,
    unmappedLocales: [...localeMapping.unmappedProjectTargets],
    skipped: [],
    failures: [],
  };

  const currentTarget = {
    projectId,
    helpCenterId,
  };
  const approvedTargetLocales = unionIntercomLocales(
    localeMapping.jobTargetLocales,
    mappings.flatMap((mapping) => Object.keys(mapping.importedTranslationHashes ?? {})),
  );

  const approvedByPathAndLocale = await loadApprovedIntercomArticleValuesByPath({
    organizationId: input.organizationId,
    projectId,
    sourcePaths: mappings.map((mapping) => mapping.sourcePath),
    targetLocales: approvedTargetLocales,
  });

  await mapWithConcurrency(mappings, PUSH_CONCURRENCY, async (mapping) => {
    if (!intercomMappingMatchesTarget(mapping, currentTarget)) {
      await writeIfCurrent((tx) =>
        tx
          .update(schema.intercomArticleSyncStates)
          .set({
            status: "archived",
            updatedAt: new Date(),
          })
          .where(eq(schema.intercomArticleSyncStates.id, mapping.id)),
      );
      return;
    }

    const { articleId } = mapping;
    let remoteArticle;
    let draft;
    try {
      remoteArticle = await getIntercomArticle(client, articleId);
      const hasPublishedTranslation = Object.keys(remoteArticle?.localeContent ?? {}).some(
        (locale) => isIntercomTranslationPublished(remoteArticle!, locale),
      );
      draft = hasPublishedTranslation ? await getIntercomArticleDraft({ client, articleId }) : null;
    } catch (error) {
      result.failedLocales += 1;
      result.failures.push({ articleId, locale: null, message: intercomErrorMessage(error) });
      logger.warn(
        {
          automationId: input.automation.id,
          articleId,
          error: intercomErrorMessage(error),
        },
        "intercom article read failed",
      );
      await updateMappingIfCurrentTarget({
        mappingId: mapping.id,
        projectId,
        helpCenterId,
        values: {
          status: "push_failed",
          lastError: { message: intercomErrorMessage(error) },
          updatedAt: new Date(),
        },
        statuses: ["active", "push_failed"],
      });
      return;
    }
    if (
      remoteArticle &&
      !intercomArticleInConfiguredCollections(remoteArticle.parentIds, intercom.collectionIds)
    ) {
      await writeIfCurrent((tx) =>
        tx
          .update(schema.intercomArticleSyncStates)
          .set({
            status: "archived",
            updatedAt: new Date(),
          })
          .where(eq(schema.intercomArticleSyncStates.id, mapping.id)),
      );
      return;
    }

    const lastPushHash = { ...mapping.lastPushContentHash };
    let articlePushed = 0;
    let articleError: string | null = null;
    const persistReceipt = () =>
      persistPushReceipt({
        mapping,
        projectId,
        helpCenterId,
        lastPushHash,
        articlePushed,
        articleError,
      });

    const articleLocaleMapping = buildIntercomArticleLocaleMapping(
      localeMappingInput,
      helpCenterLocales,
      unionIntercomLocales(
        mapping.articleLocaleContentKeys,
        Object.keys(remoteArticle?.localeContent ?? {}),
      ),
    );
    const skipLocale = (locale: string, reason: IntercomPushSkipReason) => {
      result.skippedLocales += 1;
      result.skipped.push({ articleId, locale, reason });
    };
    const articleSkipReason = !remoteArticle
      ? "article_deleted"
      : isSourceCurrent(remoteArticle, mapping)
        ? null
        : "source_changed";
    if (!remoteArticle || articleSkipReason) {
      for (const locale of articleLocaleMapping.jobTargetLocales) {
        skipLocale(locale, articleSkipReason ?? "article_deleted");
      }
      return;
    }

    for (const [index, hlLocale] of articleLocaleMapping.jobTargetLocales.entries()) {
      const intercomLocale = articleLocaleMapping.intercomTargetLocales[index]!;

      try {
        const approved = approvedByPathAndLocale.get(mapping.sourcePath)?.get(hlLocale);
        const isPublished = isIntercomTranslationPublished(remoteArticle, intercomLocale);
        // What an editor sees: the draft, where a published translation has one.
        const remoteText = readIntercomLocaleContent(
          (isPublished && draft ? draft : remoteArticle).localeContent,
          intercomLocale,
        );
        const values = mergeIntercomLocalePushPayload({
          approved: approved ?? {},
          remote: remoteText,
        });
        if (!values) {
          skipLocale(hlLocale, "incomplete_translations");
          continue;
        }

        const hash = hashIntercomArticleContent(values);
        const hashKey = normalizeIntercomLocaleTag(intercomLocale);
        const lastPush = parseIntercomLastPushRecord(lastPushHash[hashKey]);
        const remoteHash = isIntercomTargetContentImportable(remoteText)
          ? hashIntercomArticleContent(toIntercomArticleFields(remoteText))
          : null;
        if (remoteHash === hash || (lastPush.hash === hash && lastPush.remoteHash === remoteHash)) {
          skipLocale(hlLocale, "unchanged");
          continue;
        }

        const livePushSettings = await loadLiveIntercomPushSettings(db, {
          organizationId: input.organizationId,
          automationId: input.automation.id,
          scopeKey: pushScopeKey,
          staleErrorCode: INTERCOM_PUSH_STALE_CONFIG,
        });
        if (
          !livePushSettings.overwriteIntercomDrafts &&
          remoteHash != null &&
          !isKnownIntercomText({
            hash: remoteHash,
            importedHash: mapping.importedTranslationHashes[hlLocale],
            lastPush: lastPushHash[hashKey],
          })
        ) {
          skipLocale(hlLocale, "remote_newer");
          continue;
        }

        const saved = await saveIntercomTranslationDraft({
          client,
          article: remoteArticle,
          locale: intercomLocale,
          fields: values,
        });
        lastPushHash[hashKey] = encodeIntercomLastPushRecord(
          hash,
          saved ? hashIntercomArticleContent(toIntercomArticleFields(saved)) : hash,
        );
        articlePushed += 1;
        result.pushedLocales += 1;
      } catch (error) {
        if (isIntercomSyncStaleConfigError(error)) {
          await persistReceipt();
          throw error;
        }
        articleError = intercomErrorMessage(error);
        result.failedLocales += 1;
        result.failures.push({ articleId, locale: hlLocale, message: articleError });
        logger.warn(
          {
            automationId: input.automation.id,
            articleId,
            locale: intercomLocale,
            error: articleError,
          },
          "intercom locale push failed",
        );
      }
    }

    await persistReceipt();
  });

  return result;
}

/** Whether the article still has the text that was imported, and so the text that was translated. */
function isSourceCurrent(
  article: IntercomArticleSummary,
  mapping: { sourceLocale: string; sourceContentHash: string },
): boolean {
  try {
    const source = intercomArticleToImportPayload(article, mapping.sourceLocale);
    return hashIntercomArticleContent(source) === mapping.sourceContentHash;
  } catch {
    // The article no longer has text in the source language.
    return false;
  }
}

async function persistPushReceipt(input: {
  mapping: { id: string; lastPushedAt: Date | null };
  projectId: string;
  helpCenterId: string;
  lastPushHash: Record<string, string>;
  articlePushed: number;
  articleError: string | null;
}) {
  await updateMappingIfCurrentTarget({
    mappingId: input.mapping.id,
    projectId: input.projectId,
    helpCenterId: input.helpCenterId,
    values: {
      lastPushedAt: input.articlePushed > 0 ? new Date() : input.mapping.lastPushedAt,
      lastPushContentHash: input.lastPushHash,
      updatedAt: new Date(),
    },
  });
  await updateMappingIfCurrentTarget({
    mappingId: input.mapping.id,
    projectId: input.projectId,
    helpCenterId: input.helpCenterId,
    values: {
      status: input.articleError != null ? "push_failed" : "active",
      lastError: input.articleError != null ? { message: input.articleError } : null,
      updatedAt: new Date(),
    },
    statuses: ["active", "push_failed"],
  });
}

async function updateMappingIfCurrentTarget(input: {
  mappingId: string;
  projectId: string;
  helpCenterId: string;
  values: {
    status?: "active" | "archived" | "push_failed";
    lastError?: Record<string, unknown> | null;
    lastPushedAt?: Date | null;
    lastPushContentHash?: Record<string, string>;
    updatedAt: Date;
  };
  statuses?: ReadonlyArray<"active" | "push_failed">;
}) {
  await db
    .update(schema.intercomArticleSyncStates)
    .set(input.values)
    .where(
      and(
        eq(schema.intercomArticleSyncStates.id, input.mappingId),
        eq(schema.intercomArticleSyncStates.projectId, input.projectId),
        eq(schema.intercomArticleSyncStates.helpCenterId, input.helpCenterId),
        input.statuses
          ? inArray(schema.intercomArticleSyncStates.status, [...input.statuses])
          : undefined,
      ),
    );
}
