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

/*
 * Where a dragged panel will land, in everyday words: panels and the editor, never tabsets
 * or docking. Sides are sides of the screen, also in right-to-left languages.
 */
export const contentEditorWorkspaceCompassMessages = defineMessages({
  addAsTab: {
    defaultMessage: "Add as a tab in {panel}",
    id: "uhPF9UBvpa",
    description:
      "Content editor: caption while dragging a panel over a target that adds it as a tab next to another panel. {panel} is that panel's name, such as TM",
  },
  above: {
    defaultMessage: "Above {panel}",
    id: "y1PtdJTpSc",
    description:
      "Content editor: caption while dragging a panel over a target that places it above another panel. {panel} is that panel's name, such as Grid",
  },
  below: {
    defaultMessage: "Below {panel}",
    id: "FhrewQJKCu",
    description:
      "Content editor: caption while dragging a panel over a target that places it below another panel. {panel} is that panel's name, such as Grid",
  },
  leftOf: {
    defaultMessage: "Next to {panel}, on the left",
    id: "LCxqLzthCe",
    description:
      "Content editor: caption while dragging a panel over a target that places it to the left of another panel. {panel} is that panel's name, such as Grid",
  },
  rightOf: {
    defaultMessage: "Next to {panel}, on the right",
    id: "9Q7A72m/Ta",
    description:
      "Content editor: caption while dragging a panel over a target that places it to the right of another panel. {panel} is that panel's name, such as Grid",
  },
  intoLeftRail: {
    defaultMessage: "Into the left rail",
    id: "HxPrAdffi9",
    description:
      "Content editor: caption while dragging a panel over the strip of panel icons on the left side of the editor",
  },
  intoRightRail: {
    defaultMessage: "Into the right rail",
    id: "32VcPpfwuV",
    description:
      "Content editor: caption while dragging a panel over the strip of panel icons on the right side of the editor",
  },
  alongLeft: {
    defaultMessage: "Along the left of the editor",
    id: "FDkOkcZN6A",
    description:
      "Content editor: caption while dragging a panel over a target that places it along the whole left side of the editor",
  },
  alongRight: {
    defaultMessage: "Along the right of the editor",
    id: "JQHG7aaM4Q",
    description:
      "Content editor: caption while dragging a panel over a target that places it along the whole right side of the editor",
  },
  alongTop: {
    defaultMessage: "Along the top of the editor",
    id: "fUw5O0Pipa",
    description:
      "Content editor: caption while dragging a panel over a target that places it along the whole top of the editor",
  },
  alongBottom: {
    defaultMessage: "Along the bottom of the editor",
    id: "RDivfPmCMX",
    description:
      "Content editor: caption while dragging a panel over a target that places it along the whole bottom of the editor",
  },
  dragHint: {
    defaultMessage: "Drop on a target to place the panel. Esc cancels.",
    id: "ObE8gk4Gy9",
    description:
      "Content editor: hint shown the first time someone drags a panel, at the top of the editor",
  },
  keyboardMoveStart: {
    defaultMessage:
      "Moving {panel}. Use the arrow keys to choose where it goes, then press Enter. Esc cancels.",
    id: "p8tTh4rXZ6",
    description:
      "Content editor: screen reader announcement when someone starts moving a panel with the keyboard. {panel} is the panel's name",
  },
  keyboardMoveUnavailable: {
    defaultMessage: "{panel} can't be moved anywhere.",
    id: "2svba25U81",
    description:
      "Content editor: screen reader announcement when a panel can't be moved with the keyboard. {panel} is the panel's name",
  },
  keyboardMoveTarget: {
    defaultMessage: "{place}. {position} of {count}.",
    id: "zzKnktXE9T",
    description:
      "Content editor: screen reader announcement while choosing where to move a panel with the keyboard. {place} is where it would go, such as Below Grid; {position} and {count} are numbers",
  },
  keyboardMoveDrop: {
    defaultMessage: "Moved {panel}. {place}.",
    id: "NwYu8JQQqQ",
    description:
      "Content editor: screen reader announcement after a panel is moved with the keyboard. {panel} is the panel's name; {place} is where it went, such as Below Grid",
  },
  keyboardMoveCancel: {
    defaultMessage: "{panel} stays where it was.",
    id: "GBLwe0q6cq",
    description:
      "Content editor: screen reader announcement when moving a panel with the keyboard is cancelled. {panel} is the panel's name",
  },
});
