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

export const inboxNotificationsMessages = defineMessages({
  markAllRead: {
    defaultMessage: "Mark all as read",
    id: "D622LHuyX8",
    description: "Button to mark all issue notifications as read in the inbox list",
  },
  empty: {
    defaultMessage: "No conversations or notifications yet.",
    id: "r0gMCcsbGC",
    description: "Empty state when the inbox has neither conversations nor notifications",
  },
  loadError: {
    defaultMessage: "Couldn't load the inbox.",
    id: "c3+ANTOoSe",
    description: "Error when the unified inbox list fails to load",
  },
  assigned: {
    defaultMessage: "{actor} assigned you to {issueTitle}",
    id: "517eSE0isf",
    description: "Inbox notification preview for issue assignment",
  },
  mentioned: {
    defaultMessage: "{actor} mentioned you on {issueTitle}",
    id: "NBzsgyShMP",
    description: "Inbox notification preview for a mention",
  },
  comment: {
    defaultMessage: "{actor} commented on {issueTitle}",
    id: "YxgRjdqpTS",
    description: "Inbox notification preview for a comment on a watched issue",
  },
  statusChanged: {
    defaultMessage: "{actor} changed status of {issueTitle}",
    id: "PVpHHcgxIZ",
    description: "Inbox notification preview for an issue status change",
  },
  assigneeChanged: {
    defaultMessage: "{actor} changed assignee on {issueTitle}",
    id: "H/zIVmChfF",
    description: "Inbox notification preview for an assignee change",
  },
  sourceMistakeRaised: {
    defaultMessage: "{actor} raised a source mistake: {issueTitle}",
    id: "7SOkqNl6P2",
    description:
      "Inbox notification preview telling a localization manager that someone raised a mistake in the source text",
  },
  qaErrorsIncreased: {
    defaultMessage:
      "{count, plural, one {# new QA error} other {# new QA errors}} since the previous scan",
    id: "OAZ7oFBkRI",
    description:
      "Inbox notification preview when a QA scan finds more errors than the previous scan",
  },
  qaScanFailed: {
    defaultMessage: "QA scan failed. Results may be out of date.",
    id: "mMUepb6zqB",
    description: "Inbox notification preview when a QA scan fails",
  },
  qaErrorsIncreasedType: {
    defaultMessage: "QA errors",
    id: "vb7EOrZY7c",
    description: "Short label for the QA errors notification type in the inbox list",
  },
  qaScanFailedType: {
    defaultMessage: "QA scan failed",
    id: "yVojCLusiD",
    description: "Short label for the failed QA scan notification type in the inbox list",
  },
  qaPanelLabel: {
    defaultMessage: "QA alert",
    id: "d7yqWFV1zN",
    description: "Accessible label for the QA alert panel in the inbox",
  },
  qaPanelErrorsIncreased: {
    defaultMessage:
      "This QA scan found {count, plural, one {# more error} other {# more errors}} than the previous scan.",
    id: "yNQ5cytMyK",
    description: "Inbox QA alert panel body when errors increased",
  },
  qaPanelErrorTotal: {
    defaultMessage:
      "{count, plural, one {# error needs fixing in total.} other {# errors need fixing in total.}}",
    id: "qHIrsw44x4",
    description: "Inbox QA alert panel line with the total error count from the scan",
  },
  qaPanelScanFailed: {
    defaultMessage: "This QA scan failed, so QA results may be out of date until a scan completes.",
    id: "zX3UWO/7lH",
    description: "Inbox QA alert panel body when a scan failed",
  },
  reviewQa: {
    defaultMessage: "Review QA",
    id: "5AgD8a/XoW",
    description: "Button in the inbox QA alert panel that opens the project QA page",
  },
  someone: {
    defaultMessage: "Someone",
    id: "6N3tTQGcSO",
    description: "Fallback actor name when notification actor is missing",
  },
  issueNotification: {
    defaultMessage: "Query",
    id: "1B8EjwXb+s",
    description: "Source label for issue notification rows in the inbox list",
  },
  assignedType: {
    defaultMessage: "Assignment",
    id: "Y+HVGLFFig",
    description: "Short label for assignment notification type icon in the inbox list",
  },
  mentionedType: {
    defaultMessage: "Mention",
    id: "TE4yzOvouE",
    description: "Short label for mention notification type icon in the inbox list",
  },
  sentBackType: {
    defaultMessage: "Sent back",
    id: "sRw1OXTgF3",
    description:
      "Short label for the notification type where a reviewer sent a string back to its translator, in the inbox list",
  },
  glossaryProposalsWaitingType: {
    defaultMessage: "Terms to review",
    id: "EzwZ59muT/",
    description:
      "Short label for the notification type about proposed glossary terms that wait for the reader's review",
  },
  reviewProposals: {
    defaultMessage: "Review suggestions",
    id: "+ACRCSkRSz",
    description:
      "Inbox panel for proposed glossary terms: button that opens the glossary's review queue",
  },
  runFailedType: {
    defaultMessage: "Run failed",
    id: "ccsZ4Se9/y",
    description: "Short label for the notification type about a failed workflow or automation run",
  },
  guidelineSourceFailedType: {
    defaultMessage: "Guideline page unreadable",
    id: "pHbFCvEktM",
    description:
      "Short label for the notification type where a guideline's linked page can't be read, in the inbox list",
  },
  guidelineSourceFailedPanelLabel: {
    defaultMessage: "Guideline with a page that can't be read",
    id: "Uye3HSdtaT",
    description: "Accessible name of the Inbox panel about a guideline whose linked page is lost",
  },
  guidelineSourceFailedPanel: {
    defaultMessage:
      "The guideline keeps its last text and translations still use it, but it doesn't follow the page any more.",
    id: "g3zv3L8cbo",
    description:
      "Inbox panel for a guideline whose linked page can't be read. Comes after a sentence with the reason",
  },
  projectDueSoonType: {
    defaultMessage: "Project due soon",
    id: "Vch7SwrEa0",
    description:
      "Short label for the notification type where a project is due within three days, in the inbox list",
  },
  projectOverdueType: {
    defaultMessage: "Project overdue",
    id: "bwVU3BpR9T",
    description:
      "Short label for the notification type where a project is past its due date, in the inbox list",
  },
  aiCreditLowType: {
    defaultMessage: "AI credit low",
    id: "WwFSaFch7O",
    description:
      "Short label for the notification type where little AI credit is left, in the inbox list",
  },
  aiCreditUsedUpType: {
    defaultMessage: "AI credit used up",
    id: "iK+tvc4+Zd",
    description:
      "Short label for the notification type where the workspace has no AI credit left, in the inbox list",
  },
  autoTopupFailedType: {
    defaultMessage: "Auto top-up failed",
    id: "VEFrokTqwG",
    description:
      "Short label for the notification type where AI credit could not be topped up, in the inbox list",
  },
  planRequestType: {
    defaultMessage: "Bigger plan wanted",
    id: "wMY54NqzxS",
    description:
      "Short label for the notification type where someone asks an admin for a bigger plan, in the inbox list",
  },
  webhookStoppedType: {
    defaultMessage: "Webhook switched off",
    id: "roUsG6TbBm",
    description:
      "Short label for the notification type where a webhook was switched off after failed deliveries, in the inbox list",
  },
  contentSyncFailedType: {
    defaultMessage: "Content sync failed",
    id: "IuXn3H08YM",
    description:
      "Short label for the notification type where new content could not be brought into a project, in the inbox list",
  },
  projectDueSummary: {
    defaultMessage:
      "Due {dueAt}, {count, plural, one {# job still open} other {# jobs still open}}",
    id: "nqs/x205dd",
    description:
      "Inbox list preview for a project that is due soon, such as: Due Dec 28, 5:00 PM, 12 jobs still open",
  },
  projectOverdueSummary: {
    defaultMessage:
      "Was due {dueAt}, {count, plural, one {# job still open} other {# jobs still open}}",
    id: "9Fz50NQ5Hc",
    description:
      "Inbox list preview for a project that is late, such as: Was due Dec 21, 5:00 PM, 12 jobs still open",
  },
  openJobsLeft: {
    defaultMessage: "{count, plural, one {# job is still open.} other {# jobs are still open.}}",
    id: "nz4E+BHn1r",
    description: "Inbox panel for a project that is due soon or late. Shown under its due date",
  },
  aiCreditLowPanel: {
    defaultMessage:
      "Less than 20% of the AI credit for this billing period is left. AI features stop when it is used up.",
    id: "RMFrQiVtpF",
    description: "Inbox panel for admins of a workspace with little AI credit left",
  },
  aiCreditUsedUpPanel: {
    defaultMessage:
      "This workspace has used all of its AI credit, so AI features have stopped. Change your plan, or wait for your AI credit to renew.",
    id: "cSfaUxZioZ",
    description: "Inbox panel for admins of a workspace without AI credit",
  },
  planRequestPlan: {
    defaultMessage: "This workspace is on {plan}.",
    id: "k8Fmnv6802",
    description: "Inbox panel for admins, under who asks for a bigger plan. plan is its name",
  },
  webhookStoppedPanel: {
    defaultMessage:
      "Too many deliveries failed in a row, so this webhook was switched off and gets no more events. Fix the address it sends to, then switch it on again.",
    id: "haW1rAuEVy",
    description: "Inbox panel for admins about a webhook that was switched off",
  },
  contentSyncFailedPanel: {
    defaultMessage:
      "New content doesn't come into this project until a sync works again. You won't hear of more failures until then.",
    id: "brWYLk8Vaf",
    description:
      "Inbox panel for admins about a content sync that failed. The reason, when known, is shown below",
  },
  runFailedPanelLabel: {
    defaultMessage: "Failed run",
    id: "fApZ/BlSdU",
    description: "Accessible name of the Inbox panel about a failed workflow or automation run",
  },
  workflowRunFailedPanel: {
    defaultMessage:
      "The latest run of this workflow failed. You won't hear of more failures until a run works again.",
    id: "AVPAMihauN",
    description: "Inbox panel for a failed run of a visual workflow",
  },
  automationRunFailedPanel: {
    defaultMessage:
      "The latest run of this automation failed. You won't hear of more failures until a run works again.",
    id: "ql1o01JWdC",
    description: "Inbox panel for a failed run of an automation",
  },
  sourceChangedType: {
    defaultMessage: "Source text changed",
    id: "+DrTKx64O6",
    description:
      "Short label for the notification type where the source text of approved strings changed, in the inbox list",
  },
  sourceChangedPanel: {
    defaultMessage:
      "{count, plural, one {The source text of # approved string changed, so its translation needs review again. Check that it still fits.} other {The source text of # approved strings changed, so their translations need review again. Check that they still fit.}}",
    id: "2VMGcFwujS",
    description: "Inbox panel for changed source text: what happened and what the reader does next",
  },
  sourceChangedFiles: {
    defaultMessage: "Files",
    id: "cgtqy2pLzZ",
    description:
      "Inbox panel for changed source text: heading above the paths of the changed files",
  },
  openStrings: {
    defaultMessage: "{count, plural, one {Open the string} other {Open # strings}}",
    id: "oTc8Bgkmoc",
    description:
      "Inbox panel for changed source text: button that opens the changed strings in the editor",
  },
  stringSentBack: {
    defaultMessage: "{actor} sent string {key} back to you",
    id: "ZkMc6q/dYG",
    description:
      "Inbox notification preview when a reviewer sends a translated string back to the reader. {key} is the string key",
  },
  queryAnsweredType: {
    defaultMessage: "Query answered",
    id: "52BpcyoYud",
    description:
      "Short label for the notification type where someone answered the reader's query, in the inbox list",
  },
  queryAnswered: {
    defaultMessage: "{actor} answered your query",
    id: "/pRZgcLgGL",
    description: "Inbox notification preview when someone answers a query the reader created",
  },
  commentType: {
    defaultMessage: "Comment",
    id: "xz22Pvfb9j",
    description: "Short label for comment notification type icon in the inbox list",
  },
  commentResolvedType: {
    defaultMessage: "Comments resolved",
    id: "hnY87V5WP6",
    description:
      "Short label for notifications that a comment thread was resolved, in the inbox list",
  },
  statusChangedType: {
    defaultMessage: "Status change",
    id: "/xLTphGoSI",
    description: "Short label for status-change notification type icon in the inbox list",
  },
  sourceMistakeRaisedType: {
    defaultMessage: "Source mistake",
    id: "MKLC0PhAob",
    description: "Short label for source mistake notification type icon in the inbox list",
  },
  assigneeChangedType: {
    defaultMessage: "Assignee change",
    id: "IHSPoPMGG7",
    description: "Short label for assignee-change notification type icon in the inbox list",
  },
  issuePanelLoading: {
    defaultMessage: "Loading query",
    id: "Z+ozr+L9X+",
    description: "Aria label while issue detail loads in the inbox panel",
  },
  issuePanelNotFound: {
    defaultMessage: "This query is unavailable.",
    id: "tyqgJhjj36",
    description: "Shown when a selected notification issue cannot be loaded",
  },
  notificationUnavailableTitle: {
    defaultMessage: "Notification not found",
    id: "OsEH/1Dcwv",
    description:
      "Title when the inbox notification in the URL no longer exists or the reader cannot open it",
  },
  notificationUnavailableDescription: {
    defaultMessage: "What it was about was deleted, or you no longer have access to it.",
    id: "tPeZICQcm9",
    description:
      "Explanation when the inbox notification in the URL no longer exists or the reader cannot open it",
  },
  notificationLoadFailed: {
    defaultMessage: "Couldn't load this notification.",
    id: "VgH/hGQTga",
    description: "Message when loading the inbox notification in the URL failed",
  },
  jobAssigned: {
    defaultMessage: "{actor} assigned you this job",
    id: "UXy6Nyng5u",
    description: "Inbox notification preview when someone assigns the reader a job",
  },
  jobAssignedNoActor: {
    defaultMessage: "You were assigned this job",
    id: "QZ7OUWxjkM",
    description:
      "Inbox notification preview when the reader is assigned a job and we do not know by whom",
  },
  jobReadyForReview: {
    defaultMessage: "This job needs your review",
    id: "SzSl4PsXXZ",
    description: "Inbox notification preview when a job assigned to the reader reaches review",
  },
  jobOpened: {
    defaultMessage: "The job before this one is done. You can start now",
    id: "XDhJC8ompW",
    description:
      "Inbox notification preview when a job that waited for an earlier job opens for the reader",
  },
  jobDueSoon: {
    defaultMessage: "Due {dueAt}",
    id: "B/jzTvmFCY",
    description:
      "Inbox notification preview for a job due within a day. {dueAt} is a date and time",
  },
  jobOverdue: {
    defaultMessage: "Overdue since {dueAt}",
    id: "LQ0nmIlBiS",
    description:
      "Inbox notification preview for a job past its due date. {dueAt} is a date and time",
  },
  jobAssignedType: {
    defaultMessage: "Job assigned",
    id: "4rp2bTZzda",
    description: "Inbox filter and badge label for job assignment notifications",
  },
  jobReadyForReviewType: {
    defaultMessage: "Needs review",
    id: "QQX0ku2N0K",
    description: "Inbox filter and badge label for job ready-for-review notifications",
  },
  jobAvailable: {
    defaultMessage: "You can claim this job. The first to claim it does it",
    id: "r4nTnRWASm",
    description:
      "Inbox notification preview when a job given to a group the reader is in is open and nobody has claimed it",
  },
  jobUnclaimed: {
    defaultMessage: "Nobody has claimed this job yet",
    id: "+JVnwO3yRG",
    description:
      "Inbox notification preview for the job's creator when a job given to a group is still unclaimed",
  },
  jobDeclined: {
    defaultMessage: "{actor} declined this job. Give it to someone else",
    id: "QFaasJB084",
    description:
      "Inbox notification preview for the managers of a job when the person it was given to declined it and nobody is left to do it",
  },
  jobDeclinedWithReason: {
    defaultMessage: "{actor} declined this job: {reason}",
    id: "Dy8XBaXOnu",
    description:
      "Inbox notification preview when someone declined a job and wrote why; reason is their own words",
  },
  jobDeclinedType: {
    defaultMessage: "Declined job",
    id: "udUdoD9Jwq",
    description: "Inbox filter and badge label for notifications that someone declined a job",
  },
  jobFactDeclinedBy: {
    defaultMessage: "Declined by",
    id: "iJDz5RUsfi",
    description: "Label in the inbox job notification panel for the person who declined the job",
  },
  jobFactDeclineReason: {
    defaultMessage: "Reason",
    id: "1cmDUM3rDD",
    description: "Label in the inbox job notification panel for why someone declined the job",
  },
  jobAvailableType: {
    defaultMessage: "Job to claim",
    id: "HOobDYPn0R",
    description: "Inbox filter and badge label for notifications about jobs the reader can claim",
  },
  jobUnclaimedType: {
    defaultMessage: "Unclaimed job",
    id: "yT6SLFte+3",
    description: "Inbox filter and badge label for notifications that a job is still unclaimed",
  },
  jobOpenedType: {
    defaultMessage: "Job open",
    id: "MLBtuO1XGn",
    description: "Inbox filter and badge label for notifications that a waiting job opened",
  },
  jobDueSoonType: {
    defaultMessage: "Due soon",
    id: "5Tps9jXaz3",
    description: "Inbox filter and badge label for job due-soon reminders",
  },
  jobOverdueType: {
    defaultMessage: "Overdue",
    id: "e9tpZ2INkV",
    description: "Inbox filter and badge label for overdue job reminders",
  },
  jobCompleted: {
    defaultMessage: "This job is marked done",
    id: "VRoqmPz5zX",
    description:
      "Inbox notification preview for the job's creator when a job for people is marked done",
  },
  jobCancelled: {
    defaultMessage: "This job was cancelled. Jobs that come after it keep waiting",
    id: "fHGv5ggPi9",
    description:
      "Inbox notification preview for the job's creator and assignee when a job for people is cancelled",
  },
  jobCompletedType: {
    defaultMessage: "Job done",
    id: "bO8IMWmiE/",
    description: "Inbox filter and badge label for notifications that a job was marked done",
  },
  jobCancelledType: {
    defaultMessage: "Job cancelled",
    id: "ZLWs6TzxYR",
    description: "Inbox filter and badge label for notifications that a job was cancelled",
  },
  stringMentioned: {
    defaultMessage: "{actor} mentioned you on string {key}",
    id: "PUHTrDQeH/",
    description:
      "Inbox notification preview for a mention in a string comment. {key} is the string key",
  },
  stringComment: {
    defaultMessage: "{actor} commented on string {key}",
    id: "f3dWt4soqr",
    description:
      "Inbox notification preview for a comment on a string the reader translated or has a job on, or a reply in a thread they are in",
  },
  jobMentioned: {
    defaultMessage: "{actor} mentioned you on {job}",
    id: "F8+JBC9Ijo",
    description:
      "Inbox notification preview for a mention in a comment on a job. {job} is its name",
  },
  jobComment: {
    defaultMessage: "{actor} commented on {job}",
    id: "mEixGrQWLD",
    description: "Inbox notification preview for a comment on a job. {job} is its name",
  },
  stringCommentsResolved: {
    defaultMessage: "{actor} resolved the comments on string {key}",
    id: "ITgIiWIg7q",
    description:
      "Inbox notification preview when someone resolves a comment thread on a string that the reader follows. {key} is the string key",
  },
  jobPanelLabel: {
    defaultMessage: "Job notification",
    id: "CI2kPGDgEf",
    description: "Accessible label for the inbox panel showing a job notification",
  },
  openTask: {
    defaultMessage: "Open job",
    id: "sDe98niZmR",
    description: "Button in the inbox job notification panel that opens the job",
  },
  jobCommentPanelLabel: {
    defaultMessage: "Job comment notification",
    id: "kvdxa8JlZY",
    description: "Accessible label for the inbox panel showing a comment on a job",
  },
  stringPanelLabel: {
    defaultMessage: "String comment notification",
    id: "5u85MgtRSv",
    description: "Accessible label for the inbox panel showing a string comment notification",
  },
  openString: {
    defaultMessage: "Open in editor",
    id: "q3ezuv8fC+",
    description: "Button in the inbox string comment panel that opens the string in the editor",
  },
  stringLocale: {
    defaultMessage: "Language: {locale}",
    id: "6uJL5ws4O0",
    description: "Language of the string a comment notification is about",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "J9Nh4r/Fsj",
    description: "Button to load older issue notifications in the inbox list",
  },
  jobFactTask: {
    defaultMessage: "Job type",
    id: "izrllDt773",
    description: "Label for the job type row in the inbox job notification panel",
  },
  jobFactLanguages: {
    defaultMessage: "Language",
    id: "TYHu4+xkLy",
    description: "Label for the target languages row in the inbox job notification panel",
  },
  jobFactDue: {
    defaultMessage: "Due",
    id: "ymrY0WuEYH",
    description: "Label for the due date row in the inbox job notification panel",
  },
  jobFactAssignedBy: {
    defaultMessage: "Assigned by",
    id: "yiL7MXIn0Z",
    description: "Label for the person who assigned the job in the inbox job notification panel",
  },
  jobFactTriggeredBy: {
    defaultMessage: "From",
    id: "VFKxmWNiwj",
    description: "Label for the person whose action caused the inbox job notification",
  },
  jobHistory: {
    defaultMessage: "History",
    id: "rNfY2MQhOk",
    description:
      "Heading above the list of every notification about the same job in the inbox panel",
  },
  startReview: {
    defaultMessage: "Start review",
    id: "TAEizXvBB9",
    description:
      "Primary button in the inbox panel that opens a job waiting for the reader's review",
  },
  startTask: {
    defaultMessage: "Start job",
    id: "0a/mKwxCbn",
    description: "Primary button in the inbox panel that opens a job assigned to the reader",
  },
  claimTask: {
    defaultMessage: "View job to claim",
    id: "Gy7BGbulOz",
    description: "Primary button in the inbox panel that opens a job anyone on the team can claim",
  },
  glossaryProposalApprovedType: {
    defaultMessage: "Term approved",
    id: "9FfUsozO7p",
    description: "Type label for a notification that a proposed glossary term was approved",
  },
  glossaryProposalRejectedType: {
    defaultMessage: "Term rejected",
    id: "BJJQ/5oqbY",
    description: "Type label for a notification that a proposed glossary term was rejected",
  },
  glossaryProposalApproved: {
    defaultMessage:
      "{count, plural, one {Your term was added to {glossary}} other {Your # terms were added to {glossary}}}",
    id: "0nwlYiY3Ma",
    description: "Inbox preview when a manager approves glossary terms the reader proposed",
  },
  glossaryProposalRejected: {
    defaultMessage:
      "{count, plural, one {Your term was not added to {glossary}} other {Your # terms were not added to {glossary}}}",
    id: "zm5RSrSlyo",
    description: "Inbox preview when a manager rejects glossary terms the reader proposed",
  },
  glossaryProposalReason: {
    defaultMessage: "{summary}: {reason}",
    id: "EvW9SESb2n",
    description: "Inbox preview of a glossary proposal decision followed by the reason",
  },
  glossaryReasonAlreadyInGlossary: {
    defaultMessage: "Already in glossary",
    id: "iAekVxgJZf",
    description: "Reason a proposed glossary term was rejected: the glossary has it already",
  },
  glossaryReasonWrongMeaning: {
    defaultMessage: "Wrong meaning",
    id: "0Nmv/TAv6E",
    description:
      "Reason a proposed glossary term was rejected: the translation means something else",
  },
  glossaryReasonStyleGuideConflict: {
    defaultMessage: "Style guide conflict",
    id: "Sq5O9xfGwX",
    description: "Reason a proposed glossary term was rejected: it breaks the style guide",
  },
  glossaryPanelLabel: {
    defaultMessage: "Term suggestion",
    id: "h7jqNsWrvq",
    description: "Accessible label of the inbox panel about a reviewed glossary proposal",
  },
  glossaryPanelReason: {
    defaultMessage: "Reason",
    id: "1CV7LAa3f5",
    description: "Label above the reason a glossary proposal was rejected in the inbox panel",
  },
  openGlossary: {
    defaultMessage: "Open glossary",
    id: "U1JyBK3z5C",
    description: "Button in the inbox panel that opens the glossary a proposal belongs to",
  },
  openGlossaryConcept: {
    defaultMessage: "Open concept",
    id: "k5JJB8C2zX",
    description: "Button in the inbox panel that opens the concept of an approved glossary term",
  },
  jobLate: {
    defaultMessage: "{actor} has not finished this job. It was due {dueAt}",
    id: "9SfW2ZjkR9",
    description:
      "Inbox notification preview for whoever made a job that is past its due date. {actor} is the person who has the job, {dueAt} a date and time",
  },
  jobFailed: {
    defaultMessage: "This job failed. Open it to see why and try again",
    id: "GkVMLlaaf4",
    description: "Inbox notification preview for whoever started a job that ended with an error",
  },
  jobDueChangedType: {
    defaultMessage: "New due date",
    id: "sxivb5PciF",
    description: "Inbox badge label for notifications that a job's due date changed",
  },
  jobUrgentType: {
    defaultMessage: "Urgent",
    id: "QwNcsU4g1q",
    description: "Inbox badge label for notifications that a manager marked a job as urgent",
  },
  jobFactUrgentFiles: {
    defaultMessage: "Urgent files",
    id: "g6ZsdIWaNk",
    description: "Label in the inbox job notification panel for the files marked as urgent",
  },
  jobLateType: {
    defaultMessage: "Late job",
    id: "uOjMzaE1L9",
    description:
      "Inbox badge label for notifications that someone is late with a job the reader made",
  },
  jobFailedType: {
    defaultMessage: "Job failed",
    id: "w+xuIsV+m+",
    description: "Inbox badge label for notifications that a job the reader started failed",
  },
  jobFactAssignedTo: {
    defaultMessage: "Assigned to",
    id: "W7QXLA6+4j",
    description: "Label in the inbox job notification panel for the person who has the job",
  },
  jobFactChangedBy: {
    defaultMessage: "Changed by",
    id: "rcCbC36m+d",
    description:
      "Label in the inbox job notification panel for the person who changed the due date",
  },
  approvalRequestedType: {
    defaultMessage: "Approval request",
    id: "xpUyFZd4ET",
    description: "Inbox badge label for a workflow that waits for the reader to approve it",
  },
  approvalDueSoonType: {
    defaultMessage: "Approval expires soon",
    id: "c65P0bDzY0",
    description: "Inbox badge label for an approval request that expires soon",
  },
  approvalWaiting: {
    defaultMessage: "Waits for your approval until {dueAt}",
    id: "5DKyTQBPmA",
    description:
      "Inbox list preview of an approval request. {dueAt} is the date and time the request expires",
  },
  approvalPanelLabel: {
    defaultMessage: "Approval request",
    id: "4IVlWiHbF7",
    description: "Accessible name of the inbox panel that shows an approval request",
  },
});
