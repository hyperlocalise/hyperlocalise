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

export const projectContentSyncPanelMessages = defineMessages({
  title: {
    defaultMessage: "Sync",
    id: "kNzPwDjtB/",
    description: "Heading of the project settings panel that syncs files with a repository",
  },
  newTitle: {
    defaultMessage: "New sync",
    id: "gwktwVJXo1",
    description: "Title of the page that sets up a repository sync for a project",
  },
  backToSync: {
    defaultMessage: "Sync",
    id: "KYvthihx85",
    description: "Link from a repository sync back to the project's Sync page",
  },
  errorGitHubAutomationOverlap: {
    defaultMessage:
      "This repository already syncs into the project from its Automation settings in Integrations. Turn that off first, or choose another repository.",
    id: "r83Jc3lPDi",
    description: "Error when a new GitHub sync would repeat the repository's automation settings",
  },
  errorFolderTaken: {
    defaultMessage:
      "Another sync in this project uses this project folder, or a folder inside or around it. Choose a different project folder.",
    id: "SL+5hFbcTB",
    description: "Error when two syncs of a project would keep files in overlapping folders",
  },
  errorRepositoryTaken: {
    defaultMessage:
      "Another sync in this project already uses this repository folder and branch. Change that sync, or choose a different folder or branch.",
    id: "TXYoZ1G3+g",
    description: "Error when two syncs of a project would read the same repository files",
  },
  syncOnPushHelp: {
    defaultMessage: "Run each time someone pushes to the branch",
    id: "C1PqhCIQad",
    description: "Checkbox that runs a repository sync on every push to its branch",
  },
  syncOnPushBitbucketHelp: {
    defaultMessage: "The connected Bitbucket account needs admin access to the repository.",
    id: "rIlMQQv+rw",
    description: "Help under the checkbox that runs a Bitbucket sync on every push",
  },
  syncOnPushGitLabHelp: {
    defaultMessage:
      "The GitLab connection's token needs the api scope and at least the Maintainer role in the repository.",
    id: "e+fUJS8rqe",
    description: "Help under the checkbox that runs a GitLab sync on every push",
  },
  syncOnPublishLabel: {
    defaultMessage: "Sync on publish",
    id: "t3oL+kJf1H",
    description: "Label of the row with the checkbox that runs a Contentful sync on every publish",
  },
  syncOnPublishHelp: {
    defaultMessage: "Run each time someone publishes an entry",
    id: "40FJ8vt5gK",
    description:
      "Checkbox that runs a Contentful sync when an entry of its content types is published",
  },
  syncOnPublishTokenHelp: {
    defaultMessage:
      "The Contentful connection's token needs permission to manage webhooks in the space.",
    id: "nvFf1lDl1X",
    description: "Help under the checkbox that runs a Contentful sync on every publish",
  },
  runOnPublish: {
    defaultMessage: "On publish",
    id: "PCAouT3Hdx",
    description: "Label for a sync run started by an entry that was published in Contentful",
  },
  notePublish: {
    defaultMessage: "First sync when the next entry is published.",
    id: "imYqVQElX0",
    description: "Note beside the buttons of a new Contentful sync that runs on a publish",
  },
  errorContentfulWebhookFailed: {
    defaultMessage:
      "Contentful didn't let Hyperlocalise run this sync on publish. The connection's token needs permission to manage webhooks in the space; turn off Sync on publish to save without it.",
    id: "2fz46rWYjh",
    description: "Error when Contentful refused to add the publish webhook while saving a sync",
  },
  loadError: {
    defaultMessage: "Couldn't load the sync settings.",
    id: "R+xz3tZj99",
    description: "Error shown when the project sync settings fail to load",
  },
  saveError: {
    defaultMessage: "Couldn't save the sync settings.",
    id: "bsd+lwFXBf",
    description: "Error shown when saving the project sync settings fails",
  },
  repositoryLabel: {
    defaultMessage: "Repository",
    id: "6HbWUjcTj7",
    description: "Label for the repository picker in the project Sync panel",
  },
  repositoryPlaceholder: {
    defaultMessage: "Choose a repository",
    id: "Mj8cMFDFRg",
    description: "Placeholder for the repository picker in the project Sync panel",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "gsrh5zQdZC",
    description: "Link from the project Sync panel to the Integrations page",
  },
  providerFolderLabel: {
    defaultMessage: "Repository folder",
    id: "1U++3URWS4",
    description: "Label for the repository folder field in the project Sync panel",
  },
  providerFolderHelp: {
    defaultMessage: "The folder in the repository that holds the source files.",
    id: "10rsNXcp9R",
    description: "Help text for the repository folder field in the project Sync panel",
  },
  projectFolderLabel: {
    defaultMessage: "Project folder",
    id: "ai2FI9MiCn",
    description: "Label for the project folder field in the project Sync panel",
  },
  projectFolderHelp: {
    defaultMessage: "Each sync has a folder of its own, so two never overwrite each other.",
    id: "N7fl2m54K2",
    description: "Help text for the project folder field in the project Sync panel",
  },
  scheduleLabel: {
    defaultMessage: "Schedule",
    id: "qxAtQr1hgC",
    description: "Label for the schedule picker in the project Sync panel",
  },
  scheduleManual: {
    defaultMessage: "Only when I click Sync now",
    id: "JRHfM8uH3R",
    description: "Schedule option: the project syncs only when someone clicks Sync now",
  },
  scheduleHourly: {
    defaultMessage: "Every hour",
    id: "EIpgZS0MVO",
    description: "Schedule option: the project syncs every hour",
  },
  scheduleDaily: {
    defaultMessage: "Every day",
    id: "lvk9CHFHpK",
    description: "Schedule option: the project syncs once a day",
  },
  nextRun: {
    defaultMessage: "Next scheduled sync: {time}",
    id: "a1QYZOb8v/",
    description: "Shows when the next scheduled project sync will start",
  },
  save: {
    defaultMessage: "Save",
    id: "OawVGF0jzY",
    description: "Button that saves the project sync settings",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "qtB7+3Uye/",
    description: "Save button text while the project sync settings are saving",
  },
  syncNow: {
    defaultMessage: "Sync now",
    id: "HgPHDYcLMY",
    description: "Button that starts a project sync at once",
  },
  syncStarted: {
    defaultMessage: "Sync started.",
    id: "hTJoIyVnsC",
    description: "Read to screen readers after Sync now starts a project sync",
  },
  syncStartError: {
    defaultMessage: "Couldn't start the sync.",
    id: "E8ukDCqD67",
    description: "Error shown when Sync now fails to start a project sync",
  },
  syncInProgress: {
    defaultMessage: "A sync is already running.",
    id: "AVXDmG66Yd",
    description: "Error shown when Sync now is clicked while a project sync is running",
  },
  saveBeforeSync: {
    defaultMessage: "Save your changes before syncing.",
    id: "e54flb2PR8",
    description:
      "Hint shown when Sync now is disabled because the sync settings have unsaved edits",
  },
  remove: {
    defaultMessage: "Remove sync",
    id: "S3Dsv7C7Nh",
    description: "Button that removes the project's sync settings",
  },
  removeTitle: {
    defaultMessage: "Remove this sync?",
    id: "aaZVrMV4FV",
    description: "Title of the dialog confirming removal of the project sync settings",
  },
  removeDescription: {
    defaultMessage: "Its settings and run history are deleted. Files already in the project stay.",
    id: "GI1MHVd5oz",
    description: "Description of the dialog confirming removal of the project sync settings",
  },
  removeConfirm: {
    defaultMessage: "Remove sync",
    id: "9mB6GQzTBy",
    description: "Confirm button in the dialog confirming removal of the project sync settings",
  },
  removeError: {
    defaultMessage: "Couldn't remove the sync.",
    id: "dWlyJzszXO",
    description: "Error shown when removing the project sync settings fails",
  },
  runsTitle: {
    defaultMessage: "Recent syncs",
    id: "4oWir+lPBP",
    description: "Heading of the list of recent project sync runs",
  },
  noRuns: {
    defaultMessage: "No syncs yet.",
    id: "vrbsvX/uWN",
    description: "Shown when the project has no sync runs",
  },
  runManual: {
    defaultMessage: "Started by hand",
    id: "G1iUqTOOGV",
    description: "Shows that a project sync run was started with Sync now",
  },
  runScheduled: {
    defaultMessage: "Scheduled",
    id: "RtFvRzHXme",
    description: "Shows that a project sync run was started by its schedule",
  },
  runPulled: {
    defaultMessage:
      "{uploaded, plural, one {# file imported} other {# files imported}}, {skipped, number} unchanged",
    id: "sBD3fLEfW2",
    description: "Summary of the source files a project sync run imported",
  },
  runWritten: {
    defaultMessage:
      "{written, plural, =0 {No new translations to send} one {# translated file sent} other {# translated files sent}}",
    id: "ObksDhMzPR",
    description: "Summary of the translated files a project sync run sent back to the repository",
  },
  runHeldBack: {
    defaultMessage:
      "{held, plural, one {# language file waits} other {# language files wait}} until every translation in it is approved",
    id: "e4UP1KeoEn",
    description:
      "Count of language files a GitLab sync run held back because a page is sent whole, once fully approved",
  },
  runNotSent: {
    defaultMessage:
      "{count, plural, one {# file wasn't sent back} other {# files weren't sent back}}: the format isn't supported yet, or the repository's copy couldn't be read",
    id: "YvKNfbM9SW",
    description: "Count of source files a GitLab sync run couldn't write a language file for",
  },
  runListsHeldBack: {
    defaultMessage:
      "{count, plural, one {# list was left as the repository has it} other {# lists were left as the repository has them}} until every item in it is approved",
    id: "gLwbnoGaiP",
    description:
      "Count of JSON lists a GitLab sync run left unchanged because an item had no approved text",
  },
  runConflicts: {
    defaultMessage:
      "{count, plural, one {# language file wasn't sent because two source files would write it} other {# language files weren't sent because two source files would write them}}",
    id: "zyZLiFVz+9",
    description:
      "Count of language files a GitLab sync run skipped because two source files map to the same file",
  },
  runPushError: {
    defaultMessage: "Translations weren't sent: {reason}",
    id: "UOMRfGQ0jp",
    description:
      "Shown on a GitLab sync run whose pull succeeded but whose write GitLab refused; the reason is GitLab's",
  },
  openPullRequest: {
    defaultMessage: "Open pull request",
    id: "3V79KDlgh2",
    description: "Link to the pull request a project sync run opened",
  },
  openMergeRequest: {
    defaultMessage: "Open merge request",
    id: "NRQuibW48k",
    description: "Link to the merge request a GitLab project sync run opened",
  },
  githubBehaviour: {
    defaultMessage:
      "Approved translations go back in a pull request. Keys removed there are hidden here.",
    id: "9x+h6EugHX",
    description: "Help under the service picker of a repository sync while GitHub is chosen",
  },
  gitlabBehaviour: {
    defaultMessage:
      "Approved translations go back in a merge request. Keys removed there are hidden here.",
    id: "IyMvtE/3JW",
    description: "Help under the service picker of a repository sync while GitLab is chosen",
  },
  notSetUp: {
    defaultMessage: "No sync is set up for this project.",
    id: "stTMDlHaoL",
    description:
      "Shown in the project Sync panel to people who cannot change it when no sync is set up",
  },
  syncRunning: {
    defaultMessage: "A sync is running. You can start another when it finishes.",
    id: "9/rHOO9Hcc",
    description: "Shown in the project Sync panel while a sync run is going",
  },
  providerFolderPlaceholder: {
    // oxlint-disable-next-line hyperlocalise/one-name -- A folder name.
    defaultMessage: "locales",
    id: "YLY+U5/DGl",
    description:
      "Example repository folder shown in the empty repository folder field of the project Sync panel",
  },
  loadConnectionsError: {
    defaultMessage: "Couldn't load the connected services. Reload the page to try again.",
    id: "efrGfpbW9i",
    description:
      "Error shown when the list of repositories for the project Sync panel fails to load",
  },
  errorFieldsRequired: {
    defaultMessage: "Choose a repository and fill in both folders.",
    id: "uyNK3DRlM0",
    description:
      "Error shown when the project sync settings are saved with a missing repository or folder",
  },
  errorFolderUnsafe: {
    // oxlint-disable-next-line hyperlocalise/one-name -- A folder name.
    defaultMessage: "Use a plain folder path, such as locales or app/locales.",
    id: "skM8rPF5D7",
    description:
      "Error shown when a folder in the project sync settings is not a safe relative path",
  },
  errorRepositoryNotEnabled: {
    defaultMessage:
      "This repository is not enabled in Integrations. Enable it there or choose another one.",
    id: "bTTUPk+i8t",
    description:
      "Shown when the repository chosen for the project sync is not enabled in Integrations",
  },
  errorAutomationOverlap: {
    defaultMessage:
      "A content sync automation already syncs this repository folder into the project. Pause it on the Automations page first.",
    id: "nouZfHJYX6",
    description:
      "Error shown when saving the project sync while an active content sync automation covers the same repository folder",
  },
  runFolderMissing: {
    defaultMessage: "Couldn't read the repository folder. Check that it exists.",
    id: "FXpCVe4oNY",
    description: "Error shown for a project sync run whose repository folder was missing",
  },
  runPullFailed: {
    defaultMessage: "Couldn't import some source files.",
    id: "PmrwMUjk/g",
    description: "Error shown for a project sync run where some source files failed to import",
  },
  runStale: {
    defaultMessage: "The sync did not finish in time.",
    id: "0ulsI+XIyW",
    description: "Error shown for a project sync run that stopped responding",
  },
  runUnexpected: {
    defaultMessage: "The sync stopped unexpectedly.",
    id: "RRTJeJffFC",
    description: "Error shown for a project sync run that failed for an unexpected reason",
  },
  removeInProgress: {
    defaultMessage: "A sync is running. Remove the sync once it finishes.",
    id: "Yj1IVsPHUq",
    description: "Error shown when removing the project sync while a sync run is going",
  },
  errorSyncRemoved: {
    defaultMessage: "This sync was removed. You can add it again on the Sync page.",
    id: "ya8ZHNzX6H",
    description:
      "Error shown when Sync now is clicked for a project sync that someone else removed",
  },
  providerLabel: {
    defaultMessage: "Service",
    id: "dGchNhssoe",
    description: "Label of the picker of the service, such as GitHub, that a repository sync uses",
  },
  providerNotSetUp: {
    defaultMessage: "Not set up",
    id: "O9WSf08ndF",
    description:
      "Shown next to GitHub or GitLab in the project Sync panel's service picker when that service isn't set up in Integrations",
  },
  noGitHubRepositories: {
    defaultMessage: "Enable a GitHub repository in Integrations to sync from GitHub.",
    id: "sUzlcXbcY3",
    description:
      "Shown in the project Sync panel when GitHub is chosen and no repository is enabled",
  },
  noGitLabConnection: {
    defaultMessage: "Connect GitLab in Integrations to sync from GitLab.",
    id: "Diw4K6SV2n",
    description:
      "Shown in the project Sync panel when GitLab is chosen and the workspace has no GitLab connection",
  },
  noGitLabRepositories: {
    defaultMessage:
      "This connection's token can read no repositories. A project or group token sees only that project or group, and needs at least the Reporter role to read files and Developer to send merge requests.",
    id: "t0XKEe4Dhs",
    description: "Shown in the project Sync panel when the GitLab connection lists no repositories",
  },
  repositoryPullOnly: {
    defaultMessage: "Pull only",
    id: "z9epmSjFAF",
    description:
      "Badge of a GitLab repository that the connection can read but not send merge requests to",
  },
  repositoryNoAccess: {
    defaultMessage: "No access to files",
    id: "rxcKwgm0QP",
    description: "Badge of a GitLab repository where the connection has a role below Reporter",
  },
  gitlabRoleCannotSend: {
    defaultMessage:
      "GitLab reports this connection's role on this repository as below Developer, so syncs pull but may not be able to send merge requests. Give its token's user or group the Developer role to send.",
    id: "GOvSvuh32/",
    description:
      "Shown under the repository picker when the GitLab connection's role on the chosen project is below Developer",
  },
  gitlabTokenCannotSend: {
    defaultMessage:
      "This connection's token is read-only (no api scope), so syncs pull but can't send merge requests.",
    id: "uhRyrKXNRS",
    description:
      "Shown under the repository picker when the GitLab connection's token lacks the api scope",
  },
  errorGitLabAccessTooLow: {
    defaultMessage:
      "The connection's token can't read this repository's files: its role there is below Reporter. Give it at least the Reporter role, and Developer to send merge requests.",
    id: "6A1cbaLTLI",
    description:
      "Shown in the project Sync panel when the GitLab connection's role on the chosen project is too low to read it",
  },
  gitlabConnectionLabel: {
    defaultMessage: "GitLab connection",
    id: "m19bKnw7GV",
    description: "Label for the picker of which workspace GitLab connection a project sync uses",
  },
  gitlabConnectionHelp: {
    defaultMessage:
      "Which of the workspace's GitLab connections this sync runs with. Chat and automations use the default one.",
    id: "6N5DoenBFR",
    description: "Help under the GitLab connection picker in the project Sync panel",
  },
  gitlabConnectionDefault: {
    defaultMessage: "{name} (default)",
    id: "qkzeYEZkME",
    description:
      "Picker entry for the GitLab connection chat and automations use; name is the connection's label",
  },
  errorGitLabConnectionRemovedNone: {
    defaultMessage:
      "The GitLab connection this sync used was removed in Integrations. Add a connection there, then choose it here.",
    id: "uBwn2q4h2i",
    description:
      "Shown in the project Sync panel when the sync's GitLab connection no longer exists and the workspace has none left",
  },
  gitlabConnectionRemoved: {
    defaultMessage: "Removed connection",
    id: "/w3K1Pwx24",
    description: "Picker entry for a GitLab connection a sync names that no longer exists",
  },
  errorGitLabConnectionRemoved: {
    defaultMessage:
      "The GitLab connection this sync used was removed in Integrations. Choose another connection.",
    id: "rc9mIgg+S4",
    description:
      "Shown in the project Sync panel when the sync's GitLab connection no longer exists",
  },
  gitlabUnavailable: {
    defaultMessage: "Couldn't list the GitLab repositories. Check the connection in Integrations.",
    id: "4zw7xS534G",
    description: "Shown in the project Sync panel when the GitLab repositories can't be read",
  },
  branchLabel: {
    defaultMessage: "Branch",
    id: "llq1zCo/D6",
    description: "Label for the repository branch field in the project Sync panel",
  },
  branchPlaceholder: {
    defaultMessage: "Default branch",
    id: "gRXUWrsLcF",
    description: "Placeholder of the branch field when the repository's default branch is used",
  },
  branchHelp: {
    defaultMessage: "Leave empty to read the repository's default branch.",
    id: "uPwlCtMJAb",
    description: "Help text for the branch field in the project Sync panel",
  },
  pathTemplateLabel: {
    defaultMessage: "Language files",
    id: "y0Xf0E+oIa",
    description: "Label of the field that says where each language has its files in the repository",
  },
  pathTemplatePlaceholder: {
    defaultMessage: "Such as {example}",
    id: "x4JDbN6CZw",
    description: "Placeholder of the language file paths field, showing an example value",
  },
  pathTemplateHelp: {
    defaultMessage:
      "{placeholder} stands for the language: fr is your one French, fr-FR only French (France). * matches within a folder and ** across folders.",
    id: "puNLaKGI9v",
    description: "Help under the language files field of a repository sync",
  },
  errorPathTemplateRequired: {
    defaultMessage: "Say where each language's files are, for example {example}.",
    id: "t1rHIpUc1L",
    description: "Error shown when GitLab sync settings are saved without language file paths",
  },
  errorPathTemplateInvalid: {
    defaultMessage:
      "Put {placeholder} where the language code goes. Use ** only as a whole folder, at most twice, and no more than two * or {placeholder} in one name or eight in all.",
    id: "rIj4p1pD6H",
    description: "Error shown when the language file paths of a project sync can't be used",
  },
  errorGitLabNotConnected: {
    defaultMessage: "Connect GitLab in Integrations first.",
    id: "gNGTIO7J5R",
    description:
      "Error shown when a GitLab project sync is saved while the workspace has no GitLab connection",
  },
  errorGitLabTokenUnreadable: {
    defaultMessage:
      "The workspace's saved GitLab token can't be read. Save the connection again in Integrations.",
    id: "IRQWT9S62n",
    description: "Error shown when the workspace's stored GitLab token can't be decrypted",
  },
  errorGitLabProjectNotFound: {
    defaultMessage: "The workspace's GitLab token can't see this repository. Choose it again.",
    id: "jItb0aNazj",
    description: "Error shown when the GitLab repository chosen for the project sync is not found",
  },
  errorGitLabUnavailable: {
    defaultMessage: "Couldn't reach GitLab. Try again or check the connection in Integrations.",
    id: "fPLrzLUH/m",
    description: "Error shown when GitLab can't be reached while saving the project sync",
  },
  runUnmatched: {
    defaultMessage:
      "{unmatched, plural, one {# file} other {# files}} in the folder didn't match the language file paths",
    id: "dIAjQ/dX+w",
    description:
      "Summary of the repository files a project sync run left out because their path matched no language",
  },
  runHiddenKeys: {
    defaultMessage:
      "{count, plural, one {# key was} other {# keys were}} hidden because the repository no longer has them",
    id: "Bs57lrRswl",
    description:
      "Summary of the keys a project sync run hid because they were removed from the repository files",
  },
  runClashes: {
    defaultMessage:
      "Kept Hyperlocalise's text for {count, plural, one {# string} other {# strings}} also changed in the repository",
    id: "Hjw16RTWD7",
    description:
      "Summary of the keys whose source text both the repository and the project changed differently, in a project sync run",
  },
  runSourceWritten: {
    defaultMessage:
      "{count, plural, one {# source file sent} other {# source files sent}} with edits from Hyperlocalise",
    id: "Tzay7EaZkI",
    description:
      "Count of source files a GitLab sync run sent back with source text edited in the project",
  },
  runHiddenKeysMore: {
    defaultMessage: "and {more, number} more",
    id: "RJLxYJk50b",
    description: "Follows a shortened list of hidden keys in a project sync run",
  },
  bitbucketBehaviour: {
    defaultMessage:
      "Approved translations go back in a pull request. Keys removed there are hidden here.",
    id: "131jdKS3jt",
    description: "Help under the service picker of a repository sync while Bitbucket is chosen",
  },

  noBitbucketConnection: {
    defaultMessage: "Connect Bitbucket in Integrations to sync from Bitbucket.",
    id: "VDqO0OE3Hj",
    description:
      "Shown in the project Sync panel when Bitbucket is chosen and the workspace has no Bitbucket connection",
  },

  bitbucketUnavailable: {
    defaultMessage:
      "Couldn't list the Bitbucket repositories. Check the connection in Integrations.",
    id: "bjYA56m1ee",
    description: "Shown in the project Sync panel when the Bitbucket repositories can't be read",
  },

  noBitbucketRepositories: {
    defaultMessage:
      "The Bitbucket account connected for this workspace can read no repositories. Connect an account that can see the repositories to sync.",
    id: "mVzj5NvU0Q",
    description:
      "Shown in the project Sync panel when the Bitbucket connection lists no repositories",
  },

  errorBitbucketNotConnected: {
    defaultMessage: "Connect Bitbucket in Integrations first.",
    id: "q0t9uRfu4z",
    description:
      "Error shown when a Bitbucket project sync is saved while the workspace has no Bitbucket connection",
  },

  errorBitbucketRepositoryNotFound: {
    defaultMessage:
      "The Bitbucket account connected for this workspace can't see this repository. Choose it again.",
    id: "M0gpS5u6yZ",
    description:
      "Error shown when the Bitbucket repository chosen for the project sync is not found",
  },

  errorBitbucketUnavailable: {
    defaultMessage: "Couldn't reach Bitbucket. Try again or check the connection in Integrations.",
    id: "1dl5SlT/eI",
    description: "Error shown when Bitbucket can't be reached while saving the project sync",
  },

  bitbucketNeedsReconnect: {
    defaultMessage:
      "Bitbucket needs to be connected again in Integrations before this project can sync.",
    id: "fwR5UPPKjG",
    description:
      "Shown in the project Sync panel when the workspace's Bitbucket connection must be connected again",
  },

  syncOnPushLabel: {
    defaultMessage: "Sync on push",
    id: "bOvjgwiWC4",
    description: "Label of the row with the checkbox that runs a repository sync on every push",
  },

  runOnPush: {
    defaultMessage: "On push",
    id: "de7OvnQtF+",
    description: "Label for a sync run started by a push to the repository",
  },

  errorBitbucketWebhookFailed: {
    defaultMessage:
      "Bitbucket didn't let Hyperlocalise run this sync on push. The connected Bitbucket account needs admin access to the repository; turn off Sync on push to save without it.",
    id: "E29VWroPvd",
    description: "Error when Bitbucket refused to add the push webhook while saving a sync",
  },
  errorGitLabWebhookRefused: {
    defaultMessage:
      "GitLab didn't let Hyperlocalise run this sync on push. The connection's token needs the api scope and at least the Maintainer role in the repository; turn off Sync on push to save without it.",
    id: "QF5JgX7/KA",
    description: "Error when GitLab refused to add the push webhook while saving a sync",
  },
  errorGitLabWebhookFailed: {
    defaultMessage:
      "Couldn't add the webhook in GitLab that runs this sync on push. Try again, or turn off Sync on push to save without it.",
    id: "509dzisk+v",
    description: "Error when adding the push webhook in GitLab failed while saving a sync",
  },
  existingLabel: {
    defaultMessage: "Existing translations",
    id: "YtqqagmpKh",
    description:
      "Label of the row that says what happens to translations the repository already has",
  },
  existingSkip: {
    defaultMessage: "Don't import",
    id: "kPl7PFOlRo",
    description: "Choice to leave out the translations that a repository already has",
  },
  existingSkipHelp: {
    defaultMessage: "Only the source text comes in.",
    id: "FEzR8UKGyC",
    description: "Explains the choice to leave out existing translations",
  },
  existingReview: {
    defaultMessage: "Import for review",
    id: "S3RW6+nFmc",
    description:
      "Choice to import the translations that a repository already has as needing review",
  },
  existingReviewHelp: {
    defaultMessage:
      "Fills in translations the project does not have yet, and marks them as needing review.",
    id: "hHJAJwa05C",
    description: "Explains the choice to import existing translations for review",
  },
  existingApproved: {
    defaultMessage: "Import as approved",
    id: "pqi/orLin8",
    description: "Choice to import the translations that a repository already has as approved",
  },
  existingApprovedHelp: {
    defaultMessage: "Fills in translations the project does not have yet, and marks them approved.",
    id: "G8rZHQQNOW",
    description: "Explains the choice to import existing translations as approved",
  },
  filesSection: {
    defaultMessage: "Files",
    id: "MaU8Hra2Qh",
    description: "Heading above the folder and file fields of a repository sync",
  },
  runsSection: {
    defaultMessage: "When it runs",
    id: "kommxbXCMT",
    description: "Heading above the schedule of a repository sync",
  },
  settingsSection: {
    defaultMessage: "Settings",
    id: "cWHjp+qza3",
    description: "Heading above the settings on the page of a saved repository sync",
  },
  newDescription: {
    defaultMessage: "Choose a service, what to bring in from it, and when it runs.",
    id: "rmbjPs/YNR",
    description: "Read to screen readers when the dialog of a new repository sync opens",
  },
  nothingConnected: {
    defaultMessage:
      "No service is connected yet. Connect one in Integrations, then add a sync here.",
    id: "Y/Cc4p4YnP",
    description:
      "Shown in the dialog of a new repository sync when the workspace has no repository service",
  },
  setUpOthers: {
    defaultMessage: "Connect more services in Integrations",
    id: "EpBrvm9GaO",
    description: "Link under the service picker, for services that aren't connected yet",
  },
  searchRepositories: {
    defaultMessage: "Search repositories…",
    id: "BVA1Nn2ggR",
    description: "Search field of the repository picker",
  },
  repositoryRequired: {
    defaultMessage: "Choose a repository.",
    id: "5vCXkCYzg1",
    description: "Error under the repository picker of a new repository sync",
  },
  providerFolderRequired: {
    // oxlint-disable-next-line hyperlocalise/one-name -- A folder name.
    defaultMessage: "Say which folder of the repository to read, such as locales.",
    id: "l0s6OYsXNq",
    description: "Error under the repository folder field of a new repository sync",
  },
  projectFolderRequired: {
    defaultMessage: "Say which folder of this project to use.",
    id: "SN4dH4r3ct",
    description: "Error under the project folder field of a new repository sync",
  },
  addSync: {
    defaultMessage: "Add sync",
    id: "Ypy00PFtol",
    description: "Button that creates a new repository sync",
  },
  addError: {
    defaultMessage: "Couldn't add the sync.",
    id: "lx9ilObId6",
    description: "Failure when creating a repository sync",
  },
  noteManual: {
    defaultMessage: "Nothing comes in until you click Sync now.",
    id: "WeTCHDOkTo",
    description: "Note beside the buttons of a new sync that has no schedule",
  },
  noteHourly: {
    defaultMessage: "First sync within about an hour.",
    id: "nw7CziVdOI",
    description: "Note beside the buttons of a new sync that runs every hour",
  },
  noteDaily: {
    defaultMessage: "First sync within about a day.",
    id: "fVHOAauA0r",
    description: "Note beside the buttons of a new sync that runs every day",
  },
  notePush: {
    defaultMessage: "First sync at the next push to the branch.",
    id: "w0jE8MrlJB",
    description: "Note beside the buttons of a new sync that runs on a push",
  },
  close: {
    defaultMessage: "Close",
    id: "cWsR0nStCj",
    description:
      "Button that closes the dialog of a new repository sync when no service is connected",
  },
  discardTitle: {
    defaultMessage: "Discard this sync?",
    id: "b8tISts6WH",
    description: "Title of the question before closing an unfinished new sync",
  },
  discardDescription: {
    defaultMessage: "Your choices will be lost.",
    id: "dzUozU8gsj",
    description: "Explains that closing loses the choices made for a new sync",
  },
  discard: {
    defaultMessage: "Discard",
    id: "NthmB70zg1",
    description: "Button that closes an unfinished new sync",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "XHe4jOlaEb",
    description: "Button that goes back to an unfinished new sync",
  },
  contentfulBehaviour: {
    defaultMessage:
      "Approved translations go back to the entries as drafts. Entries unpublished there are hidden here.",
    id: "U/FDfsG+XY",
    description: "Help under the service picker of a sync while Contentful is chosen",
  },
  contentfulConnectionLabel: {
    defaultMessage: "Connection",
    id: "S/gVUtEx43",
    description: "Label of the picker of the workspace's Contentful connection that a sync uses",
  },
  contentfulConnectionPlaceholder: {
    defaultMessage: "Choose a connection",
    id: "s4rTF22Tgc",
    description: "Placeholder of the Contentful connection picker of a sync",
  },
  contentfulConnectionRequired: {
    defaultMessage: "Choose a connection.",
    id: "ZLdQLkphXH",
    description: "Error under the Contentful connection picker of a new sync",
  },
  searchContentfulConnections: {
    defaultMessage: "Search connections…",
    id: "a/sUhkdq2c",
    description: "Search field of the Contentful connection picker of a sync",
  },
  contentfulSpace: {
    defaultMessage: "Space {spaceId}, environment {environmentId}",
    id: "cbIXv/BSit",
    description: "Second line of a Contentful connection in a picker; both values are ids",
  },
  errorContentfulConnectionRemoved: {
    defaultMessage:
      "This Contentful connection was removed or turned off in Integrations. Choose another connection.",
    id: "fwHZ2sspYK",
    description: "Shown when the Contentful connection of a sync can no longer be used",
  },
  contentfulUnavailable: {
    defaultMessage: "Couldn't reach Contentful. Try again or check the connection in Integrations.",
    id: "NoHE8p8zy9",
    description: "Shown when the content types of a Contentful connection can't be read",
  },
  contentTypesLabel: {
    defaultMessage: "Content types",
    id: "HZDFSLSPFf",
    description: "Label of the picker of the Contentful content types that a sync brings in",
  },
  contentTypesHelp: {
    defaultMessage:
      "Every published entry comes in as a file of its own, with its localized fields.",
    id: "Xy0YqwL0vW",
    description: "Help under the picker of Contentful content types",
  },
  contentTypesPlaceholder: {
    defaultMessage: "Choose content types",
    id: "G/3G+N14XG",
    description: "Placeholder of the picker of Contentful content types",
  },
  contentTypesRequired: {
    defaultMessage: "Choose which content types to bring in.",
    id: "RGqlI9PXFX",
    description: "Error when no Contentful content type is chosen for a sync",
  },
  contentTypesNone: {
    defaultMessage: "This space has no content types yet.",
    id: "eB4DFcjfVD",
    description: "Shown when a Contentful space has nothing to choose from",
  },
  searchContentTypes: {
    defaultMessage: "Search content types…",
    id: "4x+CPRMREj",
    description: "Search field of the picker of Contentful content types",
  },
  errorContentTypeMissing: {
    defaultMessage: "Contentful no longer has one of the chosen content types. Choose them again.",
    id: "HpidTAZC2v",
    description: "Shown when a content type of a sync was removed in Contentful",
  },
  errorContentTypesTaken: {
    defaultMessage:
      "Another sync in this project already brings in one of these content types. Change that sync, or choose different content types.",
    id: "9LPGUimO5j",
    description: "Error when two syncs of a project would bring in the same Contentful entries",
  },
  existingSkipContentfulHelp: {
    defaultMessage:
      "Only the source text comes in. Fields already translated in Contentful stay as they are there.",
    id: "C3BHoWLi1z",
    description: "Explains the choice to leave out translations that Contentful already has",
  },
  runEntriesPulled: {
    defaultMessage:
      "{uploaded, plural, one {# entry imported} other {# entries imported}}, {skipped, number} unchanged",
    id: "tpWiIE9S7j",
    description: "Summary of the Contentful entries a sync run imported",
  },
  runEntriesFailed: {
    defaultMessage:
      "{count, plural, one {# entry couldn't be imported. The next sync tries again.} other {# entries couldn't be imported. The next sync tries again.}}",
    id: "jF24F4+QkP",
    description: "Count of the Contentful entries a sync run could not import",
  },
  runEntriesRemaining: {
    defaultMessage:
      "{count, plural, one {# entry is left for the next sync} other {# entries are left for the next sync}}",
    id: "MZ0TAmKZiJ",
    description: "Count of the Contentful entries a sync run had no time to import",
  },
  runEntriesWritten: {
    defaultMessage:
      "{written, plural, =0 {No new translations to send} one {Translations sent to # entry as a draft} other {Translations sent to # entries as drafts}}",
    id: "RBa9WRXIQC",
    description: "Summary of the Contentful entries a sync run sent translations to",
  },
  runFieldsHeldBack: {
    defaultMessage:
      "{held, plural, one {# translated field waits until every string in it is approved} other {# translated fields wait until every string in them is approved}}",
    id: "uSJGr5wbHz",
    description:
      "Count of Contentful fields a sync run held back because some of their strings are not approved",
  },
  runFieldsKept: {
    defaultMessage:
      "Kept {count, plural, one {# translation} other {# translations}} written in Contentful",
    id: "LOwNJ+9SXq",
    description:
      "Count of translations in Contentful that a sync run did not replace, because a person wrote or changed them there",
  },
  runFieldsNotSent: {
    defaultMessage:
      "{count, plural, one {# translated field wasn't sent, because its tags differ from the source} other {# translated fields weren't sent, because their tags differ from the source}}",
    id: "ovkIZdF53g",
    description:
      "Count of Contentful fields a sync run could not send because formatting tags are missing or added in the translation",
  },
  runEntriesNotReached: {
    defaultMessage:
      "{count, plural, one {# entry gets its translations at the next sync} other {# entries get their translations at the next sync}}",
    id: "97IVhfsYJS",
    description:
      "Count of Contentful entries that changed during a sync run or that it had no time to send translations to",
  },
  runMissingLocales: {
    defaultMessage:
      // oxlint-disable-next-line hyperlocalise/one-name -- Contentful calls it a locale.
      "The Contentful space has no locale for {languages}. {count, plural, one {Nothing is sent for it.} other {Nothing is sent for them.}}",
    id: "jX3tRhEl3j",
    description: "Lists the project's languages that a Contentful space does not have",
  },
  runHiddenEntryKeys: {
    defaultMessage:
      "{count, plural, one {# string was hidden because Contentful no longer publishes it} other {# strings were hidden because Contentful no longer publishes them}}",
    id: "s0AxLyocPY",
    description:
      "Summary of the strings a sync run hid because their Contentful entry or text is gone",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this sync.",
    id: "eVXPplkYOx",
    description:
      "Follows 'View only.' under the title of a project's sync, for people who can't change it",
  },
  zendeskBehaviour: {
    defaultMessage:
      "Approved translations go back to the articles as drafts, unless you publish them. Text that someone wrote in Zendesk is never replaced, and translations it already has come in while the project has none.",
    id: "XHM1Svn+TN",
    description: "Help under the service picker of a sync while Zendesk is chosen",
  },
  notionBehaviour: {
    defaultMessage:
      "Approved translations go back to a page of their own beside each original, one per language. Text that someone changed there is never replaced.",
    id: "ap8rNHroYV",
    description: "Help under the service picker of a sync while Notion is chosen",
  },
  googleDriveBehaviour: {
    defaultMessage:
      "Approved translations go back to a folder for each language beside the original file.",
    id: "H9XfDf0Afq",
    description: "Help under the service picker of a sync while Google Drive is chosen",
  },
  serviceConnectionRequired: {
    defaultMessage: "Choose a connection.",
    id: "4Ag6j6xRqc",
    description: "Error when a new sync with Zendesk, Webflow or Storyblok has no connection",
  },
  errorServiceConnectionRemoved: {
    defaultMessage: "This connection was removed in Integrations. Choose another connection.",
    id: "bt4PVlv/BT",
    description:
      "Shown when the connection of a sync with Zendesk, Webflow or Storyblok no longer exists",
  },
  sectionsLabel: {
    defaultMessage: "Sections",
    id: "6T6MPpB/9B",
    description: "Label of the picker of the Zendesk help center sections that a sync brings in",
  },
  sectionsAll: {
    defaultMessage: "All sections",
    id: "D1bBClcwb/",
    description:
      "Shown in the Zendesk sections picker when nothing is chosen, so the whole help center comes in",
  },
  sectionsHelp: {
    defaultMessage:
      "Choose sections to bring in only their articles, with the sections inside them.",
    id: "r86naQQSqe",
    description: "Help under the picker of Zendesk sections",
  },
  sectionsSearch: {
    defaultMessage: "Search sections…",
    id: "/m1clIDwWM",
    description: "Search field of the picker of Zendesk sections",
  },
  sectionsNone: {
    defaultMessage: "This help center has no sections yet.",
    id: "2yU8eATMl/",
    description: "Shown when a Zendesk help center has nothing to choose from",
  },
  notionItemsLabel: {
    defaultMessage: "Pages and databases",
    id: "LA4jtVYRmk",
    description: "Label of the picker of the Notion pages and databases that a sync brings in",
  },
  notionItemsPlaceholder: {
    defaultMessage: "Choose pages or databases",
    id: "SDHPPkI7Vy",
    description: "Placeholder of the picker of Notion pages and databases",
  },
  notionItemsHelp: {
    defaultMessage: "Each page comes in as a file of its own, and so does each row of a database.",
    id: "DWleYJ8569",
    description: "Help under the picker of Notion pages and databases",
  },
  notionItemsSearch: {
    defaultMessage: "Search, or paste a link from Notion…",
    id: "eV/tAmbT7C",
    description: "Search field of the picker of Notion pages and databases",
  },
  notionItemsNone: {
    defaultMessage: "Nothing found. Share the page with Hyperlocalise in Notion.",
    id: "7LRwvBz7BL",
    description: "Shown when Notion has no page or database to choose from",
  },
  notionPages: {
    defaultMessage: "Pages",
    id: "eRosByPXKD",
    description: "Heading of the pages in the picker of Notion content",
  },
  notionDatabases: {
    defaultMessage: "Databases",
    id: "hRLM37rHda",
    description: "Heading of the databases in the picker of Notion content",
  },
  foldersLabel: {
    defaultMessage: "Folders and files",
    id: "pjoTvD9Wwo",
    description: "Label of the picker of the Google Drive folders that a sync brings in",
  },
  foldersPlaceholder: {
    defaultMessage: "Choose folders or files",
    id: "LWlwmbZMCS",
    description: "Placeholder of the picker of Google Drive folders",
  },
  foldersHelp: {
    defaultMessage:
      "Every file in a folder comes in, also from the folders inside. Add more to this list in Integrations.",
    id: "EmTTRptZc8",
    description: "Help under the picker of Google Drive folders",
  },
  foldersSearch: {
    defaultMessage: "Search folders and files…",
    id: "/teNaE8pza",
    description: "Search field of the picker of Google Drive folders",
  },
  foldersNone: {
    defaultMessage: "No folders or files yet. Add them in Integrations.",
    id: "ftTTOVxRJp",
    description: "Shown when the person has added no Google Drive folders in Integrations",
  },
  untitledItem: {
    defaultMessage: "Untitled",
    id: "sSQyOpsX2q",
    description: "Name of a page, database, folder or section that has no title",
  },
  includeDraftsLabel: {
    defaultMessage: "Draft articles",
    id: "pmORVqYmVs",
    description: "Label of the row with the checkbox that also brings in drafts of help articles",
  },
  includeDraftsHelp: {
    defaultMessage: "Bring in articles that aren't published yet",
    id: "HEjKZVH24B",
    description: "Checkbox that also brings in Zendesk or Intercom articles that are still drafts",
  },
  publishTranslationsLabel: {
    defaultMessage: "Publish",
    id: "3mfXHOKhiv",
    description:
      "Label of the row with the checkbox that publishes translations in Zendesk or Webflow",
  },
  publishTranslationsHelp: {
    defaultMessage: "Publish translations right away, instead of saving them as drafts",
    id: "sSXfkDaM7M",
    description:
      "Checkbox that publishes translations in Zendesk or Webflow as soon as they are sent",
  },
  includeSubpagesLabel: {
    defaultMessage: "Subpages",
    id: "CCWPVKBTov",
    description:
      "Label of the row with the checkbox that also brings in Notion pages inside the chosen ones",
  },
  includeSubpagesHelp: {
    defaultMessage: "Bring in the pages inside them too",
    id: "dYmKn6SrQ8",
    description: "Checkbox that also brings in Notion pages inside the chosen ones",
  },
  accountOwn: {
    defaultMessage: "Runs with your {service} account.",
    id: "AhSKRcpHe1",
    description: "Says whose account a sync uses to read and write in a service such as Notion",
  },
  accountOther: {
    defaultMessage:
      "Runs with the {service} account of {name}. Choosing other content switches it to yours.",
    id: "AZ5JRoR8x3",
    description: "Says whose account a sync uses, when a colleague set it up",
  },
  accountUnknown: {
    defaultMessage:
      "Runs with the {service} account of someone who left. Choose the content again to use yours.",
    id: "mzUpy47tmw",
    description: "Says that the person whose account a sync uses is no longer known",
  },
  serviceNotConnected: {
    defaultMessage: "Connect your {service} account to choose what comes in.",
    id: "VF3xgZZLCi",
    description:
      "Shown under a picker when the person has not connected the service themselves. A link to Integrations follows.",
  },
  serviceNeedsReconnect: {
    defaultMessage: "Connect your {service} account again to choose what comes in.",
    id: "q6Q1ukCqi7",
    description:
      "Shown under a picker when the person has to sign in to the service again. A link to Integrations follows.",
  },
  serviceContentFailed: {
    defaultMessage: "Couldn't load what is in {service}. Try again or check the connection.",
    id: "jssJNH6MBJ",
    description:
      "Shown under a picker when a service can not be read. A link to Integrations follows.",
  },
  errorItemsRequired: {
    defaultMessage: "Choose what to bring in.",
    id: "cT+uq8WqPX",
    description: "Error when nothing is chosen in the service of a sync",
  },
  errorItemsMissing: {
    defaultMessage:
      "Some of the chosen content is no longer there, or isn't shared with your account. Choose it again.",
    id: "bW5KlVZylu",
    description: "Error when a chosen page, section or folder can no longer be used",
  },
  errorItemsTaken: {
    defaultMessage:
      "Another sync in this project already brings in some of this content. Change that sync, or choose other content.",
    id: "dBcVqN9AvS",
    description:
      "Error when two syncs of a project would bring in the same pages, sections or folders",
  },
  errorServiceNotConnected: {
    defaultMessage:
      "The account this sync needs isn't connected. Connect it in Integrations, then try again.",
    id: "wLo6fA9+bv",
    description: "Error when a sync can not use its service because nobody connected it",
  },
  errorServiceNeedsReconnect: {
    defaultMessage: "The account this sync uses has to be connected again in Integrations.",
    id: "HVrezvka5z",
    description: "Error when the sign-in to the service of a sync has expired",
  },
  errorServiceUnavailable: {
    defaultMessage:
      "Couldn't reach the service. Try again or check the connection in Integrations.",
    id: "oG1O39oBwf",
    description: "Error when the service of a sync does not answer",
  },
  runServicePullFailed: {
    defaultMessage:
      "Nothing could be imported. Check that the content can still be opened in the service.",
    id: "74EUfqfHQG",
    description: "Reason that a sync run failed: every page, article or file failed",
  },
  runSourceLocaleMissing: {
    defaultMessage:
      "The service doesn't have the project's source language. Turn it on there, or change the project's source language.",
    id: "vpudx0g/cY",
    description: "Reason that a sync run failed: the service lacks the source language",
  },
  runServiceFailed: {
    defaultMessage:
      "{count, plural, one {# file couldn't be imported. The next sync tries again.} other {# files couldn't be imported. The next sync tries again.}}",
    id: "y+a2bRRhnV",
    description: "Count of pages, articles or files that a sync run could not import",
  },
  runLeftOut: {
    defaultMessage:
      "{count, plural, one {# file left out: a draft, in another language, or a kind that can't be translated} other {# files left out: drafts, in another language, or a kind that can't be translated}}",
    id: "VOPCthOoSZ",
    description: "Count of pages, articles or files that a sync run did not import on purpose",
  },
  runLimited: {
    defaultMessage: "There is more to import. The next sync goes on from here.",
    id: "KHN/ZIQRCg",
    description: "Shown when a sync run stopped before it had read everything in the service",
  },
  runTranslationsSent: {
    defaultMessage:
      "{count, plural, =0 {No new translations to send} one {# translation sent to {service}} other {# translations sent to {service}}}",
    id: "olAcuKROBx",
    description:
      "Count of translated files a sync run sent to a service, one for each file and language",
  },
  runTranslationsHeldBack: {
    defaultMessage:
      "{count, plural, one {# translation waits until every string in it is approved} other {# translations wait until every string in them is approved}}",
    id: "eGvHzbNiOY",
    description:
      "Count of translated files, one for each file and language, that a sync run did not send yet",
  },
  runTranslationsKept: {
    defaultMessage:
      "{count, plural, one {Kept # translation that someone changed or published in {service}} other {Kept # translations that someone changed or published in {service}}}",
    id: "1xo5zX/wQP",
    description:
      "Count of translations that a sync run did not replace, because a person wrote, changed or published them in the service",
  },
  runTranslationsWaiting: {
    defaultMessage:
      "{count, plural, one {# translation waits for the next sync, because its source changed} other {# translations wait for the next sync, because their source changed}}",
    id: "OkY+h4K2Zr",
    description:
      "Count of translations that a sync run did not send, because the original changed meanwhile",
  },
  runTranslationsFailed: {
    defaultMessage:
      "{count, plural, one {# translation couldn't be sent. The next sync tries again.} other {# translations couldn't be sent. The next sync tries again.}}",
    id: "/7Oa1Q18FR",
    description: "Count of translations that the service refused or that failed on the way",
  },
  runServiceMissingLocales: {
    defaultMessage:
      "{service} doesn't have {languages}. {count, plural, one {Nothing is sent for it.} other {Nothing is sent for them.}}",
    id: "QXcV07INXm",
    description: "Lists the project languages that are not switched on in the service",
  },
  contentSection: {
    defaultMessage: "Content",
    id: "nWvyk5tnz2",
    description: "Heading of the options about what a sync brings in and sends back",
  },
  errorTooManyItems: {
    defaultMessage:
      "One sync brings in {count, number} at most. Choose fewer, or add another sync for the rest.",
    id: "lnSImuOmD9",
    description: "Error when more sections, pages or folders are chosen than one sync can bring in",
  },
  intercomBehaviour: {
    defaultMessage:
      "Approved translations go back to the articles as drafts. Text that someone wrote in Intercom is never replaced, and translations it already has come in while the project has none.",
    id: "vzU1auO1yU",
    description: "Help under the service picker of a sync while Intercom is chosen",
  },
  sanityBehaviour: {
    defaultMessage:
      "Approved translations go back to the documents as drafts. Text that someone wrote in Sanity is never replaced, and translations it already has come in while the project has none.",
    id: "1EED7Qj0H5",
    description: "Help under the service picker of a sync while Sanity is chosen",
  },
  webflowBehaviour: {
    defaultMessage:
      "Approved translations go back to each item as drafts, unless you publish them. Text that someone wrote in Webflow is never replaced, and translations it already has come in while the project has none.",
    id: "fOfW4+h23Y",
    description: "Help under the service picker of a sync while Webflow is chosen",
  },
  storyblokBehaviour: {
    defaultMessage:
      "Approved translations go back to each story, and you publish them in Storyblok. Text that someone wrote there is never replaced, and translations it already has come in while the project has none.",
    id: "rWTI4zMW1M",
    description: "Help under the service picker of a sync while Storyblok is chosen",
  },
  brazeBehaviour: {
    defaultMessage:
      "Each template and Content Block gets a separate copy per language, and campaigns and Canvases get the translation in their draft. A language goes out once all its text is approved. Text that someone changed in Braze is never replaced.",
    id: "ooE/yqIwYY",
    description: "Help under the service picker of a sync while Braze is chosen",
  },
  iterableBehaviour: {
    defaultMessage:
      "A language goes out once all its text is approved, and Iterable uses it from the next send, because it has no drafts. Text that someone wrote in Iterable is never replaced, and translations it already has come in while the project has none.",
    id: "atmZmWlluM",
    description: "Help under the service picker of a sync while Iterable is chosen",
  },
  customerIoBehaviour: {
    defaultMessage:
      "A language goes out once all its text is approved. Design Studio emails get a draft, and Customer.io uses the other messages from the next send. Text that someone changed there is never replaced.",
    id: "DXQUmwlXqx",
    description: "Help under the service picker of a sync while Customer.io is chosen",
  },
  loopsBehaviour: {
    defaultMessage:
      "Each email gets a separate, unpublished copy per language, once all its text in that language is approved. Copies that someone changed in Loops are never replaced.",
    id: "znox3lGJI3",
    description: "Help under the service picker of a sync while Loops is chosen",
  },
  hubspotBehaviour: {
    defaultMessage:
      "Emails and blog posts get a draft per language, and each form gets a separate form per language, once all the text in that language is approved. Text that someone changed in HubSpot is never replaced.",
    id: "addIaiKZfQ",
    description: "Help under the service picker of a sync while HubSpot is chosen",
  },
  mailchimpBehaviour: {
    defaultMessage:
      "Each campaign and template gets a separate draft per language, once all its text in that language is approved. Mailchimp never sends them by itself, and drafts that someone changed are never replaced.",
    id: "yI9MpQ5Gog",
    description: "Help under the service picker of a sync while Mailchimp is chosen",
  },
  messagesLabel: {
    defaultMessage: "Messages",
    id: "N/NCLdSqh8",
    description:
      "Label of the picker of the marketing messages that a sync brings in, such as email templates and campaigns",
  },
  messagesPlaceholder: {
    defaultMessage: "Choose messages",
    id: "TzeizkJswn",
    description: "Placeholder of the picker of marketing messages",
  },
  messagesSearch: {
    defaultMessage: "Search by name…",
    id: "nLkPjlhWXp",
    description: "Search field of the picker of marketing messages",
  },
  brazeMessagesHelp: {
    defaultMessage:
      "Each one comes in as a file of its own. Campaigns and Canvases show when they are drafts and the API key may read them.",
    id: "74aynj1ugm",
    description: "Help under the picker of Braze templates, Content Blocks, campaigns and Canvases",
  },
  brazeMessagesNone: {
    defaultMessage: "This Braze workspace has nothing to translate yet.",
    id: "DNnhYdLCsy",
    description:
      "Shown when Braze has no templates, Content Blocks, campaigns or Canvases to choose from",
  },
  iterableMessagesHelp: {
    defaultMessage: "Each template and snippet comes in as a file of its own.",
    id: "a1T9UYsv/3",
    description: "Help under the picker of Iterable templates and snippets",
  },
  iterableMessagesNone: {
    defaultMessage: "This Iterable project has no templates or snippets yet.",
    id: "cL9NKE+f22",
    description: "Shown when Iterable has no templates or snippets to choose from",
  },
  customerIoMessagesHelp: {
    defaultMessage:
      "Each message in them comes in as a file of its own. Add the languages to the message in Customer.io first, so that its translations have a place.",
    id: "I7AdZINSY6",
    description:
      "Help under the picker of Customer.io campaigns, broadcasts, newsletters and transactional messages",
  },
  customerIoMessagesNone: {
    defaultMessage: "This Customer.io workspace has no messages yet.",
    id: "conhREfNIH",
    description: "Shown when Customer.io has no messages to choose from",
  },
  loopsMessagesAll: {
    defaultMessage: "Every email",
    id: "U/0qudoSWq",
    description:
      "Shown in the picker of Loops emails when nothing is chosen, so all of them come in",
  },
  loopsMessagesHelp: {
    defaultMessage:
      "Choose emails to bring in only those. Each email comes in as a file of its own, also new ones while nothing is chosen.",
    id: "LxaUponXwj",
    description: "Help under the picker of Loops emails",
  },
  loopsMessagesNone: {
    defaultMessage: "This Loops team has no emails yet.",
    id: "RAY2VodcLu",
    description: "Shown when Loops has no emails to choose from",
  },
  hubspotContentLabel: {
    defaultMessage: "Emails, blog posts and forms",
    id: "30wmpwq0Mo",
    description: "Label of the picker of the HubSpot content that a sync brings in",
  },
  hubspotContentPlaceholder: {
    defaultMessage: "Choose emails, posts or forms",
    id: "xr1cF2J4/C",
    description: "Placeholder of the picker of HubSpot content",
  },
  hubspotContentHelp: {
    defaultMessage:
      "Each one comes in as a file of its own. Add the languages to the blog in HubSpot first, so that its posts have a place.",
    id: "UQ7mFqA/lO",
    description: "Help under the picker of HubSpot emails, blog posts and forms",
  },
  hubspotContentNone: {
    defaultMessage: "This HubSpot account has no emails, blog posts or forms yet.",
    id: "Ifio4j9UHm",
    description: "Shown when HubSpot has nothing to choose from",
  },
  mailchimpMessagesLabel: {
    defaultMessage: "Campaigns and templates",
    id: "gjk3F+QuiS",
    description:
      "Label of the picker of the Mailchimp campaigns and templates that a sync brings in",
  },
  mailchimpMessagesAll: {
    defaultMessage: "Every campaign and template",
    id: "8HLEhmGXNg",
    description:
      "Shown in the picker of Mailchimp content when nothing is chosen, so all of it comes in",
  },
  mailchimpMessagesHelp: {
    defaultMessage:
      "Choose some to bring in only those. For a template made with drag and drop, choose a campaign that uses it.",
    id: "JG9ub27tNB",
    description: "Help under the picker of Mailchimp campaigns and templates",
  },
  mailchimpMessagesNone: {
    defaultMessage: "This Mailchimp account has no campaigns or HTML templates yet.",
    id: "AWyeKx6+QU",
    description: "Shown when Mailchimp has nothing to choose from",
  },
  kindTemplates: {
    defaultMessage: "Templates",
    id: "vr7aE36BB2",
    description: "Heading of the message templates in the picker of marketing messages",
  },
  kindContentBlocks: {
    defaultMessage: "Content Blocks",
    id: "1ptXNoByEP",
    description:
      "Heading of the Braze Content Blocks in the picker of marketing messages; the name Braze uses",
  },
  kindCampaigns: {
    defaultMessage: "Campaigns",
    id: "JIGmpAypdc",
    description: "Heading of the campaigns in the picker of marketing messages",
  },
  kindCanvases: {
    defaultMessage: "Canvases",
    id: "E03QnRAa2E",
    description:
      "Heading of the Braze Canvases in the picker of marketing messages; the name Braze uses",
  },
  kindSnippets: {
    defaultMessage: "Snippets",
    id: "vbpbXyI3EO",
    description: "Heading of the Iterable snippets in the picker of marketing messages",
  },
  kindBroadcasts: {
    defaultMessage: "Broadcasts",
    id: "+RQ+dOiSFP",
    description: "Heading of the Customer.io broadcasts in the picker of marketing messages",
  },
  kindNewsletters: {
    defaultMessage: "Newsletters",
    id: "KoC/nSO7rC",
    description: "Heading of the Customer.io newsletters in the picker of marketing messages",
  },
  kindTransactional: {
    defaultMessage: "Transactional",
    id: "fvEDLRRL4l",
    description:
      "Heading of messages such as receipts and password resets in the picker of marketing messages",
  },
  kindWorkflows: {
    defaultMessage: "Workflows",
    id: "uZFcqJWOJj",
    description: "Heading of the Loops workflows in the picker of marketing messages",
  },
  kindEmails: {
    defaultMessage: "Emails",
    id: "aCdPVM1WLr",
    description: "Heading of the HubSpot marketing emails in the picker of HubSpot content",
  },
  kindForms: {
    defaultMessage: "Forms",
    id: "RmedwB/C6I",
    description: "Heading of the HubSpot forms in the picker of HubSpot content",
  },
  kindBlogPosts: {
    defaultMessage: "Blog posts",
    id: "Fp0+0RhXyp",
    description: "Heading of the HubSpot blog posts in the picker of HubSpot content",
  },
  helpCenterLabel: {
    defaultMessage: "Help Center",
    id: "dJ0LG01ASk",
    description: "Label of the picker of the Intercom Help Center that a sync reads",
  },
  helpCenterPlaceholder: {
    defaultMessage: "Choose a Help Center",
    id: "s81G1KXD8r",
    description: "Placeholder of the picker of the Intercom Help Center",
  },
  helpCenterSearch: {
    defaultMessage: "Search Help Centers…",
    id: "BaPHYPdsii",
    description: "Search field of the picker of the Intercom Help Center",
  },
  helpCenterNone: {
    defaultMessage: "This Intercom workspace has no Help Center yet.",
    id: "GoI2QW7eS6",
    description: "Shown when Intercom has no Help Center to choose from",
  },
  helpCenterRequired: {
    defaultMessage: "Choose a Help Center.",
    id: "J5dJPji9Vh",
    description: "Error when a new Intercom sync has no Help Center",
  },
  datasetLabel: {
    defaultMessage: "Dataset",
    id: "0hzA+E8nVe",
    description: "Label of the picker of the Sanity dataset that a sync reads",
  },
  datasetPlaceholder: {
    defaultMessage: "Choose a dataset",
    id: "+MTLk5HPGS",
    description: "Placeholder of the picker of the Sanity dataset",
  },
  datasetSearch: {
    defaultMessage: "Search projects and datasets…",
    id: "6nYTesRAU4",
    description: "Search field of the picker of the Sanity dataset",
  },
  datasetNone: {
    defaultMessage: "Your Sanity account can't open any dataset.",
    id: "LCRNwVRM6J",
    description: "Shown when Sanity has no dataset to choose from",
  },
  datasetRequired: {
    defaultMessage: "Choose a dataset.",
    id: "8CWFxaN5ew",
    description: "Error when a new Sanity sync has no dataset",
  },
  collectionsLabel: {
    defaultMessage: "Collections",
    id: "z7FozUcVOb",
    description: "Label of the picker of the Intercom or Webflow collections that a sync brings in",
  },
  collectionsAll: {
    defaultMessage: "All collections",
    id: "ZfEs3gbafO",
    description:
      "Shown in the picker of Intercom collections when nothing is chosen, so the whole Help Center comes in",
  },
  collectionsPlaceholder: {
    defaultMessage: "Choose collections",
    id: "sOD9n+84Tq",
    description: "Placeholder of the picker of Webflow collections",
  },
  collectionsSearch: {
    defaultMessage: "Search collections…",
    id: "9S4+eycC/H",
    description: "Search field of the picker of Intercom or Webflow collections",
  },
  intercomCollectionsHelp: {
    defaultMessage:
      "Choose collections to bring in only their articles. Each article comes in as a file of its own.",
    id: "FZLpcBwh+7",
    description: "Help under the picker of Intercom collections",
  },
  intercomCollectionsNone: {
    defaultMessage: "This Help Center has no collections yet.",
    id: "UMsuFKojJ2",
    description: "Shown when an Intercom Help Center has no collections to choose from",
  },
  webflowCollectionsHelp: {
    defaultMessage: "Each item of a collection comes in as a file of its own.",
    id: "e7aC9fGQ5P",
    description: "Help under the picker of Webflow collections",
  },
  webflowCollectionsNone: {
    defaultMessage: "This site has no CMS collections yet.",
    id: "NB6tKpcr1l",
    description: "Shown when a Webflow site has no collections to choose from",
  },
  documentTypesLabel: {
    defaultMessage: "Document types",
    id: "2hfjj137PZ",
    description: "Label of the picker of the Sanity document types that a sync brings in",
  },
  documentTypesPlaceholder: {
    defaultMessage: "Choose document types",
    id: "UlgnFrBw4z",
    description: "Placeholder of the picker of Sanity document types",
  },
  documentTypesHelp: {
    defaultMessage:
      "Each document comes in as a file of its own. The list has the types that Sanity keeps in several languages.",
    id: "TzqKMqOvXk",
    description: "Help under the picker of Sanity document types",
  },
  documentTypesSearch: {
    defaultMessage: "Search document types…",
    id: "pkvMZkaeip",
    description: "Search field of the picker of Sanity document types",
  },
  documentTypesNone: {
    defaultMessage: "No document type here is set up for several languages.",
    id: "iWM894cySX",
    description: "Shown when a Sanity dataset has no document types that can be translated",
  },
  storyblokFoldersLabel: {
    defaultMessage: "Folders",
    id: "gBP58jDf7J",
    description: "Label of the picker of the Storyblok folders that a sync brings in",
  },
  storyblokFoldersAll: {
    defaultMessage: "Everything in the connection",
    id: "IVLmStH7Dt",
    description: "Shown in the picker of Storyblok folders when nothing is chosen",
  },
  storyblokFoldersHelp: {
    defaultMessage:
      "Choose folders to bring in only their stories, with the folders inside them. Each story comes in as a file of its own.",
    id: "mnP5zazh7B",
    description: "Help under the picker of Storyblok folders",
  },
  storyblokFoldersSearch: {
    defaultMessage: "Search folders…",
    id: "BSP6dPt/Yy",
    description: "Search field of the picker of Storyblok folders",
  },
  storyblokFoldersNone: {
    defaultMessage: "This space has no folders.",
    id: "/BHlsjjCq6",
    description: "Shown when a Storyblok space has no folders to choose from",
  },
  draftDocumentsLabel: {
    defaultMessage: "Drafts",
    id: "19ORrcKA7L",
    description: "Label of the row with the checkbox that also brings in Sanity drafts",
  },
  draftDocumentsHelp: {
    defaultMessage: "Bring in text that isn't published yet",
    id: "hqoSW1Z8k/",
    description: "Checkbox that also brings in Sanity documents and changes that are still drafts",
  },
  runStoryblokPlan: {
    defaultMessage:
      "The plan of this Storyblok space doesn't include exporting translations, so nothing can be synced.",
    id: "CkQub9ZOqp",
    description: "Reason that a sync run failed: Storyblok only offers this on some plans",
  },
});
