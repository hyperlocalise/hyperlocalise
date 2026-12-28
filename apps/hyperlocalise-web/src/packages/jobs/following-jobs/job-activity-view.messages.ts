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

export const jobActivityViewMessages = defineMessages({
  heading: {
    defaultMessage: "Activity",
    id: "6Ma87mDCYW",
    description: "Heading for the job detail activity feed",
  },
  loadFailed: {
    defaultMessage: "Couldn't load activity. It will retry automatically.",
    id: "OLgatkW3x/",
    description: "Inline error when the job activity feed fails to load",
  },
  someone: {
    defaultMessage: "A teammate",
    id: "3fpFVZYcRd",
    description: "Fallback actor name in the job activity feed when the user is unknown",
  },
  jobCreatedBy: {
    defaultMessage: "{name} created the job",
    id: "gX54LrfjA7",
    description: "Job activity row for job creation by a person",
  },
  jobCreated: {
    defaultMessage: "Job created",
    id: "MuUohGqmxo",
    description: "Job activity row for job creation without a known creator",
  },
  jobCancelled: {
    defaultMessage: "{name} cancelled the job",
    id: "jhOfPn0iZ0",
    description: "Job activity row when a user cancels the job",
  },
  jobRetried: {
    defaultMessage: "{name} retried the job",
    id: "e20COVbVmV",
    description: "Job activity row when a user retries the job",
  },
  jobRetriedLanguages: {
    defaultMessage: "{name} retried {languages}",
    id: "jQ32hPiuGP",
    description:
      "Job activity row when a user retries only the languages of the job that did not finish",
  },
  jobMarkedFailed: {
    defaultMessage: "{name} marked the job as failed",
    id: "RWcK8ZIk5R",
    description: "Job activity row when a user marks the job as failed",
  },
  jobMarkedDone: {
    defaultMessage: "{name} marked the job as done",
    id: "6vZoKKAv96",
    description: "Job activity row when a user marks a job for people as done",
  },
  jobReopened: {
    defaultMessage: "{name} reopened the job",
    id: "dqrof42UOU",
    description: "Job activity row when a manager reopens a job that was marked done",
  },
  jobUndone: {
    defaultMessage: "{name} undid the job's translations",
    id: "fjAr3jyzR5",
    description: "Job activity row when a manager puts back the translations the job wrote",
  },
  jobUndoneLanguages: {
    defaultMessage: "{name} undid the job's translations into {languages}",
    id: "/2NM/yekgZ",
    description:
      "Job activity row when a manager puts back the translations the job wrote in some of its languages",
  },
  undoneRestored: {
    defaultMessage: "{count, plural, one {# went back} other {# went back}}",
    id: "wa5h439YhI",
    description:
      "Under the row about an undone job: how many translations have their earlier text again",
  },
  undoneSkipped: {
    defaultMessage: "{count, plural, one {# left as it is} other {# left as they are}}",
    id: "XdT83QaCuk",
    description:
      "Under the row about an undone job: how many translations stayed, because they changed since or are locked",
  },
  jobTitleChanged: {
    defaultMessage: "{name} changed the title",
    id: "aTYbSl2QCD",
    description: "Job activity row when a person changes the job's title",
  },
  jobDescriptionChanged: {
    defaultMessage: "{name} changed the description",
    id: "+C5fZfy5lS",
    description: "Job activity row when a person changes the job's description",
  },
  jobDueDateChanged: {
    defaultMessage: "{name} changed the due date",
    id: "jKarrFf4x8",
    description: "Job activity row when a person changes the job's due date",
  },
  jobAssigneeChanged: {
    defaultMessage: "{name} changed the assignee",
    id: "unFFFoFQY8",
    description: "Job activity row when a person changes the job's assignee",
  },
  agentName: {
    defaultMessage: "Hyperlocalise agent",
    id: "dQxtOIUn2A",
    description: "Name of the translation agent shown on a job run card",
  },
  runPreparing: {
    defaultMessage: "{name} is getting ready",
    id: "UlOLtQaqKv",
    description:
      "Row in a job's history. {name} is the Hyperlocalise agent, which reads the file before it translates",
  },
  runTranslating: {
    defaultMessage: "{name} is translating",
    id: "WAQUz7vd/Z",
    description: "Row in a job's history. {name} is the Hyperlocalise agent",
  },
  runSucceeded: {
    defaultMessage: "{name} finished translating",
    id: "O+NHWaHoSK",
    description: "Row in a job's history. {name} is the Hyperlocalise agent",
  },
  runFailed: {
    defaultMessage: "{name} couldn't finish translating",
    id: "8HVsPHo7Go",
    description: "Row in a job's history. {name} is the Hyperlocalise agent",
  },
  runStopped: {
    defaultMessage: "{name} stopped translating",
    id: "MLaCRZftdb",
    description:
      "Row in a job's history. {name} is the Hyperlocalise agent. A person cancelled the job, or a later run took over",
  },
  deletedTeam: {
    defaultMessage: "Deleted team",
    id: "Cs3XmsZ4m2",
    description:
      "Stands for the name of a team that had a job, in the job's history, when the team is no longer there",
  },
  stagePreparing: {
    defaultMessage: "Preparing",
    id: "+aCQ19Fp2o",
    description: "Run card badge while the agent prepares context and extracts strings",
  },
  stageTranslating: {
    defaultMessage: "Translating",
    id: "Rw04N6I1lw",
    description: "Run card badge while the agent translates",
  },
  stageSucceeded: {
    defaultMessage: "Finished",
    id: "MaPXv2K8dr",
    description: "Run card badge when the run finished",
  },
  stageFailed: {
    defaultMessage: "Failed",
    id: "V4zX8cf/Kp",
    description: "Run card badge when the run failed",
  },
  stageStopped: {
    defaultMessage: "Stopped",
    id: "Y6oA9iy1qW",
    description:
      "Run card badge when the run ended without finishing, for example after cancellation",
  },
  summaryPreparing: {
    defaultMessage: "Loading glossary and translation memory, then reading the file.",
    id: "hBN2q81ova",
    description: "Run card summary before strings are extracted",
  },
  summaryExtracted: {
    defaultMessage: "Found {strings, plural, one {# string} other {# strings}} to translate.",
    id: "GweWalaerg",
    description: "Run card summary after the file was read",
  },
  summaryTranslating: {
    defaultMessage:
      "{done} of {total, plural, one {# language} other {# languages}} done. Translating the rest.",
    id: "rmFEH2STLO",
    description: "Run card summary while translation is in progress",
  },
  summarySucceeded: {
    defaultMessage: "Translated {done} of {total, plural, one {# language} other {# languages}}.",
    id: "FzbjR4t79d",
    description: "Run card summary when the run finished",
  },
  summaryFailed: {
    defaultMessage:
      "The run failed after translating {done} of {total, plural, one {# language} other {# languages}}.",
    id: "dxFiOqnRlQ",
    description: "Run card summary when the run failed",
  },
  summaryStopped: {
    defaultMessage: "The run stopped before it finished.",
    id: "e/aUV0X6JD",
    description: "Run card summary when the run ended without a result",
  },
  localeProgress: {
    defaultMessage: "{translated} / {total}",
    id: "czm5IZPRF8",
    description: "Per-locale translated string count out of total, for example '120 / 340'",
  },
  localeReused: {
    defaultMessage: "{count} reused",
    id: "sfhtDmbrI3",
    description:
      "Per-locale count of strings reused from translation memory or existing translations",
  },
  localeHeld: {
    defaultMessage: "{count} left for people",
    id: "2sCWhyeWDK",
    description:
      "Per-locale count of strings the job did not translate, so a person has to translate them",
  },
  localeStatusPending: {
    defaultMessage: "Waiting",
    id: "HLsBym6CGz",
    description: "Accessible label for a locale that has not started translating",
  },
  localeStatusTranslating: {
    defaultMessage: "Translating",
    id: "lxpGDA483/",
    description: "Accessible label for a locale that is translating",
  },
  localeStatusRetrying: {
    defaultMessage: "Retrying",
    id: "SuWouxpjlP",
    description: "Label for a locale being retried on its own after a batch problem",
  },
  localeStatusCompleted: {
    defaultMessage: "Done",
    id: "n7gPMTwN6R",
    description: "Accessible label for a locale whose translated file is saved",
  },
  localeStatusFailed: {
    defaultMessage: "Failed",
    id: "kFw7vBBxbz",
    description: "Accessible label for a locale that failed to translate",
  },
  followUpLink: {
    defaultMessage: "Remaining languages continue in a follow-up job",
    id: "xoAtSyMJx8",
    description: "Link from a run card to the follow-up job for leftover locales",
  },
  stepStarted: {
    defaultMessage:
      "Started translating into {count, plural, one {# language} other {# languages}}",
    id: "DG3Oi9GF01",
    description: "Run step when the agent starts",
  },
  stepContextReady: {
    defaultMessage:
      "Loaded {count, plural, =0 {no glossary terms} one {# glossary term} other {# glossary terms}}",
    id: "MSB+AjHtlJ",
    description: "Run step after glossary and translation memory context is assembled",
  },
  stepStringsExtracted: {
    defaultMessage: "Found {count, plural, one {# string} other {# strings}} in the file",
    id: "z3bR+/cqxl",
    description: "Run step after strings are extracted from the source file",
  },
  stepTranslationsReused: {
    defaultMessage:
      "Reused {count, plural, one {# existing translation} other {# existing translations}} for {locale}",
    id: "AI6wx9mnQ/",
    description:
      "Run step when translation memory or project translations were reused for a locale",
  },
  stepLocaleRetrying: {
    defaultMessage: "Retrying {locale} on its own",
    id: "1iLZoyqURE",
    description: "Run step when a locale is retried separately after a batch problem",
  },
  stepLocaleWaiting: {
    defaultMessage: "Waiting to retry {locale}",
    id: "Z/8aRUKBIj",
    description: "Run step while a locale waits for its next automatic attempt",
  },
  stepLocaleNextAttempt: {
    defaultMessage: "Retrying {locale}",
    id: "otFixPb9jU",
    description: "Run step when a locale's next automatic attempt is due or running",
  },
  stepLocaleRetried: {
    defaultMessage: "Retried {locale}",
    id: "C485khtp8z",
    description: "Run step for an automatic attempt of a locale that is over",
  },
  stepLocaleRetrySkipped: {
    defaultMessage: "Stopped before retrying {locale}",
    id: "HRZHigf3di",
    description:
      "Run step for an automatic attempt that never began, as the job was cancelled first",
  },
  retryAttempt: {
    defaultMessage: "Attempt {attempt, number} of {max, number}",
    id: "3F6HigajIB",
    description: "Which automatic attempt of a locale a run step is about",
  },
  nextAttempt: {
    defaultMessage: "Attempt {attempt, number} of {max, number} starts {time}.",
    id: "XQ4/XjsQ3e",
    description:
      "When a waiting locale is tried again. {time} is a relative time such as 'in 10 minutes' or 'now'",
  },
  nextAttemptDue: {
    defaultMessage: "Next attempt",
    id: "olNMwJ1YiX",
    description: "Label for the time of a locale's next automatic attempt, in the event details",
  },
  stepLocaleCompleted: {
    defaultMessage: "Saved the {locale} file",
    id: "37Ob7/VqyI",
    description: "Run step when the translated file for a locale is stored",
  },
  stepLocaleFailed: {
    defaultMessage: "Couldn't translate {locale}",
    id: "/PUdIbjipz",
    description: "Run step when a locale failed",
  },
  failedStrings: {
    defaultMessage: "{count, plural, one {# string failed} other {# strings failed}}",
    id: "zv+SESsbKk",
    description: "How many strings of a locale failed, followed by the reason",
  },
  failureCause: {
    defaultMessage: "Cause",
    id: "6cR0XJC8Tn",
    description: "Label for the code that says why most strings failed, in the event details",
  },
  failureBreakdown: {
    defaultMessage: "Why strings failed",
    id: "08AjW0FnR/",
    description: "Heading above the reasons strings failed, in the event details",
  },
  stepSucceeded: {
    defaultMessage: "Finished the run",
    id: "51V8lUXMkN",
    description: "Run step when the run completed",
  },
  stepFailed: {
    defaultMessage: "The run failed",
    id: "i9VNU3msVg",
    description: "Run step when the run failed",
  },
  stepGuidelinesOn: {
    defaultMessage: "Guidelines are turned on for this workspace.",
    id: "DsIdKW1eBu",
    description: "Job activity step when guideline documents are enabled",
  },
  stepGuidelinesOff: {
    defaultMessage: "Guidelines are turned off for this workspace.",
    id: "rq8QUB9XaE",
    description: "Job activity step when guideline documents are disabled",
  },
  stepGuidelinesRetrieveCalled: {
    defaultMessage:
      "Requested guidelines for {count, plural, one {# language} other {# languages}}.",
    id: "sHD4YtRSWE",
    description: "Job activity step when guideline retrieval is requested",
  },
  stepGuidelinesRetrieveSkipped: {
    defaultMessage: "Skipped requesting guidelines.",
    id: "MrYO3un+O+",
    description: "Job activity step when guideline retrieval is not requested",
  },
  stepGuidelinesResultOk: {
    defaultMessage: "Guideline retrieval finished.",
    id: "re7FPtu6Rh",
    description: "Job activity step when guideline retrieval succeeds",
  },
  stepGuidelinesResultIncluded: {
    defaultMessage: "Included {names}.",
    id: "mqz0uJaBHF",
    description: "Job activity step listing the guideline documents that were included",
  },
  stepGuidelinesResultNone: {
    defaultMessage: "Guideline retrieval finished with no guidelines included.",
    id: "4iwHjxb1FM",
    description:
      "Job activity step when retrieval succeeds but no guideline documents are included",
  },
  stepGuidelinesResultTimeout: {
    defaultMessage: "Guideline retrieval timed out.",
    id: "/QuTN/lLlh",
    description: "Job activity step when guideline retrieval times out",
  },
  stepGuidelinesResultFailedCode: {
    defaultMessage: "Guideline retrieval failed ({code}).",
    id: "tvWxEL+OeJ",
    description: "Job activity step when guideline retrieval fails with an error code",
  },
  stepGuidelinesResultFailed: {
    defaultMessage: "Guideline retrieval failed.",
    id: "mTTUgqB18+",
    description: "Job activity step when guideline retrieval fails",
  },
  stepGuidelinesResultSkipped: {
    defaultMessage: "Skipped guideline retrieval.",
    id: "qfems+2CbW",
    description: "Job activity step when guideline retrieval is skipped",
  },
  stepGuidelinesMandatory: {
    defaultMessage:
      "Included {count, plural, =0 {no always-applied guidelines} one {# always-applied guideline} other {# always-applied guidelines}}. {omitted} did not fit.",
    id: "k949qy/hv7",
    description: "Job activity step for always-applied guideline documents",
  },
  stepGuidelinesMandatorySkipped: {
    defaultMessage: "Skipped always-applied guidelines.",
    id: "k6Uke9LGL6",
    description: "Job activity step when always-applied guidelines are not considered",
  },
  stepGuidelinesPassages: {
    defaultMessage:
      "Included {count, plural, =0 {no search passages} one {# search passage} other {# search passages}}.",
    id: "1VVms1Wl1W",
    description: "Job activity step for guideline search passages",
  },
  stepGuidelinesPassageSources: {
    defaultMessage: "They come from {count, plural, one {# guideline} other {# guidelines}}.",
    id: "PBKHzxBSWq",
    description: "Job activity step for how many guidelines supplied search passages",
  },
  stepGuidelinesSearchUnavailable: {
    defaultMessage: "Guideline search was unavailable, so no passages were included.",
    id: "0xSp9R1ss3",
    description: "Job activity step when guideline search is unavailable",
  },
  stepGuidelinesPassagesSkipped: {
    defaultMessage: "Skipped guideline search passages.",
    id: "hXSN/OaRHq",
    description: "Job activity step when guideline search passages are not considered",
  },
  summaryFailedAll: {
    defaultMessage: "The run failed before any language was translated.",
    id: "PNK5TbUscV",
    description: "Run card summary when the run failed without finishing any locale",
  },
  localeNotTranslated: {
    defaultMessage: "Not translated",
    id: "ig9OfxzEp9",
    description: "Run card locale row for a locale that failed before any progress",
  },
  followUpRetryLink: {
    defaultMessage: "Retried in a new job",
    id: "zo/6a3CRQX",
    description: "Link from a failed run card to the job that retries every locale",
  },
  noFollowUp: {
    defaultMessage: "None",
    id: "0LnRDw2BQT",
    description: "Translation run timeline · noFollowUp",
  },
  retryGap: {
    defaultMessage: "The run ended {duration} after the retry began.",
    id: "tACgPabqM9",
    description: "Translation run timeline · retryGap",
  },
  runTimeout: {
    defaultMessage: "The run failed with a timeout",
    id: "56E97cy0qO",
    description: "Translation run timeline · runTimeout",
  },
  passageCount: {
    defaultMessage: "{count, plural, one {# matching passage} other {# matching passages}}",
    id: "Io07NlmKAC",
    description: "Translation run timeline · passageCount",
  },
  retrieval: {
    defaultMessage: "Retrieval",
    id: "vDxOWASSen",
    description: "Translation run timeline · retrieval",
  },
  mandatory: {
    defaultMessage: "Mandatory",
    id: "MUFypIwI2n",
    description: "Translation run timeline · mandatory",
  },
  search: {
    defaultMessage: "Search",
    id: "Quft0vHl2+",
    description: "Translation run timeline · search",
  },
  included: {
    defaultMessage: "Guidelines included",
    id: "v/fk4JGZp1",
    description: "Translation run timeline · included",
  },
  retrieved: {
    defaultMessage: "Succeeded",
    id: "Pl2QpNnYm8",
    description: "Translation run timeline · retrieved",
  },
  reuseTotal: {
    defaultMessage: "Reused {count, plural, one {# translation} other {# translations}}",
    id: "r0JQeIMz24",
    description: "Translation run timeline · reuseTotal",
  },
  volume: {
    defaultMessage: "{count, plural, one {# translation} other {# translations}}",
    id: "NwkHm8aAEP",
    description: "Translation run timeline · volume",
  },
  retryFinished: {
    defaultMessage: "Retried {locale} separately",
    id: "25B3nQ3xqU",
    description: "Translation run timeline · retryFinished",
  },
  showTimeline: {
    defaultMessage: "Show timeline",
    id: "tEx8YggUD2",
    description: "Job activity timeline · showTimeline",
  },
  timeline: {
    defaultMessage: "Run timeline",
    id: "Ppt9i7ivg/",
    description: "Job activity timeline · timeline",
  },
  guidelineCount: {
    defaultMessage: "{count, plural, one {# guideline included} other {# guidelines included}}",
    description: "Number of guidelines supplied to the translation agent",
    id: "0R57nXs8F+",
  },
  progressSummary: {
    defaultMessage:
      "{done} of {total, plural, one {# language} other {# languages}} saved. {locale} · {remaining}",
    description: "Agent run summary when only one locale has unfinished strings",
    id: "81i/vPzube",
  },
  progressUpdate: {
    defaultMessage:
      "{locale} · {done} of {total, plural, one {# string} other {# strings}} translated",
    id: "2cEZCsuHxS",
    description: "Job activity timeline · progressUpdate",
  },
  lastProgress: {
    defaultMessage: "Last recorded progress",
    id: "XcwBcCkk6w",
    description: "Job activity timeline · lastProgress",
  },
  details: {
    defaultMessage: "Event details",
    id: "w/p7ASUbfG",
    description: "Job activity timeline · details",
  },
  failureDetails: {
    defaultMessage: "Failure details",
    id: "J6PE6slXZc",
    description: "Job activity timeline · failureDetails",
  },
  contextDetails: {
    defaultMessage: "Translation context",
    id: "4E5sIZJVGk",
    description: "Job activity timeline · contextDetails",
  },
  event: {
    defaultMessage: "Event",
    id: "SwI0wxnFBw",
    description: "Job activity timeline · event",
  },
  recorded: {
    defaultMessage: "Recorded",
    id: "KEjQR1yzl6",
    description: "Job activity timeline · recorded",
  },
  runId: {
    defaultMessage: "Run ID",
    id: "Q0Rc+pNwt8",
    description: "Job activity timeline · runId",
  },
  eventId: {
    defaultMessage: "Event ID",
    id: "D/tWspena8",
    description: "Job activity timeline · eventId",
  },
  code: {
    defaultMessage: "Error code",
    id: "2YaR0gsGlK",
    description: "Job activity timeline · code",
  },
  failedLocales: {
    defaultMessage: "Failed languages",
    id: "MH4PM0f3Tu",
    description: "Job activity timeline · failedLocales",
  },
  locale: {
    defaultMessage: "Language",
    id: "VE1iIIRI0X",
    description: "Job activity timeline · locale",
  },
  followUp: {
    defaultMessage: "Follow-up job",
    id: "A0LxEEFxrf",
    description: "Job activity timeline · followUp",
  },
  payload: {
    defaultMessage: "Event payload",
    id: "reX2Dytudm",
    description: "Job activity timeline · payload",
  },
  copy: {
    defaultMessage: "Copy diagnostics",
    id: "kOlZ7l0Hag",
    description: "Job activity timeline · copy",
  },
  close: {
    defaultMessage: "Close event details",
    id: "O+GkueeKIs",
    description: "Job activity timeline · close",
  },
  remaining: {
    defaultMessage: "{count, plural, one {# string remaining} other {# strings remaining}}",
    id: "uSXpyX1sfi",
    description: "Job activity timeline · remaining",
  },
  elapsedTime: {
    defaultMessage: "{duration} elapsed",
    id: "MpNbYDpn/0",
    description: "Job activity timeline · elapsedTime",
  },
  duration: {
    defaultMessage: "{duration} total",
    id: "d+1R56n+df",
    description: "Job activity timeline · duration",
  },
  retryAt: {
    defaultMessage: "Last retry",
    id: "WgWEfD2jiH",
    description: "Job activity timeline · retryAt",
  },
  sourceCounts: {
    defaultMessage: "{count, plural, one {# target language} other {# target languages}}",
    id: "sl061FBMTs",
    description: "Job activity timeline · sourceCounts",
  },
  context: {
    defaultMessage: "Guidelines and glossary",
    id: "cQnYKBgGAs",
    description: "Job activity timeline · context",
  },
  noRunId: {
    defaultMessage: "Not recorded",
    id: "ZKKG8D3E9p",
    description: "Job activity timeline · noRunId",
  },
  unavailable: {
    defaultMessage: "Run start not recorded",
    id: "n66B9P/C+D",
    description: "Job activity timeline · unavailable",
  },
});
