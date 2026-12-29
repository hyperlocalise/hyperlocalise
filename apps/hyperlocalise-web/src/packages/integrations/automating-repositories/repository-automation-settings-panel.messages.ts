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
"use client";

import { defineMessages } from "react-intl";

export const repositoryAutomationSettingsPanelMessages = defineMessages({
  selectProjectPlaceholder: {
    defaultMessage: "Select a project",
    id: "heSbClUFGX",
    description: "Placeholder for Hyperlocalise project select fields",
  },
  loadSettingsFailed: {
    defaultMessage: "Couldn't load the automation settings",
    id: "6owo7d0xd5",
    description: "Error when repository automation settings fail to load",
  },
  loadProjectsFailed: {
    defaultMessage: "Couldn't load projects",
    id: "Q//f7oKfbB",
    description: "Error when organization projects fail to load for automation settings",
  },
  saveFailedToast: {
    defaultMessage: "Couldn't save the automation settings",
    id: "VOgPWangfj",
    description: "Toast when repository automation settings save fails",
  },
  resetFailed: {
    defaultMessage: "Couldn't reset the automation settings",
    id: "Huoo/Y7I+j",
    description: "Error when repository automation settings reset fails",
  },
  triggerOff: {
    defaultMessage: "Off",
    id: "sp82GiYbAh",
    description: "Trigger mode option when automation triggers are disabled",
  },
  triggerOnPush: {
    defaultMessage: "On push",
    id: "2kT6l4vS6b",
    description: "Trigger mode option when automation runs on git push",
  },
  triggerScheduled: {
    defaultMessage: "Scheduled",
    id: "Up6UMTbrGA",
    description: "Trigger mode option when automation runs on a schedule",
  },
  enableRepositoryHint: {
    defaultMessage: "Turn on this repository to configure translation automation.",
    id: "d4xCNC0DPM",
    description:
      "Hint shown when repository automation cannot be configured because repo is disabled",
  },
  archivedRepositoryHint: {
    defaultMessage: "Archived repositories cannot use translation automation.",
    id: "UP0P0zCDA/",
    description:
      "Hint shown when repository automation cannot be configured because repo is archived",
  },
  loadError: {
    defaultMessage: "Couldn't load the automation settings.",
    id: "vhO1obH4Dm",
    description: "Error message when automation settings query fails",
  },
  intro: {
    defaultMessage:
      "Configure how Hyperlocalise syncs source strings and translations for <repositoryName>{repositoryFullName}</repositoryName>.",
    id: "hSh2lnNLxs",
    description: "Introduction text for repository automation settings",
  },
  openFullPageEditor: {
    defaultMessage: "Open full-page editor",
    id: "VdjibQd9gV",
    description: "Link to open repository automation settings on a dedicated page",
  },
  workflowsTitle: {
    defaultMessage: "Workflows",
    id: "J5QEeAEILc",
    description: "Section heading for automation workflow toggles",
  },
  workflowsDescription: {
    defaultMessage: "Choose which automation jobs run for this repository.",
    id: "uUnWGsYCBS",
    description: "Section description for automation workflow toggles",
  },
  pushSourceLabel: {
    defaultMessage: "Push source to Hyperlocalise",
    id: "9KmYVi7cCO",
    description: "Label for the push source workflow toggle",
  },
  pushSourceDescription: {
    defaultMessage: "Import source strings from GitHub into your Hyperlocalise project.",
    id: "9jAoFf+NA5",
    description: "Description for the push source workflow toggle",
  },
  hyperlocaliseProjectLabel: {
    defaultMessage: "Hyperlocalise project",
    id: "F60WBL3vGu",
    description: "Label for project select fields in automation settings",
  },
  pushSourceProjectDescription: {
    defaultMessage: "Source strings are pushed into this project.",
    id: "6xwxjrmrdy",
    description: "Description for the push source project select field",
  },
  pullTranslationsLabel: {
    defaultMessage: "Pull translations to GitHub",
    id: "4Qb5sAFHM8",
    description: "Label for the pull translations workflow toggle",
  },
  pullTranslationsDescription: {
    defaultMessage: "Opens a pull request with updated translation files when sync succeeds.",
    id: "33ZcrkXcDM",
    description: "Description for the pull translations workflow toggle",
  },
  pullTranslationsProjectDescription: {
    defaultMessage: "Translations are read from this project before opening the pull request.",
    id: "n+jmfgFlG0",
    description: "Description for the pull translations project select field",
  },
  commitMessageLabel: {
    defaultMessage: "Commit message",
    id: "WqbEvj8vp/",
    description: "Label of the field for the message of the commit with translations",
  },
  commitMessageDescription: {
    defaultMessage:
      "Also the title of new pull requests. One that is already open keeps its title.",
    id: "HTVz3lg6Bo",
    description: "Description of the commit message field of a repository's automation",
  },
  validationLabel: {
    defaultMessage: "Localization check",
    id: "BjoXu+/Pje",
    description: "Label for the localization validation workflow toggle",
  },
  validationDescription: {
    defaultMessage: "Runs <command>hl check</command> against repository translation files.",
    id: "yXOtXZjqsN",
    description: "Description for the localization validation workflow toggle",
  },
  validationBlockLabel: {
    defaultMessage: "Block on failure",
    id: "477uPaXfz1",
    description: "Label for blocking automation when localization check fails",
  },
  validationBlockDescription: {
    defaultMessage: "Fail the automation run when the localization check reports errors.",
    id: "cjBFGkHog4",
    description: "Description for blocking automation when localization check fails",
  },
  triggerTitle: {
    defaultMessage: "Trigger",
    id: "WuN0lCA6yk",
    description: "Section heading for automation trigger settings",
  },
  triggerDescription: {
    defaultMessage: "Push and scheduled triggers are mutually exclusive.",
    id: "mE9BVZ+4OT",
    description: "Section description for automation trigger settings",
  },
  branchPatternsLabel: {
    defaultMessage: "Branch patterns",
    id: "dW35I3VMSZ",
    description: "Label for branch pattern input in push trigger settings",
  },
  branchPatternsDescription: {
    defaultMessage:
      "Use glob patterns such as <mainExample>main</mainExample> or <releaseExample>release/*</releaseExample>. Up to 32 patterns.",
    id: "3AEM15DaMz",
    description: "Description for branch pattern input in push trigger settings",
  },
  branchPatternPlaceholder: {
    defaultMessage: "main",
    id: "vK7GusCjy3",
    description: "Placeholder for branch pattern input",
  },
  addBranchPattern: {
    defaultMessage: "Add",
    id: "xovEZE5T2r",
    description: "Button label to add a branch pattern",
  },
  removeBranchPatternAriaLabel: {
    defaultMessage: "Remove {branch}",
    id: "g5YfEeVlsF",
    description: "Aria label for removing a branch pattern badge",
  },
  cadenceLabel: {
    defaultMessage: "Cadence",
    id: "usZU30knmw",
    description: "Label for scheduled automation cadence select",
  },
  cadenceHourly: {
    defaultMessage: "Hourly",
    id: "TR2IFwpfx/",
    description: "Scheduled cadence option for hourly runs",
  },
  cadenceDaily: {
    defaultMessage: "Daily",
    id: "1V22/7VZBT",
    description: "Scheduled cadence option for daily runs",
  },
  cadenceWeekly: {
    defaultMessage: "Weekly",
    id: "Y19LAzxjpx",
    description: "Scheduled cadence option for weekly runs",
  },
  scheduledHourLabel: {
    defaultMessage: "Hour",
    id: "LcZxj/pk5J",
    description: "Label for scheduled automation hour select",
  },
  scheduledHourOption: {
    defaultMessage: "{hour}:00",
    id: "ayQm+lJH/B",
    description: "Option label for a scheduled automation hour",
  },
  scheduledDayLabel: {
    defaultMessage: "Day of week",
    id: "wBNC3JBHju",
    description: "Label for scheduled automation day-of-week select",
  },
  scheduledTimezoneLabel: {
    defaultMessage: "Timezone",
    id: "XMHsfUaoDt",
    description: "Label for scheduled automation timezone input",
  },
  scheduledTimezonePlaceholder: {
    defaultMessage: "UTC",
    id: "Zy8ZOSNNhB",
    description: "Placeholder for scheduled automation timezone input",
  },
  statusCheckTitle: {
    defaultMessage: "GitHub status check",
    id: "WZko2fwHOK",
    description: "Section heading for GitHub status check settings",
  },
  statusCheckDescription: {
    defaultMessage:
      "Publish a check run so teams can see localization results on commits and pull requests.",
    id: "lmsnisjyr6",
    description: "Section description for GitHub status check settings",
  },
  statusCheckEnabledLabel: {
    defaultMessage: "Turn on check run",
    id: "4lA+ClhSp7",
    description: "Label for enabling GitHub status checks",
  },
  statusCheckEnabledDescription: {
    defaultMessage: "Shows localization automation status in GitHub Checks.",
    id: "+WcpU6CzaH",
    description: "Description for enabling GitHub status checks",
  },
  statusCheckModeLabel: {
    defaultMessage: "Check mode",
    id: "rhfG3eu2aR",
    description: "Label for GitHub status check mode select",
  },
  statusCheckAdvisory: {
    defaultMessage: "Advisory",
    id: "3gBCC4Vt7Q",
    description: "GitHub status check mode that reports results without blocking",
  },
  statusCheckBlocking: {
    defaultMessage: "Blocking",
    id: "/9tSalqpWn",
    description: "GitHub status check mode that can block pull requests",
  },
  statusCheckBlockingDescription: {
    defaultMessage:
      "Blocking checks can fail pull requests when combined with <link>branch protection rules</link>.",
    id: "orN5K1E2Yc",
    description: "Description for blocking GitHub status check mode",
  },
  configVersion: {
    defaultMessage: "Config version: <version>{configVersion}</version>",
    id: "3r10YA/kX+",
    description: "Metadata label showing saved automation config version",
  },
  nextScheduledRun: {
    defaultMessage: "Next scheduled run: <time>{nextRunAt}</time>",
    id: "L7iavACo3u",
    description: "Metadata label showing next scheduled automation run time",
  },
  resetSettings: {
    defaultMessage: "Reset settings",
    id: "EZ0iYWNVvs",
    description: "Button label to reset repository automation settings",
  },
  saveSettings: {
    defaultMessage: "Save settings",
    id: "U7qjKZzoBx",
    description: "Button label to save repository automation settings",
  },
  savingSettings: {
    defaultMessage: "Saving...",
    id: "nJUCs4vSKi",
    description: "Button label while repository automation settings are saving",
  },
  resetDialogTitle: {
    defaultMessage: "Reset automation settings?",
    id: "TpaF4AqL/5",
    description: "Confirmation dialog title for resetting automation settings",
  },
  resetDialogDescription: {
    defaultMessage:
      "This clears saved workflows, triggers, and status check settings for this repository. GitHub metadata sync is not affected.",
    id: "G8MBSDjILS",
    description: "Confirmation dialog description for resetting automation settings",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "ODcZRmwDmR",
    description: "Cancel button label in reset automation settings dialog",
  },
});
