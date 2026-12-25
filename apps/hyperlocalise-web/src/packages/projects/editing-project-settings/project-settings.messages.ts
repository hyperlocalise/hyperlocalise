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
  saveGeneralSettings: {
    defaultMessage: "Save general settings",
    id: "2jv2+F2ZiK",
    description: "Label of the button that saves the general project settings",
  },
  saveStyleGuideSettings: {
    defaultMessage: "Save style guide",
    id: "Yx0nstgZoB",
    description: "Label of the button that saves the style guide of a project",
  },
  saveLocalesSettings: {
    defaultMessage: "Save locales",
    id: "UrrSiH/T34",
    description: "Label of the button that saves the languages of a project",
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
  projectDetailsTitle: {
    defaultMessage: "Project details",
    id: "Pu5vbqPiKe",
    description:
      "Heading of the name, identifier and description on the general page of a project's settings",
  },
  nameAndDescriptionViewOnly: {
    defaultMessage: "The name and description are view only.",
    id: "FFeVDzO24e",
    description:
      "Bold start of a line above a project's general settings, when the project comes from a connected TMS. 'Change them in the connected TMS.' follows",
  },
  changeInTms: {
    defaultMessage: "Change them in the connected TMS.",
    id: "v0qwOoUHyP",
    description:
      "Says where to change a project's name and description, when the project comes from a connected TMS such as Crowdin",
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
    defaultMessage: "Change the locales in the connected TMS.",
    id: "sqxpJrNJZK",
    description:
      "Follows 'View only.' above a project's languages, when the project comes from a connected TMS such as Crowdin",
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
