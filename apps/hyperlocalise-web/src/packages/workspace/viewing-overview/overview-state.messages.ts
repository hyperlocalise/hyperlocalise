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

export const overviewStateMessages = defineMessages({
  openWorkNone: {
    defaultMessage: "No open jobs right now.",
    id: "HkWvdw6xLP",
    description: "Overview subtitle when no job is open",
  },
  openJobCount: {
    defaultMessage: "{count, plural, one {# open job} other {# open jobs}}",
    id: "Xr1HIe2J/p",
    description: "Part of the overview subtitle: how many jobs are open",
  },
  projectCount: {
    defaultMessage: "{count, plural, one {# project} other {# projects}}",
    id: "emFHeql8IJ",
    description: "Part of the overview subtitle: how many projects the work is in",
  },
  openWork: {
    defaultMessage: "{jobs} across {projects}.",
    id: "PZivVfni5m",
    description:
      "Overview subtitle: jobs is a text such as 6 open jobs, projects one such as 2 projects",
  },
  nextDeliveryToday: {
    defaultMessage: "The next delivery is today.",
    id: "t60/N2ZNqD",
    description: "Overview subtitle sentence after the open job count",
  },
  nextDeliveryTomorrow: {
    defaultMessage: "The next delivery is tomorrow.",
    id: "PEkzg893aQ",
    description: "Overview subtitle sentence after the open job count",
  },
  nextDeliveryOn: {
    defaultMessage: "The next delivery is on {date}.",
    id: "2r28+iJYtn",
    description:
      "Overview subtitle sentence after the open job count; date is a weekday or a calendar date",
  },
  dismiss: {
    defaultMessage: "Dismiss",
    id: "HH5u0YKDKf",
    description:
      "Button on a failed job under Needs your attention: takes it off this list for everyone in the workspace. The job itself stays.",
  },
  dismissed: {
    defaultMessage: "Dismissed",
    id: "d0x4INjdHy",
    description:
      "Shown on a failed job's row after it was dismissed for the whole workspace. An Undo button stands in the same row.",
  },
  dismissFailed: {
    defaultMessage: "Couldn't dismiss the failure",
    id: "xetvaC4vm4",
    description: "Error on a failed job's row when dismissing it did not work",
  },
  undoDismissFailed: {
    defaultMessage: "Couldn't bring the failure back",
    id: "ZaHDJRsLMo",
    description: "Error on a dismissed job's row when Undo did not work",
  },
  attentionSummary: {
    defaultMessage: "{count, plural, one {# item needs} other {# items need}} your attention.",
    id: "RQAWi5FJI6",
    description: "Overview subtitle when work is late or failed",
  },
  attentionCount: {
    defaultMessage:
      "{count, plural, one {# item needs your attention} other {# items need your attention}}",
    id: "hosyLj1pqE",
    description: "Part of the overview subtitle: how much work is late or failed",
  },
  attentionSummaryInProjects: {
    defaultMessage: "{items} across {projects}.",
    id: "3dWSvdyyzD",
    description:
      "Overview subtitle: items is a text such as 3 items need your attention, projects one such as 2 projects",
  },
  personalSummary: {
    defaultMessage: "You have {count, plural, one {# assignment} other {# assignments}}.",
    id: "TYbHoLLQGT",
    description: "Overview subtitle for a translator's assignments",
  },
  personalSummaryLanguage: {
    defaultMessage:
      "You have {count, plural, one {# assignment} other {# assignments}} in {language}.",
    id: "xx4FEnMc0/",
    description: "Overview subtitle for a translator whose assignments are all in one language",
  },
  assignmentCount: {
    defaultMessage: "{count, plural, one {# assignment} other {# assignments}}",
    id: "9n4JVgaWQ4",
    description: "Part of the overview subtitle: how many assignments the person has",
  },
  personalSummaryLanguages: {
    defaultMessage: "You have {assignments} in {languages}.",
    id: "+AifIeqm8y",
    description:
      "Overview subtitle for a translator: assignments is a text such as 3 assignments, languages one such as 2 languages",
  },
  personalDueToday: {
    defaultMessage: "{count, plural, one {# is due today.} other {# are due today.}}",
    id: "GpRHt6GLEE",
    description: "Overview subtitle sentence after the assignment count",
  },
  personalOverdue: {
    defaultMessage: "{count, plural, one {# is overdue.} other {# are overdue.}}",
    id: "FG+gPQ9nSI",
    description: "Overview subtitle sentence after the assignment count",
  },
  setupSummary: {
    defaultMessage: "Set up your workspace to start translating together.",
    id: "K+X1AuBE4f",
    description: "Overview subtitle in a new workspace",
  },
  caughtUpSummary: {
    defaultMessage:
      "You’re all caught up. {count, plural, one {The only language has been reviewed.} other {All # languages have been reviewed.}}",
    id: "onQPl9vC9A",
    description: "Overview subtitle when every project is reviewed and nothing is open",
  },
  jobsCompletedMetric: {
    defaultMessage: "Jobs completed",
    id: "s8NOGyJPdN",
    description: "Overview metric: jobs the person finished in the last 7 days",
  },
  wordsTranslatedMetric: {
    defaultMessage: "Words translated",
    id: "PKh9glNoh9",
    description: "Overview metric: words the person translated in the last 7 days",
  },
  assignedMetric: {
    defaultMessage: "Assigned to you",
    id: "Mr1jGnKpPX",
    description: "Overview metric: the person's open assignments",
  },
  assignedDueToday: {
    defaultMessage: "{count} due today",
    id: "zZEnZNfcHO",
    description: "Detail under the Assigned to you metric",
  },
  assignedOverdue: {
    defaultMessage: "{count} overdue",
    id: "VDYW19jl5j",
    description: "Detail under the Assigned to you metric",
  },
  assignedNoneDue: {
    defaultMessage: "None due today",
    id: "hM0nyo9EAw",
    description: "Detail under the Assigned to you metric",
  },
  awaitingReplies: {
    defaultMessage: "Awaiting replies",
    id: "QMAF/Uz2Rn",
    description: "Detail under the Open queries metric for queries the person asked",
  },
  noReplies: {
    defaultMessage: "No replies pending",
    id: "5DS8Je8lpI",
    description: "Detail under the Open queries metric when the person waits for nobody",
  },
  failedRuns: {
    defaultMessage: "{count, plural, one {# failed run} other {# failed runs}}",
    id: "IdcF689pjC",
    description: "Detail under the Automations metric",
  },
  allActive: {
    defaultMessage: "All active",
    id: "hITCmbSOsB",
    description: "Detail under the Automations metric when none is paused or failed",
  },
  allRunsSucceeded: {
    defaultMessage: "All runs succeeded",
    id: "yQ4iU18qg1",
    description: "Detail under the Automations metric when every recent run worked",
  },
  noWorkflows: {
    defaultMessage: "No workflows yet",
    id: "Fibd5JsZFT",
    description: "Detail under the Automations metric when there are none",
  },
  noP1: {
    defaultMessage: "No P1 queries",
    id: "ithDJr0hfJ",
    description: "Detail under the Open queries metric",
  },
  noOpenQueries: {
    defaultMessage: "No open queries",
    id: "5oRRthgVXX",
    description: "Detail under the Open queries metric when none is open",
  },
  noQuestions: {
    defaultMessage: "No questions yet",
    id: "QAA0FtzRfq",
    description: "Detail under the Open queries metric in a new workspace",
  },
  resolvedThisWeek: {
    defaultMessage: "{count} resolved this week",
    id: "qTGM+ILUPJ",
    description: "Detail under the Open queries metric when none is open",
  },
  attentionLabel: {
    defaultMessage: "Needs your attention",
    id: "KpX/Bendzs",
    description: "Overview section with late or failed work",
  },
  attentionError: {
    defaultMessage: "Couldn't load late and failed work.",
    id: "cACgMfNA09",
    description: "Error in the Needs your attention section",
  },
  contentSyncFailed: {
    defaultMessage: "Content sync failed",
    id: "6LXUVwdY10",
    description: "Title of a project whose content sync failed",
  },
  noAssignee: {
    defaultMessage: "No assignee",
    id: "781Rp2dMwz",
    description: "Shown when nobody has a late job",
  },
  assignedToAgent: {
    defaultMessage: "Assigned to an agent",
    id: "spXaEC7FVq",
    description: "Shown when an AI agent has a late job",
  },
  moreLanguages: {
    defaultMessage: "{languages} +{count}",
    id: "qhuLtg0BBQ",
    description: "Language names followed by how many more there are",
  },
  syncBlocked: {
    defaultMessage: "Sync blocked",
    id: "7FXaXxDRjv",
    description: "Status of failed content delivery",
  },
  releaseFailed: {
    defaultMessage: "Release failed",
    id: "g5VUzlF9Yd",
    description: "Status of a failed release",
  },
  jobFailed: {
    defaultMessage: "Failed",
    id: "FWOG19I5Ic",
    description: "Status of a failed job",
  },
  assign: {
    defaultMessage: "Assign",
    id: "GMFt3qO6r8",
    description: "Button to give a late job to someone",
  },
  reviewAction: {
    defaultMessage: "Review",
    id: "pycNh1s9Mg",
    description: "Button to review a job",
  },
  viewError: {
    defaultMessage: "View error",
    id: "3/8V5dIL08",
    description: "Button to see why something failed",
  },
  viewAction: {
    defaultMessage: "View",
    id: "YJXiwUwzAo",
    description: "Button to open a job",
  },
  actionLabel: {
    defaultMessage: "{action}: {title}",
    id: "VRZIq0yjxp",
    description: "Accessible name of a row's button: the button text, then what it acts on",
  },
  assignedLabel: {
    defaultMessage: "Assigned to you",
    id: "oh7PtEZPgq",
    description: "Overview section with the person's assignments",
  },
  viewMyJobs: {
    defaultMessage: "View My Jobs",
    id: "Odxvo6VkLj",
    description: "Link to the My Jobs page",
  },
  assignmentsError: {
    defaultMessage: "Couldn't load your assignments.",
    id: "OOT4iEH3ik",
    description: "Error in the Assigned to you section",
  },
  assignmentsCapped: {
    defaultMessage:
      "Only your most recently updated assignments were checked, so some may be missing here.",
    id: "FaouOImKXc",
    description: "Notice under a very long list of assignments that was cut off",
  },
  assignmentsOutdated: {
    defaultMessage: "Couldn't update your assignments, so this list may be out of date.",
    id: "K+1M7EY7uy",
    description: "Notice under assignments that loaded earlier, when the latest refresh failed",
  },
  assignmentsPartial: {
    defaultMessage: "Couldn't load some of your assignments.",
    id: "oCjy6xWvsG",
    description: "Notice under the assignments that did load",
  },
  wordsLeft: {
    defaultMessage: "{count, plural, one {# word left} other {# words left}}",
    id: "0LDjeNShdM",
    description: "Work left in a started assignment",
  },
  stringsLeft: {
    defaultMessage: "{count, plural, one {# string left} other {# strings left}}",
    id: "/8F6KvW4K2",
    description: "Work left in a started assignment",
  },
  wordsToTranslate: {
    defaultMessage: "{count, plural, one {# word to translate} other {# words to translate}}",
    id: "91n+pi4f3k",
    description: "Work in an assignment not started yet",
  },
  stringsToTranslate: {
    defaultMessage: "{count, plural, one {# string to translate} other {# strings to translate}}",
    id: "l0iK9vhWL4",
    description: "Work in an assignment not started yet",
  },
  stringsToReview: {
    defaultMessage: "{count, plural, one {# string to review} other {# strings to review}}",
    id: "MArwTOiULM",
    description: "Work in a review assignment",
  },
  continueAction: {
    defaultMessage: "Continue",
    id: "J3kLbYruQb",
    description: "Button to go on with a started assignment",
  },
  translateAction: {
    defaultMessage: "Translate",
    id: "9Ceqj/qH55",
    description: "Button to start a translation assignment",
  },
  openAction: {
    defaultMessage: "Open",
    id: "axWKojyoAo",
    description: "Button to open an assignment",
  },
  waitingLabel: {
    defaultMessage: "Waiting on others",
    id: "vZt+KRXJED",
    description: "Overview section with the person's queries nobody has answered",
  },
  waitingEmpty: {
    defaultMessage: "Nothing is waiting for a reply.",
    id: "ECeBasYu/J",
    description: "Empty state of the Waiting on others section",
  },
  askedName: {
    defaultMessage: "Asked {name}",
    id: "GbialytDwx",
    description: "Who a query was sent to",
  },
  setupLabel: {
    defaultMessage: "Get started",
    id: "NsaTUU0bEr",
    description: "Overview section with the first steps of a new workspace",
  },
  setupProgress: {
    defaultMessage: "{done} of {total} done",
    id: "TujwfalzX2",
    description: "How many of the first steps are done",
  },
  setupHide: {
    defaultMessage: "Hide",
    id: "2x+bnv4Yjn",
    description: "Button that hides the first steps of a new workspace",
  },
  stepDone: {
    defaultMessage: "Done",
    id: "q1ntFqWD2b",
    description: "A finished setup step",
  },
  projectStepTitle: {
    defaultMessage: "Create your first project",
    id: "FBIogRnKPx",
    description: "Setup step",
  },
  projectStepDetail: {
    defaultMessage: "Choose a source language and the languages you want to translate into.",
    id: "wVp/N+nt69",
    description: "Setup step detail",
  },
  projectStepAction: {
    defaultMessage: "Create project",
    id: "zzn4n9v7SB",
    description: "Setup step button",
  },
  contentStepTitle: {
    defaultMessage: "Add source content",
    id: "WFyIbMOiWb",
    description: "Setup step",
  },
  contentStepDetailLocked: {
    defaultMessage: "Upload a file or connect a repository once your project is ready.",
    id: "rSkSvWrgyN",
    description: "Setup step detail before there is a project",
  },
  contentStepDetail: {
    defaultMessage: "Upload a file or connect a repository.",
    id: "Z1kX+apUgc",
    description: "Setup step detail once there is a project",
  },
  contentStepFormats: {
    defaultMessage: "View formats",
    id: "kbK2d+MWgu",
    description: "Setup step link to the supported file formats",
  },
  contentStepAction: {
    defaultMessage: "Add content",
    id: "52z62MESOh",
    description: "Setup step button that opens the project's files",
  },
  contentStepFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "lXGO06Il1/",
    description: "Setup step detail once it is done: how many source files there are",
  },
  languageAssetsStepTitle: {
    defaultMessage: "Bring your glossary and translation memory",
    id: "hw3COd9fEo",
    description: "Setup step",
  },
  languageAssetsStepDetail: {
    defaultMessage:
      "Jobs reuse what your team has already translated. CSV, TBX, TMX, XLIFF or XLSX.",
    id: "1VCb8R4sEh",
    description: "Setup step detail",
  },
  languageAssetsStepAction: {
    defaultMessage: "Import",
    id: "E+2RjlOLZc",
    description: "Setup step button that opens a menu",
  },
  importMemory: {
    defaultMessage: "Translation memory",
    id: "ubW57DxWvd",
    description: "Menu item under Import",
  },
  importGlossary: {
    defaultMessage: "Glossary",
    id: "z6u4dx/C8Z",
    description: "Menu item under Import",
  },
  jobStepTitle: {
    defaultMessage: "Translate your first job",
    id: "3wOuiD0jD3",
    description: "Setup step",
  },
  jobStepDetail: {
    defaultMessage: "Pick the languages. AI drafts them, and people review.",
    id: "2Cl7rHj6WX",
    description: "Setup step detail",
  },
  jobStepAction: {
    defaultMessage: "New job",
    id: "zCEtcizgdU",
    description: "Setup step button",
  },
  teammatesStepTitle: {
    defaultMessage: "Invite translators and reviewers",
    id: "67n45NiNkh",
    description: "Setup step",
  },
  teammatesStepDetail: {
    defaultMessage: "They see only the work you give them.",
    id: "WJVVd6xYIv",
    description: "Setup step detail",
  },
  teammatesStepAction: {
    defaultMessage: "Invite people",
    id: "3t0cvERB9v",
    description: "Setup step button",
  },
  deliveryStepTitle: {
    defaultMessage: "Send the translations back",
    id: "p2jwJBJNlq",
    description: "Setup step",
  },
  deliveryStepDetail: {
    defaultMessage: "Set up a sync, or download the files.",
    id: "pL/qMQNWqd",
    description: "Setup step detail",
  },
  deliveryStepAction: {
    defaultMessage: "Open Sync",
    id: "z7T9Dg32zA",
    description: "Setup step button",
  },
  reviewedPercent: {
    defaultMessage: "{percent}% reviewed",
    id: "qIRmRSGGJ+",
    description: "Share of a project that is reviewed",
  },
  awaitingPercent: {
    defaultMessage: "{percent}% awaiting review",
    id: "skXQgs2Fn5",
    description: "Share of a project that is translated but not reviewed",
  },
  untranslatedPercent: {
    defaultMessage: "{percent}% untranslated",
    id: "2bkfmxsRMt",
    description: "Share of a project with no translation",
  },
  progressLabel: {
    defaultMessage:
      "{reviewed}% reviewed, {awaiting}% awaiting review, {untranslated}% untranslated",
    id: "elTdBqxDVL",
    description: "Accessible summary of a project's progress bar",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "1UowTSjECl",
    description: "How many languages a project has",
  },
  languagesAwaiting: {
    defaultMessage:
      "{count, plural, one {# language awaiting review} other {# languages awaiting review}}",
    id: "AXByHi5nRR",
    description: "How many languages of a project wait for review",
  },
  updatedAgo: {
    defaultMessage: "Updated {time}",
    id: "Gzhr1noMVG",
    description: "When a project last changed; time is relative, such as 12 minutes ago",
  },
  projectReviewed: {
    defaultMessage: "Reviewed",
    id: "gVG/gdlgL2",
    description: "Badge of a project whose translations are all reviewed",
  },
  projectAssigned: {
    defaultMessage: "{count} assigned",
    id: "NWv1BLajKQ",
    description: "Badge with the person's assignments in a project",
  },
});
