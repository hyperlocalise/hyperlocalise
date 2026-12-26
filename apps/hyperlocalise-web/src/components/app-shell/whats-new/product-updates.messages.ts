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

export const productUpdatesMessages = defineMessages({
  showChangesTitle: {
    defaultMessage: "See what changed in a translation",
    id: "RmgQeXnnt8",
    description: "Title of a product update about the Show changes command of the Content Editor",
  },
  showChangesText: {
    defaultMessage:
      "Show changes marks what was added and removed since the last person's edits, the approved text or the machine translation.",
    id: "PMq0Azxqh7",
    description:
      "Text of a product update. Show changes is the name of a command in the Content Editor",
  },
  memoryTitle: {
    defaultMessage: "More from your translation memory",
    id: "vMRUHkfkl6",
    description: "Title of a product update about translation memory matches",
  },
  memoryText: {
    defaultMessage:
      "A match that differs only in numbers, tags or links now gets the string's own, and the editor lists entries for a part of the string.",
    id: "GzEgQjEJ4O",
    description: "Text of a product update about translation memory matches",
  },
  urgentTitle: {
    defaultMessage: "Urgent jobs and files",
    id: "el+WQxpIv2",
    description: "Title of a product update about marking jobs and files as urgent",
  },
  urgentContributorText: {
    defaultMessage: "Urgent work moves to the top of My Jobs, and you are told in the Inbox.",
    id: "8yDUjndbFu",
    description: "Text of a product update about urgent jobs, for the people who do the work",
  },
  urgentManagerText: {
    defaultMessage: "Mark a job as urgent. It goes first, and the person who has it is told.",
    id: "T15hPwzg3P",
    description: "Text of a product update about urgent jobs, for the people who give the work",
  },
  referenceFilesTitle: {
    defaultMessage: "Reference files on a job",
    id: "thFXqa6w2x",
    description: "Title of a product update about files that explain a job",
  },
  referenceFilesText: {
    defaultMessage:
      "Read the brief or the layout beside your strings in the editor, or download it from the job's page.",
    id: "DnF8lDXRcF",
    description: "Text of a product update about files that explain a job",
  },
  spellingTitle: {
    defaultMessage: "Spelling checks in more languages",
    id: "f5gWMc+dpY",
    description: "Title of a product update about spelling checks",
  },
  spellingText: {
    defaultMessage: "Arabic, Czech, Danish, Greek, Ukrainian and more, with fewer wrong warnings.",
    id: "uzt+mDjcL2",
    description: "Text of a product update about spelling checks",
  },
  customFieldsTitle: {
    defaultMessage: "Fields of your own on jobs and projects",
    id: "OeWmCMizG3",
    description: "Title of a product update about the workspace's own fields",
  },
  customFieldsText: {
    defaultMessage:
      "Track a client, a PO number or a budget. Ask for them in New job, then sort, group and filter the new Table view by them.",
    id: "HJ1TEpV8Mc",
    description: "Text of a product update about the workspace's own fields",
  },
  openCustomFields: {
    defaultMessage: "Open Custom fields",
    id: "CEVL9uYblf",
    description:
      "Link of a product update that opens the settings page with the workspace's own fields",
  },
  sampleCheckTitle: {
    defaultMessage: "Check a random sample before you deliver",
    id: "PqXptnnkzE",
    description: "Title of a product update about checking a random sample of a finished task",
  },
  sampleCheckText: {
    defaultMessage:
      "Have a second person check some strings of a finished task. If the score is too low, send it back or have the rest reviewed.",
    id: "E93KeTE2X0",
    description: "Text of a product update about checking a random sample of a finished task",
  },
  managerNotesTitle: {
    defaultMessage: "Notes on a job that only managers see",
    id: "DCZsXIDVdi",
    description: "Title of a product update about notes for managers on a job",
  },
  managerNotesText: {
    defaultMessage:
      "Write down the budget or the real deadline under a job's description. Translators, reviewers and vendors never see it.",
    id: "3QuIQRXdqs",
    description: "Text of a product update about notes for managers on a job",
  },
  syncServicesTitle: {
    defaultMessage: "Sync your help center, CMS and marketing emails",
    id: "RKUTR1PC2q",
    description: "Title of a product update about syncing content from other services",
  },
  syncServicesText: {
    defaultMessage:
      "Bring in content from Zendesk, Notion, Contentful, HubSpot, Braze and more, and send approved translations back.",
    id: "jc10ykqoHd",
    description: "Text of a product update about syncing content from other services",
  },
  repositorySyncsTitle: {
    defaultMessage: "Several repository syncs in one project",
    id: "oX2cGAk4jU",
    description: "Title of a product update about syncing with code repositories",
  },
  repositorySyncsText: {
    defaultMessage: "Each sync has its own folder, branch and schedule.",
    id: "9ilYPmy7c2",
    description: "Text of a product update about syncing with code repositories",
  },
  deliverTitle: {
    defaultMessage: "Deliver only after reviews",
    id: "O+3TJFgpm/",
    description: "Title of a product update about the Deliver translations setting",
  },
  deliverText: {
    defaultMessage: "Hold a translation back until one or two people have approved it.",
    id: "gbR+vu0nlU",
    description: "Text of a product update about the Deliver translations setting",
  },
  scannedPdfsTitle: {
    defaultMessage: "Translate scanned PDFs",
    id: "rAJsZV17br",
    description: "Title of a product update about PDFs without text that can be selected",
  },
  scannedPdfsText: {
    defaultMessage: "AI reads the text on the pages, then you review it like any other file.",
    id: "jWz9BaSMVv",
    description: "Text of a product update about PDFs without text that can be selected",
  },
  openContentEditor: {
    defaultMessage: "Open Content Editor",
    id: "NfH7q5tJkz",
    description: "Link from a product update to the Content Editor of the current project",
  },
  openMyJobs: {
    defaultMessage: "Open My Jobs",
    id: "af06D1EqfE",
    description: "Link from a product update to the reader's own jobs",
  },
  openJobs: {
    defaultMessage: "Open Jobs",
    id: "EhI9lp1o+c",
    description: "Link from a product update to the workspace's jobs",
  },
  openSync: {
    defaultMessage: "Open Sync",
    id: "5u9JVpuKHk",
    description: "Link from a product update to the Sync page of the current project",
  },
  openFiles: {
    defaultMessage: "Open Files",
    id: "W9RtEIkE91",
    description: "Link from a product update to the files of the current project",
  },
  openProjectSettings: {
    defaultMessage: "Open project settings",
    id: "mTMx/x68rK",
    description: "Link from a product update to the settings of the current project",
  },
  openProjects: {
    defaultMessage: "Open Projects",
    id: "yIpDF3nj3m",
    description:
      "Link from a product update about one project's pages, when the reader is not in a project",
  },
});
