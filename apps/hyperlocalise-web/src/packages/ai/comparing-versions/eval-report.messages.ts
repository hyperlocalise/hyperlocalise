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

export const evalReportMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load this eval",
    id: "om6lLg4niT",
    description: "Shown when the page of an eval didn't load",
  },
  better: {
    defaultMessage: "{name} is better",
    id: "Tui1dCGWJ7",
    description: "The result of an eval in one sentence. name is the new version",
  },
  worse: {
    defaultMessage: "{name} is worse",
    id: "5RVwTUBU20",
    description: "The result of an eval in one sentence. name is the new version",
  },
  no_clear_difference: {
    defaultMessage: "No clear difference between the two",
    id: "Y/8sOAxqHX",
    description: "The result of an eval in one sentence",
  },
  too_few: {
    defaultMessage: "Too few strings to tell",
    id: "H+EXiDWOuH",
    description: "The result of an eval in one sentence",
  },
  winRate: {
    defaultMessage:
      "It won {rate} of the strings where one version did better. It needed {passMark} to be sure this isn't luck.",
    id: "tQai2/9OlS",
    description: "Why the new version counts as better or not. rate and passMark are percentages",
  },
  brokenMore: {
    defaultMessage: "It won often, but it also broke more strings than the current version.",
    id: "HwaQX68Xnw",
    description: "Why a new version that won often doesn't count as better",
  },
  tooFewWhy: {
    defaultMessage:
      "Only {decided, plural, one {# string} other {# strings}} had a better translation. Try again with more strings, or with versions that differ more.",
    id: "IAj1Lj/pQY",
    description: "Why an eval has no result",
  },
  notComparedWhy: {
    defaultMessage:
      "Only {compared, number} of {strings, plural, one {# string} other {# strings}} could be compared, because the others didn't get a translation or a verdict. Start a new eval with the same test set to try again.",
    id: "6xm4ObrOwW",
    description: "Why an eval has no result: too many of its strings failed",
  },
  judgeCannotBeChecked: {
    defaultMessage:
      "Don't rely on this result alone: the AI judge chose a winner for too few strings to check whether it chooses as people do. Use a larger test set to check it.",
    id: "hew+EoVDm6",
    description: "Shown when an eval is too small to check the AI judge against people",
  },
  judgeUnchecked: {
    defaultMessage:
      "Check the AI judge before you rely on this: compare {left, plural, one {# more string} other {# more strings}}, or ask people who know the language, to see whether it chooses as people do. Strings they find equal don't count.",
    id: "V8yLr2hN59",
    description:
      "Asks people to compare translations themselves, because the AI judge isn't checked yet",
  },
  judgeTrusted: {
    defaultMessage: "People agreed with the AI judge on {agreement} of {choices, number} strings.",
    id: "kAVBC+wiyH",
    description: "The check of the AI judge went well. agreement is a percentage",
  },
  judgeNotTrusted: {
    defaultMessage:
      "Don't rely on this result: people agreed with the AI judge on only {agreement} of {choices, number} strings.",
    id: "4hqPtIWVvK",
    description: "The check of the AI judge went badly. agreement is a percentage",
  },
  judgeTitle: {
    defaultMessage: "Check of the AI judge",
    id: "sXAO1jB4Sf",
    description: "Names the bar that shows how many translations people compared themselves",
  },
  judgeProgress: {
    defaultMessage: "{choices, number} of {needed, number} strings",
    id: "oZx5TYT5ne",
    description: "How many translations people compared themselves, out of those needed",
  },
  judgeModel: {
    defaultMessage: "The judge is {model}, from another provider than both versions.",
    id: "7cpEXCamIz",
    description: "Which AI model compared the translations",
  },
  review: {
    defaultMessage: "Compare them yourself",
    id: "yusXQ3TSsF",
    description: "Button that opens the page where people compare translations themselves",
  },
  copyReviewLink: {
    defaultMessage: "Copy link for reviewers",
    id: "zmD5kmtr7D",
    description:
      "Button that copies the address of the page where people compare translations, to send it to them",
  },
  people: {
    defaultMessage: "{people, plural, one {# person} other {# people}} took part.",
    id: "CF8JC4mM5y",
    description: "How many people compared translations to check the AI judge",
  },
  versions: {
    defaultMessage: "The two versions",
    id: "SLDrlepgTL",
    description: "Section with a table that compares the two versions",
  },
  measure: {
    defaultMessage: "Measure",
    id: "dom9hMH9RQ",
    description: "Column with what is compared, for screen readers",
  },
  baseline: {
    defaultMessage: "Current: {name}",
    id: "mykJQIPNns",
    description: "Column of the version that is compared against",
  },
  candidate: {
    defaultMessage: "New: {name}",
    id: "9VlcQmNqyI",
    description: "Column of the version that people want to try",
  },
  wins: {
    defaultMessage: "Better translations",
    id: "SDYOQU6Eu5",
    description: "Row: strings a version won",
  },
  broken: {
    defaultMessage: "Broken translations",
    id: "oIIQSTgLSN",
    description: "Row: translations that lost a placeholder, a tag or a glossary term",
  },
  problems: {
    defaultMessage: "Why it lost",
    id: "62AohSK3TV",
    description: "Row: what the AI judge found wrong with the translations of a version that lost",
  },
  problemsNote: {
    defaultMessage: "Named by the AI judge. Broken translations aren't counted here.",
    id: "LGAOSlj8Vu",
    description:
      "Under the row that says why a version lost. Broken translations are found by other checks and have a row of their own",
  },
  problemCount: {
    defaultMessage: "{kind}: {count, number}",
    id: "2aUmUejRjI",
    description: "How often a version lost for one reason, such as Terminology: 48",
  },
  similarity: {
    defaultMessage: "Closeness to the approved translations",
    id: "M97aLsGy1b",
    description: "Row: how close the translations are to the approved ones, as a percentage",
  },
  similarityNote: {
    defaultMessage:
      "{count, plural, =0 {None of the strings is known to be translated or edited by a person} one {Based on # string that a person translated or edited} other {Based on # strings that a person translated or edited}}",
    id: "2OuOPXQ3Hv",
    description:
      "Under the row with the closeness to the approved translations: which strings it rests on",
  },
  editEffort: {
    defaultMessage: "Editing effort",
    id: "Amo/Qno7yC",
    description:
      "Row: how much of a version's text a translator would have to change to get to the approved translations, as a percentage",
  },
  editEffortNote: {
    defaultMessage:
      "{count, plural, =0 {None of the strings is known to be translated or edited by a person} one {How much of the text to change to get to the approved translation. Based on # string that a person translated or edited} other {How much of the text to change to get to the approved translations. Based on # strings that a person translated or edited}}",
    id: "92/9Fvgj9f",
    description: "Under the row with the editing effort: what it means, and what it rests on",
  },
  unedited: {
    defaultMessage: "Right without editing",
    id: "GfCBQ9oczN",
    description: "Row: how many of a version's translations are the same as the approved ones",
  },
  uneditedOf: {
    defaultMessage: "{unedited, number} of {count, number}",
    id: "ZECXSrHrUh",
    description: "How many translations needed no editing, out of all that were measured",
  },
  cost: {
    defaultMessage: "Cost of 1,000 words",
    id: "7ZG6tXqO07",
    description: "Row: what translating 1,000 source words costs with a version's model",
  },
  costNote: {
    defaultMessage: "From what your last file translations with each model cost",
    id: "QVnIYi5azG",
    description: "Under the row with the costs: where they come from",
  },
  costUnknown: {
    defaultMessage: "Not known until you translate files with this model",
    id: "OgZnTvxMaD",
    description: "In place of the cost of a model that the workspace hasn't used yet",
  },
  notMeasured: {
    defaultMessage: "Not measured",
    id: "QxfjLkX/LR",
    description: "In place of a percentage that has nothing to rest on",
  },
  model: {
    defaultMessage: "Model",
    id: "jjWf4HCMEr",
    description: "Row: the AI model of a version",
  },
  examples: {
    defaultMessage: "Examples per string",
    id: "g6SmfPkV1u",
    description: "Row: how many approved translations went along with each string",
  },
  prompt: {
    defaultMessage: "Prompt",
    id: "HfxILDUvWy",
    description: "Row: the prompt of a version",
  },
  noPrompt: {
    defaultMessage: "None. It gets the text alone",
    id: "qZkyeDWgQR",
    description: "The prompt of a version that is a translation engine, such as DeepL",
  },
  standardPrompt: {
    defaultMessage: "Same as in file translation",
    id: "dfZjxmSSi8",
    description: "The version uses the prompt that translates files",
  },
  ownPrompt: {
    defaultMessage: "Its own",
    id: "VbAcUGL2m5",
    description: "The version has a prompt of its own",
  },
  instructions: {
    defaultMessage: "Instructions",
    id: "aEV1u/sG6o",
    description: "Row: what a version was told",
  },
  none: { defaultMessage: "None", id: "MaKfQkinFj", description: "A version has no instructions" },
  tokens: {
    defaultMessage: "Tokens used",
    id: "6Cay3ZicY2",
    description: "Row: AI tokens that a version used",
  },
  time: {
    defaultMessage: "Time per call",
    id: "40Yl9GgwC2",
    description: "Row: how long the model took on average for one request",
  },
  seconds: {
    defaultMessage: "{seconds, number} s",
    id: "YOEOQg82xN",
    description: "A time in seconds",
  },
  comparedNote: {
    defaultMessage:
      "{compared, number} of {strings, plural, one {# string was} other {# strings were}} compared. On {ties, number} both did equally well.",
    id: "M0tdn5vWEr",
    description: "Under the table: how many strings the result rests on",
  },
  progress: {
    defaultMessage: "Translating and comparing strings",
    id: "pgGrgDbh5m",
    description: "Says what an eval is doing while it runs",
  },
  preparing: {
    defaultMessage: "Picking strings and examples",
    id: "9UxUYzPdxV",
    description: "Says what an eval is doing before it runs",
  },
  waiting: {
    defaultMessage: "Waiting for another eval to end",
    id: "swcFo/iFJO",
    description: "Says what an eval does before its turn comes",
  },
  allLanguages: {
    defaultMessage: "All languages",
    id: "yK5Aaem3pt",
    description: "Link to the results of all languages that were compared together",
  },
  progressHint: {
    defaultMessage: "You can leave this page. The eval keeps running.",
    id: "3iJyv4paV0",
    description: "Shown while an eval runs",
  },
  cancelFailed: {
    defaultMessage: "Couldn't cancel the eval",
    id: "Xmf89iva7u",
    description: "Shown when cancelling an eval failed",
  },
  cancelled: {
    defaultMessage: "This eval was cancelled",
    id: "cve0R4Kn+X",
    description: "Title of an eval that people cancelled",
  },
  failed: {
    defaultMessage: "This eval failed",
    id: "NdzRsuSQM8",
    description: "Title of an eval that failed",
  },
  startAgain: {
    defaultMessage: "Start a new eval with the same test set and versions to try again.",
    id: "olB30S3VBT",
    description: "What to do after an eval failed or was cancelled",
  },
  queue_unavailable: {
    defaultMessage: "Couldn't reach the queue that starts evals.",
    id: "gNvYeNMIFi",
    description: "Why an eval failed",
  },
  prepare_failed: {
    defaultMessage: "Its strings couldn't be prepared.",
    id: "sW4ohDVwKR",
    description: "Why an eval failed",
  },
  prepare_timed_out: {
    defaultMessage: "Preparing its strings took too long.",
    id: "pVOJIGYUbu",
    description: "Why an eval failed",
  },
  stalled: {
    defaultMessage: "It stopped making progress.",
    id: "S4cRI0KleM",
    description: "Why an eval failed",
  },
  engine_unavailable: {
    defaultMessage: "The workspace can't use this translation engine. Check its key in AI engine.",
    id: "o2pKoGTwFC",
    description:
      "Why an eval failed. A translation engine, such as DeepL, has no working key. AI engine is a page of the app",
  },
  model_language_unsupported: {
    defaultMessage: "The translation engine doesn't support this language.",
    id: "ramd2u0lwF",
    description: "Why an eval failed. A translation engine is a service such as DeepL",
  },
  call_limit_reached: {
    defaultMessage: "It needed more AI calls than it was allowed.",
    id: "epl65XnhPd",
    description: "Why an eval failed",
  },
});
