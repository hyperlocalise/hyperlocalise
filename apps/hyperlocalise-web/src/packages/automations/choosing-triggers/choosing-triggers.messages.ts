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

export const choosingTriggersMessages = defineMessages({
  selectRepository: {
    defaultMessage: "Select repository",
    id: "Tmw2QL/c7u",
    description: "Placeholder when no GitHub repository is selected",
  },
  unknownRepository: {
    defaultMessage: "Unknown repository",
    id: "5Yf/LdtZRn",
    description: "Label when a selected repository id is not in the loaded list",
  },
  repositoryDisabledSuffix: {
    defaultMessage: "{name} (turned off)",
    id: "6YlC+CTFog",
    description: "Repository option label when the repository is disabled",
  },
  repositoryLabel: {
    defaultMessage: "Repository",
    id: "Omhk26keD1",
    description: "Label for the GitHub repository select",
  },
  branchesPlaceholder: {
    defaultMessage: "Branches",
    id: "xx4TyhA9Af",
    description: "Branch pattern selector label when no branches are added",
  },
  branchPatternsMenu: {
    defaultMessage: "Branch patterns",
    id: "+PVFGa3knF",
    description: "Title of the popover that lists the branch patterns and adds one",
  },
  noBranchesAdded: {
    defaultMessage: "No branches added",
    id: "Tm/8Q9uIIU",
    description: "Empty state when no branch patterns are configured",
  },
  removeBranch: {
    defaultMessage: "Remove {branch}",
    id: "CsjaTK1mNt",
    description: "Name of the button that takes a branch pattern away, for screen readers",
  },
  branchPatternAriaLabel: {
    defaultMessage: "Branch pattern",
    id: "/JO0yJokSA",
    description: "Label of the field that adds a branch pattern",
  },
  addBranch: {
    defaultMessage: "Add",
    id: "uqGZNAVfVF",
    description: "Button to add a branch pattern",
  },
  connectFirstShortcut: {
    defaultMessage: "Connect first",
    id: "dYlXc1BTpY",
    description: "Shortcut hint when an integration must be connected first",
  },
  triggerSection: {
    defaultMessage: "Trigger",
    id: "WuN0lCA6yk",
    description: "Section heading for automation trigger settings",
  },
  contentfulWebhookDisconnectedDescription: {
    defaultMessage: "Connect Contentful in Integrations before this trigger can run.",
    id: "PsCe6RXT6P",
    description: "Description for Contentful webhook trigger when Contentful is not connected",
  },
  webChatUrlPending: {
    defaultMessage: "Save this automation to get a public chat URL.",
    id: "AuCHneqNSE",
    description: "Hint shown before a web chat automation has been saved",
  },
  openChat: {
    defaultMessage: "Open chat",
    id: "44pqWnLnX7",
    description: "Button to open the public web chat page",
  },
  githubGroup: {
    defaultMessage: "GitHub",
    id: "3FORZKT8kA",
    description: "Group label for the GitHub triggers in the trigger menu",
  },
  manual: {
    defaultMessage: "Manually triggered",
    id: "Q1L+yJ8XSQ",
    description: "Trigger option: runs only start when a teammate queues one",
  },
  scheduled: {
    defaultMessage: "On a schedule",
    id: "Esko1i+4Ce",
    description: "Trigger option: runs start on a recurring schedule",
  },
  githubPush: {
    defaultMessage: "A push is made",
    id: "Y5eLpV2pW7",
    description: "Trigger option: runs start when commits are pushed to a GitHub branch",
  },
  githubPullRequest: {
    defaultMessage: "A pull request is made",
    id: "2oVtczeNOQ",
    description: "Trigger option: runs start when a GitHub pull request is opened",
  },
  githubPushOrPullRequest: {
    defaultMessage: "A push or pull request is made",
    id: "dRdu6AmG9q",
    description: "Trigger option: runs start on a GitHub push or a pull request",
  },
  contentful: {
    defaultMessage: "A Contentful entry is published",
    id: "POwFafn88U",
    description: "Trigger option: runs start when Contentful sends an entry publish webhook",
  },
  sourceUpload: {
    defaultMessage: "A source file is uploaded",
    id: "BN2svhpj+I",
    description: "Trigger option: runs start when a source file is uploaded to the project",
  },
  googleDrive: {
    defaultMessage: "Files change in Google Drive",
    id: "UgGsS3G7nT",
    description:
      "Trigger option: runs start when files in the automation's Google Drive folders are added or edited",
  },
  googleDriveWatching: {
    defaultMessage:
      "Checked every 15 minutes. A run starts when a file in the chosen folders is added or edited. Translations written back to Drive do not start a run.",
    id: "E7BIsfV5Ko",
    description: "Explains how often the Google Drive trigger checks for changed files",
  },
  googleDriveChooseFiles: {
    defaultMessage:
      "Choose Google Drive folders or files in the Google Drive tool for this trigger to watch.",
    id: "OhHA3+4Wkh",
    description: "Shown under the Google Drive trigger when no folders or files are chosen yet",
  },
  webChat: {
    defaultMessage: "A web chat message arrives",
    id: "GwpF6lZmgi",
    description: "Trigger option: the public web chat starts runs",
  },
  toBranch: {
    defaultMessage: "to branch",
    id: "WxCNLYrtLZ",
    description: "Prose between a GitHub trigger name and its branch selector",
  },
  ofRepository: {
    defaultMessage: "of",
    id: "iZDkCT6NKD",
    description: "Prose between the branch selector and the repository selector",
  },
  every: {
    defaultMessage: "every",
    id: "jSv2EzfhBb",
    description: "Prose before the schedule cadence selector",
  },
  cadenceHour: {
    defaultMessage: "hour",
    id: "GBrU/Yf91B",
    description: "Schedule cadence option, read as 'every hour'",
  },
  cadenceDay: {
    defaultMessage: "day",
    id: "bhOiFiy9f9",
    description: "Schedule cadence option, read as 'every day'",
  },
  cadenceWeek: {
    defaultMessage: "week",
    id: "Vqod37n0hK",
    description: "Schedule cadence option, read as 'every week'",
  },
  onWeekday: {
    defaultMessage: "on",
    id: "/pluRPE2+f",
    description: "Prose before the weekday selector of a weekly schedule",
  },
  at: {
    defaultMessage: "at",
    id: "qXrjzjRe0i",
    description: "Prose before the hour selector of a schedule",
  },
  cadenceAriaLabel: {
    defaultMessage: "Schedule cadence",
    id: "fTTzRnUPpJ",
    description: "Accessible label for the schedule cadence selector",
  },
  weekdayAriaLabel: {
    defaultMessage: "Schedule weekday",
    id: "CKG9S/rkQM",
    description: "Accessible label for the schedule weekday selector",
  },
  hourAriaLabel: {
    defaultMessage: "Schedule hour",
    id: "GkBUFyeO69",
    description: "Accessible label for the schedule hour selector",
  },
  chatUrl: {
    defaultMessage: "Chat URL",
    id: "g5OYzJZ1DT",
    description: "Prose before the public web chat URL field",
  },
  contentfulOfType: {
    defaultMessage: "of type",
    id: "rQ7m4xP0Uf",
    description: "Prose between the Contentful trigger name and the content types that start a run",
  },
  contentfulAnyType: {
    defaultMessage: "of any content type",
    id: "AQFTimLagD",
    description: "Prose after the Contentful trigger name when every content type starts a run",
  },
  contentfulStaleTypes: {
    defaultMessage: "The Contentful connection no longer sends {types}.",
    id: "etGrrE3iiC",
    description:
      "Notice under the Contentful trigger listing saved content types the connection has stopped sending",
  },
  contentfulRemoveStaleTypes: {
    defaultMessage: "Remove from this automation",
    id: "v+BgpDuXDb",
    description:
      "Button that drops the content types the Contentful connection no longer sends from the automation's saved list",
  },
  contentfulConnectionUnavailable: {
    defaultMessage:
      "This automation's Contentful connection is turned off or no longer exists, so no run will start. Choose another in the Contentful tool.",
    id: "7Fj7Qa1LVw",
    description:
      "Warning under the Contentful trigger when the automation's chosen connection is disabled or deleted",
  },
  contentfulNoStartingType: {
    defaultMessage:
      "The Contentful connection no longer sends any of this automation's content types, so no run will start.",
    id: "92wPWgG68Q",
    description:
      "Warning under the Contentful trigger when none of the automation's saved content types is sent by the connection",
  },
  contentfulUseConnectionTypes: {
    defaultMessage: "Use the connection's content types",
    id: "02hUDkxuJ0",
    description:
      "Button that replaces the automation's saved Contentful content types with the connection's current ones",
  },
});
