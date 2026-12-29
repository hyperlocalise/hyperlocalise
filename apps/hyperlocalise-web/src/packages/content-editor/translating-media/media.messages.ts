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

export const translatingMediaMessages = defineMessages({
  treatAsImage: {
    defaultMessage: "Treat as image",
    id: "ZkAl1q2it8",
    description: "Button to treat a URL source string as a localizable image",
  },
  treatAsText: {
    defaultMessage: "Treat as text",
    id: "ismdmCNJ+n",
    description: "Button to stop treating a URL source string as an image",
  },
  treatAsImageTitle: {
    defaultMessage: "Preview and localize this URL as an image",
    id: "vdOK0pRPUg",
    description: "Tooltip for the treat-as-image toggle in CAT",
  },
  treatAsVideo: {
    defaultMessage: "Treat as video",
    id: "yxHGupHq+k",
    description: "Button to treat a URL source string as a localizable video",
  },
  treatAsVideoTitle: {
    defaultMessage: "Preview and localize this URL as a video",
    id: "z0uvvDTD9z",
    description: "Tooltip for the treat-as-video toggle in CAT",
  },
  regenerateImage: {
    defaultMessage: "Regenerate image",
    id: "zA2ZC7UBbt",
    description: "Button to regenerate a localized image with the agent",
  },
  uploadImage: {
    defaultMessage: "Upload image",
    id: "SUoQN+pj+e",
    description: "Button to upload a replacement localized image",
  },
  imageSourceAlt: {
    defaultMessage: "Source image",
    id: "cHvtlHrefQ",
    description: "Alt text for the CAT source image preview",
  },
  imageTargetAlt: {
    defaultMessage: "Target image",
    id: "dv6HEp4mGP",
    description: "Alt text for the CAT target image preview",
  },
  imageSourceEmpty: {
    defaultMessage: "Source image unavailable",
    id: "gInelMBn+I",
    description: "Empty state when the CAT source image cannot be shown",
  },
  imageTargetEmpty: {
    defaultMessage: "No localized image yet",
    id: "V04dsqCSZQ",
    description: "Empty state when the CAT target image has not been created",
  },
  regenerateVideo: {
    defaultMessage: "Regenerate video",
    id: "PgliwXORHi",
    description: "Button to regenerate a localized video with the agent",
  },
  uploadVideo: {
    defaultMessage: "Upload video",
    id: "fCirHpiRXz",
    description: "Button to upload a replacement localized video",
  },
  videoSourceEmpty: {
    defaultMessage: "Source video unavailable",
    id: "k6wO1BhuBw",
    description: "Empty state when the CAT source video cannot be shown",
  },
  videoTargetEmpty: {
    defaultMessage: "No localized video yet",
    id: "24tcVtmHO9",
    description: "Empty state when the CAT target video has not been created",
  },
  askReviewer: {
    defaultMessage: "This translation is approved. Ask a reviewer to change it.",
    id: "1B5zXzOMss",
    description:
      "Follows 'View only.' at an approved image, video or document, for people who can't approve in its language",
  },
});
