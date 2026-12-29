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
import { keepLaraLocales } from "@/lib/billing/lara-characters";
import { holdLaraCredit, releaseLaraCredit } from "@/lib/billing/lara-credit-hold";
import { countRunes } from "@/lib/qa/count-runes";
import { createHash } from "node:crypto";

import { and, desc, eq, inArray } from "drizzle-orm";

import type { StringTranslationJobInput } from "@/api/routes/project/job.schema";
import { trackStringTranslationTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { db, schema } from "@/lib/database/client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { assembleStringTranslationContextSnapshot } from "@/lib/translation/context";
import { failureCauseMessage } from "@/lib/job-events/failure-cause";
import { loadOrganizationTranslationGenerator } from "@/lib/translation/generation";
import { loadTranslationModelGroups } from "@/lib/translation/translation-model-groups";
import { billLaraUsage } from "@/lib/translation/lara-string-translation";
import { reportingEveryEngineFailure } from "@/lib/translation/machine-translation-string-engine";
import type { StringTranslationGenerator } from "@/lib/translation/domain";

import { createLogger, serializeErrorForLog } from "@/lib/log";

import { ContentfulManagementClient, isContentfulClientError } from "./client";
import {
  collectEntryLocaleKeys,
  resolveContentfulSourceLocale,
  resolveContentfulTargetLocales,
} from "./contentful-locale";
import { loadContentfulConnectionWithToken } from "./connections";
import {
  contentfulValueText,
  detectContentfulTranslatableFields,
  formatTranslatedValueForContentful,
} from "./field-detector";
import { syncContentfulWebhookEventStatus } from "./events";
import { localizeContentfulAssetForLocale } from "./image-localization";
import type {
  ContentfulAutomationExecutionError,
  ContentfulAutomationExecutionSuccess,
  ContentfulConnectionFieldConfig,
  ContentfulDraftTranslation,
  ContentfulImageUnit,
  ContentfulTranslatableFieldUnit,
  ContentfulTranslatableUnit,
} from "./types";
import {
  loadProjectDeliveryRequirement,
  requiresApproval,
} from "@/lib/projects/delivery/delivery-requirement";

const logger = createLogger("contentful-automation-executor");

const MAX_CONCURRENT_CONTENTFUL_TRANSLATIONS = 3;
const URL_REGEX = /https?:\/\/[^\s)]+/g;
const PLACEHOLDER_REGEX = /(\{\{[^}]+\}\}|\{[A-Za-z0-9_.-]+\}|%[sdif])/g;

export type ContentfulAutomationExecutionEvent = {
  contentfulTranslationRunId: string;
  workspaceAutomationRunId: string;
  organizationId: string;
};

export type ExecuteContentfulAutomationOptions = {
  manageWorkspaceRunStatus?: boolean;
};

type ContentfulAutomationFieldLogContext = ContentfulAutomationExecutionEvent & {
  runId: string;
  fieldId: string;
  fieldKind: ContentfulTranslatableFieldUnit["kind"];
};

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function resolveContentfulExecutionTargetLocales(input: { runTargetLocales: string[] }) {
  return input.runTargetLocales;
}

function extractMatches(text: string, regex: RegExp) {
  return new Set(text.match(regex) ?? []);
}

function collectBasicQaFindings(input: {
  unit: ContentfulTranslatableUnit;
  locale: string;
  translatedText: string;
}) {
  const findings: Array<Record<string, unknown>> = [];
  const sourcePlaceholders = extractMatches(input.unit.sourceText, PLACEHOLDER_REGEX);
  const targetPlaceholders = extractMatches(input.translatedText, PLACEHOLDER_REGEX);
  for (const placeholder of sourcePlaceholders) {
    if (!targetPlaceholders.has(placeholder)) {
      findings.push({
        checkType: "placeholder_mismatch",
        severity: "error",
        locale: input.locale,
        fieldId: input.unit.fieldId,
        placeholder,
      });
    }
  }

  const sourceLinks = extractMatches(input.unit.sourceText, URL_REGEX);
  const targetLinks = extractMatches(input.translatedText, URL_REGEX);
  for (const link of sourceLinks) {
    if (!targetLinks.has(link)) {
      findings.push({
        checkType: "markdown_link",
        severity: "warning",
        locale: input.locale,
        fieldId: input.unit.fieldId,
        link,
      });
    }
  }

  return findings;
}

export function contentfulQaFindingsContainError(findings: Array<Record<string, unknown>>) {
  return findings.some((finding) => finding.severity === "error");
}

function localizedAssetCacheKey(sourceAssetId: string, targetLocale: string) {
  return `${sourceAssetId}:${targetLocale}`;
}

export type LocalizedAssetCache = Map<string, Promise<string>>;

export function createLocalizedAssetCache(): LocalizedAssetCache {
  return new Map();
}

async function getLocalizedAssetId(input: {
  client: ContentfulManagementClient;
  sourceLocale: string;
  targetLocale: string;
  fieldName: string;
  assetId: string;
  cache: LocalizedAssetCache;
  organizationId?: string;
  projectId?: string;
  runId?: string;
}) {
  const cacheKey = localizedAssetCacheKey(input.assetId, input.targetLocale);
  const cached = input.cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const localizedAssetIdPromise = localizeContentfulAssetForLocale({
    client: input.client,
    assetId: input.assetId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    fieldName: input.fieldName,
    organizationId: input.organizationId,
    projectId: input.projectId,
    runId: input.runId,
  }).then((localizedResult) => {
    if (isErr(localizedResult)) {
      throw localizedResult.error;
    }
    return localizedResult.value.localizedAssetId;
  });
  input.cache.set(cacheKey, localizedAssetIdPromise);

  try {
    return await localizedAssetIdPromise;
  } catch (error) {
    input.cache.delete(cacheKey);
    throw error;
  }
}

export async function ensureLocalizedAssets(input: {
  client: ContentfulManagementClient;
  sourceLocale: string;
  targetLocale: string;
  fieldName: string;
  assetIds: string[];
  cache: LocalizedAssetCache;
  organizationId?: string;
  projectId?: string;
  runId?: string;
}) {
  const localizedBySourceId = new Map<string, string>();
  for (const assetId of input.assetIds) {
    const localizedAssetId = await getLocalizedAssetId({
      client: input.client,
      assetId,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      fieldName: input.fieldName,
      cache: input.cache,
      organizationId: input.organizationId,
      projectId: input.projectId,
      runId: input.runId,
    });
    localizedBySourceId.set(assetId, localizedAssetId);
  }
  return localizedBySourceId;
}

function getContentfulAutomationErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function getContentfulAutomationErrorLogDetails(error: unknown, fallback: string) {
  const errorMessage = getContentfulAutomationErrorMessage(error, fallback);
  if (!isContentfulClientError(error)) {
    return { errorMessage };
  }

  return {
    errorMessage,
    contentfulStatus: error.status,
    ...(error.operation ? { contentfulOperation: error.operation } : {}),
    ...(error.contentfulErrorId ? { contentfulErrorId: error.contentfulErrorId } : {}),
  };
}

async function createTextRunItem(input: {
  runId: string;
  unit: ContentfulTranslatableUnit;
  locale: string;
  status: string;
  translatedText?: string;
  translatedValue?: unknown;
  qaFindings?: Array<Record<string, unknown>>;
  error?: Record<string, unknown>;
}) {
  await db.insert(schema.contentfulTranslationRunItems).values({
    runId: input.runId,
    fieldId: input.unit.fieldId,
    fieldName: input.unit.fieldName,
    locale: input.locale,
    status: input.status,
    sourceHash: sha256(input.unit.sourceText),
    sourcePreview: input.unit.sourceText.slice(0, 160),
    translationPreview: input.translatedText ? input.translatedText.slice(0, 160) : null,
    translatedValueHash:
      input.translatedValue !== undefined
        ? sha256(contentfulValueText(input.translatedValue))
        : null,
    qaFindings: input.qaFindings ?? [],
    error: input.error ?? null,
  });
}

async function createImageRunItem(input: {
  runId: string;
  unit: ContentfulImageUnit;
  locale: string;
  status: string;
  localizedAssetId?: string;
  error?: Record<string, unknown>;
}) {
  await db.insert(schema.contentfulTranslationRunItems).values({
    runId: input.runId,
    fieldId: input.unit.fieldId,
    fieldName: input.unit.fieldName,
    locale: input.locale,
    status: input.status,
    sourceHash: sha256(input.unit.assetId),
    sourcePreview: `asset:${input.unit.assetId}`.slice(0, 160),
    translationPreview: input.localizedAssetId
      ? `asset:${input.localizedAssetId}`.slice(0, 160)
      : null,
    qaFindings: [],
    error: input.error ?? null,
  });
}

export async function translateTextUnit(input: {
  organizationId: string;
  projectId: string;
  projectName: string;
  projectTranslationContext: string;
  runId: string;
  unit: ContentfulTranslatableUnit;
  targetLocales: string[];
  translateStringJob: StringTranslationGenerator;
  runQa: boolean;
  client: ContentfulManagementClient;
  localizedAssetCache: LocalizedAssetCache;
  logContext?: ContentfulAutomationFieldLogContext;
}) {
  const existingLocales = new Set(
    input.unit.existingTranslations.map((translation) => translation.locale),
  );
  const targetLocales = input.targetLocales.filter((locale) => !existingLocales.has(locale));
  if (targetLocales.length === 0) {
    if (input.logContext) {
      logger.warn(
        {
          ...input.logContext,
          reason: "target_locales_already_populated",
          configuredTargetLocales: input.targetLocales,
          existingLocales: [...existingLocales],
        },
        "contentful automation skipped text field translation",
      );
    }
    return {
      translations: [] as ContentfulDraftTranslation[],
      qaFindings: [] as Array<Record<string, unknown>>,
      skipped: input.targetLocales.length,
      failed: 0,
      refreshed: 0,
    };
  }

  const jobInput: StringTranslationJobInput = {
    sourceLocale: input.unit.sourceLocale,
    targetLocales,
    sourceText: input.unit.sourceText,
    context: `${input.unit.fieldName} (${input.unit.key})`,
    metadata: {
      providerKind: "contentful",
      externalStringId: input.unit.externalStringId,
      key: input.unit.key,
      fieldId: input.unit.fieldId,
    },
  };
  const contextSnapshot = await assembleStringTranslationContextSnapshot(
    input.projectId,
    jobInput,
    undefined,
    {
      organizationId: input.organizationId,
    },
  );

  if (!contextSnapshot.ok) {
    if (input.logContext) {
      logger.warn(
        {
          ...input.logContext,
          reason: "translation_context_assembly_failed",
          code: contextSnapshot.code,
          targetLocales,
        },
        "contentful automation text field translation failed before model call",
      );
    }
    await Promise.all(
      targetLocales.map((locale) =>
        createTextRunItem({
          runId: input.runId,
          unit: input.unit,
          locale,
          status: "failed",
          error: { code: contextSnapshot.code, message: contextSnapshot.message },
        }),
      ),
    );
    return {
      translations: [],
      qaFindings: [],
      skipped: 0,
      failed: targetLocales.length,
      refreshed: 0,
    };
  }

  const result = await reportingEveryEngineFailure(
    input.translateStringJob({
      projectName: input.projectName,
      projectTranslationContext: input.projectTranslationContext,
      jobInput,
      contextSnapshot: {
        glossaryTerms: contextSnapshot.snapshot.glossaryTerms,
        translationMemoryMatches: contextSnapshot.snapshot.translationMemoryMatches,
      },
      origin: {
        flow: "contentful",
        key: input.unit.fieldId,
        organizationId: input.organizationId,
        projectId: input.projectId,
        jobId: input.runId,
      },
    }),
  );
  await trackStringTranslationTokenUsage({
    organizationId: input.organizationId,
    source: "contentful_field_translation",
    projectId: input.projectId,
    tokenUsage: result.tokenUsage,
    otherModelUsage: result.otherModelUsage,
  });

  const qaFindings: Array<Record<string, unknown>> = [];
  const translations: ContentfulDraftTranslation[] = [];
  const staleLocales = new Set(input.unit.staleLocales ?? []);
  const failures = result.failures ?? [];
  let failed = failures.length;
  let refreshed = 0;
  for (const { locale, cause } of failures) {
    await createTextRunItem({
      runId: input.runId,
      unit: input.unit,
      locale,
      status: "failed",
      error: { code: cause, message: failureCauseMessage(cause) ?? "translation failed" },
    });
  }
  for (const translation of result.translations) {
    const findings = input.runQa
      ? collectBasicQaFindings({
          unit: input.unit,
          locale: translation.locale,
          translatedText: translation.text,
        })
      : [];
    qaFindings.push(...findings);
    const hasQaError = contentfulQaFindingsContainError(findings);
    if (hasQaError) {
      if (input.logContext) {
        logger.warn(
          {
            ...input.logContext,
            reason: "qa_blocked_writeback",
            locale: translation.locale,
            qaErrorCount: findings.filter((finding) => finding.severity === "error").length,
          },
          "contentful automation blocked draft writeback after QA failure",
        );
      }
      await createTextRunItem({
        runId: input.runId,
        unit: input.unit,
        locale: translation.locale,
        status: "qa_failed",
        translatedText: translation.text,
        qaFindings: findings,
      });
      continue;
    }

    let embeddedAssetLocalizationFailed = false;
    let localizedAssetIdsBySourceId: Map<string, string> | undefined;
    if (input.unit.embeddedAssetIds && input.unit.embeddedAssetIds.length > 0) {
      try {
        localizedAssetIdsBySourceId = await ensureLocalizedAssets({
          client: input.client,
          sourceLocale: input.unit.sourceLocale,
          targetLocale: translation.locale,
          fieldName: input.unit.fieldName,
          assetIds: input.unit.embeddedAssetIds,
          cache: input.localizedAssetCache,
          organizationId: input.organizationId,
          projectId: input.projectId,
          runId: input.runId,
        });
      } catch (error) {
        embeddedAssetLocalizationFailed = true;
        if (input.logContext) {
          logger.warn(
            {
              ...input.logContext,
              reason: "embedded_asset_localization_failed",
              locale: translation.locale,
              embeddedAssetCount: input.unit.embeddedAssetIds.length,
              ...getContentfulAutomationErrorLogDetails(
                error,
                "contentful_embedded_asset_localization_failed",
              ),
            },
            "contentful automation preserved embedded asset references after localization failed",
          );
        }
      }
    }

    const formatted = formatTranslatedValueForContentful({
      sourceValue: input.unit.sourceValue,
      translatedText: translation.text,
      valueKind: input.unit.contentfulValueKind,
      localizedAssetIdsBySourceId,
    });
    if (isErr(formatted)) {
      failed += 1;
      if (input.logContext) {
        logger.warn(
          {
            ...input.logContext,
            reason: formatted.error.code,
            locale: translation.locale,
            expectedSegments: formatted.error.expectedSegments,
            receivedSegments: formatted.error.receivedSegments,
          },
          "contentful automation blocked draft writeback after translation did not fit the field",
        );
      }
      await createTextRunItem({
        runId: input.runId,
        unit: input.unit,
        locale: translation.locale,
        status: "failed",
        translatedText: translation.text,
        qaFindings: findings,
        error: { ...formatted.error },
      });
      continue;
    }

    translations.push({
      fieldId: input.unit.fieldId,
      locale: translation.locale,
      value: formatted.value,
    });
    if (staleLocales.has(translation.locale)) {
      refreshed += 1;
    }
    await createTextRunItem({
      runId: input.runId,
      unit: input.unit,
      locale: translation.locale,
      status: embeddedAssetLocalizationFailed ? "translated_partial" : "translated",
      translatedText: translation.text,
      translatedValue: formatted.value,
      qaFindings: findings,
    });
  }

  const kept = new Set(translations.map((translation) => translation.locale));
  await billLaraUsage(db, {
    organizationId: input.organizationId,
    workKey: `contentful-run:${input.runId}:${input.unit.externalStringId}`,
    characters: keepLaraLocales(result.laraCharacters, (locale) => kept.has(locale)),
    projectId: input.projectId,
  });

  return {
    translations,
    qaFindings,
    skipped: 0,
    failed,
    refreshed,
  };
}

async function translateImageUnit(input: {
  organizationId: string;
  projectId: string;
  runId: string;
  unit: ContentfulImageUnit;
  targetLocales: string[];
  client: ContentfulManagementClient;
  localizedAssetCache: LocalizedAssetCache;
  logContext?: ContentfulAutomationFieldLogContext;
}) {
  const existingLocales = new Set(input.unit.existingLocales);
  const targetLocales = input.targetLocales.filter((locale) => !existingLocales.has(locale));
  if (targetLocales.length === 0) {
    if (input.logContext) {
      logger.warn(
        {
          ...input.logContext,
          reason: "target_locales_already_populated",
          configuredTargetLocales: input.targetLocales,
          existingLocales: [...existingLocales],
        },
        "contentful automation skipped image field translation",
      );
    }
    return {
      translations: [] as ContentfulDraftTranslation[],
      qaFindings: [] as Array<Record<string, unknown>>,
      skipped: input.targetLocales.length,
      failed: 0,
      refreshed: 0,
    };
  }

  const translations: ContentfulDraftTranslation[] = [];
  let failed = 0;
  for (const locale of targetLocales) {
    try {
      const localizedAssetId = await getLocalizedAssetId({
        client: input.client,
        assetId: input.unit.assetId,
        sourceLocale: input.unit.sourceLocale,
        targetLocale: locale,
        fieldName: input.unit.fieldName,
        cache: input.localizedAssetCache,
        organizationId: input.organizationId,
        projectId: input.projectId,
        runId: input.runId,
      });
      translations.push({
        fieldId: input.unit.fieldId,
        locale,
        value: {
          sys: {
            type: "Link",
            linkType: "Asset",
            id: localizedAssetId,
          },
        },
      });
      await createImageRunItem({
        runId: input.runId,
        unit: input.unit,
        locale,
        status: "translated",
        localizedAssetId,
      });
    } catch (error) {
      const message = getContentfulAutomationErrorMessage(
        error,
        "contentful_image_localization_failed",
      );
      if (input.logContext) {
        logger.warn(
          {
            ...input.logContext,
            reason: "image_localization_failed",
            locale,
            ...getContentfulAutomationErrorLogDetails(
              error,
              "contentful_image_localization_failed",
            ),
          },
          "contentful automation image field localization failed",
        );
      }
      failed += 1;
      await createImageRunItem({
        runId: input.runId,
        unit: input.unit,
        locale,
        status: "failed",
        error: { message },
      });
    }
  }

  return {
    translations,
    qaFindings: [] as Array<Record<string, unknown>>,
    skipped: 0,
    failed,
    refreshed: 0,
  };
}

async function translateFieldUnit(input: {
  organizationId: string;
  projectId: string;
  projectName: string;
  projectTranslationContext: string;
  runId: string;
  unit: ContentfulTranslatableFieldUnit;
  targetLocales: string[];
  translateStringJob: StringTranslationGenerator;
  runQa: boolean;
  writeDrafts: boolean;
  client: ContentfulManagementClient;
  localizedAssetCache: LocalizedAssetCache;
  logContext: ContentfulAutomationFieldLogContext;
}) {
  if (input.unit.kind === "image") {
    // A translated image is saved in Contentful as it is made, so this run makes none.
    if (!input.writeDrafts) {
      return {
        translations: [] as ContentfulDraftTranslation[],
        qaFindings: [] as Array<Record<string, unknown>>,
        skipped: input.targetLocales.length,
        failed: 0,
        refreshed: 0,
      };
    }
    return translateImageUnit({
      organizationId: input.organizationId,
      projectId: input.projectId,
      runId: input.runId,
      unit: input.unit,
      targetLocales: input.targetLocales,
      client: input.client,
      localizedAssetCache: input.localizedAssetCache,
      logContext: input.logContext,
    });
  }

  return translateTextUnit({
    organizationId: input.organizationId,
    projectId: input.projectId,
    projectName: input.projectName,
    projectTranslationContext: input.projectTranslationContext,
    runId: input.runId,
    unit: input.writeDrafts ? input.unit : { ...input.unit, embeddedAssetIds: undefined },
    targetLocales: input.targetLocales,
    translateStringJob: input.translateStringJob,
    runQa: input.runQa,
    client: input.client,
    localizedAssetCache: input.localizedAssetCache,
    logContext: input.logContext,
  });
}

const CONTENTFUL_WRITTEN_RUN_STATUSES = ["succeeded", "succeeded_with_warnings"];

export type ContentfulPriorLocaleWrite = {
  sourceHash: string;
  translatedValueHash: string;
};

export type ContentfulPriorLocaleWrites = ReadonlyMap<string, ContentfulPriorLocaleWrite>;

function priorLocaleWriteKey(fieldId: string, locale: string) {
  return `${fieldId}\u0000${locale}`;
}

/**
 * Latest value we wrote per field and locale for an entry, from completed runs that wrote
 * drafts on this connection.
 */
export async function loadContentfulPriorLocaleWrites(input: {
  connectionId: string;
  entryId: string;
}): Promise<ContentfulPriorLocaleWrites> {
  const rows = await db
    .select({
      fieldId: schema.contentfulTranslationRunItems.fieldId,
      locale: schema.contentfulTranslationRunItems.locale,
      sourceHash: schema.contentfulTranslationRunItems.sourceHash,
      translatedValueHash: schema.contentfulTranslationRunItems.translatedValueHash,
    })
    .from(schema.contentfulTranslationRunItems)
    .innerJoin(
      schema.contentfulTranslationRuns,
      eq(schema.contentfulTranslationRunItems.runId, schema.contentfulTranslationRuns.id),
    )
    .where(
      and(
        eq(schema.contentfulTranslationRuns.connectionId, input.connectionId),
        eq(schema.contentfulTranslationRuns.entryId, input.entryId),
        eq(schema.contentfulTranslationRuns.writeDrafts, true),
        inArray(schema.contentfulTranslationRuns.status, CONTENTFUL_WRITTEN_RUN_STATUSES),
      ),
    )
    .orderBy(desc(schema.contentfulTranslationRunItems.createdAt));

  return buildContentfulPriorLocaleWrites(rows);
}

export function buildContentfulPriorLocaleWrites(
  rows: Array<{
    fieldId: string;
    locale: string;
    sourceHash: string | null;
    translatedValueHash: string | null;
  }>,
): ContentfulPriorLocaleWrites {
  const writes = new Map<string, ContentfulPriorLocaleWrite>();
  for (const row of rows) {
    if (!row.sourceHash || !row.translatedValueHash) {
      continue;
    }
    const key = priorLocaleWriteKey(row.fieldId, row.locale);
    if (!writes.has(key)) {
      writes.set(key, { sourceHash: row.sourceHash, translatedValueHash: row.translatedValueHash });
    }
  }
  return writes;
}

export type ContentfulExistingTranslationState = "current" | "stale" | "stale_edited" | "not_ours";

/**
 * Classifies an existing target value against what we last wrote:
 * - `stale`: the source changed since our write and the value is still ours, so refresh it.
 * - `stale_edited`: the source changed, but someone edited the value since; leave it alone.
 * - `current`: the source has not changed since our write.
 * - `not_ours`: we have no record of writing this locale.
 */
export function classifyContentfulExistingTranslation(input: {
  priorWrites: ContentfulPriorLocaleWrites;
  fieldId: string;
  locale: string;
  sourceText: string;
  existingText: string;
}): ContentfulExistingTranslationState {
  const prior = input.priorWrites.get(priorLocaleWriteKey(input.fieldId, input.locale));
  if (!prior) {
    return "not_ours";
  }
  if (prior.sourceHash === sha256(input.sourceText)) {
    return "current";
  }
  return prior.translatedValueHash === sha256(input.existingText) ? "stale" : "stale_edited";
}

export async function createContentfulTranslationRun(input: {
  organizationId: string;
  connectionId: string;
  projectId: string;
  workspaceAutomationRunId?: string | null;
  webhookEventId?: string | null;
  entryId: string;
  contentTypeId?: string | null;
  sourceLocale: string;
  targetLocales: string[];
  runQa?: boolean;
  writeDrafts?: boolean;
  overwriteDraftLocales?: boolean;
}) {
  const [run] = await db
    .insert(schema.contentfulTranslationRuns)
    .values({
      organizationId: input.organizationId,
      connectionId: input.connectionId,
      projectId: input.projectId,
      workspaceAutomationRunId: input.workspaceAutomationRunId ?? null,
      webhookEventId: input.webhookEventId ?? null,
      entryId: input.entryId,
      contentTypeId: input.contentTypeId ?? null,
      sourceLocale: input.sourceLocale,
      targetLocales: input.targetLocales,
      runQa: input.runQa ?? true,
      writeDrafts: input.writeDrafts ?? true,
      overwriteDraftLocales: input.overwriteDraftLocales ?? false,
      status: "queued",
    })
    .returning();

  if (!run) {
    throw new Error("contentful_translation_run_create_failed");
  }

  return run;
}

export async function executeContentfulAutomation(
  input: ContentfulAutomationExecutionEvent,
  options: ExecuteContentfulAutomationOptions = {},
): Promise<Result<ContentfulAutomationExecutionSuccess, ContentfulAutomationExecutionError>> {
  const manageWorkspaceRunStatus = options.manageWorkspaceRunStatus ?? true;
  const executionContext = {
    contentfulTranslationRunId: input.contentfulTranslationRunId,
    workspaceAutomationRunId: input.workspaceAutomationRunId,
    organizationId: input.organizationId,
  };

  logger.info(executionContext, "contentful automation execution started");

  const [run] = await db
    .select()
    .from(schema.contentfulTranslationRuns)
    .where(
      and(
        eq(schema.contentfulTranslationRuns.id, input.contentfulTranslationRunId),
        eq(schema.contentfulTranslationRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!run) {
    logger.error(executionContext, "contentful translation run not found");
    throw new Error("contentful_translation_run_not_found");
  }

  await db
    .update(schema.contentfulTranslationRuns)
    .set({ status: "running", startedAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.contentfulTranslationRuns.id, run.id));
  if (manageWorkspaceRunStatus) {
    await db
      .update(schema.workspaceAutomationRuns)
      .set({ status: "running", startedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(schema.workspaceAutomationRuns.id, input.workspaceAutomationRunId),
          eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
        ),
      );
  }

  const creditHoldIds: string[] = [];
  try {
    const loaded = await loadContentfulConnectionWithToken({
      organizationId: input.organizationId,
      connectionId: run.connectionId,
    });
    if (!loaded) {
      throw new Error("contentful_connection_not_found");
    }
    if (!loaded.connection.enabled) {
      throw new Error("contentful_connection_disabled");
    }
    // A run writes new AI text straight into Contentful, where no review task can cover it.
    if (run.writeDrafts !== false && run.projectId) {
      const requirement = await loadProjectDeliveryRequirement({
        organizationId: input.organizationId,
        projectId: run.projectId,
      });
      if (requiresApproval(requirement)) {
        throw new Error("contentful_project_delivers_after_review");
      }
    }

    const generator = await loadOrganizationTranslationGenerator(run.projectId);
    if (!generator.ok) {
      throw new Error(generator.message);
    }

    const client = new ContentfulManagementClient({
      accessToken: loaded.token,
      spaceId: loaded.connection.spaceId,
      environmentId: loaded.connection.environmentId,
    });
    const targetLocales = resolveContentfulExecutionTargetLocales({
      runTargetLocales: run.targetLocales,
    });
    const entryResult = await client.getEntry(run.entryId);
    if (isErr(entryResult)) {
      throw entryResult.error;
    }
    const entry = entryResult.value;
    const localesResult = await client.listLocales();
    if (isErr(localesResult)) {
      throw localesResult.error;
    }
    const spaceLocales = localesResult.value;
    const defaultLocale = spaceLocales.find((locale) => locale.default)?.code ?? null;
    const spaceLocaleCodes = spaceLocales.map((locale) => locale.code);
    const entryLocaleKeys = collectEntryLocaleKeys(entry);
    const sourceLocale = resolveContentfulSourceLocale({
      preferredSourceLocale: run.sourceLocale,
      spaceLocaleCodes,
      entryLocaleKeys,
      defaultLocale,
    });
    const { locales: resolvedTargetLocales, skipped: skippedLocales } =
      resolveContentfulTargetLocales({
        preferredLocales: targetLocales,
        spaceLocaleCodes,
        sourceLocale,
      });
    if (resolvedTargetLocales.length === 0) {
      throw new Error(
        `The Contentful space has none of the target locales: ${skippedLocales.join(", ")}`,
      );
    }
    const contentTypeId =
      entry.sys.contentType?.sys?.id ?? run.contentTypeId ?? loaded.connection.contentTypeIds[0];
    if (!contentTypeId) {
      throw new Error("contentful_content_type_not_found");
    }
    const contentTypeResult = await client.getContentType(contentTypeId);
    if (isErr(contentTypeResult)) {
      throw contentTypeResult.error;
    }
    const contentType = contentTypeResult.value;
    const fieldConfig = loaded.connection.fieldConfig as ContentfulConnectionFieldConfig;
    const priorWrites = run.overwriteDraftLocales
      ? new Map<string, ContentfulPriorLocaleWrite>()
      : await loadContentfulPriorLocaleWrites({
          connectionId: run.connectionId,
          entryId: run.entryId,
        });
    const staleEditedLocales: Array<{ fieldId: string; locale: string }> = [];
    const units = detectContentfulTranslatableFields({
      entry,
      contentType,
      sourceLocale,
      targetLocales: resolvedTargetLocales,
      fieldConfig,
      overwriteDraftLocales: run.overwriteDraftLocales,
      defaultLocale,
      isStaleTranslation: ({ fieldId, locale, sourceText, existingText }) => {
        const state = classifyContentfulExistingTranslation({
          priorWrites,
          fieldId,
          locale,
          sourceText,
          existingText,
        });
        if (state === "stale_edited") {
          staleEditedLocales.push({ fieldId, locale });
        }
        return state === "stale";
      },
    });

    logger.info(
      {
        ...executionContext,
        runId: run.id,
        entryId: run.entryId,
        contentTypeId,
        sourceLocale,
        targetLocales: resolvedTargetLocales,
        targetLocaleCount: resolvedTargetLocales.length,
        overwriteDraftLocales: run.overwriteDraftLocales ?? false,
        writeDrafts: run.writeDrafts !== false,
        runQa: run.runQa,
        detectedFieldCount: units.length,
        detectedFields: units.map((unit) => ({
          fieldId: unit.fieldId,
          kind: unit.kind,
          pendingTargetLocaleCount:
            unit.kind === "text"
              ? resolvedTargetLocales.filter(
                  (locale) =>
                    !unit.existingTranslations.some((translation) => translation.locale === locale),
                ).length
              : resolvedTargetLocales.filter((locale) => !unit.existingLocales.includes(locale))
                  .length,
          embeddedAssetCount: unit.kind === "text" ? (unit.embeddedAssetIds?.length ?? 0) : 0,
          staleLocaleCount: unit.kind === "text" ? (unit.staleLocales?.length ?? 0) : 0,
        })),
        staleEditedLocaleCount: staleEditedLocales.length,
      },
      "contentful automation detected translatable fields",
    );

    await db
      .update(schema.contentfulTranslationRuns)
      .set({
        contentTypeId,
        detectedFields: units.map((unit) => ({
          fieldId: unit.fieldId,
          fieldName: unit.fieldName,
          key: unit.key,
          kind: unit.kind,
          sourceHash:
            unit.kind === "text" ? sha256(unit.sourceText) : sha256(`asset:${unit.assetId}`),
        })),
        updatedAt: new Date(),
      })
      .where(eq(schema.contentfulTranslationRuns.id, run.id));

    const modelGroups = await loadTranslationModelGroups({
      organizationId: input.organizationId,
      metadata: null,
      targetLocales: resolvedTargetLocales,
    });
    for (const [part, { model, locales }] of modelGroups.entries()) {
      const credit = await holdLaraCredit({
        organizationId: input.organizationId,
        workKey: [`contentful-run:${run.id}`, part || null].filter(Boolean).join(":"),
        model,
        characters: () => countUntranslatedCharacters(units, locales),
      });
      if (isErr(credit)) {
        throw new Error(credit.error.message);
      }
      if (credit.value) creditHoldIds.push(credit.value);
    }

    const localizedAssetCache = createLocalizedAssetCache();
    const results = await mapWithConcurrency(
      units,
      MAX_CONCURRENT_CONTENTFUL_TRANSLATIONS,
      async (unit) =>
        translateFieldUnit({
          organizationId: input.organizationId,
          projectId: run.projectId,
          projectName: generator.project.name,
          projectTranslationContext: generator.project.translationContext,
          runId: run.id,
          unit,
          targetLocales: resolvedTargetLocales,
          translateStringJob: generator.translateStringJob,
          runQa: run.runQa,
          writeDrafts: run.writeDrafts !== false,
          client,
          localizedAssetCache,
          logContext: {
            ...executionContext,
            runId: run.id,
            fieldId: unit.fieldId,
            fieldKind: unit.kind,
          },
        }),
    );
    const translations = results.flatMap((result) => result.translations);
    const qaFindings = results.flatMap((result) => result.qaFindings);
    const skippedLocaleCount = results.reduce((total, result) => total + result.skipped, 0);
    const failedLocaleCount = results.reduce((total, result) => total + result.failed, 0);
    const refreshedLocaleCount = results.reduce((total, result) => total + result.refreshed, 0);

    for (const [index, unit] of units.entries()) {
      const result = results[index];
      if (!result) {
        continue;
      }
      logger.info(
        {
          ...executionContext,
          runId: run.id,
          fieldId: unit.fieldId,
          fieldKind: unit.kind,
          localeValuesProduced: result.translations.length,
          skippedLocaleCount: result.skipped,
          failedLocaleCount: result.failed,
          refreshedLocaleCount: result.refreshed,
          qaFindingCount: result.qaFindings.length,
        },
        "contentful automation field translation finished",
      );
    }

    let updatedEntry = entry;
    if (translations.length > 0 && run.writeDrafts !== false) {
      const updatedEntryResult = await client.updateEntryDraft({ entry, translations });
      if (isErr(updatedEntryResult)) {
        throw updatedEntryResult.error;
      }
      updatedEntry = updatedEntryResult.value;
    } else if (units.length > 0 && run.writeDrafts !== false && translations.length === 0) {
      logger.warn(
        {
          ...executionContext,
          runId: run.id,
          entryId: run.entryId,
          detectedFieldCount: units.length,
          skippedLocaleCount,
          qaFindingCount: qaFindings.length,
          writeDrafts: true,
        },
        "contentful automation produced no draft writebacks despite detected fields",
      );
    }
    const completedAt = new Date();
    const qaErrorCount = qaFindings.filter((finding) => finding.severity === "error").length;
    const qaWarningCount = qaFindings.filter((finding) => finding.severity === "warning").length;
    await db
      .update(schema.contentfulTranslationRuns)
      .set({
        status:
          qaErrorCount > 0 ||
          failedLocaleCount > 0 ||
          staleEditedLocales.length > 0 ||
          skippedLocales.length > 0
            ? "succeeded_with_warnings"
            : "succeeded",
        qaSummary: {
          total: qaFindings.length,
          errors: qaErrorCount,
          warnings: qaWarningCount,
        },
        writebackSummary: {
          fieldsWritten:
            run.writeDrafts !== false
              ? new Set(translations.map((translation) => translation.fieldId)).size
              : 0,
          localeValuesWritten: run.writeDrafts !== false ? translations.length : 0,
          contentfulVersion:
            translations.length > 0 && run.writeDrafts !== false ? updatedEntry.sys.version : null,
          blockedByQaErrors: qaErrorCount,
          localeValuesFailed: failedLocaleCount,
          localeValuesRefreshed: run.writeDrafts !== false ? refreshedLocaleCount : 0,
          // Source changed, but the locale was edited after our last write: kept for review.
          staleLocalesEdited: staleEditedLocales,
          // Target locales that the space does not have.
          skippedLocales,
        },
        completedAt,
        updatedAt: completedAt,
      })
      .where(eq(schema.contentfulTranslationRuns.id, run.id));
    if (manageWorkspaceRunStatus) {
      await db
        .update(schema.workspaceAutomationRuns)
        .set({
          status: "succeeded",
          outputSummary: {
            contentfulTranslationRunId: run.id,
            fieldsDetected: units.length,
            localeValuesWritten: translations.length,
            localeValuesFailed: failedLocaleCount,
            localeValuesRefreshed: refreshedLocaleCount,
            staleLocalesEdited: staleEditedLocales.length,
            skippedLocales,
            qaFindings: qaFindings.length,
          },
          completedAt,
          updatedAt: completedAt,
        })
        .where(
          and(
            eq(schema.workspaceAutomationRuns.id, input.workspaceAutomationRunId),
            eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
          ),
        );
    }

    if (run.webhookEventId) {
      await syncContentfulWebhookEventStatus({
        eventId: run.webhookEventId,
        organizationId: input.organizationId,
      });
    }

    logger.info(
      {
        ...executionContext,
        runId: run.id,
        localeValuesWritten: translations.length,
        localeValuesFailed: failedLocaleCount,
        localeValuesRefreshed: refreshedLocaleCount,
        qaFindingCount: qaFindings.length,
        qaErrorCount,
        qaWarningCount,
        writeDrafts: run.writeDrafts !== false,
      },
      "contentful automation execution succeeded",
    );

    return ok({
      runId: run.id,
      fieldsDetected: units.length,
      localeValuesWritten: translations.length,
      qaFindingCount: qaFindings.length,
      localeValuesFailed: failedLocaleCount,
      localeValuesRefreshed: refreshedLocaleCount,
      skippedLocales,
    });
  } catch (error) {
    const completedAt = new Date();
    const message = isContentfulClientError(error)
      ? error.message
      : error instanceof Error
        ? error.message
        : "contentful_automation_failed";
    logger.error(
      {
        ...executionContext,
        runId: run.id,
        message,
        err: serializeErrorForLog(error),
      },
      "contentful automation execution failed",
    );
    await db
      .update(schema.contentfulTranslationRuns)
      .set({
        status: "failed",
        error: { message },
        completedAt,
        updatedAt: completedAt,
      })
      .where(eq(schema.contentfulTranslationRuns.id, run.id));
    if (manageWorkspaceRunStatus) {
      await db
        .update(schema.workspaceAutomationRuns)
        .set({
          status: "failed",
          error: { message },
          completedAt,
          updatedAt: completedAt,
        })
        .where(
          and(
            eq(schema.workspaceAutomationRuns.id, input.workspaceAutomationRunId),
            eq(schema.workspaceAutomationRuns.organizationId, input.organizationId),
          ),
        );
    }
    if (run.webhookEventId) {
      await syncContentfulWebhookEventStatus({
        eventId: run.webhookEventId,
        organizationId: input.organizationId,
        error: { message },
      });
    }
    return err({
      code: "contentful_automation_failed",
      runId: run.id,
      message,
    });
  } finally {
    for (const holdId of creditHoldIds) {
      await releaseLaraCredit({ organizationId: input.organizationId, holdId });
    }
  }
}

/** Source characters of the text fields each language still needs, counted once per language. */
export function countUntranslatedCharacters(
  units: readonly ContentfulTranslatableFieldUnit[],
  targetLocales: readonly string[],
): number {
  return units.reduce((total, unit) => {
    if (unit.kind !== "text") return total;
    const existing = new Set(unit.existingTranslations.map((translation) => translation.locale));
    const pending = targetLocales.filter((locale) => !existing.has(locale)).length;
    return total + pending * countRunes(unit.sourceText);
  }, 0);
}
