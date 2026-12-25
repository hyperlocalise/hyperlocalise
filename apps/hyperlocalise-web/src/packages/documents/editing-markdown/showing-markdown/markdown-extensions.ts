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
import type { Extensions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

/** The markdown that the editor and the reading view both understand. */
export const markdownBaseExtensions = [
  StarterKit,
  Link.configure({
    openOnClick: false,
    linkOnPaste: true,
    protocols: ["http", "https", "mailto", "mention"],
    HTMLAttributes: {
      // Mentions are handled in-app; avoid browser opening mention: in a new tab.
      // External http(s) links still navigate via the browser default (same tab).
      target: null,
    },
    isAllowedUri: (url, ctx) => {
      try {
        if (url.startsWith("mention:")) {
          return true;
        }
        return ctx.defaultValidate(url);
      } catch {
        return false;
      }
    },
  }),
  TaskList.configure({
    HTMLAttributes: {
      class: "markdown-task-list",
    },
  }),
  TaskItem.configure({
    nested: true,
    HTMLAttributes: {
      class: "markdown-task-item",
    },
  }),
  Image.configure({
    inline: false,
    allowBase64: false,
  }),
  // Without it a table is read as one paragraph, and saved as one line of text.
  TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
  Markdown,
] as unknown as Extensions;
