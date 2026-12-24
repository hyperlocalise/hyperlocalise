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
import {
  compactAdvancedQueueFilter,
  isCatQueueFilterEmpty,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import type { ContentEditorQueueFilter } from "./content-editor-queue-filter";

/**
 * Everything that narrows the list. The API takes one quick filter and any number of advanced
 * fields, and a string has to match all of them. People see one list of fields instead: this
 * module decides which of the two holds a value.
 */
export type ContentEditorQueueFilters = {
  filter: ContentEditorQueueFilter;
  qualifier?: string;
  advanced?: ContentEditorAdvancedQueueFilter;
};

/** The option of a field for any of its values. */
export const ANY_VALUE = "*";
export const NO_LABEL_VALUE = "__no_label__";
export const CUSTOM_DATES_VALUE = "custom";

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

/** Fields only a quick filter can hold. Only one of these and Status can be on at a time. */
export const quickOnlyFields = [
  "has_issues",
  "translated_by",
  "origin",
  "machine_translated",
] as const satisfies readonly ContentEditorQueueFilter[];

export type ContentEditorQueueFilterField =
  | "status"
  | (typeof quickOnlyFields)[number]
  | "qa_issues"
  | "labels"
  | "excluded_labels"
  | "comments"
  | "added"
  | "updated"
  | "string_type"
  | "translation_status"
  | "approval_status"
  | "screenshots"
  | "visibility";

const advancedKeys: Partial<
  Record<ContentEditorQueueFilterField, readonly (keyof ContentEditorAdvancedQueueFilter)[]>
> = {
  qa_issues: ["qaIssues", "qaIssueType"],
  labels: ["includeLabelIds", "includeLabelMode", "withoutLabels"],
  excluded_labels: ["excludeLabelIds", "excludeLabelMode"],
  comments: ["comments"],
  added: ["addedFrom", "addedTo"],
  updated: ["updatedFrom", "updatedTo"],
  string_type: ["stringType"],
  translation_status: ["translationStatus"],
  approval_status: ["approvalStatus"],
  screenshots: ["screenshots"],
  visibility: ["visibility"],
};

/** The quick filters that an advanced field can hold as well. */
function quickAsAdvanced(
  filter: ContentEditorQueueFilter,
  qualifier?: string,
): ContentEditorAdvancedQueueFilter | null {
  switch (filter) {
    case "qa_issues":
      return { qaIssues: "with", ...(qualifier ? { qaIssueType: qualifier } : {}) };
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

function fieldOfQuickFilter(
  filter: ContentEditorQueueFilter,
): ContentEditorQueueFilterField | null {
  switch (filter) {
    case "all":
      return null;
    case "qa_issues":
      return "qa_issues";
    case "with_comments":
      return "comments";
    case "hidden":
    case "not_hidden":
      return "visibility";
    case "has_issues":
    case "translated_by":
    case "origin":
    case "machine_translated":
      return filter;
    default:
      return "status";
  }
}

function tidy(filters: ContentEditorQueueFilters): ContentEditorQueueFilters {
  const advanced = filters.advanced ? compactAdvancedQueueFilter(filters.advanced) : undefined;
  return {
    filter: filters.filter,
    qualifier: filters.qualifier,
    advanced: isCatQueueFilterEmpty(advanced) ? undefined : advanced,
  };
}

export function clearQueueFilterField(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
): ContentEditorQueueFilters {
  const advanced = { ...filters.advanced };
  for (const key of advancedKeys[field] ?? []) {
    delete advanced[key];
  }
  return tidy(
    fieldOfQuickFilter(filters.filter) === field
      ? { filter: "all", advanced }
      : { ...filters, advanced },
  );
}

/** Takes every filter off, except the task whose strings the editor was opened for. */
export function clearQueueFilters(filters: ContentEditorQueueFilters): ContentEditorQueueFilters {
  return tidy({ filter: "all", advanced: { jobId: filters.advanced?.jobId } });
}

/** Sets a quick filter. The one before it moves to the advanced fields when they can hold it. */
export function setQuickQueueFilter(
  filters: ContentEditorQueueFilters,
  filter: ContentEditorQueueFilter,
  qualifier?: string,
): ContentEditorQueueFilters {
  const field = fieldOfQuickFilter(filter);
  const rest = field ? clearQueueFilterField(filters, field) : filters;
  const moved = quickAsAdvanced(rest.filter, rest.qualifier);
  return tidy({ filter, qualifier, advanced: { ...rest.advanced, ...moved } });
}

/**
 * Sets a value that is also a quick filter. It takes the quick filter's place while that is free,
 * and an advanced field otherwise, so it adds to the filters that are on.
 */
function setEitherQueueFilter(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
  filter: ContentEditorQueueFilter,
  qualifier?: string,
): ContentEditorQueueFilters {
  const rest = clearQueueFilterField(filters, field);
  return rest.filter === "all"
    ? setQuickQueueFilter(rest, filter, qualifier)
    : tidy({ ...rest, advanced: { ...rest.advanced, ...quickAsAdvanced(filter, qualifier) } });
}

export function setAdvancedQueueFilter(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
  values: ContentEditorAdvancedQueueFilter,
): ContentEditorQueueFilters {
  const rest = clearQueueFilterField(filters, field);
  return tidy({ ...rest, advanced: { ...rest.advanced, ...values } });
}

/** A day as YYYY-MM-DD in the person's own time zone, some days before today. */
export function calendarDay(daysAgo = 0, now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** Periods that end today, by how many days before today they start. */
export const datePeriods = { today: 0, last_7_days: 6, last_30_days: 29 } as const;

function selectedPeriod(from?: string, to?: string): string[] {
  if (!from && !to) return [];
  const period = Object.entries(datePeriods).find(
    ([, daysAgo]) => !to && from === calendarDay(daysAgo),
  );
  return [period?.[0] ?? CUSTOM_DATES_VALUE];
}

/** The chosen values of each field, wherever they are held. */
export function selectedQueueFilterValues({
  filter,
  qualifier,
  advanced = {},
}: ContentEditorQueueFilters): Partial<Record<ContentEditorQueueFilterField, readonly string[]>> {
  const quickField = fieldOfQuickFilter(filter);
  const either = { ...advanced, ...quickAsAdvanced(filter, qualifier) };
  const one = (value: string | undefined) => (value ? [value] : []);
  const values: Partial<Record<ContentEditorQueueFilterField, readonly string[]>> = {
    qa_issues: either.qaIssues === "without" ? ["without"] : one(either.qaIssueType),
    labels: advanced.withoutLabels ? [NO_LABEL_VALUE] : (advanced.includeLabelIds ?? []),
    excluded_labels: advanced.excludeLabelIds ?? [],
    comments: one(either.comments),
    added: selectedPeriod(advanced.addedFrom, advanced.addedTo),
    updated: selectedPeriod(advanced.updatedFrom, advanced.updatedTo),
    string_type: one(advanced.stringType),
    translation_status: one(advanced.translationStatus),
    approval_status: one(advanced.approvalStatus),
    screenshots: one(advanced.screenshots),
    visibility: one(either.visibility),
  };
  if (either.qaIssues === "with" && !either.qaIssueType) {
    values.qa_issues = [ANY_VALUE];
  }
  if (quickField === "status") {
    values.status = [filter];
  } else if (quickField && !(quickField in values)) {
    values[quickField] = [qualifier ?? ANY_VALUE];
  }
  return values;
}

export function countQueueFilterFields(filters: ContentEditorQueueFilters) {
  return Object.values(selectedQueueFilterValues(filters)).filter((values) => values.length > 0)
    .length;
}

/** Chooses a value of a field, or takes it off when it is chosen already. */
export function toggleQueueFilterValue(
  filters: ContentEditorQueueFilters,
  field: ContentEditorQueueFilterField,
  value: string,
): ContentEditorQueueFilters {
  const selected = selectedQueueFilterValues(filters)[field] ?? [];
  if (field === "labels" || field === "excluded_labels") {
    return toggleLabel(filters, field, value, selected);
  }
  if (selected.includes(value)) {
    return clearQueueFilterField(filters, field);
  }
  switch (field) {
    case "status":
      return setQuickQueueFilter(filters, value as ContentEditorQueueFilter);
    case "has_issues":
    case "translated_by":
    case "origin":
    case "machine_translated":
      return setQuickQueueFilter(filters, field, value === ANY_VALUE ? undefined : value);
    case "qa_issues":
      return value === "without"
        ? setAdvancedQueueFilter(filters, field, { qaIssues: "without" })
        : setEitherQueueFilter(
            filters,
            field,
            "qa_issues",
            value === ANY_VALUE ? undefined : value,
          );
    case "comments":
      return value === "without"
        ? setAdvancedQueueFilter(filters, field, { comments: "without" })
        : setEitherQueueFilter(filters, field, "with_comments");
    case "visibility":
      return setEitherQueueFilter(filters, field, value === "hidden" ? "hidden" : "not_hidden");
    case "added":
    case "updated": {
      const from = calendarDay(datePeriods[value as keyof typeof datePeriods]);
      return setAdvancedQueueFilter(
        filters,
        field,
        field === "added" ? { addedFrom: from } : { updatedFrom: from },
      );
    }
    case "string_type":
      return setAdvancedQueueFilter(filters, field, {
        stringType: value as ContentEditorAdvancedQueueFilter["stringType"],
      });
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
