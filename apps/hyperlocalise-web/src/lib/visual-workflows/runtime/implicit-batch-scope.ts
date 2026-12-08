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
import type { VisualWorkScope } from "../schema/types";

import { parseWorkflowList } from "./parse-workflow-list";

/**
 * A Source upload run that was started for a whole sync lists every file on the trigger. Steps
 * made before that choice still read `trigger.sourceFileId`, which is only the first file.
 */
export function triggerListsMultipleFiles(trigger: Record<string, unknown>): boolean {
  return Array.isArray(trigger.files) && trigger.files.length > 1;
}

/** The file a one-file step reads as "the trigger's": `trigger.sourceFileId`, else the first listed. */
function triggerFirstFileId(trigger: Record<string, unknown>): string {
  if (typeof trigger.sourceFileId === "string" && trigger.sourceFileId.trim()) {
    return trigger.sourceFileId.trim();
  }
  const first: unknown = Array.isArray(trigger.files) ? trigger.files[0] : undefined;
  if (first && typeof first === "object" && "sourceFileId" in first) {
    const id = (first as { sourceFileId?: unknown }).sourceFileId;
    if (typeof id === "string") return id.trim();
  }
  return "";
}

/**
 * The work a localisation step without a `scope` should cover when the run listed several files:
 * those files, the languages the step already named (or every project language), every string.
 * Only a step whose file is the trigger's (`{{ trigger.sourceFileId }}`, which resolves to the
 * first file) is widened, as the editor reads it; a step pinned to another file, wired to another
 * step's output, or left empty keeps doing what it says.
 * Undefined when the run is still one file or the step names a file of its own.
 */
export function implicitBatchWorkScope(input: {
  trigger: Record<string, unknown>;
  /** The step's file setting, resolved against the run. */
  sourceFileId: unknown;
  targetLocales?: unknown;
}): VisualWorkScope | undefined {
  if (!triggerListsMultipleFiles(input.trigger)) return undefined;
  if (typeof input.sourceFileId !== "string") return undefined;
  const fileId = input.sourceFileId.trim();
  if (!fileId || fileId !== triggerFirstFileId(input.trigger)) return undefined;
  const locales = parseWorkflowList(input.targetLocales);
  return {
    files: { mode: "trigger" },
    languages: locales.length > 0 ? { mode: "only", locales } : { mode: "project" },
    strings: { state: "all" },
  };
}
