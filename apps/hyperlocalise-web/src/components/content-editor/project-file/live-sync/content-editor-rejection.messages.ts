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

export const contentEditorRejectionMessages = defineMessages({
  conflict: {
    defaultMessage:
      "Someone changed this translation after you opened it. Check the new text, then save or approve again.",
    id: "XRAfULHdBK",
    description:
      "Shown when a save is refused because another person changed the translation first; the editor then shows their text",
  },
  sourceChanged: {
    defaultMessage:
      "The source text changed after you opened it. Check the new source, then save or approve again.",
    id: "t8PolhnoJJ",
    description: "Shown when the server refuses a save because the source text changed first",
  },
  locked: {
    defaultMessage: "Not saved: this string is locked. Your text is still here.",
    id: "lXhA5T3ek1",
    description: "Shown when the server refuses a save because the string was locked",
  },
  deleted: {
    defaultMessage: "Not saved: this string was deleted.",
    id: "/nqd7B973/",
    description: "Shown when the server refuses a save or comment because the string was deleted",
  },
  notAllowed: {
    defaultMessage:
      "Not saved: you can't change this. It may be approved or protected, or your access has changed.",
    id: "etB9NoO94x",
    description: "Shown when the server refuses a save or comment for lack of permission",
  },
  refusedBecause: {
    defaultMessage: "Not saved: {reason}",
    id: "t5EiAqp0p1",
    description: "Shown when the server refuses a save. {reason} is the server's explanation",
  },
  refused: {
    defaultMessage: "Not saved: the server refused this change.",
    id: "46PNa6l4FW",
    description: "Shown when the server refuses a save without saying why",
  },
});
