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

export const contentEditorLayoutMessages = defineMessages({
  layoutButton: {
    defaultMessage: "Arrange panels",
    id: "iIh4FMRU1+",
    description:
      "Content editor View menu item that opens the starting layouts, the panels to show, and lock, undo and reset for the panel arrangement",
  },
  startingLayouts: {
    defaultMessage: "Starting layouts",
    id: "K9b/dWi+lK",
    description: "Heading above the list of ready-made content editor layouts in the Layout menu",
  },
  presetSidebarsHint: {
    defaultMessage: "Files on the left, your tools on the right",
    id: "EWdf5Yi0rF",
    description: "One-line description of the Sidebars content editor layout",
  },
  presetGridContext: {
    defaultMessage: "Grid + context",
    id: "m2WcecKhSy",
    description:
      "Name of the content editor layout with context above the string grid and tools on the right",
  },
  presetGridContextHint: {
    defaultMessage: "Context above the strings, tools on the right",
    id: "tIkXN/mq2v",
    description: "One-line description of the Grid + context content editor layout",
  },
  presetReview: {
    defaultMessage: "Review",
    id: "VjykL9Ga5m",
    description: "Name of the content editor layout for reviewing, with QA and comments below",
  },
  presetReviewHint: {
    defaultMessage: "QA and comments side by side below the strings",
    id: "RShePvTGA8",
    description: "One-line description of the Review content editor layout",
  },
  presetVisualHint: {
    defaultMessage: "The file in the middle, its context beside it",
    id: "PV241xmO66",
    description: "One-line description of the Visual content editor layout",
  },
  presetAllLanguagesHint: {
    defaultMessage: "Every language in one grid",
    id: "ZYHW4LCRK/",
    description: "One-line description of the All languages content editor layout",
  },
  panels: {
    defaultMessage: "Panels",
    id: "M47MDRCGbW",
    description:
      "Layout menu item that opens the checklist of content editor panels; unchecked panels are hidden",
  },
  help: {
    defaultMessage: "Help",
    id: "MsP2r78tdg",
    description:
      "Layout menu item that opens help for the content editor layout: change starting layout, tour, help page",
  },
  lockLayout: {
    defaultMessage: "Lock layout",
    id: "DulZj61iTR",
    description:
      "Layout menu checkbox that stops content editor panels from being dragged or closed",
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
  changeStartingLayout: {
    defaultMessage: "Change starting layout",
    id: "nxH8YzSjk2",
    description:
      "Layout menu item that reopens the card for picking a starting layout of the content editor",
  },
  takeTour: {
    defaultMessage: "Take the layout tour",
    id: "iM4clet/ts",
    description: "Layout menu item that replays the short tour of the content editor layout",
  },
  learnMore: {
    defaultMessage: "Learn more",
    id: "9Wy/ObsrtW",
    description: "Layout menu link to the help page about customising the content editor layout",
  },
  panelMenu: {
    defaultMessage: "{panel} options",
    id: "oR7C1YSUb8",
    description:
      "Accessible name of the ⋯ button on a content editor panel that opens Move to, Collapse and Hide",
  },
  openPage: {
    defaultMessage: "Open {panel} page",
    id: "0g5R1D2a4Q",
    description:
      "Item in a content editor panel's menu that leaves the editor for the page that shows the same thing in full. {panel} is the panel's name, such as Files.",
  },
  moveTo: {
    defaultMessage: "Move to",
    id: "SjicdKi4pP",
    description: "Panel menu item that opens the list of places a content editor panel can move to",
  },
  slotLeft: {
    defaultMessage: "Left sidebar",
    id: "590MOCWDxA",
    description: "Name of the place along the left of the content editor that panels can move to",
  },
  slotRight: {
    defaultMessage: "Right sidebar",
    id: "kU7nIVpAhl",
    description: "Name of the place along the right of the content editor that panels can move to",
  },
  slotTop: {
    defaultMessage: "Top panel",
    id: "+09uxhxSIh",
    description: "Name of the place along the top of the content editor that panels can move to",
  },
  slotBottom: {
    defaultMessage: "Bottom panel",
    id: "UYkLi/lURD",
    description: "Name of the place along the bottom of the content editor that panels can move to",
  },
  collapse: {
    defaultMessage: "Collapse",
    id: "PkmHuihpPR",
    description: "Panel menu item that tucks a content editor panel into its rail or bar",
  },
  hide: {
    defaultMessage: "Hide",
    id: "ai3V+TaU6N",
    description:
      "Panel menu item that hides a content editor panel; it can be shown again from the Layout menu",
  },
  hidePanel: {
    defaultMessage: "Hide {panel}",
    id: "dFceO2Ft7y",
    description:
      "Button on a content editor panel's tab that hides the panel; it can be shown again from the Layout menu",
  },
  changeMovedLeft: {
    defaultMessage: "{panel} moved to the left sidebar",
    id: "b9lchND2gR",
    description: "Toast after a content editor panel moved to the left sidebar",
  },
  changeMovedRight: {
    defaultMessage: "{panel} moved to the right sidebar",
    id: "905Rooa6Df",
    description: "Toast after a content editor panel moved to the right sidebar",
  },
  changeMovedTop: {
    defaultMessage: "{panel} moved to the top panel",
    id: "5swI6NHLAw",
    description: "Toast after a content editor panel moved to the top panel",
  },
  changeMovedBottom: {
    defaultMessage: "{panel} moved to the bottom panel",
    id: "4FlHUPOJdh",
    description: "Toast after a content editor panel moved to the bottom panel",
  },
  changeMovedSomewhere: {
    defaultMessage: "{panel} moved",
    id: "g64qQl57i2",
    description: "Toast after a content editor panel moved",
  },
  changeBeside: {
    defaultMessage: "{panel} moved next to {other}",
    id: "MaJT/+wPMj",
    description: "Toast after a content editor panel was placed beside another panel",
  },
  changeJoined: {
    defaultMessage: "{panel} added as a tab next to {other}",
    id: "Pg7FC6RuIR",
    description: "Toast after a content editor panel was added as a tab beside another panel",
  },
  changeFloated: {
    defaultMessage: "{panel} now floats above the editor",
    id: "9SZRw4E/kS",
    description: "Toast after a content editor panel was pulled out to float above the others",
  },
  changePoppedOut: {
    defaultMessage: "{panel} opened in a new window",
    id: "/tK9X5CdPX",
    description: "Toast after a content editor panel moved to its own browser window",
  },
  changeHidden: {
    defaultMessage: "{panel} hidden. Show it again from View.",
    id: "8dG5A7zUii",
    description: "Toast after a content editor panel was hidden",
  },
  changeShown: {
    defaultMessage: "{panel} shown",
    id: "FsBZjQSoST",
    description: "Toast after a hidden content editor panel was shown again",
  },
  changePreset: {
    defaultMessage: "Layout changed to {preset}",
    id: "bltD6s0fD+",
    description: "Toast after a starting layout was picked; preset is its name, such as Grid",
  },
  changeReset: {
    defaultMessage: "Layout reset",
    id: "3U6kdfYYG7",
    description: "Toast after the content editor layout was put back to where it started",
  },
  changeOther: {
    defaultMessage: "Layout changed",
    id: "qfyufrPlMk",
    description: "Toast after a change to the content editor panels",
  },
  undo: {
    defaultMessage: "Undo",
    id: "62sEofKppY",
    description: "Toast button that undoes the content editor layout change it describes",
  },
  lockedToast: {
    defaultMessage: "The layout is locked",
    id: "JKAfjCLPjr",
    description: "Toast when someone tries to drag or close a panel while the layout is locked",
  },
  unlock: {
    defaultMessage: "Unlock",
    id: "n9En4sve21",
    description: "Toast button that unlocks the content editor layout so panels can move again",
  },
});

export const contentEditorWorkspaceViewModeMessages = defineMessages({
  multilingualView: {
    defaultMessage: "Multilingual",
    id: "vB15JCGjFn",
    description: "CAT view with a column for each language",
  },
  viewModeAria: {
    defaultMessage: "Content Editor view mode",
    id: "TEw3QR5zHs",
    description: "Accessible label for the Content Editor view mode switcher",
  },
  sideBySideView: {
    defaultMessage: "Side by side",
    id: "EkIRMNMq59",
    description: "CAT workspace view mode with source and translation columns",
  },
  fileView: {
    defaultMessage: "File view",
    id: "aHtGik8gUy",
    description: "CAT workspace view mode that previews source and translated files side by side",
  },
});
