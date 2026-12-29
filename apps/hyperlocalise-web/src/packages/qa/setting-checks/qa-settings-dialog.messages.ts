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

export const qaSettingsDialogMessages = defineMessages({
  title: {
    defaultMessage: "QA settings",
    id: "QrbBicpQUR",
    description: "Title of the project QA settings dialog",
  },
  description: {
    defaultMessage: "Changes apply to the next scan and to the editor.",
    id: "hcDs0fvB32",
    description: "Subtitle of the project QA settings dialog",
  },
  tabChecks: {
    defaultMessage: "Checks",
    id: "nChj44hYE1",
    description: "QA settings tab listing the checks and how strict each is",
  },
  tabScore: {
    defaultMessage: "Quality score",
    id: "5Y6ix7nyt7",
    description: "QA settings tab for MQM quality scoring",
  },
  levelOff: {
    defaultMessage: "Off",
    id: "sL3sQ889aD",
    description: "QA check level: the check does not run",
  },
  levelWarning: {
    defaultMessage: "Warning",
    id: "y5yDSsrdsh",
    description: "QA check level: the check flags an issue and allows saving",
  },
  levelBlocking: {
    defaultMessage: "Blocking",
    id: "C97LuhD5SD",
    description: "QA check level: the check stops saving until the translator confirms or fixes it",
  },
  levelLabel: {
    defaultMessage: "Level for {check}",
    id: "vbdBx6JZWu",
    description: "Accessible label of a QA check's level control",
  },
  legendWarning: {
    defaultMessage: "Shows the issue. Saving is allowed.",
    id: "c9Ddw62LPc",
    description: "Explains the Warning level of a QA check, below its name in a list",
  },
  legendBlocking: {
    defaultMessage: "The translator confirms before saving or approving.",
    id: "+lhJumCdgB",
    description: "Explains the Blocking level of a QA check, below its name in a list",
  },
  legendMustFix: {
    defaultMessage:
      "It can't be saved past or ignored, and its job stays open. Managers can still ignore it.",
    id: "jjFE4+WrMN",
    description: "Explains the Must fix level of a QA check, below its name in a list",
  },
  resetDefaults: {
    defaultMessage: "Reset to defaults",
    id: "+1g9Mcv8cT",
    description: "Button that puts every QA check back on its default level",
  },
  groupCompleteness: {
    defaultMessage: "Completeness",
    id: "UH8fPFGWQz",
    description: "Group of QA checks about missing or untranslated text",
  },
  groupFormat: {
    defaultMessage: "Format and code",
    id: "7Hdvb2MRhN",
    description: "Group of QA checks about tags, placeholders, ICU and length",
  },
  groupLanguage: {
    defaultMessage: "Language and terminology",
    id: "+lpW+08+KS",
    description: "Group of QA checks about spelling, glossary, punctuation and case",
  },
  groupCustom: {
    defaultMessage: "Your own checks",
    id: "AaEuUcnP/3",
    description: "Group with the QA checks that the project wrote itself",
  },
  finishCustomCheck: {
    defaultMessage: "Add or cancel the open custom check first.",
    id: "B8llUhj/DF",
    description: "Next to the disabled save button while the form of a custom QA check is open",
  },
  groupAi: {
    defaultMessage: "AI review",
    id: "vKG3fWW+st",
    description: "Group of QA checks run by AI: guidelines and quality estimate",
  },
  dismissible: {
    defaultMessage: "Translators can dismiss",
    id: "PcOvsG0cHR",
    description: "Checkbox: whether translators may save past and ignore a blocking QA check",
  },
  countsAsLabel: {
    defaultMessage: "Score severity for {check}",
    id: "XuZBtuMe01",
    description: "Accessible label of the MQM severity picker for a QA check",
  },
  penaltyOption: {
    defaultMessage: "{severity} ({points, plural, =0 {0 points} one {−# point} other {−# points}})",
    id: "aRqV2jOdjB",
    description: "MQM severity option with its penalty points per finding",
  },
  languages: {
    defaultMessage:
      "{count, plural, =0 {Per language} one {# language differs} other {# languages differ}}",
    id: "pVnWyLPWGF",
    description: "Button that opens a QA check's per-language levels",
  },
  languagesTitle: {
    defaultMessage: "{check} by language",
    id: "c3hegJb+mL",
    description: "Title of the popover listing a QA check's level per language",
  },
  languagesHelp: {
    defaultMessage:
      "Set a different level where the check doesn't fit the language, such as capitalization in Japanese.",
    id: "g/DPU0Dat5",
    description: "Help text in the per-language QA check levels popover",
  },
  languagesEmpty: {
    defaultMessage: "Add target languages to the project to set levels per language.",
    id: "nSHCi8oAWp",
    description: "Shown in the per-language popover when the project has no target languages",
  },
  levelDefault: {
    defaultMessage: "Same as all",
    id: "SYvrg/6XYM",
    description: "A language uses the level that the QA check has for all languages",
  },
  scoringToggle: {
    defaultMessage: "Score each scan",
    id: "EHrJyuVC4o",
    description: "Checkbox that turns the quality score on",
  },
  scoringHelp: {
    defaultMessage:
      "Each issue costs points for each source word. A language passes at the threshold with no critical error. The Run QA steps of workflows use this score.",
    id: "tk1lz9sAU3",
    description: "Help text for the quality score checkbox",
  },
  penaltyScale: {
    defaultMessage: "Points per issue",
    id: "cd+aS54+yp",
    description: "Heading over the MQM severity penalty tiles",
  },
  penaltyScaleHelp: {
    defaultMessage: "The MQM defaults are 0, 1, 5 and 25.",
    id: "uZtXefdbz2",
    description: "Help text for the points per finding",
  },
  severityPointsLabel: {
    defaultMessage: "Points for a {severity} error",
    id: "1tNUctWLA8",
    description: "Accessible label for the input that sets the points one MQM severity costs",
  },
  dimensionWeights: {
    defaultMessage: "Weight by error type",
    id: "iI/ge5ACSE",
    description: "Heading over the MQM dimension weight inputs",
  },
  dimensionWeightsHelp: {
    defaultMessage:
      "Points are multiplied by the weight. With 2 an error type counts double, and with 0 it doesn't count.",
    id: "i+q/P+NHlV",
    description: "Help text for the weights by error type",
  },
  dimensionWeightLabel: {
    defaultMessage: "Weight for {dimension} errors",
    id: "4XqMqp0YDz",
    description: "Accessible label for the input that sets one MQM dimension's weight",
  },
  notScoredMissing: {
    defaultMessage: "Not scored: shown as completion instead.",
    id: "qyZrOErbfK",
    description:
      "Next to a QA check for missing translations: its findings do not count in the quality score",
  },
  notScoredEstimate: {
    defaultMessage: "Errors it marks count at their own severity.",
    id: "GuGAcYTgCF",
    description:
      "Next to the AI quality estimate check: each error it marks counts at its own severity, and a low score alone does not count",
  },
  criticalFails: {
    defaultMessage: "One critical error fails the language.",
    id: "cBuDHsUVXi",
    description: "Below the points for a critical error",
  },
  defaultMapping: {
    defaultMessage:
      "Warnings count as minor and blocking checks as major, except strings that are too long, which count as minor. You can change this for each check. An error that repeats across strings is charged once.",
    id: "dvwU3XMGNx",
    description: "Explains which points each QA check costs unless changed",
  },
  examplePasses: {
    defaultMessage:
      "Example: 1,000 source words with 2 major and 4 minor errors score {score}, which passes at {threshold}.",
    id: "/K4J1BI6Ux",
    description: "Worked example of the MQM score when it reaches the pass threshold",
  },
  exampleFails: {
    defaultMessage:
      "Example: 1,000 source words with 2 major and 4 minor errors score {score}, which fails at {threshold}.",
    id: "oPL0mc72rv",
    description: "Worked example of the MQM score when it is below the pass threshold",
  },
  domainHelp: {
    defaultMessage:
      "Medical, legal and financial content always gets human review in workflows and a stricter quality estimate.",
    id: "pWI3p/M9Ci",
    description: "Short help for the content domain picker",
  },
  unsavedChanges: {
    defaultMessage: "{count, plural, one {# unsaved change} other {# unsaved changes}}",
    id: "xUL8x7GvuT",
    description: "Footer note counting unsaved QA setting changes",
  },
  discard: {
    defaultMessage: "Discard",
    id: "02JN4TU0Bk",
    description: "Footer button that drops unsaved QA setting changes",
  },
  check_not_localized: {
    defaultMessage: "The translation is empty.",
    id: "SMozL71IbI",
    description: "One-line help for the missing translation QA check",
  },
  check_whitespace_only: {
    defaultMessage: "The translation has only spaces.",
    id: "JCZO0BUB57",
    description: "One-line help for the only-spaces QA check",
  },
  check_same_as_source: {
    defaultMessage: "The translation matches the source word for word.",
    id: "sedmHUVgso",
    description: "One-line help for the same-as-source QA check",
  },
  check_stray_text: {
    defaultMessage:
      "Letters from another writing system, an AI model's notes, or broken characters.",
    id: "WnxVIx6LKx",
    description: "One-line help for the stray text QA check",
  },
  check_unreachable_plural_case: {
    defaultMessage: "A plural form the target language never uses.",
    id: "+LdmJgSFd1",
    description: "One-line help for the unreachable plural case QA check",
  },
  check_format: {
    defaultMessage: "Tags, markup or ICU syntax differ from the source.",
    id: "DmttR3BgMS",
    description: "One-line help for the format, tags and ICU QA check",
  },
  check_whitespace_mismatch: {
    defaultMessage: "Leading, trailing or non-breaking spaces differ from the source.",
    id: "T3oTI3Prix",
    description: "One-line help for the leading and trailing whitespace QA check",
  },
  check_tag_spaces: {
    defaultMessage: "A space beside a tag such as '<b>' is missing or extra.",
    id: "TLGTwtnyTG",
    description:
      "One-line help for the QA check of spaces around tags. Keep <b> as an example tag.",
  },
  check_placeholder_mismatch: {
    defaultMessage: "A placeholder such as '{name}' is missing or extra.",
    id: "ZoDjPASN7M",
    description:
      "One-line help for the placeholder QA check. Keep {name} untranslated as an example placeholder.",
  },
  check_escaped_char_mismatch: {
    defaultMessage: "Escapes such as \\n differ from the source.",
    id: "kiKgGxUNf6",
    description: "One-line help for the escape characters QA check",
  },
  check_length: {
    defaultMessage: "The translation is longer than the string's character limit.",
    id: "C2KdlSEZoR",
    description: "One-line help for the character limit QA check",
  },
  check_numbers_mismatch: {
    defaultMessage: "Numbers in the source are missing or changed.",
    id: "FE9wVJtbKv",
    description: "One-line help for the numbers QA check",
  },
  check_spelling: {
    defaultMessage: "Words the spellchecker and project dictionary don't know.",
    id: "9zuKb4zuEh",
    description: "One-line help for the spelling QA check",
  },
  aiSpelling: {
    defaultMessage: "Chinese and Japanese spelling",
    id: "7xK1jB4x/B",
    description: "Label of the QA setting that lets AI check spelling in Chinese and Japanese",
  },
  aiSpellingHelp: {
    defaultMessage:
      "The spellchecker has no dictionary for these languages. AI finds wrong characters instead, in scans and while you type. Uses AI credit.",
    id: "jpBDdCts1/",
    description: "Help under the QA setting that lets AI check spelling in Chinese and Japanese",
  },
  aiSpellingToggle: {
    defaultMessage: "Check with AI",
    id: "MyQeCKznLc",
    description: "Checkbox that lets AI check spelling in Chinese and Japanese",
  },
  check_glossary_violation: {
    defaultMessage: "A glossary term is not translated as approved, or a forbidden term is used.",
    id: "EObJQ4p+z9",
    description: "One-line help for the glossary QA check",
  },
  check_punctuation_mismatch: {
    defaultMessage: "The ending punctuation differs from the source.",
    id: "+lZdY3j6EH",
    description: "One-line help for the ending punctuation QA check",
  },
  check_character_case_mismatch: {
    defaultMessage: "The first letter's case differs from the source.",
    id: "4+39WZ0Y1Q",
    description: "One-line help for the capitalization QA check",
  },
  check_unedited_match: {
    defaultMessage:
      "The translation is the same as a close TM match, whose source text is different.",
    id: "C2zMmilTAt",
    description: "One-line help for the unedited memory match QA check",
  },
  check_custom_check: {
    defaultMessage:
      "Text that a translation must not have, or must have. The level is the same for all of them.",
    id: "qv0rZJhfHB",
    description: "One-line help for the custom QA checks",
  },
  check_guideline: {
    defaultMessage: "AI checks the translation against the project's uploaded guidelines.",
    id: "FAfkl+wcK8",
    description: "One-line help for the guidelines QA check",
  },
  check_quality_estimate: {
    defaultMessage: "AI reviews each string like an MQM reviewer and scores it out of 100.",
    id: "z50PQC4IqR",
    description: "One-line help for the estimated quality QA check",
  },
  check_grammar: {
    defaultMessage:
      "AI finds words that break a grammar rule, and suggests a fix, in scans and while you type. Uses AI credit.",
    id: "vgAGYIky1W",
    description: "One-line help for the grammar QA check",
  },
  findingsInScan: {
    defaultMessage: "{count, plural, one {# issue} other {# issues}} in this scan",
    id: "jTmp7xRPgF",
    description: "QA settings: how many findings a check has in the scan shown on the page",
  },
  levelMustFix: {
    defaultMessage: "Must fix",
    id: "H/thr2r5+m",
    description: "QA check level: blocking, and translators can't dismiss it",
  },
  levelOffHelp: {
    defaultMessage: "Not checked.",
    id: "R/547nDq2R",
    description: "Explains the Off level of a QA check, below its name in a list",
  },
  scanLabel: {
    defaultMessage: "Scan",
    id: "Q82zMYgc2C",
    description: "Label for when the project is scanned: when someone runs it, or every day",
  },
  scanManual: {
    defaultMessage: "When someone runs it",
    id: "t4o+O78T3N",
    description: "The project is only scanned when someone starts a scan",
  },
  scanDaily: {
    defaultMessage: "Every day",
    id: "p4ctYQdjPg",
    description: "The project is scanned once a day",
  },
  levelsLabel: {
    defaultMessage: "Levels",
    id: "yd4eNVDcSA",
    description: "Label before how many checks have each level, such as 2 Must fix and 9 Warning",
  },
  levelCount: {
    defaultMessage: "{count} {level}",
    id: "KFQQPyO5Aq",
    description: "How many checks have a level. level is Must fix, Blocking, Warning or Off",
  },
  scoreLabel: {
    defaultMessage: "Score",
    id: "/hZ9qW+9j4",
    description: "Label of the row with the checkbox that turns the quality score on",
  },
  close: {
    defaultMessage: "Close",
    id: "2mvvpgvoMZ",
    description: "Button that closes the QA settings when they can only be read",
  },
  policyError: {
    defaultMessage: "Couldn't save the check settings. Try again.",
    description: "QA policy save error",
    id: "MnuzZhG9QB",
  },
  scheduleHelp: {
    defaultMessage: "Scan this project once a day when translations change overnight.",
    id: "uZalLkwS55",
    description: "Project QA schedule help",
  },
  saveSettings: {
    defaultMessage: "Save changes",
    id: "ym+SefNrfo",
    description: "Project QA check settings dialog save button",
  },
  passThreshold: {
    defaultMessage: "Pass threshold",
    id: "PSdpb4ZhsU",
    description: "Project QA settings: lowest passing quality score",
  },
  passThresholdHelp: {
    defaultMessage: "Lowest passing score, from 0 to 100.",
    id: "ba52MnbtYg",
    description: "Project QA settings: help text for the pass threshold",
  },
  qualityDomain: {
    defaultMessage: "Content domain",
    id: "HtmL7NfR7y",
    description: "Project QA settings: label for the content domain control",
  },
  qualityDomainGeneral: {
    defaultMessage: "General",
    id: "5pHCCSXneT",
    description: "Project QA settings: general content domain option",
  },
  qualityDomainMedical: {
    defaultMessage: "Medical",
    id: "0A/Zs4RAEW",
    description: "Project QA settings: medical and life-sciences content domain option",
  },
  qualityDomainLegal: {
    defaultMessage: "Legal",
    id: "f+aTLZyByF",
    description: "Project QA settings: legal content domain option",
  },
  qualityDomainFinancial: {
    defaultMessage: "Financial",
    id: "SA0HeX8VjT",
    description: "Project QA settings: financial content domain option",
  },
  estimationThreshold: {
    defaultMessage: "Estimate threshold",
    id: "1LKfOhUAeH",
    description: "Project QA settings: label for the quality estimate threshold input",
  },
  estimationThresholdHelp: {
    defaultMessage: "Strings the AI estimate scores below this, from 0 to 100, become issues.",
    id: "b7A6Hc3uuB",
    description: "Project QA settings: help text for the quality estimate threshold",
  },
  estimationThresholdFloor: {
    defaultMessage: "This content domain uses at least {domainFloor}.",
    id: "kTkTSkxal4",
    description:
      "Project QA settings: note under the estimate threshold when the content domain sets a higher minimum",
  },
  penaltyNeutral: {
    defaultMessage: "Neutral",
    id: "vVi+yuwiH9",
    description: "MQM penalty level: neutral, recorded but 0 points",
  },
  penaltyMinor: {
    defaultMessage: "Minor",
    id: "QLTuspeSzC",
    description: "MQM penalty level: minor, 1 point",
  },
  penaltyMajor: {
    defaultMessage: "Major",
    id: "0oefDgMMaG",
    description: "MQM penalty level: major, 5 points",
  },
  penaltyCritical: {
    defaultMessage: "Critical",
    id: "uXu5iikA3V",
    description: "MQM penalty level: critical, 25 points; any critical finding fails the language",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change these settings.",
    id: "/cHWQTahza",
    description:
      "Follows 'View only.' at the top of the QA settings, for people who can't change them",
  },
});
