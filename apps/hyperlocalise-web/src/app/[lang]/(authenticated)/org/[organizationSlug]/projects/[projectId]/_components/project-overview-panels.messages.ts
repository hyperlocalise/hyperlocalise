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

export const projectOverviewPanelsMessages = defineMessages({
  activityTitle: {
    defaultMessage: "Recent activity",
    id: "JsBYUADT56",
    description: "Project overview recent activity: section heading",
  },
  recentJobsTitle: {
    defaultMessage: "Recent jobs",
    id: "xaB4qS9Hdg",
    description: "Project overview recent activity: section heading for projects synced from a TMS",
  },
  activitySynced: {
    defaultMessage: "Project content synced",
    id: "ZhVmfIjORm",
    description: "Project overview recent activity: row for the latest content sync",
  },
  activityLatest: {
    defaultMessage: "{name} · {when}",
    id: "M9PWMhLscK",
    description: "Project overview recent activity: mobile row summary of the latest item",
  },
  activityCount: {
    defaultMessage: "{count, plural, one {# item} other {# items}}",
    id: "xMRiw5lL50",
    description: "Project overview recent activity: mobile row count",
  },
  noJobsYetDescription: {
    defaultMessage: "Create a job to start translating, or open Files to review coverage.",
    id: "9RN/jNoGf0",
    description: "Project overview recent activity: empty state description",
  },
  noJobsYetTms: {
    defaultMessage: "Jobs you create here or in {provider} show up here.",
    id: "wGG+2OXXJs",
    description: "Project overview recent activity: empty state description for TMS projects",
  },
  jobsUnavailable: {
    defaultMessage: "Couldn't load jobs",
    id: "Oz8CXDh9dC",
    description: "Project overview recent activity: error title",
  },
  viewAllJobs: {
    defaultMessage: "View all jobs",
    id: "5hnYWKe4H4",
    description: "Project overview recent activity: link to the jobs page",
  },
  guidanceCta: {
    defaultMessage: "Add style guide",
    id: "9GiUl5coex",
    description: "Project overview recent activity: action on the style guide suggestion row",
  },
  statusFailed: {
    defaultMessage: "Failed",
    id: "cXxUauv8B6",
    description: "Project overview recent activity: status of a failed job",
  },
  statusReview: {
    defaultMessage: "Ready for review",
    id: "BBYEPXE5kh",
    description: "Project overview recent activity: status of a job waiting for review",
  },
  statusRunning: {
    defaultMessage: "Running",
    id: "JAtgQIdD1t",
    description: "Project overview recent activity: status of a running job",
  },
  statusQueued: {
    defaultMessage: "Queued",
    id: "7ZLA3oK3eo",
    description: "Project overview recent activity: status of a queued job",
  },
  statusSucceeded: {
    defaultMessage: "Completed",
    id: "gRc1SwF3YF",
    description: "Project overview recent activity: status of a finished job",
  },
  statusCancelled: {
    defaultMessage: "Cancelled",
    id: "Z0QhNgNlE+",
    description: "Project overview recent activity: status of a cancelled job",
  },
  close: {
    defaultMessage: "Close",
    id: "vXmkH6qUPh",
    description: "Project overview sheet: close button",
  },
  failedSheetDescription: {
    defaultMessage: "{file} · {locales}",
    id: "QHYw099oVw",
    description: "Project overview sheet: failed job sheet description",
  },
  failedFallbackReason: {
    defaultMessage: "The job stopped before it finished.",
    id: "0Chw6iem+K",
    description: "Project overview sheet: failure reason when the job has none",
  },
  fieldFile: {
    defaultMessage: "File",
    id: "gJXKTiklD6",
    description: "Project overview sheet: label for the job's source file",
  },
  fieldLanguages: {
    defaultMessage: "Languages",
    id: "WCLmKD7O91",
    description: "Project overview sheet: label for the job's languages",
  },
  fieldCompleted: {
    defaultMessage: "Completed",
    id: "j9lb+tQVtw",
    description: "Project overview sheet: label for strings saved before the failure",
  },
  fieldRemaining: {
    defaultMessage: "Remaining",
    id: "rKPBTbTbx3",
    description: "Project overview sheet: label for strings still to translate",
  },
  fieldLanguagesLeft: {
    defaultMessage: "Languages left",
    id: "HZxoNT22xP",
    description: "Project overview sheet: label for the job's languages that did not finish",
  },
  stringsCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "GCvIoZzmab",
    description: "Project overview sheet: string count",
  },
  savedOf: {
    defaultMessage: "Saved {done} of {total}",
    id: "b4zeFnqn+k",
    description: "Project overview sheet: strings saved before the failure",
  },
  runHistory: {
    defaultMessage: "Run history",
    id: "WJQc1vVxrt",
    description: "Project overview sheet: heading of the job's run events",
  },
  runStarted: {
    defaultMessage: "Started",
    id: "C5HeHuSuA2",
    description: "Project overview sheet: run history event",
  },
  runFailed: {
    defaultMessage: "Failed",
    id: "+APOUEZPSa",
    description: "Project overview sheet: run history event",
  },
  runRetried: {
    defaultMessage: "Retried",
    id: "q8Dg1Tnnyb",
    description: "Project overview sheet: run history event",
  },
  runSucceeded: {
    defaultMessage: "Completed",
    id: "TNqPnm281C",
    description: "Project overview sheet: run history event",
  },
  runCancelled: {
    defaultMessage: "Cancelled",
    id: "hiC98D3iFS",
    description: "Project overview sheet: run history event",
  },
  noRunHistory: {
    defaultMessage: "No runs recorded yet.",
    id: "S8igN/oT0+",
    description: "Project overview sheet: empty run history",
  },
  viewFullJob: {
    defaultMessage: "View full job",
    id: "cy6GziNN56",
    description: "Project overview sheet: link to the job page",
  },
  retryLanguages: {
    defaultMessage: "Retry {count, plural, one {# language} other {# languages}}",
    id: "3MwN6csGTJ",
    description:
      "Project overview sheet: button that retries only the languages of a failed job that did not finish",
  },
  retryJob: {
    defaultMessage: "Retry job",
    id: "gYJm4UUcqh",
    description: "Project overview sheet: button that runs all of a failed job again",
  },
  retrying: {
    defaultMessage: "Retrying…",
    id: "Js055PYwXN",
    description: "Project overview sheet: retry button while pending",
  },
  retryQueued: {
    defaultMessage: "Retry queued. Saved translations are kept.",
    id: "IJeGpI4h1Y",
    description: "Project overview sheet: toast after a retry starts",
  },
  retryFailed: {
    defaultMessage: "Couldn't retry the job.",
    id: "Chjnm9RotZ",
    description: "Project overview sheet: toast when a retry fails",
  },
  retryNote: {
    defaultMessage: "Retrying keeps the translations already saved.",
    id: "DcW0Jv/c7W",
    description: "Project overview sheet: note under the retry button",
  },
  reviewProposalsTitle: {
    defaultMessage: "Review proposals",
    id: "1WRLm4Hvg2",
    description: "Project overview sheet: agent proposal review sheet title",
  },
  reviewProposalsDescription: {
    defaultMessage: "{name} · {count, plural, one {# proposal} other {# proposals}} left",
    id: "K2jHIcdnBl",
    description: "Project overview sheet: agent proposal review sheet description",
  },
  proposalPosition: {
    defaultMessage: "{index} of {total}",
    id: "uSm2+Q87ZP",
    description: "Project overview sheet: position of the current proposal",
  },
  next: {
    defaultMessage: "Next",
    id: "zWrF7TESid",
    description: "Project overview sheet: next proposal button",
  },
  previous: {
    defaultMessage: "Previous",
    id: "9AQ5eJvwTj",
    description: "Project overview sheet: previous proposal button",
  },
  languageLabel: {
    defaultMessage: "Language",
    id: "QnlvgRAnJY",
    description: "Project overview sheet: language picker label",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "8WDUWOow9d",
    description: "Project overview sheet: language picker option",
  },
  sourceLabel: {
    defaultMessage: "Source",
    id: "D+gwGkqGPs",
    description: "Project overview sheet: label for the source text",
  },
  currentLabel: {
    defaultMessage: "Current",
    id: "4s18FpM2ts",
    description: "Project overview sheet: label for the current translation",
  },
  currentEmpty: {
    defaultMessage: "No translation yet",
    id: "iXhFeqQ4O0",
    description: "Project overview sheet: shown when the string has no translation",
  },
  proposalLabel: {
    defaultMessage: "Agent proposal",
    id: "yswxRiUo5b",
    description: "Project overview sheet: label for the agent's proposed translation",
  },
  qaWarnings: {
    defaultMessage: "Check {kinds}",
    id: "ZMNDDjtozU",
    description:
      "Project overview sheet: QA line listing the proposal's warnings, such as glossary or placeholder",
  },
  qaPassed: {
    defaultMessage: "QA checks passed",
    id: "YOo7IG7ZSV",
    description: "Project overview sheet: line when the proposal has no warnings",
  },
  reject: {
    defaultMessage: "Reject",
    id: "8roVMgPBWr",
    description: "Project overview sheet: reject proposal button",
  },
  applyAndNext: {
    defaultMessage: "Apply and next",
    id: "4HNnNtTi7S",
    description: "Project overview sheet: accept proposal and move to the next one",
  },
  proposalSaveFailed: {
    defaultMessage: "Couldn't save the review.",
    id: "kJ/CrPHZea",
    description: "Project overview sheet: toast when a proposal review fails",
  },
  proposalsDone: {
    defaultMessage: "All proposals reviewed",
    id: "w4B+kYKnrc",
    description: "Project overview sheet: title when no proposals are left",
  },
  proposalsDoneDescription: {
    defaultMessage: "Accepted proposals are saved back to the project.",
    id: "rOt7t+gKgD",
    description: "Project overview sheet: description when no proposals are left",
  },
  proposalsLoading: {
    defaultMessage: "Loading proposals…",
    id: "4rH/3SBSmZ",
    description: "Project overview sheet: loading state",
  },
  proposalsUnavailable: {
    defaultMessage: "Proposals aren't available here. Review the strings in the editor.",
    id: "RpspUJhOvu",
    description: "Project overview sheet: shown when the job has no reviewable agent run",
  },
  reviewJobTitle: {
    defaultMessage: "Review {name}",
    id: "VmsWkMDH9a",
    description: "Project overview sheet: review job sheet title",
  },
  fieldReviewer: {
    defaultMessage: "Reviewer",
    id: "lWoJLoq8I/",
    description: "Project overview sheet: label for the reviewer",
  },
  unassigned: {
    defaultMessage: "Unassigned",
    id: "VEn3tFmMQC",
    description: "Project overview sheet: no reviewer",
  },
  fieldDue: {
    defaultMessage: "Due",
    id: "MeAqN5iqn1",
    description: "Project overview sheet: label for the due date",
  },
  noDueDate: {
    defaultMessage: "No due date",
    id: "0ZGSAMMqft",
    description: "Project overview sheet: no due date",
  },
  fieldScope: {
    defaultMessage: "Scope",
    id: "avQOInehB0",
    description: "Project overview sheet: label for the job's languages",
  },
  reviewInEditor: {
    defaultMessage: "Review in editor",
    id: "YVlOInTRRu",
    description: "Project overview sheet: link to the editor filtered to strings to review",
  },
  viewJob: {
    defaultMessage: "View job",
    id: "brWmeF4euU",
    description: "Project overview sheet: link to the job page",
  },
  languageSheetDescription: {
    defaultMessage: "{percent}% translated · {words, plural, one {# word} other {# words}}",
    id: "fEunan4sSw",
    description: "Project overview sheet: mobile language sheet description",
  },
  approvedWords: {
    defaultMessage: "Approved",
    id: "/Fd7HV/ZGc",
    description: "Project overview sheet: word count label",
  },
  awaitingReviewWords: {
    defaultMessage: "Awaiting review",
    id: "e6N+gXSzE4",
    description: "Project overview sheet: word count label",
  },
  untranslatedWords: {
    defaultMessage: "Untranslated",
    id: "x9zP64NFGA",
    description: "Project overview sheet: word count label",
  },
  wordsValue: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "fmJwlFmz/b",
    description: "Project overview sheet: word count",
  },
  viewAgentRun: {
    defaultMessage: "View agent run",
    id: "tLpRZ8gGNJ",
    description: "Project overview sheet: link to the language's running job",
  },
  reviewPricing: {
    defaultMessage: "Review pricing",
    id: "y/emr/vHgf",
    description: "Project overview sheet: link that opens the job with its cost estimate",
  },
  openLocaleStrings: {
    defaultMessage: "Open {language} strings",
    id: "tNcDg0zRBD",
    description: "Project overview sheet: link to the editor for one language",
  },
  translateLanguage: {
    defaultMessage: "Translate {language}",
    id: "7+gTziCdqM",
    description: "Project overview sheet: button that starts agent translation for one language",
  },
  filesWithWork: {
    defaultMessage: "Files with work remaining",
    id: "4A6RDQ2Uy/",
    description: "Project overview sheet: heading of the expanded language row",
  },
  fileStrings: {
    defaultMessage: "{translated} of {total} strings",
    id: "97zYrnJtL8",
    description: "Project overview sheet: file progress",
  },
  noFilesWithWork: {
    defaultMessage: "Every file is translated.",
    id: "aD/eAUOMx4",
    description: "Project overview sheet: expanded row when nothing is left",
  },
  loadingFiles: {
    defaultMessage: "Loading files…",
    id: "+QEJ8JxGDO",
    description: "Project overview sheet: expanded row loading",
  },
  languageSummary: {
    defaultMessage:
      "{approved} approved · {awaiting} awaiting review · {untranslated} untranslated",
    id: "BP/EA/iKXz",
    description: "Project overview sheet: expanded row summary",
  },
  collapse: {
    defaultMessage: "Collapse",
    id: "9uJW+tAes2",
    description: "Project overview sheet: collapse the expanded row",
  },
  translateTitleOne: {
    defaultMessage: "Translate {language} with the agent?",
    id: "9m9Xt4qLVL",
    description: "Project overview dialog: title for one language",
  },
  translateTitleMany: {
    defaultMessage:
      "Translate {count, plural, one {# language} other {# languages}} with the agent?",
    id: "PestXvLnPl",
    description: "Project overview dialog: title for several languages",
  },
  translateDescription: {
    defaultMessage:
      "The agent translates these strings and saves them as unapproved, so you can review and approve them in the editor afterwards.",
    id: "yhD6I1Fvto",
    description: "Project overview dialog: description",
  },
  changesJobTitle: {
    defaultMessage: "Source changes in {file}",
    id: "jC+qQf7PJ5",
    description:
      "Project overview dialog: title of the agent job that translates only the strings that changed in one file",
  },
  fieldSource: {
    defaultMessage: "Source",
    id: "rLnx/NhwYy",
    description: "Project overview dialog: label for the source language",
  },
  fieldBranch: {
    defaultMessage: "Branch",
    id: "fEb/nls96O",
    description: "Project overview dialog: label for the branch",
  },
  fieldFiles: {
    defaultMessage: "Files",
    id: "uURUAqCw32",
    description: "Project overview dialog: label for the file count",
  },
  fieldTargets: {
    defaultMessage: "Targets",
    id: "9u6xsDysl1",
    description: "Project overview dialog: label for target languages",
  },
  fieldTotal: {
    defaultMessage: "Total",
    id: "Yr+EYAUhvR",
    description: "Project overview dialog: label for the total words",
  },
  filesValue: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "/fTSx2QHDa",
    description: "Project overview dialog: file count",
  },
  loadingFilesDialog: {
    defaultMessage: "Loading files…",
    id: "P7VvKOR++k",
    description: "Project overview dialog: loading files",
  },
  largeChangesNote: {
    defaultMessage:
      "{count, plural, one {# file has too many changed strings for a job of its own, so all its untranslated text is translated.} other {# files have too many changed strings for a job of their own, so all their untranslated text is translated.}}",
    id: "JEQ9WXr5Yy",
    description:
      "Project overview dialog: note that files with thousands of changed strings are translated in full, not only their changed strings",
  },
  noTranslatableFiles: {
    defaultMessage: "No uploaded files can be translated by the agent.",
    id: "+5b0xZGoOb",
    description: "Project overview dialog: no files",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "bo3MEqikB/",
    description: "Project overview dialog: cancel button",
  },
  backToSelection: {
    defaultMessage: "Back to selection",
    id: "VmaTJcOvSk",
    description: "Project overview dialog: return to language selection",
  },
  startTranslation: {
    defaultMessage: "Start translation",
    id: "DkZw/V9A8M",
    description: "Project overview dialog: confirm button",
  },
  starting: {
    defaultMessage: "Starting…",
    id: "s7M1+kfwOH",
    description: "Project overview dialog: confirm button while pending",
  },
  translationStarted: {
    defaultMessage: "{count, plural, one {Started # agent job} other {Started # agent jobs}}",
    id: "vrh1PZF8uK",
    description: "Project overview dialog: toast after jobs start",
  },
  translationPartial: {
    defaultMessage: "Started {created} of {total} jobs. {error} Start again for the rest.",
    id: "fbfsKOwXot",
    description:
      "Project overview dialog: toast when some jobs fail. {error} is a sentence with the first failure. The dialog stays open on the files without a job",
  },
  translationStopped: {
    defaultMessage: "Stopped. Started {created} of {total} jobs. Start again for the rest.",
    id: "LPnurrfS5N",
    description:
      "Project overview dialog: toast after the person stops starting jobs part way. The dialog stays open on the files without a job",
  },
  startingJobs: {
    defaultMessage: "Starting agent jobs",
    id: "hUfjY7y88N",
    description: "Project overview dialog: label beside a count and bar, one job per file",
  },
  translationFailed: {
    defaultMessage: "Couldn't start translation.",
    id: "u29IkNNWUY",
    description: "Project overview dialog: toast when jobs fail",
  },
  noCreditsTitle: {
    defaultMessage: "Not enough AI credits",
    id: "4Bv4JrMcW5",
    description: "Project overview dialog: title when the workspace is out of credits",
  },
  noCreditsDescription: {
    defaultMessage: "Add credits or translate these strings in the editor.",
    id: "urffof0w3c",
    description: "Project overview dialog: description when out of credits",
  },
  fieldAvailableCredit: {
    defaultMessage: "Available credit",
    id: "nQK5TwAoin",
    description: "Project overview dialog: label",
  },
  creditsValue: {
    defaultMessage: "{count, plural, one {# credit} other {# credits}}",
    id: "gxe2Z7l2II",
    description: "Project overview dialog: credit count",
  },
  fieldSelectedWork: {
    defaultMessage: "Selected work",
    id: "YJ398awxSJ",
    description: "Project overview dialog: label",
  },
  openEditor: {
    defaultMessage: "Open editor",
    id: "2GNidTTjGA",
    description: "Project overview dialog: button that opens the editor",
  },
  manageCredits: {
    defaultMessage: "Manage credits",
    id: "VEscNU4moz",
    description: "Project overview dialog: link to billing",
  },
  reconnectTitle: {
    defaultMessage: "Reconnect {provider}",
    id: "mkGrSOumCV",
    description: "Project overview dialog: title of the reconnect dialog",
  },
  reconnectDescription: {
    defaultMessage:
      "Sign in to {provider} again to resume syncing. You'll come back here when it's done.",
    id: "0QFMS9UU+g",
    description: "Project overview dialog: description of the reconnect dialog",
  },
  fieldProject: {
    defaultMessage: "Project",
    id: "isgOGO/eG3",
    description: "Project overview dialog: label",
  },
  fieldLastSync: {
    defaultMessage: "Last successful sync",
    id: "T0AXPZpVb3",
    description: "Project overview dialog: label",
  },
  neverSynced: {
    defaultMessage: "Never",
    id: "SD298PsRMe",
    description: "Project overview dialog: no successful sync",
  },
  fieldDataToRefresh: {
    defaultMessage: "Data to refresh",
    id: "dY0176cfiq",
    description: "Project overview dialog: label",
  },
  dataToRefreshValue: {
    defaultMessage: "Strings, translations and language progress",
    id: "CmZy3iLefc",
    description: "Project overview dialog: what a reconnect refreshes",
  },
  continueToProvider: {
    defaultMessage: "Continue to {provider}",
    id: "PpIZNSJ8Mf",
    description: "Project overview dialog: button that opens the provider sign-in",
  },
  reconnectFailed: {
    defaultMessage: "Couldn't start reconnecting.",
    id: "o2v1hHbTGC",
    description: "Project overview dialog: toast when the sign-in link fails",
  },
});
