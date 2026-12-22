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

export const contentEditorPresenceMessages = defineMessages({
  unnamed: {
    defaultMessage: "Someone",
    id: "QuNViO7gDd",
    description: "Stands in for the name of a person in the editor who has not set one",
  },
  onString: {
    defaultMessage: "{names} {count, plural, one {is} other {are}} on this string",
    id: "/03M59If2j",
    description:
      "Read out for the coloured border that shows who else is on a string. {names} is a list of people",
  },
  more: {
    defaultMessage: "+{count}",
    id: "IqaI+qDhCf",
    description: "How many more people are on a string or in a file, after the ones shown",
  },
  alsoEditing: {
    defaultMessage:
      "{names} {count, plural, one {is} other {are}} also editing this string. If you both save, you may have to choose which text to keep.",
    id: "Eu0ILhZEuX",
    description:
      "Warning under a translation field when someone else has typed in the same string. {names} is a list of people",
  },
  inFile: {
    defaultMessage: "Also here: {names}",
    id: "x11kuSda3f",
    description:
      "Label of the avatars in the editor header. {names} lists the other people in the same file and language",
  },
});
