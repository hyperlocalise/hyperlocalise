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

export const blindReviewMessages = defineMessages({
  title: {
    defaultMessage: "Which translation is better?",
    id: "J5IIrFGoqg",
    description: "Title of the page where people compare two translations",
  },
  description: {
    defaultMessage:
      "Two versions of our AI translation wrote these. You don't see which wrote which, so that you judge only the translation.",
    id: "RYKWLpVFvN",
    description: "Explains the page where people compare two translations",
  },
  first: {
    defaultMessage: "First",
    id: "PCorRa4VWa",
    description: "Label of the first of two translations",
  },
  second: {
    defaultMessage: "Second",
    id: "UPbAU4R3kJ",
    description: "Label of the second of two translations",
  },
  source: { defaultMessage: "Source", id: "6PTkf2rPip", description: "Label of the source text" },
  chooseFirst: {
    defaultMessage: "The first is better",
    id: "RjuGbZ/8eW",
    description: "Button that picks the first of two translations",
  },
  chooseSecond: {
    defaultMessage: "The second is better",
    id: "Y2voStQJ8a",
    description: "Button that picks the second of two translations",
  },
  chooseTie: {
    defaultMessage: "Equally good",
    id: "D3nTWi9jEq",
    description: "Button for two translations of the same quality",
  },
  saveFailed: {
    defaultMessage: "Couldn't save your choice",
    id: "ooK/ZSvdPC",
    description: "Shown when a choice between two translations wasn't saved",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the translations",
    id: "oj6WdCB0KK",
    description: "Shown when there was a problem loading the translations to compare",
  },
  compared: {
    defaultMessage:
      "{count, plural, =0 {Nothing compared yet} one {# string compared} other {# strings compared}}",
    id: "YQHvG6YoBW",
    description: "How many strings the person compared since opening the page",
  },
  doneTitle: {
    defaultMessage: "You've compared them all",
    id: "1AQxCJnA7E",
    description: "Shown when no translations are left to compare",
  },
  doneDescription: {
    defaultMessage: "The eval now shows how often the AI judge chose as you did.",
    id: "Nz+YK7tAee",
    description: "Text shown when no translations are left to compare",
  },
  thanks: {
    defaultMessage: "Thank you. Your choices help your team decide how to translate.",
    id: "cJjkNQdi2e",
    description:
      "Shown when no translations are left to compare, to people who can't open the result",
  },
  openEval: {
    defaultMessage: "Open the eval",
    id: "uDOLayQVU5",
    description: "Button that leads to the result once everything is compared",
  },
});
