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

export const visualWorkflowEditorMessages = defineMessages({
  duplicateNodes: {
    defaultMessage: "Duplicate",
    id: "xdd2UBxiby",
    description: "Shortcut label for duplicating the selected workflow steps",
  },
  httpAuthToken: {
    defaultMessage: "Credential ID",
    id: "LDHGi8vihl",
    description: "HTTP node auth token label",
  },
  aiModelSlot: {
    defaultMessage: "Chat model",
    id: "m0gQ9lgLTM",
    description: "Disabled AI node slot label for a chat model",
  },
  aiToolsSlot: {
    defaultMessage: "Tools",
    id: "4nvKEU8P6F",
    description: "Disabled AI node slot label for tools",
  },
  stubSlotHint: {
    defaultMessage: "Uses the workspace AI Engine.",
    id: "GOCzWjzueG",
    description: "Hint under disabled AI agent configuration slots",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the workflow",
    id: "6+mpSMVi2J",
    description: "Toast when saving a visual workflow fails",
  },
  statusConflict: {
    defaultMessage: "This workflow was changed somewhere else. Reload to get the latest version.",
    id: "9Z4RmfuZsn",
    description:
      "Toast when publishing or pausing a visual workflow fails because another save happened first",
  },
  statusReload: {
    defaultMessage: "Reload",
    id: "94Z/BEkYHW",
    description: "Toast action that reloads the visual workflow after a conflicting save",
  },
  statusInvalidGraph: {
    defaultMessage: "Fix the issues in the workflow before publishing.",
    id: "b8ye1senrU",
    description: "Toast when publishing a visual workflow fails because its graph has issues",
  },
  statusInvalidTrigger: {
    defaultMessage:
      "Use a schedule, GitHub, source upload, job changed, or webhook trigger before activating.",
    id: "ZQ3jq911qr",
    description:
      "Toast when activating a visual workflow fails because its trigger only runs manually",
  },
  githubRepositoryId: {
    defaultMessage: "GitHub repository ID",
    id: "a1/Cklodwn",
    description: "Label for GitHub installation repository id on trigger node",
  },
  sourceUploadProjectId: {
    defaultMessage: "Project ID (optional)",
    id: "ImtoSoLxJY",
    description: "Optional project filter for source upload trigger",
  },
  publishFailed: {
    defaultMessage: "Couldn't publish the workflow",
    id: "jjhpc3qm/4",
    description:
      "Title of the notice under the workflow editor header when turning a workflow on, or saving one that is on, fails to publish it",
  },
  pauseFailed: {
    defaultMessage: "Couldn't pause the workflow",
    id: "4i4TD/XO/+",
    description:
      "Title of the notice under the workflow editor header when turning a workflow off fails",
  },
});
