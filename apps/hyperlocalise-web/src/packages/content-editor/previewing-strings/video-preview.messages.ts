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

export const contentEditorVideoPreviewMessages = defineMessages({
  videoLabel: {
    defaultMessage: "Video",
    id: "BkpIafP+0s",
    description:
      "Label of the picker in the Content Editor Visual Context section that switches between the recordings related to the string",
  },
  captionsLabel: {
    defaultMessage: "Captions",
    id: "HQiZ2CCjVb",
    description:
      "Label of the buttons in the Content Editor video player that choose which text plays as captions",
  },
  captionsTranslation: {
    defaultMessage: "Translation",
    id: "LX8XYF0YzO",
    description:
      "Button in the Content Editor video player that plays the translation, including unsaved edits, as captions",
  },
  captionsSource: {
    defaultMessage: "Source",
    id: "CpuEu108PX",
    description: "Button in the Content Editor video player that plays the source text as captions",
  },
  captionsOff: {
    defaultMessage: "Off",
    id: "xGSMSrI2p2",
    description: "Button in the Content Editor video player that hides the captions",
  },
  playerLabel: {
    defaultMessage: "Recording: {title}",
    id: "wz0VVvZGwu",
    description: "Accessible name of the video player in the Content Editor",
  },
  recordedLabel: {
    defaultMessage: "Recorded on screen",
    id: "Jl5PjBsqL8",
    description:
      "Label before the times at which the string is visible in the recording itself, in the Content Editor",
  },
  recordedHelp: {
    defaultMessage: "This text is part of the recording, so your translation doesn't change it.",
    id: "SbjxUKpsp5",
    description:
      "Note under the times at which the string is visible in the recording, in the Content Editor",
  },
  captionLabel: {
    defaultMessage: "Caption",
    id: "Cz0MuSV9sM",
    description:
      "Label before the time at which the string plays as a caption over the recording, in the Content Editor",
  },
  timeRange: {
    defaultMessage: "{start}–{end}",
    id: "UFtXeXHlPR",
    description: "A start and end time in a video, such as 0:05–0:07",
  },
  seekTo: {
    defaultMessage: "Go to {start}–{end}",
    id: "/WhDnBYFj0",
    description:
      "Accessible name of the button that moves the video to where the string shows, such as Go to 0:05–0:07",
  },
  loading: {
    defaultMessage: "Loading video…",
    id: "RhN3xaVSif",
    description: "Shown while the Content Editor loads a recording",
  },
  unavailable: {
    defaultMessage: "The video isn't available. You can still edit and approve this string.",
    id: "B4Ak8MtaQd",
    description: "Shown in the Content Editor when a recording cannot be loaded or played",
  },
  retry: {
    defaultMessage: "Try again",
    id: "OhjsO8S9US",
    description: "Button in the Content Editor that loads a recording again",
  },
  posterAlt: {
    defaultMessage: "Still image of {title}",
    id: "rvBp7OfVIf",
    description:
      "Alternative text of the still image shown in place of a recording that cannot be played",
  },
  captionsUnavailable: {
    defaultMessage:
      "The subtitle file's times couldn't be read, so the video plays without captions.",
    id: "5cNloy9UtP",
    description: "Shown under a recording in the Content Editor when its captions cannot be loaded",
  },
  cueMissing: {
    defaultMessage: "This string has no time in the current subtitle file.",
    id: "qw6bt5Nr8M",
    description:
      "Shown under a recording in the Content Editor when the string being edited is not a cue of the subtitle file any more",
  },
  cueAfterEnd: {
    defaultMessage: "This caption starts after the recording ends.",
    id: "FxYWQfTGif",
    description:
      "Shown under a recording in the Content Editor when the string's cue is later than the video's length",
  },
});
