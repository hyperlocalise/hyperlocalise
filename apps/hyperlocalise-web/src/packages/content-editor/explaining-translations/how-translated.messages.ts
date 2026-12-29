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

export const howTranslatedMessages = defineMessages({
  modelAndTime: {
    defaultMessage: "{model}, {time}",
    id: "wJNWfbquVz",
    description:
      "Under who wrote a translation: the AI model or engine that wrote it, and the date and time. For example: GPT-6 Luna, Dec 26, 2:14 PM",
  },
  changedBy: {
    defaultMessage: "Changed by {name}, {time}",
    id: "W2so4utg5H",
    description: "Under an AI translation that a person changed after: who changed it and when",
  },
  changedAt: {
    defaultMessage: "Changed {time}",
    id: "97rDc3e+GR",
    description: "Under an AI translation that a person changed after, when we don't know who",
  },
  noAi: {
    defaultMessage: "No AI used",
    id: "5UMbOySQyN",
    description: "Said of a translation that came from a person, a translation memory or an import",
  },
  noTranslation: {
    defaultMessage: "No translation yet",
    id: "BemK6EYpVZ",
    description: "Title of the How it was translated panel for a string without a translation",
  },
  noTranslationDescription: {
    defaultMessage: "Once this string has one, you see here who or what wrote it.",
    id: "LZWPMY2GrG",
    description: "Explains the empty How it was translated panel",
  },
  loadError: {
    defaultMessage: "Couldn't load how it was translated",
    id: "wzOsxpL/wi",
    description: "The How it was translated panel failed to load",
  },
  loading: {
    defaultMessage: "Loading how it was translated",
    id: "WNf+fcavmC",
    description: "Read by screen readers while the How it was translated panel loads",
  },
  notSaved: {
    defaultMessage: "What AI used wasn't saved for this translation.",
    id: "lYT3Joic1P",
    description:
      "In place of the glossary terms, matches and context AI used, for translations that kept no record of them",
  },
  engineTextOnly: {
    defaultMessage: "{engine} gets the text without glossary terms, TM matches or guidelines.",
    id: "6+iLA4y/he",
    description:
      "Said of a machine translation engine. {engine} is its name, such as Lara. TM is translation memory",
  },
  originalText: {
    defaultMessage: "AI used this for its own version, “{text}”.",
    id: "c4RW4wuAw8",
    description:
      "Before the lists of what AI used, when a person changed its translation after. {text} is what AI wrote",
  },
  checkTerm: {
    defaultMessage: "Check “{term}”",
    id: "rq/NGxoOEC",
    description:
      "Title of a warning: the translation doesn't follow the glossary for this one term, given in the source language",
  },
  checkTerms: {
    defaultMessage: "{count, plural, one {Check # glossary term} other {Check # glossary terms}}",
    id: "hnmbU2eEKI",
    description: "Title of a warning: the translation doesn't follow the glossary for some terms",
  },
  termMissing: {
    defaultMessage: "The glossary says “{target}”, which isn't in the translation.",
    id: "oFwTd9+PvY",
    description: "Warning about one glossary term. {target} is the glossary's translation of it",
  },
  termForbidden: {
    defaultMessage: "The glossary says not to use “{target}”.",
    id: "HUQhzqQhuZ",
    description: "Warning about a banned term that is in the translation",
  },
  termsMissing: {
    defaultMessage: "The translation doesn't have them as the glossary does.",
    id: "fGBJseqxlm",
    description: "Warning about several glossary terms, which are listed below it",
  },
  askedAgain: {
    defaultMessage: "AI was asked twice.",
    id: "v6L/5XzhOc",
    description:
      "After a glossary warning: AI's first answer broke a rule, so it was asked again, and this is its second answer",
  },
  textOnly: {
    defaultMessage: "AI had only the text",
    id: "OCFfg5pbgH",
    description: "Title of a warning: AI translated the string without anything else to go by",
  },
  textOnlyDescription: {
    defaultMessage: "This string had no glossary terms, TM matches, guidelines or context.",
    id: "XeFedCvg81",
    description: "Explains the warning that AI had only the text. TM is translation memory",
  },
  sourceChanged: {
    defaultMessage: "AI translated an older source text",
    id: "hm/lTvfP8I",
    description: "Title of a warning: the source text changed after AI translated the string",
  },
  sourceChangedDescription: {
    defaultMessage: "It read “{text}”.",
    id: "9MSjjWE8bf",
    description: "The source text at the time AI translated it",
  },
  glossaryTerms: {
    defaultMessage: "Glossary terms",
    id: "+bRhT2sKXk",
    description: "Heading over the glossary terms AI was given for a string",
  },
  termsUsed: {
    defaultMessage: "{used, number} of {total, number} used",
    id: "Y6esfU3AWW",
    description: "Beside the heading Glossary terms: how many of them the translation has",
  },
  notInTranslation: {
    defaultMessage: "Not in the translation",
    id: "dNoDJYXEeK",
    description: "Under a glossary term that the translation doesn't have as the glossary does",
  },
  inTranslation: {
    defaultMessage: "In the translation",
    id: "qaFbzEKaXG",
    description: "Read by screen readers for a glossary term the translation has",
  },
  dontUse: {
    defaultMessage: "Don't use",
    id: "tI01PLmcgB",
    description: "Under a glossary term that the glossary bans",
  },
  dontUseButThere: {
    defaultMessage: "Don't use, but it's in the translation",
    id: "RJeoh1+P43",
    description: "Under a glossary term that the glossary bans and the translation still has",
  },
  matches: {
    defaultMessage: "TM matches shown to AI",
    id: "bXPYOEH2uT",
    description:
      "Heading over the similar translations from the translation memory (TM) that AI was given",
  },
  context: {
    defaultMessage: "Context",
    id: "/mCPvYvRcj",
    description: "Heading over the guidelines and descriptions AI was given",
  },
  guidelineVersion: {
    defaultMessage: "Version {version, number}",
    id: "NUsgTyX7n0",
    description: "Under the name of a guideline: which version of it AI read",
  },
  guidelineMandatory: {
    defaultMessage: "Version {version, number}, must follow",
    id: "8OR5g5NhVf",
    description: "Under the name of a guideline that AI must follow: which version it read",
  },
  guidelineOmitted: {
    defaultMessage: "Too long for AI to read in full",
    id: "9s1fIdAywD",
    description: "Under the name of a guideline that didn't fit in what AI can read at once",
  },
  projectContext: {
    defaultMessage: "Project context: “{text}”",
    id: "d5BdCYm8rj",
    description: "What the project's settings say about the project, which AI was given",
  },
  jobDescription: {
    defaultMessage: "Job description: “{text}”",
    id: "lRJS47FmhE",
    description: "What the person wrote about the translation job, which AI was given",
  },
  stringContext: {
    defaultMessage: "String context: “{text}”",
    id: "JfBtNeTUEb",
    description: "The note about one string, which AI was given",
  },
  screenshot: {
    defaultMessage: "Screenshot of the string",
    id: "aY7ugbzbEh",
    description: "AI was given a screenshot that shows the string",
  },
  quality: {
    defaultMessage: "Estimated quality",
    id: "WOwNsu5nZo",
    description: "Heading over the QA scan's estimate of a translation's quality",
  },
  qualityScore: {
    defaultMessage: "{score} / 100",
    id: "DwGZaFITfH",
    description: "The estimated quality of a translation, out of 100. {score} is a number",
  },
  qualitySource: {
    defaultMessage: "Estimated by the QA scan, {date}",
    id: "gM/z8ozvHx",
    description: "Where the estimated quality comes from, and when",
  },
  mark: {
    defaultMessage: "AI",
    id: "+AKyH5lqXP",
    description:
      "In a row of the editor, under the match percentage: AI wrote this translation. There is room for two or three letters",
  },
  openPanel: {
    defaultMessage: "AI. Show how it was translated",
    id: "S/m/Iy3Sq0",
    description: "Accessible name of the AI mark in a row of the editor, which opens a side panel",
  },
  openPanelEdited: {
    defaultMessage: "AI, edited. Show how it was translated",
    id: "J9woeLdyYg",
    description:
      "Accessible name of the AI mark in a row of the editor, when a person changed the translation after",
  },
  openPanelCheck: {
    defaultMessage: "AI, something to check. Show how it was translated",
    id: "mjlZKr0zr1",
    description:
      "Accessible name of the AI mark in a row of the editor, when it has a warning sign",
  },
});
