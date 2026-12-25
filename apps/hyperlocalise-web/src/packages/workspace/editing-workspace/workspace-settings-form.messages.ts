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

export const workspaceSettingsFormMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Workspace details",
    id: "OtOw1I4Iqo",
    description: "Heading for workspace identity settings",
  },
  updateFailed: {
    defaultMessage: "Couldn't update the workspace",
    id: "wUAwGuzQCH",
    description: "Fallback error when updating workspace name or slug fails",
  },
  nameInvalid: {
    defaultMessage:
      "Choose a workspace name of up to 120 characters without profanity or reserved words, such as “test” or “demo”.",
    id: "cvGXGk5soj",
    description: "Error when the new workspace name is too long or not allowed",
  },
  slugInvalid: {
    defaultMessage:
      "Use 2 to 80 lowercase letters and numbers, with single hyphens between words, and no reserved words, such as “test” or “demo”.",
    id: "RB2NYrfq9z",
    description: "Error when the new workspace slug has a wrong format or is not allowed",
  },
  updatedToast: {
    defaultMessage: "Workspace updated",
    id: "Jtv0kZNXI2",
    description: "Success toast after workspace settings are saved",
  },
  organizationNameLabel: {
    defaultMessage: "Workspace name",
    id: "IYi13Bdgav",
    description: "Label for the organization name field on account settings",
  },
  workspaceSlugLabel: {
    defaultMessage: "Workspace slug",
    id: "78OEnC/JOf",
    description: "Label for the workspace slug field on account settings",
  },
  editField: {
    defaultMessage: "Edit {label}",
    id: "vgeW4uf/pR",
    description: "Edit workspace setting",
  },
  save: {
    defaultMessage: "Save",
    id: "AyLloycARU",
    description: "Submit button to save workspace settings",
  },
  slugHelp: {
    defaultMessage: "Used in workspace URLs and invite links.",
    id: "LW6FMzkTSa",
    description: "Helper text under the workspace slug field",
  },
});
