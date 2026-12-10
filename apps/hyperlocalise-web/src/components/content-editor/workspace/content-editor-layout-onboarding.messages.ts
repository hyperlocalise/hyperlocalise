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

export const contentEditorLayoutOnboardingMessages = defineMessages({
  pickerTitle: {
    defaultMessage: "How do you like to work?",
    id: "W0SxnlFLKU",
    description:
      "Content editor: title of the card shown the first time someone opens the editor, asking them to pick a starting layout",
  },
  pickerDescription: {
    defaultMessage:
      "Pick a starting layout. You can move any panel later, or come back here from Layout.",
    id: "l4GaBaVjSf",
    description:
      "Content editor: text under the title of the first-run card that offers starting layouts",
  },
  pickerChoice: {
    defaultMessage: "{name}: {hint}",
    id: "NzOzVmGk5P",
    description:
      "Content editor: accessible name of a starting layout on the first-run card. {name} is the layout's name and {hint} says when it fits",
  },
  tourCenterTitle: {
    defaultMessage: "This is where you translate",
    id: "NtbpfOImxq",
    description: "Content editor layout tour, step 1: title pointing at the main editing area",
  },
  tourCenterBody: {
    defaultMessage: "It always stays here, whatever you do with the panels around it.",
    id: "bO1un8bDit",
    description: "Content editor layout tour, step 1: text pointing at the main editing area",
  },
  tourPanelsTitle: {
    defaultMessage: "Your tools live in panels",
    id: "Vprw7FJb/a",
    description:
      "Content editor layout tour, step 2: title pointing at a panel tab such as TM or QA",
  },
  tourPanelsBody: {
    defaultMessage:
      "Click a tab or rail icon to switch. Click the open icon again to tuck the sidebar into its rail. Drag any tab or icon to move it.",
    id: "ZXQskGZaN1",
    description: "Content editor layout tour, step 2: how to switch, tuck away and move panels",
  },
  tourLayoutTitle: {
    defaultMessage: "Change everything from Layout",
    id: "P4lZ2wXXGE",
    description: "Content editor layout tour, step 3: title pointing at the Layout button",
  },
  tourLayoutBody: {
    defaultMessage: "Starting layouts, row size, hidden panels and reset are all here.",
    id: "/20MPik6l5",
    description: "Content editor layout tour, step 3: what the Layout menu holds",
  },
  skipTour: {
    defaultMessage: "Skip tour",
    id: "5i+b6E81fD",
    description: "Content editor layout tour: button that ends the tour early",
  },
  tabHint: {
    defaultMessage: "Drag to move · ⋯ for more",
    id: "vJYSH/I7Yd",
    description:
      "Content editor: tooltip on a panel tab, shown until the person has moved a panel once. ⋯ is the panel's menu button",
  },
  nudge: {
    defaultMessage: "Switching between {first} and {second} a lot? Show them side by side.",
    id: "hIcmDCAi94",
    description:
      "Content editor: offer shown once after someone switches between the same two panel tabs several times. {first} and {second} are panel names such as TM and QA",
  },
  nudgeAccept: {
    defaultMessage: "Show side by side",
    id: "nkU15KTBDC",
    description: "Content editor: button that places the two panels next to each other",
  },
  nudgeDecline: {
    defaultMessage: "Not now",
    id: "5fD3E59DbW",
    description: "Content editor: button that closes the offer to show two panels side by side",
  },
});
