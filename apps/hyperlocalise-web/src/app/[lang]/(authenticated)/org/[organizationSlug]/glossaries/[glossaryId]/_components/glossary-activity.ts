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
import type { IntlShape, MessageDescriptor } from "react-intl";

import { readableEnumLabel } from "@/components/glossary/glossary-term-property-pickers";
import type { GlossaryHistoryEventRecord } from "@/lib/glossary/glossary-api.schema";
import type { GlossaryHistoryCategory } from "@/lib/go-svc/go-svc-client.types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { glossaryActivityMessages as messages } from "./glossary-activity.messages";

export type GlossaryHistoryChange = GlossaryHistoryEventRecord["changes"][number];

export const CATEGORY_BADGES: Record<
  GlossaryHistoryCategory,
  { message: MessageDescriptor; className: string }
> = {
  review: { message: messages.categoryReview, className: "bg-success-muted text-success" },
  proposal: { message: messages.categoryProposal, className: "bg-warning-muted text-warning" },
  import: { message: messages.categoryImport, className: "bg-primary-muted text-primary" },
  projects: { message: messages.categoryProjects, className: "bg-muted text-foreground" },
  settings: { message: messages.categorySettings, className: "bg-muted text-foreground" },
  delete: {
    message: messages.categoryDelete,
    className: "bg-destructive-muted text-destructive",
  },
  concept: { message: messages.categoryConcept, className: "bg-muted text-foreground" },
  status: { message: messages.categoryStatus, className: "bg-warning-muted text-warning" },
  term: { message: messages.categoryTerm, className: "bg-muted text-foreground" },
};

const FIELD_MESSAGES: Record<string, MessageDescriptor> = {
  primaryTerm: messages.fieldPrimaryTerm,
  subject: messages.fieldSubject,
  definition: messages.fieldDefinition,
  translatable: messages.fieldTranslatable,
  note: messages.fieldNote,
  url: messages.fieldUrl,
  figure: messages.fieldFigure,
  locale: messages.fieldLocale,
  term: messages.fieldTerm,
  description: messages.fieldDescription,
  partOfSpeech: messages.fieldPartOfSpeech,
  gender: messages.fieldGender,
  termType: messages.fieldTermType,
  lemma: messages.fieldLemma,
  pronunciation: messages.fieldPronunciation,
  status: messages.fieldStatus,
  caseSensitive: messages.fieldCaseSensitive,
  includeWordForms: messages.fieldIncludeWordForms,
  forbidden: messages.fieldForbidden,
  provenance: messages.fieldProvenance,
  reviewStatus: messages.fieldReviewStatus,
  name: messages.fieldName,
  sourceLocale: messages.fieldSourceLocale,
  defaultIncludeWordForms: messages.fieldDefaultIncludeWordForms,
  defaultCaseSensitive: messages.fieldDefaultCaseSensitive,
  requiredLocales: messages.fieldRequiredLocales,
  allowProposals: messages.fieldAllowProposals,
};

const ENUM_FIELDS = new Set([
  "status",
  "reviewStatus",
  "partOfSpeech",
  "gender",
  "termType",
  "provenance",
]);
const LOCALE_FIELDS = new Set(["locale", "sourceLocale"]);

export function glossaryFieldLabel(field: string, intl: IntlShape) {
  const message = FIELD_MESSAGES[field];
  return message ? intl.formatMessage(message) : field;
}

/** A field value as people read it: languages by name, switches as On and Off. */
export function glossaryFieldValue(field: string, value: unknown, intl: IntlShape): string {
  if (value === null || value === undefined || value === "") {
    return intl.formatMessage(messages.valueEmpty);
  }
  if (typeof value === "boolean") {
    return intl.formatMessage(value ? messages.valueOn : messages.valueOff);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return intl.formatMessage(messages.valueEmpty);
    return intl.formatList(
      value.map((item) =>
        field === "requiredLocales" ? formatLocaleDisplayName(intl, String(item)) : String(item),
      ),
      { type: "conjunction" },
    );
  }
  if (typeof value === "string") {
    if (LOCALE_FIELDS.has(field)) return formatLocaleDisplayName(intl, value);
    return ENUM_FIELDS.has(field) ? readableEnumLabel(value) : value;
  }
  return typeof value === "number" ? intl.formatNumber(value) : JSON.stringify(value);
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function count(attributes: Record<string, unknown>, key: string) {
  const value = attributes[key];
  return typeof value === "number" ? value : 0;
}

function projectNames(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) => {
    const name =
      item && typeof item === "object" ? text((item as Record<string, unknown>).projectName) : "";
    return name ? [name] : [];
  });
}

/** The import run an import event reports on, or null for one without a report page. */
export function glossaryImportRunId(event: GlossaryHistoryEventRecord) {
  return event.eventType === "imported" ? text(event.attributes.runId) || null : null;
}

function describeProjects(attributes: Record<string, unknown>, intl: IntlShape) {
  const parts = (
    [
      ["attached", messages.projectsAttached],
      ["detached", messages.projectsDetached],
      ["reordered", messages.projectsReordered],
    ] as const
  ).flatMap(([key, message]) => {
    const names = projectNames(attributes[key]);
    return names.length > 0
      ? [intl.formatMessage(message, { projects: intl.formatList(names, { type: "conjunction" }) })]
      : [];
  });
  return parts.length > 0 ? parts.join(" · ") : intl.formatMessage(messages.projectsChanged);
}

/** One history event as one line of text, without the name of the person. */
export function describeGlossaryEvent(event: GlossaryHistoryEventRecord, intl: IntlShape): string {
  const { attributes, changes } = event;
  const untitled = intl.formatMessage(messages.untitledTerm);
  const concept = event.primaryTerm || untitled;
  const term = event.term || untitled;
  const language = event.locale ? formatLocaleDisplayName(intl, event.locale) : "";
  const aboutTerm = event.termId !== null;
  const restored = Boolean(attributes.restoredFromEventId);
  const fields = intl.formatList(
    event.changedFields.map((field) => glossaryFieldLabel(field, intl)),
    { type: "conjunction" },
  );

  switch (event.eventType) {
    case "reviewed":
      return intl.formatMessage(
        attributes.decision === "reject" ? messages.rejectedTerm : messages.approvedTerm,
        { term, language },
      );
    case "proposed":
      return intl.formatMessage(messages.proposedTerm, { term, language, concept });
    case "imported": {
      const filename = text(attributes.filename);
      const counts = {
        created: count(attributes, "created"),
        updated: count(attributes, "updated"),
      };
      return filename
        ? intl.formatMessage(messages.importedFile, { filename, ...counts })
        : intl.formatMessage(messages.importedTerms, counts);
    }
    case "projects_changed":
      return describeProjects(attributes, intl);
    case "settings_changed":
      return intl.formatMessage(messages.settingsChanged, { fields });
    case "deleted":
      return aboutTerm
        ? intl.formatMessage(messages.termDeleted, { term, language })
        : intl.formatMessage(messages.conceptDeleted, { concept });
    case "created":
      if (!aboutTerm) return intl.formatMessage(messages.conceptCreated, { concept });
      return restored
        ? intl.formatMessage(messages.termRestored, { term, language })
        : intl.formatMessage(messages.termCreated, { term, language, concept });
    case "updated":
      if (restored) {
        return aboutTerm
          ? intl.formatMessage(messages.termRestored, { term, language })
          : intl.formatMessage(messages.conceptRestored, { concept });
      }
      if (!aboutTerm) return intl.formatMessage(messages.conceptUpdated, { fields, concept });
      return describeTermUpdate(changes, { term, language, fields }, intl);
    default:
      return intl.formatMessage(messages.unknownEvent);
  }
}

function describeTermUpdate(
  changes: GlossaryHistoryChange[],
  { term, language, fields }: { term: string; language: string; fields: string },
  intl: IntlShape,
) {
  const change = (field: string) => changes.find((item) => item.field === field);
  // Marking a term forbidden can change its status too; forbidden is what people see.
  const forbidden = change("forbidden");
  if (forbidden && changes.every(({ field }) => field === "forbidden" || field === "status")) {
    return intl.formatMessage(forbidden.after ? messages.termForbidden : messages.termAllowed, {
      term,
    });
  }
  if (changes.length === 1) {
    const [only] = changes;
    if (only!.field === "status") {
      return intl.formatMessage(messages.statusChanged, {
        term,
        before: glossaryFieldValue("status", only!.before, intl),
        after: glossaryFieldValue("status", only!.after, intl),
      });
    }
    if (only!.field === "term") {
      return intl.formatMessage(messages.termRenamed, {
        before: text(only!.before),
        after: text(only!.after),
        language,
      });
    }
  }
  return intl.formatMessage(messages.termUpdated, { fields, term });
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function glossaryDayLabel(value: string, intl: IntlShape, now = new Date()) {
  const date = new Date(value);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (dayKey(date) === dayKey(now)) return intl.formatMessage(messages.today);
  if (dayKey(date) === dayKey(yesterday)) return intl.formatMessage(messages.yesterday);
  return intl.formatDate(date, { dateStyle: "full" });
}

/** Splits events, newest first, into one group per day in the reader's time zone. */
export function groupGlossaryEventsByDay<Event extends { occurredAt: string }>(events: Event[]) {
  const days: { key: string; occurredAt: string; events: Event[] }[] = [];
  for (const event of events) {
    const key = dayKey(new Date(event.occurredAt));
    const last = days.at(-1);
    if (last?.key === key) last.events.push(event);
    else days.push({ key, occurredAt: event.occurredAt, events: [event] });
  }
  return days;
}

/** A run of similar entries longer than this is cut to its first ones. */
export const HISTORY_RUN_LIMIT = 4;
const HISTORY_RUN_SHOWN = 2;

export type GlossaryHistoryRun = {
  id: string;
  shown: GlossaryHistoryEventRecord[];
  hidden: GlossaryHistoryEventRecord[];
};

/**
 * Groups neighbouring changes one person made of one kind on one day, and hides most of a long
 * run, so a bulk edit does not push everything else off the page.
 */
export function collapseGlossaryHistoryRuns(
  events: GlossaryHistoryEventRecord[],
): GlossaryHistoryRun[] {
  const runs: { key: string; events: GlossaryHistoryEventRecord[] }[] = [];
  for (const event of events) {
    const key = [
      event.actorUserId ?? event.actorDisplayName,
      event.category ?? event.eventType,
      dayKey(new Date(event.occurredAt)),
    ].join("|");
    const last = runs.at(-1);
    if (last?.key === key) last.events.push(event);
    else runs.push({ key, events: [event] });
  }
  return runs.map((run) => {
    const cut = run.events.length > HISTORY_RUN_LIMIT ? HISTORY_RUN_SHOWN : run.events.length;
    return {
      id: run.events[0]!.id,
      shown: run.events.slice(0, cut),
      hidden: run.events.slice(cut),
    };
  });
}
