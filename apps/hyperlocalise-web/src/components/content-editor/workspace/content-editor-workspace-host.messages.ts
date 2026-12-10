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

export const contentEditorWorkspaceHostMessages = defineMessages({
  workspaceLabel: {
    defaultMessage: "Editor panels",
    id: "twDkCHeCv4",
    description: "Accessible name of the content editor area that holds the movable panels",
  },
  collapsePanel: {
    defaultMessage: "Collapse panel",
    id: "mxnFiDwwYg",
    description: "Button that tucks an open content editor side panel away",
  },
  expandPanel: {
    defaultMessage: "Expand panel",
    id: "GY4dp8qLG4",
    description: "Button that opens a collapsed content editor side panel",
  },
  railTabOpen: {
    defaultMessage: "{panel} · click to open, drag to move",
    id: "gBKgJqskMU",
    description:
      "Tooltip on a content editor panel's icon in a side rail while the panel is tucked away or in the background",
  },
  railTabTuck: {
    defaultMessage: "{panel} · click to tuck into the rail, drag to move",
    id: "ReJb0wz9ib",
    description:
      "Tooltip on the icon of the content editor panel that is open in a side rail; clicking it hides the panel",
  },
  emptyPanel: {
    defaultMessage: "Drag a panel here",
    id: "sApDsS8/PK",
    description: "Shown in an empty content editor panel area that panels can be dropped into",
  },
  layoutMenu: {
    defaultMessage: "Layout options",
    id: "LzMNgbmgd9",
    description: "Button that opens the menu for resetting or undoing the content editor layout",
  },
  undoLayoutChange: {
    defaultMessage: "Undo layout change",
    id: "HPn6nB8jWU",
    description: "Menu item that undoes the last move, collapse or other change to the panels",
  },
  resetLayout: {
    defaultMessage: "Reset layout",
    id: "x3MKWNzK6O",
    description: "Menu item that puts every content editor panel back where it started",
  },
});
