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
import type { CatReplaceBody } from "@/lib/go-svc/go-svc-cat-replace.types";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import {
  InvalidFindPatternError,
  type ContentEditorFindReplaceInput,
  type ContentEditorFindReplaceScope,
} from "@/packages/content-editor/replacing-text/find-replace";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";
import { advancedQueueTimeZoneParam } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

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

/** Says so when go-svc refused the find because its regular expression is not valid. */
export async function withFindPatternError<Result>(request: Promise<Result>): Promise<Result> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof GoSvcClientError && error.code === "invalid_find_pattern") {
      throw new InvalidFindPatternError({ cause: error });
    }
    throw error;
  }
}
