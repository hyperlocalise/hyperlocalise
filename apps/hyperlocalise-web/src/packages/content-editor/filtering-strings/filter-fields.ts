"use client";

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
import { selectedDatePeriod } from "@/components/ui/view-toolbar-filter-values";
import {
  advancedQueueFilterScope,
  ANY_QUEUE_FILTER_QUALIFIER,
  compactAdvancedQueueFilter,
  contentEditorQueueStatuses,
  countAdvancedQueueFilterFields,
  isCatQueueFilterEmpty,
  type ContentEditorAdvancedQueueFilter,
  type ContentEditorQueueStatus,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import {
  memoryMatchBandRange,
  memoryMatchRange,
  selectedMemoryMatchBand,
  type MemoryMatchRange,
} from "./memory-match-range";
import type { ContentEditorQueueFilter } from "./queue-filter";

/**
 * Everything that narrows the list. The API takes one quick filter and any number of advanced
 * fields. People see one list of fields instead: this module decides which of the two holds a
 * value. An advanced field can hold everything but Unsaved and Skipped, which only this browser
 * knows, so any of the fields can be on together.
 */
export type ContentEditorQueueFilters = {
  filter: ContentEditorQueueFilter;
  qualifier?: string;
  advanced?: ContentEditorAdvancedQueueFilter;
};

/** The option of a field for any of its values. */
export const ANY_VALUE = "*";
export const NO_LABEL_VALUE = "__no_label__";
/** Stands for the text that the Comments field looks for. */
export const COMMENT_TEXT_VALUE = "text";

export const statusFilters = [
  "untranslated",
  "needs_review",
  "reviewed",
  "source_review",
  "source_changed",
  "changed_since_sync",
  "unsaved",
  "skipped",
] as const satisfies readonly ContentEditorQueueFilter[];

/** Whether a string has to match all of the filters or any of them. */
export type ContentEditorQueueFilterMatch = "all" | "any";

/** Unsaved and Skipped are known to this browser alone, so no other status goes with them. */
function isServerStatus(status: string): status is ContentEditorQueueStatus {
  return (contentEditorQueueStatuses as readonly string[]).includes(status);
}

export type ContentEditorQueueFilterField =
  | "status"
  | "has_issues"
  | "translated_by"
  | "origin"
  | "machine_translated"
  | "qa_issues"
  | "labels"
  | "excluded_labels"
  | "comments"
  | "added"
  | "updated"
  | "string_type"
  | "repetitions"
  | "numbers"
  | "inline_tags"
  | "memory_match"
  | "translation_status"
  | "approval_status"
  | "screenshots"
  | "visibility";

const advancedKeys: Partial<
  Record<ContentEditorQueueFilterField, readonly (keyof ContentEditorAdvancedQueueFilter)[]>
> = {
  has_issues: ["queries"],
  translated_by: ["translatedBy"],
  origin: ["origin"],
  machine_translated: ["machineTranslated"],
  qa_issues: ["qaIssues", "qaIssueType"],
  labels: ["includeLabelIds", "includeLabelMode", "withoutLabels"],
  excluded_labels: ["excludeLabelIds", "excludeLabelMode"],
  comments: ["comments", "commentText"],
  added: ["addedFrom", "addedTo"],
  updated: ["updatedFrom", "updatedTo"],
  string_type: ["stringType"],
  repetitions: ["repetitions"],
  numbers: ["numbers"],
  inline_tags: ["inlineTags"],
  memory_match: ["memoryMatchFrom", "memoryMatchTo"],
  translation_status: ["translationStatus"],
  approval_status: ["approvalStatus"],
  screenshots: ["screenshots"],
  visibility: ["visibility"],
};

/** A quick filter as an advanced field, or null for a status, which only a quick filter holds. */
function quickAsAdvanced(
  filter: ContentEditorQueueFilter,
  qualifier?: string,
): ContentEditorAdvancedQueueFilter | null {
  const value = qualifier ?? ANY_QUEUE_FILTER_QUALIFIER;
  switch (filter) {
    case "all":
      return {};
    case "has_issues":
      return { queries: value };
    case "translated_by":
      return { translatedBy: value };
    case "origin":
      return { origin: value };
    case "machine_translated":
      return { machineTranslated: value };
    case "qa_issues":
      return { qaIssues: "with", qaIssueType: qualifier };
    case "with_comments":
      return { comments: "with" };
    case "hidden":
      return { visibility: "hidden" };
    case "not_hidden":
      return { visibility: "visible" };
    default:
      return null;
  }
}

/** The first field that a quick filter can hold, in a fixed order, or null when there is none. */
function advancedAsQuick(
  advanced: ContentEditorAdvancedQueueFilter,
): { filter: ContentEditorQueueFilter; qualifier?: string } | null {
  const quick = (filter: ContentEditorQueueFilter, value: string) => ({
    filter,
    qualifier: value === ANY_QUEUE_FILTER_QUALIFIER ? undefined : value,
  });
  if (advanced.queries) return quick("has_issues", advanced.queries);
  if (advanced.translatedBy) return quick("translated_by", advanced.translatedBy);
  if (advanced.origin) return quick("origin", advanced.origin);
  if (advanced.machineTranslated) return quick("machine_translated", advanced.machineTranslated);
  if (advanced.qaIssues === "with") return { filter: "qa_issues", qualifier: advanced.qaIssueType };
  if (advanced.comments === "with") return { filter: "with_comments" };
  if (advanced.visibility) {
    return { filter: advanced.visibility === "hidden" ? "hidden" : "not_hidden" };
  }
  return null;
}

/** The statuses, how filters are matched, and every other field as an advanced one. */
function splitQueueFilters({ filter, qualifier, advanced }: ContentEditorQueueFilters): {
  statuses: readonly ContentEditorQueueFilter[];
  match: ContentEditorQueueFilterMatch;
  advanced: ContentEditorAdvancedQueueFilter;
} {
  const held = quickAsAdvanced(filter, qualifier);
  const { statuses = [], match, ...rest } = advanced ?? {};
  return {
    statuses: held
      ? statuses
      : isServerStatus(filter)
        ? contentEditorQueueStatuses.filter((it) => it === filter || statuses.includes(it))
        : [filter],
    match: match ?? "all",
    advanced: compactAdvancedQueueFilter({ ...rest, ...held }),
  };
}

function joinQueueFilters({
  statuses,
  match,
  advanced: fields,
}: ReturnType<typeof splitQueueFilters>): ContentEditorQueueFilters {
  const advanced = { ...fields };
  const localStatus = statuses.find((status) => !isServerStatus(status));
  const serverStatuses = localStatus ? [] : statuses.filter(isServerStatus);
  const count = countAdvancedQueueFilterFields(advanced) + (statuses.length > 0 ? 1 : 0);
  if (match === "any" && !localStatus && count > 1) {
    // No quick filter: the ones that only know that filter must not take it for a condition.
    return {
      filter: "all",
      qualifier: undefined,
      advanced: compactAdvancedQueueFilter({ ...advanced, statuses: serverStatuses, match }),
    };
  }
  const status = localStatus ?? (serverStatuses.length === 1 ? serverStatuses[0] : undefined);
  if (serverStatuses.length > 1) advanced.statuses = serverStatuses;
  const quick = statuses.length > 0 ? null : advancedAsQuick(advanced);
  if (quick) {
    for (const key of Object.keys(quickAsAdvanced(quick.filter, quick.qualifier) ?? {})) {
      delete advanced[key as keyof ContentEditorAdvancedQueueFilter];
    }
  }
  return {
    filter: status ?? quick?.filter ?? "all",
    qualifier: quick?.qualifier,
    advanced: isCatQueueFilterEmpty(advanced) ? undefined : advanced,
  };
}

/**
 * The one form for a set of filters, whatever order they were chosen in or wherever a link holds
 * them: a single status is the quick filter, or the first other field that can be one, and the
 * rest are advanced fields. Filters of which any can match are all advanced fields. Compare
 * filters, such as a saved view with the list, in this form.
 */
export function normalizeQueueFilters(
  filters: ContentEditorQueueFilters,
): ContentEditorQueueFilters {
  return joinQueueFilters(splitQueueFilters(filters));
}

export function clearQueueFilterField(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
): ContentEditorQueueFilters {
  const split = splitQueueFilters(filters);
  for (const key of advancedKeys[field] ?? []) {
    delete split.advanced[key];
  }
  return joinQueueFilters({ ...split, statuses: field === "status" ? [] : split.statuses });
}

/** Takes every filter off. The key job and how the search matches are no filters, so they stay. */
export function clearQueueFilters(filters: ContentEditorQueueFilters): ContentEditorQueueFilters {
  return normalizeQueueFilters({
    filter: "all",
    advanced: advancedQueueFilterScope(filters.advanced),
  });
}

/** How the filters are matched, or null while there is nothing to choose. */
export function queueFilterMatch(
  filters: ContentEditorQueueFilters,
): ContentEditorQueueFilterMatch | null {
  const { statuses, match } = splitQueueFilters(filters);
  if (countQueueFilterFields(filters) < 2 || !statuses.every(isServerStatus)) return null;
  return match;
}

export function setQueueFilterMatch(
  filters: ContentEditorQueueFilters,
  match: ContentEditorQueueFilterMatch,
): ContentEditorQueueFilters {
  return joinQueueFilters({ ...splitQueueFilters(filters), match });
}

export function setAdvancedQueueFilter(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
  values: ContentEditorAdvancedQueueFilter,
): ContentEditorQueueFilters {
  const split = splitQueueFilters(filters);
  for (const key of advancedKeys[field] ?? []) {
    delete split.advanced[key];
  }
  return joinQueueFilters({ ...split, advanced: { ...split.advanced, ...values } });
}

/** The chosen values of each field, wherever they are held. */
export function selectedQueueFilterValues(
  filters: ContentEditorQueueFilters,
): Record<ContentEditorQueueFilterField, readonly string[]> {
  const { statuses, advanced } = splitQueueFilters(filters);
  const one = (value: string | undefined) => (value ? [value] : []);
  const quick = (value: string | undefined) =>
    one(value === ANY_QUEUE_FILTER_QUALIFIER ? ANY_VALUE : value);
  return {
    status: statuses,
    has_issues: quick(advanced.queries),
    translated_by: quick(advanced.translatedBy),
    origin: quick(advanced.origin),
    machine_translated: quick(advanced.machineTranslated),
    qa_issues:
      advanced.qaIssues === "without"
        ? ["without"]
        : one(advanced.qaIssueType ?? (advanced.qaIssues && ANY_VALUE)),
    labels: advanced.withoutLabels ? [NO_LABEL_VALUE] : (advanced.includeLabelIds ?? []),
    excluded_labels: advanced.excludeLabelIds ?? [],
    comments: one(advanced.commentText ? COMMENT_TEXT_VALUE : advanced.comments),
    added: selectedDatePeriod({ from: advanced.addedFrom, to: advanced.addedTo }),
    updated: selectedDatePeriod({ from: advanced.updatedFrom, to: advanced.updatedTo }),
    string_type: one(advanced.stringType),
    repetitions: one(advanced.repetitions),
    numbers: one(advanced.numbers),
    inline_tags: one(advanced.inlineTags),
    memory_match: selectedMemoryMatchBand(memoryMatchRange(advanced)),
    translation_status: one(advanced.translationStatus),
    approval_status: one(advanced.approvalStatus),
    screenshots: one(advanced.screenshots),
    visibility: one(advanced.visibility),
  };
}

export function countQueueFilterFields(filters: ContentEditorQueueFilters) {
  return Object.values(selectedQueueFilterValues(filters)).filter((values) => values.length > 0)
    .length;
}

/** Finds strings by the score of the memory match a job filled them with. No score takes it off. */
export function setMemoryMatchFilter(
  filters: ContentEditorQueueFilters,
  { from, to }: MemoryMatchRange,
): ContentEditorQueueFilters {
  return setAdvancedQueueFilter(filters, "memory_match", {
    memoryMatchFrom: from,
    memoryMatchTo: to,
  });
}

/** Looks for a text in the comments. An empty one takes the field off. */
export function setCommentTextFilter(
  filters: ContentEditorQueueFilters,
  text: string,
): ContentEditorQueueFilters {
  return setAdvancedQueueFilter(filters, "comments", { commentText: text.trim() || undefined });
}

/** Chooses a value of a field, or takes it off when it is chosen already. */
export function toggleQueueFilterValue(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
  value: string,
): ContentEditorQueueFilters {
  const selected = selectedQueueFilterValues(filters)[field];
  if (field === "labels" || field === "excluded_labels") {
    return toggleLabel(filters, field, value, selected);
  }
  if (field === "status") {
    return toggleStatus(filters, value as ContentEditorQueueFilter);
  }
  if (selected.includes(value)) {
    return clearQueueFilterField(filters, field);
  }
  switch (field) {
    case "has_issues":
    case "translated_by":
    case "origin":
    case "machine_translated":
      return setAdvancedQueueFilter(
        filters,
        field,
        quickAsAdvanced(field, value === ANY_VALUE ? undefined : value) ?? {},
      );
    case "qa_issues":
      return setAdvancedQueueFilter(
        filters,
        field,
        value === "without"
          ? { qaIssues: "without" }
          : { qaIssues: "with", qaIssueType: value === ANY_VALUE ? undefined : value },
      );
    case "comments":
      return setAdvancedQueueFilter(filters, field, {
        comments: value as ContentEditorAdvancedQueueFilter["comments"],
      });
    case "visibility":
      return setAdvancedQueueFilter(filters, field, {
        visibility: value as ContentEditorAdvancedQueueFilter["visibility"],
      });
    case "added":
    case "updated":
      return setAdvancedQueueFilter(
        filters,
        field,
        field === "added" ? { addedFrom: value } : { updatedFrom: value },
      );
    case "string_type":
      return setAdvancedQueueFilter(filters, field, {
        stringType: value as ContentEditorAdvancedQueueFilter["stringType"],
      });
    case "repetitions":
      return setAdvancedQueueFilter(filters, field, {
        repetitions: value as ContentEditorAdvancedQueueFilter["repetitions"],
      });
    case "numbers":
      return setAdvancedQueueFilter(filters, field, {
        numbers: value as ContentEditorAdvancedQueueFilter["numbers"],
      });
    case "inline_tags":
      return setAdvancedQueueFilter(filters, field, {
        inlineTags: value as ContentEditorAdvancedQueueFilter["inlineTags"],
      });
    case "memory_match":
      return setMemoryMatchFilter(filters, memoryMatchBandRange(value));
    case "translation_status":
      return setAdvancedQueueFilter(filters, field, {
        translationStatus: value as ContentEditorAdvancedQueueFilter["translationStatus"],
      });
    case "approval_status":
      return setAdvancedQueueFilter(filters, field, {
        approvalStatus: value as ContentEditorAdvancedQueueFilter["approvalStatus"],
      });
    case "screenshots":
      return setAdvancedQueueFilter(filters, field, {
        screenshots: value as ContentEditorAdvancedQueueFilter["screenshots"],
      });
  }
}

function toggleStatus(
  filters: ContentEditorQueueFilters,
  status: ContentEditorQueueFilter,
): ContentEditorQueueFilters {
  const split = splitQueueFilters(filters);
  const others = split.statuses.filter((it) => it !== status);
  if (others.length < split.statuses.length) {
    return joinQueueFilters({ ...split, statuses: others });
  }
  return joinQueueFilters({
    ...split,
    // In a fixed order, so the same statuses are the same filters.
    statuses: isServerStatus(status)
      ? contentEditorQueueStatuses.filter((it) => it === status || others.includes(it))
      : [status],
  });
}

function toggleLabel(
  filters: ContentEditorQueueFilters,
  field: "labels" | "excluded_labels",
  value: string,
  selected: readonly string[],
): ContentEditorQueueFilters {
  if (value === NO_LABEL_VALUE) {
    return selected.includes(value)
      ? clearQueueFilterField(filters, field)
      : setAdvancedQueueFilter(filters, field, { withoutLabels: true });
  }
  const ids = selected.includes(value)
    ? selected.filter((id) => id !== value)
    : [...selected.filter((id) => id !== NO_LABEL_VALUE), value];
  // Ticking a second label shows more strings, as ticking a second value does in any filter.
  return setAdvancedQueueFilter(
    filters,
    field,
    field === "labels"
      ? {
          includeLabelIds: ids,
          includeLabelMode: filters.advanced?.includeLabelMode ?? "include_any",
        }
      : {
          excludeLabelIds: ids,
          excludeLabelMode: filters.advanced?.excludeLabelMode ?? "exclude_any",
        },
  );
}
