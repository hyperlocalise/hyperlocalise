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

export const insertingBlocksMessages = defineMessages({
  slashEmpty: {
    defaultMessage: "No matching blocks",
    id: "lUH3RGUMfU",
    description: "Empty state when slash command filter matches nothing",
  },
  slashMenuName: {
    defaultMessage: "Blocks to insert",
    id: "34bqxXCUzz",
    description: "Name of the / menu in the text editor, for screen readers",
  },
  slashHeading1Title: {
    defaultMessage: "Heading 1",
    id: "sQepOjPr4u",
    description: "Slash menu item for a level-1 heading",
  },
  slashHeading2Title: {
    defaultMessage: "Heading 2",
    id: "tZ64yYuboY",
    description: "Slash menu item for a level-2 heading",
  },
  slashHeading3Title: {
    defaultMessage: "Heading 3",
    id: "1KXz+b/LeX",
    description: "Slash menu item for a level-3 heading",
  },
  slashBulletListTitle: {
    defaultMessage: "Bulleted list",
    id: "eB3Kj7/0av",
    description: "Slash menu item for a bullet list",
  },
  slashOrderedListTitle: {
    defaultMessage: "Numbered list",
    id: "sZ3Qm/SOaW",
    description: "Slash menu item for a numbered list",
  },
  slashTaskListTitle: {
    defaultMessage: "Checklist",
    id: "bKVGEe8Imh",
    description: "Slash menu item for a task checklist",
  },
  slashBlockquoteTitle: {
    defaultMessage: "Quote",
    id: "/AAFYQZiFS",
    description: "Slash menu item for a blockquote",
  },
  slashCodeBlockTitle: {
    defaultMessage: "Code block",
    id: "UfyoQ9IKvC",
    description: "Slash menu item for a fenced code block",
  },
  slashLinkTitle: {
    defaultMessage: "Link",
    id: "YyO52dNKVM",
    description: "Slash menu item for inserting a hyperlink",
  },
  slashImageTitle: {
    defaultMessage: "Image",
    id: "roHaMHNwoS",
    description: "Slash menu item for inserting an image",
  },
});
