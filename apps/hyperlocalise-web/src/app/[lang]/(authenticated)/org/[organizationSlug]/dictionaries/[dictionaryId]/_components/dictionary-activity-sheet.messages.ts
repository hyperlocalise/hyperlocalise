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

export const dictionaryActivityMessages = defineMessages({
  title: {
    defaultMessage: "Activity",
    id: "jDmR8TUjMc",
    description: "Title of a dictionary's activity panel",
  },
  description: {
    defaultMessage: "Changes to {name}",
    id: "z82EmBHHnv",
    description: "Subtitle of a dictionary's activity panel",
  },
  filterLabel: {
    defaultMessage: "Show",
    id: "dR4sQq/VnM",
    description: "Accessible label of the activity filter",
  },
  filterAll: {
    defaultMessage: "All",
    id: "dTVXmLKuhJ",
    description: "Activity filter: every change",
  },
  filterWords: {
    defaultMessage: "Words",
    id: "UOvkt1tMJq",
    description: "Activity filter: words added, removed or moved",
  },
  filterImports: {
    defaultMessage: "Imports",
    id: "9u73PP/CY9",
    description: "Activity filter: file imports",
  },
  filterSettings: {
    defaultMessage: "Settings",
    id: "dCX2b1RmtP",
    description: "Activity filter: name, status and project changes",
  },
  today: {
    defaultMessage: "Today",
    id: "WlQSlcygvM",
    description: "Activity day heading: today",
  },
  yesterday: {
    defaultMessage: "Yesterday",
    id: "2hNS0cIJia",
    description: "Activity day heading: yesterday",
  },
  yesterdayAt: {
    defaultMessage: "Yesterday at {time}",
    id: "M9wbM/Wyki",
    description: "When an activity happened yesterday",
  },
  wordsAdded: {
    defaultMessage: "<actor></actor> added <b>{words}</b> to {locale}",
    id: "RXkq7hZPYh",
    description: "Activity: someone added words to a locale",
  },
  wordsAddedMore: {
    defaultMessage:
      "<actor></actor> added <b>{words}</b> and {more, plural, one {# more word} other {# more words}} to {locale}",
    id: "mSg2wLOIrk",
    description: "Activity: someone added words to a locale; only some are named",
  },
  wordsRemoved: {
    defaultMessage: "<actor></actor> removed <b>{words}</b> from {locale}",
    id: "KL+YDUn98/",
    description: "Activity: someone removed words from a locale",
  },
  wordsRemovedMore: {
    defaultMessage:
      "<actor></actor> removed <b>{words}</b> and {more, plural, one {# more word} other {# more words}} from {locale}",
    id: "X7MpH6B5Rn",
    description: "Activity: someone removed words from a locale; only some are named",
  },
  wordsMoved: {
    defaultMessage:
      "<actor></actor> moved {count, plural, one {# word} other {# words}} to <b>{locale}</b>",
    id: "DF3tGMptSV",
    description: "Activity: someone moved words to another locale",
  },
  matchCaseOn: {
    defaultMessage: "<actor></actor> turned on Match case for <b>{word}</b> in {locale}",
    id: "bOTFqwedzE",
    description: "Activity: someone made a dictionary word case-sensitive",
  },
  matchCaseOff: {
    defaultMessage: "<actor></actor> turned off Match case for <b>{word}</b> in {locale}",
    id: "e90st/yrkm",
    description: "Activity: someone made a dictionary word match in any casing",
  },
  variantsUpdated: {
    defaultMessage: "<actor></actor> changed which regional variants share words",
    id: "hBSxKADvnI",
    description: "Activity: someone changed the dictionary's Regional variants setting",
  },
  imported: {
    defaultMessage: "<actor></actor> imported <b>{fileName}</b>",
    id: "qBrtM4nB8u",
    description: "Activity: someone imported a file",
  },
  importedWithoutFile: {
    defaultMessage: "<actor></actor> imported words into {locale}",
    id: "fRvxTy/9rv",
    description: "Activity: someone imported words, file name unknown",
  },
  importSummary: {
    defaultMessage: "<b>{added} added</b> · {locale}",
    id: "g4u2TYTwzH",
    description: "Summary under an import in the activity panel",
  },
  importSummarySkipped: {
    defaultMessage: "<b>{added} added</b> · {skipped} skipped · {locale}",
    id: "czNa15azcl",
    description: "Summary under an import that skipped lines, in the activity panel",
  },
  statusChanged: {
    defaultMessage: "<actor></actor> changed status from {from} to <b>{to}</b>",
    id: "lQFDfMYTQw",
    description: "Activity: someone changed the dictionary status",
  },
  updated: {
    defaultMessage: "<actor></actor> edited the name or description",
    id: "N888H3RDSQ",
    description: "Activity: someone edited the dictionary name or description",
  },
  attached: {
    defaultMessage: "<actor></actor> assigned it to <b>{project}</b>",
    id: "bX+beSPm5g",
    description: "Activity: someone assigned the dictionary to a project",
  },
  detached: {
    defaultMessage: "<actor></actor> removed it from <b>{project}</b>",
    id: "jrjrdqkNjY",
    description: "Activity: someone removed the dictionary from a project",
  },
  created: {
    defaultMessage: "<actor></actor> created this dictionary",
    id: "Z8saMgpfS3",
    description: "Activity: someone created the dictionary",
  },
  duplicated: {
    defaultMessage: "<actor></actor> created this dictionary as a copy",
    id: "fOHTeXaa8a",
    description: "Activity: someone created the dictionary by duplicating another",
  },
  aProject: {
    defaultMessage: "a project",
    id: "R0LdUALC2r",
    description: "Stands in for a project name the activity log no longer knows",
  },
  empty: {
    defaultMessage: "No changes yet.",
    id: "v55hxNwS8C",
    description: "Empty state of the activity panel",
  },
  loadFailed: {
    defaultMessage: "Could not load activity.",
    id: "aYDzjoLfWm",
    description: "Error when the activity panel can't load",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "GhaGBYBJyO",
    description: "Loads older activity",
  },
});
