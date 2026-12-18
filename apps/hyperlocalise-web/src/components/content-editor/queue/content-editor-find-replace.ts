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
import type {
  CatReplaceApplyResponse,
  CatReplaceBody,
  CatReplaceFindIn,
  CatReplacePreviewResponse,
  CatReplaceSkipped,
} from "@/lib/go-svc/go-svc-cat-replace.types";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { advancedQueueTimeZoneParam } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

/**
 * Where a find and replace looks, always in the queue's locale: the open file, every file the
 * queue can show, or the queue as it is searched and filtered now.
 */
export type ContentEditorFindReplaceScope = "file" | "allFiles" | "filtered";

export type ContentEditorFindReplaceInput = {
  find: string;
  replace: string;
  findIn: CatReplaceFindIn;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
  scope: ContentEditorFindReplaceScope;
};

/** What the workspace gives the find and replace dialog. */
export type ContentEditorFindReplaceHandlers = {
  /** Scopes this queue offers, in the order the dialog lists them. */
  scopes: readonly ContentEditorFindReplaceScope[];
  preview: (input: ContentEditorFindReplaceInput) => Promise<CatReplacePreviewResponse>;
  apply: (
    input: ContentEditorFindReplaceInput,
    externalStringIds: string[],
  ) => Promise<CatReplaceApplyResponse>;
  /** Undoes a replace of several strings. */
  undo?: (operationId: string) => Promise<void>;
};

/** The queue the dialog opened over: its file scope, search and filters. */
export type ContentEditorFindReplaceQueueContext = {
  sourcePath: string;
  targetLocale: string;
  /** Comma-separated file paths an all-files queue is held to. */
  sourcePaths?: string | null;
  search?: string;
  queueFilter?: string;
  queueFilterQualifier?: string;
  /** The advanced filter, serialized as the queue sends it. */
  queueAdvanced?: string;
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

/**
 * The scopes a queue offers. An all-files queue has no single file. Someone here through a task
 * stays in the task's file, so they get no all-files scope.
 */
export function resolveContentEditorFindReplaceScopes(input: {
  sourcePath: string;
  taskScoped?: boolean;
}): ContentEditorFindReplaceScope[] {
  const scopes: ContentEditorFindReplaceScope[] = [];
  const allFilesQueue = isContentEditorAllFilesSourcePath(input.sourcePath);
  if (!allFilesQueue) {
    scopes.push("file");
  }
  if (!input.taskScoped) {
    scopes.push("allFiles");
  }
  scopes.push("filtered");
  return scopes;
}

/** The request body for a find in the chosen scope. */
export function buildContentEditorReplaceBody(
  input: ContentEditorFindReplaceInput,
  queue: ContentEditorFindReplaceQueueContext,
): CatReplaceBody {
  const options = {
    find: input.find,
    replace: input.replace,
    in: input.findIn,
    ...(input.matchCase ? { matchCase: true } : {}),
    ...(input.wholeWord ? { wholeWord: true } : {}),
    ...(input.regex ? { regex: true } : {}),
  };
  const sourcePaths = queue.sourcePaths?.trim();
  switch (input.scope) {
    case "file":
      return { sourcePath: queue.sourcePath, targetLocale: queue.targetLocale, ...options };
    case "allFiles":
      return {
        sourcePath: "*",
        targetLocale: queue.targetLocale,
        // An all-files queue held to some files stays held to them.
        ...(sourcePaths && isContentEditorAllFilesSourcePath(queue.sourcePath)
          ? { sourcePaths }
          : {}),
        ...options,
      };
    case "filtered": {
      const search = queue.search?.trim();
      const queueFilter = queue.queueFilter && queue.queueFilter !== "all" ? queue.queueFilter : "";
      return {
        sourcePath: queue.sourcePath,
        targetLocale: queue.targetLocale,
        ...(sourcePaths && isContentEditorAllFilesSourcePath(queue.sourcePath)
          ? { sourcePaths }
          : {}),
        ...(search ? { search } : {}),
        ...(queueFilter ? { queueFilter } : {}),
        ...(queueFilter && queue.queueFilterQualifier
          ? { queueFilterQualifier: queue.queueFilterQualifier }
          : {}),
        ...(queue.queueAdvanced ? { queueAdvanced: queue.queueAdvanced } : {}),
        ...advancedQueueTimeZoneParam(queue.queueAdvanced),
        ...options,
      };
    }
  }
}

/** The strings a Replace all writes: every match a replace would not leave alone. */
export function replaceableContentEditorMatchIds(preview: CatReplacePreviewResponse): string[] {
  if (!preview.canReplace) {
    return [];
  }
  return preview.matches
    .filter((match) => match.replacedText !== undefined && !match.skip)
    .map((match) => match.externalStringId);
}

export function countContentEditorReplaceSkipped(skipped: CatReplaceSkipped): number {
  return skipped.locked + skipped.hidden + skipped.approved + skipped.qa;
}
