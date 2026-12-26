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

export const markdownEditorMessages = defineMessages({
  placeholder: {
    defaultMessage: "Write, or type / for blocks…",
    id: "fjjjlNCOer",
    description: "Placeholder shown in an empty markdown description editor",
  },
  taskDescriptionAria: {
    defaultMessage: "Task description",
    id: "UU5/+HYaD2",
    description: "Accessible label for the markdown description editor field",
  },
  markdownContentAria: {
    defaultMessage: "Markdown content",
    id: "ECh2wuwOCJ",
    description: "Default accessible label for read-only rendered markdown content",
  },
  noDescription: {
    defaultMessage: "No description",
    id: "++FVhiWhMw",
    description: "Empty state message when a markdown description preview has no content",
  },
  taskDescriptionPreviewAria: {
    defaultMessage: "Task description preview",
    id: "fvXYWA/jR+",
    description: "Accessible label for the read-only markdown description preview",
  },
});
