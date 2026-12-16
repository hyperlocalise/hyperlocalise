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
    defaultMessage: "Failed to update workspace",
    id: "94S5baAyIV",
    description: "Fallback error when updating workspace name or slug fails",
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
