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

export const projectSettingsPageContentMessages = defineMessages({
  emptyValue: {
    defaultMessage: "—",
    id: "WUYpu2cx7T",
    description: "Placeholder when a project settings detail value is missing",
  },
  sourceConnectionTitle: {
    defaultMessage: "Source connection",
    id: "s0zzQZDyx9",
    description: "Heading for the external TMS source connection section",
  },
  sourceConnectionDescription: {
    defaultMessage:
      "External TMS projects inherit source data and locales from the connected provider.",
    id: "P8FDaqATCf",
    description: "Description for the external TMS source connection section",
  },
  openInProvider: {
    defaultMessage: "Open in provider",
    id: "pk2cfeU9zV",
    description: "Button to open the connected TMS project in the provider",
  },
  saving: {
    defaultMessage: "Saving...",
    id: "r8NvhQi+Bk",
    description: "Save button label while project settings are saving",
  },
  saveSettings: {
    defaultMessage: "Save settings",
    id: "fEG/yqFpT9",
    description: "Save button label for project settings",
  },
  saveGeneralSettings: {
    defaultMessage: "Save general settings",
    id: "dLjdVTBDZx",
    description: "Accessible name for the general project settings save button",
  },
  saveStyleGuideSettings: {
    defaultMessage: "Save style guide",
    id: "+4lASMLZiO",
    description: "Accessible name for the style guide settings save button",
  },
  saveLocalesSettings: {
    defaultMessage: "Save locales",
    id: "bvVDo6L8kL",
    description: "Accessible name for the locales settings save button",
  },
  generalSaved: {
    defaultMessage: "General settings saved",
    id: "83uneIShnG",
    description: "Toast after the general project settings section is saved",
  },
  styleGuideSaved: {
    defaultMessage: "Style guide saved",
    id: "gx3gSLBIsF",
    description: "Toast after the project style guide is saved",
  },
  localesSaved: {
    defaultMessage: "Locales saved",
    id: "iEputUZkuD",
    description: "Toast after the project locales are saved",
  },
  loading: {
    defaultMessage: "Loading project settings...",
    id: "YwhxAul31F",
    description: "Loading state for the project settings page",
  },
  loadError: {
    defaultMessage: "Couldn't load the project settings.",
    id: "smmaeEwto+",
    description: "Error state when project settings fail to load",
  },
  generalTitle: {
    defaultMessage: "General",
    id: "riG8529T+y",
    description: "Heading for the general project settings section",
  },
  generalDescription: {
    defaultMessage: "Name the project and capture operational notes for the team.",
    id: "anx6vfTB7A",
    description: "Description for the general project settings section",
  },
  readOnly: {
    defaultMessage: "Read-only",
    id: "N14/CQLyYb",
    description: "Badge shown when a project settings section cannot be edited",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "6Lz1ZPrrNj",
    description: "Label for the project name field",
  },
  identifierLabel: {
    defaultMessage: "Identifier",
    id: "WqXZ03MFeR",
    description: "Label for the project issue ID prefix field",
  },
  identifierHelp: {
    defaultMessage:
      "Used as the prefix for new issue IDs (e.g. HL-12). Must be unique among projects in this workspace. Existing issue IDs are kept.",
    id: "o/5bDmAGTd",
    description: "Help text under the project issue identifier field",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "Vd2zLJN2br",
    description: "Label for the project description field",
  },
  descriptionHelp: {
    defaultMessage: "Use this for project scope, release, and ownership notes.",
    id: "gCJJUH5CEa",
    description: "Help text under the project description field",
  },
  styleGuideTitle: {
    defaultMessage: "Style guide",
    id: "PBd06JWdET",
    description: "Heading for the project style guide settings section",
  },
  styleGuideDescription: {
    defaultMessage:
      "Tone, terminology, and formatting rules for translators and agents. Write this as markdown.",
    id: "E316KXeVHB",
    description: "Description for the project style guide settings section",
  },
  styleGuideLabel: {
    defaultMessage: "Style guide",
    id: "MsLC2ttSM5",
    description: "Accessible label for the project style guide editor",
  },
  styleGuidePlaceholder: {
    defaultMessage:
      "Keep product names in English. Use concise UI copy. Prefer an informal tone for marketing pages.",
    id: "V9FwiTxbs+",
    description: "Placeholder shown in the empty project style guide editor",
  },
  localesTitle: {
    defaultMessage: "Locales",
    id: "gpourmIR9e",
    description: "Heading for the project locales settings section",
  },
  localesEditableDescription: {
    defaultMessage: "Edit the source locale and target locales for this native project.",
    id: "advxgHaDz+",
    description: "Description when project locales can be edited",
  },
  localesReadOnlyDescription: {
    defaultMessage: "Locales are managed by the connected TMS provider.",
    id: "5r0yAGU35E",
    description: "Description when project locales are provider-managed",
  },
  sourceLocaleLockedDescription: {
    defaultMessage:
      "The source locale can't change once the project has strings, translations or source files. Create a new project to use a different source locale.",
    id: "H0OVGZEpxf",
    description:
      "Help text under the disabled source locale picker explaining why it cannot be changed",
  },
  externalProjectId: {
    defaultMessage: "External project ID",
    id: "4AtR1pSjRA",
    description: "Label of the ID that a connected translation provider gives the project",
  },
  providerProjectStatus: {
    defaultMessage: "Status",
    id: "11ek5I6dQK",
    description: "Label of the state of the project at the connected translation provider",
  },
  providerProjectActive: {
    defaultMessage: "Active",
    id: "t56NDKqa3S",
    description: "The project is active at the connected translation provider",
  },
  providerProjectInactive: {
    defaultMessage: "Inactive",
    id: "nII61cJyZ7",
    description: "The project is not active at the connected translation provider",
  },
  sourceLocaleDetail: {
    defaultMessage: "Source locale",
    id: "kIXr7Yh92R",
    description: "Label of the read-only source language of the project",
  },
  targetLocalesDetail: {
    defaultMessage: "Target locales",
    id: "W9k7e8+aNn",
    description: "Label of the read-only list of target languages of the project",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the project settings",
    id: "6k/agkm6po",
    description:
      "Title of the message shown under the Save button of a project settings section when saving fails",
  },
});
