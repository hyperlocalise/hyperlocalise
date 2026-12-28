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
import { z } from "zod";

import { isValidLabelId, labelIdSchema } from "@/lib/projects/content-editor/label-id";
import {
  isTranslationOrigin,
  translationOrigins,
} from "@/lib/projects/translations/translation-origin-rule";
import { isTranslatedByQualifier } from "@/lib/projects/translations/translated-by-qualifier";
import { IN_CONTEXT_MEMORY_MATCH_SCORE } from "@/lib/translation/memory-match-score";
import { translationQaScanCheckTypes } from "@/packages/qa/setting-checks/qa-check";
import { firstDayOf, isDatePeriod } from "@/lib/time-zone/date-periods";

export const crowdinUnresolvedIssueQualifiers = [
  "general_question",
  "translation_mistake",
  "context_request",
  "source_mistake",
] as const;

export const nativeUnresolvedIssueQualifiers = [
  ...crowdinUnresolvedIssueQualifiers,
  "glossary_violation",
  "qa_failure",
] as const;

export const contentEditorWorkspaceQueueFilterQualifierParam = "queueFilterQualifier";
export const contentEditorWorkspaceQueueAdvancedParam = "queueAdvanced";
/** Set by the jobs page's "Task from strings": the editor starts with tick boxes on and a hint. */
export const contentEditorNewTaskParam = "newTask";

export const contentEditorLabelIncludeModes = ["include_all", "include_any"] as const;
export const contentEditorLabelExcludeModes = ["exclude_all", "exclude_any"] as const;

export const contentEditorStringTypes = ["plain", "plural", "icu", "asset"] as const;
/** Whether a string's source text is there more than once in the files of the list. */
export const contentEditorRepetitionFilters = ["repeated", "not_repeated"] as const;
/** Whether a string's source text is nothing but numbers, such as `1,200.50` or `25%`. */
export const contentEditorNumberFilters = ["only", "not_only"] as const;
export const contentEditorTranslationStatuses = [
  "translated",
  "untranslated",
  "partially_translated",
] as const;
export const contentEditorApprovalStatuses = [
  "approved",
  "not_approved",
  "partially_approved",
] as const;
export const contentEditorPresenceFilters = ["with", "without"] as const;
/** The statuses that the server can look for, so several can be asked for together. */
export const contentEditorQueueStatuses = [
  "untranslated",
  "needs_review",
  "reviewed",
  "source_review",
  "source_changed",
  "changed_since_sync",
] as const;
export const contentEditorVisibilityFilters = ["visible", "hidden"] as const;
/**
 * Visual context coverage. `with`: a manual or accepted screenshot binding. `without`: no
 * binding. `auto_only`: only automatic matches nobody has reviewed (native projects).
 */
export const contentEditorScreenshotFilters = ["with", "without", "auto_only"] as const;

export const crowdinQaIssueQualifiers = [
  "empty_translation",
  "translation_length",
  "tags_mismatch",
  "spaces_mismatch",
  "variables_mismatch",
  "punctuation_mismatch",
  "character_case_mismatch",
  "special_characters_mismatch",
  "incorrect_translation",
  "spelling",
  "icu_syntax",
  "terms",
  "duplicate_translation",
  "ftl_syntax",
  "android_syntax",
  "numbers_mismatch",
  "ai",
  "outdated_translation",
  "mdx_syntax",
  "custom",
] as const;

export const crowdinMachineTranslationQualifiers = ["tm", "mt", "ai"] as const;
export const nativeMachineTranslationQualifiers = ["translation_job", "agent", "import"] as const;

/** Asks for any value of a quick filter that an advanced field holds. */
export const ANY_QUEUE_FILTER_QUALIFIER = "any";

function quickFieldSchema(isQualifier: (value: string) => boolean) {
  return z
    .string()
    .trim()
    .max(64)
    .refine((value) => value === ANY_QUEUE_FILTER_QUALIFIER || isQualifier(value))
    .optional();
}

function isIsoCalendarDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const isoDateSchema = z
  .string()
  .refine(isIsoCalendarDate, "Date must be a real YYYY-MM-DD calendar date")
  .optional();

/** A day, or a period such as `last_7_days` that keeps up with today. */
const isoDateOrPeriodSchema = z
  .string()
  .refine(
    (value) => isDatePeriod(value) || isIsoCalendarDate(value),
    "Date must be a real YYYY-MM-DD calendar date or a period",
  )
  .optional();

/** A memory match's score in percent. An exact match in context has the highest. */
const memoryMatchScoreSchema = z
  .number()
  .int()
  .min(1)
  .max(IN_CONTEXT_MEMORY_MATCH_SCORE)
  .optional();

export const contentEditorAdvancedQueueFilterLabelLimit = 50;

function capLabelIds(ids: readonly string[]) {
  return [...new Set(ids)].slice(0, contentEditorAdvancedQueueFilterLabelLimit);
}

export const contentEditorAdvancedQueueFilterSchema = z
  .object({
    addedFrom: isoDateOrPeriodSchema,
    addedTo: isoDateSchema,
    updatedFrom: isoDateOrPeriodSchema,
    updatedTo: isoDateSchema,
    includeLabelMode: z.enum(contentEditorLabelIncludeModes).optional(),
    includeLabelIds: z
      .array(labelIdSchema)
      .max(contentEditorAdvancedQueueFilterLabelLimit)
      .optional(),
    excludeLabelMode: z.enum(contentEditorLabelExcludeModes).optional(),
    excludeLabelIds: z
      .array(labelIdSchema)
      .max(contentEditorAdvancedQueueFilterLabelLimit)
      .optional(),
    /** Only the strings that carry no label (no tag on native projects). */
    withoutLabels: z.boolean().optional(),
    stringType: z.enum(contentEditorStringTypes).optional(),
    /** Native projects only, as `numbers` is. */
    repetitions: z.enum(contentEditorRepetitionFilters).optional(),
    numbers: z.enum(contentEditorNumberFilters).optional(),
    /**
     * Whether the source text has a tag in it, such as `<b>` or hidden formatting. Native projects
     * only. The tags people give a string are the labels above.
     */
    inlineTags: z.enum(contentEditorPresenceFilters).optional(),
    /**
     * Only the strings that a job filled from the translation memory with a match of this score,
     * both ends included (native projects).
     */
    memoryMatchFrom: memoryMatchScoreSchema,
    memoryMatchTo: memoryMatchScoreSchema,
    translationStatus: z.enum(contentEditorTranslationStatuses).optional(),
    approvalStatus: z.enum(contentEditorApprovalStatuses).optional(),
    qaIssues: z.enum(contentEditorPresenceFilters).optional(),
    qaIssueType: z.string().trim().min(1).max(64).optional(),
    comments: z.enum(contentEditorPresenceFilters).optional(),
    /** Only the strings with a comment that contains this text (native projects). */
    commentText: z.string().trim().min(1).max(256).optional(),
    screenshots: z.enum(contentEditorScreenshotFilters).optional(),
    visibility: z.enum(contentEditorVisibilityFilters).optional(),
    /**
     * The quick filters that would otherwise take the place of a status, so any of them can be on
     * together with it: open queries, the author, how the text came about and machine translation.
     */
    queries: quickFieldSchema((value) =>
      (nativeUnresolvedIssueQualifiers as readonly string[]).includes(value),
    ),
    translatedBy: quickFieldSchema(isTranslatedByQualifier),
    origin: quickFieldSchema(isTranslationOrigin),
    machineTranslated: quickFieldSchema((value) =>
      [...crowdinMachineTranslationQualifiers, ...nativeMachineTranslationQualifiers].some(
        (qualifier) => qualifier === value,
      ),
    ),
    /** A string has to have one of these statuses. The quick filter holds a single one. */
    statuses: z.array(z.enum(contentEditorQueueStatuses)).optional(),
    /**
     * `any`: a string has to match at least one of the filters, the quick filter included, instead
     * of all of them. The search and the key job narrow the list either way.
     */
    match: z.literal("any").optional(),
    /** The search finds whole words only. Not a filter, but it goes where the filters go. */
    wholeWord: z.boolean().optional(),
    /** The search is a regular expression. Kept here for the same reason; only go-svc reads it. */
    regex: z.boolean().optional(),
    /** Only the strings of this key job. */
    jobId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export type ContentEditorAdvancedQueueFilter = z.infer<
  typeof contentEditorAdvancedQueueFilterSchema
>;
export type ContentEditorLabelIncludeMode = (typeof contentEditorLabelIncludeModes)[number];
export type ContentEditorLabelExcludeMode = (typeof contentEditorLabelExcludeModes)[number];
export type ContentEditorStringType = (typeof contentEditorStringTypes)[number];
export type ContentEditorTranslationStatus = (typeof contentEditorTranslationStatuses)[number];
export type ContentEditorApprovalStatus = (typeof contentEditorApprovalStatuses)[number];
export type ContentEditorPresenceFilter = (typeof contentEditorPresenceFilters)[number];
export type ContentEditorQueueStatus = (typeof contentEditorQueueStatuses)[number];
export type ContentEditorVisibilityFilter = (typeof contentEditorVisibilityFilters)[number];
export type ContentEditorScreenshotFilter = (typeof contentEditorScreenshotFilters)[number];
export type CrowdinQaIssueQualifier = (typeof crowdinQaIssueQualifiers)[number];
export type CrowdinMachineTranslationQualifier =
  (typeof crowdinMachineTranslationQualifiers)[number];
export type NativeMachineTranslationQualifier = (typeof nativeMachineTranslationQualifiers)[number];

export const EMPTY_ADVANCED_QUEUE_FILTER: ContentEditorAdvancedQueueFilter = {};

export function isAdvancedQueueFilterSupportedForProvider(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native" || providerKind === "crowdin";
}

/** Crowdin labels, and on native projects the keys' tags. */
export function advancedQueueFilterSupportsLabels(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native" || providerKind === "crowdin";
}

/** Crowdin screenshots, and on native projects visual context bindings. */
export function advancedQueueFilterSupportsScreenshots(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native" || providerKind === "crowdin";
}

/** Only native projects know which screenshot matches are automatic and unreviewed. */
export function advancedQueueFilterSupportsUnreviewedScreenshots(
  providerKind: string | null | undefined,
) {
  return providerKind == null || providerKind === "native";
}

/** Only native projects keep their comments here, so only theirs can be searched. */
export function advancedQueueFilterSupportsCommentText(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native";
}

/** Only native projects compare the source texts of their strings here, or look for numbers and tags in them. */
export function advancedQueueFilterSupportsSourceText(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native";
}

/** Only jobs on native projects keep the score of the memory match they filled a string with. */
export function advancedQueueFilterSupportsMemoryMatch(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native";
}

/** Only native projects search with our own rules for whole words and regular expressions. */
export function queueSearchSupportsMatchOptions(providerKind: string | null | undefined) {
  return providerKind == null || providerKind === "native";
}

/** Partly translated or approved: some target languages are, others are not. */
export function advancedQueueFilterSupportsPartialStatuses(
  providerKind: string | null | undefined,
) {
  return providerKind == null || providerKind === "native" || providerKind === "crowdin";
}

export function catQueueFilterQueryParams(input: {
  queueFilterQualifier?: string | null;
  advancedFilter?: ContentEditorAdvancedQueueFilter | null;
}) {
  const queueAdvanced = serializeAdvancedQueueFilter(input.advancedFilter);
  return {
    ...(input.queueFilterQualifier ? { queueFilterQualifier: input.queueFilterQualifier } : {}),
    ...(queueAdvanced ? { queueAdvanced } : {}),
  };
}

export function isCatQueueFilterEmpty(filter: ContentEditorAdvancedQueueFilter | null | undefined) {
  if (!filter) {
    return true;
  }

  return Object.values(compactAdvancedQueueFilter(filter)).every((value) => value == null);
}

export function compactAdvancedQueueFilter(
  filter: ContentEditorAdvancedQueueFilter,
): ContentEditorAdvancedQueueFilter {
  const compacted: ContentEditorAdvancedQueueFilter = {};

  if (filter.addedFrom) compacted.addedFrom = filter.addedFrom;
  if (filter.addedTo) compacted.addedTo = filter.addedTo;
  if (filter.updatedFrom) compacted.updatedFrom = filter.updatedFrom;
  if (filter.updatedTo) compacted.updatedTo = filter.updatedTo;
  if (filter.includeLabelIds && filter.includeLabelIds.length > 0) {
    compacted.includeLabelMode = filter.includeLabelMode ?? "include_all";
    compacted.includeLabelIds = capLabelIds(filter.includeLabelIds);
  }
  if (filter.excludeLabelIds && filter.excludeLabelIds.length > 0) {
    compacted.excludeLabelMode = filter.excludeLabelMode ?? "exclude_all";
    compacted.excludeLabelIds = capLabelIds(filter.excludeLabelIds);
  }
  if (filter.withoutLabels === true) compacted.withoutLabels = true;
  if (filter.stringType) compacted.stringType = filter.stringType;
  if (filter.repetitions) compacted.repetitions = filter.repetitions;
  if (filter.numbers) compacted.numbers = filter.numbers;
  if (filter.inlineTags) compacted.inlineTags = filter.inlineTags;
  if (filter.memoryMatchFrom) compacted.memoryMatchFrom = filter.memoryMatchFrom;
  if (filter.memoryMatchTo) compacted.memoryMatchTo = filter.memoryMatchTo;
  if (filter.translationStatus) compacted.translationStatus = filter.translationStatus;
  if (filter.approvalStatus) compacted.approvalStatus = filter.approvalStatus;
  if (filter.qaIssues) compacted.qaIssues = filter.qaIssues;
  if (filter.qaIssueType) compacted.qaIssueType = filter.qaIssueType;
  if (filter.comments) compacted.comments = filter.comments;
  if (filter.commentText) compacted.commentText = filter.commentText;
  if (filter.screenshots) compacted.screenshots = filter.screenshots;
  if (filter.visibility) compacted.visibility = filter.visibility;
  if (filter.queries) compacted.queries = filter.queries;
  if (filter.translatedBy) compacted.translatedBy = filter.translatedBy;
  if (filter.origin) compacted.origin = filter.origin;
  if (filter.machineTranslated) compacted.machineTranslated = filter.machineTranslated;
  if (filter.statuses?.length) {
    compacted.statuses = contentEditorQueueStatuses.filter((status) =>
      filter.statuses?.includes(status),
    );
  }
  if (filter.match && Object.keys(compacted).length > 0) compacted.match = filter.match;
  if (filter.wholeWord) compacted.wholeWord = true;
  if (filter.regex) compacted.regex = true;
  if (filter.jobId) compacted.jobId = filter.jobId;

  return compacted;
}

export function serializeAdvancedQueueFilter(
  filter: ContentEditorAdvancedQueueFilter | null | undefined,
) {
  if (isCatQueueFilterEmpty(filter)) {
    return undefined;
  }

  return JSON.stringify(compactAdvancedQueueFilter(filter!));
}

/** The filter with its periods as the days they start on today. The server only knows days. */
export function withFilterDays(
  filter: ContentEditorAdvancedQueueFilter,
): ContentEditorAdvancedQueueFilter {
  return compactAdvancedQueueFilter({
    ...filter,
    addedFrom: firstDayOf(filter.addedFrom),
    updatedFrom: firstDayOf(filter.updatedFrom),
  });
}

/** The filter as a request sends it. A link or a saved view keeps `serializeAdvancedQueueFilter`. */
export function advancedQueueFilterRequestParam(
  filter: ContentEditorAdvancedQueueFilter | null | undefined,
) {
  return serializeAdvancedQueueFilter(filter && withFilterDays(filter));
}

export function parseAdvancedQueueFilter(
  value: string | null | undefined,
): ContentEditorAdvancedQueueFilter | undefined {
  if (!value?.trim()) {
    return undefined;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    return undefined;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }

  const compacted = compactAdvancedQueueFilter(
    keepValidAdvancedQueueFilterFields(raw as Record<string, unknown>),
  );
  return isCatQueueFilterEmpty(compacted) ? undefined : compacted;
}

const advancedQueueFilterLabelFields = new Set(["includeLabelIds", "excludeLabelIds"]);

/**
 * Keeps each field of a hand-edited or old filter that is still valid, as go-svc does, so one bad
 * date or unknown field drops only itself. Label lists keep their valid ids, up to the limit.
 */
function keepValidAdvancedQueueFilterFields(
  raw: Record<string, unknown>,
): ContentEditorAdvancedQueueFilter {
  const kept: Record<string, unknown> = {};
  for (const [field, fieldSchema] of Object.entries(contentEditorAdvancedQueueFilterSchema.shape)) {
    let fieldValue = raw[field];
    if (fieldValue === undefined) {
      continue;
    }
    if (advancedQueueFilterLabelFields.has(field) && Array.isArray(fieldValue)) {
      fieldValue = capLabelIds(
        fieldValue.filter((id): id is string => typeof id === "string" && isValidLabelId(id)),
      );
    }
    if (field === "statuses" && Array.isArray(fieldValue)) {
      fieldValue = fieldValue.filter((status) => contentEditorQueueStatuses.includes(status));
    }
    const parsed = fieldSchema.safeParse(fieldValue);
    if (parsed.success) {
      kept[field] = parsed.data;
    }
  }
  return kept as ContentEditorAdvancedQueueFilter;
}

const allowedQualifiers = new Set<string>([
  ...crowdinQaIssueQualifiers,
  ...translationQaScanCheckTypes,
  ...crowdinMachineTranslationQualifiers,
  ...nativeMachineTranslationQualifiers,
  ...nativeUnresolvedIssueQualifiers,
  ...translationOrigins,
]);

export function parseQueueFilterQualifier(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || (!allowedQualifiers.has(trimmed) && !isTranslatedByQualifier(trimmed))) {
    return undefined;
  }

  return trimmed;
}

export function crowdinQaQualifiersForProvider(providerKind: string | null | undefined) {
  if (providerKind === "crowdin") {
    return crowdinQaIssueQualifiers;
  }

  return translationQaScanCheckTypes;
}

export function machineTranslationQualifiersForProvider(providerKind: string | null | undefined) {
  if (providerKind === "crowdin") {
    return crowdinMachineTranslationQualifiers;
  }

  return nativeMachineTranslationQualifiers;
}

export function unresolvedIssueQualifiersForProvider(providerKind: string | null | undefined) {
  if (providerKind === "crowdin") {
    return crowdinUnresolvedIssueQualifiers;
  }

  return nativeUnresolvedIssueQualifiers;
}

/** The person's time zone, which go-svc counts the filter's days in. */
export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** The time zone go-svc counts an advanced filter's days in; nothing without a filter. */
export function advancedQueueTimeZoneParam(queueAdvanced: string | null | undefined): {
  timeZone?: string;
} {
  const timeZone = queueAdvanced ? browserTimeZone() : undefined;
  return timeZone ? { timeZone } : {};
}

export type ContentEditorCatLabel = {
  id: string;
  title: string;
};

/** Adds a tag to the filter's included tags, keeping their mode (strings must carry all of them by default). */
export function withIncludedTag(
  filter: ContentEditorAdvancedQueueFilter | undefined,
  tag: string,
): ContentEditorAdvancedQueueFilter {
  const current = filter ?? EMPTY_ADVANCED_QUEUE_FILTER;
  const tags = current.includeLabelIds ?? [];
  return compactAdvancedQueueFilter({
    ...current,
    includeLabelIds: tags.includes(tag) ? tags : [...tags, tag],
  });
}

/**
 * The filter beside a quick filter that is chosen on its own, outside the filter menu, such as in
 * the progress bar: it takes the place of the statuses, and strings have to match it.
 */
export function besideChosenQuickFilter(
  filter: ContentEditorAdvancedQueueFilter | undefined,
): ContentEditorAdvancedQueueFilter | undefined {
  const rest = compactAdvancedQueueFilter({ ...filter, statuses: undefined, match: undefined });
  return isCatQueueFilterEmpty(rest) ? undefined : rest;
}

/** What is not a filter, and stays when the filters are cleared: a key job, and how to search. */
export function advancedQueueFilterScope(
  filter: ContentEditorAdvancedQueueFilter | undefined,
): ContentEditorAdvancedQueueFilter | undefined {
  const scope = compactAdvancedQueueFilter({
    jobId: filter?.jobId,
    wholeWord: filter?.wholeWord,
    regex: filter?.regex,
  });
  return isCatQueueFilterEmpty(scope) ? undefined : scope;
}

/**
 * The filter without what the editor shows on its own: a key job's scope, how the search matches,
 * and searched tags.
 */
export function withoutShownScope(
  filter: ContentEditorAdvancedQueueFilter | undefined,
  tagsShown: boolean,
): ContentEditorAdvancedQueueFilter | undefined {
  if (!filter) {
    return undefined;
  }
  const rest = { ...filter };
  delete rest.jobId;
  delete rest.wholeWord;
  delete rest.regex;
  if (tagsShown) {
    delete rest.includeLabelIds;
    delete rest.includeLabelMode;
  }
  return rest;
}

/**
 * How many fields the filter sets. A date range counts once, whichever ends are
 * set, and so does each label list with its mode.
 */
export function countAdvancedQueueFilterFields(
  filter: ContentEditorAdvancedQueueFilter | undefined,
) {
  if (!filter) {
    return 0;
  }
  const compacted = compactAdvancedQueueFilter(filter);
  return [
    compacted.addedFrom || compacted.addedTo,
    compacted.updatedFrom || compacted.updatedTo,
    compacted.includeLabelIds,
    compacted.excludeLabelIds,
    compacted.withoutLabels,
    compacted.stringType,
    compacted.repetitions,
    compacted.numbers,
    compacted.inlineTags,
    compacted.memoryMatchFrom || compacted.memoryMatchTo,
    compacted.translationStatus,
    compacted.approvalStatus,
    compacted.qaIssues || compacted.qaIssueType,
    compacted.comments || compacted.commentText,
    compacted.screenshots,
    compacted.visibility,
    compacted.queries,
    compacted.translatedBy,
    compacted.origin,
    compacted.machineTranslated,
    compacted.statuses,
  ].filter(Boolean).length;
}
