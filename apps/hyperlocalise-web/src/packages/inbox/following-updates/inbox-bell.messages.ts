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

import { defineMessages } from "react-intl";

export const inboxBellMessages = defineMessages({
  open: {
    defaultMessage: "{count, plural, =0 {Inbox} one {Inbox, # unread} other {Inbox, # unread}}",
    id: "NbLaN/MFIP",
    description: "Accessible label for the vendor header button that opens their Inbox",
  },
  empty: {
    defaultMessage: "No updates about your jobs yet",
    id: "0Tn82IdRr9",
    description: "Shown in the vendor's Inbox when there are none",
  },
  markAllRead: {
    defaultMessage: "Mark all read",
    id: "D3pAFeWOYT",
    description: "Button in the vendor's Inbox that marks every update read",
  },
  emailMe: {
    defaultMessage: "Email me about my jobs",
    id: "THbCbnooMF",
    description: "Switch in the vendor's Inbox that turns emails about their jobs on or off",
  },
  emailLoadError: {
    defaultMessage: "Couldn't load your email setting.",
    id: "iSGocpFovq",
    description: "Shown in the vendor's Inbox when the email setting fails to load",
  },
  emailSaveError: {
    defaultMessage: "Couldn't save your email setting.",
    id: "PQp+4/zSIO",
    description: "Toast when the email setting in the vendor's Inbox fails to save",
  },
  assigned: {
    defaultMessage: "You were given this job",
    id: "WPFcCrK38Y",
    description: "Vendor job update: the job was assigned to them",
  },
  readyForReview: {
    defaultMessage: "Needs your review",
    id: "yM+GIudFQV",
    description: "Vendor job update: the job reached review",
  },
  opened: {
    defaultMessage: "Open: you can start now",
    id: "5cB62a7niQ",
    description: "Vendor job update: the job before this one is done, so this job opened",
  },
  available: {
    defaultMessage: "Available: you can claim it",
    id: "p6h1Z3khNR",
    description:
      "Vendor job update: a job given to the vendor's team is open and nobody has claimed it",
  },
  cancelled: {
    defaultMessage: "Cancelled: you no longer need to work on it",
    id: "A9Vsc3os+g",
    description: "Vendor job update: the job given to them was cancelled",
  },
  title: {
    defaultMessage: "Inbox",
    id: "e75RrsEsde",
    description:
      "Heading of the vendor's Inbox, a panel under the bell that lists updates about their jobs",
  },
  needsYou: {
    defaultMessage: "Needs you",
    id: "VgiwY1pfiY",
    description:
      "Heading in the vendor's Inbox over updates that ask for work: overdue jobs, strings sent back, jobs due soon",
  },
  answers: {
    defaultMessage: "Answers to your queries",
    id: "MPrWSqigrU",
    description: "Heading in the vendor's Inbox over answers to queries they created",
  },
  tasks: {
    defaultMessage: "Your jobs",
    id: "0vO5nBrubE",
    description:
      "Heading in the vendor's Inbox over news about their jobs that asks for nothing urgent",
  },
  loading: {
    defaultMessage: "Loading your updates",
    id: "wfbgPv23yD",
    description: "Says to screen readers that the vendor's Inbox is loading",
  },
  loadError: {
    defaultMessage: "Couldn't load your updates.",
    id: "dhkqdkKanf",
    description: "Shown in the vendor's Inbox when the updates fail to load",
  },
  markRead: {
    defaultMessage: "Mark as read",
    id: "sarxzTCteo",
    description: "Button on the dot beside an unread update in the vendor's Inbox",
  },
  fix: {
    defaultMessage: "Fix",
    id: "L7zgu0JbKv",
    description: "Button beside a string that was sent back to the vendor; opens it in the editor",
  },
  openString: {
    defaultMessage: "Open string",
    id: "4arVHJ7g4N",
    description:
      "Button beside an answered query in the vendor's Inbox; opens the string it is about in the editor",
  },
  openTask: {
    defaultMessage: "Open job",
    id: "Cl7P+bTydg",
    description: "Button beside an update about a job in the vendor's Inbox; opens the job",
  },
  assignedBy: {
    defaultMessage: "{name} gave you this job",
    id: "3Cz6ikjQNj",
    description: "Vendor job update: a person assigned the job to them",
  },
  claimed: {
    defaultMessage: "You claimed this job",
    id: "Vb2D9ctfnh",
    description: "Vendor job update: a job that was free to claim is theirs now",
  },
  sentBack: {
    defaultMessage: "Sent back to you",
    id: "5IzEYNhu6E",
    description:
      "Vendor job update: a reviewer sent one of the job's strings back to them to fix; the string's name is shown above",
  },
  sourceChanged: {
    defaultMessage:
      "{count, plural, one {Source text changed on # approved string} other {Source text changed on # approved strings}}",
    id: "U9VjmzCKdA",
    description:
      "Inbox update: the source text of strings the reader translated or approved changed, so their translations need another look; the string, file or project is shown above",
  },
  sentBackBy: {
    defaultMessage: "{name} sent this back",
    id: "VbPXRfhaIv",
    description:
      "Vendor job update: the named reviewer sent one of the job's strings back to them to fix; the string's name is shown above",
  },
  changedSince: {
    defaultMessage: "Sent back, changed since",
    id: "3XaCfq+M+K",
    description:
      "Vendor job update: a string was sent back to them, and its translation or status has changed after that, so it needs nothing more",
  },
  queryAnswered: {
    defaultMessage: "Your query was answered",
    id: "ygajddKmcT",
    description:
      "Vendor job update: someone answered a query they created about a string of their job; the query is shown above and the answer below",
  },
  answeredBy: {
    defaultMessage: "{name} answered",
    id: "CXt4bs9yAr",
    description:
      "Vendor job update: the named person, or the Hyperlocalise agent, answered a query they created; the query is shown above and the answer below",
  },
  dueSoon: {
    defaultMessage: "Due soon",
    id: "ZTWKD/+HgB",
    description: "Vendor job update: the job is due within a day",
  },
  dueIn: {
    defaultMessage: "Due in {duration}",
    id: "umwcxlnxiA",
    description: "Vendor job update: how long is left, such as Due in 3 hours",
  },
  dueRemoved: {
    defaultMessage: "No longer has a due date",
    id: "PMlTy0fGlJ",
    description:
      "Vendor job update: the job had a due date when the update was sent and has none now",
  },
  overdue: {
    defaultMessage: "Overdue",
    id: "ipfaLeXdCq",
    description: "Vendor job update: the job is past its due date",
  },
  overdueBy: {
    defaultMessage: "Overdue by {duration}",
    id: "zbgiwZ5cO6",
    description: "Vendor job update: how late the job is, such as Overdue by 2 days",
  },
  done: {
    defaultMessage: "Done",
    id: "VoZkaxJfSY",
    description: "Vendor job update: the job has been marked done since the update was sent",
  },
  untitled: {
    defaultMessage: "Your job",
    id: "eg5OicBERf",
    description: "Stands in for the name of a job or string in the vendor's Inbox that has none",
  },
  other: {
    defaultMessage: "Other",
    id: "OHrArZVlKH",
    description:
      "Pill above the Inbox list that shows updates that ask for nothing urgent; the pill beside it is Needs you",
  },
  otherUnread: {
    defaultMessage: "unread",
    id: "glvaN6LMjw",
    description: "Read out after the pill Other when some of its updates are unread",
  },
  views: {
    defaultMessage: "Show",
    id: "rGaWhKTLmb",
    description: "Accessible name of the two pills above the Inbox list, Needs you and Other",
  },
  needsYouHint: {
    defaultMessage: "Work that waits for you",
    id: "amzezMXidm",
    description: "Tooltip of the pill Needs you above the Inbox list",
  },
  otherHint: {
    defaultMessage: "Answers, comments and other updates",
    id: "hhkvHz88HL",
    description: "Tooltip of the pill Other above the Inbox list",
  },
  nothingNeedsYou: {
    defaultMessage: "Nothing needs you right now",
    id: "NjCH+Jc1Bg",
    description: "Shown in the Inbox under the pill Needs you when no work waits for the reader",
  },
  nothingOther: {
    defaultMessage: "No other updates",
    id: "RWMLOUtp1m",
    description: "Shown in the Inbox under the pill Other when everything is under Needs you",
  },
  emptyMember: {
    defaultMessage: "No updates yet",
    id: "HR3u/jyijh",
    description: "Shown in the Inbox panel under the bell when there are none",
  },
  replies: {
    defaultMessage: "Replies and comments",
    id: "ZNwQJUhuw2",
    description: "Heading in the Inbox panel over answers to queries, comments and mentions",
  },
  news: {
    defaultMessage: "Updates",
    id: "P81YI1je7f",
    description:
      "Heading in the Inbox panel over news about jobs, queries, QA and glossaries that asks for nothing urgent",
  },
  openInbox: {
    defaultMessage: "Open Inbox",
    id: "4JQmDuWpFB",
    description: "Button in the Inbox panel under the bell that opens the full Inbox page",
  },
  settings: {
    defaultMessage: "Notification settings",
    id: "AkgcOMY5wp",
    description:
      "Button in the Inbox panel under the bell that opens the reader's notification settings",
  },
  cancelledMember: {
    defaultMessage: "Cancelled",
    id: "SZQNjeBeyT",
    description: "Inbox update: a job was cancelled",
  },
  unclaimed: {
    defaultMessage: "Nobody has claimed this job yet",
    id: "wpvHKvHTgq",
    description: "Inbox update for managers: a job offered to a team is still free",
  },
  declined: {
    defaultMessage: "Declined: give it to someone else",
    id: "Jjxj5yNSUW",
    description: "Inbox update for managers: the person who had the job declined it",
  },
  declinedBy: {
    defaultMessage: "{name} declined this job",
    id: "9ro+yi85FW",
    description:
      "Inbox update for managers: the named person declined the job, so it needs someone else",
  },
  mentioned: {
    defaultMessage: "You were mentioned",
    id: "a48Up/Ivxj",
    description: "Inbox update: someone mentioned the reader in a comment, shown below",
  },
  mentionedBy: {
    defaultMessage: "{name} mentioned you",
    id: "SzjvDc+XK2",
    description: "Inbox update: the named person mentioned the reader in a comment, shown below",
  },
  commented: {
    defaultMessage: "New comment",
    id: "WoLG0Y9SyW",
    description: "Inbox update: someone commented on a query or string the reader follows",
  },
  commentedBy: {
    defaultMessage: "{name} commented",
    id: "8GWy2dYciw",
    description: "Inbox update: the named person commented on a query or string the reader follows",
  },
  commentsResolved: {
    defaultMessage: "Comments resolved",
    id: "W1892PCB7X",
    description:
      "Inbox update: someone resolved a comment thread the reader follows, whose first comment is shown below",
  },
  commentsResolvedBy: {
    defaultMessage: "{name} resolved the comments",
    id: "u8JBA+Tobh",
    description:
      "Inbox update: the named person resolved a comment thread the reader follows, whose first comment is shown below",
  },
  queryAssigned: {
    defaultMessage: "Query assigned to you",
    id: "L01V8Rbfo3",
    description: "Inbox update: a query was assigned to the reader",
  },
  queryAssignedBy: {
    defaultMessage: "{name} assigned you this query",
    id: "s4JrGvl16N",
    description: "Inbox update: the named person assigned a query to the reader",
  },
  statusChanged: {
    defaultMessage: "Query status changed",
    id: "5m/v/6qTsp",
    description: "Inbox update: the status of a query changed",
  },
  statusChangedBy: {
    defaultMessage: "{name} changed the status",
    id: "cKt2TyIdhF",
    description: "Inbox update: the named person changed the status of a query",
  },
  assigneeChanged: {
    defaultMessage: "Query assignee changed",
    id: "fU8Xh2tWL2",
    description: "Inbox update: a query was assigned to someone else",
  },
  assigneeChangedBy: {
    defaultMessage: "{name} changed the assignee",
    id: "cTD5taxkhq",
    description: "Inbox update: the named person assigned a query to someone else",
  },
  sourceMistake: {
    defaultMessage: "Source mistake raised",
    id: "8wQXNBeYwW",
    description: "Inbox update: someone reported a mistake in a source string",
  },
  sourceMistakeBy: {
    defaultMessage: "{name} raised a source mistake",
    id: "e+h9h8EkiE",
    description: "Inbox update: the named person reported a mistake in a source string",
  },
  qaErrors: {
    defaultMessage:
      "{count, plural, =0 {More QA errors} one {# more QA error} other {# more QA errors}}",
    id: "Lp3Y9GXUms",
    description: "Inbox update: a QA scan found more errors than the one before it",
  },
  qaFailed: {
    defaultMessage: "QA scan failed",
    id: "tQAFV+82Ts",
    description: "Inbox update: a QA scan did not finish, so its results may be out of date",
  },
  termApproved: {
    defaultMessage: "{count, plural, one {Term approved} other {# terms approved}}",
    id: "gw78XuIF9M",
    description:
      "Inbox update: glossary terms the reader proposed were approved; the glossary is shown after it",
  },
  termRejected: {
    defaultMessage: "{count, plural, one {Term rejected} other {# terms rejected}}",
    id: "IjGiHOo1ox",
    description:
      "Inbox update: glossary terms the reader proposed were rejected; the glossary is shown after it",
  },
  lateWith: {
    defaultMessage: "{name} is late by {duration}",
    id: "PuNe4zqdTY",
    description:
      "Inbox update for whoever made a job: the named person has not finished it and its due date passed, such as Ana is late by 2 days",
  },
  failed: {
    defaultMessage: "Failed: open it to see why",
    id: "hPwb2zIS/O",
    description:
      "Inbox update: a job the reader started, such as an AI translation, ended with an error",
  },
  guidelineSourceFailed: {
    defaultMessage: "Can't read the linked page any more",
    id: "c7aaiBhZmN",
    description:
      "Inbox update: a guideline takes its text from a page in another tool that can't be read now; the guideline's title is shown above",
  },
  openGuideline: {
    defaultMessage: "Open guideline",
    id: "u/a+uSTj/r",
    description:
      "Button on an Inbox update about a guideline whose linked page can't be read: opens the guideline",
  },
  runFailed: {
    defaultMessage: "The latest run failed",
    id: "ZJ5xv+BMj6",
    description:
      "Inbox update: the newest run of a workflow or automation the reader made ended with an error; its name is shown above",
  },
  projectDueSoon: {
    defaultMessage:
      "Project due in {duration}, {count, plural, one {# job open} other {# jobs open}}",
    id: "fEK/SUwXNb",
    description:
      "Inbox update for who runs a project that is due soon with work left, such as: Project due in 2 days, 12 jobs open. The project's name is shown above",
  },
  projectOverdue: {
    defaultMessage:
      "Project overdue by {duration}, {count, plural, one {# job open} other {# jobs open}}",
    id: "ZO+zTDo/7Z",
    description:
      "Inbox update for who runs a project that is late with work left, such as: Project overdue by 2 days, 12 jobs open. The project's name is shown above",
  },
  aiCreditLow: {
    defaultMessage: "Less than 20% of the AI credit is left",
    id: "6pI7yre+Id",
    description: "Inbox update for admins; the workspace's name is shown above",
  },
  aiCreditUsedUp: {
    defaultMessage: "All AI credit is used up",
    id: "CkADvcjU2P",
    description:
      "Inbox update for admins: AI features have stopped; the workspace's name is shown above",
  },
  autoTopupFailed: {
    defaultMessage: "Auto top-up couldn't buy more AI credit",
    id: "e/BhBU2yT3",
    description: "Inbox update for admins; the workspace's name is shown above",
  },
  planRequested: {
    defaultMessage: "Someone asks for a bigger plan",
    id: "qimDxzAzt+",
    description:
      "Inbox update for admins, who can change the plan; the workspace's name is shown above",
  },
  someone: {
    defaultMessage: "Someone",
    id: "99N2SiHyvQ",
    description:
      "Stands for a person without a name in an Inbox update, such as: Someone asks for more seats",
  },
  webhookStopped: {
    defaultMessage: "Switched off after too many failed deliveries",
    id: "t+IDWeQTgs",
    description: "Inbox update for admins about a webhook; its name or address is shown above",
  },
  contentSyncFailed: {
    defaultMessage: "The latest content sync failed",
    id: "0OKwRrMMnG",
    description:
      "Inbox update for admins: new content could not be brought in; the project's name is shown above",
  },
  serviceSyncFailed: {
    defaultMessage: "The latest {service} sync failed",
    id: "jsKhN0vsNK",
    description:
      "Inbox update for admins: new content could not be brought in from a service, such as GitHub or Contentful; the project's name is shown above",
  },
  openProject: {
    defaultMessage: "Open project",
    id: "+GOt6J43aC",
    description:
      "Button on an Inbox update about a project that is due soon or late: opens the project",
  },
  openBilling: {
    defaultMessage: "Open billing",
    id: "KwpWovL0QD",
    description:
      "Button on an Inbox update about AI credit: opens the usage of the plan in the billing settings",
  },
  changePlan: {
    defaultMessage: "Change plan",
    id: "T7MpVwtpIy",
    description:
      "Button on an Inbox update from someone who asks for a bigger plan: opens the plans",
  },
  openWebhooks: {
    defaultMessage: "Open webhooks",
    id: "rTRDkYcbf4",
    description:
      "Button on an Inbox update about a webhook that was switched off: opens the webhook settings",
  },
  openSync: {
    defaultMessage: "Open sync",
    id: "+9M3WNu9jN",
    description: "Button on an Inbox update about a content sync that failed: opens the sync",
  },
  termsWaiting: {
    defaultMessage:
      "{count, plural, one {# proposed term waits for your review} other {# proposed terms wait for your review}}",
    id: "m6JUtzDXBt",
    description:
      "Inbox update: people proposed glossary terms the reader can approve or reject; the glossary's name is shown above",
  },
  reviewTerms: {
    defaultMessage: "Review",
    id: "qGyR+0bDzr",
    description:
      "Button on an Inbox update about proposed glossary terms: opens the glossary's review queue",
  },
  openRun: {
    defaultMessage: "Open run",
    id: "9EgagFMfsG",
    description: "Button on an Inbox update about a failed workflow run: opens the run",
  },
  restarted: {
    defaultMessage: "Failed, started again since",
    id: "4lyOxHLyeO",
    description:
      "Inbox update: a job the reader started failed and has been started again after that",
  },
  nowDue: {
    defaultMessage: "Now due {dueAt}",
    id: "GKxIlgUQue",
    description:
      "Inbox update: the due date of the reader's job changed. {dueAt} is a date and time",
  },
  nowDueWas: {
    defaultMessage: "Now due {dueAt}, was {previousDueAt}",
    id: "WX+S9odGVe",
    description:
      "Inbox update: the due date of the reader's job changed. Both are a date and time, the new one first",
  },
  taskUrgent: {
    defaultMessage: "This job is urgent",
    id: "xzEC0Rb24t",
    description: "Inbox update: a manager marked the reader's job as urgent",
  },
  filesUrgent: {
    defaultMessage: "{count, plural, one {{file} is urgent} other {# files are urgent}}",
    id: "MDbScPUwJp",
    description:
      "Inbox update: a manager marked some files of the reader's job as urgent. {file} is the path of the only one",
  },
  approvalWaiting: {
    defaultMessage: "Waits for your approval, {duration} left",
    id: "b3Yo4WDQLn",
    description:
      "Inbox update: an automated workflow has paused until the reader approves or rejects it. {duration} is the time until the request expires, such as 5 hours",
  },
  approved: {
    defaultMessage: "Approved",
    id: "ZrdUYGK7me",
    description:
      "Inbox update: an approval request the reader was sent has been approved, by them or someone in their team",
  },
  rejected: {
    defaultMessage: "Rejected",
    id: "T9wLq2sLaQ",
    description:
      "Inbox update: an approval request the reader was sent has been rejected, by them or someone in their team",
  },
  changesRequested: {
    defaultMessage: "Changes requested",
    id: "IybSIxa1oD",
    description:
      "Inbox update: an approval request the reader was sent was answered by asking for changes",
  },
  approvalExpired: {
    defaultMessage: "The approval request expired",
    id: "9kB8NJXpju",
    description: "Inbox update: nobody answered an approval request before its deadline",
  },
  approvalCancelled: {
    defaultMessage: "The approval request was cancelled",
    id: "g4sSi1pNRe",
    description:
      "Inbox update: a workflow was stopped, so it no longer needs the approval it asked for",
  },
});
