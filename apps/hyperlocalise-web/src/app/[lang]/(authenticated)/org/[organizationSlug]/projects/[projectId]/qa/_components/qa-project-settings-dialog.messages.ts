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
  tabSchedule: {
    defaultMessage: "Schedule",
    id: "TwUZbHXoJY",
    description: "QA settings tab for the daily scan",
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
  summaryMustFix: {
    defaultMessage: "{count} must fix",
    id: "ovugNTeF61",
    description: "Count of QA checks that are blocking and cannot be dismissed",
  },
  summaryBlocking: {
    defaultMessage: "{count} blocking",
    id: "7AjHLbLVwQ",
    description: "Count of QA checks that block saving but can be dismissed",
  },
  summaryWarnings: {
    defaultMessage: "{count, plural, one {# warning} other {# warnings}}",
    id: "pi3ajEyfmg",
    description: "Count of QA checks set to warning",
  },
  summaryOff: {
    defaultMessage: "{count} off",
    id: "YSiXYuMv3b",
    description: "Count of QA checks turned off",
  },
  legendWarning: {
    defaultMessage: "Warning: shows the issue. Saving is allowed.",
    id: "YPJd5tje38",
    description: "Explains the Warning level of a QA check",
  },
  legendBlocking: {
    defaultMessage: "Blocking: the translator confirms before saving or approving.",
    id: "dIpl/jaQAi",
    description: "Explains the Blocking level of a QA check",
  },
  legendMustFix: {
    defaultMessage:
      "Must fix: blocking with dismissing off. It can't be saved past or ignored, and its task can't be marked done while it is open. Managers can still ignore it.",
    id: "q4BMfzPt1X",
    description: "Explains a must-fix QA check",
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
  mustFixBadge: {
    defaultMessage: "Must fix",
    id: "XP3FpNp3Sh",
    description: "Badge on a QA check that is blocking and cannot be dismissed",
  },
  countsAs: {
    defaultMessage: "Counts as",
    id: "riyEkMNjZ3",
    description: "Label before the MQM severity a QA check's findings count as in the score",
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
    defaultMessage: "Same as all ({level})",
    id: "pSxLIZk5gb",
    description: "Per-language option that follows the QA check's own level",
  },
  scoringToggle: {
    defaultMessage: "Score scans",
    id: "M3EhRgGUMg",
    description: "Switch that turns MQM quality scoring on",
  },
  scoringHelp: {
    defaultMessage:
      "Each finding costs points per source word. A language passes at the threshold with no critical error. Run QA steps in workflows pass or fail on this score.",
    id: "0u8uIbidv5",
    description: "Short explanation of MQM quality scoring",
  },
  penaltyScale: {
    defaultMessage: "Points per finding",
    id: "8iJtYD4dYd",
    description: "Heading over the MQM severity penalty tiles",
  },
  penaltyScaleHelp: {
    defaultMessage:
      "MQM defaults are 0, 1, 5 and 25. Change them to match your existing scorecard.",
    id: "27LAR2B/RY",
    description: "Help under the editable MQM severity points",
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
      "An error's points are multiplied by its type's weight. Set 2 to count accuracy double, or 0 to ignore a type.",
    id: "FAwYICN+L/",
    description: "Help under the MQM dimension weight inputs",
  },
  dimensionWeightLabel: {
    defaultMessage: "Weight for {dimension} errors",
    id: "4XqMqp0YDz",
    description: "Accessible label for the input that sets one MQM dimension's weight",
  },
  notScoredMissing: {
    defaultMessage: "Not scored: shown as completion instead",
    id: "r3ADCFG+9A",
    description:
      "Next to a QA check for missing translations: its findings do not count in the quality score",
  },
  notScoredEstimate: {
    defaultMessage: "Errors it marks count at their own severity",
    id: "go+OT9OhHS",
    description:
      "Next to the AI quality estimate check: each error it marks counts at its own severity, and a low score alone does not count",
  },
  criticalFails: {
    defaultMessage: "fails the language",
    id: "fcWaHGq3Rv",
    description: "Under the critical penalty tile: one critical error fails the language",
  },
  defaultMapping: {
    defaultMessage:
      "Warnings count as minor and blocking checks as major, except overlong strings, which count as minor. Change a check's severity in the Checks tab. The same error repeated across strings is charged once.",
    id: "nYfLAS7VGm",
    description: "Explains how QA check levels map to MQM severities by default",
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
    defaultMessage: "AI reviews each segment like an MQM reviewer and scores it out of 100.",
    id: "z3zJZzgieG",
    description: "One-line help for the estimated quality QA check",
  },
  findingsInScan: {
    defaultMessage: "{count, plural, one {# finding} other {# findings}} in this scan",
    id: "fD7Ir9HJQX",
    description: "QA settings: how many findings a check has in the scan shown on the page",
  },
});
