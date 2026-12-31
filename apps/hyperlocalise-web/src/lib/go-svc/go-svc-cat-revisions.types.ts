/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { ActivityHistoryLimit } from "@/lib/activity-log/activity-history-limit";
import type { ProjectFileContentEditorTranslationResponse } from "@/api/routes/project/project.schema";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";

export type CatRevisionActorKind = "user" | "agent" | "api_key" | "system";

export type CatRevisionProvenance = "manual" | "translation_job" | "import" | "agent";

/** One saved version of a translation, newest first. */
export interface CatSegmentRevision {
  id: string;
  text: string;
  status: string;
  provenance: CatRevisionProvenance;
  /** Whether a machine or a person wrote this version's text. */
  origin: TranslationOrigin;
  sourceJobId: string | null;
  operationId: string | null;
  restoredFromRevisionId: string | null;
  /** True for the version the translation holds now. */
  isCurrent: boolean;
  createdAt: string;
  actor: {
    kind: CatRevisionActorKind;
    displayName: string;
    userId: string | null;
  };
}

export interface CatSegmentRevisionsQuery {
  sourcePath: string;
  targetLocale: string;
  limit?: number;
  cursor?: string;
}

export interface CatSegmentRevisionsResponse extends ActivityHistoryLimit {
  revisions: CatSegmentRevision[];
  nextCursor: string | null;
}

export interface CatRestoreRevisionBody {
  sourcePath: string;
  targetLocale: string;
  /** The version the editor shows as current; go-svc rejects the restore when it is stale. */
  expectedCurrentRevisionId?: string;
}

export interface CatRestoreRevisionResponse {
  translation: ProjectFileContentEditorTranslationResponse["translation"];
  revisionId: string;
}

export interface CatUndoOperationResponse {
  operationId: string;
  restoredCount: number;
  skippedChangedCount: number;
  skippedLockedCount: number;
  /** Strings whose source text waits for approval. */
  skippedSourceReviewCount: number;
  /** The first 50 translations left alone. Missing from an older server. */
  skippedStrings?: {
    externalStringId: string;
    key: string;
    sourceText: string;
    targetLocale: string;
    reason: "changed" | "locked" | "source_review";
  }[];
}

/** What an operation wrote, and what an undo would still put back. Only for managers. */
export interface CatOperationResponse {
  operationId: string;
  translationCount: number;
  undoableCount: number;
  /** It wrote more than can be undone at once. The counts then stop at that many. */
  tooLarge: boolean;
}
