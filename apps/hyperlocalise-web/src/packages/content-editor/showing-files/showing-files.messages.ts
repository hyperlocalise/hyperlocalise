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

export const showingFilesMessages = defineMessages({
  sourceHeading: {
    defaultMessage: "Source ({locale})",
    id: "LZCFkSSHP6",
    description: "Heading for the source file pane in CAT File view",
  },
  targetHeading: {
    defaultMessage: "Translated ({locale})",
    id: "VkWvhhKis5",
    description: "Heading for the translated file pane in CAT File view",
  },
  previewUnsupported: {
    defaultMessage: "Preview is not available for this file type yet.",
    id: "x8Rt8oWLMk",
    description: "Empty state when CAT File view has no registered preview adapter",
  },
  sourceEmpty: {
    defaultMessage: "Source file unavailable",
    id: "1c3qg2u74K",
    description: "Empty state when the CAT File view source preview cannot be shown",
  },
  targetEmpty: {
    defaultMessage: "No translated file yet",
    id: "3wxYCVb3wu",
    description: "Empty state when the CAT File view target preview has no file",
  },
  imageSourceAlt: {
    defaultMessage: "Source image",
    id: "86pJK6MuXF",
    description: "Alt text for the source image in CAT File view",
  },
  imageTargetAlt: {
    defaultMessage: "Translated image",
    id: "GWzwxQbAhe",
    description: "Alt text for the translated image in CAT File view",
  },
});

export const mediaPreviewMessages = defineMessages({
  imageEmpty: {
    defaultMessage: "No image yet",
    id: "aMf9NbDyem",
    description: "Fallback empty state when a CAT image preview has no source URL",
  },
  video: {
    defaultMessage: "Video",
    id: "/PiYD1phmT",
    description: "Names a video player for screen readers",
  },
  videoEmpty: {
    defaultMessage: "No video yet",
    id: "0Y2PNYvVoj",
    description: "Fallback empty state when a CAT video preview has no source URL",
  },
});
