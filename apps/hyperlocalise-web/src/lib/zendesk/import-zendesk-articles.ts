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
import type { ZendeskPushRecord } from "@/lib/database/schema/zendesk";
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr, type Result } from "@/lib/primitives/result/results";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { importStoryblokTargetTranslation as importTargetTranslation } from "@/lib/storyblok/import-storyblok-target-translations";
import { createTranslationJobEventQueue } from "@/lib/workflow/queues";

import type { ZendeskHelpCenterClient } from "./client";
import { loadZendeskClient } from "./connections";
import { ZENDESK_IMPORT_CONCURRENCY } from "./constants";
import {
  buildZendeskSourceFile,
  buildZendeskSourcePath,
  existingZendeskEntries,
  hashZendeskText,
  zendeskSourceEntries,
} from "./item-document";
import type { ZendeskClientError, ZendeskItem, ZendeskPage, ZendeskTranslation } from "./types";
import { mapProjectLocalesToZendesk } from "./zendesk-locale";

const logger = createLogger("import-zendesk-articles");
const jobQueue = createTranslationJobEventQueue();

export type ImportZendeskArticlesResult = {
  imported: number;
  /** Items whose text did not change since the last import. */
  skipped: number;
  skippedDrafts: number;
  /** Items written in another language than the project's source language. */
  skippedOtherLanguage: number;
  failed: number;
  jobsCreated: number;
  jobIds: string[];
  skippedTargets: Array<{ locale: string; reason: string }>;
  translationsImported: number;
  translationsSkipped: number;
  /** Translations with other paragraphs than the source, or marked as outdated in Zendesk. */
  translationsNotMatched: number;
  translationsFailed: number;
};

function unwrap<T>(result: Result<T, ZendeskClientError>): T {
  if (isErr(result)) {
    throw new Error(result.error.message);
  }
  return result.value;
}

/** The chosen sections with everything inside them, and the sections above them. */
export function sectionsInScope(
  sections: readonly Pick<ZendeskItem, "id" | "parentSectionId">[],
  sectionIds: readonly string[],
): { withArticles: Set<string>; named: Set<string> } {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const pathOf = (sectionId: string) => {
    const path: string[] = [];
    let current = byId.get(sectionId);
    while (current && !path.includes(current.id)) {
      path.push(current.id);
      current = current.parentSectionId ? byId.get(current.parentSectionId) : undefined;
    }
    return path;
  };
  const chosen = new Set(sectionIds);
  const withArticles = new Set<string>();
  const named = new Set<string>();
  for (const section of sections) {
    const path = pathOf(section.id);
    if (chosen.size === 0 || path.some((id) => chosen.has(id))) {
      withArticles.add(section.id);
      path.forEach((id) => named.add(id));
    }
  }
  return { withArticles, named };
}

async function* listItemsInScope(
  client: ZendeskHelpCenterClient,
  sectionIds: readonly string[],
): AsyncGenerator<ZendeskItem[]> {
  const sections = unwrap(await client.listAllItems({ kind: "section" }));
  const categories = unwrap(await client.listAllItems({ kind: "category" }));
  const { withArticles, named } = sectionsInScope(sections, sectionIds);
  const namedSections = sections.filter((section) => named.has(section.id));
  const categoryIds = new Set(namedSections.map((section) => section.parentId));

  // An article shows in a language only when its section and category have a name in it.
  yield [...categories.filter((category) => categoryIds.has(category.id)), ...namedSections];

  for (const sectionId of sectionIds.length > 0 ? withArticles : [undefined]) {
    let cursor: string | null = null;
    do {
      const page: ZendeskPage = unwrap(
        await client.listItems({ kind: "article", sectionId, cursor }),
      );
      yield page.items;
      cursor = page.nextCursor;
    } while (cursor);
  }
}

export async function runImportZendeskArticles(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  workflowRunId?: string;
  signal?: AbortSignal;
}): Promise<ImportZendeskArticlesResult> {
  const { organizationId, automation } = input;
  const zendesk = automation.toolConfig.zendesk;
  if (!zendesk?.enabled || !zendesk.connectionId) {
    throw new Error("import_zendesk_articles_not_configured");
  }

  const projectId = automation.projectId?.trim();
  const [project] = projectId
    ? await db
        .select()
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1)
    : [];
  if (!projectId || !project || project.source !== "native") {
    throw new Error("import_zendesk_articles_project_required");
  }

  const { client, helpCenterSubdomain } = await loadZendeskClient({
    organizationId,
    connectionId: zendesk.connectionId,
    signal: input.signal,
  });
  const { locales } = unwrap(await client.getLocales());
  const mapping = mapProjectLocalesToZendesk({
    projectSourceLocale: project.sourceLocale?.trim() || "en",
    projectTargetLocales:
      zendesk.targetLocales.length > 0 ? zendesk.targetLocales : (project.targetLocales ?? []),
    zendeskLocales: locales,
  });
  const { sourceLocale } = mapping;
  if (!sourceLocale) {
    throw new Error("zendesk_source_locale_unavailable");
  }

  const result: ImportZendeskArticlesResult = {
    imported: 0,
    skipped: 0,
    skippedDrafts: 0,
    skippedOtherLanguage: 0,
    failed: 0,
    jobsCreated: 0,
    jobIds: [],
    skippedTargets: mapping.targets.flatMap((target) =>
      target.skippedReason ? [{ locale: target.projectLocale, reason: target.skippedReason }] : [],
    ),
    translationsImported: 0,
    translationsSkipped: 0,
    translationsNotMatched: 0,
    translationsFailed: 0,
  };

  const syncStates = new Map(
    (
      await db
        .select()
        .from(schema.zendeskItemSyncStates)
        .where(
          and(
            eq(schema.zendeskItemSyncStates.automationId, automation.id),
            eq(schema.zendeskItemSyncStates.helpCenterSubdomain, helpCenterSubdomain),
          ),
        )
    ).map((state) => [`${state.itemKind}:${state.itemId}`, state]),
  );

  /** Takes over what Zendesk already has in one language, unless we know that text. */
  const seedTranslation = async (seed: {
    item: ZendeskItem;
    sourcePath: string;
    sourceContent: string;
    projectLocale: string;
    translation: ZendeskTranslation;
    known: ZendeskPushRecord | undefined;
  }): Promise<ZendeskPushRecord | undefined> => {
    const policy = zendesk.existingTranslationPolicy;
    const seen = hashZendeskText(seed.translation);
    // Text that was taken over or pushed last is not news: people may have changed it here since.
    if (seed.known?.seen === seen && (seed.known.policy ?? policy) === policy) {
      result.translationsSkipped += 1;
      return seed.known;
    }
    const entries = seed.translation.outdated
      ? null
      : existingZendeskEntries({
          kind: seed.item.kind,
          sourceContent: seed.sourceContent,
          translation: seed.translation,
        });
    if (!entries) {
      result.translationsNotMatched += 1;
      return seed.known;
    }
    const { status } = await importTargetTranslation({
      organizationId,
      projectId,
      sourcePath: seed.sourcePath,
      targetLocale: seed.projectLocale,
      incomingEntries: entries,
      policy,
    });
    if (status === "imported") {
      result.translationsImported += 1;
      return { seen, policy };
    }
    if (status === "failed") {
      result.translationsFailed += 1;
    } else {
      result.translationsSkipped += 1;
    }
    return seed.known;
  };

  const importItem = async (item: ZendeskItem) => {
    if (item.sourceLocale !== sourceLocale) {
      result.skippedOtherLanguage += 1;
      return;
    }
    let translations = item.translations ?? [];
    let source = translations.find((translation) => translation.locale === sourceLocale);
    if (!source) {
      translations = unwrap(await client.listTranslations(item.kind, item.id));
      source = translations.find((translation) => translation.locale === sourceLocale);
    }
    if (!zendesk.includeDrafts && (item.draft || source?.draft)) {
      result.skippedDrafts += 1;
      return;
    }
    const sourceContent = source ? buildZendeskSourceFile(item.kind, source) : "";
    if (!source || Object.keys(zendeskSourceEntries(item.kind, sourceContent)).length === 0) {
      result.skipped += 1;
      return;
    }

    const state = syncStates.get(`${item.kind}:${item.id}`);
    // The file keeps its name when the title changes, so its translations stay with it.
    const sourcePath =
      state?.sourcePath ??
      buildZendeskSourcePath({
        helpCenterSubdomain,
        kind: item.kind,
        itemId: item.id,
        title: source.title,
      });
    const sourceHash = hashZendeskText(source);
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId,
      projectId,
      sourcePath,
    });
    const sourceUnchanged = latestVersion !== null && state?.sourceHash === sourceHash;

    let uploadedFileId: string | null = null;
    if (!sourceUnchanged) {
      const upload = await uploadSourceFile({
        organizationId,
        project,
        sourcePath,
        sourceHash,
        workflowRunId: input.workflowRunId ?? null,
        uploadSurface: "zendesk_automation",
        file: {
          filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
          contentType: item.kind === "article" ? "text/html" : "application/json",
          content: Buffer.from(sourceContent, "utf8"),
        },
      });
      if (!upload.ok || upload.value.destination !== "native") {
        throw new Error("zendesk_source_upload_failed");
      }
      uploadedFileId = upload.value.file.id;
      const ingestOutcome = await waitForSourceFileVersionIngest({
        organizationId,
        sourceFileVersionId: upload.value.file.sourceFileVersionId,
      });
      if (ingestOutcome !== "ingested") {
        throw new Error("zendesk_source_ingest_failed");
      }
    }

    const pushRecords = { ...state?.pushRecords };
    for (const target of mapping.targets) {
      const translation = translations.find((entry) => entry.locale === target.zendeskLocale);
      if (!translation) {
        continue;
      }
      const record = await seedTranslation({
        item,
        sourcePath,
        sourceContent,
        projectLocale: target.projectLocale,
        translation,
        // A project that never had the file has none of its translations either.
        known: latestVersion === null ? undefined : pushRecords[target.projectLocale],
      });
      if (record) {
        pushRecords[target.projectLocale] = record;
      }
    }

    const targetLocales = mapping.targets
      .filter((target) => target.zendeskLocale !== null)
      .map((target) => target.projectLocale);
    if (
      uploadedFileId !== null &&
      targetLocales.length > 0 &&
      automation.toolConfig.createNativeTmsJob?.enabled
    ) {
      const job = await createFileTranslationJob({
        organizationId,
        projectId,
        sourceFileId: uploadedFileId,
        sourceLocale: project.sourceLocale?.trim() || "en",
        targetLocales,
      });
      if (!job.ok) {
        throw new Error(job.code);
      }
      result.jobsCreated += 1;
      result.jobIds.push(job.jobId);
      if (automation.toolConfig.assignTranslateWithAgent?.enabled) {
        await enqueueExistingFileTranslationJob({ organizationId, jobId: job.jobId, jobQueue });
      }
    }

    const imported = { sourcePath, sourceHash, pushRecords, lastImportedAt: new Date() };
    await db
      .insert(schema.zendeskItemSyncStates)
      .values({
        organizationId,
        automationId: automation.id,
        helpCenterSubdomain,
        itemKind: item.kind,
        itemId: item.id,
        ...imported,
      })
      .onConflictDoUpdate({
        target: [
          schema.zendeskItemSyncStates.automationId,
          schema.zendeskItemSyncStates.helpCenterSubdomain,
          schema.zendeskItemSyncStates.itemKind,
          schema.zendeskItemSyncStates.itemId,
        ],
        set: imported,
      });

    if (sourceUnchanged) {
      result.skipped += 1;
    } else {
      result.imported += 1;
    }
  };

  for await (const items of listItemsInScope(client, zendesk.sectionIds)) {
    await mapWithConcurrency(items, ZENDESK_IMPORT_CONCURRENCY, async (item) => {
      try {
        await importItem(item);
      } catch (error) {
        logger.warn(
          {
            itemKind: item.kind,
            itemId: item.id,
            error: error instanceof Error ? error.message : String(error),
          },
          "zendesk_item_import_failed",
        );
        result.failed += 1;
      }
    });
  }

  return result;
}
