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

export const projectOverviewFocusMessages = defineMessages({
  localesMore: {
    defaultMessage: "{names} +{count}",
    id: "1navinr0tk",
    description:
      "Project overview focus panel: list of language names followed by how many more are hidden",
  },
  jobFailedTitle: {
    defaultMessage: "{name} failed",
    id: "FgVNCZ5B0F",
    description: "Project overview focus panel: attention row title for a failed job",
  },
  jobFailedSubtitle: {
    defaultMessage: "{locales} · {when}",
    id: "cj7RMgB+tH",
    description:
      "Project overview focus panel: attention row subtitle with the job's languages and when it failed",
  },
  viewJob: {
    defaultMessage: "View job",
    id: "AjmTPKpfDe",
    description: "Project overview focus panel: button that opens a job",
  },
  inspectJob: {
    defaultMessage: "Inspect",
    id: "PvU0vT93k3",
    description: "Project overview focus panel: button that opens the failed job details sheet",
  },
  retryQueuedTitle: {
    defaultMessage: "{name} retry queued",
    id: "YklJ6uCC2I",
    description:
      "Project overview focus panel: attention row title for a job that is being retried",
  },
  retryQueuedSubtitle: {
    defaultMessage: "{locales} · queued {when}",
    id: "md8PMdX6zr",
    description: "Project overview focus panel: attention row subtitle for a retried job",
  },
  viewRun: {
    defaultMessage: "View run",
    id: "VWgZ0zcY5v",
    description: "Project overview focus panel: button or link that opens the job run",
  },
  reviewTitle: {
    defaultMessage: "{name} ready for review",
    id: "HVOF312GBm",
    description: "Project overview focus panel: attention row title for a job waiting for review",
  },
  reviewSubtitleAssigned: {
    defaultMessage: "{locales} · assigned to {assignee}",
    id: "vHkxPSpcpO",
    description:
      "Project overview focus panel: attention row subtitle for a review job with an assignee",
  },
  review: {
    defaultMessage: "Review",
    id: "RQHkQ5b21r",
    description: "Project overview focus panel: button that opens the review sheet",
  },
  qaTitle: {
    defaultMessage: "{count, plural, one {# QA issue} other {# QA issues}} to fix",
    id: "oIR93W11Q6",
    description: "Project overview focus panel: attention row title for QA findings",
  },
  qaSubtitle: {
    defaultMessage: "{locales} · mostly {check}",
    id: "EViYJtUG4y",
    description:
      "Project overview focus panel: attention row subtitle with languages and the most common QA check",
  },
  viewFindings: {
    defaultMessage: "View findings",
    id: "0abVpa6cb0",
    description: "Project overview focus panel: button that opens QA findings for a viewer",
  },
  openQa: {
    defaultMessage: "Open QA",
    id: "Okrh0tO4Ea",
    description: "Project overview focus panel: button that opens the QA page",
  },
  moreItems: {
    defaultMessage: "{count} more",
    id: "LryO1c0plF",
    description:
      "Project overview focus panel: link to the jobs page when more attention items exist",
  },
  projectStatus: {
    defaultMessage: "Project status",
    id: "Ukp8J9305x",
    description: "Project overview focus panel: heading for read-only viewers",
  },
  projectUpdates: {
    defaultMessage: "Project updates",
    id: "TbgOVypdDt",
    description:
      "Project overview focus panel: heading when the items are updates rather than problems",
  },
  needsAttention: {
    defaultMessage: "Needs attention",
    id: "F50rFRSAQX",
    description: "Project overview focus panel: heading when items need action",
  },
  autoRefresh: {
    defaultMessage: "Updates automatically",
    id: "E9zOAVlQe1",
    description: "Project overview focus panel: note that the agent progress refreshes on its own",
  },
  agentRunningTitle: {
    defaultMessage: "Agent is translating",
    id: "+CFMfB7EX0",
    description: "Project overview focus panel: heading while an agent translation job runs",
  },
  agentRunningMeta: {
    defaultMessage: "{files} · {languages} · started {when}",
    id: "F3WnYDT0Hg",
    description: "Project overview focus panel: details of the running agent job",
  },
  agentDrafted: {
    defaultMessage: "{done} of {total} proposals drafted",
    id: "kTsUyTQTtl",
    description: "Project overview focus panel: agent progress count",
  },
  agentPreparing: {
    defaultMessage: "Preparing files…",
    id: "PkHiFC0gZd",
    description: "Project overview focus panel: agent progress before counts are known",
  },
  percent: {
    defaultMessage: "{percent}%",
    id: "y3baNJ8rwV",
    description: "Project overview focus panel: percentage value",
  },
  viewRunDetails: {
    defaultMessage: "View run details",
    id: "WvQ86it+Md",
    description: "Project overview focus panel: button that opens the running job",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "SzpsUoSwyz",
    description: "Project overview focus panel: button that opens the editor",
  },
  translationsReadyTitle: {
    defaultMessage: "{count, plural, one {# translation} other {# translations}} ready for review",
    id: "Pn8FgE+zd+",
    description: "Project overview focus panel: heading when agent proposals are ready",
  },
  jobsReadyTitle: {
    defaultMessage: "{count, plural, one {# agent job} other {# agent jobs}} ready for review",
    id: "9X/wZKYn0h",
    description:
      "Project overview focus panel: heading when agent jobs are ready but counts are unknown",
  },
  reviewReadyDescription: {
    defaultMessage:
      "The agent finished drafting for {count, plural, one {# language} other {# languages}}. Review the proposals before they're saved.",
    id: "S+DLaoXXTf",
    description: "Project overview focus panel: description when agent proposals are ready",
  },
  reviewReadyMeta: {
    defaultMessage: "{files} · {languages} drafted",
    id: "otWiZ9W26W",
    description: "Project overview focus panel: status line under agent proposals ready",
  },
  reviewProposals: {
    defaultMessage: "Review proposals",
    id: "KXeuCXD+pF",
    description: "Project overview focus panel: button that opens the proposal review sheet",
  },
  changesOnBranch: {
    defaultMessage: "Changes on {branch}",
    id: "7Q2QjNfG8f",
    description:
      "Project overview focus panel: heading when the selected branch has untranslated work",
  },
  sourceUpdatedTitle: {
    defaultMessage: "Source updated",
    id: "kpr0D9e630",
    description: "Project overview focus panel: heading when a recent sync brought new source text",
  },
  newStringsCount: {
    defaultMessage: "{count, plural, one {# new string} other {# new strings}}",
    id: "K/moFa5fpU",
    description:
      "Project overview focus panel: strings the last sync or upload added; part of the source updated description",
  },
  changedStringsCount: {
    defaultMessage: "{count, plural, one {# changed string} other {# changed strings}}",
    id: "a+8jEie/Os",
    description:
      "Project overview focus panel: strings whose source text the last sync or upload changed; part of the source updated description",
  },
  sourceUpdatedDescription: {
    defaultMessage: "{strings} in {files}. Let the agent draft them, then review.",
    id: "2LMbznGx1c",
    description:
      "Project overview focus panel: what the last sync or upload changed. strings is like '2 new strings and 3 changed strings', files is a file name or a count like '4 files'",
  },
  sourceUpdatedDescriptionNoAgent: {
    defaultMessage: "{strings} in {files}. Translate them in the editor.",
    id: "/LEQJgsIId",
    description:
      "Project overview focus panel: what the last sync or upload changed, when AI is not on the plan",
  },
  sourceUpdatedDescriptionTranslated: {
    defaultMessage:
      "{strings} in {files}. They have translations already, so check that those still fit.",
    id: "tVqtSm9k/u",
    description:
      "Project overview focus panel: what the last sync or upload changed, when every one of the strings has a translation written for its old text",
  },
  readyTitle: {
    defaultMessage: "Ready to translate",
    id: "wRfEDTVFbk",
    description: "Project overview focus panel: heading when there is untranslated work",
  },
  viewChanges: {
    defaultMessage: "View changes",
    id: "Y4OLU8P7UQ",
    description:
      "Project overview focus panel: link that opens the strings the last sync or upload changed in the editor",
  },
  viewStrings: {
    defaultMessage: "View strings",
    id: "SffgHwnKJc",
    description: "Project overview focus panel: link that opens untranslated strings in the editor",
  },
  openUntranslatedStrings: {
    defaultMessage: "Open untranslated strings",
    id: "uKmagfktkG",
    description:
      "Project overview focus panel: button that opens untranslated strings in the editor",
  },
  workDescriptionNoAgent: {
    defaultMessage: "{words} need translating across {languages}. Translate them in the editor.",
    id: "hrorRkRsG1",
    description: "Project overview focus panel: description when AI is not on the plan",
  },
  workDescription: {
    defaultMessage:
      "{words} need translating across {languages}. Let the agent draft them, then review.",
    id: "DqQYKvHDsR",
    description: "Project overview focus panel: description of untranslated work",
  },
  openChangedStrings: {
    defaultMessage: "Open changed strings",
    id: "fh41Gc2M3G",
    description:
      "Project overview focus panel: button that opens the strings the last sync or upload changed in the editor",
  },
  translateAllLanguages: {
    defaultMessage: "Translate all {count, plural, one {# language} other {# languages}}",
    id: "MC7BrJoP+R",
    description:
      "Project overview focus panel: button shown while choosing languages to translate every language instead",
  },
  translateChanges: {
    defaultMessage: "Translate changes",
    id: "EkTlViyOWf",
    description:
      "Project overview focus panel: button that starts agent translation for all languages",
  },
  chooseLanguages: {
    defaultMessage: "Choose languages",
    id: "BpTO2SyP7D",
    description: "Project overview focus panel: button that turns on language selection",
  },
  allCaughtUp: {
    defaultMessage: "All caught up",
    id: "uyb9I5Ly7R",
    description: "Project overview focus panel: heading when everything is translated",
  },
  allCaughtUpDescription: {
    defaultMessage:
      "Every string on {branch} is translated and approved in {count, plural, one {# language} other {# languages}}.",
    id: "zMd1s8Ldih",
    description: "Project overview focus panel: description when everything is translated",
  },
  allCaughtUpNoBranch: {
    defaultMessage:
      "Every string is translated and approved in {count, plural, one {# language} other {# languages}}.",
    id: "WvyqOEOVXL",
    description:
      "Project overview focus panel: description when everything is translated in a project without branches",
  },
  noOpenIssues: {
    defaultMessage: "No open jobs or QA issues",
    id: "R6RHsAyNgR",
    description: "Project overview focus panel: status line when nothing needs attention",
  },
  downloadTranslations: {
    defaultMessage: "Download translations",
    id: "VuyK+a41pY",
    description: "Project overview focus panel: button that opens the download dialog",
  },
  viewQaResults: {
    defaultMessage: "View QA results",
    id: "PLzy4JN8WG",
    description: "Project overview focus panel: button that opens QA",
  },
  connectionSettings: {
    defaultMessage: "Connection settings",
    id: "JHZZiIE/oX",
    description: "Project overview focus panel: link to project settings for the TMS connection",
  },
  tmsConnectedTitle: {
    defaultMessage: "Connected to {provider}",
    id: "TT0Le/Lne9",
    description: "Project overview focus panel: heading for a project synced from a TMS",
  },
  tmsConnectedDescription: {
    defaultMessage:
      "Strings and translations for {project} sync from {provider}. Create jobs here or work in {provider}.",
    id: "/GET6Syfl9",
    description: "Project overview focus panel: description for a connected TMS project",
  },
  tmsDelayedTitle: {
    defaultMessage: "Sync delayed",
    id: "03tKBvOW08",
    description: "Project overview focus panel: heading when the TMS sync failed recently",
  },
  tmsDelayedDescription: {
    defaultMessage:
      "We couldn't reach {provider}. Progress below may be out of date until the next sync.",
    id: "uGo6LaR6Fk",
    description: "Project overview focus panel: description when sync failed",
  },
  tmsDisconnectedTitle: {
    defaultMessage: "{provider} disconnected",
    id: "mCDAXaA7+E",
    description:
      "Project overview focus panel: heading when the TMS connection needs to be renewed",
  },
  tmsDisconnectedDescription: {
    defaultMessage:
      "Reconnect {provider} to resume syncing {project}. Your data here stays as it was.",
    id: "sqzKlfWQlP",
    description:
      "Project overview focus panel: description when the TMS connection needs to be renewed",
  },
  tmsReconnectedTitle: {
    defaultMessage: "{provider} reconnected",
    id: "bIFsUSNSEG",
    description: "Project overview focus panel: heading after the TMS connection was renewed",
  },
  tmsReconnectedDescription: {
    defaultMessage: "Syncing {project} from {provider} again.",
    id: "OWHwR1ytJ/",
    description: "Project overview focus panel: description after the TMS connection was renewed",
  },
  tmsLastSyncSucceeded: {
    defaultMessage: "Last sync succeeded · {count, plural, one {# language} other {# languages}}",
    id: "NOwrPYr1nF",
    description: "Project overview focus panel: status line after a successful sync",
  },
  tmsSyncComplete: {
    defaultMessage:
      "Sync complete · {count, plural, one {# language} other {# languages}} refreshed",
    id: "oYt1vtg/Sr",
    description: "Project overview focus panel: status line after reconnecting",
  },
  tmsLastAttempt: {
    defaultMessage: "Last attempt {when} · {reason}",
    id: "ml9QKTho4F",
    description: "Project overview focus panel: status line when the sync failed",
  },
  tmsNoResponse: {
    defaultMessage: "No response",
    id: "nprqnX/ffz",
    description:
      "Project overview focus panel: fallback reason when the sync failed without a message",
  },
  tmsAuthorizationRequired: {
    defaultMessage: "Sync paused · Authorization required",
    id: "tmNkOfcMiD",
    description:
      "Project overview focus panel: status line when the TMS connection needs to be renewed",
  },
  retrySync: {
    defaultMessage: "Retry sync",
    id: "s9nz3K0DZV",
    description: "Project overview focus panel: button that retries the sync",
  },
  retryingSync: {
    defaultMessage: "Retrying…",
    id: "Ekei42K4gq",
    description: "Project overview focus panel: button label while the sync retries",
  },
  reconnect: {
    defaultMessage: "Reconnect {provider}",
    id: "PIjVHr4SyD",
    description: "Project overview focus panel: button that renews the TMS connection",
  },
  openInProvider: {
    defaultMessage: "Open in {provider}",
    id: "0/7mRpgC77",
    description: "Project overview focus panel: button that opens the project in the TMS",
  },
  noSourceLanguage: {
    defaultMessage: "the source language",
    id: "RYb4CEpUvu",
    description: "Project overview focus panel: fallback when the project has no source language",
  },
  addSourceFiles: {
    defaultMessage: "Add your source files",
    id: "AccmzqzNsd",
    description: "Project overview focus panel: heading of the empty project dropzone",
  },
  addSourceFilesDescription: {
    defaultMessage: "Upload {source} files or connect a repository to start translating.",
    id: "pSlXtgTYk4",
    description: "Project overview focus panel: description of the empty project dropzone",
  },
  uploadFiles: {
    defaultMessage: "Upload files",
    id: "a87XexUze1",
    description: "Project overview focus panel: button that opens the files page to upload",
  },
  connectRepository: {
    defaultMessage: "Connect repository",
    id: "ol6GNZngmp",
    description: "Project overview focus panel: button that opens settings to connect a repository",
  },
  projectSetup: {
    defaultMessage: "Project setup",
    id: "l4Iw+PFshp",
    description: "Project overview focus panel: heading of the setup checklist",
  },
  setupProgress: {
    defaultMessage: "{done} of {total} complete",
    id: "6Xw+py1D4a",
    description: "Project overview focus panel: setup checklist progress",
  },
  setupSourceTitle: {
    defaultMessage: "Source language",
    id: "zGCoEkVdUt",
    description: "Project overview focus panel: setup step title",
  },
  setupSourceDescription: {
    defaultMessage: "Strings are written in {source}.",
    id: "M+Rl+pOZ9P",
    description: "Project overview focus panel: setup step description",
  },
  change: {
    defaultMessage: "Change",
    id: "MmkepBuaGe",
    description: "Project overview focus panel: button that changes a setup value",
  },
  setupTargetsTitle: {
    defaultMessage: "Target languages",
    id: "ebHZgA3/VG",
    description: "Project overview focus panel: setup step title",
  },
  setupTargetsDescription: {
    defaultMessage: "Choose the languages to translate into.",
    id: "ABY1md+7Ew",
    description: "Project overview focus panel: setup step description",
  },
  addLanguages: {
    defaultMessage: "Add languages",
    id: "HNc8n8Y4q0",
    description: "Project overview focus panel: button that opens settings to add languages",
  },
  setupImportTitle: {
    defaultMessage: "Import source files",
    id: "W/Ipzpl6A1",
    description: "Project overview focus panel: setup step title",
  },
  setupImportDescription: {
    defaultMessage: "Add files so there are strings to translate.",
    id: "L6FsQHI3ol",
    description: "Project overview focus panel: setup step description",
  },
  viewFiles: {
    defaultMessage: "View files",
    id: "8HuW6uT30c",
    description: "Project overview focus panel: button that opens the files page",
  },
  filesCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "eM5H+Uu+DW",
    description: "Project overview focus panel: file count",
  },
  languagesCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "moF3KHDMn4",
    description: "Project overview focus panel: language count",
  },
  wordsCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "GsbI9gG185",
    description: "Project overview focus panel: word count",
  },
  stringsCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "VZW7iqsur/",
    description: "Project overview focus panel: string count, for strings without countable words",
  },
  notSetUpTitle: {
    defaultMessage: "Nothing to translate yet",
    id: "DfV7C3Uasq",
    description: "Project overview title of an empty project, for people who cannot set it up",
  },
  notSetUpDescription: {
    defaultMessage:
      "This project needs languages and source files. Someone who manages it can add them.",
    id: "ks+VAO4/lR",
    description: "Project overview text of an empty project, for people who cannot set it up",
  },
  readyForReviewTitle: {
    defaultMessage: "Ready for review",
    id: "PPW2wpKu1P",
    description:
      "Project overview focus panel: title when every string is translated but some still need approval",
  },
  readyForReviewDescription: {
    defaultMessage: "{words} across {languages} are translated and waiting for approval.",
    id: "d4fqrZtmNQ",
    description:
      "Project overview focus panel: words and languages still awaiting approval. {words} is e.g. '120 words', {languages} e.g. '3 languages'",
  },
  viewStringsToReview: {
    defaultMessage: "View strings",
    id: "Ygq5NrbGx9",
    description: "Project overview focus panel: link to the strings awaiting approval",
  },
  reviewInEditor: {
    defaultMessage: "Review in editor",
    id: "suIWiQzEFj",
    description:
      "Project overview focus panel: opens the editor filtered to strings awaiting approval",
  },
});
