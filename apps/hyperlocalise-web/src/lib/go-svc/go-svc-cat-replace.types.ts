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
import type { ProjectFileContentEditorTranslationResponse } from "@/api/routes/project/project.schema";

/** Where a find looks. Only target text is replaced. */
export type CatReplaceFindIn = "target" | "source";

/** Why a replace leaves a matching string alone. */
export type CatReplaceSkipReason = "locked" | "hidden" | "approved" | "qa" | "sourceReview";

/**
 * A find over one queue scope in one locale: a file, all files (`"*"`), or the queue as
 * filtered. The branch goes in the query string, as for every CAT call.
 */
export interface CatReplaceBody {
  sourcePath: string;
  targetLocale: string;
  /** Comma-separated file paths of an all-files queue. Omit when empty. */
  sourcePaths?: string;
  search?: string;
  queueFilter?: string;
  queueFilterQualifier?: string;
  /** The queue's advanced filter, as JSON. */
  queueAdvanced?: string;
  /** The IANA zone the advanced filter's days are counted in. UTC when left out. */
  timeZone?: string;
  find: string;
  replace: string;
  in?: CatReplaceFindIn;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
}

export interface CatReplaceApplyBody extends CatReplaceBody {
  /** The strings to replace in, from a preview. At most 1,000. */
  externalStringIds: string[];
}

export interface CatReplaceSkipped {
  locked: number;
  hidden: number;
  approved: number;
  qa: number;
  /** Strings whose source text waits for approval. */
  sourceReview: number;
}

export interface CatReplaceMatch {
  externalStringId: string;
  key: string;
  sourcePath: string;
  sourceText: string;
  targetText: string;
  /** The target text after the replace. Present when finding in target text. */
  replacedText?: string;
  matchCount: number;
  skip?: CatReplaceSkipReason;
}

export interface CatReplacePreviewResponse {
  /** Matching strings in queue order, at most 1,000. */
  matches: CatReplaceMatch[];
  stringCount: number;
  matchCount: number;
  replaceableCount: number;
  skipped: CatReplaceSkipped;
  /** False when finding in source text or when the person cannot edit this locale. */
  canReplace: boolean;
  /** More strings matched, or were in scope, than one find returns. */
  truncated: boolean;
}

export interface CatReplacedTranslation {
  externalStringId: string;
  sourcePath: string;
  translation: ProjectFileContentEditorTranslationResponse["translation"];
}

export interface CatReplaceApplyResponse {
  /** Undoes the whole replace. Present when the replace wrote under one operation. */
  operationId?: string;
  replacedCount: number;
  /** Named strings with nothing left to replace, or outside the scope. */
  unchangedCount: number;
  skipped: CatReplaceSkipped;
  translations: CatReplacedTranslation[];
}
