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

export const glossariesListFiltersMessages = defineMessages({
  addFilter: {
    defaultMessage: "Add filter",
    id: "On4zOQi5vh",
    description: "Button that opens the list of filters for the glossary library",
  },
  searchFilters: {
    defaultMessage: "Search filters",
    id: "+EWWyXlE5F",
    description: "Placeholder of the search box in the add filter menu",
  },
  noFilters: {
    defaultMessage: "No matching filters",
    id: "T8djSMK638",
    description: "Shown when the add filter search has no results",
  },
  project: {
    defaultMessage: "Project",
    id: "CNoxoXK4c0",
    description: "Name of the project filter in the glossary library",
  },
  language: {
    defaultMessage: "Language",
    id: "+yRLcHVeln",
    description: "Name of the language filter in the glossary library",
  },
  source: {
    defaultMessage: "Source",
    id: "jedopOs8KJ",
    description: "Name of the source filter in the glossary library",
  },
  sourceWorkspace: {
    defaultMessage: "Workspace",
    id: "cLcYihqkB2",
    description: "Source filter value for glossaries made in Hyperlocalise",
  },
  sourceExternal: {
    defaultMessage: "External TMS",
    id: "x8xoOJrWsH",
    description: "Source filter value for glossaries synced from another translation tool",
  },
  chip: {
    defaultMessage: "{field}: {value}",
    id: "93G9nC/qxc",
    description: "Text of an active filter chip, such as Language: French",
  },
  removeFilter: {
    defaultMessage: "Remove {field} filter",
    id: "VeZ9VXf8Se",
    description: "Accessible name of the button that removes an active filter",
  },
  clearAll: {
    defaultMessage: "Clear all",
    id: "w3CgDbdsCH",
    description: "Button that removes every filter and the search",
  },
  count: {
    defaultMessage: "{shown, number} of {total, plural, one {# glossary} other {# glossaries}}",
    id: "xkBZHSNYbk",
    description: "How many glossaries match, such as 3 of 9 glossaries",
  },
  unknownProject: {
    defaultMessage: "Unknown project",
    id: "/cbEookwAP",
    description: "Filter chip value when the chosen project has not loaded",
  },
  sort: {
    defaultMessage: "Sort",
    id: "xUxv9EnVfu",
    description: "Label of the glossary library sort menu",
  },
  sortUpdatedDesc: {
    defaultMessage: "Updated, newest",
    id: "CWHwe4V0VG",
    description: "Sort option: most recently updated first",
  },
  sortUpdatedAsc: {
    defaultMessage: "Updated, oldest",
    id: "qXSPcM02mA",
    description: "Sort option: least recently updated first",
  },
  sortCreatedDesc: {
    defaultMessage: "Created, newest",
    id: "iwR1+EPpKt",
    description: "Sort option: most recently created first",
  },
  sortNameAsc: {
    defaultMessage: "Name A–Z",
    id: "M7+GYX6pMP",
    description: "Sort option: alphabetical by name",
  },
  sortNameDesc: {
    defaultMessage: "Name Z–A",
    id: "6iSC4KFtEh",
    description: "Sort option: reverse alphabetical by name",
  },
});
