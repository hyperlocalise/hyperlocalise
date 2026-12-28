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

export const lottiePreviewMessages = defineMessages({
  play: {
    defaultMessage: "Play animation",
    id: "62kkxhkU+G",
    description: "Name of the icon button that starts a paused animation",
  },
  pause: {
    defaultMessage: "Pause animation",
    id: "yRpRAbO9ED",
    description: "Name of the icon button that stops an animation that plays in a loop",
  },
  title: {
    defaultMessage: "Animation preview",
    id: "RxnCQxP9ZO",
    description: "Section heading for Lottie animation preview in the CAT intelligence panel",
  },
  description: {
    defaultMessage:
      "Live preview of the source file with your current translations applied to text layers.",
    id: "R3s4z9CFzm",
    description: "Supporting copy for Lottie animation preview in the CAT intelligence panel",
  },
  sourcePreview: {
    defaultMessage: "Source ({locale})",
    id: "TEuqfRTlCy",
    description: "Label for the source-locale Lottie preview",
  },
  targetPreview: {
    defaultMessage: "Draft ({locale})",
    id: "YcN/e0CkeC",
    description: "Label for the target-locale Lottie preview with draft translations",
  },
  previewUnavailable: {
    defaultMessage: "Couldn't load the preview.",
    id: "LrdvDkin4+",
    description: "Empty state when the Lottie animation preview fails to load",
  },
});
