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
import type { MemoryAlignResponse, MemoryAlignSegmentation } from "@/lib/memory/align-files";
import type { MemoryInterchangeFormat } from "@/lib/memory/interchange-formats";
import type {
  AssignableMemoryProject,
  GoSvcRecord,
  MemoryArchiveResult,
  MemoryDifferingText,
  MemoryDifferingTextsPage,
  MemoryOrphan,
  MemoryOrphanCount,
  MemoryOrphanReason,
  GoSvcRequestOptions,
  MemoryEntry,
  MemoryEntryDetail,
  MemoryEntryListQuery,
  MemoryEntryPage,
  MemoryEntryReplacePreview,
  MemoryEntryReplaceRequest,
  MemoryEntryReviewSummary,
  MemoryExportJob,
  MemoryExportQuery,
  MemoryImportCancelResponse,
  MemoryImportQueueRequest,
  MemoryImportQueueResponse,
  MemoryImportUploadSession,
  MemoryLibraryTotals,
  MemoryListQuery,
  MemorySource,
  MemorySourceTotals,
  MemoryInterchangeAttempt,
  MemoryInterchangeAttemptResponse,
  MemoryInterchangeDownloadUrl,
  MemoryAttachmentRole,
  MemoryProject,
  MemoryPromoteResult,
  MemorySaveProjectsBody,
  MemorySettings,
  ProjectMemoryAttachment,
  MemoryRecord,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type MemorySuggestions = {
  userId: string;
  projectId: string;
  targetLocale: string;
  /** With the source text, these tell one string from another. */
  key?: string;
  context?: string;
  sourceText: string;
  entryIds: string[];
};

export class GoSvcMemoryApi {
  readonly projects: GoSvcMemoryProjectsApi;
  readonly entries: GoSvcMemoryEntriesApi;
  readonly importAttempts: GoSvcMemoryImportAttemptsApi;

  constructor(private readonly request: GoSvcRequest) {
    this.projects = new GoSvcMemoryProjectsApi(request);
    this.entries = new GoSvcMemoryEntriesApi(request);
    this.importAttempts = new GoSvcMemoryImportAttemptsApi(request);
  }

  /**
   * Counts the entries the content editor listed for a string. Server-only: requires a client
   * created with service authentication, and the caller must check the person's access first.
   */
  countSuggestions(body: MemorySuggestions, options: GoSvcRequestOptions = {}): Promise<void> {
    return this.request.empty("/internal/memory/suggestions", {
      method: "POST",
      body,
      ...options,
    });
  }

  /** `sourceTotals` counts the matches of each source, whatever `source` asks for. */
  list(organizationSlug: string, query: MemoryListQuery = {}, options: GoSvcRequestOptions = {}) {
    return this.request.json<{
      memories: MemoryRecord[];
      total: number;
      sourceTotals?: MemorySourceTotals;
    }>(orgPath(organizationSlug, "translation-memories"), { query, ...options });
  }

  /** Sums up every memory the person can open, or only those of one source. */
  totals(
    organizationSlug: string,
    query: { source?: MemorySource } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ totals: MemoryLibraryTotals }>(
      orgPath(organizationSlug, "translation-memories", "totals"),
      { query, ...options },
    );
  }

  create(
    organizationSlug: string,
    body: {
      name: string;
      description?: string;
      sourceLocale?: string;
      targetLocales?: string[];
      /** Projects that use the memory from the start, read-only and after their other memories. */
      projectIds?: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ memory: MemoryRecord }>(
      orgPath(organizationSlug, "translation-memories"),
      { method: "POST", body, ...options },
    );
  }

  get(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ memory: MemoryRecord }>(
      orgPath(organizationSlug, "translation-memories", memoryId),
      options,
    );
  }

  update(
    organizationSlug: string,
    memoryId: string,
    body: {
      name?: string;
      description?: string;
      status?: "active" | "draft" | "archived";
      /** Refused with `memory_source_locale_fixed` once the memory has entries. */
      sourceLocale?: string;
      targetLocales?: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ memory: MemoryRecord }>(
      orgPath(organizationSlug, "translation-memories", memoryId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "translation-memories", memoryId), {
      method: "DELETE",
      ...options,
    });
  }

  getSettings(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ settings: MemorySettings }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "settings"),
      options,
    );
  }

  /** Changes the settings given and keeps the others. */
  updateSettings(
    organizationSlug: string,
    memoryId: string,
    body: Partial<MemorySettings>,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ settings: MemorySettings }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "settings"),
      { method: "PATCH", body, ...options },
    );
  }
}

export class GoSvcMemoryProjectsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ projects: MemoryProject[] }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "projects"),
      options,
    );
  }

  attach(
    organizationSlug: string,
    memoryId: string,
    /**
     * Fields omitted keep an existing attachment's setting; a new one is a read-only reference.
     * `role` and `writable` must agree when both are sent: only a working memory is writable.
     */
    body: {
      projectId: string;
      priority?: number;
      writable?: boolean;
      role?: MemoryAttachmentRole;
      autoPromote?: boolean;
      /** Points taken off the memory's match scores in this project, 0 to 50. */
      matchPenalty?: number;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: MemoryProject[] }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "projects"),
      { method: "POST", body, ...options },
    );
  }

  /** Attaches, changes, detaches and reorders in one save: either all of it applies or none. */
  save(
    organizationSlug: string,
    memoryId: string,
    body: MemorySaveProjectsBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: MemoryProject[] }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "projects"),
      { method: "PUT", body, ...options },
    );
  }

  /** The first projects by name that do not use the memory; `total` counts all that match. */
  listAssignable(
    organizationSlug: string,
    memoryId: string,
    query: { search?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ projects: AssignableMemoryProject[]; total: number }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "assignable-projects"),
      { query, ...options },
    );
  }

  /** The memories attached to one project, with their roles, in search order. */
  listForProject(organizationSlug: string, projectId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ attachments: ProjectMemoryAttachment[] }>(
      orgPath(organizationSlug, "projects", projectId, "translation-memories"),
      options,
    );
  }

  detach(
    organizationSlug: string,
    memoryId: string,
    projectId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "translation-memories", memoryId, "projects", projectId),
      { method: "DELETE", ...options },
    );
  }
}

/** "pending" sends entries back to draft. */
export type MemoryEntryBulkReviewStatus = "approved" | "rejected" | "pending";

const differingPath = (organizationSlug: string, memoryId: string, ...rest: string[]) =>
  orgPath(
    organizationSlug,
    "translation-memories",
    memoryId,
    "entries",
    "differing-translations",
    ...rest,
  );

export class GoSvcMemoryEntriesApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    memoryId: string,
    query: MemoryEntryListQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryEntryPage>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries"),
      {
        query,
        ...options,
      },
    );
  }

  create(
    organizationSlug: string,
    memoryId: string,
    body: {
      sourceLocale: string;
      targetLocale: string;
      sourceText: string;
      targetText: string;
      matchScore?: number;
      /** Approved when left out. */
      reviewStatus?: "approved" | "pending";
      /** The key of the string the entry belongs to. */
      key?: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ memoryEntry: MemoryEntry }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries"),
      { method: "POST", body, ...options },
    );
  }

  get(
    organizationSlug: string,
    memoryId: string,
    entryId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryEntryDetail>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", entryId),
      options,
    );
  }

  update(
    organizationSlug: string,
    memoryId: string,
    entryId: string,
    body: GoSvcRecord & { expectedVersion: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryEntryDetail>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", entryId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(
    organizationSlug: string,
    memoryId: string,
    entryId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", entryId),
      { method: "DELETE", ...options },
    );
  }

  /** Gives the entry the texts of an earlier version back, as a new version. */
  restore(
    organizationSlug: string,
    memoryId: string,
    entryId: string,
    body: { version: number; expectedVersion: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryEntryDetail>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", entryId, "restore"),
      { method: "POST", body, ...options },
    );
  }

  reviewSummary(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ reviewSummary: MemoryEntryReviewSummary }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "review-summary"),
      options,
    );
  }

  bulkReview(
    organizationSlug: string,
    memoryId: string,
    // Send entries to review those rows, or filters to review every entry that matches them.
    // With filters, limit reviews one batch and hasMore says whether more match.
    body:
      | { entries: { id: string; version: number }[]; reviewStatus: MemoryEntryBulkReviewStatus }
      | {
          filters: Record<string, string>;
          limit?: number;
          reviewStatus: MemoryEntryBulkReviewStatus;
        },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ bulkReview: { updated: number; hasMore?: boolean } }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "bulk-review"),
      { method: "POST", body, ...options },
    );
  }

  /** How many entries have a source text that no project has any more. */
  orphanCounts(organizationSlug: string, memoryId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ counts: MemoryOrphanCount[] }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "orphans"),
      options,
    );
  }

  /** Those entries, for one reason. The filter `orphan` deletes and exports the same ones. */
  orphans(
    organizationSlug: string,
    memoryId: string,
    query: { reason: MemoryOrphanReason; targetLocale?: string; cursor?: string; limit?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ orphans: MemoryOrphan[]; nextCursor: string | null }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "orphans"),
      { query, ...options },
    );
  }

  /** The texts that have more than one translation in a language. */
  differingTexts(
    organizationSlug: string,
    memoryId: string,
    query: { targetLocale?: string; cursor?: string; limit?: number } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryDifferingTextsPage>(differingPath(organizationSlug, memoryId), {
      query,
      ...options,
    });
  }

  /** Archives the entries with another translation. Without an entry to keep, all are kept. */
  decideDiffering(
    organizationSlug: string,
    memoryId: string,
    body: { id: string; revision: string; keepEntryId: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ archive: MemoryArchiveResult }>(
      differingPath(organizationSlug, memoryId, "decide"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Archives the drafts that differ from the only approved translation of their text. While
   * `hasMore` comes back, send it again with the `archivedAt`.
   */
  archiveDifferingDrafts(
    organizationSlug: string,
    memoryId: string,
    body: { targetLocale?: string; archivedAt?: string } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ archive: MemoryArchiveResult }>(
      differingPath(organizationSlug, memoryId, "archive-drafts"),
      { method: "POST", body, ...options },
    );
  }

  /**
   * Takes a decision back, or with only a time the drafts that were archived together. While
   * `hasMore` comes back, send it again.
   */
  undoDiffering(
    organizationSlug: string,
    memoryId: string,
    body: { id?: string; archivedAt?: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      undo: { restored: number; text: MemoryDifferingText | null; hasMore: boolean };
    }>(differingPath(organizationSlug, memoryId, "undo"), { method: "POST", body, ...options });
  }

  bulkDelete(
    organizationSlug: string,
    memoryId: string,
    // Send entryIds to delete those rows, or filters to delete every entry that matches them.
    // With filters, limit deletes one batch and hasMore says whether more match.
    body: { entryIds: string[] } | { filters: Record<string, string>; limit?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ bulkDelete: { deleted: number; hasMore?: boolean } }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "bulk-delete"),
      { method: "POST", body, ...options },
    );
  }

  /** What a find and replace would change. It writes nothing. */
  previewReplace(
    organizationSlug: string,
    memoryId: string,
    body: MemoryEntryReplaceRequest,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ replacePreview: MemoryEntryReplacePreview }>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "replace", "preview"),
      { method: "POST", body, ...options },
    );
  }

  /** Replaces in one batch of entries. Send each batch's nextCursor with the next one. */
  replace(
    organizationSlug: string,
    memoryId: string,
    body: MemoryEntryReplaceRequest & { asOf: string; cursor?: string; limit?: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      replace: { updated: number; skipped: number; nextCursor: string | null };
    }>(orgPath(organizationSlug, "translation-memories", memoryId, "entries", "replace"), {
      method: "POST",
      body,
      ...options,
    });
  }

  import(
    organizationSlug: string,
    memoryId: string,
    body: GoSvcRecord & { format: "csv" | "tmx"; content: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<GoSvcRecord>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "import"),
      { method: "POST", body, ...options },
    );
  }

  /** Pairs the texts of a source file and its translation. It saves nothing. */
  align(
    organizationSlug: string,
    memoryId: string,
    input: {
      source: File;
      target: File;
      sourceLocale: string;
      targetLocale: string;
      segmentation: MemoryAlignSegmentation;
    },
    options: GoSvcRequestOptions = {},
  ) {
    const form = new FormData();
    form.set("sourceLocale", input.sourceLocale);
    form.set("targetLocale", input.targetLocale);
    form.set("segmentation", input.segmentation);
    form.set("source", input.source, input.source.name);
    form.set("target", input.target, input.target.name);
    return this.request.json<MemoryAlignResponse>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "align"),
      { method: "POST", body: form, ...options },
    );
  }

  createImportUpload(
    organizationSlug: string,
    memoryId: string,
    body: {
      format: MemoryInterchangeFormat;
      sourceFilename?: string;
      contentType?: string;
      /** Exact size of the upload; the signed PUT accepts nothing else. */
      byteSize: number;
      /** The memory was made for this import, so cancelling may delete it while it is empty. */
      newMemory?: boolean;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryImportUploadSession>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "import", "uploads"),
      { method: "POST", body, ...options },
    );
  }

  queueImport(
    organizationSlug: string,
    memoryId: string,
    body: MemoryImportQueueRequest,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryImportQueueResponse>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "import"),
      { method: "POST", body, ...options },
    );
  }

  cancelImport(
    organizationSlug: string,
    memoryId: string,
    body: { attemptId: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryImportCancelResponse>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "import"),
      { method: "POST", body: { ...body, mode: "cancel" }, ...options },
    );
  }

  export(
    organizationSlug: string,
    memoryId: string,
    // Synchronous exports hold CSV or TMX. createExport also takes XLSX, XLIFF and metadata.
    query: Omit<MemoryExportQuery, "format" | "metadata"> & { format?: "csv" | "tmx" } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "export"),
      { query, ...options },
    );
  }

  createExport(
    organizationSlug: string,
    memoryId: string,
    query: MemoryExportQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryExportJob>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "export"),
      { method: "POST", query, ...options },
    );
  }

  /** Exports chosen entries, or every entry that matches the filters, whatever their status. */
  createSelectionExport(
    organizationSlug: string,
    memoryId: string,
    body: { entryIds: string[] } | { filters: Record<string, string> },
    query: Pick<MemoryExportQuery, "format" | "metadata"> = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryExportJob>(
      orgPath(organizationSlug, "translation-memories", memoryId, "entries", "export", "selection"),
      { method: "POST", query, body, ...options },
    );
  }

  promoteFromProject(
    organizationSlug: string,
    memoryId: string,
    body: {
      projectId: string;
      /** Defaults to the project's source locale. */
      sourceLocale?: string;
      targetLocale?: string;
      sourcePath?: string;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryPromoteResult>(
      orgPath(
        organizationSlug,
        "translation-memories",
        memoryId,
        "entries",
        "promote-from-project",
      ),
      { method: "POST", body, ...options },
    );
  }
}

export class GoSvcMemoryImportAttemptsApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    memoryId: string,
    query: { cursor?: string; limit?: number } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      memoryImportAttempts: MemoryInterchangeAttempt[];
      nextCursor: string | null;
      total: number;
      pagination: { limit: number; returned: number; hasMore: boolean };
    }>(orgPath(organizationSlug, "translation-memories", memoryId, "import-attempts"), {
      query,
      ...options,
    });
  }

  get(
    organizationSlug: string,
    memoryId: string,
    attemptId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<MemoryInterchangeAttemptResponse>(
      orgPath(organizationSlug, "translation-memories", memoryId, "import-attempts", attemptId),
      options,
    );
  }

  downloadUrl(
    organizationSlug: string,
    memoryId: string,
    attemptId: string,
    options: GoSvcRequestOptions = {},
    /** `skipped` asks for the units an import left out. */
    query: { report?: "skipped" } = {},
  ) {
    return this.request.json<MemoryInterchangeDownloadUrl>(
      orgPath(
        organizationSlug,
        "translation-memories",
        memoryId,
        "import-attempts",
        attemptId,
        "download",
      ),
      { query, ...options },
    );
  }

  report(
    organizationSlug: string,
    memoryId: string,
    attemptId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.download(
      orgPath(
        organizationSlug,
        "translation-memories",
        memoryId,
        "import-attempts",
        attemptId,
        "report",
      ),
      options,
    );
  }
}
