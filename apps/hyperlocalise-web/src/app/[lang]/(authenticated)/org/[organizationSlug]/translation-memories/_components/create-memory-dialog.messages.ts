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
    defaultMessage: "Memory name",
    id: "Hx1SkgFv7E",
    description: "Shown in the empty name field when creating a translation memory",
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
    defaultMessage: "Description",
    id: "iKT62Q+lRg",
    description: "Names the optional description field when creating a translation memory",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description…",
    id: "flhPVOWCw9",
    description: "Shown in the empty description field when creating a translation memory",
  },
  sourceLocaleHint: {
    defaultMessage: "The source locale can't change once the memory has entries.",
    id: "YKe7z0CmSH",
    description:
      "Beside the button that creates a translation memory: when its source language becomes fixed",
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
  projectsHint: {
    defaultMessage:
      "Projects use it as {role}, read-only and with the lowest priority. You can change this in each project's settings.",
    id: "nL2StHkpnv",
    description:
      "Beside the button that creates a translation memory, once projects are chosen for it. role is the name of the read-only role, such as Reference",
  },
  importFile: {
    defaultMessage: "Import from a file instead",
    id: "hBwORSLN0v",
    description:
      "Button in the create translation memory dialog that switches to creating a memory from a file",
  },
  create: {
    defaultMessage: "Create memory",
    id: "sYWyxrtfVt",
    description: "Button that creates an empty translation memory",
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
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "LHyZ21pzAO",
    description: "Names the field for the source language of a new translation memory",
  },
  sourceLocalePlaceholder: {
    defaultMessage: "Source locale",
    id: "Cx4Iy+HgBn",
    description:
      "Shown on the button that opens the list of source languages while none is chosen, when creating a translation memory",
  },
  targetLocalesLabel: {
    defaultMessage: "Target locales",
    id: "Q0I1QibadA",
    description: "Names the field for the target languages of a new translation memory",
  },
  targetLocalesPlaceholder: {
    defaultMessage: "Target locales",
    id: "0ndPq1aTqq",
    description:
      "Shown on the button that opens the list of target languages while none is chosen, when creating a translation memory",
  },
  projectsLabel: {
    defaultMessage: "Use in projects",
    id: "QQtRcK8DA6",
    description: "Names the field that adds a new translation memory to projects, and its list",
  },
  projectsPlaceholder: {
    defaultMessage: "Use in projects",
    id: "8t8ZNys1ku",
    description:
      "Shown when creating a translation memory while no project is chosen. Opens a list of projects",
  },
});
