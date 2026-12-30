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
"use client";

import { defineMessages } from "react-intl";

export const textQuestionMessages = defineMessages({
  question: {
    defaultMessage: "Which translation of “{text}” should we suggest?",
    id: "rsa30gWLMF",
    description: "Question about a text with different translations. The text is the source text",
  },
  questionLong: {
    defaultMessage: "Which translation should we suggest?",
    id: "MtznJQpRw+",
    description: "Question about a long text, which stands above it",
  },
  ourPick: {
    defaultMessage: "Our suggestion: the only approved one.",
    id: "WOktcrmExG",
    description: "Why one of the translations is already chosen",
  },
  noneApproved: {
    defaultMessage:
      "{count, plural, =2 {None is approved yet. If they mean different things, keep both.} one {It is not approved yet.} other {None is approved yet. If they mean different things, keep them all.}}",
    id: "cVKSVhfJZi",
    description: "Why no translation is chosen for people",
  },
  severalApproved: {
    defaultMessage:
      "{count, plural, =2 {Both are approved. If they mean different things, keep both.} one {# is approved.} other {# are approved. If they mean different things, keep them all.}}",
    id: "CxYv2LBDsP",
    description: "Why no translation is chosen for people. The number is of approved translations",
  },
  allApproved: {
    defaultMessage:
      "{count, plural, one {# is approved.} other {All # are approved. If they mean different things, keep them all.}}",
    id: "bNR3yU3uvM",
    description: "Why no translation is chosen for people, when all of three or more are approved",
  },
  keptOne: {
    defaultMessage: "You kept this one. Choose another to change it.",
    id: "2d7yuuUEGD",
    description: "Shown when people open a text they chose a translation for",
  },
  keptAll: {
    defaultMessage:
      "{count, plural, =2 {You kept both. Choose one to archive the other.} one {You kept it.} other {You kept them all. Choose one to archive the rest.}}",
    id: "t+v1rDAudn",
    description: "Shown when people open a text whose translations they all kept",
  },
  translations: {
    defaultMessage: "Translations",
    id: "/XuXf8jRd1",
    description: "Names the group of translations to choose from",
  },
  keep: {
    defaultMessage:
      "{count, plural, one {Keep it, archive the other} other {Keep it, archive # others}}",
    id: "giwIOcKLGP",
    description: "Button that keeps the chosen translation and archives the other entries",
  },
  pickOne: {
    defaultMessage: "Choose one to keep",
    id: "6nhEMg9i4/",
    description: "Label of the button while no translation is chosen",
  },
  keepAll: {
    defaultMessage: "{count, plural, =2 {Keep both} one {Keep it} other {Keep all #}}",
    id: "fVB2BgKqqs",
    description: "Button that keeps every translation of the text",
  },
  skip: {
    defaultMessage: "Skip",
    id: "SFwOqBQMXv",
    description: "Button that leaves the text for later and shows the next one",
  },
  effect: {
    defaultMessage:
      "Translators stop seeing the {count, plural, one {other one as a suggestion} other {others as suggestions}}. You can undo this.",
    id: "dRKB/NiEKa",
    description: "Says what keeping one translation does to the others",
  },
  neverSuggested: {
    defaultMessage: "Never suggested",
    id: "pxXvtOdSoX",
    description: "The translation was never suggested to a translator",
  },
  suggested: {
    defaultMessage: "{count, plural, one {Suggested once} other {Suggested # times}}",
    id: "FnLm7ImQaq",
    description: "How often a translation was suggested to translators",
  },
  entries: {
    defaultMessage: "{count, plural, one {# entry} other {# entries}}",
    id: "GeRNRxpB7m",
    description: "How many entries of the memory have this translation",
  },
  writtenBy: {
    defaultMessage: "by {name}",
    id: "UitNMdC1x4",
    description: 'After who wrote it, such as "Person by Ana". The name is of a person',
  },
  chooseUp: {
    defaultMessage: "Previous translation",
    id: "tVNixWaylS",
    description: "Keyboard shortcut that marks the translation above",
  },
  chooseDown: {
    defaultMessage: "Next translation",
    id: "7J/ZlFtbnq",
    description: "Keyboard shortcut that marks the translation below",
  },
  keepShortcut: {
    defaultMessage: "Keep the marked translation",
    id: "qhMPzCRYJU",
    description: "Keyboard shortcut that keeps the marked translation and archives the others",
  },
  keepAllShortcut: {
    defaultMessage: "Keep every translation",
    id: "0B67lzTylw",
    description: "Keyboard shortcut that keeps all translations of the text",
  },
  shortcuts: {
    defaultMessage: "Same text, different translations",
    id: "tn06c9FW6j",
    description: "Heading of the keyboard shortcuts of the page",
  },
  toChoose: {
    defaultMessage: "to choose",
    id: "Ha8U9TtTR3",
    description: "After the arrow keys, which move between the translations",
  },
});
