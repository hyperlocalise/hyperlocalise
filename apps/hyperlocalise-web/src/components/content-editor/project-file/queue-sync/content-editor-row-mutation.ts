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
import type { ProjectFileContentEditorSegment } from "@/api/routes/project/project.schema";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

/** A queue row as the server sends it. Row mutations change these, never the mapped view. */
export type ContentEditorQueueRow = ProjectFileContentEditorSegment;

export type ContentEditorGroupStatus = NonNullable<ContentEditorQueueRow["groupStatus"]>;

/**
 * A change to queue rows that the editor knows the result of before the server answers. It is a
 * named intent, like a Harmonia mutation, so the same object can be shown at once, written to the
 * cache when the server accepts it, and dropped when the server refuses it.
 */
export type ContentEditorRowMutation =
  | { kind: "set_hidden"; segmentIds: readonly string[]; isHidden: boolean }
  | { kind: "set_locked"; segmentIds: readonly string[]; isLocked: boolean }
  | { kind: "set_source_review"; segmentIds: readonly string[]; isPending: boolean }
  | { kind: "set_max_length"; segmentIds: readonly string[]; maxLength: number | null }
  | { kind: "set_design_url"; segmentIds: readonly string[]; designUrl: string | null }
  | { kind: "set_context"; segmentIds: readonly string[]; context: string | null }
  | {
      kind: "set_tags";
      segmentIds: readonly string[];
      addTags: readonly string[];
      removeTags: readonly string[];
    }
  | { kind: "set_source_text"; segmentIds: readonly string[]; sourceText: string }
  | {
      kind: "settle_group";
      segmentIds: readonly string[];
      /**
       * The status every occurrence has once they all hold the same translation. Only set for the
       * queue's own language: the summary describes that language alone.
       */
      groupStatus?: ContentEditorGroupStatus;
      /** The language whose occurrences now agree. */
      locale: string;
    };

export type ContentEditorRowMutationKind = ContentEditorRowMutation["kind"];

/**
 * The status a grouped row has after one save wrote the same translation to every occurrence:
 * go-svc counts a group as reviewed only when every occurrence is approved, and as pending while
 * any occurrence is empty.
 */
export function groupStatusAfterGroupSave(input: {
  text: string;
  isApproved: boolean;
}): ContentEditorGroupStatus {
  if (!input.text.trim()) {
    return "pending";
  }
  return input.isApproved ? "reviewed" : "needs_review";
}

function withoutKey<T extends object, K extends keyof T>(row: T, key: K): T {
  if (!(key in row)) {
    return row;
  }
  const { [key]: _removed, ...rest } = row;
  return rest as T;
}

function applyFlag<K extends "isHidden" | "isLocked" | "sourceReviewPending">(
  row: ContentEditorQueueRow,
  key: K,
  value: boolean,
): ContentEditorQueueRow {
  // The server omits a false flag, so a cleared flag is removed rather than set to false.
  if (value) {
    return row[key] === true ? row : { ...row, [key]: true };
  }
  return withoutKey(row, key);
}

function sameStrings(left: readonly string[] | undefined, right: readonly string[]) {
  if (!left) {
    return right.length === 0;
  }
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function nextTags(
  current: readonly string[] | undefined,
  addTags: readonly string[],
  removeTags: readonly string[],
) {
  const removed = new Set(removeTags);
  const tags = (current ?? []).filter((tag) => !removed.has(tag));
  for (const tag of addTags) {
    if (!removed.has(tag) && !tags.includes(tag)) {
      tags.push(tag);
    }
  }
  return tags;
}

function applyToOneRow(
  row: ContentEditorQueueRow,
  mutation: ContentEditorRowMutation,
): ContentEditorQueueRow {
  switch (mutation.kind) {
    case "set_hidden":
      return applyFlag(row, "isHidden", mutation.isHidden);
    case "set_locked":
      return applyFlag(
        mutation.isLocked ? row : withoutKey(row, "lockedBy"),
        "isLocked",
        mutation.isLocked,
      );
    case "set_source_review":
      return applyFlag(row, "sourceReviewPending", mutation.isPending);
    case "set_max_length": {
      if (mutation.maxLength == null || mutation.maxLength <= 0) {
        return withoutKey(row, "maxLength");
      }
      return row.maxLength === mutation.maxLength ? row : { ...row, maxLength: mutation.maxLength };
    }
    case "set_design_url":
      return (row.designUrl ?? null) === mutation.designUrl
        ? row
        : { ...row, designUrl: mutation.designUrl };
    case "set_context":
      return (row.context ?? null) === mutation.context
        ? row
        : { ...row, context: mutation.context };
    case "set_tags": {
      const tags = nextTags(row.tags, mutation.addTags, mutation.removeTags);
      return sameStrings(row.tags, tags) ? row : { ...row, tags };
    }
    case "set_source_text":
      return row.sourceText === mutation.sourceText
        ? row
        : { ...row, sourceText: mutation.sourceText };
    case "settle_group": {
      // Only grouped rows with several occurrences carry a group summary.
      if (row.groupStatus === undefined && row.divergentLocales === undefined) {
        return row;
      }
      const divergentLocales = (row.divergentLocales ?? []).filter(
        (locale) => locale !== mutation.locale,
      );
      const groupStatus = mutation.groupStatus ?? row.groupStatus;
      const sameDivergence = sameStrings(row.divergentLocales, divergentLocales);
      if (row.groupStatus === groupStatus && sameDivergence) {
        return row;
      }
      const next: ContentEditorQueueRow =
        groupStatus === undefined ? { ...row } : { ...row, groupStatus };
      return divergentLocales.length > 0
        ? { ...next, divergentLocales }
        : withoutKey(next, "divergentLocales");
    }
    default:
      return assertNever(mutation);
  }
}

/**
 * Applies a row mutation. Rows it does not name, and rows it leaves as they are, keep their object,
 * so the mapper and the MobX stores see that nothing changed.
 */
export function applyRowMutation(
  row: ContentEditorQueueRow,
  mutation: ContentEditorRowMutation,
): ContentEditorQueueRow {
  if (!mutation.segmentIds.includes(row.externalStringId)) {
    return row;
  }
  return applyToOneRow(row, mutation);
}

/** Applies mutations in the order they were made. */
export function applyRowMutations(
  row: ContentEditorQueueRow,
  mutations: readonly ContentEditorRowMutation[],
): ContentEditorQueueRow {
  let next = row;
  for (const mutation of mutations) {
    next = applyRowMutation(next, mutation);
  }
  return next;
}

/** Applies mutations to a list of rows, keeping the list itself when no row changed. */
export function applyRowMutationsToRows<T extends ContentEditorQueueRow>(
  rows: readonly T[],
  mutations: readonly ContentEditorRowMutation[],
): readonly T[] {
  if (mutations.length === 0) {
    return rows;
  }
  let changed = false;
  const next = rows.map((row) => {
    const updated = applyRowMutations(row, mutations) as T;
    if (updated !== row) {
      changed = true;
    }
    return updated;
  });
  return changed ? next : rows;
}
