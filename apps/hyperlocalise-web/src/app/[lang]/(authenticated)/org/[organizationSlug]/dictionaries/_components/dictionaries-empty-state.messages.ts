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

export const dictionariesEmptyStateMessages = defineMessages({
  title: {
    defaultMessage: "Teach spellcheck your words",
    id: "vLlL1REZOP",
    description: "Heading of the first-run dictionary guide",
  },
  description: {
    defaultMessage:
      "Add product names, brand names, and industry terms so spellcheck stops flagging them in the projects you choose.",
    id: "zfSr60+clp",
    description: "Introduction to the first-run dictionary guide",
  },
  before: {
    defaultMessage: "Before adding the word",
    id: "0/zmhuAdlU",
    description: "Label for the example before a word is added to a dictionary",
  },
  after: {
    defaultMessage: "After assigning the dictionary",
    id: "etxy/9QKA8",
    description: "Label for the example after the dictionary has been assigned to a project",
  },
  example: {
    defaultMessage: "Publish with <word>Hyperlocalise</word>",
    id: "eGf7MRQJwu",
    description:
      "Sample text for the spellcheck demonstration. Keep Hyperlocalise within the word tags.",
  },
  flagged: {
    defaultMessage: "Flagged",
    id: "MMD21AymUl",
    description: "Status of a word flagged by spellcheck in the example",
  },
  accepted: {
    defaultMessage: "Accepted",
    id: "Jw7GrIo7iV",
    description: "Status of a word accepted by spellcheck in the example",
  },
  setupTitle: {
    defaultMessage: "How to get started",
    id: "W8rNrFB3ee",
    description: "Heading introducing the dictionary setup steps",
  },
  nameTitle: {
    defaultMessage: "Name your dictionary",
    id: "kP/l+brmG1",
    description: "Title of the first dictionary setup step",
  },
  nameDescription: {
    defaultMessage: "Choose a name that tells your team which words belong in it.",
    id: "nDHTseOHgX",
    description: "Description of the first dictionary setup step",
  },
  wordsTitle: {
    defaultMessage: "Add words by locale",
    id: "UT5+5RH7i5",
    description: "Title of the second dictionary setup step",
  },
  wordsDescription: {
    defaultMessage: "Enter one word at a time, or import a .txt file with one word per line.",
    id: "WZejSy0VxV",
    description: "Description of the second dictionary setup step",
  },
  projectsTitle: {
    defaultMessage: "Assign it to projects",
    id: "3iftmWfp2W",
    description: "Title of the third dictionary setup step",
  },
  projectsDescription: {
    defaultMessage: "Choose the projects whose spellcheck should accept those words.",
    id: "UVvW7dKhYJ",
    description: "Description of the third dictionary setup step",
  },
});
