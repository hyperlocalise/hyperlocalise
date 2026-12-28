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

import { ContentfulManagementClient, type ContentfulClientError } from "@/lib/contentful/client";
import { loadContentfulConnectionWithToken } from "@/lib/contentful/contentful-connection-access";
import {
  resolveContentfulLocaleKey,
  resolveContentfulTargetLocales,
} from "@/lib/contentful/contentful-locale";
import {
  contentfulEntryFile,
  contentfulEntrySlug,
  hasContentfulText,
  hashContentfulValue,
  matchContentfulTranslation,
  readContentfulEntryText,
  writeContentfulFieldText,
  type ContentfulFieldText,
} from "@/lib/contentful/entry-text";
import type {
  ContentfulConnectionFieldConfig,
  ContentfulContentType,
  ContentfulDraftTranslation,
  ContentfulEntry,
} from "@/lib/contentful/types";
import { db, schema } from "@/lib/database/client";
import { normalizeSourcePath } from "@/lib/file-storage/records";
import {
  findUnchangedRepositorySourceFile,
  storeRepositorySourceFile,
} from "@/lib/file-storage/upload-repository-source-files";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { hideKeysMissingFromSync } from "@/lib/projects/files/hide-keys-missing-from-sync";
import { SYNC_REPORT_KEY_LIMIT } from "@/lib/projects/files/source-file-sync-report";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { serializeErrorForLog } from "@/lib/serialize-error-for-log";
import { tagSyncChanges } from "@/lib/sync/sync-changes";
import { dispatchSourceBatchWhenSyncStored } from "@/lib/visual-workflows/dispatch/source-batch";
import type { TranslationFileImportQueue } from "@/lib/workflow/types";
import { createTranslationFileImportQueue } from "@/workflows/adapters";

import {
  CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
  type ContentSyncConfig,
} from "./content-sync-types";
import { loadFileKeys } from "./deliver-gitlab-translations";
import type { ContentSyncError } from "./execute-github-content-sync";
import {
  importExistingRepositoryTranslations,
  type ExistingTranslationsSummary,
} from "./import-existing-repository-translations";
import {
  loadSyncReports,
  markSyncReportsShown,
  waitForIngest,
  type ContentSyncFileReport,
  type SyncedVersion,
} from "./synced-source-files";

const logger = createLogger("content-sync-contentful");

/** Entries stored and read at once. Each one new to the project is parsed in a sandbox. */
const ENTRY_CONCURRENCY = 8;
/**
 * A run may last 15 minutes. Past these it starts nothing new and leaves the rest for the next run,
 * so a large space comes in over several.
 */
const PULL_BUDGET_MS = 6 * 60_000;
const RUN_BUDGET_MS = 10 * 60_000;

export type ContentfulContentSyncSummary = {
  pulled: {
    uploaded: number;
    skipped: number;
    /** Entries that couldn't be stored or read; tried again next run. */
    failed: number;
    /** Entries this run had no time for. */
    remaining: number;
    existingTranslations?: ExistingTranslationsSummary;
    files: ContentSyncFileReport[];
  };
  pushed: {
    /** Entries that got translations, as a draft. */
    written: number;
    /** Translated fields that wait until every string in them is approved. */
    heldBack: number;
    /** Translated fields left alone because someone changed them in Contentful. */
    kept: number;
    /** Translated fields whose tags don't match the source, so they can't be written. */
    unreadable: number;
    /** Entries that changed in Contentful during the run, or that it had no time for. */
    remaining: number;
    /** Languages of the project that the space doesn't have. */
    missingLocales: string[];
    error?: { code: string; message: string };
  };
};

type SyncEntry = typeof schema.projectContentSyncEntries.$inferSelect;

type PlannedEntry = {
  entry: ContentfulEntry;
  fields: ContentfulFieldText[];
  sourcePath: string;
  known: SyncEntry["knownTranslations"];
};

/** A project language with the space's own code for it. */
type Target = { projectLocale: string; spaceLocale: string };

export type ContentfulContentSyncInput = {
  organizationId: string;
  projectId: string;
  syncId: string;
  runId: string;
  syncConfig: ContentSyncConfig;
  /** Tests inject these. */
  client?: ContentfulManagementClient;
  importQueue?: TranslationFileImportQueue;
};

function requestError(error: ContentfulClientError): ContentSyncError {
  if (error.status === 401 || error.status === 403) {
    return {
      code: "content_sync_connection_required",
      message: "Contentful refused the connection's token. Check the connection in Integrations.",
    };
  }
  return error.status === 404
    ? {
        code: "content_sync_connection_required",
        message:
          "The Contentful space or environment was not found. Check the connection in Integrations.",
      }
    : {
        code: "content_sync_provider_failed",
        message: `Contentful couldn't be read: ${error.message}`,
      };
}

/**
 * Brings the published entries of the sync's content types into the project, one file for each, then
 * sends approved translations back into the entries as drafts. It never publishes, and never
 * replaces a translation that someone wrote or changed in Contentful.
 */
export async function executeContentfulContentSync(
  input: ContentfulContentSyncInput,
): Promise<Result<ContentfulContentSyncSummary, ContentSyncError>> {
  const startedAt = Date.now();
  const scope = { organizationId: input.organizationId, projectId: input.projectId };
  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  if (!project) {
    return err({ code: "project_not_found", message: "Choose a project in this organization." });
  }
  const projectSourceLocale = project.sourceLocale?.trim();
  if (!projectSourceLocale) {
    return err({
      code: "content_sync_source_locale_required",
      message: "Set the project's source language before syncing.",
    });
  }

  const loaded = await loadContentfulConnectionWithToken({
    organizationId: input.organizationId,
    connectionId: input.syncConfig.connectionId,
  });
  if (!loaded?.connection.enabled) {
    return err({
      code: "content_sync_connection_required",
      message: loaded
        ? "The Contentful connection this sync uses is turned off in Integrations."
        : "The Contentful connection this sync uses was removed in Integrations. Choose another one.",
    });
  }
  const { connection } = loaded;
  const client =
    input.client ??
    new ContentfulManagementClient({
      accessToken: loaded.token,
      spaceId: connection.spaceId,
      environmentId: connection.environmentId,
    });

  const locales = await client.listLocales();
  if (isErr(locales)) {
    return err(requestError(locales.error));
  }
  const spaceLocales = locales.value.map(({ code }) => code);
  const defaultLocale = locales.value.find((locale) => locale.default)?.code ?? null;
  const sourceLocale = resolveContentfulLocaleKey(projectSourceLocale, spaceLocales, {
    defaultLocale,
  });
  if (!sourceLocale) {
    return err({
      code: "content_sync_source_locale_required",
      message: `The Contentful space has no locale for the project's source language, ${projectSourceLocale}.`,
    });
  }
  const resolvedTargets = resolveContentfulTargetLocales({
    preferredLocales: Array.isArray(project.targetLocales) ? project.targetLocales : [],
    spaceLocaleCodes: spaceLocales,
    sourceLocale,
  });
  const targets: Target[] = [...resolvedTargets.localeByTarget].map(
    ([projectLocale, spaceLocale]) => ({ projectLocale, spaceLocale }),
  );

  const found: { entry: ContentfulEntry; contentType: ContentfulContentType }[] = [];
  for (const contentTypeId of input.syncConfig.contentTypeIds ?? []) {
    const contentType = await client.getContentType(contentTypeId);
    if (isErr(contentType)) {
      return err(
        contentType.error.status === 404
          ? {
              code: "content_sync_content_type_missing",
              message: `Contentful no longer has the content type ${contentTypeId}. Take it out of this sync.`,
            }
          : requestError(contentType.error),
      );
    }
    const entries = await client.listPublishedEntries({ contentTypeId });
    if (isErr(entries)) {
      // Nothing is hidden for a list that couldn't be read to the end.
      return err(requestError(entries.error));
    }
    found.push(...entries.value.map((entry) => ({ entry, contentType: contentType.value })));
  }

  const synced = await db
    .select()
    .from(schema.projectContentSyncEntries)
    .where(eq(schema.projectContentSyncEntries.syncId, input.syncId));
  const planned = planEntries({
    found,
    synced,
    projectFolder: input.syncConfig.projectFolder,
    sourceLocale,
    defaultLocale,
    fieldConfig: connection.fieldConfig as ContentfulConnectionFieldConfig,
  });

  const pulled = { uploaded: 0, skipped: 0, failed: 0, remaining: 0 };
  const inProject: PlannedEntry[] = [];
  const versions: SyncedVersion[] = [];
  await mapWithConcurrency(planned, ENTRY_CONCURRENCY, async (item) => {
    if (Date.now() - startedAt > PULL_BUDGET_MS) {
      pulled.remaining += 1;
      return;
    }
    const version = await storeEntry({
      ...scope,
      runId: input.runId,
      syncId: input.syncId,
      item,
    }).catch((error: unknown) => {
      logger.error(
        { ...scope, entryId: item.entry.sys.id, err: serializeErrorForLog(error) },
        "contentful content sync could not import an entry",
      );
      return null;
    });
    if (!version) {
      pulled.failed += 1;
      return;
    }
    pulled[version.unchanged ? "skipped" : "uploaded"] += 1;
    versions.push(version);
    inProject.push(item);
  });
  // Every file this run stored has been read or has failed, so the workflows that run once per
  // sync start here, with the files that were read.
  await dispatchSourceBatchWhenSyncStored({ ...scope, runId: input.runId, waitTimeoutMs: 0 });
  if (pulled.failed > 0 && inProject.length === 0) {
    return err({
      code: "content_sync_pull_failed",
      message: "None of the entries could be imported. Check their files in Files.",
    });
  }

  const plannedIds = new Set(planned.map(({ entry }) => entry.sys.id));
  const reports = await loadSyncReports(versions, new Map());
  const files = [
    ...reports.map(({ versionId: _versionId, ...report }) => report),
    ...(await hideEntries(
      scope,
      synced.filter(({ entryId }) => !plannedIds.has(entryId)).map(({ sourcePath }) => sourcePath),
    )),
  ];

  const existingTranslations = input.syncConfig.importExistingTranslations
    ? await importExistingTranslations({
        ...scope,
        syncId: input.syncId,
        items: inProject,
        targets,
        status: input.syncConfig.existingTranslationStatus ?? "needs_review",
        importQueue: input.importQueue ?? createTranslationFileImportQueue(),
      })
    : undefined;

  const pushed = await deliverTranslations({
    ...scope,
    syncId: input.syncId,
    client,
    items: inProject,
    targets,
    deadline: startedAt + RUN_BUDGET_MS,
  }).catch((error: unknown) => {
    // The pull above has landed, so a failed delivery is reported on the run, not thrown.
    logger.error({ ...scope, err: serializeErrorForLog(error) }, "contentful delivery failed");
    return {
      ...NOTHING_PUSHED,
      error: {
        code: "content_sync_push_failed",
        message: "Sending the translations stopped unexpectedly. Run the sync again.",
      },
    };
  });

  logger.info({ ...scope, syncId: input.syncId, pulled, pushed }, "contentful content sync done");
  await markSyncReportsShown(
    reports.map((report) => report.versionId),
    input.runId,
  );
  return ok({
    pulled: { ...pulled, ...(existingTranslations ? { existingTranslations } : {}), files },
    pushed: { ...pushed, missingLocales: resolvedTargets.skipped },
  });
}

/** Reads what there is to translate in each entry and gives it a file. */
function planEntries(input: {
  found: { entry: ContentfulEntry; contentType: ContentfulContentType }[];
  synced: SyncEntry[];
  projectFolder: string;
  sourceLocale: string;
  defaultLocale: string | null;
  fieldConfig: ContentfulConnectionFieldConfig;
}): PlannedEntry[] {
  const syncedById = new Map(input.synced.map((row) => [row.entryId, row]));
  const paths = new Set(input.synced.map(({ sourcePath }) => sourcePath));
  return input.found.flatMap(({ entry, contentType }) => {
    const fields = readContentfulEntryText({ ...input, entry, contentType });
    if (fields.length === 0) {
      return [];
    }
    const row = syncedById.get(entry.sys.id);
    if (row) {
      return [{ entry, fields, sourcePath: row.sourcePath, known: row.knownTranslations }];
    }
    const title = contentType.displayField
      ? entry.fields[contentType.displayField]?.[input.sourceLocale]
      : undefined;
    const pathOf = (name: string) =>
      normalizeSourcePath(`${input.projectFolder}/${contentType.sys.id}/${name}.json`);
    const slug = contentfulEntrySlug(title);
    let sourcePath = pathOf(slug || entry.sys.id);
    if (paths.has(sourcePath)) {
      sourcePath = pathOf(`${slug}-${entry.sys.id}`);
    }
    paths.add(sourcePath);
    return [{ entry, fields, sourcePath, known: {} }];
  });
}

/** Stores an entry's file unless it is unchanged, and waits until its strings are in the project. */
async function storeEntry(input: {
  organizationId: string;
  projectId: string;
  syncId: string;
  runId: string;
  item: PlannedEntry;
}): Promise<SyncedVersion | null> {
  const { organizationId, projectId, item } = input;
  const content = contentfulEntryFile(item.fields);
  // Contentful has no id for an entry's text alone: its version also counts translations.
  const contentId = hashContentfulValue(content.toString("utf8"));
  const file = {
    organizationId,
    projectId,
    sourcePath: item.sourcePath,
    contentId,
    uploadSurface: CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
  };
  const unchanged = await findUnchangedRepositorySourceFile({ ...file, withContent: false });
  const stored =
    unchanged?.result ??
    (await storeRepositorySourceFile({
      ...file,
      content,
      commitSha: null,
      workflowRunId: input.runId,
    }));
  if (stored.outcome === "failed" || !stored.sourceFileVersionId) {
    return null;
  }
  // Saved before the file is read, so an entry whose file fails keeps its path.
  await db
    .insert(schema.projectContentSyncEntries)
    .values({
      syncId: input.syncId,
      organizationId,
      projectId,
      entryId: item.entry.sys.id,
      sourcePath: item.sourcePath,
    })
    .onConflictDoNothing();
  const version: SyncedVersion = {
    path: item.sourcePath,
    sourceFileVersionId: stored.sourceFileVersionId,
    ...(stored.outcome === "skipped" && stored.storedFileId
      ? { unchanged: { storedFileId: stored.storedFileId } }
      : {}),
  };
  const outcome = await waitForIngest({ organizationId, projectId }, version);
  return outcome === "ingested" || outcome === "skipped" ? version : null;
}

/** Hides the strings of entries that Contentful no longer publishes. They show again on return. */
async function hideEntries(
  scope: { organizationId: string; projectId: string },
  sourcePaths: string[],
): Promise<ContentSyncFileReport[]> {
  if (sourcePaths.length === 0) {
    return [];
  }
  const files = schema.repositorySourceFiles;
  const rows = await db
    .select({ id: files.id, sourcePath: files.sourcePath })
    .from(files)
    .where(
      and(
        eq(files.organizationId, scope.organizationId),
        eq(files.projectId, scope.projectId),
        eq(files.branchName, DEFAULT_PROJECT_BRANCH_NAME),
        inArray(files.sourcePath, sourcePaths),
      ),
    );
  const reports: ContentSyncFileReport[] = [];
  for (const file of rows) {
    const missingKeys = await db.transaction(async (tx) => {
      await tagSyncChanges(tx, { actor: { actorKind: "system" } });
      return hideKeysMissingFromSync(tx, { ...scope, repositorySourceFileId: file.id });
    });
    if (missingKeys.length > 0) {
      reports.push({
        path: file.sourcePath,
        clashes: [],
        missingKeys: missingKeys.slice(0, SYNC_REPORT_KEY_LIMIT),
        ...(missingKeys.length > SYNC_REPORT_KEY_LIMIT
          ? { missingKeyCount: missingKeys.length }
          : {}),
      });
    }
  }
  return reports;
}

/** Remembers translations the sync imported or sent, so later runs know they are not an edit. */
async function rememberTranslations(
  syncId: string,
  item: PlannedEntry,
  translations: ContentfulDraftTranslation[],
) {
  if (translations.length === 0) {
    return;
  }
  const known = { ...item.known };
  for (const { fieldId, locale, value } of translations) {
    known[locale] = { ...known[locale], [fieldId]: hashContentfulValue(value) };
  }
  item.known = known;
  const entries = schema.projectContentSyncEntries;
  await db
    .update(entries)
    .set({ knownTranslations: known })
    .where(and(eq(entries.syncId, syncId), eq(entries.entryId, item.entry.sys.id)));
}

/** Imports what the entries already have in other languages, while the project has none of it. */
async function importExistingTranslations(input: {
  organizationId: string;
  projectId: string;
  syncId: string;
  items: PlannedEntry[];
  targets: Target[];
  status: "needs_review" | "approved";
  importQueue: TranslationFileImportQueue;
}): Promise<ExistingTranslationsSummary> {
  const summary: ExistingTranslationsSummary = { queued: 0, skipped: 0, failed: 0 };
  await mapWithConcurrency(input.items, ENTRY_CONCURRENCY, async (item) => {
    for (const { projectLocale, spaceLocale } of input.targets) {
      const strings: Record<string, string> = {};
      const imported: ContentfulDraftTranslation[] = [];
      for (const field of item.fields) {
        const value = item.entry.fields[field.fieldId]?.[spaceLocale];
        const matched = hasContentfulText(value) ? matchContentfulTranslation(field, value) : null;
        if (matched && !item.known[spaceLocale]?.[field.fieldId]) {
          Object.assign(strings, matched);
          imported.push({ fieldId: field.fieldId, locale: spaceLocale, value });
        }
      }
      if (imported.length === 0) {
        continue;
      }
      const result = await importExistingRepositoryTranslations({
        organizationId: input.organizationId,
        projectId: input.projectId,
        reader: {
          readFile: async () => ok(Buffer.from(`${JSON.stringify(strings, null, 2)}\n`, "utf8")),
        },
        commitSha: "",
        files: [
          { repositoryPath: item.sourcePath, sourcePath: item.sourcePath, locale: projectLocale },
        ],
        status: input.status,
        uploadSurface: CONTENTFUL_CONTENT_SYNC_UPLOAD_SURFACE,
        importQueue: input.importQueue,
      });
      summary.queued += result.queued;
      summary.skipped += result.skipped;
      summary.failed += result.failed;
      if (result.queued > 0) {
        await rememberTranslations(input.syncId, item, imported);
      }
    }
  });
  return summary;
}

const NOTHING_PUSHED = { written: 0, heldBack: 0, kept: 0, unreadable: 0, remaining: 0 };

function localeKey(locale: string) {
  return locale.toLowerCase().replaceAll("_", "-");
}

/** The files and languages with an approved translation, so the others aren't read one by one. */
async function loadApprovedFileLocales(projectId: string): Promise<Set<string>> {
  const translations = schema.projectTranslations;
  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const rows = await db
    .selectDistinct({ sourcePath: files.sourcePath, locale: translations.targetLocale })
    .from(translations)
    .innerJoin(keys, eq(keys.id, translations.translationKeyId))
    .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(
      and(
        eq(translations.projectId, projectId),
        eq(translations.status, "approved"),
        eq(files.branchName, DEFAULT_PROJECT_BRANCH_NAME),
      ),
    );
  return new Set(rows.map(({ sourcePath, locale }) => `${localeKey(locale)}:${sourcePath}`));
}

async function deliverTranslations(input: {
  organizationId: string;
  projectId: string;
  syncId: string;
  client: ContentfulManagementClient;
  items: PlannedEntry[];
  targets: Target[];
  deadline: number;
}): Promise<Omit<ContentfulContentSyncSummary["pushed"], "missingLocales">> {
  const pushed = { ...NOTHING_PUSHED };
  let error: ContentSyncError | undefined;
  let isRefused = false;
  const approvedFileLocales = await loadApprovedFileLocales(input.projectId);

  await mapWithConcurrency(input.items, ENTRY_CONCURRENCY, async (item) => {
    const targets = input.targets.filter(({ projectLocale }) =>
      approvedFileLocales.has(`${localeKey(projectLocale)}:${item.sourcePath}`),
    );
    if (targets.length === 0) {
      return;
    }
    if (isRefused || Date.now() > input.deadline) {
      pushed.remaining += 1;
      return;
    }
    const scope = { organizationId: input.organizationId, projectId: input.projectId };
    const keys = await loadFileKeys(scope, item.sourcePath);
    const changes: ContentfulDraftTranslation[] = [];
    const same: ContentfulDraftTranslation[] = [];
    for (const { projectLocale, spaceLocale } of targets) {
      const { prefilled } = await loadProjectTranslationsAsPrefilledEntries({
        ...scope,
        sourcePath: item.sourcePath,
        targetLocale: projectLocale,
        readyTranslationsOnly: true,
        approvedTranslationsOnly: true,
      });
      for (const field of item.fields) {
        // A string hidden by hand is not text to translate, so it goes out as the source has it.
        const wanted = field.segments.filter(({ key }) => !keys.hidden.has(key));
        const approved = wanted.filter(({ key }) => prefilled[key] !== undefined);
        if (approved.length === 0) {
          continue;
        }
        const current = item.entry.fields[field.fieldId]?.[spaceLocale];
        const currentHash = hashContentfulValue(current);
        const isKept =
          hasContentfulText(current) && item.known[spaceLocale]?.[field.fieldId] !== currentHash;
        if (approved.length < wanted.length) {
          pushed.heldBack += 1;
          continue;
        }
        const value = writeContentfulFieldText(field, ({ key, text }) =>
          keys.hidden.has(key) ? text : (prefilled[key] ?? text),
        );
        const change = { fieldId: field.fieldId, locale: spaceLocale, value };
        if (value === null) {
          pushed.unreadable += 1;
        } else if (hashContentfulValue(value) === currentHash) {
          if (isKept) same.push(change);
        } else if (isKept) {
          pushed.kept += 1;
        } else {
          changes.push(change);
        }
      }
    }
    if (changes.length > 0) {
      const updated = await input.client.updateEntryDraft({
        entry: item.entry,
        translations: changes,
        // A retry would write over what someone saved since the entry was read.
        maxVersionConflictRetries: 0,
      });
      if (!isErr(updated)) {
        pushed.written += 1;
        // Remembers what Contentful saved, which can differ from what was sent.
        const saved = changes.map((change) => ({
          ...change,
          value: updated.value.fields[change.fieldId]?.[change.locale] ?? change.value,
        }));
        await rememberTranslations(input.syncId, item, [...same, ...saved]);
        return;
      }
      if (updated.error.status === 409) {
        pushed.remaining += 1;
      } else {
        const { status, message } = updated.error;
        // Contentful can refuse one entry for its content. Anything else would refuse them all.
        isRefused ||= status !== 422 && status !== 404;
        error ??= {
          code: "content_sync_push_failed",
          message:
            status === 401 || status === 403
              ? "Contentful doesn't let the connection's token change entries. Check the connection in Integrations."
              : message,
        };
      }
    }
    await rememberTranslations(input.syncId, item, same);
  });
  return { ...pushed, ...(error ? { error } : {}) };
}
