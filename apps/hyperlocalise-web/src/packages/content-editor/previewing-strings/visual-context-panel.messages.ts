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

export const contentEditorVisualContextPanelMessages = defineMessages({
  editTags: {
    defaultMessage: "Edit tags",
    id: "r42OQTPe4I",
    description:
      "Link on a screenshot in the Content Editor that opens it in edit mode on the project Screenshots page, shown to people who may upload screenshots",
  },
  addScreenshot: {
    defaultMessage: "Add screenshot",
    id: "q4ulAi2t5t",
    description:
      "One-line button in the Content Editor Details tab, shown when a string has no screenshot, that opens a file picker or takes a dropped image",
  },
  emptyShort: {
    defaultMessage: "No screenshot",
    id: "5CYdTODMW5",
    description:
      "One-line note in the Content Editor Details tab when a string has no screenshot and the viewer cannot add one",
  },
  title: {
    defaultMessage: "Visual Context",
    id: "yg5wvpMvk6",
    description: "Section heading for screenshot context in the CAT intelligence panel",
  },
  description: {
    defaultMessage: "Screenshots that show where this string appears.",
    id: "oHvAH+qWap",
    description: "Supporting copy for screenshot context in the CAT intelligence panel",
  },
  empty: {
    defaultMessage: "No screenshots are attached to this string.",
    id: "YSEvWFKZ+S",
    description: "Empty state when a string has no screenshot context",
  },
  screenshotAltFallback: {
    defaultMessage: "Screenshot context for this string",
    id: "2/f6DOJ16h",
    description: "Accessible fallback label for a screenshot preview image",
  },
  openInFigma: {
    defaultMessage: "Open in Figma",
    id: "KNtGEEzfY/",
    description: "Link from a visual context screenshot to the Figma frame it was synced from",
  },
  upload: {
    defaultMessage: "Upload screenshot",
    id: "kWMaY8JWYA",
    description: "Button label for uploading a visual context screenshot",
  },
  uploadingPercent: {
    defaultMessage: "Uploading {percent}",
    id: "26oYx5UXOi",
    description: "On the add screenshot row while the image is sent, such as Uploading 45%",
  },
  uploading: {
    defaultMessage: "Uploading screenshot…",
    id: "7pcrbzwv6o",
    description: "Status shown while a visual context screenshot is uploading",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload the screenshot.",
    id: "xPGrnuHp0d",
    description: "Error when a visual context screenshot upload fails",
  },
  invalidFile: {
    defaultMessage: "Screenshots must be PNG, JPEG, or WebP.",
    id: "HmiZVn+TeY",
    description: "Error when an unsupported visual context screenshot type is selected",
  },
  fileTooLarge: {
    defaultMessage: "Screenshots must be 10 MB or smaller.",
    id: "QRPmcpjd59",
    description: "Error when a visual context screenshot exceeds the upload size limit",
  },
  dropIdle: {
    defaultMessage: "Drag a screenshot here",
    id: "3OmQiHHUCs",
    description: "Idle label for the visual context screenshot dropzone",
  },
  dropOver: {
    defaultMessage: "Drop to upload",
    id: "9ho74TKeF3",
    description: "Hover label when a screenshot is held over the visual context dropzone",
  },
  dropHint: {
    defaultMessage: "PNG, JPEG, or WebP · up to 10 MB",
    id: "JgOQxBC9to",
    description: "Accepted types and size limit under the visual context dropzone",
  },
});
