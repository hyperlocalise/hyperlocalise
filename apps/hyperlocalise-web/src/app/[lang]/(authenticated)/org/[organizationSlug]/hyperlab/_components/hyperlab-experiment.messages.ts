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

export const hyperlabExperimentMessages = defineMessages({
  stateScheduled: {
    defaultMessage: "Scheduled",
    id: "5erX15kuU3",
    description: "Experiment state: turned on, waiting for its start time",
  },
  stateRunning: {
    defaultMessage: "Running",
    id: "FLqbh9ChEv",
    description: "Experiment state: visitors are getting it now",
  },
  stateEnded: {
    defaultMessage: "Ended",
    id: "KzBo2fGeFh",
    description: "Experiment state: past its end time",
  },
  viewAll: {
    defaultMessage: "All",
    id: "GugDSmWOZM",
    description: "List view with every experiment",
  },
  scopeLabel: {
    defaultMessage: "Project",
    id: "gj4GeNL2AN",
    description: "Label of the select that limits the list to one project",
  },
  scopeWorkspace: {
    defaultMessage: "All workspace experiments",
    id: "RlwNlmZo74",
    description: "Option that lists every experiment in the workspace, whatever project it uses",
  },
  columnControl: {
    defaultMessage: "Control distribution",
    id: "p8x/9a7j2d",
    description: "List column: the string distribution of the control version",
  },
  columnAudience: {
    defaultMessage: "Audience",
    id: "Tq05VRLzQV",
    description: "List column: who sees the experiment",
  },
  columnSplit: {
    defaultMessage: "Split",
    id: "Qm9DAwcOWQ",
    description: "List column: how visitors are split",
  },
  noMatchesTitle: {
    defaultMessage: "No experiments match",
    id: "voguCCmoRb",
    description: "Empty state when no experiment fits the chosen view and project",
  },
  noMatchesBody: {
    defaultMessage:
      "Try another view or project. Experiments that only use flags are listed under all workspace experiments.",
    id: "j3itQdys8Z",
    description: "Empty state hint. A flag-only experiment uses no string distribution",
  },
  showAll: {
    defaultMessage: "Show all",
    id: "CiZWy9vc6H",
    description: "Button that clears the view and project",
  },
  flagOnly: {
    defaultMessage: "Flags only",
    id: "MC2+R19gJk",
    description: "Shown where a distribution name would be when the experiment has none",
  },
  stepContent: {
    defaultMessage: "Content",
    id: "aS/Bpg/Yig",
    description: "First step of creating an experiment",
  },
  stepTraffic: {
    defaultMessage: "Audience and traffic",
    id: "8bOOq9zRKC",
    description: "Second step of creating an experiment",
  },
  stepReview: {
    defaultMessage: "Review",
    id: "qIqf4qSa8A",
    description: "Third step of creating an experiment",
  },
  stepsLabel: {
    defaultMessage: "Steps",
    id: "ZEAEn0Tzyj",
    description: "Accessible name of the list of steps",
  },
  next: {
    defaultMessage: "Continue",
    id: "QNUwOgCvwj",
    description: "Button to the next step",
  },
  back: {
    defaultMessage: "Back",
    id: "uvT0A7jm3G",
    description: "Button to the previous step",
  },
  saveDraft: {
    defaultMessage: "Save draft",
    id: "gxt7XVy+LX",
    description: "Button that saves the experiment without running it",
  },
  schedule: {
    defaultMessage: "Schedule experiment",
    id: "UOdGfmBlWB",
    description: "Button that turns the experiment on for its scheduled dates",
  },
  start: {
    defaultMessage: "Start experiment",
    id: "gIGgKzhU8E",
    description: "Button that turns the experiment on when its start time has passed",
  },
  draftSaved: {
    defaultMessage: "Draft saved",
    id: "S00k5QLryk",
    description: "Toast after an experiment is saved without running",
  },
  draftNeedsReview: {
    defaultMessage: "Saved as a draft. Check the notes below before you turn it on.",
    id: "/JuhhIdp6U",
    description: "Toast when the draft was saved but not turned on",
  },
  experimentOn: {
    defaultMessage: "Experiment is on",
    id: "kEySArRRC0",
    description: "Toast after the experiment is turned on",
  },
  problemName: {
    defaultMessage: "Give the experiment a name.",
    id: "MP5CLt9ElW",
    description: "Validation message",
  },
  problemKey: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes or underscores.",
    id: "cuTCqUbcaS",
    description: "Validation message for a version name",
  },
  problemKeyTaken: {
    defaultMessage: "Another version already has this name.",
    id: "zvZTk+xrdE",
    description: "Validation message for a version name",
  },
  problemFlag: {
    defaultMessage: "Choose a flag.",
    id: "u3jm5N9/En",
    description: "Validation message",
  },
  problemFlagKey: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes or underscores.",
    id: "1XPSFMLOQ/",
    description: "Validation message for a new flag name",
  },
  problemFlagRepeated: {
    defaultMessage: "This flag is already on this version.",
    id: "ZPnT8wBymn",
    description: "Validation message",
  },
  problemValue: {
    defaultMessage: 'Enter valid JSON, for example "blue" with the quotes, 3 or true.',
    id: "n5WVS65aUy",
    description: "Validation message for a flag value",
  },
  problemSplit: {
    defaultMessage: "The shares must add up to 100%.",
    id: "0BWAf2w2kn",
    description: "Validation message",
  },
  problemSchedule: {
    defaultMessage: "Choose a start and an end time that exist in this timezone.",
    id: "7GkBxV4Uoh",
    description: "Validation message",
  },
  problemScheduleOrder: {
    defaultMessage: "The end must be after the start.",
    id: "fiKFkEarAR",
    description: "Validation message",
  },
  versionsHint: {
    defaultMessage:
      "The control is what visitors get today. Link content or add flags to the versions you want to try.",
    id: "BM0oQEF00M",
    description: "Hint above the versions when creating an experiment",
  },
  toggleHint: {
    defaultMessage:
      "Visitors in the test get these flags. Everyone else gets the flags turned off.",
    id: "YMuffQM8/O",
    description: "Hint above the single version of an on/off experiment",
  },
  makeControl: {
    defaultMessage: "Make control",
    id: "jwzSr+uAEq",
    description: "Button that makes this version the control",
  },
  controlBadge: {
    defaultMessage: "Control",
    id: "9l57eDGhTA",
    description: "Badge on the version other versions are compared with",
  },
  useNewFlag: {
    defaultMessage: "New flag",
    id: "GlF/WOKCkW",
    description: "Button that adds a flag that does not exist yet",
  },
  useExistingFlag: {
    defaultMessage: "Existing flag",
    id: "qogklgrusf",
    description: "Button that adds a flag that already exists",
  },
  flagValueLabel: {
    defaultMessage: "Value",
    id: "+95xdP+3hi",
    description: "Label for the JSON value a flag returns",
  },
  flagValuePlaceholder: {
    defaultMessage: "true",
    id: "eyBRSGot4y",
    description: "Placeholder: a flag with no value returns true",
  },
  flagEnabledLabel: {
    defaultMessage: "{flag} on for this version",
    id: "0+RE5QzdLh",
    description: "Accessible name of the switch that turns one flag on for a version",
  },
  flagTurnedOff: {
    defaultMessage: "off",
    id: "GRIFisAvFT",
    description: "Value a flag that is switched off returns",
  },
  saveValue: {
    defaultMessage: "Save value",
    id: "mS2hY66+uu",
    description: "Button that saves the value of a flag",
  },
  splitEvenly: {
    defaultMessage: "Split evenly",
    id: "uoDn4vR/VH",
    description: "Button that gives every version the same share",
  },
  allocated: {
    defaultMessage: "{value}% allocated",
    id: "7hsqxUa9kb",
    description: "Total of the version shares",
  },
  startsLabel: {
    defaultMessage: "Starts",
    id: "0SpYQIR0az",
    description: "Schedule group",
  },
  endsLabel: {
    defaultMessage: "Ends",
    id: "ZbrWHXzgXL",
    description: "Schedule group",
  },
  occurrenceLabel: {
    defaultMessage: "This time happens twice",
    id: "6zUdFn9qao",
    description: "Label of the choice between the two times a clock shows when clocks go back",
  },
  occurrenceEarlier: {
    defaultMessage: "First time ({offset})",
    id: "G9VsPY/rPO",
    description: "The first of two occurrences of the same clock time. offset is like GMT-7",
  },
  occurrenceLater: {
    defaultMessage: "Second time ({offset})",
    id: "W1EPd3EKYt",
    description: "The second of two occurrences of the same clock time. offset is like GMT-8",
  },
  scheduleOrderHint: {
    defaultMessage: "The end must be after the start.",
    id: "XPX0a+cbMt",
    description: "Shown when the end time is not after the start time",
  },
  comparisonTitle: {
    defaultMessage: "Translation differences",
    id: "HIrWd1utlZ",
    description: "Heading above the comparison of translations of two versions",
  },
  comparisonHint: {
    defaultMessage: "Compares what each version has live now.",
    id: "9ac9V0NaHH",
    description: "Hint: the comparison uses published releases",
  },
  comparisonNone: {
    defaultMessage:
      "Link a string distribution to the control and to another version to compare their translations. An experiment that only uses flags does not need one.",
    id: "bQDFGzPQqZ",
    description: "Shown when fewer than two versions link content",
  },
  comparisonAgainst: {
    defaultMessage: "Compare with",
    id: "TSg80V7+Yl",
    description: "Label of the select for the version compared with the control",
  },
  comparisonLocale: {
    defaultMessage: "Language",
    id: "PotxCALsup",
    description: "Label of the select for the language",
  },
  comparisonEmpty: {
    defaultMessage: "No differences in this language.",
    id: "H+wfhJTwEg",
    description: "Shown when both versions have the same strings in this language",
  },
  comparisonNotLive: {
    defaultMessage: "Publish both distributions to compare them.",
    id: "/ibDtO0Rww",
    description: "Shown when one side has no release",
  },
  comparisonTruncated: {
    defaultMessage:
      "{count, plural, one {Only the first # difference is listed.} other {Only the first # differences are listed.}}",
    id: "ry4PPYGRzW",
    description: "Shown when the list of differences was cut",
  },
  comparisonKey: {
    defaultMessage: "String",
    id: "pWlbesGwHT",
    description: "Table column: string key",
  },
  comparisonMissing: {
    defaultMessage: "Not in this version",
    id: "NhrRugh8QW",
    description: "Table cell: the version does not have this string",
  },
  comparisonLocaleOption: {
    defaultMessage: "{locale} ({count, number})",
    id: "dFhZUOgAE4",
    description: "Option: a language and its number of differences",
  },
  coverageTitle: {
    defaultMessage: "Language coverage",
    id: "YhdwYPVCUx",
    description: "Heading above the languages each linked distribution has",
  },
  coverageAll: {
    defaultMessage: "Every linked version has the same languages.",
    id: "sJFvbm1SAS",
    description: "Shown when every linked distribution has the same languages",
  },
  coverageMissing: {
    defaultMessage: "{locale} is missing from {versions}",
    id: "pUqOrJiQQL",
    description: "One language missing from some versions. versions is a list of names",
  },
  issuesBlocking: {
    defaultMessage: "Fix these before it can run",
    id: "tlq01wvccV",
    description: "Heading above problems that stop an experiment from running",
  },
  issuesWarning: {
    defaultMessage: "Check these first",
    id: "MRkRtH8W0b",
    description: "Heading above notes that do not stop the experiment",
  },
  issuesRunning: {
    defaultMessage: "This experiment needs attention",
    id: "224WoaDA+t",
    description: "Heading above problems of an experiment that is running",
  },
  issueNoControl: {
    defaultMessage: "Choose one version as the control.",
    id: "pJr0RF7r05",
    description: "Problem with an experiment",
  },
  issueSplitTotal: {
    defaultMessage: "The version shares do not add up to 100%.",
    id: "e/dQXibbxX",
    description: "Problem with an experiment",
  },
  issueEndedSchedule: {
    defaultMessage: "The end time has passed. Choose a later one.",
    id: "WPA86pPyZr",
    description: "Problem with an experiment",
  },
  issueNoEnabledFlag: {
    defaultMessage: "No flag is turned on, so visitors would see no change.",
    id: "isiwStBoMk",
    description: "Problem with an experiment",
  },
  issueVariantWithoutFlag: {
    defaultMessage: "{variant} has no flags and no content.",
    id: "UnRbf9593U",
    description: "Problem with a version",
  },
  issuePackWithoutFlag: {
    defaultMessage:
      "{variant} links {distribution} but has no flag turned on. Your site finds the content through a flag.",
    id: "QOR7T+/QJy",
    description: "Problem with a version",
  },
  issuePackRevoked: {
    defaultMessage:
      "{distribution}, linked to {variant}, has been revoked. Link another distribution.",
    id: "48wHx68sjA",
    description: "Problem with a version",
  },
  issuePackUnpublished: {
    defaultMessage: "{distribution}, linked to {variant}, has no release yet. Publish it first.",
    id: "YRgqeaS3H3",
    description: "Problem with a version",
  },
  issuePackFormat: {
    defaultMessage:
      "The linked distributions use different file formats, so one app cannot read them all.",
    id: "SZW3fyF6I3",
    description: "Problem with an experiment",
  },
  issuePackLocales: {
    defaultMessage:
      "{distribution}, linked to {variant}, has no {locales}. Those visitors see your app's built-in text.",
    id: "Zxzi5Pzinc",
    description: "Note about a version. locales is a list of languages",
  },
  issueFlagConflict: {
    defaultMessage:
      "{flag} is also used by {experiment} at the same time. The newer experiment answers first.",
    id: "KrWmuDtNjn",
    description: "Note about an experiment",
  },
  summaryTitle: {
    defaultMessage: "Summary",
    id: "kKf5JF5clt",
    description: "Heading above the summary on the review step",
  },
  summaryAudience: {
    defaultMessage: "Audience",
    id: "XjFKWIwmgC",
    description: "Summary row",
  },
  summaryTraffic: {
    defaultMessage: "Share of visitors",
    id: "eAauwm/f8v",
    description: "Summary row: share of the audience that enters the test",
  },
  summarySchedule: {
    defaultMessage: "When it runs",
    id: "tSgoyDRCaX",
    description: "Summary row",
  },
  summaryPerVersion: {
    defaultMessage: "Set for each version",
    id: "hW2iQRwoun",
    description: "Summary value when each version has its own audience",
  },
  percent: {
    defaultMessage: "{value}%",
    id: "ZHW+l2XJ5N",
    description: "A percentage",
  },
  tabVariants: {
    defaultMessage: "Versions",
    id: "i2xc0Pz1oT",
    description: "Tab on an experiment",
  },
  tabTraffic: {
    defaultMessage: "Audience and traffic",
    id: "zF1D1Ldog0",
    description: "Tab on an experiment",
  },
  tabActivity: {
    defaultMessage: "Activity",
    id: "gm9PzYlolY",
    description: "Tab on an experiment",
  },
  rename: {
    defaultMessage: "Rename",
    id: "UxlnQeDYaX",
    description: "Button that changes the name of a version",
  },
  renameTitle: {
    defaultMessage: "Rename version",
    id: "jdKvsD2fuC",
    description: "Dialog title",
  },
  renameBody: {
    defaultMessage: "Reports and your site use this name.",
    id: "MWR5ivBfCw",
    description: "Dialog hint",
  },
  openDistribution: {
    defaultMessage: "Open distribution",
    id: "E8S9Suz//X",
    description: "Link to the linked distribution",
  },
  packRelease: {
    defaultMessage: "Release {sequence, number} · {locales}",
    id: "qZ9sGXC6kv",
    description: "Release number of the linked distribution and its languages",
  },
  packNotPublished: {
    defaultMessage: "Not published yet",
    id: "Ve0oPEsdOG",
    description: "Shown when the linked distribution has no release",
  },
  packRevoked: {
    defaultMessage: "Revoked",
    id: "+RfocrFd0w",
    description: "Shown when the linked distribution is revoked",
  },
  removeControlHint: {
    defaultMessage: "Make another version the control to remove this one.",
    id: "BXzMyW56qf",
    description: "Shown on the control version instead of the remove button",
  },
  notOnTraffic: {
    defaultMessage: "Not in the test",
    id: "77dRwhWGeL",
    description: "Label for visitors who do not enter the test",
  },
  allocationLabel: {
    defaultMessage: "How visitors are split",
    id: "7yee+ZeHsi",
    description: "Accessible name of the bar that shows how visitors are split",
  },
  archivedNotice: {
    defaultMessage: "This experiment is archived. Restore it to make changes.",
    id: "eu/Jt+jpGD",
    description: "Shown on an archived experiment",
  },
  readOnlyNotice: {
    defaultMessage:
      "You can view this experiment and test visitors. Ask a workspace admin for access to change it.",
    id: "N+xIjQWvdx",
    description: "Shown to members who cannot edit experiments",
  },
  discardChanges: {
    defaultMessage: "Discard",
    id: "LgBOLTsJff",
    description: "Button that drops unsaved edits",
  },
  actionReturnToDraft: {
    defaultMessage: "Return to draft",
    id: "OcbcXrvRBz",
    description: "Button that stops the experiment and makes it a draft",
  },
  actionEnd: {
    defaultMessage: "End experiment",
    id: "RFKrbrx1OS",
    description: "Button that stops a running experiment",
  },
  actionArchive: {
    defaultMessage: "Archive",
    id: "ONGELYZwvq",
    description: "Button",
  },
  actionRestore: {
    defaultMessage: "Restore",
    id: "9HnZgDNXd7",
    description: "Button that makes an archived experiment a draft again",
  },
  activateTitle: {
    defaultMessage: "Turn on this experiment?",
    id: "qPyr2MMZJq",
    description: "Dialog title",
  },
  activateBodyNow: {
    defaultMessage: "Visitors start getting it within a minute, until {end}.",
    id: "e9yAe64Q32",
    description: "Dialog text. end is a date",
  },
  activateBodyLater: {
    defaultMessage: "Visitors get it from {start} until {end}.",
    id: "w/ETFaUD4d",
    description: "Dialog text. start and end are dates",
  },
  returnToDraftTitle: {
    defaultMessage: "Return this experiment to draft?",
    id: "iVmIcpnqqA",
    description: "Dialog title",
  },
  returnToDraftBody: {
    defaultMessage:
      "Visitors stop getting it within a minute. Its flags turn off for them, unless another running experiment uses the same flags. When you turn it on again, each visitor gets the same version as before.",
    id: "DS4KeATebJ",
    description: "Dialog text",
  },
  endTitle: {
    defaultMessage: "End this experiment?",
    id: "GZPzcCjYTi",
    description: "Dialog title",
  },
  endBody: {
    defaultMessage:
      "It ends now. Its flags turn off for every visitor within a minute, so your site shows its default content, unless another running experiment uses the same flags. To keep the version that works, ship it in your site.",
    id: "kGnvUOF4ye",
    description: "Dialog text. Explains what visitors get after the end",
  },
  archiveTitle: {
    defaultMessage: "Archive this experiment?",
    id: "ckRI5r2iKT",
    description: "Dialog title",
  },
  archiveBody: {
    defaultMessage:
      "It moves to the Archived view and can't be changed. You can restore it as a draft.",
    id: "Tg//1+BstX",
    description: "Dialog text",
  },
  restoreTitle: {
    defaultMessage: "Restore this experiment?",
    id: "MHtAuoqIGK",
    description: "Dialog title",
  },
  restoreBody: {
    defaultMessage: "It becomes a draft. Visitors don't get it until you turn it on.",
    id: "zw08nfakl5",
    description: "Dialog text",
  },
  unsavedDiscarded: {
    defaultMessage: "Your unsaved changes on this page will be discarded.",
    id: "NXcpgRIKDD",
    description: "Shown in a dialog when the page has unsaved edits",
  },
  testVisitor: {
    defaultMessage: "Test visitor",
    id: "ZFmPDeA6Bj",
    description: "Button that opens the visitor check",
  },
  testTitle: {
    defaultMessage: "Test a visitor",
    id: "CJI4doVCNV",
    description: "Dialog title",
  },
  testBody: {
    defaultMessage:
      "See what one visitor would get, using the saved settings. Nothing is recorded.",
    id: "p+Ay2mUbMS",
    description: "Dialog hint",
  },
  visitorIdLabel: {
    defaultMessage: "Visitor ID",
    id: "VmBeMun2Fs",
    description: "Field label",
  },
  visitorIdHint: {
    defaultMessage: "The ID your site sends. The same ID always gets the same version.",
    id: "xrlcXOevgY",
    description: "Field hint",
  },
  visitorLocaleLabel: {
    defaultMessage: "App language",
    id: "d+H0g1edO0",
    description: "Field label",
  },
  visitorLocaleHint: {
    defaultMessage: "Optional, for example fr-FR.",
    id: "H3WoITk7B7",
    description: "Field hint",
  },
  visitorDetailsLabel: {
    defaultMessage: "Visitor details",
    id: "OXSbqp1AWM",
    description: "Heading above the visitor's attributes",
  },
  visitorDetailName: {
    defaultMessage: "Detail name",
    id: "4TJ4rD1h8K",
    description: "Accessible name of an attribute name field",
  },
  visitorDetailValue: {
    defaultMessage: "Value of {name}",
    id: "3RQpgY/b/O",
    description: "Accessible name of an attribute value field",
  },
  addDetail: {
    defaultMessage: "Add detail",
    id: "HlCJgs4eOz",
    description: "Button that adds an attribute",
  },
  removeDetail: {
    defaultMessage: "Remove {name}",
    id: "3OoeQuCLtx",
    description: "Accessible name of the button that removes an attribute",
  },
  runTest: {
    defaultMessage: "Check",
    id: "guu6zhBrCX",
    description: "Button that runs the visitor check",
  },
  resultMatched: {
    defaultMessage: "Gets {variant}",
    id: "rLeiUQHWgM",
    description: "Result: the visitor gets this version",
  },
  resultWouldMatch: {
    defaultMessage: "Would get {variant}",
    id: "zV1r9npYbh",
    description: "Result while the experiment is not running",
  },
  resultOutsideAudience: {
    defaultMessage: "Outside the audience",
    id: "YSv/dzIaaU",
    description: "Result",
  },
  resultOutsideAudienceBody: {
    defaultMessage: "This visitor does not match the audience rules, so the flags stay off.",
    id: "58D/eKXiAx",
    description: "Result text",
  },
  resultOutsideTraffic: {
    defaultMessage: "Not in the test",
    id: "woA2AERYJJ",
    description: "Result",
  },
  resultOutsideTrafficBody: {
    defaultMessage:
      "This visitor is outside the share of visitors in the test, so the flags stay off.",
    id: "kTe8CJBX7F",
    description: "Result text",
  },
  deliveryDraft: {
    defaultMessage: "The experiment is a draft, so nobody gets it yet.",
    id: "wOvHwx1mTS",
    description: "Why the visitor gets nothing yet",
  },
  deliveryScheduled: {
    defaultMessage: "The experiment has not started, so nobody gets it yet.",
    id: "CWo+QI2Yvw",
    description: "Why the visitor gets nothing yet",
  },
  deliveryEnded: {
    defaultMessage: "The experiment has ended, so nobody gets it now.",
    id: "ttfaz95bXO",
    description: "Why the visitor gets nothing any more",
  },
  deliveryArchived: {
    defaultMessage: "The experiment is archived, so nobody gets it.",
    id: "twrMoRH1rJ",
    description: "Why the visitor gets nothing any more",
  },
  answeredBy: {
    defaultMessage: "{experiment} answers this flag instead.",
    id: "3shEDdfXd8",
    description: "Shown when another experiment decides this flag",
  },
  packServed: {
    defaultMessage: "Gets {distribution}, release {sequence, number}, in {locale}.",
    id: "R3oqPe0qKF",
    description: "Result for the linked content",
  },
  packServedNoLocale: {
    defaultMessage: "Gets {distribution}, release {sequence, number}.",
    id: "eK/dW/M8Qh",
    description: "Result for the linked content when no language was entered",
  },
  packLocaleMissing: {
    defaultMessage: "{distribution} has no {locale}, so the app shows its built-in text.",
    id: "0us05IaDHr",
    description: "Result for the linked content",
  },
  packFallbackUnpublished: {
    defaultMessage: "{distribution} has no release, so the app shows its built-in text.",
    id: "IeDnv8kecN",
    description: "Result for the linked content",
  },
  packFallbackRevoked: {
    defaultMessage: "{distribution} is revoked, so the app shows its built-in text.",
    id: "YzPuaMvFmc",
    description: "Result for the linked content",
  },
  packFlagOff: {
    defaultMessage: "No flag is on for this visitor, so the app never asks for {distribution}.",
    id: "29SDq10nFC",
    description: "Result for the linked content",
  },
  packLocation: {
    defaultMessage: "Served from {url}. Set this address in your app.",
    id: "7dcvMCu/dD",
    description: "Where the content is loaded from when it is not the hosted location",
  },
  activityEmpty: {
    defaultMessage: "No activity yet",
    id: "DaK8xBu59s",
    description: "Empty state of the activity tab",
  },
  activityForbidden: {
    defaultMessage: "Only workspace operators can see activity.",
    id: "mqtFXtk0/l",
    description: "Shown when the member may not read activity",
  },
  activityCreated: {
    defaultMessage: "{actor} created the experiment",
    id: "K/ojByFj1K",
    description: "Activity entry",
  },
  activityUpdated: {
    defaultMessage: "{actor} changed the experiment",
    id: "br9gV78u1Y",
    description: "Activity entry",
  },
  activityVariants: {
    defaultMessage: "{actor} changed the versions",
    id: "+L1WZWjz/S",
    description: "Activity entry",
  },
  activityFlags: {
    defaultMessage: "{actor} changed the flags",
    id: "rBwwRQ257s",
    description: "Activity entry",
  },
  activityContent: {
    defaultMessage: "{actor} changed the linked content",
    id: "mbnBMMWK/Z",
    description: "Activity entry",
  },
  activityStatus: {
    defaultMessage: "{actor} set the status to {status}",
    id: "7y4zfME2gs",
    description: "Activity entry. status is Draft, On or Archived",
  },
  someone: {
    defaultMessage: "Someone",
    id: "RIEpLWtYbX",
    description: "Used when the person who made a change is unknown",
  },
  loadMore: {
    defaultMessage: "Show more",
    id: "MtRwVasWZA",
    description: "Button that loads older activity",
  },
  refusedReason: {
    defaultMessage: "This change would break the running experiment. {reasons}",
    id: "SKteh2ZvmC",
    description:
      "Reason in a failure notice when a change to a running experiment is refused. {reasons} is one or more whole sentences",
  },
  changeFailed: {
    defaultMessage: "Couldn't save the change",
    id: "KaDNOHQg1Z",
    description:
      "Title of the notice when a change to an experiment, one of its versions or a flag was not saved",
  },
  addVersionFailed: {
    defaultMessage: "Couldn't add the version",
    id: "3T5J51f8kd",
    description: "Title of the notice in the dialog that adds a version to an experiment",
  },
  removeVersionFailed: {
    defaultMessage: "Couldn't remove the version",
    id: "9zkAIaoFVZ",
    description: "Shown in the question that removes a version of an experiment when it failed",
  },
  attachFlagFailed: {
    defaultMessage: "Couldn't add the flag",
    id: "+9BBoesKYg",
    description:
      "Title of the notice in the side panel that adds a flag to a version of an experiment",
  },
  createExperimentFailed: {
    defaultMessage: "Couldn't save the experiment",
    id: "0KXj1upUIR",
    description: "Title of the notice above the buttons of the new experiment page",
  },
  lifecycleFailed: {
    defaultMessage: "Couldn't change the experiment",
    id: "ZthvURBDHk",
    description:
      "Title of the notice in the question that starts, pauses, ends, archives or deletes an experiment",
  },
});
