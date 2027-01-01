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
import type { IntlShape } from "@formatjs/intl";

import { DEFAULT_APP_LOCALE, type AppLocale } from "@/lib/app-i18n/locales";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { formatAutoTopupFailure } from "@/lib/billing/auto-topup-failure";
import type { UserHourCycle } from "@/lib/database/schema/user-preferences";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { getLocaleLabel } from "@/lib/i18n/locales";
import { calendarDaysBetween } from "@/lib/time-zone/calendar-day";
import { formattingLocaleForHourCycle } from "@/lib/user-preferences/user-preferences";

import type {
  EmailNotificationItem,
  EmailNotificationSubjectKind,
} from "./issue-inbox-notifications-email";
import { arrangeNotifications } from "./notification-looks";

/** How the person who gets the email reads it, from their Preferences. */
export type EmailReader = {
  locale: AppLocale;
  timeZone: string;
  hourCycle: UserHourCycle;
};

/** For someone who never opened Preferences. */
export const DEFAULT_EMAIL_READER: EmailReader = {
  locale: DEFAULT_APP_LOCALE,
  timeZone: "UTC",
  hourCycle: "h12",
};

/** Room for the words around it in the list of a mail app. */
const SUBJECT_TITLE_LENGTH = 80;

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** A title for a subject line: one line, and never longer than a mail app shows. */
export function oneLineTitle(title: string): string {
  const characters = [...segmenter.segment(title.replaceAll(/\s+/g, " ").trim())];
  if (characters.length <= SUBJECT_TITLE_LENGTH) {
    return characters.map(({ segment }) => segment).join("");
  }
  const start = characters.slice(0, SUBJECT_TITLE_LENGTH - 1).map(({ segment }) => segment);
  return `${start.join("").trimEnd()}…`;
}

export type EmailCopy = ReturnType<typeof createEmailCopy>;

/** Everything the notification email says, in its reader's language and time zone. */
export function createEmailCopy(reader: EmailReader = DEFAULT_EMAIL_READER) {
  const intl = getIntlShape(reader.locale);
  const dates = new Intl.DateTimeFormat(
    formattingLocaleForHourCycle(reader.locale, reader.hourCycle),
    {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: reader.timeZone,
      timeZoneName: "short",
    },
  );
  const date = (value: string) => dates.format(new Date(value));
  // The zone is named only when it may not be the reader's: UTC is what we use until they pick one.
  const ownDates = new Intl.DateTimeFormat(
    formattingLocaleForHourCycle(reader.locale, reader.hourCycle),
    {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: reader.timeZone,
      ...(reader.timeZone === DEFAULT_EMAIL_READER.timeZone ? { timeZoneName: "short" } : {}),
    },
  );
  /** "Tomorrow, Dec 29, 5:00 PM". The date stays, because an email can be read days later. */
  const nearDate = (value: string, now: Date) => {
    const text = ownDates.format(new Date(value));
    const days = calendarDaysBetween(now, value, reader.timeZone);
    if (days === 0) {
      return intl.formatMessage(
        {
          defaultMessage: "Today, {date}",
          id: "Csit2pNTVv",
          description:
            "When a job is due, in a notification email. date is such as Dec 28, 5:00 PM",
        },
        { date: text },
      );
    }
    if (days === 1) {
      return intl.formatMessage(
        {
          defaultMessage: "Tomorrow, {date}",
          id: "Qg3bwZ0mJ0",
          description:
            "When a job is due, in a notification email. date is such as Dec 29, 5:00 PM",
        },
        { date: text },
      );
    }
    return text;
  };

  return {
    locale: reader.locale,
    /** The subject line and the heading: what happened when it is one thing, else how many. */
    subject: (items: EmailNotificationItem[], now = new Date()) => {
      if (items.length === 1) return items[0]!.ownText?.subject ?? oneSubject(intl, items[0]!);
      const { needsYou, other, late } = arrangeNotifications(items, now);
      return digestHeading(intl, { needsYou: needsYou.length, other: other.length, late });
    },
    /** Fills in `{{words}}` in a workspace's own words, with its unit: "1,240 words". */
    words: (item: EmailNotificationItem) =>
      item.wordCount == null
        ? intl.formatMessage({
            defaultMessage: "no word count",
            id: "wNdu9DPCgR",
            description:
              "Stands for the word count of a job whose words are not counted, inside a sentence of a notification email",
          })
        : wordsText(intl, item.wordCount),
    /** Fills in `{{due}}` in a workspace's own words. */
    due: (item: EmailNotificationItem) =>
      item.dueAt
        ? date(item.dueAt)
        : intl.formatMessage({
            defaultMessage: "no due date",
            id: "3ExbUn84Fu",
            description:
              "Stands for the due date of a job without one, inside a sentence of a notification email",
          }),
    summary: (item: EmailNotificationItem) => summaryOf(intl, item, date),
    /** How much a new task is and when it is due, under its summary. Null for the others. */
    detail: (item: EmailNotificationItem) => newTaskDetail(intl, item, date),
    /** Who did what, for the updates that have no summary. */
    sentence: <T>(item: EmailNotificationItem, tags: SentenceTags<T>) =>
      sentenceOf(intl as unknown as IntlShape<T>, item, tags),
    status: (item: EmailNotificationItem) => statusOf(intl, item),
    openLabel: (item: EmailNotificationItem) => openLabelOf(intl, item),
    reason: (item: EmailNotificationItem) => reasonOf(intl, item),
    note: (item: EmailNotificationItem) => noteOf(intl, item, date),
    facts: factLabels(intl),
    nearDate,
    /** "Due Dec 29, 5:00 PM", among other facts on one line. */
    dueOn: (value: string) => dueText(intl, ownDates.format(new Date(value))),
    /** The day an email with several updates is about: "Monday, Dec 28". */
    today: (now: Date) =>
      intl.formatDate(now, {
        weekday: "long",
        month: "short",
        day: "numeric",
        timeZone: reader.timeZone,
      }),
    language: (locale: string) => getLocaleLabel(locale, reader.locale),
    number: (value: number) => intl.formatNumber(value),
    isUnknownActor: (name: string) => name === unknownActorName(intl),
    needsYou: intl.formatMessage({
      defaultMessage: "Needs you",
      id: "Yqkc2x11F9",
      description: "Heading in an email with several updates, over the ones that ask for work",
    }),
    other: intl.formatMessage({
      defaultMessage: "Other",
      id: "j05Wf0oRbY",
      description:
        "Heading in an email with several updates, over the ones that ask for nothing urgent",
    }),
    more: (count: number) =>
      intl.formatMessage(
        {
          defaultMessage: "{count, plural, one {# more} other {# more}}",
          id: "m/fqEcdfP2",
          description:
            "Last line of a long list in a notification email or Slack message: how many languages or updates are not listed",
        },
        { count },
      ),
    onHyperlocalise: intl.formatMessage({
      defaultMessage: "on Hyperlocalise",
      id: "nZcDgT9jw6",
      description: "Follows the name of a workspace at the top of an email, such as Acme",
    }),
    onceADay: intl.formatMessage({
      defaultMessage: "You get this email once a day.",
      id: "wVZrwOspcz",
      description: "Last line of a daily email. A link to the notification settings follows it",
    }),
    changeEmails: intl.formatMessage({
      defaultMessage: "Change what you get, or unsubscribe",
      id: "opSw1bRZh6",
      description: "Link at the end of a notification email that opens the notification settings",
    }),
  };
}

/** What happened, in a few words. It stands in the color of its icon, above or before the title. */
function statusOf(intl: IntlShape, item: EmailNotificationItem): string {
  const actor = item.actorName;
  switch (item.type) {
    case "job_due_changed":
      return item.dueAt
        ? intl.formatMessage({
            defaultMessage: "New due date",
            id: "VQlscm0GM7",
            description:
              "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
          })
        : intl.formatMessage({
            defaultMessage: "No longer has a due date",
            id: "+KcuBHVfxF",
            description:
              "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
          });
    case "job_assigned":
      return intl.formatMessage({
        defaultMessage: "New job",
        id: "iIF9tp0+8d",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_ready_for_review":
      return intl.formatMessage({
        defaultMessage: "Needs your review",
        id: "29ZJJEKrT1",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_opened":
      return intl.formatMessage({
        defaultMessage: "You can start now",
        id: "+x3mrkUyOv",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_available":
      return intl.formatMessage({
        defaultMessage: "You can claim this job",
        id: "xU5St1rbGe",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_unclaimed":
      return intl.formatMessage({
        defaultMessage: "Nobody has claimed this job yet",
        id: "5x6a0yMxET",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_declined":
      return intl.formatMessage(
        {
          defaultMessage: "Declined by {actor}",
          id: "E595lLXUE/",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "job_completed":
      return intl.formatMessage({
        defaultMessage: "Job done",
        id: "QkKXzCPR2z",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_cancelled":
      return intl.formatMessage({
        defaultMessage: "Job cancelled",
        id: "qcn51wLsji",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_due_soon":
      return intl.formatMessage({
        defaultMessage: "Due soon",
        id: "rBTGDtnkqQ",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_overdue":
      return intl.formatMessage({
        defaultMessage: "Overdue",
        id: "L4ytHqqdbh",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_marked_urgent":
      return intl.formatMessage({
        defaultMessage: "Urgent",
        id: "s/KsOegVJf",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "job_late":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} is late",
          id: "FghQJHTQFG",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "job_failed":
      return intl.formatMessage({
        defaultMessage: "Job failed",
        id: "m2lfcmFgok",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "sent_back":
      return intl.formatMessage(
        {
          defaultMessage: "Sent back by {actor}",
          id: "WoanAtagsi",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "source_changed":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {Source text changed} other {Source text changed in # strings}}",
          id: "aFAspL4O75",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { count: item.stringCount ?? 1 },
      );
    case "approval_requested":
      return intl.formatMessage({
        defaultMessage: "Waiting for your approval",
        id: "4z7a1DSdWg",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "approval_due_soon":
      return intl.formatMessage({
        defaultMessage: "Still waiting for your approval",
        id: "yiKKfnNseR",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "mentioned":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} mentioned you",
          id: "qtVKdXnTJl",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "comment":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} commented",
          id: "x5UAn9nTMt",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "comment_resolved":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} resolved the comments",
          id: "ASkw8dFMPf",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "assigned":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} assigned you this query",
          id: "SYfXabxCI3",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "assignee_changed":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} changed the assignee",
          id: "+h0JUet9Td",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "status_changed":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} changed the status",
          id: "OH10ErGs9S",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "source_mistake_raised":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} raised a source mistake",
          id: "9SXgKROOOX",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "query_answered":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} answered your query",
          id: "at56fYELsQ",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "qa_errors_increased":
      return intl.formatMessage(
        {
          defaultMessage: "{count, plural, one {# new QA error} other {# new QA errors}}",
          id: "Vsj065tz5N",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { count: item.errorsChange ?? 0 },
      );
    case "qa_scan_failed":
      return intl.formatMessage({
        defaultMessage: "QA scan failed",
        id: "YNmHEoFuRA",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "glossary_proposal_approved":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} approved your term",
          id: "sPbcx5XfaQ",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "glossary_proposal_rejected":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} rejected your term",
          id: "HSgoaTSnfU",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "glossary_proposals_waiting":
      return intl.formatMessage(
        {
          defaultMessage: "{count, plural, one {# term to review} other {# terms to review}}",
          id: "lPZWuLaI8R",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { count: item.proposalCount ?? 1 },
      );
    case "guideline_source_failed":
      return intl.formatMessage({
        defaultMessage: "The linked page can't be read",
        id: "jiWWAYr40x",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "project_due_soon":
      return intl.formatMessage({
        defaultMessage: "Project due soon",
        id: "tiPCcLk0jM",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "project_overdue":
      return intl.formatMessage({
        defaultMessage: "Project overdue",
        id: "fI0slhWZxS",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "run_failed":
      return intl.formatMessage({
        defaultMessage: "The latest run failed",
        id: "5rCvzttR9M",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "ai_credit_low":
      return intl.formatMessage({
        defaultMessage: "AI credit is low",
        id: "dUjVKbCF91",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "ai_credit_used_up":
      return intl.formatMessage({
        defaultMessage: "AI credit is used up",
        id: "D4pyHXMDru",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "auto_topup_failed":
      return intl.formatMessage({
        defaultMessage: "Auto top-up failed",
        id: "ZNEavm2UZ1",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "plan_change_requested":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for a bigger plan",
          id: "TkZQBrClRg",
          description:
            "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
        },
        { actor },
      );
    case "webhook_stopped":
      return intl.formatMessage({
        defaultMessage: "Webhook switched off",
        id: "Y/+OnJG1Zu",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    case "content_sync_failed":
      return intl.formatMessage({
        defaultMessage: "The latest sync failed",
        id: "IDsIwYm1bN",
        description:
          "What happened, in a few words, above the name of the job, string or other thing in a notification email. Also shown in Slack",
      });
    default:
      return assertNever(item.type);
  }
}

/** The button: it names what it opens. */
function openLabelOf(intl: IntlShape, item: EmailNotificationItem): string {
  switch (item.type) {
    case "comment":
    case "mentioned":
      if (item.isJobComment) {
        return intl.formatMessage({
          defaultMessage: "Open the job",
          id: "1ljkv6RjdP",
          description:
            "Button of a notification email or Slack message. It opens what the message is about",
        });
      }
      return isAboutString(item)
        ? intl.formatMessage({
            defaultMessage: "Open the string",
            id: "tzNToLg8Dg",
            description:
              "Button of a notification email or Slack message. It opens what the message is about",
          })
        : intl.formatMessage({
            defaultMessage: "Open the query",
            id: "dsLmGFV0BT",
            description:
              "Button of a notification email or Slack message. It opens what the message is about",
          });
    case "assigned":
    case "assignee_changed":
    case "status_changed":
    case "source_mistake_raised":
      return intl.formatMessage({
        defaultMessage: "Open the query",
        id: "dsLmGFV0BT",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "query_answered":
      return intl.formatMessage({
        defaultMessage: "Read the answer",
        id: "4yhwY8ZO+c",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "sent_back":
    case "comment_resolved":
      return intl.formatMessage({
        defaultMessage: "Open the string",
        id: "tzNToLg8Dg",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "source_changed":
      return intl.formatMessage({
        defaultMessage: "Open the strings",
        id: "Bt269V+i5C",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "qa_errors_increased":
    case "qa_scan_failed":
      return intl.formatMessage({
        defaultMessage: "Open QA",
        id: "oW8YfW476h",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "glossary_proposal_approved":
    case "glossary_proposal_rejected":
      return intl.formatMessage({
        defaultMessage: "Open the glossary",
        id: "i/JjNPM9h7",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "glossary_proposals_waiting":
      return intl.formatMessage({
        defaultMessage: "Review the terms",
        id: "dPfWvzathK",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "approval_requested":
    case "approval_due_soon":
      return intl.formatMessage({
        defaultMessage: "Open the request",
        id: "dckh6MiWPW",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "run_failed":
      return intl.formatMessage({
        defaultMessage: "Open the run",
        id: "rUDaW4InFY",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "guideline_source_failed":
      return intl.formatMessage({
        defaultMessage: "Open the guideline",
        id: "DFFO27ybTI",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "project_due_soon":
    case "project_overdue":
      return intl.formatMessage({
        defaultMessage: "Open the project",
        id: "mL82ttulH8",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "ai_credit_low":
    case "ai_credit_used_up":
    case "auto_topup_failed":
    case "plan_change_requested":
      return intl.formatMessage({
        defaultMessage: "Open Billing",
        id: "vYfZX0SarA",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "webhook_stopped":
      return intl.formatMessage({
        defaultMessage: "Open webhooks",
        id: "Px00zJSoCB",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    case "content_sync_failed":
      return intl.formatMessage({
        defaultMessage: "Open the sync",
        id: "f/89wufp3L",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
    default:
      return intl.formatMessage({
        defaultMessage: "Open the job",
        id: "1ljkv6RjdP",
        description:
          "Button of a notification email or Slack message. It opens what the message is about",
      });
  }
}

/** Why the reader gets this. Null where more than one thing can be the reason. */
function reasonOf(intl: IntlShape, item: EmailNotificationItem): string | null {
  switch (item.type) {
    case "job_assigned":
    case "job_ready_for_review":
    case "job_opened":
      return intl.formatMessage({
        defaultMessage: "You get this because the job was given to you.",
        id: "nzrwu7GsCF",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "job_available":
      return intl.formatMessage({
        defaultMessage: "You get this because your team can claim this job.",
        id: "bvtaujEwDs",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "mentioned":
      return intl.formatMessage({
        defaultMessage: "You get this because you were mentioned.",
        id: "3VsgyBxSrz",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "assigned":
      return intl.formatMessage({
        defaultMessage: "You get this because the query was assigned to you.",
        id: "ocifbEu42y",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "query_answered":
      return intl.formatMessage({
        defaultMessage: "You get this because you asked this query.",
        id: "4rtJEexk6z",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "glossary_proposal_approved":
    case "glossary_proposal_rejected":
      return intl.formatMessage({
        defaultMessage: "You get this because you proposed this term.",
        id: "q6CnR/aL7H",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    case "ai_credit_low":
    case "ai_credit_used_up":
    case "auto_topup_failed":
    case "plan_change_requested":
    case "webhook_stopped":
      return intl.formatMessage({
        defaultMessage: "You get this because you are an admin of this workspace.",
        id: "yOJjkb1M2S",
        description:
          "Last line of a notification email. A link to the notification settings follows it",
      });
    default:
      return null;
  }
}

/** What its status and facts don't say yet, such as what happens next. Null for the others. */
function noteOf(
  intl: IntlShape,
  item: EmailNotificationItem,
  date: (value: string) => string,
): string | null {
  switch (item.type) {
    case "job_opened":
    case "job_available":
    case "job_unclaimed":
    case "job_cancelled":
    case "job_failed":
    case "job_marked_urgent":
    case "source_changed":
    case "qa_scan_failed":
    case "guideline_source_failed":
    case "project_due_soon":
    case "project_overdue":
    case "run_failed":
    case "ai_credit_low":
    case "ai_credit_used_up":
    case "auto_topup_failed":
    case "plan_change_requested":
    case "webhook_stopped":
    case "content_sync_failed":
      return summaryOf(intl, item, date);
    default:
      return null;
  }
}

function factLabels(intl: IntlShape) {
  return {
    languages: (count: number) =>
      intl.formatMessage(
        {
          defaultMessage: "{count, plural, one {Language} other {Languages}}",
          id: "L4SWG0bv9/",
          description: "Name of a fact in a notification email. Its value is beside it",
        },
        { count },
      ),
    project: intl.formatMessage({
      defaultMessage: "Project",
      id: "PqaiJdboYY",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
    words: intl.formatMessage({
      defaultMessage: "Words",
      id: "QSklEvutRK",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
    due: intl.formatMessage({
      defaultMessage: "Due",
      id: "R2aieBmM0E",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
    wasDue: intl.formatMessage({
      defaultMessage: "Was due",
      id: "ugB2kS+4pd",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
    from: intl.formatMessage({
      defaultMessage: "From",
      id: "8WDcV/ikE5",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
    openJobs: intl.formatMessage({
      defaultMessage: "Open jobs",
      id: "E7IXOkwwBn",
      description: "Name of a fact in a notification email. Its value is beside it",
    }),
  };
}

function digestHeading(
  intl: IntlShape,
  { needsYou, other, late }: { needsYou: number; other: number; late: number },
): string {
  if (needsYou === 0) {
    return intl.formatMessage(
      {
        defaultMessage: "{count, plural, one {# update} other {# updates}}",
        id: "Y9cBcduamB",
        description:
          "Subject and heading of an email with several updates, none of which asks for work",
      },
      { count: other },
    );
  }
  const waiting = intl.formatMessage(
    {
      defaultMessage: "{count, plural, one {# thing needs you} other {# things need you}}",
      id: "AnpZcW/yoc",
      description: "Subject and heading of an email with several updates that ask for work",
    },
    { count: needsYou },
  );
  if (late === 0) return waiting;
  return intl.formatMessage(
    {
      defaultMessage: "{waiting}, {late, plural, one {# is late} other {# are late}}",
      id: "SrZqUKJ4+Q",
      description:
        "Subject and heading of an email with several updates. waiting is a text such as 4 things need you",
    },
    { waiting, late },
  );
}

export function openInboxLabel(intl: IntlShape): string {
  return intl.formatMessage({
    defaultMessage: "Open your Inbox",
    id: "D1qjG4y2cK",
    description: "Button in a notification email that opens the Inbox",
  });
}

export function openMyJobsLabel(intl: IntlShape): string {
  return intl.formatMessage({
    defaultMessage: "Open My jobs",
    id: "yyKS0mro4l",
    description: "Button in a notification email that opens the My jobs page of a vendor",
  });
}

export function unknownActorName(intl: IntlShape): string {
  return intl.formatMessage({
    defaultMessage: "Someone",
    id: "NF5kQCCqrl",
    description:
      "Stands for the name of a person in a notification email when the name is not known",
  });
}

/** What kind of thing a notification is about, before its title. */
export function emailSubjectLabel(
  intl: IntlShape,
  kind: Exclude<EmailNotificationSubjectKind, "issue"> | "query" | "workflow",
): string {
  switch (kind) {
    case "query":
      return intl.formatMessage({
        defaultMessage: "Query",
        id: "TvHO02F8a+",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "job":
      return intl.formatMessage({
        defaultMessage: "Job",
        id: "kE6DK2rXEZ",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "string":
      return intl.formatMessage({
        defaultMessage: "String",
        id: "jG23W1UgPc",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "strings":
      return intl.formatMessage({
        defaultMessage: "Strings",
        id: "7j31iAnHRR",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "qa":
      return intl.formatMessage({
        defaultMessage: "QA",
        id: "uXIcJc9kg0",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "glossary":
      return intl.formatMessage({
        defaultMessage: "Glossary",
        id: "SgH3CHFqEx",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "approval":
      return intl.formatMessage({
        defaultMessage: "Approval",
        id: "OZ+sm+MM/x",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "workflow":
      return intl.formatMessage({
        defaultMessage: "Workflow",
        id: "T94I4uIoyZ",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "run":
      return intl.formatMessage({
        defaultMessage: "Automation",
        id: "bEw+fql7FR",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "guideline":
      return intl.formatMessage({
        defaultMessage: "Guideline",
        id: "KT4vgVNvAs",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "project":
      return intl.formatMessage({
        defaultMessage: "Project",
        id: "NTJDJgHwcC",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "aiCredit":
      return intl.formatMessage({
        defaultMessage: "AI credit",
        id: "vh9tYQs3Ie",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "plan":
      return intl.formatMessage({
        defaultMessage: "Plan",
        id: "W+21FESeHx",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "webhook":
      return intl.formatMessage({
        defaultMessage: "Webhook",
        id: "FWp60s2qSr",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    case "contentSync":
      return intl.formatMessage({
        defaultMessage: "Content sync",
        id: "m5265o5jLJ",
        description: "Kind of thing a notification email is about, shown before its name",
      });
    default:
      return assertNever(kind);
  }
}

/** Names the task, string or other thing, so that the email can be told from others in a list. */
function oneSubject(intl: IntlShape, item: EmailNotificationItem): string {
  const title = oneLineTitle(item.issueTitle);
  const actor = oneLineTitle(item.actorName);
  switch (item.type) {
    case "comment":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} commented on {title}",
          id: "6JUZkQ/AF+",
          description:
            "Subject of an email about one notification. title is the name of the issue or string",
        },
        { actor, title },
      );
    case "comment_resolved":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} resolved the comments on {title}",
          id: "BbeEfYHZgv",
          description: "Subject of an email about one notification. title is the string",
        },
        { actor, title },
      );
    case "mentioned":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} mentioned you in {title}",
          id: "kunoSrtxPN",
          description:
            "Subject of an email about one notification. title is the name of the issue or string",
        },
        { actor, title },
      );
    case "assigned":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} assigned {title} to you",
          id: "TNKAMB9ip2",
          description: "Subject of an email about one notification. title is the name of the issue",
        },
        { actor, title },
      );
    case "assignee_changed":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} changed the assignee of {title}",
          id: "EvmpesqLet",
          description: "Subject of an email about one notification. title is the name of the issue",
        },
        { actor, title },
      );
    case "source_mistake_raised":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} raised a source mistake: {title}",
          id: "Gxxu5/yMOL",
          description: "Subject of an email about one notification. title is the name of the issue",
        },
        { actor, title },
      );
    case "status_changed":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} changed the status of {title}",
          id: "61Y4xg9Obb",
          description: "Subject of an email about one notification. title is the name of the issue",
        },
        { actor, title },
      );
    case "qa_errors_increased":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {# new QA error in {title}} other {# new QA errors in {title}}}",
          id: "t4CnWEMSND",
          description:
            "Subject of an email about one notification. title is the name of the project",
        },
        { count: item.errorsChange ?? 0, title },
      );
    case "qa_scan_failed":
      return intl.formatMessage(
        {
          defaultMessage: "The QA scan of {title} failed",
          id: "HGu7eLx+OK",
          description:
            "Subject of an email about one notification. title is the name of the project",
        },
        { title },
      );
    case "job_assigned":
      return intl.formatMessage(
        {
          defaultMessage: "New job for you: {title}",
          id: "L1sjKFlLUH",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_ready_for_review":
      return intl.formatMessage(
        {
          defaultMessage: "Needs your review: {title}",
          id: "ZW+tjTtS//",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_opened":
      return intl.formatMessage(
        {
          defaultMessage: "You can start now: {title}",
          id: "0XVfKIkLCz",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_available":
      return intl.formatMessage(
        {
          defaultMessage: "Job you can claim: {title}",
          id: "+CT3Es3g5W",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_unclaimed":
      return intl.formatMessage(
        {
          defaultMessage: "Nobody has claimed this job yet: {title}",
          id: "CGQ8Na/6OB",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_declined":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} declined a job: {title}",
          id: "iHiTgxlMPp",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { actor, title },
      );
    case "job_completed":
      return intl.formatMessage(
        {
          defaultMessage: "Job done: {title}",
          id: "ZvGARDPPcM",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_cancelled":
      return intl.formatMessage(
        {
          defaultMessage: "Job cancelled: {title}",
          id: "CHtykfU0pj",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_due_soon":
      return intl.formatMessage(
        {
          defaultMessage: "Job due within a day: {title}",
          id: "E/wkY7LZ/j",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_overdue":
      return intl.formatMessage(
        {
          defaultMessage: "Job overdue: {title}",
          id: "hECbbTkqhV",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_due_changed":
      return item.dueAt
        ? intl.formatMessage(
            {
              defaultMessage: "New due date: {title}",
              id: "eLZw/PJf1+",
              description:
                "Subject of an email about one notification. title is the name of the job",
            },
            { title },
          )
        : intl.formatMessage(
            {
              defaultMessage: "No due date any more: {title}",
              id: "6G1vHXtHLp",
              description:
                "Subject of an email about one notification. title is the name of the job",
            },
            { title },
          );
    case "job_marked_urgent":
      return intl.formatMessage(
        {
          defaultMessage: "Urgent job: {title}",
          id: "A6eZv28yOj",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "job_late":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} is late with a job: {title}",
          id: "3oPQFl3SDG",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { actor, title },
      );
    case "job_failed":
      return intl.formatMessage(
        {
          defaultMessage: "Job failed: {title}",
          id: "su1NoayBB1",
          description: "Subject of an email about one notification. title is the name of the job",
        },
        { title },
      );
    case "guideline_source_failed":
      return intl.formatMessage(
        {
          defaultMessage: "The page this guideline is linked to can't be read: {title}",
          id: "LFNUi8ZVAe",
          description:
            "Subject of an email about one notification. title is the name of the guideline",
        },
        { title },
      );
    case "sent_back":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} sent a string back to you: {title}",
          id: "aK5bSmAnTx",
          description:
            "Subject of an email about one notification. title is the name of the string",
        },
        { actor, title },
      );
    case "source_changed":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {The source text of {title} changed} other {The source text of # approved strings changed in {title}}}",
          id: "i2oAJ6w56K",
          description:
            "Subject of an email about one notification. title is the name of the string, or of the file or project that holds the strings",
        },
        { count: item.stringCount ?? 1, title },
      );
    case "query_answered":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} answered your query: {title}",
          id: "OKbXt+XJKU",
          description: "Subject of an email about one notification. title is the name of the query",
        },
        { actor, title },
      );
    case "glossary_proposal_approved":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} approved the term you proposed: {title}",
          id: "XJrFtoKX7g",
          description: "Subject of an email about one notification. title is the name of the term",
        },
        { actor, title },
      );
    case "glossary_proposal_rejected":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} rejected the term you proposed: {title}",
          id: "nuRMYaoKg1",
          description: "Subject of an email about one notification. title is the name of the term",
        },
        { actor, title },
      );
    case "glossary_proposals_waiting":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {# proposed term waits for your review in {title}} other {# proposed terms wait for your review in {title}}}",
          id: "1eywH/lK62",
          description:
            "Subject of an email about one notification. title is the name of the glossary",
        },
        { count: item.proposalCount ?? 1, title },
      );
    case "approval_requested":
      return intl.formatMessage(
        {
          defaultMessage: "Waiting for your approval: {title}",
          id: "SMuqqQHf25",
          description:
            "Subject of an email about one notification. title is the name of the workflow",
        },
        { title },
      );
    case "approval_due_soon":
      return intl.formatMessage(
        {
          defaultMessage: "Still waiting for your approval: {title}",
          id: "5x/vKoQ7aF",
          description:
            "Subject of an email about one notification. title is the name of the workflow",
        },
        { title },
      );
    case "run_failed":
      return intl.formatMessage(
        {
          defaultMessage: "The latest run failed: {title}",
          id: "2PZ+SvBZfo",
          description:
            "Subject of an email about one notification. title is the name of the workflow or automation",
        },
        { title },
      );
    case "project_due_soon":
      return intl.formatMessage(
        {
          defaultMessage: "Project due soon: {title}",
          id: "N1nKFW5Hf8",
          description:
            "Subject of an email about one notification. title is the name of the project",
        },
        { title },
      );
    case "project_overdue":
      return intl.formatMessage(
        {
          defaultMessage: "Project overdue: {title}",
          id: "fByC/rplza",
          description:
            "Subject of an email about one notification. title is the name of the project",
        },
        { title },
      );
    case "ai_credit_low":
      return intl.formatMessage(
        {
          defaultMessage: "AI credit is running low in {title}",
          id: "z9kPLnSGz+",
          description:
            "Subject of an email about one notification. title is the name of the workspace",
        },
        { title },
      );
    case "ai_credit_used_up":
      return intl.formatMessage(
        {
          defaultMessage: "AI credit is used up in {title}",
          id: "AQHdilYnM3",
          description:
            "Subject of an email about one notification. title is the name of the workspace",
        },
        { title },
      );
    case "auto_topup_failed":
      return intl.formatMessage(
        {
          defaultMessage: "Auto top-up failed in {title}",
          id: "n34UXtR6BE",
          description:
            "Subject of an email about one notification. title is the name of the workspace",
        },
        { title },
      );
    case "plan_change_requested":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for a bigger plan in {title}",
          id: "nln1z4K4pI",
          description:
            "Subject of an email about one notification. title is the name of the workspace",
        },
        { actor, title },
      );
    case "webhook_stopped":
      return intl.formatMessage(
        {
          defaultMessage: "Webhook switched off: {title}",
          id: "fYrwZFLRY3",
          description:
            "Subject of an email about one notification. title is the name of the webhook",
        },
        { title },
      );
    case "content_sync_failed":
      return intl.formatMessage(
        {
          defaultMessage: "Content sync failed: {title}",
          id: "ne3UliP6Gu",
          description:
            "Subject of an email about one notification. title is the name of the project",
        },
        { title },
      );
    default:
      return assertNever(item.type);
  }
}

type SentenceTags<T> = {
  name: (words: (string | T)[]) => T;
  link: (words: (string | T)[]) => T;
};

/** For someone who reaches a string only through their task, news about it is about that task. */
function isAboutString(item: EmailNotificationItem): boolean {
  return item.subjectKind === "string" || (item.subjectKind === "job" && !item.isJobComment);
}

/** What someone asks an admin for. The Inbox says the same, from messages that only the browser has. */
function planRequestSentence(intl: IntlShape, item: EmailNotificationItem): string {
  const values = { actor: item.actorName };
  switch (item.planFeatureId) {
    case "seats":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for more seats. Open Billing to change your plan.",
          id: "fOLW2RaT1D",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "projects":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for more projects. Open Billing to change your plan.",
          id: "FuCWzPQOWQ",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "automations":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for more automations. Open Billing to change your plan.",
          id: "BHxkM4u1x2",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "integrations":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for more integrations. Open Billing to change your plan.",
          id: "GdIexqljLQ",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "guideline_checks":
      return intl.formatMessage(
        {
          defaultMessage:
            "{actor} asks for more guideline checks. Open Billing to change your plan.",
          id: "e8tsYec6cL",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "ai_tokens":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for more AI credit. Open Billing to change your plan.",
          id: "Kv+KuYK+EI",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "ai_features":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for AI features. Open Billing to change your plan.",
          id: "KexOzhpTb3",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "guidelines":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for Guidelines. Open Billing to change your plan.",
          id: "rgAK+ULijv",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "queries-board":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for Queries. Open Billing to change your plan.",
          id: "RU1H9/tfru",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "automation_workflow":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for workflows. Open Billing to change your plan.",
          id: "qEEcW6exB+",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    case "activity_log_history_days":
      return intl.formatMessage(
        {
          defaultMessage:
            "{actor} asks for more activity history. Open Billing to change your plan.",
          id: "ITQUy9hJ+5",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
    default:
      return intl.formatMessage(
        {
          defaultMessage: "{actor} asks for a bigger plan. Open Billing to change your plan.",
          id: "YX3W9IrARl",
          description: "Line of a notification email to someone who can change the plan",
        },
        values,
      );
  }
}

function sentenceOf<T>(
  intl: IntlShape<T>,
  item: EmailNotificationItem,
  tags: SentenceTags<T>,
): string | T | (string | T)[] {
  const values = { ...tags, actor: item.actorName };
  switch (item.type) {
    case "comment":
      if (item.isJobComment) {
        return intl.formatMessage(
          {
            defaultMessage: "<name>{actor}</name> <link>commented on</link> the job",
            id: "WpgPF3ug/9",
            description: "Line of a notification email. The words in link open the notification",
          },
          values,
        );
      }
      return isAboutString(item)
        ? intl.formatMessage(
            {
              defaultMessage: "<name>{actor}</name> <link>commented on</link> the string",
              id: "vTl8J8UdT7",
              description: "Line of a notification email. The words in link open the notification",
            },
            values,
          )
        : intl.formatMessage(
            {
              defaultMessage: "<name>{actor}</name> <link>commented on</link> the query",
              id: "QQTwg46N3/",
              description: "Line of a notification email. The words in link open the notification",
            },
            values,
          );
    case "comment_resolved":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>resolved the comments on</link> the string",
          id: "cFWFdAPx+3",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "mentioned":
      if (item.isJobComment) {
        return intl.formatMessage(
          {
            defaultMessage: "<name>{actor}</name> <link>mentioned you in</link> the job",
            id: "a3GdT0Gci+",
            description: "Line of a notification email. The words in link open the notification",
          },
          values,
        );
      }
      return isAboutString(item)
        ? intl.formatMessage(
            {
              defaultMessage: "<name>{actor}</name> <link>mentioned you in</link> the string",
              id: "R4jtIL8YRL",
              description: "Line of a notification email. The words in link open the notification",
            },
            values,
          )
        : intl.formatMessage(
            {
              defaultMessage: "<name>{actor}</name> <link>mentioned you in</link> the query",
              id: "d3WHhLr4Q/",
              description: "Line of a notification email. The words in link open the notification",
            },
            values,
          );
    case "assigned":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>assigned the query to you</link>",
          id: "EyVlObOHa0",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "assignee_changed":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>changed the assignee</link>",
          id: "SYpzZNbthk",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "status_changed":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>changed the status</link>",
          id: "Y2DNGoOY/U",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "source_mistake_raised":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>raised a source mistake</link>",
          id: "Rt7ABBE482",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "sent_back":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>sent the string back to you</link>",
          id: "au+F1c0NDj",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "query_answered":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>answered your query</link>",
          id: "J2gUZ2qoaj",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "glossary_proposal_approved":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>approved the term you proposed</link>",
          id: "9HxJobSIql",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    case "glossary_proposal_rejected":
      return intl.formatMessage(
        {
          defaultMessage: "<name>{actor}</name> <link>rejected the term you proposed</link>",
          id: "V5NWbjLtux",
          description: "Line of a notification email. The words in link open the notification",
        },
        values,
      );
    default:
      return "";
  }
}

/** One line for updates that are about their subject, not about who acted. Null for the others. */
function summaryOf(
  intl: IntlShape,
  item: EmailNotificationItem,
  date: (value: string) => string,
): string | null {
  const actor = item.actorName;
  switch (item.type) {
    case "qa_errors_increased":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {# new QA error since the previous scan} other {# new QA errors since the previous scan}}",
          id: "Gm2CBfIvQW",
          description: "Line of a notification email",
        },
        { count: item.errorsChange ?? 0 },
      );
    case "qa_scan_failed":
      return intl.formatMessage({
        defaultMessage: "QA scan failed. Results may be out of date until a scan completes.",
        id: "WLJhLMiHZ8",
        description: "Line of a notification email",
      });
    case "job_assigned":
      return intl.formatMessage({
        defaultMessage: "You were given a new job.",
        id: "6M6uduDLNN",
        description: "Line of a notification email",
      });
    case "job_ready_for_review":
      return intl.formatMessage({
        defaultMessage: "A job needs your review.",
        id: "jXWrfjMWOZ",
        description: "Line of a notification email",
      });
    case "job_opened":
      return intl.formatMessage({
        defaultMessage: "The job before this one is done. You can start now.",
        id: "7TghbiddTn",
        description: "Line of a notification email",
      });
    case "job_available":
      return intl.formatMessage({
        defaultMessage: "You can claim this job. The first to claim it does it.",
        id: "PyHvBXgmQk",
        description: "Line of a notification email",
      });
    case "job_unclaimed":
      return intl.formatMessage({
        defaultMessage:
          "Nobody has claimed this job yet. Give it to someone, or remind the people who can claim it.",
        id: "g7FCzqsGVY",
        description: "Line of a notification email",
      });
    case "job_declined":
      return item.excerpt
        ? intl.formatMessage(
            {
              defaultMessage: "{actor} declined this job: {reason}",
              id: "ZKWtZ2zeMj",
              description: "Line of a notification email",
            },
            { actor, reason: item.excerpt },
          )
        : intl.formatMessage(
            {
              defaultMessage: "{actor} declined this job. Give it to someone else.",
              id: "/AFqEmPjlO",
              description: "Line of a notification email",
            },
            { actor },
          );
    case "job_completed":
      return intl.formatMessage({
        defaultMessage: "This job is marked done.",
        id: "k/l5+sgOgE",
        description: "Line of a notification email",
      });
    case "job_cancelled":
      return intl.formatMessage({
        defaultMessage:
          "This job was cancelled. Jobs that come after it keep waiting until they are cancelled too, or this job is deleted.",
        id: "MSa3MGcRFQ",
        description: "Line of a notification email",
      });
    case "job_due_soon":
      return intl.formatMessage({
        defaultMessage: "This job is due within a day.",
        id: "KaVvRfhsGu",
        description: "Line of a notification email",
      });
    case "job_overdue":
      return intl.formatMessage({
        defaultMessage: "This job is past its due date.",
        id: "r2i0+76UTH",
        description: "Line of a notification email",
      });
    case "job_due_changed":
      return dueDateChangeSummary(intl, item, date);
    case "job_marked_urgent":
      return urgentSummary(intl, item);
    case "job_late":
      return intl.formatMessage(
        {
          defaultMessage: "{actor} has not finished this job, and it is past its due date.",
          id: "EAUi8ZdkmC",
          description: "Line of a notification email",
        },
        { actor },
      );
    case "job_failed":
      return intl.formatMessage({
        defaultMessage: "This job failed. Open it to see why and try again.",
        id: "o6tJKZhtaW",
        description: "Line of a notification email",
      });
    case "guideline_source_failed":
      return intl.formatMessage({
        defaultMessage:
          "The page this guideline is linked to can't be read any more. The guideline keeps its last text. Open it to see why.",
        id: "AiNBrgSIGF",
        description: "Line of a notification email",
      });
    case "source_changed":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {The source text of an approved string changed. Its translation needs another look.} other {The source text of # approved strings changed. Their translations need another look.}}",
          id: "yDuDt+wvX7",
          description: "Line of a notification email",
        },
        { count: item.stringCount ?? 1 },
      );
    case "glossary_proposals_waiting":
      return intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {# proposed term waits for your review.} other {# proposed terms wait for your review.}}",
          id: "0hu3GCC+2j",
          description: "Line of a notification email",
        },
        { count: item.proposalCount ?? 1 },
      );
    case "approval_requested":
      return item.dueAt
        ? intl.formatMessage(
            {
              defaultMessage:
                "This workflow is waiting for your approval. Decide by {date}, before the request expires.",
              id: "fjC2vff2XB",
              description: "Line of a notification email",
            },
            { date: date(item.dueAt) },
          )
        : intl.formatMessage({
            defaultMessage: "This workflow is waiting for your approval.",
            id: "TfsoQTzGVt",
            description: "Line of a notification email",
          });
    case "approval_due_soon":
      return item.dueAt
        ? intl.formatMessage(
            {
              defaultMessage:
                "This workflow is still waiting for your approval. Decide by {date}, before the request expires.",
              id: "tot/UwTlqT",
              description: "Line of a notification email",
            },
            { date: date(item.dueAt) },
          )
        : intl.formatMessage({
            defaultMessage: "This workflow is still waiting for your approval.",
            id: "a3Kr55WQBD",
            description: "Line of a notification email",
          });
    case "run_failed":
      return intl.formatMessage({
        defaultMessage:
          "The latest run failed. Open it to see why. You will not hear of more failures until a run works again.",
        id: "/z9izh1eI6",
        description: "Line of a notification email",
      });
    case "project_due_soon":
      return item.dueAt
        ? intl.formatMessage(
            {
              defaultMessage:
                "This project is due {date}, and {count, plural, one {# job is still open} other {# jobs are still open}}.",
              id: "Y67sOu4/3C",
              description: "Line of a notification email",
            },
            { count: item.openJobCount ?? 1, date: date(item.dueAt) },
          )
        : intl.formatMessage(
            {
              defaultMessage:
                "This project is due soon, and {count, plural, one {# job is still open} other {# jobs are still open}}.",
              id: "oCaQFi58V8",
              description: "Line of a notification email",
            },
            { count: item.openJobCount ?? 1 },
          );
    case "project_overdue":
      return item.dueAt
        ? intl.formatMessage(
            {
              defaultMessage:
                "This project was due {date}, and {count, plural, one {# job is still open} other {# jobs are still open}}.",
              id: "Ax7eAlvz7t",
              description: "Line of a notification email",
            },
            { count: item.openJobCount ?? 1, date: date(item.dueAt) },
          )
        : intl.formatMessage(
            {
              defaultMessage:
                "This project is past its due date, and {count, plural, one {# job is still open} other {# jobs are still open}}.",
              id: "GZlm/0Dj6w",
              description: "Line of a notification email",
            },
            { count: item.openJobCount ?? 1 },
          );
    case "ai_credit_low":
      return intl.formatMessage({
        defaultMessage:
          "Less than 20% of this workspace's AI credit is left for this billing period. Open Billing to see your usage or change your plan.",
        id: "Gs4J13rOrr",
        description: "Line of a notification email",
      });
    case "ai_credit_used_up":
      return intl.formatMessage({
        defaultMessage:
          "This workspace has used all of its AI credit, so AI features stop until it renews. Open Billing to change your plan.",
        id: "5BBfAchMcl",
        description: "Line of a notification email",
      });
    case "auto_topup_failed":
      return formatAutoTopupFailure(intl, item.autoTopupFailure);
    case "plan_change_requested":
      return planRequestSentence(intl, item);
    case "webhook_stopped":
      return intl.formatMessage({
        defaultMessage:
          "Too many deliveries failed in a row, so this webhook was switched off. Fix the address it sends to, then switch it on again.",
        id: "6f1c2pXP/+",
        description: "Line of a notification email",
      });
    case "content_sync_failed":
      return intl.formatMessage({
        defaultMessage:
          "The latest sync failed, so new content does not come in. Open it to see why. You will not hear of more failures until a sync works again.",
        id: "COydH+4b11",
        description: "Line of a notification email",
      });
    case "comment":
    case "comment_resolved":
    case "mentioned":
    case "assigned":
    case "assignee_changed":
    case "source_mistake_raised":
    case "status_changed":
    case "sent_back":
    case "query_answered":
    case "glossary_proposal_approved":
    case "glossary_proposal_rejected":
      return null;
    default:
      return assertNever(item.type);
  }
}

function wordsText(intl: IntlShape, count: number): string {
  return intl.formatMessage(
    {
      defaultMessage: "{count, plural, one {# word} other {# words}}",
      id: "VwqPrvz2Iw",
      description: "Size of a new job without a due date, on its own line of an email",
    },
    { count },
  );
}

function dueText(intl: IntlShape, date: string): string {
  return intl.formatMessage(
    {
      defaultMessage: "Due {date}",
      id: "lb+VbRk0js",
      description: "Due date of a new job, on its own line of a notification email",
    },
    { date },
  );
}

function newTaskDetail(
  intl: IntlShape,
  { type, wordCount, dueAt }: EmailNotificationItem,
  date: (value: string) => string,
): string | null {
  switch (type) {
    case "job_assigned":
    case "job_ready_for_review":
    case "job_opened":
    case "job_available":
      break;
    default:
      return null;
  }
  if (wordCount && dueAt) {
    return intl.formatMessage(
      {
        defaultMessage: "{count, plural, one {# word} other {# words}}, due {date}",
        id: "kGd3GVA74a",
        description: "Size and due date of a new job, on its own line of a notification email",
      },
      { count: wordCount, date: date(dueAt) },
    );
  }
  if (wordCount) {
    return wordsText(intl, wordCount);
  }
  return dueAt ? dueText(intl, date(dueAt)) : null;
}

function dueDateChangeSummary(
  intl: IntlShape,
  { dueAt, previousDueAt }: EmailNotificationItem,
  date: (value: string) => string,
): string {
  if (!dueAt) {
    return intl.formatMessage({
      defaultMessage: "This job no longer has a due date.",
      id: "57ScRYSQdE",
      description: "Line of a notification email",
    });
  }
  return previousDueAt
    ? intl.formatMessage(
        {
          defaultMessage: "This job is now due {date}. It was due {previousDate}.",
          id: "3x46l37GhW",
          description: "Line of a notification email",
        },
        { date: date(dueAt), previousDate: date(previousDueAt) },
      )
    : intl.formatMessage(
        {
          defaultMessage: "This job is now due {date}.",
          id: "xbo9S7N+xd",
          description: "Line of a notification email",
        },
        { date: date(dueAt) },
      );
}

function urgentSummary(intl: IntlShape, { urgentFiles = [] }: EmailNotificationItem): string {
  const [file] = urgentFiles;
  if (!file) {
    return intl.formatMessage({
      defaultMessage: "This job is now urgent. Please do it first.",
      id: "P72jPiJTS7",
      description: "Line of a notification email",
    });
  }
  return urgentFiles.length === 1
    ? intl.formatMessage(
        {
          defaultMessage: "{file} in this job is now urgent. Please do it first.",
          id: "jl6QyJYgYL",
          description: "Line of a notification email",
        },
        { file },
      )
    : intl.formatMessage(
        {
          defaultMessage:
            "{count, plural, one {# file in this job is urgent. Please do it first.} other {# files in this job are urgent. Please do them first.}}",
          id: "8LGQXlwivP",
          description: "Line of a notification email",
        },
        { count: urgentFiles.length },
      );
}
