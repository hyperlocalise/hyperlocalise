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

export const onboardingWizardMessages = defineMessages({
  title: {
    defaultMessage: "Create your workspace",
    id: "4AlCRwOS/3",
    description: "Onboarding page heading for creating a new workspace",
  },
  description: {
    defaultMessage:
      "Your workspace holds projects, team access, and settings. Choose a name to get started.",
    id: "hWOWX4SSYH",
    description: "Onboarding page summary explaining what a workspace is for",
  },
  workspaceNameLabel: {
    defaultMessage: "Workspace name",
    id: "Nuj0umLVvu",
    description: "Label for the workspace name input on onboarding",
  },
  workspaceNamePlaceholder: {
    defaultMessage: "Acme localisation",
    id: "TmvQ63+NJ8",
    description: "Placeholder example for the workspace name input on onboarding",
  },
  workspaceUrlPreview: {
    defaultMessage: "<label>Workspace URL</label> <path>/org/{slug}</path>",
    id: "d4bDN80spw",
    description: "Preview of the workspace URL path derived from the workspace name",
  },
  anotherWorkspaceTitle: {
    defaultMessage: "Create another workspace",
    id: "bJQH/XlrZq",
    description: "Heading of the page where someone who already has a workspace creates a new one",
  },
  anotherWorkspaceDescription: {
    defaultMessage:
      "A new workspace has its own projects, members, settings and plan. You stay a member of your other workspaces.",
    id: "nnVaD4zJuo",
    description:
      "Summary on the page for creating an additional workspace, explaining what is separate",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "IO9ifurzwW",
    description: "Link back to the current workspace from the page for creating another workspace",
  },
  createWorkspace: {
    defaultMessage: "Create workspace",
    id: "wRrp5VzBUC",
    description: "Submit button to create a new workspace during onboarding",
  },
  creatingWorkspace: {
    defaultMessage: "Creating workspace…",
    id: "/yK5nMbddP",
    description: "Button text while a workspace is being created",
  },
  nameTooShort: {
    defaultMessage: "Workspace name must be at least 2 characters.",
    id: "9aWpVkf/JD",
    description: "Validation error when the workspace name is too short",
  },
  nameBlocked: {
    defaultMessage: "Choose a workspace name without profanity or reserved words.",
    id: "mncm3Mm6yI",
    description: "Validation error when a workspace name contains profanity or a reserved word",
  },
  slugConflict: {
    defaultMessage: "Unable to create a unique workspace URL right now. Please retry.",
    id: "NIwDVdLvI2",
    description: "Error when workspace slug generation conflicts during onboarding",
  },
  unavailable: {
    defaultMessage:
      "Workspace creation isn't available right now. Contact support if this continues.",
    id: "fyEzPpTPcl",
    description: "Error when workspace creation is not configured on the server",
  },
  missingSlug: {
    defaultMessage: "We created the workspace, but could not prepare its URL. Please retry.",
    id: "xX2Nm+qioI",
    description: "Error when workspace was created without a usable slug",
  },
  createFailed: {
    defaultMessage: "We couldn't create the workspace. Try again.",
    id: "Ipwmhb9bF2",
    description: "Generic error when creating a workspace fails",
  },
});
