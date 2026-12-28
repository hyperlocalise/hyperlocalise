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

export const contentEditorSourceChangedMessages = defineMessages({
  badge: {
    defaultMessage: "Source changed",
    id: "L7+Dj9jnqz",
    description:
      "Badge on a CAT segment whose source text changed after its translation was written or approved",
  },
  tooltip: {
    defaultMessage:
      "The source text changed after this translation was written. Check it, then save or approve it again.",
    id: "YaLYVZm1d5",
    description: "Tooltip on the CAT segment badge for a translation whose source text changed",
  },
  fileTooltip: {
    defaultMessage:
      "The source file changed after this translation was made. Check it, then replace it or approve it again.",
    id: "40w0XWIx8F",
    description:
      "Tooltip on the badge of a translated image or video whose source image or video changed",
  },
});
