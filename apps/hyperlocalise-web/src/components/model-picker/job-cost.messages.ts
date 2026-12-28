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

export const jobCostMessages = defineMessages({
  title: {
    defaultMessage: "What this costs",
    id: "OHRWW9Hc49",
    description: "Title of the details behind the estimated cost of a translation job",
  },
  words: {
    defaultMessage: "{words, plural, one {# word} other {# words}}",
    id: "DXF+Z/bG1e",
    description: "Source words to translate, for one language or as the {words} of the total size",
  },
  characters: {
    defaultMessage: "{characters, plural, one {# character} other {# characters}}",
    id: "p0v6lfirUH",
    description: "Source characters to translate, the {characters} of the total size",
  },
  size: {
    defaultMessage: "{words} ({characters}), counted once per language",
    id: "AZlZ2a4Q4Z",
    description:
      "Total size of a translation behind its estimated cost, such as 900 words (5,400 characters), counted once per language. A string counts again for each target language",
  },
  leftAfter: {
    defaultMessage: "Left after this",
    id: "VSsmk+evAy",
    description: "Label of the AI credit that is left once a translation job has run",
  },
  fromPrice: {
    defaultMessage: "Estimated from the engine’s price per character",
    id: "v446pHsQ2J",
    description:
      "Where the estimated cost of a translation comes from: the price of a machine translation engine",
  },
  fromPast: {
    defaultMessage: "Estimated from what your workspace’s last jobs with this model cost",
    id: "NRzdSUXk4V",
    description:
      "Where the estimated cost of a translation comes from: the workspace's own history",
  },
  fromBoth: {
    defaultMessage: "Estimated from engine prices and what your workspace’s last jobs cost",
    id: "jzAzXqabem",
    description:
      "Where the estimated cost of a translation comes from when its languages use several models",
  },
  noPrice: {
    defaultMessage:
      "Your workspace hasn’t finished a job with this model lately, so there is nothing to estimate from yet.",
    id: "4+r4gpGK/6",
    description: "Why the cost of a translation is not known before it runs",
  },
  memory: {
    defaultMessage: "Exact translation memory matches aren’t included.",
    id: "B6eRCvQTzg",
    description: "Under the estimated cost of a translation: memory matches are free",
  },
  memoryUnchecked: {
    defaultMessage:
      "There are too many strings to check for translation memory matches, so the cost may be lower.",
    id: "yym7NzQr7x",
    description: "Under the estimated cost of a very large translation",
  },
  uncounted: {
    defaultMessage:
      "{count, plural, one {# file isn’t} other {# files aren’t}} counted yet, because the strings are still being read.",
    id: "t771dBToug",
    description:
      "Under the estimated cost of a translation: files that were just uploaded are left out of it",
  },
  markup: {
    defaultMessage: "Files with a lot of markup can cost more.",
    id: "vwgFH4jqv8",
    description:
      "Under the estimated cost of a translation of files: tags in HTML and similar files are sent as longer placeholders, which are charged too",
  },
  ownKeys: {
    defaultMessage:
      "{count, plural, one {# language uses} other {# languages use}} your own key, which isn’t part of this cost.",
    id: "+1f++v5FSt",
    description:
      "Under the estimated cost of a translation: some languages run on a model billed to the workspace's own API key, not from AI credit",
  },
});
