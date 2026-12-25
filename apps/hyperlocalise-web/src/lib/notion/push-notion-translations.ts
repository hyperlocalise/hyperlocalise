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
import { and, eq, isNull, lt, or } from "drizzle-orm";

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
import { NOTION_PUSH_CLAIM_MS, NOTION_RUN_BUDGET_MS } from "./constants";
import { notionPageIdFromUrl } from "./page-id";
import {
  buildNotionSourceFile,
  composeNotionTranslation,
  notionFrame,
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

/** So many translated pages are made before any is filled, so that they can link to each other. */
const PAGES_PER_BATCH = 100;

/** Notion gives the minute of an edit, and can carry out a request after we gave up on it. */
const EDIT_TIME_MARGIN_MS = 60_000;

export type NotionPushSkipReason =
  | "unchanged"
  | "changed_in_notion"
  | "push_in_progress"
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
  lastEditedAt: string;
  record: Pick<NotionPushRecord, "sent" | "seen" | "unfinishedUntil">;
  overwriteRemoteChanges: boolean;
}): { action: "write" } | { action: "skip"; reason: "unchanged" | "changed_in_notion" } {
  const { sent, seen, unfinishedUntil } = input.record;
  if (!unfinishedUntil && sent === input.next) return { action: "skip", reason: "unchanged" };
  if (seen === input.live || input.overwriteRemoteChanges) return { action: "write" };
  // A push that stopped halfway leaves a page that differs, though nobody else edited it.
  if (unfinishedUntil && Date.parse(input.lastEditedAt) <= Date.parse(unfinishedUntil)) {
    return { action: "write" };
  }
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

/** The texts of a row that a push wrote and that its source no longer has. */
export function clearedColumns(
  record: Pick<NotionPushRecord, "columns">,
  next: Pick<NotionPageText, "properties">,
  target: Pick<NotionPage, "properties">,
): NotionPageText["properties"] {
  const kept = new Set(next.properties.map(({ name }) => name));
  return (record.columns ?? [])
    .filter((name) => !kept.has(name) && target.properties[name]?.type === "rich_text")
    .map((name) => ({ name, text: "" }));
}

/** Null when Notion doesn't take a file, such as one of a kind it doesn't know. */
async function unlessRefused<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotionError && error.code === "notion_refused") return null;
    throw error;
  }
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
  sameFrame: boolean,
): Promise<number> {
  const edits = sameFrame && live.trim() ? planNotionEdits(live, next.markdown) : null;
  if (edits) {
    await client.editMarkdown(pageId, edits);
    return 0;
  }
  const { markdown, media } = next.upload;
  // Copied before the page is touched, so that a download that fails leaves the page as it was.
  const uploads = new Map<string, string>();
  for (const { marker, url } of media) {
    const uploadId = await unlessRefused(() => client.copyFile(url));
    if (uploadId) uploads.set(marker, uploadId);
  }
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
    const fileUploadId = uploads.get(file.marker);
    const placed =
      fileUploadId !== undefined &&
      (await unlessRefused(async () => {
        await client.addFileAfter({ ...file, paragraph, fileUploadId });
        return true;
      }));
    await client.deleteBlock(paragraph.id);
    if (!placed) leftOut += 1;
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
        ...(saved.unfinishedUntil ? {} : { lastPushedAt: new Date() }),
      })
      .where(eq(schema.notionPageSyncStates.id, state.id));
  };

  const fromNow = (ms: number) => new Date(Date.now() + ms);

  /** How many languages are left to push, of each page this run works on. */
  const claimed = new Map<SyncState, number>();

  /** False while another push works on the page. */
  const claim = async (state: SyncState): Promise<boolean> => {
    const states = schema.notionPageSyncStates;
    const [current] = await db
      .update(states)
      .set({ pushClaimedUntil: fromNow(NOTION_PUSH_CLAIM_MS) })
      .where(
        and(
          eq(states.id, state.id),
          or(isNull(states.pushClaimedUntil), lt(states.pushClaimedUntil, new Date())),
        ),
      )
      .returning();
    if (!current) return false;
    // Another push may have made pages since this run started.
    Object.assign(state, current);
    Object.values(current.pushRecords).forEach(({ pageId }) => ownPageIds.add(pageId));
    claimed.set(state, 0);
    return true;
  };

  const release = async (state: SyncState) => {
    const finished = claimed.get(state) === 0;
    claimed.delete(state);
    await db
      .update(schema.notionPageSyncStates)
      .set({ pushClaimedUntil: null, ...(finished ? { lastPushRunAt: new Date() } : {}) })
      .where(eq(schema.notionPageSyncStates.id, state.id));
  };

  const finishLocale = (state: SyncState) => claimed.set(state, claimed.get(state)! - 1);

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
    await saveRecord(state, locale, {
      pageId: created.id,
      url: created.url,
      unfinishedUntil: fromNow(NOTION_PUSH_CLAIM_MS).toISOString(),
    });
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
    const decision = decideNotionPush({
      next: sent,
      live: hashNotionPage(live),
      lastEditedAt: target.lastEditedAt,
      record: known,
      overwriteRemoteChanges: notion.overwriteRemoteChanges,
    });
    if (decision.action === "skip") {
      record(state, source.title, locale, "skipped", decision.reason);
      return;
    }

    const url = target.url || known.url;
    const frame = hashNotionText(notionFrame(next.markdown));
    const writing = (ms: number) =>
      saveRecord(state, locale, {
        ...known,
        pageId: target.id,
        url,
        unfinishedUntil: fromNow(ms).toISOString(),
      });
    await writing(NOTION_PUSH_CLAIM_MS);
    try {
      const properties = [...next.properties, ...clearedColumns(known, next, target)];
      await client.updateProperties(target.id, textProperties(target, { title, properties }));
      result.filesLeftOut += await writeContent(
        client,
        target.id,
        live.markdown,
        next,
        known.frame === frame,
      );
      const written = await readNotionPageText(client, await readPage(target.id, dataSource));
      await saveRecord(state, locale, {
        pageId: target.id,
        url,
        sent,
        seen: hashNotionPage(written.text),
        frame,
        columns: next.properties.map(({ name }) => name),
      });
    } catch (error) {
      // Edits from now on are not ours.
      await writing(EDIT_TIME_MARGIN_MS);
      throw error;
    }
    record(state, source.title, locale, "translated");
  };

  // Those that no push went through for the longest time come first, so that all get their turn.
  const states = selectPushSyncStates(allStates, input.sourcePaths).toSorted(
    (a, b) => (a.lastPushRunAt?.getTime() ?? 0) - (b.lastPushRunAt?.getTime() ?? 0),
  );
  const stopAt = Date.now() + NOTION_RUN_BUDGET_MS;
  const outOfTime = () => {
    result.limited ||= Date.now() > stopAt;
    return result.limited;
  };
  // Making pages takes half of the time that is left at most, so that there is time to fill them.
  const halfOfTheTimeLeft = () => (Date.now() + stopAt) / 2;

  let batch: Array<{ work: Work; target: NotionPage }> = [];
  let fillAt = halfOfTheTimeLeft();
  const fillBatch = async () => {
    for (const { work, target } of batch) {
      if (outOfTime()) return;
      try {
        await write(work, target);
      } catch (error) {
        recordFailure(work.state, work.source.title, [work.locale], error);
      }
      finishLocale(work.state);
    }
    batch = [];
    fillAt = halfOfTheTimeLeft();
  };

  try {
    for (const state of states) {
      if (outOfTime()) break;
      if (!(await claim(state))) {
        targetLocales.forEach((locale) =>
          record(state, state.sourcePath, locale, "skipped", "push_in_progress"),
        );
        continue;
      }
      const works = await prepare(state);
      claimed.set(state, works.length);
      for (const work of works) {
        if (outOfTime()) break;
        try {
          batch.push({ work, target: await openTarget(work) });
        } catch (error) {
          recordFailure(state, work.source.title, [work.locale], error);
          finishLocale(state);
        }
        if (batch.length >= PAGES_PER_BATCH || Date.now() > fillAt) await fillBatch();
      }
      for (const [other, left] of claimed) {
        if (left === 0) await release(other);
      }
    }
    await fillBatch();
  } finally {
    for (const state of claimed.keys()) await release(state);
  }

  result.leftOutBlocks = [...leftOutBlocks].toSorted();
  return result;
}
