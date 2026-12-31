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
import { SUPPORTED_APP_LOCALES, type AppLocale } from "@/lib/app-i18n/locales";
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import { NOTIFICATION_TYPE_GROUPS } from "./notification-choices";

/**
 * What workspaces may write in their notification emails. go-svc checks a save by the same rules
 * (`settings-notification-emails.go`), and a test beside this file compares the two.
 */

/** For readers whose language has no text of its own. */
export const EVERY_LANGUAGE = "all";
export type NotificationEmailLocale = AppLocale | typeof EVERY_LANGUAGE;

export const NOTIFICATION_EMAIL_LOCALES: readonly NotificationEmailLocale[] = [
  EVERY_LANGUAGE,
  ...SUPPORTED_APP_LOCALES,
];

export const EMAIL_SUBJECT_MAX_LENGTH = 200;
export const EMAIL_MESSAGE_MAX_LENGTH = 2000;

/** Written as `{{due}}` in a text, and filled in for each email. */
export type EmailVariable =
  | "recipient"
  | "title"
  | "actor"
  | "project"
  | "words"
  | "due"
  | "workspace";

/** Emails about something a person did. The others name nobody. */
const TYPES_WITH_ACTOR: ReadonlySet<IssueNotificationType> = new Set([
  "mentioned",
  "comment",
  "comment_resolved",
  "assigned",
  "assignee_changed",
  "status_changed",
  "source_mistake_raised",
  "query_answered",
  "sent_back",
  "job_declined",
  "job_late",
  "glossary_proposal_approved",
  "glossary_proposal_rejected",
]);

/** Emails about a task that is new to its reader. Only these carry its size. */
const TYPES_WITH_WORD_COUNT: ReadonlySet<IssueNotificationType> = new Set([
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
  "job_available",
]);

const TYPES_WITH_DUE_DATE: ReadonlySet<IssueNotificationType> = new Set([
  "job_assigned",
  "job_ready_for_review",
  "job_opened",
  "job_available",
  "job_due_changed",
  "approval_requested",
  "approval_due_soon",
  "project_due_soon",
  "project_overdue",
]);

/** What these are about is the project itself, or belongs to no project. */
const TYPES_WITHOUT_PROJECT: ReadonlySet<IssueNotificationType> = new Set([
  "approval_requested",
  "approval_due_soon",
  "glossary_proposal_approved",
  "glossary_proposal_rejected",
  "glossary_proposals_waiting",
  "guideline_source_failed",
  "project_due_soon",
  "project_overdue",
  "qa_errors_increased",
  "qa_scan_failed",
]);

/** Warnings about the workspace itself go to its admins, always in our words. */
export function hasOwnEmailText(type: IssueNotificationType): boolean {
  return NOTIFICATION_TYPE_GROUPS[type] !== "workspace";
}

export function isNotificationEmailType(value: string): value is IssueNotificationType {
  return (
    Object.hasOwn(NOTIFICATION_TYPE_GROUPS, value) &&
    hasOwnEmailText(value as IssueNotificationType)
  );
}

export function emailVariables(type: IssueNotificationType): EmailVariable[] {
  return [
    "recipient",
    "title",
    ...(TYPES_WITH_ACTOR.has(type) ? (["actor"] as const) : []),
    ...(TYPES_WITHOUT_PROJECT.has(type) ? [] : (["project"] as const)),
    ...(TYPES_WITH_WORD_COUNT.has(type) ? (["words"] as const) : []),
    ...(TYPES_WITH_DUE_DATE.has(type) ? (["due"] as const) : []),
    "workspace",
  ];
}

const VARIABLE = /\{\{([^{}]*)\}\}/g;

/** Endings that mail apps turn into a link by themselves, such as "example.com". */
export const LINKED_ENDINGS: readonly string[] =
  "ai app au biz br ca click cloud cn co com de dev dk es eu fr gg gl in info io it jp kr link live ly me net nl online org page ph ru shop site th tk top uk us vn xyz".split(
    " ",
  );

/**
 * The first web address in a text, also one that mail apps would make a link of. Emails come from
 * our own address, so a link in them would look like ours. An email address is fine.
 */
function webAddressIn(text: string): string | null {
  const scheme = /[\p{L}\p{N}]*:\/\/\S*/u.exec(text);
  if (scheme) return scheme[0];
  for (const [word] of text.matchAll(/[\p{L}\p{N}@._-]+/gu)) {
    if (word.includes("@")) continue;
    const name = word.replace(/\.+$/, "").toLowerCase();
    const parts = name.split(".");
    if (parts.length < 2 || parts.includes("")) continue;
    if (parts[0] === "www" || LINKED_ENDINGS.includes(parts.at(-1)!))
      return word.replace(/\.+$/, "");
  }
  return null;
}

export type EmailTextProblem =
  | { kind: "too_long"; limit: number }
  | { kind: "web_address"; found: string }
  | { kind: "unknown_variable"; found: string };

export function emailTextProblem(
  field: "subject" | "message",
  text: string,
  type: IssueNotificationType,
): EmailTextProblem | null {
  const limit = field === "subject" ? EMAIL_SUBJECT_MAX_LENGTH : EMAIL_MESSAGE_MAX_LENGTH;
  if (Array.from(text).length > limit) return { kind: "too_long", limit };
  const address = webAddressIn(text);
  if (address) return { kind: "web_address", found: address };
  const known: string[] = emailVariables(type);
  for (const [found, name] of text.matchAll(VARIABLE)) {
    if (!known.includes(name!.trim())) return { kind: "unknown_variable", found };
  }
  return null;
}

/** The text of one email. A value never fills in another: they are put in all at once. */
export function fillEmailText(
  text: string,
  values: Partial<Record<EmailVariable, string>>,
): string {
  return text.replaceAll(
    VARIABLE,
    (written, name: string) => values[name.trim() as EmailVariable] ?? written,
  );
}

export type NotificationEmailText = { subject: string; message: string };

export type SavedNotificationEmailText = NotificationEmailText & {
  type: IssueNotificationType;
  locale: string;
};

/** The text for one reader: the one in their language, else the one for every language. */
export function emailTextFor(
  texts: readonly SavedNotificationEmailText[],
  type: IssueNotificationType,
  locale: AppLocale,
): NotificationEmailText | null {
  const written = texts.filter(
    (text) => text.type === type && (text.subject.trim() || text.message.trim()),
  );
  return (
    written.find((text) => text.locale === locale) ??
    written.find((text) => text.locale === EVERY_LANGUAGE) ??
    null
  );
}
