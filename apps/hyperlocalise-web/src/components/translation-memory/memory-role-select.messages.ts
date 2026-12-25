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

export const memoryRoleSelectMessages = defineMessages({
  roleLabel: {
    defaultMessage: "Role",
    id: "OQp0/K/Yqh",
    description: "Accessible label of the picker that sets how a project uses a translation memory",
  },
  roleOf: {
    defaultMessage: "Role of {name}",
    id: "zgU+XEb+y7",
    description:
      "Accessible label of the picker that sets how a project uses the translation memory with this name",
  },
  working: {
    defaultMessage: "Working",
    id: "sVWvXVSmA/",
    description: "Translation memory role: receives translations as they are approved",
  },
  workingDescription: {
    defaultMessage: "Gets new translations as they're approved",
    id: "CmaeGtjSDL",
    description: "Description of the Working translation memory role",
  },
  master: {
    defaultMessage: "Master",
    id: "Gs9dkf9kKR",
    description: "Translation memory role: receives approved translations only when promoted",
  },
  masterDescription: {
    defaultMessage: "Gets approved translations when a task chain finishes",
    id: "y/kkh177py",
    description: "Description of the Master translation memory role",
  },
  reference: {
    defaultMessage: "Reference",
    id: "eX1ifrBtNj",
    description: "Translation memory role: searched for matches only, never written",
  },
  referenceDescription: {
    defaultMessage: "Used for matches only",
    id: "DNgHKlgwzR",
    description: "Description of the Reference translation memory role",
  },
  autoPromote: {
    defaultMessage: "Promote when a task chain finishes",
    id: "jRwBBxQWol",
    description:
      "Switch on a Master translation memory that promotes approved translations automatically when the last task of a chain is done",
  },
});
