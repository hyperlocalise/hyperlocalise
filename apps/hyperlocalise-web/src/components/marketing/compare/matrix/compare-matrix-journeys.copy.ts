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
import { defineMessage, type MessageDescriptor } from "@formatjs/intl";

import type { JourneyFeatureId } from "./compare-matrix-journeys";

export const journeyFeatureCopy: Record<
  JourneyFeatureId,
  { name: MessageDescriptor; description: MessageDescriptor }
> = {
  order: {
    name: defineMessage({
      defaultMessage: "Order human translation inside the product",
      id: "4Huk+t5+RZ",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Bring your own language team or agency. Both can work in Hyperlocalise.",
      id: "SF6ku5fTfy",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Order human translation inside the product”",
    }),
  },
  dataRegion: {
    name: defineMessage({
      defaultMessage: "Choose the region where your data is kept",
      id: "IzQa6Joy4R",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Not offered today.",
      id: "ThCTHTkip4",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Choose the region where your data is kept”",
    }),
  },
  liveWebsite: {
    name: defineMessage({
      defaultMessage: "Edit on top of the live website",
      id: "Kn0yi54Mor",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "You see the page beside the text, but you don’t edit on the site itself.",
      id: "mzB55fINw9",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Edit on top of the live website”",
    }),
  },
  mobileKits: {
    name: defineMessage({
      defaultMessage: "Mobile kits for iOS and Android",
      id: "8O2KYkVS38",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Updates over the air for JavaScript. Native kits are not there yet.",
      id: "EPhjgiY1lm",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Mobile kits for iOS and Android”",
    }),
  },
  ownServers: {
    name: defineMessage({
      defaultMessage: "Run it on your own servers",
      id: "7DsN+KWhS3",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Cloud only.",
      id: "LzDel2tA1a",
      description: "Compare matrix: what Hyperlocalise has instead of “Run it on your own servers”",
    }),
  },
  clientPortal: {
    name: defineMessage({
      defaultMessage: "A portal for your clients",
      id: "t7tUwLME5O",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Made for agencies. We build for the company that owns the words.",
      id: "+UHVsODdSQ",
      description: "Compare matrix: what Hyperlocalise has instead of “A portal for your clients”",
    }),
  },
  appStore: {
    name: defineMessage({
      defaultMessage: "A public app store",
      id: "zvJYOjBsJ5",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Integrations are built in, and there is an API for the rest.",
      id: "B72chnm9Ny",
      description: "Compare matrix: what Hyperlocalise has instead of “A public app store”",
    }),
  },
  ownShortcuts: {
    name: defineMessage({
      defaultMessage: "Change every keyboard shortcut",
      id: "IAk/YpYwrY",
      description:
        "Compare matrix: name of a feature that other platforms have and Hyperlocalise lacks",
    }),
    description: defineMessage({
      defaultMessage: "Shortcuts are fixed for now.",
      id: "VKtp8Rq3Gs",
      description:
        "Compare matrix: what Hyperlocalise has instead of “Change every keyboard shortcut”",
    }),
  },
  regex: {
    name: defineMessage({
      defaultMessage: "Search with a regular expression",
      id: "qgwbyZK5+f",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Find a pattern, such as both spellings of a word, in the source, the translation, the key and the note.",
      id: "tlkVVL9Ozc",
      description:
        "Compare matrix: what the feature “Search with a regular expression” does in Hyperlocalise",
    }),
  },
  wordsleft: {
    name: defineMessage({
      defaultMessage: "How many words a filter leaves",
      id: "g1hEf2D9iB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The list shows its strings and its words, so you know how long the work will take.",
      id: "k73K3RaxSM",
      description:
        "Compare matrix: what the feature “How many words a filter leaves” does in Hyperlocalise",
    }),
  },
  repeats: {
    name: defineMessage({
      defaultMessage: "Filter repeated text",
      id: "Z6x3jUWqMV",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Show only text that appears more than once, or leave it out.",
      id: "W4rcFpChr+",
      description: "Compare matrix: what the feature “Filter repeated text” does in Hyperlocalise",
    }),
  },
  matchfilter: {
    name: defineMessage({
      defaultMessage: "Filter by how close the memory match was",
      id: "SXFW4Y7d26",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Show what was filled from a match of, for example, 85 to 94%. Check the weak ones first.",
      id: "Co8s3UYwlI",
      description:
        "Compare matrix: what the feature “Filter by how close the memory match was” does in Hyperlocalise",
    }),
  },
  writerfilter: {
    name: defineMessage({
      defaultMessage: "Filter by who wrote it",
      id: "MDWtov5LsP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "AI, AI that a person edited, the memory, a person or an import.",
      id: "iXHZk45/uY",
      description:
        "Compare matrix: what the feature “Filter by who wrote it” does in Hyperlocalise",
    }),
  },
  commentfilter: {
    name: defineMessage({
      defaultMessage: "Find strings by their comments",
      id: "1UDIczIqe4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Search the words people wrote in comments, open and resolved.",
      id: "I91KDnJFkj",
      description:
        "Compare matrix: what the feature “Find strings by their comments” does in Hyperlocalise",
    }),
  },
  tagfilter: {
    name: defineMessage({
      defaultMessage: "Filter and sort by tags in the text",
      id: "qBXxPcR2Fv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Do strings with bold, links and line breaks first, or leave them for last.",
      id: "GUbdUImUiq",
      description:
        "Compare matrix: what the feature “Filter and sort by tags in the text” does in Hyperlocalise",
    }),
  },
  numberfilter: {
    name: defineMessage({
      defaultMessage: "Filter strings that are only numbers",
      id: "/zufQhtKuA",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Leave out prices, percentages and times, or do them all at once.",
      id: "lPgLtTHllR",
      description:
        "Compare matrix: what the feature “Filter strings that are only numbers” does in Hyperlocalise",
    }),
  },
  wholeword: {
    name: defineMessage({
      defaultMessage: "Search for a whole word",
      id: "aCi6mzYtqf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Look for “cat” without finding “catalog”.",
      id: "v2S4gzN8Ok",
      description:
        "Compare matrix: what the feature “Search for a whole word” does in Hyperlocalise",
    }),
  },
  nearby: {
    name: defineMessage({
      defaultMessage: "See the strings around each result",
      id: "FhgGfm1mQQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A filtered string still shows what comes before and after it.",
      id: "MVKPvX8mT0",
      description:
        "Compare matrix: what the feature “See the strings around each result” does in Hyperlocalise",
    }),
  },
  sorttext: {
    name: defineMessage({
      defaultMessage: "Sort by text, length or QA issues",
      id: "dyB16jiubU",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Put similar texts side by side, or start with the longest ones, which may not fit.",
      id: "TuzQ1t7wQ+",
      description:
        "Compare matrix: what the feature “Sort by text, length or QA issues” does in Hyperlocalise",
    }),
  },
  saveview: {
    name: defineMessage({
      defaultMessage: "Save your filters, or share them as a link",
      id: "iiDeCVbEqI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Open the same view again in another file, or send it to a colleague.",
      id: "nfrpOeDWH1",
      description:
        "Compare matrix: what the feature “Save your filters, or share them as a link” does in Hyperlocalise",
    }),
  },
  filterexport: {
    name: defineMessage({
      defaultMessage: "Download exactly what you filtered",
      id: "wvODKwmyqT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Take only the strings on show, as Excel, CSV, Word, TMX or XLIFF.",
      id: "bRkO4uqmKd",
      description:
        "Compare matrix: what the feature “Download exactly what you filtered” does in Hyperlocalise",
    }),
  },
  table: {
    name: defineMessage({
      defaultMessage: "Every language in one table",
      id: "DAqQSVM1tY",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Read and type all languages of a string side by side.",
      id: "vklYSCpohO",
      description:
        "Compare matrix: what the feature “Every language in one table” does in Hyperlocalise",
    }),
  },
  layout: {
    name: defineMessage({
      defaultMessage: "Arrange the editor your way",
      id: "AFcFGzSGOf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Dock, stack, resize and hide panels, or start with the layout of the tool you come from.",
      id: "87WD0ulK3R",
      description:
        "Compare matrix: what the feature “Arrange the editor your way” does in Hyperlocalise",
    }),
  },
  predictive: {
    name: defineMessage({
      defaultMessage: "Words completed while you type",
      id: "cB4v6davSP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The editor suggests the rest of a word or phrase, and one key accepts it.",
      id: "T0jD93IGRd",
      description:
        "Compare matrix: what the feature “Words completed while you type” does in Hyperlocalise",
    }),
  },
  aihelp: {
    name: defineMessage({
      defaultMessage: "AI suggestions beside each string",
      id: "Th6JBUqaIC",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Use a suggestion, or ask the chat for another wording.",
      id: "1vTKkfFXcs",
      description:
        "Compare matrix: what the feature “AI suggestions beside each string” does in Hyperlocalise",
    }),
  },
  partmatch: {
    name: defineMessage({
      defaultMessage: "Matches for a part of a string",
      id: "hlslCWCbjP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "When the whole string is new, the memory still helps with the parts it knows.",
      id: "LeafYWzQgW",
      description:
        "Compare matrix: what the feature “Matches for a part of a string” does in Hyperlocalise",
    }),
  },
  differs: {
    name: defineMessage({
      defaultMessage: "See where you differ from the memory",
      id: "KF2l/ihvrd",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The editor marks a translation that is not what the memory says, and shows how.",
      id: "1cwIvYaCEW",
      description:
        "Compare matrix: what the feature “See where you differ from the memory” does in Hyperlocalise",
    }),
  },
  changes: {
    name: defineMessage({
      defaultMessage: "Tracked changes",
      id: "gHeYgYXKtR",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "See which words changed since the earlier text, and who changed them.",
      id: "/WBKYa5SCX",
      description: "Compare matrix: what the feature “Tracked changes” does in Hyperlocalise",
    }),
  },
  clash: {
    name: defineMessage({
      defaultMessage: "Nobody’s work is overwritten",
      id: "Un6jxOtbNJ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "When someone saved first, you see both versions and choose.",
      id: "KkLjYDB3ON",
      description:
        "Compare matrix: what the feature “Nobody’s work is overwritten” does in Hyperlocalise",
    }),
  },
  hiddenchars: {
    name: defineMessage({
      defaultMessage: "See hidden characters",
      id: "hUV3bgwiT/",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Non-breaking spaces and others are marked while you type.",
      id: "K/6YzfeD2O",
      description: "Compare matrix: what the feature “See hidden characters” does in Hyperlocalise",
    }),
  },
  letters: {
    name: defineMessage({
      defaultMessage: "Switch capitals with one key",
      id: "RBN+9kJCCG",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Small letters, capitals or a capital for each word.",
      id: "SshLNlzKVS",
      description:
        "Compare matrix: what the feature “Switch capitals with one key” does in Hyperlocalise",
    }),
  },
  tagkeys: {
    name: defineMessage({
      defaultMessage: "Insert the next tag or number with one key",
      id: "CXcEWxEFKr",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No copying by hand, and no mouse.",
      id: "vsyZY9u654",
      description:
        "Compare matrix: what the feature “Insert the next tag or number with one key” does in Hyperlocalise",
    }),
  },
  splitjoin: {
    name: defineMessage({
      defaultMessage: "Split or join segments",
      id: "YKWSgGkuk8",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "When one sentence becomes two in your language, or two become one.",
      id: "9HSSzq+nLA",
      description:
        "Compare matrix: what the feature “Split or join segments” does in Hyperlocalise",
    }),
  },
  once: {
    name: defineMessage({
      defaultMessage: "Translate repeated text once",
      id: "VI5L9VK6DQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The same text in many places takes one translation, and you choose where it should differ.",
      id: "GyedwPT342",
      description:
        "Compare matrix: what the feature “Translate repeated text once” does in Hyperlocalise",
    }),
  },
  allfiles: {
    name: defineMessage({
      defaultMessage: "All files in one list",
      id: "WG4luk+/7a",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Filter and approve across every file of a project, without opening each one.",
      id: "pTpJG7wFEb",
      description: "Compare matrix: what the feature “All files in one list” does in Hyperlocalise",
    }),
  },
  bulk: {
    name: defineMessage({
      defaultMessage: "Change many strings at once",
      id: "9c9OA+YTie",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Tick strings to approve, lock, label or hide them together.",
      id: "/xLkq5R1Ve",
      description:
        "Compare matrix: what the feature “Change many strings at once” does in Hyperlocalise",
    }),
  },
  plurals: {
    name: defineMessage({
      defaultMessage: "Every plural form of a language",
      id: "BEC2SvIjsz",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Arabic has six and Japanese has one. The editor asks for the right ones.",
      id: "C/QHOIOt1h",
      description:
        "Compare matrix: what the feature “Every plural form of a language” does in Hyperlocalise",
    }),
  },
  preview: {
    name: defineMessage({
      defaultMessage: "See the document as you translate",
      id: "ohAlvmhe0v",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Word, PowerPoint, HTML and more, with your translation in place.",
      id: "IO9j1nKV8H",
      description:
        "Compare matrix: what the feature “See the document as you translate” does in Hyperlocalise",
    }),
  },
  inplace: {
    name: defineMessage({
      defaultMessage: "Type straight into the document",
      id: "CMCf4OL8gI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Edit where the words stand, not only in a list beside them.",
      id: "3TVBaeuP9A",
      description:
        "Compare matrix: what the feature “Type straight into the document” does in Hyperlocalise",
    }),
  },
  darkmode: {
    name: defineMessage({
      defaultMessage: "Dark theme",
      id: "4ROylxCFc2",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "For long days, and for late ones.",
      id: "57i4GNUfIU",
      description: "Compare matrix: what the feature “Dark theme” does in Hyperlocalise",
    }),
  },
  queries: {
    name: defineMessage({
      defaultMessage: "Questions with an owner and an answer",
      id: "G7F5toyWzn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Raise a query, give it to someone, and find every open one in one list.",
      id: "djVT3cAfpW",
      description:
        "Compare matrix: what the feature “Questions with an owner and an answer” does in Hyperlocalise",
    }),
  },
  shotrow: {
    name: defineMessage({
      defaultMessage: "A screenshot on every row",
      id: "IVFfJqLH3d",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "See where each string goes without opening it.",
      id: "F3jqnMz4zy",
      description:
        "Compare matrix: what the feature “A screenshot on every row” does in Hyperlocalise",
    }),
  },
  shotkeep: {
    name: defineMessage({
      defaultMessage: "New screenshot, same places",
      id: "yxK8tZ2Vzi",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Replace a screenshot, and the strings that still fit keep their place on it.",
      id: "h6wnWeJEzO",
      description:
        "Compare matrix: what the feature “New screenshot, same places” does in Hyperlocalise",
    }),
  },
  realscreen: {
    name: defineMessage({
      defaultMessage: "See your words in the real screen, as you type",
      id: "I825VoHWqB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Unsaved words show in a working copy of the page, and text that is cut off is marked.",
      id: "UoMv1FQ9g3",
      description:
        "Compare matrix: what the feature “See your words in the real screen, as you type” does in Hyperlocalise",
    }),
  },
  recording: {
    name: defineMessage({
      defaultMessage: "Strings in a screen recording",
      id: "Bv4E0JP80v",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Jump to the second where a string appears.",
      id: "wkdODmKrRn",
      description:
        "Compare matrix: what the feature “Strings in a screen recording” does in Hyperlocalise",
    }),
  },
  levels: {
    name: defineMessage({
      defaultMessage: "Decide how strict each check is",
      id: "ME3VnTQMrg",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Warn, ask before saving, or refuse until it is fixed.",
      id: "tlbFdxQjBW",
      description:
        "Compare matrix: what the feature “Decide how strict each check is” does in Hyperlocalise",
    }),
  },
  scan: {
    name: defineMessage({
      defaultMessage: "Scan a whole project",
      id: "3NaT7Zk3Qz",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Find every issue in every language before a release, and see what is still open.",
      id: "6AuYxIdwz1",
      description: "Compare matrix: what the feature “Scan a whole project” does in Hyperlocalise",
    }),
  },
  oneclick: {
    name: defineMessage({
      defaultMessage: "Fix an issue with one click",
      id: "XgKUbj7Duk",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The wrong term or word is replaced with the right one.",
      id: "n2ilwCAC2N",
      description:
        "Compare matrix: what the feature “Fix an issue with one click” does in Hyperlocalise",
    }),
  },
  unedited: {
    name: defineMessage({
      defaultMessage: "Spot a close match nobody edited",
      id: "gUCfulq4gn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A 92% match is not finished. You are told when it was left as it was.",
      id: "VqRy5pNpCm",
      description:
        "Compare matrix: what the feature “Spot a close match nobody edited” does in Hyperlocalise",
    }),
  },
  tagspace: {
    name: defineMessage({
      defaultMessage: "Spaces around tags",
      id: "kYzN6+45+L",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A missing space beside a link or bold word is caught.",
      id: "Kkd5dRBtZh",
      description: "Compare matrix: what the feature “Spaces around tags” does in Hyperlocalise",
    }),
  },
  stray: {
    name: defineMessage({
      defaultMessage: "Stray text from AI",
      id: "Ta1T2M41sv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Letters of another script, or notes that a model left behind, are flagged.",
      id: "kFowHQFlO3",
      description: "Compare matrix: what the feature “Stray text from AI” does in Hyperlocalise",
    }),
  },
  names: {
    name: defineMessage({
      defaultMessage: "Your names are not spelling mistakes",
      id: "jaPPfpSggc",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Add a product or a person to a dictionary once, for each language.",
      id: "/GvF0hLzrK",
      description:
        "Compare matrix: what the feature “Your names are not spelling mistakes” does in Hyperlocalise",
    }),
  },
  scorecard: {
    name: defineMessage({
      defaultMessage: "Score the quality with a scorecard",
      id: "94l/nx78Nn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Count mistakes by kind and weight, and follow the score over time.",
      id: "/UiRWwPZwA",
      description:
        "Compare matrix: what the feature “Score the quality with a scorecard” does in Hyperlocalise",
    }),
  },
  sample: {
    name: defineMessage({
      defaultMessage: "Check a random sample",
      id: "k9QDuMdPH1",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Have part of a finished job checked, when there is no time for all of it.",
      id: "ogv/vW8zo/",
      description: "Compare matrix: what the feature “Check a random sample” does in Hyperlocalise",
    }),
  },
  canvas: {
    name: defineMessage({
      defaultMessage: "Draw your own workflow",
      id: "RpvJhli6Iv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Put the steps on a canvas: translate, check, ask a person, decide and deliver.",
      id: "y2hAXIFmuk",
      description:
        "Compare matrix: what the feature “Draw your own workflow” does in Hyperlocalise",
    }),
  },
  paths: {
    name: defineMessage({
      defaultMessage: "Different content takes a different path",
      id: "/GWfX++ZrP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Send legal text to a lawyer, and let small changes go straight through.",
      id: "btFvG8mqHP",
      description:
        "Compare matrix: what the feature “Different content takes a different path” does in Hyperlocalise",
    }),
  },
  aijudge: {
    name: defineMessage({
      defaultMessage: "AI decides which path to take",
      id: "cOE3YSmeQn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Describe the choice in words, and the workflow follows it.",
      id: "m4SxdlUali",
      description:
        "Compare matrix: what the feature “AI decides which path to take” does in Hyperlocalise",
    }),
  },
  timer: {
    name: defineMessage({
      defaultMessage: "Run work on a schedule",
      id: "Q/uMhnYvUT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Every morning, every Friday, or when something happens.",
      id: "ECyhLdw/Od",
      description:
        "Compare matrix: what the feature “Run work on a schedule” does in Hyperlocalise",
    }),
  },
  recover: {
    name: defineMessage({
      defaultMessage: "Pick up a failed workflow where it stopped",
      id: "VAwFQxFxvl",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "See the step that failed, and run only the rest.",
      id: "BRLjePW2NE",
      description:
        "Compare matrix: what the feature “Pick up a failed workflow where it stopped” does in Hyperlocalise",
    }),
  },
  skills: {
    name: defineMessage({
      defaultMessage: "Ready-made skills for coding agents",
      id: "D0FP29G8zn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Your coding agent learns how to localise an app, step by step.",
      id: "WF8l5a+umg",
      description:
        "Compare matrix: what the feature “Ready-made skills for coding agents” does in Hyperlocalise",
    }),
  },
  teams: {
    name: defineMessage({
      defaultMessage: "Teams that see only their own projects",
      id: "pl1zwZLazT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A market, a client or a product can each have its own space.",
      id: "AX6xi+ttbN",
      description:
        "Compare matrix: what the feature “Teams that see only their own projects” does in Hyperlocalise",
    }),
  },
  agency: {
    name: defineMessage({
      defaultMessage: "Work with your agencies",
      id: "bl6CNo9vdE",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "An agency gets its own team, and its lead hands work to its freelancers.",
      id: "Ueto7fGQlH",
      description:
        "Compare matrix: what the feature “Work with your agencies” does in Hyperlocalise",
    }),
  },
  directory: {
    name: defineMessage({
      defaultMessage: "People come and go with your directory",
      id: "zj/lph/ohD",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Someone who leaves the company loses access by themselves, through SCIM. On the Enterprise plan.",
      id: "iCQlI3SKNr",
      description:
        "Compare matrix: what the feature “People come and go with your directory” does in Hyperlocalise",
    }),
  },
  log: {
    name: defineMessage({
      defaultMessage: "Activity log",
      id: "ClwxBZ4QPp",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Who did what, and when, across the workspace.",
      id: "qIAnKiX64X",
      description: "Compare matrix: what the feature “Activity log” does in Hyperlocalise",
    }),
  },
  aioff: {
    name: defineMessage({
      defaultMessage: "Turn AI off",
      id: "RkzzNelKv2",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "For one project or the whole workspace, when a contract says so.",
      id: "HAlfXcGatC",
      description: "Compare matrix: what the feature “Turn AI off” does in Hyperlocalise",
    }),
  },
  notify: {
    name: defineMessage({
      defaultMessage: "Choose what you hear about",
      id: "l6TqNkiFdo",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "By kind and by project: in the app, by email or once a day.",
      id: "780k6h/j29",
      description:
        "Compare matrix: what the feature “Choose what you hear about” does in Hyperlocalise",
    }),
  },
  slackdm: {
    name: defineMessage({
      defaultMessage: "Your notifications in Slack",
      id: "oOxns/iYDB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "As direct messages, for the kinds you choose.",
      id: "JMHRWwxx9v",
      description:
        "Compare matrix: what the feature “Your notifications in Slack” does in Hyperlocalise",
    }),
  },
  version: {
    name: defineMessage({
      defaultMessage: "Translate only what changed",
      id: "OwxlVxE2tO",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Upload a new version, and only new or changed text goes to work. The rest stays approved.",
      id: "ZrRet7CanH",
      description:
        "Compare matrix: what the feature “Translate only what changed” does in Hyperlocalise",
    }),
  },
  importrules: {
    name: defineMessage({
      defaultMessage: "Choose what to import",
      id: "JwBqTQ0ml4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Leave out keys, tags, sheets or columns that nobody should translate.",
      id: "VfFMkdMTPP",
      description: "Compare matrix: what the feature “Choose what to import” does in Hyperlocalise",
    }),
  },
  segmentation: {
    name: defineMessage({
      defaultMessage: "Split paragraphs into sentences",
      id: "VDDafMXoFT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "So that the memory finds more matches.",
      id: "ZTV/Ia3QBW",
      description:
        "Compare matrix: what the feature “Split paragraphs into sentences” does in Hyperlocalise",
    }),
  },
  ownplaceholders: {
    name: defineMessage({
      defaultMessage: "Your own placeholder patterns",
      id: "06AUWEp7Gs",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Tell us how your variables look, and they are protected everywhere.",
      id: "kfEPwgEMLN",
      description:
        "Compare matrix: what the feature “Your own placeholder patterns” does in Hyperlocalise",
    }),
  },
  sourcereview: {
    name: defineMessage({
      defaultMessage: "Check the source before it is translated",
      id: "cavR4pKUKO",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Fix a mistake once in English, not in thirty languages.",
      id: "aPlUvh+Yz9",
      description:
        "Compare matrix: what the feature “Check the source before it is translated” does in Hyperlocalise",
    }),
  },
  sourceedit: {
    name: defineMessage({
      defaultMessage: "Edit the source in the app",
      id: "scqDqwxPtN",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Correct a typo, and decide whether the translations stay.",
      id: "nyvBz25KBb",
      description:
        "Compare matrix: what the feature “Edit the source in the app” does in Hyperlocalise",
    }),
  },
  pdf: {
    name: defineMessage({
      defaultMessage: "Read scanned PDFs",
      id: "tYLedLvpdE",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The text is read from the picture of the page.",
      id: "NLyIMFZQ9X",
      description: "Compare matrix: what the feature “Read scanned PDFs” does in Hyperlocalise",
    }),
  },
  bilingual: {
    name: defineMessage({
      defaultMessage: "Files from Trados and memoQ",
      id: "uT0tdEVWqL",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Single files keep each segment’s status and lock, both ways. Packages can’t be opened yet.",
      id: "Nm2yID1pw0",
      description:
        "Compare matrix: what the feature “Files from Trados and memoQ” does in Hyperlocalise",
    }),
  },
  drive: {
    name: defineMessage({
      defaultMessage: "Google Drive",
      id: "4LAt3wBLIL",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Bring files in, and save the translations back.",
      id: "pK9XYK1J0P",
      description: "Compare matrix: what the feature “Google Drive” does in Hyperlocalise",
    }),
  },
  pivot: {
    name: defineMessage({
      defaultMessage: "Translate through another language first",
      id: "upvCjSDPq2",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Approved English can become the source for the next languages.",
      id: "jYs7+CQpYl",
      description:
        "Compare matrix: what the feature “Translate through another language first” does in Hyperlocalise",
    }),
  },
  jobtemplate: {
    name: defineMessage({
      defaultMessage: "Save your steps as a template",
      id: "vOOupPUoj7",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Translate, edit, proofread: who does each step, and by when.",
      id: "X7E/6g74Es",
      description:
        "Compare matrix: what the feature “Save your steps as a template” does in Hyperlocalise",
    }),
  },
  projecttemplate: {
    name: defineMessage({
      defaultMessage: "Start a project from a template",
      id: "fHcZEpSsZS",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Languages, people, memory and checks are ready from the first minute.",
      id: "KKjx9mdyux",
      description:
        "Compare matrix: what the feature “Start a project from a template” does in Hyperlocalise",
    }),
  },
  autoassign: {
    name: defineMessage({
      defaultMessage: "Work finds the right person",
      id: "vENKL1iqtl",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Jobs go to whoever has the least to do, and skip people who are away.",
      id: "RGUFw5tbOA",
      description:
        "Compare matrix: what the feature “Work finds the right person” does in Hyperlocalise",
    }),
  },
  away: {
    name: defineMessage({
      defaultMessage: "Say when you are away",
      id: "U7hOlmu4TJ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Managers see it before they plan, and automatic assignment follows it.",
      id: "bJODQIjOMN",
      description: "Compare matrix: what the feature “Say when you are away” does in Hyperlocalise",
    }),
  },
  claim: {
    name: defineMessage({
      defaultMessage: "First come, first served",
      id: "TNp4WvWvSI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Offer a job to a group, and one person takes it.",
      id: "dyyvZcsyP8",
      description:
        "Compare matrix: what the feature “First come, first served” does in Hyperlocalise",
    }),
  },
  accept: {
    name: defineMessage({
      defaultMessage: "Accept or decline a job",
      id: "QiU5A9oa/x",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The manager knows right away, and not on the day it is due.",
      id: "Q9eYv7n1g1",
      description:
        "Compare matrix: what the feature “Accept or decline a job” does in Hyperlocalise",
    }),
  },
  share: {
    name: defineMessage({
      defaultMessage: "Share one large file",
      id: "IQtQtNOZeX",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Split it by words between several people.",
      id: "12JVnOFjaB",
      description: "Compare matrix: what the feature “Share one large file” does in Hyperlocalise",
    }),
  },
  urgent: {
    name: defineMessage({
      defaultMessage: "Mark what has to go first",
      id: "EFxdDMOiOg",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "An urgent job or file moves to the top of everyone’s list.",
      id: "NupXmaN6Bz",
      description:
        "Compare matrix: what the feature “Mark what has to go first” does in Hyperlocalise",
    }),
  },
  reference: {
    name: defineMessage({
      defaultMessage: "Reference files beside the strings",
      id: "o4i4Q4M/7D",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Attach a brief, read it in the editor, and see who opened it.",
      id: "g5EawFNeIP",
      description:
        "Compare matrix: what the feature “Reference files beside the strings” does in Hyperlocalise",
    }),
  },
  sendback: {
    name: defineMessage({
      defaultMessage: "Send work back",
      id: "E9kD/9ypNP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A reviewer returns a string, and the translator’s job opens again.",
      id: "0re9ASPQD3",
      description: "Compare matrix: what the feature “Send work back” does in Hyperlocalise",
    }),
  },
  undojob: {
    name: defineMessage({
      defaultMessage: "Undo a whole AI job",
      id: "uV0uGPNcfm",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Take back everything that one job translated, in one language or all.",
      id: "EgMuF50unA",
      description: "Compare matrix: what the feature “Undo a whole AI job” does in Hyperlocalise",
    }),
  },
  progress: {
    name: defineMessage({
      defaultMessage: "See how far everything is",
      id: "wH+241LZyV",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "What is done, what is late and what needs you, for each language.",
      id: "9CdRT5dG2H",
      description:
        "Compare matrix: what the feature “See how far everything is” does in Hyperlocalise",
    }),
  },
  ownfields: {
    name: defineMessage({
      defaultMessage: "Fields of your own",
      id: "br32VWGMqO",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Add a client, a cost centre or a PO number to projects and jobs, and filter by it.",
      id: "PFnblsVB7Q",
      description: "Compare matrix: what the feature “Fields of your own” does in Hyperlocalise",
    }),
  },
  examples: {
    name: defineMessage({
      defaultMessage: "AI learns from your approved translations",
      id: "ev2oUCtGXP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "It sees how you translated similar text before. No model is trained on your data.",
      id: "lmyM/t0cvN",
      description:
        "Compare matrix: what the feature “AI learns from your approved translations” does in Hyperlocalise",
    }),
  },
  permodel: {
    name: defineMessage({
      defaultMessage: "A different model for each language",
      id: "Vi9kWbA7rJ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Use what works best for Japanese in Japanese, in the same job.",
      id: "Ul+Rttw6au",
      description:
        "Compare matrix: what the feature “A different model for each language” does in Hyperlocalise",
    }),
  },
  why: {
    name: defineMessage({
      defaultMessage: "See why AI chose those words",
      id: "KfgmVdmmt1",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The terms, the matches and the context that it used, for each string.",
      id: "m5XOh9ohXa",
      description:
        "Compare matrix: what the feature “See why AI chose those words” does in Hyperlocalise",
    }),
  },
  numbers: {
    name: defineMessage({
      defaultMessage: "Matches that differ only in a number",
      id: "q7GL72X/IE",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "“3 days” fills “5 days”, with the right number.",
      id: "CS47ML3Imx",
      description:
        "Compare matrix: what the feature “Matches that differ only in a number” does in Hyperlocalise",
    }),
  },
  guide: {
    name: defineMessage({
      defaultMessage: "A guideline that AI follows",
      id: "6LRcqrWNX8",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Upload your style guide, write it in the app or link a Notion page. AI keeps to it, and people read it beside the string.",
      id: "nlEljCga+l",
      description:
        "Compare matrix: what the feature “A guideline that AI follows” does in Hyperlocalise",
    }),
  },
  termstatus: {
    name: defineMessage({
      defaultMessage: "Preferred and forbidden terms",
      id: "qjHiSsyzcp",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Say which word to use and which one never to use. QA checks both.",
      id: "PXQL7q0k+j",
      description:
        "Compare matrix: what the feature “Preferred and forbidden terms” does in Hyperlocalise",
    }),
  },
  termfind: {
    name: defineMessage({
      defaultMessage: "Find terms in your files",
      id: "q821DDEcQk",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "AI suggests the words that belong in your glossary.",
      id: "wba71nwLKc",
      description:
        "Compare matrix: what the feature “Find terms in your files” does in Hyperlocalise",
    }),
  },
  termpropose: {
    name: defineMessage({
      defaultMessage: "Translators propose terms",
      id: "IbUraQgU2S",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A manager approves them before they count.",
      id: "L66qvbF32b",
      description:
        "Compare matrix: what the feature “Translators propose terms” does in Hyperlocalise",
    }),
  },
  termedit: {
    name: defineMessage({
      defaultMessage: "Change a term while you translate",
      id: "LRWAc8CQBO",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No need to leave the string to correct the glossary.",
      id: "ZqxtMjR32l",
      description:
        "Compare matrix: what the feature “Change a term while you translate” does in Hyperlocalise",
    }),
  },
  termpicture: {
    name: defineMessage({
      defaultMessage: "A picture for a term",
      id: "RMxSXKJwGf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Some words are easier to see than to define.",
      id: "N9kh2QpwUE",
      description: "Compare matrix: what the feature “A picture for a term” does in Hyperlocalise",
    }),
  },
  termhistory: {
    name: defineMessage({
      defaultMessage: "See who changed a term, and undo it",
      id: "qdfmIYPDir",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Every change is kept, with its author.",
      id: "srx8Izdum2",
      description:
        "Compare matrix: what the feature “See who changed a term, and undo it” does in Hyperlocalise",
    }),
  },
  termout: {
    name: defineMessage({
      defaultMessage: "Take your glossary with you",
      id: "wqfNX+oBEx",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Export it as TBX, CSV or Excel whenever you like.",
      id: "I6+ruXZ917",
      description:
        "Compare matrix: what the feature “Take your glossary with you” does in Hyperlocalise",
    }),
  },
  memoryroles: {
    name: defineMessage({
      defaultMessage: "Working, master and reference memories",
      id: "+AXiqLgs1M",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Trusted text reaches the master only after a review.",
      id: "ncjDiW551a",
      description:
        "Compare matrix: what the feature “Working, master and reference memories” does in Hyperlocalise",
    }),
  },
  penalty: {
    name: defineMessage({
      defaultMessage: "Trust one memory less",
      id: "RAxnQD8f4/",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Lower the score of an old or borrowed memory.",
      id: "pS6XwkEg5o",
      description: "Compare matrix: what the feature “Trust one memory less” does in Hyperlocalise",
    }),
  },
  memoryreplace: {
    name: defineMessage({
      defaultMessage: "Find and replace in a memory",
      id: "5Ig010CFd1",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "When a product gets a new name, change it in the memory too.",
      id: "qR9ckoSdrc",
      description:
        "Compare matrix: what the feature “Find and replace in a memory” does in Hyperlocalise",
    }),
  },
  align: {
    name: defineMessage({
      defaultMessage: "Make a memory from old files",
      id: "tKn+Q4z9wl",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Give us an original and its translation, and the sentences are paired.",
      id: "zRm+kbkMET",
      description:
        "Compare matrix: what the feature “Make a memory from old files” does in Hyperlocalise",
    }),
  },
  related: {
    name: defineMessage({
      defaultMessage: "Matches from a related language",
      id: "N8WSvnkN6B",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No match in Austrian German? The one from German is offered.",
      id: "byCaX6mt3p",
      description:
        "Compare matrix: what the feature “Matches from a related language” does in Hyperlocalise",
    }),
  },
  subtitles: {
    name: defineMessage({
      defaultMessage: "Subtitles for every market",
      id: "h2NVsVtMhn",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Made from the speech, translated, and edited on the time line.",
      id: "GYohQgC5II",
      description:
        "Compare matrix: what the feature “Subtitles for every market” does in Hyperlocalise",
    }),
  },
  brandvoice: {
    name: defineMessage({
      defaultMessage: "Your brand’s own voice, in every language",
      id: "V3jXjvNjW6",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Clone a voice once, and use it for voice-overs.",
      id: "BCVrd+Kyb5",
      description:
        "Compare matrix: what the feature “Your brand’s own voice, in every language” does in Hyperlocalise",
    }),
  },
  fits: {
    name: defineMessage({
      defaultMessage: "See which words don’t fit the picture",
      id: "sPAFW8gCkD",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Text that runs over is numbered on the picture and in the list.",
      id: "IY7UjA3Dke",
      description:
        "Compare matrix: what the feature “See which words don’t fit the picture” does in Hyperlocalise",
    }),
  },
  gitlab: {
    name: defineMessage({
      defaultMessage: "GitLab sync",
      id: "+LXtY47tho",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The same as GitHub, with merge requests.",
      id: "t2HGQvl2PW",
      description: "Compare matrix: what the feature “GitLab sync” does in Hyperlocalise",
    }),
  },
  bitbucket: {
    name: defineMessage({
      defaultMessage: "Bitbucket sync",
      id: "WwzXae2HLC",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The same as GitHub, with pull requests.",
      id: "egL67aVmZN",
      description: "Compare matrix: what the feature “Bitbucket sync” does in Hyperlocalise",
    }),
  },
  contentful: {
    name: defineMessage({
      defaultMessage: "Contentful",
      id: "HUHwcCTIXq",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A published entry gets a translated draft.",
      id: "tXnsf9KCrE",
      description: "Compare matrix: what the feature “Contentful” does in Hyperlocalise",
    }),
  },
  webflow: {
    name: defineMessage({
      defaultMessage: "Webflow",
      id: "k/XXxYNNlI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Text that someone wrote in Webflow by hand is left alone.",
      id: "VKmDxvCceG",
      description: "Compare matrix: what the feature “Webflow” does in Hyperlocalise",
    }),
  },
  wordpress: {
    name: defineMessage({
      defaultMessage: "WordPress",
      id: "3KRJRPDnS9",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Translate posts and pages with our plugin.",
      id: "leepTuP5tw",
      description: "Compare matrix: what the feature “WordPress” does in Hyperlocalise",
    }),
  },
  storyblok: {
    name: defineMessage({
      defaultMessage: "Storyblok",
      id: "qycPDrRUum",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Keep a folder of stories in step with a project.",
      id: "Rm7kFRbfev",
      description: "Compare matrix: what the feature “Storyblok” does in Hyperlocalise",
    }),
  },
  sanity: {
    name: defineMessage({
      defaultMessage: "Sanity",
      id: "O+y1jDzHlu",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Each translation is a linked draft, and there is a Studio plugin.",
      id: "xf+7bQuMmG",
      description: "Compare matrix: what the feature “Sanity” does in Hyperlocalise",
    }),
  },
  zendesk: {
    name: defineMessage({
      defaultMessage: "Zendesk help center",
      id: "fOw+CXku4W",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Articles come in, and approved text goes back as a draft.",
      id: "bTeiX0g3Pv",
      description: "Compare matrix: what the feature “Zendesk help center” does in Hyperlocalise",
    }),
  },
  intercom: {
    name: defineMessage({
      defaultMessage: "Intercom articles",
      id: "Nij1x7IL1W",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Only what changed is translated again.",
      id: "tLRJ6zMpH3",
      description: "Compare matrix: what the feature “Intercom articles” does in Hyperlocalise",
    }),
  },
  notion: {
    name: defineMessage({
      defaultMessage: "Notion pages and databases",
      id: "qoL7mOyTid",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Each translation gets a page of its own, with its links.",
      id: "/uapn+IQJe",
      description:
        "Compare matrix: what the feature “Notion pages and databases” does in Hyperlocalise",
    }),
  },
  hubspot: {
    name: defineMessage({
      defaultMessage: "HubSpot emails",
      id: "hnv9YXVuSs",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A copy that a teammate changed in HubSpot is left alone.",
      id: "jPGP3xFIVC",
      description: "Compare matrix: what the feature “HubSpot emails” does in Hyperlocalise",
    }),
  },
  braze: {
    name: defineMessage({
      defaultMessage: "Braze",
      id: "zTVsReb4OD",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Emails, Content Blocks, campaigns and Canvases.",
      id: "zn0aL47I0y",
      description: "Compare matrix: what the feature “Braze” does in Hyperlocalise",
    }),
  },
  iterable: {
    name: defineMessage({
      defaultMessage: "Iterable",
      id: "B1jyqcMeRe",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Emails, push, in-app and text messages.",
      id: "VyoSficLrx",
      description: "Compare matrix: what the feature “Iterable” does in Hyperlocalise",
    }),
  },
  customerio: {
    name: defineMessage({
      defaultMessage: "Customer.io",
      id: "0RE9y+y1LT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Campaigns, newsletters, push and text messages.",
      id: "AFdOuv2W6O",
      description: "Compare matrix: what the feature “Customer.io” does in Hyperlocalise",
    }),
  },
  mailchimp: {
    name: defineMessage({
      defaultMessage: "Mailchimp",
      id: "KCsBurjYau",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Campaigns and templates, pushed back as drafts.",
      id: "ACfH7ifpiu",
      description: "Compare matrix: what the feature “Mailchimp” does in Hyperlocalise",
    }),
  },
  canva: {
    name: defineMessage({
      defaultMessage: "Canva",
      id: "hVRu51E4fi",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Send a design, and put the translations back in it.",
      id: "oy2jZzdZ2K",
      description: "Compare matrix: what the feature “Canva” does in Hyperlocalise",
    }),
  },
  figmavars: {
    name: defineMessage({
      defaultMessage: "Check a design before it is translated",
      id: "ciWjGhReQR",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Fill a Figma page with long test text, and see what breaks.",
      id: "Mr9MC50IwO",
      description:
        "Compare matrix: what the feature “Check a design before it is translated” does in Hyperlocalise",
    }),
  },
  tracker: {
    name: defineMessage({
      defaultMessage: "Linear",
      id: "hzC9vN6ExK",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Send QA findings and questions to the tracker your team uses.",
      id: "GMCpISBraL",
      description: "Compare matrix: what the feature “Linear” does in Hyperlocalise",
    }),
  },
  ota: {
    name: defineMessage({
      defaultMessage: "Update texts without a new app release",
      id: "VyifO8Xypv",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Publish a release, see what it changes, and the app loads it. JavaScript today.",
      id: "hOv1tE3gID",
      description:
        "Compare matrix: what the feature “Update texts without a new app release” does in Hyperlocalise",
    }),
  },
  ownbucket: {
    name: defineMessage({
      defaultMessage: "Keep releases in your own storage",
      id: "wDZTetvmtg",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Publish to your own S3 bucket.",
      id: "RgWDLQI2F/",
      description:
        "Compare matrix: what the feature “Keep releases in your own storage” does in Hyperlocalise",
    }),
  },
  branches: {
    name: defineMessage({
      defaultMessage: "Branches",
      id: "UGHUoWY5z6",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Translate a feature on its own, and merge it when it ships.",
      id: "MQ21y5sdyR",
      description: "Compare matrix: what the feature “Branches” does in Hyperlocalise",
    }),
  },
  branchtree: {
    name: defineMessage({
      defaultMessage: "Keep a branch up to date",
      id: "nZbbXRCW/x",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Bring in what changed on main before you merge.",
      id: "SECHTyA2pl",
      description:
        "Compare matrix: what the feature “Keep a branch up to date” does in Hyperlocalise",
    }),
  },
  cli: {
    name: defineMessage({
      defaultMessage: "Command line",
      id: "ar9lv3w3tO",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Push sources and pull translations from your build.",
      id: "DjgqlHnOzF",
      description: "Compare matrix: what the feature “Command line” does in Hyperlocalise",
    }),
  },
  cicheck: {
    name: defineMessage({
      defaultMessage: "Stop a release when translations are missing",
      id: "pM2wwJvQvF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A check in your pull request says which ones.",
      id: "xL9ZZUvFIB",
      description:
        "Compare matrix: what the feature “Stop a release when translations are missing” does in Hyperlocalise",
    }),
  },
  localrun: {
    name: defineMessage({
      defaultMessage: "Translate on your own computer",
      id: "NkPxOSGkdF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Run the command line with your own key from an AI provider.",
      id: "xsSIPxeNoO",
      description:
        "Compare matrix: what the feature “Translate on your own computer” does in Hyperlocalise",
    }),
  },
  pseudo: {
    name: defineMessage({
      defaultMessage: "Test layouts before you translate",
      id: "tBSHecESkC",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Long, accented test text shows what will break.",
      id: "6Ds9mTU3X2",
      description:
        "Compare matrix: what the feature “Test layouts before you translate” does in Hyperlocalise",
    }),
  },
  approvedonly: {
    name: defineMessage({
      defaultMessage: "Deliver only what was reviewed",
      id: "nIVKGDm4+4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Unreviewed text stays out of every download, sync and release.",
      id: "+fglyche2+",
      description:
        "Compare matrix: what the feature “Deliver only what was reviewed” does in Hyperlocalise",
    }),
  },
  unity: {
    name: defineMessage({
      defaultMessage: "Unity plugin",
      id: "bhB6HpBldJ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Push and pull String Tables from the editor.",
      id: "+xqtzbIrsu",
      description: "Compare matrix: what the feature “Unity plugin” does in Hyperlocalise",
    }),
  },
  quote: {
    name: defineMessage({
      defaultMessage: "A quote before work starts",
      id: "5iXIa62FCz",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Price a job from your rates and memory matches, and send it as Excel or PDF.",
      id: "JtH0b4hTXc",
      description:
        "Compare matrix: what the feature “A quote before work starts” does in Hyperlocalise",
    }),
  },
  rates: {
    name: defineMessage({
      defaultMessage: "Rates for each person and match",
      id: "38GPO/1nJZ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Pay less for a 95% match than for a new word.",
      id: "oQWRzSoUlq",
      description:
        "Compare matrix: what the feature “Rates for each person and match” does in Hyperlocalise",
    }),
  },
  time: {
    name: defineMessage({
      defaultMessage: "Time spent",
      id: "IwjbksHZoy",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "People log their hours on a job, for work that isn’t paid by the word.",
      id: "GNRU0exQdZ",
      description: "Compare matrix: what the feature “Time spent” does in Hyperlocalise",
    }),
  },
  ontime: {
    name: defineMessage({
      defaultMessage: "What was on time, and what was late",
      id: "yg+MB/c9IL",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "For each person, language and job.",
      id: "0S51A/pPSz",
      description:
        "Compare matrix: what the feature “What was on time, and what was late” does in Hyperlocalise",
    }),
  },
  mailreport: {
    name: defineMessage({
      defaultMessage: "Reports by email",
      id: "0pKXDXpmGN",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The numbers arrive every week or month, without opening the app.",
      id: "cDYnEzl6rh",
      description: "Compare matrix: what the feature “Reports by email” does in Hyperlocalise",
    }),
  },
  addlang: {
    name: defineMessage({
      defaultMessage: "Add a language to a running project",
      id: "MWWr+rH10x",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The finished languages stay as they are, and the new one gets everything.",
      id: "D0zq8ydYRY",
      description:
        "Compare matrix: what the feature “Add a language to a running project” does in Hyperlocalise",
    }),
  },
  managernote: {
    name: defineMessage({
      defaultMessage: "A note that only managers see",
      id: "mJsp5F4XQm",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Keep a remark about a job away from the people who do it.",
      id: "FRBN5/5alg",
      description:
        "Compare matrix: what the feature “A note that only managers see” does in Hyperlocalise",
    }),
  },
  follow: {
    name: defineMessage({
      defaultMessage: "Follow a conversation without writing in it",
      id: "ipy/Vaw8Rf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "You hear about each reply, and when it is settled.",
      id: "8bkIfAKxxI",
      description:
        "Compare matrix: what the feature “Follow a conversation without writing in it” does in Hyperlocalise",
    }),
  },
  commentpicture: {
    name: defineMessage({
      defaultMessage: "A picture in a comment",
      id: "rjrLJVfcoi",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Paste what you see instead of describing it.",
      id: "BehSNMYRDP",
      description:
        "Compare matrix: what the feature “A picture in a comment” does in Hyperlocalise",
    }),
  },
  termnote: {
    name: defineMessage({
      defaultMessage: "Read a term’s note beside the string",
      id: "gDxdQNsY9B",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The definition and the note are there while you translate.",
      id: "e2qcKscYkE",
      description:
        "Compare matrix: what the feature “Read a term’s note beside the string” does in Hyperlocalise",
    }),
  },
  mailwords: {
    name: defineMessage({
      defaultMessage: "Write your own notification emails",
      id: "XpaMASkUjY",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "In your company’s words, with the word count and the due date in them.",
      id: "kaKT7nOyvW",
      description:
        "Compare matrix: what the feature “Write your own notification emails” does in Hyperlocalise",
    }),
  },
  alttext: {
    name: defineMessage({
      defaultMessage: "Picture descriptions in Word and PowerPoint",
      id: "rQPkC85k4X",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The words that screen readers say are translated too.",
      id: "kLaXkKSnzr",
      description:
        "Compare matrix: what the feature “Picture descriptions in Word and PowerPoint” does in Hyperlocalise",
    }),
  },
  customroles: {
    name: defineMessage({
      defaultMessage: "Roles of your own",
      id: "/QxVI5bSwF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Our roles are fixed. You can choose who has which one, but not change what it may do.",
      id: "LJgZHWIPt2",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Roles of your own”",
    }),
  },
  network: {
    name: defineMessage({
      defaultMessage: "Access only from your company’s network",
      id: "2xxQF7vFkR",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "There is no list of allowed addresses.",
      id: "pCo7GsadGc",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Access only from your company’s network”",
    }),
  },
  twofactor: {
    name: defineMessage({
      defaultMessage: "A second sign-in step for everyone",
      id: "A0H8OD7574",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Only through your company’s own sign-in service.",
      id: "tM/Ck8D79T",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A second sign-in step for everyone”",
    }),
  },
  volunteers: {
    name: defineMessage({
      defaultMessage: "Volunteers translate and vote",
      id: "WfLmnSZVhV",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Invite people as members. There is no open community where anyone can join and vote.",
      id: "9O52OKF2Rw",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Volunteers translate and vote”",
    }),
  },
  indesign: {
    name: defineMessage({
      defaultMessage: "InDesign files",
      id: "woBz514Z6m",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We don’t read .idml files yet.",
      id: "b+6buVA4Ik",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “InDesign files”",
    }),
  },
  manuals: {
    name: defineMessage({
      defaultMessage: "Technical manuals in DITA or FrameMaker",
      id: "Iilm4monvW",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We don’t read these formats yet.",
      id: "PYsReYhWWo",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Technical manuals in DITA or FrameMaker”",
    }),
  },
  speakernotes: {
    name: defineMessage({
      defaultMessage: "Speaker notes and charts in PowerPoint",
      id: "brDa8ov45X",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The slides are translated. Notes, charts and diagrams stay in the source language.",
      id: "+I6rSy9Ybf",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Speaker notes and charts in PowerPoint”",
    }),
  },
  ownstatus: {
    name: defineMessage({
      defaultMessage: "Translation statuses of your own",
      id: "u/CQlH10+R",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The statuses are fixed. Labels can carry the rest.",
      id: "Y3833FZ1rl",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Translation statuses of your own”",
    }),
  },
  trash: {
    name: defineMessage({
      defaultMessage: "Get a deleted project back",
      id: "FB+aKcMBfN",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A project can be archived and restored. Once deleted, it is gone.",
      id: "Af7N8I5b+i",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Get a deleted project back”",
    }),
  },
  autoengine: {
    name: defineMessage({
      defaultMessage: "The best engine is chosen for you",
      id: "NIbtTE8wfd",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "You compare two models on your own work and choose one for each language. Nothing changes by itself.",
      id: "WEK9+LKREl",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “The best engine is chosen for you”",
    }),
  },
  training: {
    name: defineMessage({
      defaultMessage: "Train an engine on your translations",
      id: "ohxOp795OF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "AI sees your similar approved translations while it works. We don’t train a model of your own.",
      id: "53YAXLIZqB",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Train an engine on your translations”",
    }),
  },
  variants: {
    name: defineMessage({
      defaultMessage: "Several translations for one string",
      id: "QJdYax9DJR",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Two wordings can live on two branches. One string can’t hold several options to choose from.",
      id: "lsxApEU/xx",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Several translations for one string”",
    }),
  },
  autocorrect: {
    name: defineMessage({
      defaultMessage: "Corrections while you type",
      id: "9EGb3DelHf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Quotes, capitals and common typos are not corrected by themselves.",
      id: "ZnoinGzFrh",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Corrections while you type”",
    }),
  },
  window: {
    name: defineMessage({
      defaultMessage: "A panel in its own window",
      id: "CVnX6WPv4N",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Panels can be moved and resized, but only inside the browser window.",
      id: "AiVCmcVm5U",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A panel in its own window”",
    }),
  },
  everywhere: {
    name: defineMessage({
      defaultMessage: "Find a text in every project at once",
      id: "sTRUOMm9pB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The command menu finds names everywhere. The words of strings are searched one project at a time.",
      id: "LvSzeT9Hhc",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Find a text in every project at once”",
    }),
  },
  sortmatch: {
    name: defineMessage({
      defaultMessage: "Sort by how close the memory match was",
      id: "8xpY/gciUY",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "You can filter by it, but not sort by it.",
      id: "5BJSKiNE3d",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Sort by how close the memory match was”",
    }),
  },
  wordforms: {
    name: defineMessage({
      defaultMessage: "Terms in all their forms",
      id: "lFGJSTlV91",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "English endings in -s and -ing are recognised. Languages with many endings are not covered yet.",
      id: "UNIMNp6O1b",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Terms in all their forms”",
    }),
  },
  websiteproxy: {
    name: defineMessage({
      defaultMessage: "Translate a website without touching its code",
      id: "q9n4/W0+rI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "There is no proxy or script that translates a site on the fly.",
      id: "3akJyrYqBu",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Translate a website without touching its code”",
    }),
  },
  capture: {
    name: defineMessage({
      defaultMessage: "A browser extension that takes screenshots",
      id: "iup8Bib1dT",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The command line and the API send them. There is no extension.",
      id: "f8No2I2NnO",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A browser extension that takes screenshots”",
    }),
  },
  subtitlespeed: {
    name: defineMessage({
      defaultMessage: "Check how fast a subtitle has to be read",
      id: "XP/ri9+FME",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "There is no check for the time on screen.",
      id: "Lxhq08qZtz",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Check how fast a subtitle has to be read”",
    }),
  },
  aem: {
    name: defineMessage({
      defaultMessage: "Adobe Experience Manager",
      id: "8Y0fnZyxO6",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector today. Files, webhooks and the API work.",
      id: "ISFkqx+DT0",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Adobe Experience Manager”",
    }),
  },
  drupal: {
    name: defineMessage({
      defaultMessage: "Drupal",
      id: "jf4O8uDvfB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector today.",
      id: "2LZfSjeGxM",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Drupal”",
    }),
  },
  salesforce: {
    name: defineMessage({
      defaultMessage: "Salesforce",
      id: "jDsTkGm2pL",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector today.",
      id: "u5kvVKF0wE",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Salesforce”",
    }),
  },
  shopify: {
    name: defineMessage({
      defaultMessage: "Shopify",
      id: "4giyjb3Wnd",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector today.",
      id: "hVq9DJ28lX",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Shopify”",
    }),
  },
  marketo: {
    name: defineMessage({
      defaultMessage: "Marketo",
      id: "ghJ+4TuptN",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "No connector today. HubSpot, Braze, Iterable, Customer.io and Mailchimp work.",
      id: "aod7b1ajeu",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Marketo”",
    }),
  },
  sharepoint: {
    name: defineMessage({
      defaultMessage: "SharePoint",
      id: "U1FPU8hLEt",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Google Drive works. SharePoint, OneDrive and Box don’t yet.",
      id: "4J4q1tjLxO",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “SharePoint”",
    }),
  },
  servicenow: {
    name: defineMessage({
      defaultMessage: "ServiceNow",
      id: "kt6HZd9fv0",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector today.",
      id: "0rQnwFYZaB",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “ServiceNow”",
    }),
  },
  s3: {
    name: defineMessage({
      defaultMessage: "Files from Amazon S3 or FTP",
      id: "7H0KrDldBf",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Releases can go to your own storage, but files don’t come in from it.",
      id: "lW59HMJeX3",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Files from Amazon S3 or FTP”",
    }),
  },
  azure: {
    name: defineMessage({
      defaultMessage: "Azure Repos",
      id: "RZ99UU4l54",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "GitHub, GitLab and Bitbucket work.",
      id: "jwRHRouZbT",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Azure Repos”",
    }),
  },
  jira: {
    name: defineMessage({
      defaultMessage: "Jira",
      id: "Gu+oGwAe7h",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "QA findings and questions can be sent there. Jira issues can’t be translated.",
      id: "YljE6GA+Oy",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Jira”",
    }),
  },
  sketch: {
    name: defineMessage({
      defaultMessage: "Sketch",
      id: "kiySdIJfr4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Figma and Canva work.",
      id: "XYr14tUS0z",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Sketch”",
    }),
  },
  zapier: {
    name: defineMessage({
      defaultMessage: "Zapier",
      id: "mNSopqMbl4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Webhooks, the API and a workflow step reach other apps.",
      id: "2QdtIXS3oe",
      description: "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Zapier”",
    }),
  },
  plugins: {
    name: defineMessage({
      defaultMessage: "A plugin inside InDesign",
      id: "vMvtj2dgf3",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Figma and Canva have one. InDesign, Illustrator and Photoshop don’t yet.",
      id: "W1ag5yNiLV",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A plugin inside InDesign”",
    }),
  },
  productdata: {
    name: defineMessage({
      defaultMessage: "Product data from Salsify",
      id: "80yJCGGKKq",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "No connector for product databases today.",
      id: "nssBHszIdf",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Product data from Salsify”",
    }),
  },
  trackerclose: {
    name: defineMessage({
      defaultMessage: "Close it in the tracker, and it closes here",
      id: "tXI8jiKG6G",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A finding stays open here until someone settles it.",
      id: "6+fQJxA/7M",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Close it in the tracker, and it closes here”",
    }),
  },
  trackerfields: {
    name: defineMessage({
      defaultMessage: "Choose who gets the tracker issue",
      id: "LWQFDp8nQP",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "You choose the team or the project. The assignee and the labels are set in the tracker.",
      id: "UcrETNqYqt",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Choose who gets the tracker issue”",
    }),
  },
  stores: {
    name: defineMessage({
      defaultMessage: "App Store and Google Play listings",
      id: "3srTfSkTFo",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The texts are translated as files. Nothing is sent to the stores.",
      id: "AIiyCe5i53",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “App Store and Google Play listings”",
    }),
  },
  websitevoice: {
    name: defineMessage({
      defaultMessage: "Visitors comment on your website",
      id: "w1CIReHPMr",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "They can’t suggest a better wording where they read it.",
      id: "3wz5AnHsgy",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Visitors comment on your website”",
    }),
  },
  websitelanguages: {
    name: defineMessage({
      defaultMessage: "Which languages your visitors use",
      id: "JmJVNDx1GQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "We estimate search demand in each market. We don’t measure the visitors of your site.",
      id: "8qfTgnh6v9",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Which languages your visitors use”",
    }),
  },
  websiteseo: {
    name: defineMessage({
      defaultMessage: "Translated page addresses and language tags",
      id: "r7gQADz5wB",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We find the keywords. Your website sets its own addresses and tags.",
      id: "+EDETKqhSJ",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Translated page addresses and language tags”",
    }),
  },
  featurebranch: {
    name: defineMessage({
      defaultMessage: "Translations return to the same feature branch",
      id: "RuiaNchxtV",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A sync sends its pull request to the one branch it is set to.",
      id: "x1D9a9yz4n",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Translations return to the same feature branch”",
    }),
  },
  unusedkeys: {
    name: defineMessage({
      defaultMessage: "Find strings that nobody uses",
      id: "e3gPFDoKKF",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "Strings that left the file are hidden and listed. Your code itself is not searched.",
      id: "Kc7EacVdQ9",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Find strings that nobody uses”",
    }),
  },
  filename: {
    name: defineMessage({
      defaultMessage: "The language in the file name",
      id: "+bOz4WHHQ7",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The command line and syncs name files. A single download keeps its name.",
      id: "SlZNfKnaOE",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “The language in the file name”",
    }),
  },
  publicstatus: {
    name: defineMessage({
      defaultMessage: "A progress page without an account",
      id: "GXL0jIDAbN",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "People need an account to see how far the work is.",
      id: "yiqSYY0yXv",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A progress page without an account”",
    }),
  },
  courses: {
    name: defineMessage({
      defaultMessage: "E-learning courses",
      id: "Hmi5n9FrN4",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "A course saved as XLIFF works. SCORM packages don’t.",
      id: "eqcRl3wHRd",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “E-learning courses”",
    }),
  },
  visio: {
    name: defineMessage({
      defaultMessage: "Visio drawings",
      id: "dJpxQwYcaG",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We don’t read .vsdx files yet.",
      id: "6al1DVFtI6",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Visio drawings”",
    }),
  },
  officelinks: {
    name: defineMessage({
      defaultMessage: "Links and embedded files in Office documents",
      id: "Nicx+sDgcC",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The address behind a link stays as it is.",
      id: "XsSlMae8Jj",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Links and embedded files in Office documents”",
    }),
  },
  hiddentext: {
    name: defineMessage({
      defaultMessage: "Leave out hidden or highlighted text in Word",
      id: "3fNwFr5u56",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "All the text of a document is brought in.",
      id: "rFxtT+0csj",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Leave out hidden or highlighted text in Word”",
    }),
  },
  excelcolor: {
    name: defineMessage({
      defaultMessage: "Translate only the Excel cells of one color",
      id: "Rgpzz0sSFi",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "You choose sheets and columns, but not colours.",
      id: "UCi3cJdyGy",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Translate only the Excel cells of one color”",
    }),
  },
  importforall: {
    name: defineMessage({
      defaultMessage: "One import setting for every new file",
      id: "VIl2It9c6Q",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "They are set for each file. Placeholder patterns can be set for the whole project.",
      id: "NB4hAzSFLQ",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “One import setting for every new file”",
    }),
  },
  duplicates: {
    name: defineMessage({
      defaultMessage: "A warning when new text already exists",
      id: "VqfweHZ5tc",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Repeated text is merged afterwards, in the editor.",
      id: "XI4x4oNAaL",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A warning when new text already exists”",
    }),
  },
  capacity: {
    name: defineMessage({
      defaultMessage: "How many words a person can do in a day",
      id: "BuJC7NlpL+",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Work goes to whoever has the least to do. There is no daily limit to set.",
      id: "6xl5EwdQtF",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “How many words a person can do in a day”",
    }),
  },
  messages: {
    name: defineMessage({
      defaultMessage: "Private messages",
      id: "GsLjBTMJtX",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "People talk in comments and questions, where the whole team can read them.",
      id: "jjuDxdR43S",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Private messages”",
    }),
  },
  orders: {
    name: defineMessage({
      defaultMessage: "Purchase orders",
      id: "tm7yXV+g0f",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We make quotes and cost reports, but no orders.",
      id: "b5gN9igWXy",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Purchase orders”",
    }),
  },
  font: {
    name: defineMessage({
      defaultMessage: "Choose the font of the editor",
      id: "HWJSZWC8wA",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "You choose the size. The font is ours.",
      id: "Vqbl1mcKSe",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Choose the font of the editor”",
    }),
  },
  highlight: {
    name: defineMessage({
      defaultMessage: "Mark text in your own colors",
      id: "wjUsuOMaLW",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "There is no marker pen.",
      id: "SfoOgSKT+o",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Mark text in your own colors”",
    }),
  },
  copysource: {
    name: defineMessage({
      defaultMessage: "Copy the source into every empty string",
      id: "MQPaxSqSuI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "One string at a time.",
      id: "B+ICjW6fDu",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Copy the source into every empty string”",
    }),
  },
  numberformat: {
    name: defineMessage({
      defaultMessage: "Numbers and dates in the local format",
      id: "sw/JvqwWu3",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "The numbers are carried over and checked, but 1,000.5 doesn’t become 1.000,5 by itself.",
      id: "lEW/JjDZ6T",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Numbers and dates in the local format”",
    }),
  },
  widthlimit: {
    name: defineMessage({
      defaultMessage: "Limit a text by its width",
      id: "l7PM9wQc4E",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The limit counts characters, not pixels.",
      id: "LV0ZI2U2rS",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Limit a text by its width”",
    }),
  },
  memoryscan: {
    name: defineMessage({
      defaultMessage: "Report what differs from the memory",
      id: "87cdze47LE",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "The editor shows it for the open string. A project scan doesn’t.",
      id: "IoRP2e8rIv",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Report what differs from the memory”",
    }),
  },
  termfields: {
    name: defineMessage({
      defaultMessage: "Every detail of a term, from the editor",
      id: "f9f1YUgn3u",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage:
        "You add the term, its translation and a definition there. The rest is in the glossary.",
      id: "I7G565sUC9",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Every detail of a term, from the editor”",
    }),
  },
  mergememories: {
    name: defineMessage({
      defaultMessage: "Merge two memories",
      id: "jyzhD3RjGk",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Export one and import it into the other.",
      id: "AzeGgALPTz",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Merge two memories”",
    }),
  },
  commentexport: {
    name: defineMessage({
      defaultMessage: "Comments in the downloaded file",
      id: "OHrafNx8Y7",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "They stay in Hyperlocalise.",
      id: "sdovYcfTZd",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Comments in the downloaded file”",
    }),
  },
  audiocontext: {
    name: defineMessage({
      defaultMessage: "A sound recording beside the string",
      id: "VImZUfhAwI",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Screenshots and screen recordings, but no sound files.",
      id: "Ws6ZemyVJT",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “A sound recording beside the string”",
    }),
  },
  ownreport: {
    name: defineMessage({
      defaultMessage: "Build a report of your own",
      id: "Fz9ltIkoaQ",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "Filter, group and save ours. You can’t make a new kind.",
      id: "NgBBhlxB75",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Build a report of your own”",
    }),
  },
  quotestatus: {
    name: defineMessage({
      defaultMessage: "Follow a quote until it is paid",
      id: "tbcsuwwfEr",
      description: "Compare matrix: name of a feature in the first column",
    }),
    description: defineMessage({
      defaultMessage: "We make the quote. Approved, invoiced and paid are kept elsewhere.",
      id: "QfEkMVXt9p",
      description:
        "Compare matrix: what Hyperlocalise does instead of, or as a part of, “Follow a quote until it is paid”",
    }),
  },
};
