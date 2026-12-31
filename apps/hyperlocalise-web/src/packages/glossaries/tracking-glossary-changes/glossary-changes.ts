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
import { PROJECT_ICON_COLOR_MESSAGES } from "@/packages/projects/choosing-project-icons/project-icon-picker.messages";
import { parseProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import type { TimelineAction, TimelineActor } from "@/components/ui/timeline";
import type { IntlShape, MessageDescriptor } from "react-intl";

import { readableEnumLabel } from "@/packages/glossaries/describing-terms/glossary-term-property-pickers";
import { storedGlossaryPictureId } from "@/packages/glossaries/showing-pictures/glossary-picture";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { glossaryActivityMessages as messages } from "./glossary-changes.messages";

/** One field that changed. */
export type GlossaryHistoryChange = { field: string; before?: unknown; after?: unknown };

export type GlossaryHistoryCategory =
  | "review"
  | "proposal"
  | "import"
  | "projects"
  | "settings"
  | "delete"
  | "concept"
  | "status"
  | "term";

/** Something that happened to a glossary, a concept or a term. */
export type GlossaryHistoryEvent = {
  id: string;
  /** Null for a change to the glossary itself. */
  conceptId: string | null;
  /** Null for a change to a whole concept. */
  termId: string | null;
  eventType: string;
  actorUserId: string | null;
  actorDisplayName: string;
  actorAvatarUrl?: string | null;
  reason: string | null;
  changedFields: string[];
  changes: GlossaryHistoryChange[];
  /** More about some types, such as the file of an import. */
  attributes: Record<string, unknown>;
  category?: string;
  primaryTerm?: string | null;
  term?: string | null;
  locale?: string | null;
  conceptExists?: boolean;
  /** Whether this change can be taken back. */
  restorable?: boolean;
  /** Whether the values this change made can be put back, because others came after it. */
  versionRestorable?: boolean;
  occurredAt: string;
};

export const CATEGORY_BADGES: Record<
  GlossaryHistoryCategory,
  { message: MessageDescriptor; intent: SemanticIntent }
> = {
  review: { message: messages.categoryReview, intent: "success" },
  proposal: { message: messages.categoryProposal, intent: "warning" },
  import: { message: messages.categoryImport, intent: "primary" },
  projects: { message: messages.categoryProjects, intent: "neutral" },
  settings: { message: messages.categorySettings, intent: "neutral" },
  delete: {
    message: messages.categoryDelete,
    intent: "destructive",
  },
  concept: { message: messages.categoryConcept, intent: "neutral" },
  status: { message: messages.categoryStatus, intent: "warning" },
  term: { message: messages.categoryTerm, intent: "neutral" },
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
  icon: messages.fieldIcon,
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
/** Text nobody reads word by word. */
const REFERENCE_FIELDS = new Set(["conceptId", "url", "figure"]);

export function glossaryFieldLabel(field: string, intl: IntlShape) {
  const message = FIELD_MESSAGES[field];
  return message ? intl.formatMessage(message) : field;
}

/** An icon by its name, as the icon picker names it, or its emoji, with its color. */
function iconValue(value: unknown, intl: IntlShape) {
  const icon = parseProjectIcon(value);
  if (!icon) return intl.formatMessage(messages.valueAutomaticIcon);
  return intl.formatMessage(messages.valueIcon, {
    icon: icon.type === "emoji" ? icon.emoji : icon.name.replaceAll("-", " "),
    color: intl.formatMessage(PROJECT_ICON_COLOR_MESSAGES[icon.color]),
  });
}

/** An uploaded picture, by the start of its id, because its full id says nothing to people. */
function pictureValue(value: string, intl: IntlShape) {
  const id = storedGlossaryPictureId(value);
  return id
    ? intl.formatMessage(messages.valuePicture, { code: id.replace("file_", "").slice(0, 6) })
    : value;
}

/** A field value as people read it: languages by name, switches as On and Off. */
export function glossaryFieldValue(field: string, value: unknown, intl: IntlShape): string {
  if (field === "icon") return iconValue(value, intl);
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
    if (field === "figure") return pictureValue(value, intl);
    if (LOCALE_FIELDS.has(field)) return formatLocaleDisplayName(intl, value);
    return ENUM_FIELDS.has(field) ? readableEnumLabel(value) : value;
  }
  return typeof value === "number" ? intl.formatNumber(value) : JSON.stringify(value);
}

/** Whether a field holds text people write, where a change is shown word by word. */
export function isGlossaryTextField(field: string, ...values: unknown[]) {
  return (
    !ENUM_FIELDS.has(field) &&
    !LOCALE_FIELDS.has(field) &&
    !REFERENCE_FIELDS.has(field) &&
    values.every((value) => value == null || typeof value === "string")
  );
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
export function glossaryImportRunId(event: GlossaryHistoryEvent) {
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
export function describeGlossaryEvent(event: GlossaryHistoryEvent, intl: IntlShape): string {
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

/** What was done, for the picture beside a change. */
export function glossaryEventAction({
  eventType,
  attributes,
  category,
}: GlossaryHistoryEvent): TimelineAction {
  if (attributes.restoredFromEventId) return "restore";
  switch (eventType) {
    case "reviewed":
      return attributes.decision === "reject" ? "fail" : "approve";
    case "proposed":
    case "created":
      return "add";
    case "imported":
      return "import";
    case "deleted":
      return "remove";
    default:
      return category === "projects" ? "assign" : "edit";
  }
}

/** Who made a change. */
export function glossaryEventActor(event: GlossaryHistoryEvent): TimelineActor {
  return {
    kind: "user",
    name: event.actorDisplayName,
    userId: event.actorUserId,
    avatarUrl: event.actorAvatarUrl,
  };
}

/**
 * How to go back from a change. `version` puts back the values the change made, when others came
 * after it. `undo` takes the newest change back, or brings a deleted term back.
 */
export type GlossaryWayBack = "version" | "undo";

export function glossaryWayBack(event: GlossaryHistoryEvent): GlossaryWayBack | null {
  if (event.versionRestorable) return "version";
  return event.restorable ? "undo" : null;
}
