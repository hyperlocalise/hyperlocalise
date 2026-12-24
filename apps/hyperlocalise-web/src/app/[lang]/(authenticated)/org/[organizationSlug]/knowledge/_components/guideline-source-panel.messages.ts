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

export const guidelineSourcePanelMessages = defineMessages({
  title: {
    defaultMessage: "Linked page",
    id: "vTK77+jC3O",
    description: "Heading of the panel about the Notion page a guideline takes its text from",
  },
  hint: {
    defaultMessage:
      "The guideline takes its text from this page and is checked every hour. To change the text, edit the page in Notion.",
    id: "OaU8OCGDkc",
    description: "Explains a guideline that follows a Notion page",
  },
  brokenHint: {
    defaultMessage:
      "The guideline keeps its last text, and translations still use it. Fix the page in Notion and check again, or unlink the page to edit the text here.",
    id: "RY2KTXkAle",
    description: "What to do about a guideline whose Notion page can't be read",
  },
  checkNow: {
    defaultMessage: "Check now",
    id: "j5H9Y5jJk+",
    description: "Button that reads a guideline's Notion page at once",
  },
  updated: {
    defaultMessage: "Updated from Notion",
    id: "zYpg6Gc+kv",
    description: "Toast after a check found new text on a guideline's Notion page",
  },
  unchanged: {
    defaultMessage: "The text in Notion hasn't changed",
    id: "WZ9m5Sr4u+",
    description: "Toast after a check found the same text on a guideline's Notion page",
  },
  checkFailed: {
    defaultMessage: "Couldn't check the page",
    id: "4FdmF6cnv7",
    description: "Title of a failure: a guideline's Notion page could not be checked",
  },
  unlink: {
    defaultMessage: "Unlink",
    id: "iykKAh4fCV",
    description: "Button that stops a guideline from following its Notion page",
  },
  unlinkTitle: {
    defaultMessage: "Unlink this page?",
    id: "ZvcnnMXu4+",
    description: "Question before a guideline stops following its Notion page",
  },
  unlinkBody: {
    defaultMessage:
      "The guideline keeps its text, and you can edit it here. It won't follow changes in Notion any more.",
    id: "9sTkKWy4Jr",
    description: "What happens when a guideline stops following its Notion page",
  },
  unlinked: {
    defaultMessage: "Page unlinked",
    id: "tP/cqARslQ",
    description: "Toast after a guideline stopped following its Notion page",
  },
  unlinkFailed: {
    defaultMessage: "Couldn't unlink the page",
    id: "g2IMKxtWQC",
    description: "Shown when a guideline could not be unlinked from its Notion page",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "2fhVouJ6Ro",
    description: "Button that keeps a guideline linked to its Notion page",
  },
});
