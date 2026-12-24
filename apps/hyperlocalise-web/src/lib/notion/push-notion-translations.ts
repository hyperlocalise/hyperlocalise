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
import type { NotionPushRecord } from "@/lib/database/schema/notion";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { createLogger } from "@/lib/log";
import { applyHtmlIngestTranslations } from "@/lib/projects/files/html-ingest-entries";
import { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";
import { sourceKeysMissingApprovedTranslations } from "@/lib/sanity/push-sanity-translations";
import { selectStoryblokPushSyncStates as selectPushSyncStates } from "@/lib/storyblok/push-storyblok-translations";

import {
  loadNotionClient,
  NotionError,
  type NotionClient,
  type NotionDataSource,
  type NotionPage,
} from "./client";
import { NOTION_RUN_BUDGET_MS } from "./constants";
import { notionPageIdFromUrl } from "./page-id";
import {
  buildNotionSourceFile,
  composeNotionTranslation,
  planNotionEdits,
  type NotionPageText,
  type NotionTranslatedPage,
} from "./page-markdown";
import {
  hashNotionPage,
  hashNotionText,
  loadNotionTranslationPageIds,
  notionSourceEntries,
  readNotionPageText,
  titleWithLocale,
} from "./page-source";
import { hasLanguageProperty, newRowProperties, textProperties } from "./row-properties";

const logger = createLogger("push-notion-translations");

/** New pages are made for this many sources before any is filled, so that they can link to each other. */
const PAGES_PER_BATCH = 50;

export type NotionPushSkipReason =
  | "unchanged"
  | "changed_in_notion"
  | "incomplete_translations"
  | "source_changed"
  | "source_file_missing";

export type PushNotionTranslationsResult = {
  pushedLocales: number;
  failedLocales: number;
  skippedLocales: number;
  /** Kinds of blocks that the translated pages don't have. */
  leftOutBlocks: string[];
  /** Files that could not be copied to a translated page. */
  filesLeftOut: number;
  /** The run stopped before it had pushed every page. The next push goes on with them. */
  limited: boolean;
  outcomes: Array<{
    pageId: string;
    title: string;
    locale: string;
    status: "translated" | "skipped" | "failed";
    reason?: string;
    /** The translated page in Notion. */
    url?: string;
  }>;
};

/**
 * What to do with the page of one language, given what Notion has now. Text that people wrote on it
 * since the last push stays unless the automation may replace it.
 */
export function decideNotionPush(input: {
  next: string;
  live: string;
  record: Pick<NotionPushRecord, "sent" | "seen">;
  overwriteRemoteChanges: boolean;
}): { action: "write" } | { action: "skip"; reason: "unchanged" | "changed_in_notion" } {
  const { record } = input;
  if (record.sent === input.next) return { action: "skip", reason: "unchanged" };
  if (record.seen === input.live || input.overwriteRemoteChanges) return { action: "write" };
  return { action: "skip", reason: "changed_in_notion" };
}

type SyncState = typeof schema.notionPageSyncStates.$inferSelect;

type Work = {
  state: SyncState;
  source: NotionPage;
  text: NotionPageText;
  locale: string;
  file: string;
};

function translatedTitle(title: string, locale: string, dataSource: NotionDataSource | null) {
  return dataSource && hasLanguageProperty(dataSource.properties)
    ? title
    : titleWithLocale(title, locale);
}

/**
 * Writes the content of a page. When only texts differ, each is edited in place, so comments and
 * files on the page stay. Otherwise the content is replaced, and files are copied from the source.
 * Returns how many files could not be copied.
 */
async function writeContent(
  client: NotionClient,
  pageId: string,
  live: string,
  next: NotionTranslatedPage,
): Promise<number> {
  const edits = live.trim() ? planNotionEdits(live, next.markdown) : null;
  if (edits) {
    await client.editMarkdown(pageId, edits);
    return 0;
  }
  const { markdown, media } = next.upload;
  await client.replaceMarkdown(pageId, markdown);
  if (media.length === 0) return 0;
  const paragraphs = await client.findParagraphs(
    pageId,
    new Set(media.map(({ marker }) => marker)),
  );
  let leftOut = 0;
  for (const file of media) {
    const paragraph = paragraphs.get(file.marker);
    if (!paragraph) {
      leftOut += 1;
      continue;
    }
    try {
      const fileUploadId = await client.copyFile(file.url);
      if (fileUploadId) {
        await client.replaceParagraphWithFile({ ...file, paragraph, fileUploadId });
        continue;
      }
    } catch (error) {
      if (!(error instanceof NotionError) || error.code !== "notion_refused") throw error;
    }
    await client.deleteBlock(paragraph.id);
    leftOut += 1;
  }
  return leftOut;
}

/**
 * Sends approved translations to Notion, one language of a page at a time, once all of the page's
 * text is approved in that language. Each language has a page of its own: inside the source page, or
 * as a row beside it in a database.
 */
export async function runPushNotionTranslations(input: {
  organizationId: string;
  automation: WorkspaceAutomationRecord;
  sourcePaths?: readonly string[];
  signal?: AbortSignal;
}): Promise<PushNotionTranslationsResult> {
  const { organizationId, automation } = input;
  const notion = automation.toolConfig.notion;
  if (!notion?.enabled) {
    throw new Error("push_notion_translations_not_configured");
  }
  const projectId = automation.projectId?.trim();
  const [project] = projectId
    ? await db
        .select({ targetLocales: schema.projects.targetLocales })
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, organizationId),
            eq(schema.projects.id, projectId),
          ),
        )
        .limit(1)
    : [];
  if (!projectId || !project) {
    throw new Error("push_notion_translations_project_required");
  }
  const targetLocales =
    notion.targetLocales.length > 0 ? notion.targetLocales : (project.targetLocales ?? []);

  const client = await loadNotionClient({
    organizationId,
    workosUserId: notion.workosUserId,
    signal: input.signal,
  });
  const ownPageIds = await loadNotionTranslationPageIds(organizationId);
  const allStates = await db
    .select()
    .from(schema.notionPageSyncStates)
    .where(eq(schema.notionPageSyncStates.automationId, automation.id));
  const statesByPage = new Map(allStates.map((state) => [state.pageId, state]));
  const translationService = new ProjectTranslationService();

  const result: PushNotionTranslationsResult = {
    pushedLocales: 0,
    failedLocales: 0,
    skippedLocales: 0,
    leftOutBlocks: [],
    filesLeftOut: 0,
    limited: false,
    outcomes: [],
  };
  const leftOutBlocks = new Set<string>();

  const record = (
    state: SyncState,
    title: string,
    locale: string,
    status: "translated" | "skipped" | "failed",
    reason?: string,
  ) => {
    const counter = {
      translated: "pushedLocales",
      skipped: "skippedLocales",
      failed: "failedLocales",
    } as const;
    result[counter[status]] += 1;
    const url = state.pushRecords[locale]?.url;
    result.outcomes.push({
      pageId: state.pageId,
      title,
      locale,
      status,
      ...(reason ? { reason } : {}),
      ...(url ? { url } : {}),
    });
  };

  const recordFailure = (state: SyncState, title: string, locales: string[], error: unknown) => {
    // Nothing works any more until someone signs in again.
    if (error instanceof NotionError && error.code === "notion_needs_reauthorization") throw error;
    input.signal?.throwIfAborted();
    logger.warn(
      { notionId: state.pageId, error: error instanceof Error ? error.message : String(error) },
      "notion_push_failed",
    );
    const reason = error instanceof NotionError ? error.message : "push_failed";
    locales.forEach((locale) => record(state, title, locale, "failed", reason));
  };

  const saveRecord = async (state: SyncState, locale: string, saved: NotionPushRecord) => {
    state.pushRecords = { ...state.pushRecords, [locale]: saved };
    await db
      .update(schema.notionPageSyncStates)
      .set({
        pushRecords: state.pushRecords,
        ...(saved.sent ? { lastPushedAt: new Date() } : {}),
      })
      .where(eq(schema.notionPageSyncStates.id, state.id));
  };

  const dataSources = new Map<string, NotionDataSource>();
  const loadDataSource = async (id: string | null) => {
    if (!id) return null;
    const known = dataSources.get(id) ?? (await client.getDataSource(id));
    dataSources.set(id, known);
    return known;
  };
  const readPage = async (id: string, dataSource: NotionDataSource | null) =>
    client.getPage(id, dataSource ? Object.values(dataSource.properties).map((p) => p.id) : []);

  /** Reads the source page and the languages that are ready. */
  const prepare = async (state: SyncState): Promise<Work[]> => {
    let title = state.sourcePath;
    try {
      const latestVersion = await getLatestRepositorySourceFileVersion({
        organizationId,
        projectId,
        sourcePath: state.sourcePath,
      });
      const skipAll = (reason: NotionPushSkipReason) => {
        targetLocales.forEach((locale) => record(state, title, locale, "skipped", reason));
        return [];
      };
      if (!latestVersion?.storedFileId) return skipAll("source_file_missing");
      const stored = await getStoredFileContent({
        organizationId,
        projectId,
        fileId: latestVersion.storedFileId,
      });
      const sourceContent = stored.content.toString("utf8");
      const sourceKeys = Object.keys(notionSourceEntries(sourceContent));

      const ready: Array<{ locale: string; file: string }> = [];
      const waiting: string[] = [];
      for (const locale of targetLocales) {
        const approved = await translationService.loadAsPrefilledEntries({
          organizationId,
          projectId,
          sourcePath: state.sourcePath,
          targetLocale: locale,
          approvedTranslationsOnly: true,
          readyTranslationsOnly: true,
        });
        const translations = approved.prefilled as Record<string, string>;
        if (sourceKeysMissingApprovedTranslations(sourceKeys, translations) > 0) {
          waiting.push(locale);
        } else {
          ready.push({ locale, file: applyHtmlIngestTranslations(sourceContent, translations) });
        }
      }
      if (ready.length === 0) return skipAll("incomplete_translations");

      const dataSource = await loadDataSource(state.dataSourceId);
      const source = await readPage(state.pageId, dataSource);
      title = source.title;
      if (source.trashed) {
        throw new NotionError("notion_not_found", "The page is in the trash in Notion.");
      }
      const { text } = await readNotionPageText(client, source);
      // The project translates an earlier text until the next import.
      if (hashNotionText(buildNotionSourceFile(text)) !== state.sourceHash) {
        return skipAll("source_changed");
      }
      waiting.forEach((locale) =>
        record(state, title, locale, "skipped", "incomplete_translations"),
      );
      return ready.map(({ locale, file }) => ({ state, source, text, locale, file }));
    } catch (error) {
      recordFailure(state, title, targetLocales, error);
      return [];
    }
  };

  /** The page that holds the translation, made if there is none. */
  const openTarget = async ({ state, source, text, locale }: Work): Promise<NotionPage> => {
    const dataSource = await loadDataSource(state.dataSourceId);
    const known = state.pushRecords[locale];
    if (known) {
      try {
        const page = await readPage(known.pageId, dataSource);
        if (!page.trashed) return page;
      } catch (error) {
        if (!(error instanceof NotionError) || error.code !== "notion_not_found") throw error;
      }
    }
    const title = translatedTitle(text.title, locale, dataSource);
    const emoji = (source.icon as { type?: string } | null)?.type === "emoji";
    const created = await client.createPage({
      parent: state.dataSourceId
        ? { data_source_id: state.dataSourceId }
        : { page_id: state.pageId },
      properties: {
        ...(dataSource ? newRowProperties({ source, schema: dataSource.properties, locale }) : {}),
        ...textProperties(source, { title, properties: [] }),
      },
      ...(emoji ? { icon: source.icon } : {}),
    });
    ownPageIds.add(created.id);
    // Saved before the page is filled, so that a run that stops here doesn't make a second one.
    await saveRecord(state, locale, { pageId: created.id, url: created.url });
    return created;
  };

  const write = async (work: Work, target: NotionPage) => {
    const { state, source, text, locale } = work;
    const dataSource = await loadDataSource(state.dataSourceId);
    const next = composeNotionTranslation({
      source: text,
      file: work.file,
      ownPageIds,
      mapLink: (address) => {
        const pageId = notionPageIdFromUrl(address);
        return statesByPage.get(pageId ?? "")?.pushRecords[locale]?.url ?? address;
      },
    });
    const title = translatedTitle(next.title, locale, dataSource);
    next.leftOut.forEach((name) => leftOutBlocks.add(name));

    const known = state.pushRecords[locale]!;
    const { text: live } = await readNotionPageText(client, target);
    const sent = hashNotionPage({ ...next, title });
    const decision = known.sent
      ? decideNotionPush({
          next: sent,
          live: hashNotionPage(live),
          record: known,
          overwriteRemoteChanges: notion.overwriteRemoteChanges,
        })
      : ({ action: "write" } as const);
    if (decision.action === "skip") {
      record(state, source.title, locale, "skipped", decision.reason);
      return;
    }

    // From here until the end, a page that differs from the last push is our own unfinished work.
    await saveRecord(state, locale, { pageId: target.id, url: target.url || known.url });
    await client.updateProperties(
      target.id,
      textProperties(target, { title, properties: next.properties }),
    );
    result.filesLeftOut += await writeContent(client, target.id, live.markdown, next);
    const written = await readNotionPageText(client, await readPage(target.id, dataSource));
    await saveRecord(state, locale, {
      pageId: target.id,
      url: target.url || known.url,
      sent,
      seen: hashNotionPage(written.text),
    });
    record(state, source.title, locale, "translated");
  };

  // Those that were pushed longest ago come first, so that a run that is cut short gets to all of them.
  const states = selectPushSyncStates(allStates, input.sourcePaths).toSorted(
    (a, b) => (a.lastPushedAt?.getTime() ?? 0) - (b.lastPushedAt?.getTime() ?? 0),
  );
  const stopAt = Date.now() + NOTION_RUN_BUDGET_MS;
  const outOfTime = () => {
    result.limited ||= Date.now() > stopAt;
    return result.limited;
  };
  for (let start = 0; start < states.length && !outOfTime(); start += PAGES_PER_BATCH) {
    const targets: Array<{ work: Work; target: NotionPage }> = [];
    for (const state of states.slice(start, start + PAGES_PER_BATCH)) {
      if (outOfTime()) break;
      for (const work of await prepare(state)) {
        try {
          targets.push({ work, target: await openTarget(work) });
        } catch (error) {
          recordFailure(state, work.source.title, [work.locale], error);
        }
      }
    }
    for (const { work, target } of targets) {
      if (outOfTime()) break;
      try {
        await write(work, target);
      } catch (error) {
        recordFailure(work.state, work.source.title, [work.locale], error);
      }
    }
  }

  result.leftOutBlocks = [...leftOutBlocks].toSorted();
  return result;
}
