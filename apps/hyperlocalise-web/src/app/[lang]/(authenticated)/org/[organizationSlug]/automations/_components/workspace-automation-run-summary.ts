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

// Run summaries are free-form JSON written by whichever tools ran, and their shape changes as
// tools are added. Everything here reads them by structure, never by a fixed list of fields.

import { stripMarkdown } from "@/lib/markdown/strip-markdown";

/** Keys whose string value is written for a person to read. */
const PROSE_KEYS = ["summary", "digest", "message", "description", "title"] as const;

/** Keys whose string value may be a markdown report, such as an agent's final answer. */
const REPORT_KEYS = ["summary", "digest", "message", "description"] as const;

const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

export function isRunSummaryRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isIsoDateTime(value: string) {
  return ISO_DATE_TIME.test(value);
}

/** "createNativeTmsJob" and "create_native_tms_job" both read "Create native tms job". */
export function humanizeRunSummaryKey(key: string) {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function findProse(value: unknown, depth: number): string | null {
  if (depth > 4) {
    return null;
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findProse(entry, depth + 1);
      if (found) {
        return found;
      }
    }
    return null;
  }

  if (!isRunSummaryRecord(value)) {
    return null;
  }

  for (const key of PROSE_KEYS) {
    const candidate = value[key];
    if (typeof candidate === "string" && candidate.trim()) {
      return candidate.trim();
    }
  }

  for (const entry of Object.values(value)) {
    const found = findProse(entry, depth + 1);
    if (found) {
      return found;
    }
  }
  return null;
}

/**
 * One line for the row: the error if there is one, else the first readable sentence. Agents write
 * markdown, so its syntax is stripped here; the details show it rendered.
 */
export function resolveRunHeadline(run: {
  error: Record<string, unknown> | null;
  outputSummary: Record<string, unknown>;
}): string | null {
  const prose = findProse(run.error, 0) ?? findProse(run.outputSummary, 0);
  if (!prose) {
    return null;
  }
  return stripMarkdown(prose) || null;
}

/** The top-level prose of a run, shown as rendered markdown above the rest of its fields. */
export function resolveRunReport(
  outputSummary: Record<string, unknown>,
): { key: string; markdown: string } | null {
  for (const key of REPORT_KEYS) {
    const candidate = outputSummary[key];
    if (typeof candidate === "string" && candidate.trim()) {
      return { key, markdown: candidate.trim() };
    }
  }
  return null;
}

/**
 * Whether a field holds prose that uses markdown syntax. Plain sentences are left out: each rendered
 * field mounts its own editor, and a run can list many records with a description.
 */
export function isMarkdownField(key: string, value: unknown): value is string {
  return (
    typeof value === "string" &&
    REPORT_KEYS.some((reportKey) => reportKey === key) &&
    stripMarkdown(value) !== value.replace(/\s+/g, " ").trim()
  );
}

export function runHasDetails(run: {
  error: Record<string, unknown> | null;
  outputSummary: Record<string, unknown>;
}) {
  return Object.keys(run.outputSummary).length > 0 || Object.keys(run.error ?? {}).length > 0;
}
