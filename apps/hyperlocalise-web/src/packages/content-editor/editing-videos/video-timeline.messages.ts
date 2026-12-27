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

export const videoTimelineMessages = defineMessages({
  play: {
    defaultMessage: "Play",
    id: "IQ+WD/Dp8p",
    description: "Button that plays the video that is open in the editor",
  },
  pause: {
    defaultMessage: "Pause",
    id: "MyUA0MbWYL",
    description: "Button that pauses the video that is open in the editor",
  },
  mute: {
    defaultMessage: "Turn sound off",
    id: "WWxF9EST5p",
    description: "Button below a video that is playing with sound",
  },
  unmute: {
    defaultMessage: "Turn sound on",
    id: "+xrYchVFG4",
    description: "Button below a video that is playing without sound",
  },
  fullscreen: {
    defaultMessage: "Full screen",
    id: "v6Jrok8g1R",
    description: "Button below a video that shows it on the whole screen",
  },
  language: {
    defaultMessage: "What you see and hear",
    id: "jKHbYqFM41",
    description: "Names the switch between the original video and its translation, below the video",
  },
  tooLong: {
    defaultMessage: "Sound runs {length} too long",
    id: "BkHJLNcnCh",
    description:
      "Warning below a translated video whose speech goes on after the original has ended. length is such as 1.8s or 2:55",
  },
  markOfOne: {
    defaultMessage: "Text {index}, at {time}",
    id: "mNhlyTtN9u",
    description: "Button on the timeline of a video that goes to one text. index is its number",
  },
  markOfSeveral: {
    defaultMessage: "Texts {range}, at {time}",
    id: "SPrrWnJxQ6",
    description:
      "Button on the timeline of a video that goes to the texts of one moment. range is their numbers, such as 1–3",
  },
  markWithState: {
    defaultMessage: "{mark}: {state}",
    id: "/eOx0/9xJ7",
    description:
      "Button on the timeline of a video. mark is such as 'Texts 1–3, at 00:02.5', state is such as 'Needs update'",
  },
  range: {
    defaultMessage: "{first}–{last}",
    id: "FNhZDDFXd+",
    description: "The numbers of the texts at one moment of a video, such as 1–3",
  },
});
