"use client";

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

export const contentEditorSegmentTagsMessages = defineMessages({
  comments: {
    defaultMessage: "{count, plural, one {# comment} other {# comments}}",
    id: "2TBKHXuFzx",
    description: "Chip on a string in the editor with how many comments it has",
  },
  issues: {
    defaultMessage: "{count, plural, one {# issue} other {# issues}}",
    id: "e446Dyxh6h",
    description: "Chip on a string in the editor with how many open issues it has",
  },
});
