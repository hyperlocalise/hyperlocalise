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

export const videoPlayerMessages = defineMessages({
  play: { defaultMessage: "Play", id: "JkLIocaPFe", description: "Button that plays a video" },
  pause: { defaultMessage: "Pause", id: "zjVvym/laJ", description: "Button that pauses a video" },
  mute: {
    defaultMessage: "Turn sound off",
    id: "CAfrLJYPjG",
    description: "Button below a video that has sound",
  },
  unmute: {
    defaultMessage: "Turn sound on",
    id: "R1OrVhYiAB",
    description: "Button below a video whose sound is off",
  },
  fullscreen: {
    defaultMessage: "Full screen",
    id: "v6Jrok8g1R",
    description: "Button below a video that shows it on the whole screen",
  },
  playhead: {
    defaultMessage: "Playhead",
    id: "TgGMmj5xfh",
    description: "Names the slider below a video, which moves through it",
  },
});
