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

export const glossaryHeaderMessages = defineMessages({
  conceptsTab: {
    defaultMessage: "Concepts",
    id: "SZY1y/NSoL",
    description: "Glossary detail tab that lists the glossary's concepts",
  },
  sectionNavLabel: {
    defaultMessage: "Glossary sections",
    id: "J8dxr3mHcs",
    description: "Accessible label for the glossary detail tab list",
  },
  viewOnlyDescription: {
    defaultMessage: "Ask a workspace admin to change this glossary.",
    id: "FwtCu6Jhwi",
    description: "Follows 'View only.' under a glossary's title, for people who can only read it",
  },
  activityTab: {
    defaultMessage: "Activity",
    id: "miZH1JzDap",
    description: "Glossary detail tab that opens every change made to the glossary",
  },
  subtitleSourceLocale: {
    defaultMessage: "Source language: {language}",
    id: "zRn5vlhzuC",
    description: "Glossary detail subtitle part naming the glossary's source language",
  },
  editName: {
    defaultMessage: "Edit glossary name",
    id: "8Pm5sD+4i4",
    description: "Accessible label for editing the glossary name",
  },
  changeIcon: {
    defaultMessage: "Change glossary icon",
    id: "W/C8Y4ARjC",
    description:
      "Accessible label for the button beside a glossary's name that opens the icon picker",
  },
  updateGlossaryIconFailed: {
    defaultMessage: "Couldn't save the glossary icon",
    id: "+y3a9FXa9h",
    description: "Shown under a glossary's name when saving the icon picked for it fails",
  },
  moreActions: {
    defaultMessage: "More actions",
    id: "eBdsauAtw2",
    description: "Accessible label for the glossary detail overflow menu",
  },
  deleteGlossary: {
    defaultMessage: "Delete glossary",
    id: "M66Lw6ds7d",
    description: "Button to delete the current glossary",
  },
  addTermAction: {
    defaultMessage: "Add term",
    id: "Rrxq86fWQ6",
    description: "Primary action to add a term to the glossary",
  },
  exportGlossary: {
    defaultMessage: "Export",
    id: "ozZX+gMokY",
    description: "Button to open the glossary export dialog",
  },
  updateGlossaryNameFailed: {
    defaultMessage: "Couldn't update the glossary name",
    id: "U5B8lNphXN",
    description: "Fallback error when updating the glossary name fails",
  },
  usedInLabel: {
    defaultMessage: "Used in",
    id: "1vv2uOrXKR",
    description: "Label for projects that use this glossary",
  },
  glossaryInterchangeHistory: {
    defaultMessage: "Import/export history",
    id: "V9MdNbgEBM",
    description: "Link to glossary import and export history",
  },
  controlLevelTeam: {
    defaultMessage: "Team",
    id: "XcO+si/Q8F",
    description: "Badge and option for a team-controlled glossary",
  },
  noProjectsAssigned: {
    defaultMessage: "No projects yet",
    id: "ASj+5iGoin",
    description: "Empty state when no projects are assigned to a glossary",
  },
  targetLanguageCount: {
    defaultMessage:
      "{count, plural, =0 {No target languages} one {# target language} other {# target languages}}",
    id: "ml4qXSGEiE",
    description: "How many target languages a glossary has, in the glossary header",
  },
  importGlossary: {
    defaultMessage: "Import glossary",
    id: "xhz41Pr74m",
    description: "Button to import a glossary file",
  },
  backToList: {
    defaultMessage: "Glossaries",
    id: "a4IAS0WZRR",
    description: "Back link from glossary detail to the list page",
  },
  findTab: {
    defaultMessage: "Find terms",
    id: "dVDZK9oXTp",
    description: "Glossary detail tab that searches the linked projects for new terms",
  },
  proposalsTab: {
    defaultMessage: "Proposals",
    id: "uazE9i2kJD",
    description: "Glossary detail tab that lists the terms waiting for review",
  },
  settingsTab: {
    defaultMessage: "Settings",
    id: "wPEU0pa5ZQ",
    description: "Glossary detail tab with the glossary settings",
  },
});
