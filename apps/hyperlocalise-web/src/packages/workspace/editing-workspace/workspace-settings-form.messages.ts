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
  nameHelp: {
    defaultMessage: "The name shown across your workspace.",
    id: "cgb3kq7rpd",
    description: "Workspace name setting description",
  },
  nameEmpty: {
    defaultMessage: "Enter a workspace name.",
    id: "V/Km82WsYB",
    description: "Shown under the workspace name setting when it is saved empty",
  },
  slugEmpty: {
    defaultMessage: "Enter a workspace slug.",
    id: "hCQpZ2umI/",
    description: "Shown under the workspace slug setting when it is saved empty",
  },
  saveNameFirst: {
    defaultMessage: "Save or cancel the workspace name first.",
    id: "3gY2Sd0Zhs",
    description:
      "Why the workspace slug wasn't saved: the page opens again at its new address, which would lose the name that is still being typed",
  },
  slugHelp: {
    defaultMessage: "Used in workspace URLs and invite links.",
    id: "LW6FMzkTSa",
    description: "Helper text under the workspace slug field",
  },
});
