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

export const createMemoryDialogMessages = defineMessages({
  title: {
    defaultMessage: "Create translation memory",
    id: "HjFuDPbGaR",
    description: "Title of the dialog that creates an empty translation memory",
  },
  description: {
    defaultMessage:
      "Start with an empty memory. You can add entries by hand, from projects, or from a file later.",
    id: "j+2LSM1Sbu",
    description: "Description of the dialog that creates an empty translation memory",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "JVdRM5Exlc",
    description: "Label of the name field when creating a translation memory",
  },
  namePlaceholder: {
    defaultMessage: "Marketing launch memory",
    id: "AQts7pSekx",
    description: "Example name in the name field when creating a translation memory",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "FVtmCbGvXv",
    description: "Error under the name when creating a translation memory without one",
  },
  tooLong: {
    defaultMessage: "Use {max, number} characters or fewer.",
    id: "HvQXrg0f5J",
    description:
      "Error under a field when creating a translation memory with a text that is too long",
  },
  descriptionLabel: {
    defaultMessage: "Description (optional)",
    id: "Dr1TOv+dRX",
    description: "Label of the description field when creating a translation memory",
  },
  descriptionPlaceholder: {
    defaultMessage: "What belongs in this memory?",
    id: "TZOpN06OLb",
    description: "Placeholder of the description field when creating a translation memory",
  },
  sourceLocaleHint: {
    defaultMessage:
      "The source locale can't change after entries are added. You can add target locales at any time.",
    id: "0wkXxEXSVo",
    description:
      "Explains, when creating a translation memory, when its source language becomes fixed",
  },
  sourceLocaleRequired: {
    defaultMessage: "Choose a source locale.",
    id: "+qmwIt6sTf",
    description: "Error when creating a translation memory without a source language",
  },
  targetLocalesRequired: {
    defaultMessage: "Choose at least one target locale.",
    id: "DOtT4sZo+D",
    description: "Error when creating a translation memory without a target language",
  },
  projectsLabel: {
    defaultMessage: "Use in projects (optional)",
    id: "Ki0dSqRR4v",
    description: "Label of the project picker when creating a translation memory",
  },
  projectsPlaceholder: {
    defaultMessage: "Add a project",
    id: "qOFqg3R1Ix",
    description: "Placeholder of the project picker when creating a translation memory",
  },
  projectsHint: {
    defaultMessage:
      "Added with the {role} role, which is read-only, at the lowest priority. You can change this later in each project's settings.",
    id: "JKzVV31KBu",
    description:
      "Explains how a new translation memory is added to the chosen projects. role is the name of the read-only role, such as Reference",
  },
  noProjects: {
    defaultMessage: "No projects found",
    id: "7016pXTM2P",
    description:
      "Shown in the project picker of the create translation memory dialog when nothing matches",
  },
  projectsFailed: {
    defaultMessage: "Projects didn't load",
    id: "wuSphcFO5s",
    description:
      "Error in the create translation memory dialog when the projects to choose from cannot be loaded",
  },
  removeProject: {
    defaultMessage: "Remove {project}",
    id: "7m35drVwn7",
    description:
      "Accessible label of the button that takes a project out of the create translation memory dialog",
  },
  importFile: {
    defaultMessage: "Import from a file instead",
    id: "hBwORSLN0v",
    description:
      "Button in the create translation memory dialog that switches to creating a memory from a file",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "he9hImakCP",
    description: "Button that closes the create translation memory dialog",
  },
  create: {
    defaultMessage: "Create memory",
    id: "sYWyxrtfVt",
    description: "Button that creates an empty translation memory",
  },
  creating: {
    defaultMessage: "Creating...",
    id: "igSjIPUdp0",
    description: "Button label while a translation memory is created",
  },
  created: {
    defaultMessage: "Translation memory created",
    id: "SFl6kiG44r",
    description: "Toast after a translation memory is created",
  },
  createFailed: {
    defaultMessage: "Couldn't create the translation memory",
    id: "7ksFiguPFG",
    description: "Fallback error when creating a translation memory fails",
  },
});
