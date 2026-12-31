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

export const textListMessages = defineMessages({
  list: {
    defaultMessage: "Texts",
    id: "umB03AeIK3",
    description: "Names the list of texts with different translations",
  },
  decided: {
    defaultMessage: "{done, number} of {total, number} decided",
    id: "wZNFrxKqMw",
    description: "How many texts people chose a translation for",
  },
  undo: {
    defaultMessage: "Undo",
    id: "tDG3+w2PJY",
    description: "Button that takes back the last choice",
  },
  isDecided: {
    defaultMessage: "Decided",
    id: "FCOgkrBgHM",
    description: "The text has a choice",
  },
  isOpen: {
    defaultMessage: "Not decided",
    id: "q5liIyTbNs",
    description: "The text has no choice yet",
  },
  translations: {
    defaultMessage: "{count, plural, one {# translation} other {# translations}}",
    id: "3setoCuop3",
    description: "How many different translations a text has",
  },
  keptAll: {
    defaultMessage: "{count, plural, =2 {Both kept} one {# kept} other {All # kept}}",
    id: "VnJJSVwoJn",
    description: "Under a text whose translations were all kept",
  },
  draftsArchived: {
    defaultMessage: "{count, plural, one {# draft archived} other {# drafts archived}}",
    id: "fcRjUJodnk",
    description: "Says that the drafts were archived before the texts that are left",
  },
});
