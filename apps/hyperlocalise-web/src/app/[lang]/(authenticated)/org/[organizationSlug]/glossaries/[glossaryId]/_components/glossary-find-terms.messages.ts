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

export const glossaryFindTermsMessages = defineMessages({
  tab: {
    defaultMessage: "Find terms",
    id: "dVDZK9oXTp",
    description: "Glossary detail tab that searches the linked projects for new terms",
  },
  heading: {
    defaultMessage: "Terms found in your projects",
    id: "TrUJYrORiv",
    description: "Screen reader heading of the Find terms tab",
  },
  intro: {
    defaultMessage:
      "Words and phrases that come back often in the source text and are not in this glossary yet.",
    id: "M9DeQrgGun",
    description: "Text above the list of found terms",
  },
  introProposal: {
    defaultMessage:
      "Words and phrases that come back often in the source text and are not in this glossary yet. A glossary manager reviews the terms you add.",
    id: "BbnI3lJxlz",
    description: "Text above the list of found terms, for people whose terms need a review",
  },
  project: {
    defaultMessage: "Project",
    id: "3By1neh/ZJ",
    description: "Label of the filter that picks which project to search for terms",
  },
  allProjects: {
    defaultMessage: "All linked projects",
    id: "z5PZdn7cTS",
    description: "Filter choice: search every project that uses this glossary",
  },
  file: {
    defaultMessage: "File",
    id: "OqhbFJ8HbF",
    description: "Label of the filter that picks which file to search for terms",
  },
  allFiles: {
    defaultMessage: "All files",
    id: "eU1xU0KYUr",
    description: "Placeholder of the file filter when no file is picked",
  },
  clearFile: {
    defaultMessage: "Search all files",
    id: "pWAHJ1TTWL",
    description: "Button that clears the file filter",
  },
  noFiles: {
    defaultMessage: "No files match",
    id: "weGFMo5UiD",
    description: "Shown when typing in the file filter finds no file",
  },
  filesFailed: {
    defaultMessage: "Couldn't load files",
    id: "LfrWlxSuZ3",
    description: "Shown in the file filter when the list of files could not be loaded",
  },
  minimumUses: {
    defaultMessage: "Used at least",
    id: "zg7MJIPYFA",
    description: "Label of the filter for how often a term must appear in the text",
  },
  minimumUsesValue: {
    defaultMessage: "{count, plural, one {# time} other {# times}}",
    id: "F6ZhOQP7Yr",
    description: "Filter choice: how often a term must appear in the text",
  },
  maxWords: {
    defaultMessage: "Longest term",
    id: "625KfIFL6W",
    description: "Label of the filter for how many words a term may have",
  },
  maxWordsValue: {
    defaultMessage: "{count, plural, one {# word} other {# words}}",
    id: "2laaS/oW4x",
    description: "Filter choice: how many words a term may have",
  },
  refreshing: {
    defaultMessage: "Searching for terms",
    id: "YWBgfcwfAl",
    description: "Screen reader label of the spinner while the list of found terms is updated",
  },
  total: {
    defaultMessage: "{count, plural, one {# term found} other {# terms found}}",
    id: "aOtUfqkVnD",
    description: "How many terms the search found",
  },
  totalShown: {
    defaultMessage: "Top {shown, number} of {count, plural, one {# term} other {# terms}} found",
    id: "1aF+sE/DYh",
    description: "How many terms the search found, when only the best ones are listed",
  },
  truncatedTitle: {
    defaultMessage: "Only part of the text was searched",
    id: "/fppxJ02sj",
    description: "Title of the notice shown when the projects hold too much text for one search",
  },
  truncatedDescription: {
    defaultMessage:
      "These projects hold more text than one search can read. Pick a project or a file to search the rest.",
    id: "9o6ktaA6Z8",
    description: "Text of the notice shown when the projects hold too much text for one search",
  },
  columnTerm: {
    defaultMessage: "Term",
    id: "pzNEjg65h7",
    description: "Column header: a term found in the source text",
  },
  columnUses: {
    defaultMessage: "Uses",
    id: "vGchgwX4MO",
    description: "Column header: how often the term appears in the source text",
  },
  columnExample: {
    defaultMessage: "Example",
    id: "ckeLUAdi66",
    description: "Column header: a source sentence with the term",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "3V997HDhXt",
    description: "Screen reader column header of the row buttons",
  },
  examplePlace: {
    defaultMessage: "{project} · {file}",
    id: "UxGF7FfgaV",
    description: "Where an example sentence is from: project name and file path",
  },
  moreExamples: {
    defaultMessage: "{count, plural, one {# more example} other {# more examples}}",
    id: "Ts5o5jqk56",
    description: "Button that shows the other example sentences of a term",
  },
  fewerExamples: {
    defaultMessage: "Show fewer examples",
    id: "OWVeYtNQtP",
    description: "Button that hides the other example sentences of a term",
  },
  moreExamplesFor: {
    defaultMessage: "{count, plural, one {# more example} other {# more examples}} for {term}",
    id: "lTocMM7z23",
    description:
      "Screen reader label of the button that shows the other example sentences of a term",
  },
  fewerExamplesFor: {
    defaultMessage: "Show fewer examples for {term}",
    id: "RC65c7BlJr",
    description:
      "Screen reader label of the button that hides the other example sentences of a term",
  },
  selectAll: {
    defaultMessage: "Select all terms",
    id: "IlNzVyroFZ",
    description: "Checkbox that selects every found term in the list",
  },
  selectTerm: {
    defaultMessage: "Select {term}",
    id: "pNQ9rWa6y2",
    description: "Checkbox that selects one found term",
  },
  add: {
    defaultMessage: "Add",
    id: "g7Kovm0Omc",
    description: "Button that adds a found term to the glossary",
  },
  addTerm: {
    defaultMessage: "Add {term}",
    id: "VEcgaSssxS",
    description: "Screen reader label of the button that adds a found term to the glossary",
  },
  addSelected: {
    defaultMessage: "Add",
    id: "XEngb/tkBl",
    description: "Button that adds the selected terms to the glossary",
  },
  ignore: {
    defaultMessage: "Ignore",
    id: "Ou0acPRWaj",
    description: "Button that hides a found term from later searches",
  },
  ignoreTerm: {
    defaultMessage: "Ignore {term}",
    id: "TRVZbJMrj/",
    description: "Screen reader label of the button that hides a found term from later searches",
  },
  ignoreSelected: {
    defaultMessage: "Ignore",
    id: "6uCVCfQ6me",
    description: "Button that hides the selected terms from later searches",
  },
  added: {
    defaultMessage:
      "{count, plural, one {Added # term to the glossary} other {Added # terms to the glossary}}",
    id: "q3xfhZKSfD",
    description: "Toast after found terms were added",
  },
  addedDescription: {
    defaultMessage: "Add their translations on the Concepts tab.",
    id: "5ck7pv1Ty/",
    description: "Text of the toast after found terms were added",
  },
  proposed: {
    defaultMessage: "{count, plural, one {Sent # term for review} other {Sent # terms for review}}",
    id: "NEcvYXYHVK",
    description: "Toast after a contributor added found terms, which a manager reviews",
  },
  skipped: {
    defaultMessage:
      "{count, plural, one {# term was already in the glossary} other {# terms were already in the glossary}}",
    id: "NacbW5DW3K",
    description:
      "Text of the toast when some found terms were in the glossary by the time they were added",
  },
  addFailed: {
    defaultMessage: "Couldn't add these terms",
    id: "TBi9E8vPCp",
    description: "Toast when found terms could not be added",
  },
  ignored: {
    defaultMessage: "{count, plural, one {Ignored # term} other {Ignored # terms}}",
    id: "zjUo+h9FHz",
    description: "Toast after found terms were ignored",
  },
  ignoreFailed: {
    defaultMessage: "Couldn't ignore these terms",
    id: "GPYE91LG8q",
    description: "Toast when found terms could not be ignored",
  },
  ignoredButton: {
    defaultMessage: "Ignored terms ({count, number})",
    id: "RZ5gz0NU0I",
    description: "Button that opens the list of ignored terms",
  },
  ignoredTitle: {
    defaultMessage: "Ignored terms",
    id: "KFj9mrzAsk",
    description: "Title of the dialog that lists the ignored terms",
  },
  ignoredDescription: {
    defaultMessage: "The search leaves these terms out for everyone.",
    id: "+9VHYz062L",
    description: "Text of the dialog that lists the ignored terms",
  },
  ignoredMeta: {
    defaultMessage: "{name} · {time}",
    id: "lPoloUVpcJ",
    description: "Who ignored a term and when",
  },
  someone: {
    defaultMessage: "Former member",
    id: "V7ceNWPCEs",
    description: "Stands in for a person who left the workspace",
  },
  restore: {
    defaultMessage: "Bring back",
    id: "TNBqL1bCOI",
    description: "Button that lets the search find an ignored term again",
  },
  restoreTerm: {
    defaultMessage: "Bring back {term}",
    id: "+jKv05KBBy",
    description:
      "Screen reader label of the button that lets the search find an ignored term again",
  },
  restoreFailed: {
    defaultMessage: "Couldn't bring back these terms",
    id: "YBp1De3yRC",
    description: "Toast when ignored terms could not be brought back",
  },
  ignoredEmpty: {
    defaultMessage: "No ignored terms",
    id: "PRjAk0tVwU",
    description: "Shown in the dialog when no term is ignored",
  },
  ignoredClose: {
    defaultMessage: "Close",
    id: "asJ3f6Mh9A",
    description: "Button that closes the list of ignored terms",
  },
  ignoredLoadFailed: {
    defaultMessage: "Couldn't load ignored terms",
    id: "MPoemZQlt/",
    description: "Title of the error in the dialog that lists the ignored terms",
  },
  loadFailed: {
    defaultMessage: "Couldn't search for terms",
    id: "OVQQGazcyO",
    description: "Title of the error when the search for terms failed",
  },
  noProjectsTitle: {
    defaultMessage: "No linked projects",
    id: "3x4D25Zoer",
    description: "Title of the empty Find terms tab when no project uses the glossary",
  },
  noProjectsDescription: {
    defaultMessage:
      "Terms come from the source text of the projects that use this glossary. Link a project first.",
    id: "49iG8Mq6Vc",
    description: "Text of the empty Find terms tab when no project uses the glossary",
  },
  emptyTitle: {
    defaultMessage: "No new terms found",
    id: "TpYq3SOLno",
    description: "Title of the empty Find terms tab",
  },
  emptyDescription: {
    defaultMessage:
      "Every frequent term is in the glossary already or was ignored. Lower the number of uses to find rarer ones.",
    id: "VEcEEYffJb",
    description: "Text of the empty Find terms tab",
  },
  noTextDescription: {
    defaultMessage:
      "There is no source text to search here yet. Upload a file to the project first.",
    id: "hnUo1Kc7Lq",
    description: "Text of the empty Find terms tab when the projects hold no strings",
  },
  proposedMark: {
    defaultMessage: "Sent for review",
    id: "20PhiNbhQp",
    description:
      "Shown for two seconds in the row of a found term after a contributor added it, which a manager reviews",
  },
  alreadyAddedMark: {
    defaultMessage: "Already in the glossary",
    id: "D6/ouazUye",
    description:
      "Shown for two seconds in the row of a found term when someone else had added it by then",
  },
  ignoredMark: {
    defaultMessage: "Ignored",
    id: "RzM+WCX0Ml",
    description: "Shown in the row of a found term after it was ignored, beside an Undo button",
  },
  undoIgnoreTerm: {
    defaultMessage: "Undo ignoring {term}",
    id: "x6eIh0rsY1",
    description:
      "Accessible label of the Undo button in the row of a term that was just ignored, which brings it back",
  },
});
