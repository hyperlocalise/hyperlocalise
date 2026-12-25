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
/** Where a find looks. Only target text is replaced. */
export type ContentEditorFindIn = "target" | "source";

/** Why a replace leaves a matching string alone. */
export type ContentEditorReplaceSkipReason =
  | "locked"
  | "hidden"
  | "approved"
  | "qa"
  | "sourceReview";

/** How many strings a replace leaves alone, for each reason. */
export type ContentEditorReplaceSkipped = Record<ContentEditorReplaceSkipReason, number>;

export type ContentEditorReplaceMatch = {
  externalStringId: string;
  key: string;
  sourcePath: string;
  sourceText: string;
  targetText: string;
  /** The target text after the replace. Present when finding in target text. */
  replacedText?: string;
  matchCount: number;
  skip?: ContentEditorReplaceSkipReason;
};

export type ContentEditorReplacePreview = {
  /** Matching strings in queue order. */
  matches: ContentEditorReplaceMatch[];
  stringCount: number;
  matchCount: number;
  replaceableCount: number;
  skipped: ContentEditorReplaceSkipped;
  /** False when finding in source text or when the person cannot edit this locale. */
  canReplace: boolean;
  /** More strings matched, or were in scope, than one find returns. */
  truncated: boolean;
};

export type ContentEditorReplaceResult = {
  /** Undoes the whole replace. Present when the replace wrote under one operation. */
  operationId?: string;
  replacedCount: number;
  skipped: ContentEditorReplaceSkipped;
};

/** Thrown by `preview` and `apply` when the regular expression to find is not valid. */
export class InvalidFindPatternError extends Error {
  constructor(options?: ErrorOptions) {
    super("The pattern to find is not a valid regular expression.", options);
    this.name = "InvalidFindPatternError";
  }
}

/**
 * Where a find and replace looks, always in the queue's locale: the open file, every file the
 * queue can show, or the queue as it is searched and filtered now.
 */
export type ContentEditorFindReplaceScope = "file" | "allFiles" | "filtered";

export type ContentEditorFindReplaceInput = {
  find: string;
  replace: string;
  findIn: ContentEditorFindIn;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  scope: ContentEditorFindReplaceScope;
};

/** What the workspace gives the find and replace dialog. */
export type ContentEditorFindReplaceHandlers = {
  /** Scopes this queue offers, in the order the dialog lists them. */
  scopes: readonly ContentEditorFindReplaceScope[];
  preview: (input: ContentEditorFindReplaceInput) => Promise<ContentEditorReplacePreview>;
  apply: (
    input: ContentEditorFindReplaceInput,
    externalStringIds: string[],
  ) => Promise<ContentEditorReplaceResult>;
  /** Undoes a replace of several strings. */
  undo?: (operationId: string) => Promise<void>;
};

export const defaultContentEditorFindReplaceInput: ContentEditorFindReplaceInput = {
  find: "",
  replace: "",
  findIn: "target",
  matchCase: false,
  wholeWord: false,
  regex: false,
  scope: "file",
};

/** The strings a Replace all writes: every match a replace would not leave alone. */
export function replaceableContentEditorMatchIds(preview: ContentEditorReplacePreview): string[] {
  if (!preview.canReplace) {
    return [];
  }
  return preview.matches
    .filter((match) => match.replacedText !== undefined && !match.skip)
    .map((match) => match.externalStringId);
}

export function countContentEditorReplaceSkipped(skipped: ContentEditorReplaceSkipped): number {
  return Object.values(skipped).reduce((sum, count) => sum + count, 0);
}
