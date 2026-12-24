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
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { waitForSourceFileVersionIngest } from "@/lib/intercom/wait-for-source-file-ingest";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import {
  createFileTranslationJob,
  enqueueExistingFileTranslationJob,
} from "@/lib/projects/jobs/enqueue-file-translation-job";
import { createTranslationJobEventQueue } from "@/lib/workflow/queues";

import { loadNotionClient, NotionError, type NotionPage } from "./client";
import {
  NOTION_IMPORT_CONCURRENCY,
  NOTION_MAX_PAGES_PER_RUN,
  NOTION_RUN_BUDGET_MS,
} from "./constants";
import { buildNotionSourceFile, notionBlocksLeftOut, notionSubpages } from "./page-markdown";
import {
  buildNotionSourcePath,
  hasTitleWithLocale,
  hashNotionText,
  loadNotionTranslationPageIds,
  notionSourceEntries,
  readNotionPageText,
} from "./page-source";
import { isTranslatedRow } from "./row-properties";

const logger = createLogger("import-notion-pages");
const jobQueue = createTranslationJobEventQueue();

/** Notion gives the time of an edit to the minute, so one right after a read looks the same. */
const EDIT_TIME_MARGIN_MS = 2 * 60 * 1000;

export type ImportNotionPagesResult = {
  imported: number;
  /** Pages whose text did not change since the last import. */
  skipped: number;
  /** Pages and rows that are in one of the target languages already. */
  skippedOtherLanguage: number;
  failed: number;
  /** Chosen pages and databases that were deleted, or are no longer shared. */
  unavailable: string[];
  /** Pages that Notion gave only a part of. */
  incomplete: string[];
  /** Kinds of blocks that a translated page won't have. */
  leftOutBlocks: string[];
  /** The run stopped before it had read every page. */
  limited: boolean;
  jobsCreated: number;
  jobIds: string[];
};

/** Whether nobody can have edited the page since it was imported. */
export function isUneditedSinceImport(input: {
  lastEditedAt: string;
  state: { remoteEditedAt: string; lastImportedAt: Date | null } | undefined;
}): boolean {
  const { lastEditedAt, state } = input;
  return (
    state?.lastImportedAt != null &&
    state.remoteEditedAt === lastEditedAt &&
    Date.parse(lastEditedAt) + EDIT_TIME_MARGIN_MS < state.lastImportedAt.getTime()
  );
}

export async function runImportNotionPages(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  workflowRunId?: string;
  signal?: AbortSignal;
}): Promise<ImportNotionPagesResult> {
  const { organizationId, automation } = input;
  const notion = automation.toolConfig.notion;
  if (!notion?.enabled || notion.sources.length === 0) {
    throw new Error("import_notion_pages_not_configured");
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
    throw new Error("import_notion_pages_project_required");
  }
  const sourceLocale = project.sourceLocale?.trim() || "en";
  const targetLocales =
    notion.targetLocales.length > 0 ? notion.targetLocales : (project.targetLocales ?? []);

  const client = await loadNotionClient({
    organizationId,
    workosUserId: notion.workosUserId,
    signal: input.signal,
  });
  const ownPageIds = await loadNotionTranslationPageIds(organizationId);
  const syncStates = new Map(
    (
      await db
        .select()
        .from(schema.notionPageSyncStates)
        .where(eq(schema.notionPageSyncStates.automationId, automation.id))
    ).map((state) => [state.pageId, state]),
  );

  const result: ImportNotionPagesResult = {
    imported: 0,
    skipped: 0,
    skippedOtherLanguage: 0,
    failed: 0,
    unavailable: [],
    incomplete: [],
    leftOutBlocks: [],
    limited: false,
    jobsCreated: 0,
    jobIds: [],
  };
  const leftOutBlocks = new Set<string>();
  const reached = new Set<string>();
  const stopAt = Date.now() + NOTION_RUN_BUDGET_MS;

  /** False for a page that was reached before, for our own translations, and past the limit. */
  const take = (pageId: string) => {
    if (reached.has(pageId) || ownPageIds.has(pageId)) return false;
    if (reached.size >= NOTION_MAX_PAGES_PER_RUN || Date.now() > stopAt) {
      result.limited = true;
      return false;
    }
    reached.add(pageId);
    return true;
  };

  /** Imports one page, and returns the pages inside it that come next. */
  const importPage = async (page: NotionPage, databaseTitle?: string): Promise<string[]> => {
    const state = syncStates.get(page.id);
    const pathOfNew = () =>
      buildNotionSourcePath({ pageId: page.id, title: page.title, databaseTitle });
    // The file keeps its name when the title changes, so its translations stay with it.
    const sourcePath = state?.sourcePath ?? pathOfNew();
    const latestVersion = await getLatestRepositorySourceFileVersion({
      organizationId,
      projectId,
      sourcePath,
    });
    if (
      latestVersion !== null &&
      !notion.includeSubpages &&
      isUneditedSinceImport({ lastEditedAt: page.lastEditedAt, state })
    ) {
      result.skipped += 1;
      return [];
    }

    const { text, complete } = await readNotionPageText(client, page);
    const subpages = notion.includeSubpages ? notionSubpages(text.markdown) : [];
    const inside = subpages.map(({ id }) => id);
    notionBlocksLeftOut(text.markdown).forEach((name) => leftOutBlocks.add(name));
    if (!complete) result.incomplete.push(page.title);

    const content = buildNotionSourceFile(text);
    if (Object.keys(notionSourceEntries(content)).length === 0) {
      result.skipped += 1;
      return inside;
    }
    const sourceHash = hashNotionText(content);
    const unchanged = latestVersion !== null && state?.sourceHash === sourceHash;
    if (!unchanged) {
      const upload = await uploadSourceFile({
        organizationId,
        project,
        sourcePath,
        sourceHash,
        workflowRunId: input.workflowRunId ?? null,
        uploadSurface: "notion_automation",
        file: {
          filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
          contentType: "text/html",
          content: Buffer.from(content, "utf8"),
        },
      });
      if (!upload.ok || upload.value.destination !== "native") {
        throw new Error("notion_source_upload_failed");
      }
      const { file } = upload.value;
      const ingestOutcome = await waitForSourceFileVersionIngest({
        organizationId,
        sourceFileVersionId: file.sourceFileVersionId,
      });
      if (ingestOutcome !== "ingested") {
        throw new Error("notion_source_ingest_failed");
      }
      if (targetLocales.length > 0 && automation.toolConfig.createNativeTmsJob?.enabled) {
        const job = await createFileTranslationJob({
          organizationId,
          projectId,
          sourceFileId: file.id,
          sourceLocale,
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
    }

    const imported = {
      dataSourceId: page.dataSourceId,
      sourcePath,
      sourceHash,
      remoteEditedAt: page.lastEditedAt,
      lastImportedAt: new Date(),
    };
    await db
      .insert(schema.notionPageSyncStates)
      .values({ organizationId, automationId: automation.id, pageId: page.id, ...imported })
      .onConflictDoUpdate({
        target: [schema.notionPageSyncStates.automationId, schema.notionPageSyncStates.pageId],
        set: imported,
      });
    result[unchanged ? "skipped" : "imported"] += 1;
    return inside;
  };

  /** Runs one page or database, and counts what goes wrong with it alone. */
  const attempt = async <T>(title: string, id: string, run: () => Promise<T>) => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof NotionError && error.code === "notion_needs_reauthorization") {
        throw error;
      }
      if (error instanceof NotionError && error.code === "notion_not_found") {
        result.unavailable.push(title);
      } else {
        result.failed += 1;
      }
      logger.warn(
        { notionId: id, error: error instanceof Error ? error.message : String(error) },
        "notion_import_failed",
      );
      return null;
    }
  };

  type Pending = { id: string; title: string };
  const importTree = async (roots: Pending[]) => {
    let level = roots;
    while (level.length > 0) {
      const next: Pending[] = [];
      await mapWithConcurrency(level, NOTION_IMPORT_CONCURRENCY, async ({ id, title }) => {
        if (!take(id)) return;
        await attempt(title, id, async () => {
          let page = await client.getPage(id);
          if (page.trashed) {
            throw new NotionError("notion_not_found", "The page is in the trash in Notion.");
          }
          if (hasTitleWithLocale(page.title, targetLocales)) {
            result.skippedOtherLanguage += 1;
            return;
          }
          if (page.dataSourceId) {
            page = await client.getPage(id, (await dataSource(page.dataSourceId)).propertyIds);
          }
          const inside = await importPage(page);
          next.push(...inside.map((pageId) => ({ id: pageId, title: page.title })));
        });
      });
      level = next;
    }
  };

  const dataSources = new Map<string, Promise<{ propertyIds: string[] }>>();
  const dataSource = (id: string) => {
    const known = dataSources.get(id);
    if (known) return known;
    const loading = client
      .getDataSource(id)
      .then(({ properties }) => ({ propertyIds: Object.values(properties).map((p) => p.id) }))
      // A row can be shared without its database.
      .catch(() => ({ propertyIds: [] }));
    dataSources.set(id, loading);
    return loading;
  };

  await importTree(notion.sources.filter(({ kind }) => kind === "page"));
  for (const source of notion.sources.filter(({ kind }) => kind === "database")) {
    await attempt(source.title, source.id, async () => {
      const database = await client.getDataSource(source.id);
      const insideRows: Pending[] = [];
      for await (const rows of client.listRows(database)) {
        await mapWithConcurrency(rows, NOTION_IMPORT_CONCURRENCY, async (row) => {
          if (row.trashed) return;
          if (
            isTranslatedRow(row, sourceLocale, targetLocales) ||
            hasTitleWithLocale(row.title, targetLocales)
          ) {
            if (!ownPageIds.has(row.id)) result.skippedOtherLanguage += 1;
            return;
          }
          if (!take(row.id)) return;
          const inside = await attempt(row.title, row.id, () => importPage(row, database.title));
          insideRows.push(...(inside ?? []).map((id) => ({ id, title: row.title })));
        });
        if (result.limited) break;
      }
      await importTree(insideRows);
    });
  }

  result.leftOutBlocks = [...leftOutBlocks].toSorted();
  return result;
}
