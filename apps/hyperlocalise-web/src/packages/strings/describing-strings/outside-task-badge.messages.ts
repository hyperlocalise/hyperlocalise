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

export const contentEditorOutsideTaskMessages = defineMessages({
  badge: {
    defaultMessage: "Not in your job",
    id: "XNunNC5k3o",
    description:
      "Badge on a string a translator can read but not edit, because no open job of theirs covers it in this language",
  },
  banner: {
    defaultMessage: "This string isn't in your job for this language, so you can only read it.",
    id: "C/ZFOjeEs6",
    description:
      "Note under a read-only string in the CAT editor, shown to a translator whose open jobs do not cover it in this language",
  },
});
