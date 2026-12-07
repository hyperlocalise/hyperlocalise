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

/**
 * The work a localisation step without a `scope` should cover when the run listed several files:
 * those files, the languages the step already named (or every project language), every string.
 * Undefined when the step already has a scope, or the run is still one file.
 */
export function implicitBatchWorkScope(input: {
  trigger: Record<string, unknown>;
  targetLocales?: unknown;
}): VisualWorkScope | undefined {
  if (!triggerListsMultipleFiles(input.trigger)) return undefined;
  const locales = parseWorkflowList(input.targetLocales);
  return {
    files: { mode: "trigger" },
    languages: locales.length > 0 ? { mode: "only", locales } : { mode: "project" },
    strings: { state: "all" },
  };
}
