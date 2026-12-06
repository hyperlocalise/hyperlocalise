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

export const workflowListBlockMessages = defineMessages({
  insertList: {
    defaultMessage: "Insert a list into {label}",
    id: "6I7PLSwdg+",
    description:
      "Accessible name of the button that puts a list from an earlier workflow step, such as the files of a sync, into a message; {label} is the setting",
  },
  insertListTitle: {
    defaultMessage: "Insert a list, one line for each item",
    id: "hMS5zk7PY9",
    description:
      "Tooltip of the button that puts a list from an earlier workflow step into a message",
  },
  insertListSearch: {
    defaultMessage: "Find a list",
    id: "HzcZnMR0ZB",
    description: "Search box of the menu that lists the lists earlier workflow steps give",
  },
  insertListEmpty: {
    defaultMessage: "No lists from earlier steps.",
    id: "oyLbmjEfd4",
    description: "Shown when the menu of lists from earlier workflow steps has nothing to list",
  },
  insertListHelp: {
    defaultMessage:
      "Pick what each line shows. The message shows the first {limit, number} and then how many more there are.",
    id: "wOngNFwVsy",
    description:
      "Help at the foot of the menu that puts a list into a message; limit is how many items are shown",
  },
  listHeading: {
    defaultMessage: "{step} › {list}",
    id: "2lbDMyBZBj",
    description:
      "Heading of a list in the Insert list menu; step is the workflow step's name and list is the list's name, such as 'Source upload › files'",
  },
  listStartStep: {
    defaultMessage: "For each of {step}",
    id: "WMjk/Q2RMY",
    description:
      "First part of the pill that opens a list block in a message; step is the workflow step that gives the list, so the pill reads 'For each of Source upload › files'",
  },
  listStartStepless: {
    defaultMessage: "For each of",
    id: "J4a+RB/Cle",
    description:
      "First part of the pill that opens a list block in a message, when the step that gives the list is not known",
  },
  listStartField: {
    defaultMessage: "{list} (first {limit, number})",
    id: "+M39qekeaB",
    description:
      "Second part of the pill that opens a list block; list is the list's name and limit is how many items the message shows",
  },
  listStartTitle: {
    defaultMessage:
      "Start of a list: the lines up to “End of list” are repeated for each item of {reference}.",
    id: "a2xS95vT6s",
    description:
      "Tooltip of the pill that opens a list block in a message; reference is the step and list, such as 'Source upload › files'",
  },
  listEnd: {
    defaultMessage: "End of list",
    id: "4QaYODaa1p",
    description: "The pill that closes a list block in a message",
  },
  listItemStep: {
    defaultMessage: "Item",
    id: "SD1KslmO3Q",
    description:
      "First part of the pill that reads a field of the current item inside a list block, so the pill reads 'Item › name'",
  },
  listItemWhole: {
    defaultMessage: "value",
    id: "xMHvmvjclq",
    description:
      "Second part of the pill that prints the current item of a list block itself, so the pill reads 'Item › value'",
  },
  listItemTitle: {
    defaultMessage: "{field} of the list item this line is for",
    id: "3QQCUtg+VD",
    description:
      "Tooltip of the pill that reads a field of the current item inside a list block; field is the field's name",
  },
});
