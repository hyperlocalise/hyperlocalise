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

export const messageChipMessages = defineMessages({
  missingFromTranslation: {
    defaultMessage: "Missing in the translation",
    id: "EKKe83+bWg",
    description:
      "Tooltip and hidden text of a red chip in the source text: the translation lacks this tag or placeholder",
  },
  notInSource: {
    defaultMessage: "Not in the source",
    id: "wA+lY+8i+b",
    description:
      "Tooltip and hidden text of a red chip in a translation: the source text has no such tag or placeholder",
  },
});
