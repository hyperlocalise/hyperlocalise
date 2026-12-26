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

export const matchAnalysisMessages = defineMessages({
  back: {
    defaultMessage: "Back to memory",
    id: "4RfoXcnMuZ",
    description: "Link from the match analysis of a translation memory to the memory",
  },
  title: {
    defaultMessage: "Match analysis",
    id: "kvxc5o9CsU",
    description:
      "Heading of the page that shows how much of a file translation memory already translates",
  },
  introTitle: {
    defaultMessage: "How much of this file is already translated",
    id: "fw9/8PaK0V",
    description: "Heading above the choice of a project and file on the match analysis page",
  },
  introDescription: {
    defaultMessage:
      "Strong matches need a check or a light edit. Lower matches still save time as a starting point.",
    id: "3kFrgwJKQm",
    description: "Explains the match analysis of a file",
  },
  project: {
    defaultMessage: "Project",
    id: "UsYcWyB/Jz",
    description: "Label of the field that picks a project on the match analysis page",
  },
  projectPlaceholder: {
    defaultMessage: "Choose a project",
    id: "5nC57w2Mzy",
    description: "Placeholder of the project field on the match analysis page",
  },
  file: {
    defaultMessage: "File",
    id: "S6AyX3aApt",
    description: "Label of the field that picks a file on the match analysis page",
  },
  filePlaceholder: {
    defaultMessage: "Choose a file",
    id: "aof0tgm2Ua",
    description: "Placeholder of the file field on the match analysis page",
  },
  noFiles: {
    defaultMessage: "No files found",
    id: "wVHP4MDKET",
    description: "Shown in the file list of the match analysis page when nothing matches",
  },
  filesFailed: {
    defaultMessage: "Couldn't load the files",
    id: "1/Azx72mKh",
    description: "Shown in the file list of the match analysis page after an error",
  },
  loading: {
    defaultMessage: "Loading match analysis",
    id: "EXeGl3uPNh",
    description: "Accessible label while the match analysis page loads",
  },
  loadFailedTitle: {
    defaultMessage: "Couldn't load the match analysis",
    id: "o5Y964NDt5",
    description: "Heading of the error on the match analysis page",
  },
  noProjectsTitle: {
    defaultMessage: "No project uses this memory",
    id: "M/xsbfhaAW",
    description: "Heading when no project uses the translation memory",
  },
  noProjectsDescription: {
    defaultMessage: "Add the memory to a project to see how much of its files it translates.",
    id: "0yojmwltYS",
    description: "Explains what to do when no project uses the translation memory",
  },
  providerTitle: {
    defaultMessage: "This memory stays in its provider",
    id: "rEG4ZbPICF",
    description: "Heading when the match analysis is opened for a memory of an external provider",
  },
  providerDescription: {
    defaultMessage: "Match analysis works with memories stored in Hyperlocalise.",
    id: "9AcOXHUKE0",
    description: "Explains why a memory of an external provider has no match analysis",
  },
  chooseTitle: {
    defaultMessage: "Choose a project and a file",
    id: "jg+mTIcvkU",
    description: "Heading before a file is chosen on the match analysis page",
  },
  chooseDescription: {
    defaultMessage: "You will see how much of the file is already translated in each language.",
    id: "WxduD8n7rS",
    description: "Explains what choosing a file does on the match analysis page",
  },
  noLocalesTitle: {
    defaultMessage: "This project has no target languages",
    id: "Dhe14uNLZU",
    description: "Heading when the chosen project translates into no language",
  },
  noLocalesDescription: {
    defaultMessage: "Add a target language to the project to compare its files with memory.",
    id: "Us8ATmgzWt",
    description: "Explains what to do when the chosen project translates into no language",
  },
  languagesTitle: {
    defaultMessage: "Reuse by language",
    id: "pcyk0K8HO4",
    description: "Heading of the list of target languages on the match analysis page",
  },
  fileTotal: {
    defaultMessage: "{segments}, {words} in this file",
    id: "XC5V2nipQV",
    description: "Size of the analysed file, such as 1,840 segments, 14,200 words in this file",
  },
  segmentCount: {
    defaultMessage: "{count, plural, one {# segment} other {# segments}}",
    id: "CDPwVL3qJm",
    description: "Number of segments in the analysed file",
  },
  wordCount: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "1hGPejuEgH",
    description: "Number of source words in the analysed file",
  },
  reusedOf: {
    defaultMessage: "{share} reused of {words, plural, one {# word} other {# words}}",
    id: "GA9RS6sqiK",
    description:
      "How much of a file is reused from memory in one language, such as 53% reused of 14,200 words",
  },
  analysing: {
    defaultMessage: "Comparing",
    id: "cRlG0hXpUb",
    description: "Shown for a language while its analysis runs",
  },
  waiting: {
    defaultMessage: "Waiting",
    id: "CC6cV1ss3i",
    description: "Shown for a language whose analysis has not started",
  },
  unavailable: {
    defaultMessage: "Memory matching isn't available right now. Try again in a few minutes.",
    id: "M5CfCZ9far",
    description:
      "Error for one language of the match analysis when memory matching is not available",
  },
  unsupported: {
    defaultMessage: "Match analysis works only with files of projects kept in Hyperlocalise.",
    id: "FcwDEVdMdb",
    description: "Error when the chosen project is synced from an external provider",
  },
  failed: {
    defaultMessage: "Something went wrong while reading the file or its memories. Try again.",
    id: "MKSRRa7GD9",
    description: "Error for one language of the match analysis",
  },
  retry: {
    defaultMessage: "Try again",
    id: "YGwBmekigK",
    description: "Button that runs the analysis of one language again",
  },
  emptyFileTitle: {
    defaultMessage: "This file has no segments",
    id: "c5wEgD1QVX",
    description: "Heading when the analysed file has no strings",
  },
  emptyFileDescription: {
    defaultMessage: "There is nothing to compare with memory yet.",
    id: "B3xoB3eCWV",
    description: "Explains why a file without strings has no match analysis",
  },
  breakdownTitle: {
    defaultMessage: "Breakdown for {language}",
    id: "/0xm4x+dxj",
    description: "Heading of the table with the match bands of one language",
  },
  language: {
    defaultMessage: "Language",
    id: "NYsiWz7e5Z",
    description: "Label of the field that picks the language whose match bands are shown",
  },
  band: {
    defaultMessage: "Match band",
    id: "3ASjr5yXig",
    description: "Column heading: how close memory matches are",
  },
  work: {
    defaultMessage: "What translators do",
    id: "l5a/o2c3B3",
    description: "Column heading: the work a match band leaves for translators",
  },
  segments: {
    defaultMessage: "Segments",
    id: "5LSSLa8mQ1",
    description: "Column heading: number of segments in a match band",
  },
  words: {
    defaultMessage: "Words",
    id: "LM8FhQByyw",
    description: "Column heading: number of source words in a match band",
  },
  share: {
    defaultMessage: "Share",
    id: "FpxX24TBoM",
    description: "Column heading: share of the words of the file in a match band",
  },
  total: {
    defaultMessage: "Total",
    id: "e9Ih4CyxDS",
    description: "Last row of the match band table: the whole file",
  },
  band101: {
    defaultMessage: "Context match · 101%",
    id: "u1+tP59BCe",
    description: "Match band: same text, key and context",
  },
  band100: {
    defaultMessage: "Exact · 100%",
    id: "UG4fSqZ6rq",
    description: "Match band: same text",
  },
  band95: {
    defaultMessage: "Fuzzy · 95–99%",
    id: "IQr2DHvR6U",
    description: "Match band: nearly the same text",
  },
  band85: {
    defaultMessage: "Fuzzy · 85–94%",
    id: "zgJMl+ipWS",
    description: "Match band: similar text",
  },
  band75: {
    defaultMessage: "Fuzzy · 75–84%",
    id: "wzEJ89rdNQ",
    description: "Match band: somewhat similar text",
  },
  band50: {
    defaultMessage: "Low · 50–74%",
    id: "0zNfMJJOnr",
    description: "Match band: a little similar text",
  },
  bandRepetition: {
    defaultMessage: "Repetition",
    id: "WsKPcMbdaP",
    description: "Match band: text that repeats an earlier segment of the same file",
  },
  bandNew: {
    defaultMessage: "No match",
    id: "2Sxo28SkuP",
    description: "Match band: text with no useful memory match",
  },
  bandUnavailable: {
    defaultMessage: "Not compared",
    id: "zVskXyDRq9",
    description: "Match band: text that could not be compared with memory",
  },
  work101: {
    defaultMessage: "Same text, key and context. Little or no review needed.",
    id: "1v9oo8dF0Z",
    description: "What a 101% context match leaves for translators",
  },
  work100: {
    defaultMessage: "Same text, maybe in a different context. Quick check.",
    id: "Aijc+QK+91",
    description: "What a 100% match leaves for translators",
  },
  work95: {
    defaultMessage: "Punctuation or a word differs. Light edit.",
    id: "fIf8UPuFTg",
    description: "What a 95 to 99% match leaves for translators",
  },
  work85: {
    defaultMessage: "Good starting point. Edit a phrase.",
    id: "RzRX2Nxx6m",
    description: "What an 85 to 94% match leaves for translators",
  },
  work75: {
    defaultMessage: "Shown as a suggestion. Rework needed.",
    id: "YHOnDqNU+r",
    description: "What a 75 to 84% match leaves for translators",
  },
  work50: {
    defaultMessage: "Reference only. Mostly new translation.",
    id: "uRyeonMFl/",
    description: "What a 50 to 74% match leaves for translators",
  },
  workRepetition: {
    defaultMessage: "Repeats an earlier segment in this file. Translated once.",
    id: "po7Ejk7t82",
    description: "What repeated text leaves for translators",
  },
  workNew: {
    defaultMessage: "Translated from scratch.",
    id: "vEWwRt9sVL",
    description: "What text without a match leaves for translators",
  },
  workUnavailable: {
    defaultMessage: "Counted as new text.",
    id: "tAEqQtmEVu",
    description: "What text that could not be compared leaves for translators",
  },
  noMatches: {
    defaultMessage: "In {language}, no text in this file is close enough to reuse from memory.",
    id: "QvFrM7XBPh",
    description: "Summary when nothing in the file is reused from memory",
  },
  summary: {
    defaultMessage:
      "In {language}, {reused, plural, one {# word is} other {# words are}} reused from memory.",
    id: "9xMu3wpgnM",
    description: "First sentence of the summary under the match band table",
  },
  repeated: {
    defaultMessage:
      "{count, plural, one {# word repeats} other {# words repeat}} earlier text in the file.",
    id: "kaoqXhYsyt",
    description: "Sentence of the summary under the match band table, about repeated text",
  },
  remaining: {
    defaultMessage:
      "{count, plural, one {The other # word needs} other {The other # words need}} editing or new translation.",
    id: "EDF4GUjnNO",
    description: "Last sentence of the summary under the match band table",
  },
  memoriesTitle: {
    defaultMessage: "Memories compared",
    id: "EQf0HZL2Td",
    description: "Heading of the list of translation memories the analysis looks in",
  },
  memoriesDescription: {
    defaultMessage:
      "The analysis uses every memory of the project, in this order, as the editor and reports do.",
    id: "+jBm00gf+C",
    description: "Explains which translation memories the analysis looks in",
  },
  memoryPenalty: {
    defaultMessage: "{penalty}% off its match scores",
    id: "6kc8wJn1hV",
    description: "Beside a translation memory whose match scores the project lowers",
  },
  thisMemory: {
    defaultMessage: "This memory",
    id: "rCdygUxqfB",
    description: "Badge on the translation memory whose page the person came from",
  },
  couldNotCompare: {
    defaultMessage: "Couldn't compare",
    id: "T4ykK6J9Gi",
    description:
      "Status of a language of the match analysis that could not be compared with memory",
  },
  progress: {
    defaultMessage: "Comparing languages with memory",
    id: "ccaNOFe/c4",
    description:
      "Names the work while the languages of a file are compared with memory, with a count beside it",
  },
  legendReused: {
    defaultMessage: "Reused",
    id: "36NTurNEGT",
    description: "Legend of the bars on the match analysis page: words that memory fills",
  },
  legendEdit: {
    defaultMessage: "Needs editing",
    id: "M+aRMhCk1p",
    description:
      "Legend of the bars on the match analysis page: words with a lower match, 50 to 94%",
  },
  legendRepeated: {
    defaultMessage: "Repeated",
    id: "2wGGeKnA1Q",
    description:
      "Legend of the bars on the match analysis page: words that repeat earlier text of the file",
  },
  legendNew: {
    defaultMessage: "The rest is new text",
    id: "djlUTmajOk",
    description: "Legend of the bars on the match analysis page: the empty part of a bar",
  },
});
