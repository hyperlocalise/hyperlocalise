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

export const shortcutsMessages = defineMessages({
  title: {
    defaultMessage: "Keyboard shortcuts",
    id: "5gHbkRzWMC",
    description: "Title of the list of keyboard shortcuts, and of the menu items that open it",
  },
  description: {
    defaultMessage: "The shortcuts for this page come first.",
    id: "zI2neCd+6+",
    description: "Description of the list of keyboard shortcuts",
  },
  search: {
    defaultMessage: "Search shortcuts",
    id: "2rdhzC0+hJ",
    description: "Label and placeholder of the search box in the list of keyboard shortcuts",
  },
  noResults: {
    defaultMessage: "No shortcuts match “{query}”.",
    id: "kbYwbv/Q2c",
    description: "Shown in the list of keyboard shortcuts when the search finds nothing",
  },
  followedBy: {
    defaultMessage: "then",
    id: "0b2vuOoOCY",
    description: "Between two keys pressed one after the other, as in: G then I",
  },
  or: {
    defaultMessage: "or",
    id: "+IPEesyS0u",
    description: "Between two key combinations that do the same thing",
  },
  everywhere: {
    defaultMessage: "Everywhere",
    id: "ezZsxGNpEw",
    description: "Heading for the keyboard shortcuts that work on every page",
  },
  thisPage: {
    defaultMessage: "This page",
    id: "uqyMtoFgtw",
    description: "Heading for the keyboard shortcuts that work on the current page",
  },
  openList: {
    defaultMessage: "Show keyboard shortcuts",
    id: "ZN/pF46ZVN",
    description: "Keyboard shortcut that opens the list of keyboard shortcuts",
  },
  holdToReveal: {
    defaultMessage: "Hold {key} to see shortcuts next to buttons.",
    id: "ZL+JpZTSXX",
    description:
      "Tip in the list of keyboard shortcuts. {key} is the Command key on Mac or Ctrl elsewhere",
  },
  singleKeys: {
    defaultMessage: "Single-key shortcuts",
    id: "4ViBM8PnMr",
    description:
      "Switch that turns off keyboard shortcuts that are one key without Ctrl, Command or Alt",
  },
});
