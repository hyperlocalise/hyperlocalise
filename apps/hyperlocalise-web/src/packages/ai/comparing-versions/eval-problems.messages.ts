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

export const evalProblemMessages = defineMessages({
  meaning: {
    defaultMessage: "Meaning",
    id: "rj0tw+vS1x",
    description: "What a translation got wrong: it says something else than the source text",
  },
  terminology: {
    defaultMessage: "Terminology",
    id: "mzg3aDfi+t",
    description: "What a translation got wrong: it doesn't use the glossary's terms",
  },
  style: {
    defaultMessage: "Style",
    id: "98m3WvX1lD",
    description: "What a translation got wrong: its tone doesn't follow the guidelines",
  },
  fluency: {
    defaultMessage: "Fluency",
    id: "ry8QN3tx/J",
    description: "What a translation got wrong: it doesn't read naturally",
  },
  formatting: {
    defaultMessage: "Formatting",
    id: "E9usIYuCMJ",
    description: "What a translation got wrong: spacing, punctuation, tags or capital letters",
  },
});
