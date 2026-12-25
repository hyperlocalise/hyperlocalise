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

export const editingWorkflowsMessages = defineMessages({
  previewBadge: {
    defaultMessage: "Preview",
    id: "4LzDIQaYVP",
    description: "Badge indicating the visual editor is a prototype",
  },
  playgroundBadge: {
    defaultMessage: "Playground",
    id: "TzH92UpIsI",
    description: "Badge indicating the visual editor is an interactive playground",
  },
  editorTab: {
    defaultMessage: "Editor",
    id: "sHEScxEFix",
    description: "Top chrome tab for the visual workflow canvas",
  },
  executionsTab: {
    defaultMessage: "Executions",
    id: "hVILFAmMot",
    description: "Top chrome tab for workflow run history",
  },
  previewOnly: {
    defaultMessage: "Preview only",
    id: "1e+6Te6bCx",
    description: "Tooltip for disabled save, share, and inactive controls",
  },
  inactiveLabel: {
    defaultMessage: "Inactive",
    id: "tZkO4BrIat",
    description: "Disabled workflow active-state toggle label",
  },
  activeLabel: {
    defaultMessage: "Active",
    id: "EOnZA0Blf8",
    description: "Label when a visual workflow is active and receiving production triggers",
  },
  pausedLabel: {
    defaultMessage: "Paused",
    id: "wO5LCBiwAW",
    description: "Badge label when a visual workflow is paused",
  },
  save: {
    defaultMessage: "Save",
    id: "U87kn4cxmh",
    description: "Save button in visual workflow chrome",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "4JSF3BIeDZ",
    description: "Save button label while a visual workflow is being saved",
  },
  exportMenu: {
    defaultMessage: "Export",
    id: "besNXCgM6P",
    description: "Button that opens the menu for copying or downloading the workflow JSON",
  },
  exportJson: {
    defaultMessage: "Export JSON",
    id: "NgrKv0XV5y",
    description: "Button that downloads the canonical workflow JSON",
  },
  copyJson: {
    defaultMessage: "Copy JSON",
    id: "/9ZwuXxQ/T",
    description: "Button that copies canonical workflow JSON to the clipboard",
  },
  copiedJson: {
    defaultMessage: "Copied",
    id: "1bqb1Sak4M",
    description: "Confirmation after copying workflow JSON",
  },
  workflowNameLabel: {
    defaultMessage: "Workflow name",
    id: "rkvIw30td+",
    description: "Accessible label for the editable workflow name field",
  },
  stepPanel: {
    defaultMessage: "Workflow steps",
    id: "NUsQy/82EP",
    description: "Accessible name of the side panel where people pick and set up workflow steps",
  },
  deleteWorkflow: {
    defaultMessage: "Delete",
    id: "nqnh5BEInQ",
    description: "Button that deletes the current visual workflow",
  },
  undoTooltip: {
    defaultMessage: "Undo {action}",
    id: "h9hqEywbg6",
    description:
      "Tooltip of the visual editor's undo button; {action} is what the step did, such as 'adding a step'",
  },
  redoTooltip: {
    defaultMessage: "Redo {action}",
    id: "zfWAg4fbJG",
    description:
      "Tooltip of the visual editor's redo button; {action} is what the step did, such as 'adding a step'",
  },
  undoNothing: {
    defaultMessage: "Nothing to undo",
    id: "bwvCqV1CkU",
    description: "Tooltip of the visual editor's undo button when there is no step to take back",
  },
  redoNothing: {
    defaultMessage: "Nothing to redo",
    id: "2Gc1+aVeLn",
    description: "Tooltip of the visual editor's redo button when there is no step to put back",
  },
  undoActionAdd: {
    defaultMessage: "{count, plural, one {adding a step} other {adding # steps}}",
    id: "+HijiNTvvx",
    description: "What an undo step did, after 'Undo' or 'Redo': nodes were added to the workflow",
  },
  undoActionRemove: {
    defaultMessage: "{count, plural, one {removing a step} other {removing # steps}}",
    id: "mcpumDgw0v",
    description:
      "What an undo step did, after 'Undo' or 'Redo': nodes were removed from the workflow",
  },
  undoActionConnect: {
    defaultMessage: "connecting steps",
    id: "Fm7MxbuOiN",
    description: "What an undo step did, after 'Undo' or 'Redo': an edge was added",
  },
  undoActionDisconnect: {
    defaultMessage: "disconnecting steps",
    id: "t5xBIlTLwl",
    description: "What an undo step did, after 'Undo' or 'Redo': an edge was removed",
  },
  undoActionMove: {
    defaultMessage: "{count, plural, one {moving a step} other {moving # steps}}",
    id: "ZZerbQkD+z",
    description: "What an undo step did, after 'Undo' or 'Redo': nodes were moved on the canvas",
  },
  undoActionConfigure: {
    defaultMessage: "changing a step's settings",
    id: "gl6BIyGKNo",
    description: "What an undo step did, after 'Undo' or 'Redo': a node's settings were changed",
  },
  undoActionRetype: {
    defaultMessage: "changing a step's type",
    id: "enQcoq4887",
    description: "What an undo step did, after 'Undo' or 'Redo': a node was given another type",
  },
  undoActionRename: {
    defaultMessage: "renaming the workflow",
    id: "WdGY58H2dj",
    description: "What an undo step did, after 'Undo' or 'Redo': the workflow's name was changed",
  },
  undoActionEdit: {
    defaultMessage: "the last change",
    id: "8MkwvIyeaM",
    description:
      "What an undo step did, after 'Undo' or 'Redo', when it changed several things at once",
  },
  undoActionAssistant: {
    defaultMessage: "the assistant's changes",
    id: "5dSB/hCLGx",
    description:
      "What an undo step did, after 'Undo' or 'Redo': the assistant changed the workflow",
  },
});
