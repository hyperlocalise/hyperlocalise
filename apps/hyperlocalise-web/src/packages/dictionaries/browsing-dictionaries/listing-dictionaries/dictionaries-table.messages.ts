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

export const dictionariesTableMessages = defineMessages({
  sectionLabel: {
    defaultMessage: "Dictionaries",
    id: "7GK/dF2FBE",
    description: "Accessible label for the dictionaries list section",
  },
  nameColumn: {
    defaultMessage: "Name",
    id: "RZ7PIq5/ck",
    description: "Dictionary name column",
  },
  wordsColumn: {
    defaultMessage: "Words",
    id: "NkZLUWAgpm",
    description: "Dictionary word count column",
  },
  updatedColumn: {
    defaultMessage: "Updated",
    id: "QMn8WOTGBC",
    description: "Column in the list of dictionaries with when each one last changed",
  },
  statusColumn: {
    defaultMessage: "Status",
    id: "+RyGd7ZcjZ",
    description: "Dictionary status column",
  },
  localesColumn: {
    defaultMessage: "Languages",
    id: "tp/E3Gxn7x",
    description: "Dictionaries table column: locales with words",
  },
  projectsColumn: {
    defaultMessage: "Projects",
    id: "3EO2JAtmsf",
    description: "Dictionaries table column: projects using the dictionary",
  },
  noLocales: {
    defaultMessage: "No words yet",
    id: "VTLww3LU+7",
    description: "Locales cell when a dictionary has no words",
  },
  noProjects: {
    defaultMessage: "Not used",
    id: "78bH63vunZ",
    description: "Projects cell when no project uses the dictionary",
  },
});
