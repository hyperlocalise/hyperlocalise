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

export const fileDropAreaMessages = defineMessages({
  dropFile: {
    defaultMessage: "Drop a file here",
    id: "C2xO+SMeA/",
    description: "Default title of an area that takes one dropped file",
  },
  dropFiles: {
    defaultMessage: "Drop files here",
    id: "SVXKoM2c0G",
    description: "Default title of an area that takes several dropped files",
  },
  dropHeld: {
    defaultMessage: "Drop {count, plural, one {# file} other {# files}} to add",
    id: "K2ijGQ+Y/e",
    description: "Title of a drop area while files are dragged over it, before they are dropped",
  },
  heldNotAccepted: {
    defaultMessage:
      "{count, plural, one {This file can’t be added here} other {Some of these files can’t be added}}",
    id: "w3fVXQ056a",
    description: "Title of a drop area while files of a type it does not take are dragged over it",
  },
  chooseFile: {
    defaultMessage: "Choose file",
    id: "+4tm8x+BFc",
    description: "Button that opens the file picker for one file",
  },
  chooseFiles: {
    defaultMessage: "Choose files",
    id: "s//6EFebd7",
    description: "Button that opens the file picker for several files",
  },
  chooseFolder: {
    defaultMessage: "Choose folder",
    id: "u5IAh7M8S8",
    description: "Button that opens the file picker for a folder and adds every file in it",
  },
  unsupportedType: {
    defaultMessage: "{name} isn’t a supported file type.",
    id: "ryph7hxoVt",
    description: "Error when a chosen or dropped file has a type that is not accepted",
  },
  tooLarge: {
    defaultMessage: "{name} is larger than {limit}.",
    id: "5trNHyBklI",
    description:
      "Error when a chosen or dropped file is too large. limit is a formatted size such as 25 MB",
  },
  empty: {
    defaultMessage: "{name} is empty.",
    id: "5dGgoT6w+4",
    description: "Error when a chosen or dropped file has no content",
  },
  tooManyFiles: {
    defaultMessage: "Add up to {count, plural, one {# file} other {# files}} at a time.",
    id: "5iBfZUBCTO",
    description: "Error when more files were dropped than can be added",
  },
  notAdded: {
    defaultMessage: "Couldn't add {name}.",
    id: "zp2Z1KeHWZ",
    description: "Error when a chosen or dropped file was refused for another reason",
  },
  added: {
    defaultMessage: "{count, plural, one {{name} added} other {# files added}}",
    id: "GNrBqwyrDJ",
    description: "Announced to screen readers after files were chosen or dropped",
  },
  removeFile: {
    defaultMessage: "Remove {name}",
    id: "0xQrvxvmj9",
    description: "Accessible label for the button that removes a chosen file",
  },
});
