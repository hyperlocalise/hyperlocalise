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

export const tmAddEntryDialogMessages = defineMessages({
  sourceLocaleHint: {
    defaultMessage: "Set from the entries this memory already has.",
    id: "Z7zaH/LyGB",
    description:
      "Explains where the preselected source locale of a new translation memory entry comes from",
  },
  sourceLocaleProjectHint: {
    defaultMessage: "Set from a project that uses this memory.",
    id: "bS9cCepglY",
    description:
      "Explains that the source locale of a new translation memory entry comes from an attached project",
  },
  keyLabel: {
    defaultMessage: "Key (optional)",
    id: "dQQ4/z2bW2",
    description: "Label of the optional string key field of a new translation memory entry",
  },
  keyHint: {
    defaultMessage: "A string with the same source text and key gets this entry as its best match.",
    id: "DFhAywE/fu",
    description: "Explains what the optional key of a new translation memory entry does",
  },
});
