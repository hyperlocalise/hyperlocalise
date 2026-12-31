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

export const captureVideoDialogMessages = defineMessages({
  title: {
    defaultMessage: "Video: {name}",
    id: "in8lgpJ67b",
    description: "Title of the dialog that shows a recorded walkthrough and its strings",
  },
  description: {
    defaultMessage:
      "Mark when each string is on screen, so the Content Editor can go to that moment. You can also play a subtitle file over the recording.",
    id: "9QoAPQpMnr",
    description: "Description of the video capture dialog on the Screenshots page",
  },
  loadFailed: {
    defaultMessage: "Couldn't load this video.",
    id: "ZF6nDDVq9z",
    description: "Shown in the video capture dialog when its details fail to load",
  },
  videoUnavailable: {
    defaultMessage: "The video can't be played. You can still change its strings.",
    id: "n+I89OGuUY",
    description: "Shown in the video capture dialog when the recording cannot be played",
  },
  retry: {
    defaultMessage: "Try again",
    id: "IUvLIyP2q/",
    description: "Button that loads the recording again in the video capture dialog",
  },
  playerLabel: {
    defaultMessage: "Recording",
    id: "5hUqDXnQTw",
    description: "Accessible name of the video player in the video capture dialog",
  },
  readOnly: {
    defaultMessage: "Ask an admin or localization manager to change its strings.",
    id: "joSWowfV3g",
    description:
      "Follows 'View only.' in the video capture dialog, for people who cannot change it",
  },
  inherited: {
    defaultMessage: "This video belongs to main. Switch to main to change its strings.",
    id: "FM2vlwapfH",
    description:
      "Follows 'View only.' in the video capture dialog, for a main video listed on a version branch",
  },
  rangesTitle: {
    defaultMessage: "Strings recorded on screen",
    id: "Szpi3qFfNI",
    description: "Heading of the list of strings that are visible in the recording",
  },
  rangesHelp: {
    defaultMessage:
      "This text is part of the recording. A translation doesn't change it until someone records again.",
    id: "sdnFvOFw9n",
    description: "Help under the heading of strings that are visible in the recording",
  },
  rangesEmpty: {
    defaultMessage: "No strings marked yet.",
    id: "jmpMwl8+EC",
    description: "Shown in the video capture dialog when no string has a time range",
  },
  timeRange: {
    defaultMessage: "{start}–{end}",
    id: "UFtXeXHlPR",
    description: "A start and end time in a video, such as 0:05–0:07",
  },
  seekTo: {
    defaultMessage: "Go to {start}–{end}",
    id: "z+jSk+Ju1L",
    description: "Accessible name of the button that moves the video to a time range",
  },
  remove: {
    defaultMessage: "Remove",
    id: "6WTUSnvQCL",
    description: "Button that removes a string's time range from a video",
  },
  removeLabel: {
    defaultMessage: "Remove {text} at {start}",
    id: "G6YoRjTmj7",
    description:
      "Accessible name of the button that removes a string's time range from a video: the string's source text and the start time",
  },
  addTitle: {
    defaultMessage: "Add a string",
    id: "N9ocS6zRBQ",
    description: "Heading of the form that marks when a string is on screen in a video",
  },
  start: {
    defaultMessage: "Start",
    id: "ETfd+In0um",
    description: "Label of the start time field of a string in a video",
  },
  end: {
    defaultMessage: "End",
    id: "vEN33sf28V",
    description: "Label of the end time field of a string in a video",
  },
  useCurrentTime: {
    defaultMessage: "Use current time",
    id: "Kb2+5Fq3Or",
    description: "Button that fills a time field with the video player's current time",
  },
  useCurrentStart: {
    defaultMessage: "Use current time as start",
    id: "sL1lXeZgOR",
    description: "Accessible name of the button that sets the start to the player's current time",
  },
  useCurrentEnd: {
    defaultMessage: "Use current time as end",
    id: "Zw0vNuGh/h",
    description: "Accessible name of the button that sets the end to the player's current time",
  },
  rangeInvalid: {
    defaultMessage:
      "Enter times like 0:05, with the end after the start and no later than {duration}.",
    id: "G3Rfl2F2Et",
    description: "Shown when the start and end times of a string in a video are not valid",
  },
  captionsTitle: {
    defaultMessage: "Captions",
    id: "BGz6H++40L",
    description: "Heading of the subtitle file picker in the video capture dialog",
  },
  captionsHelp: {
    defaultMessage:
      "Choose an SRT or WebVTT file of this project. Its cues play over the recording with the translation being edited.",
    id: "4RCW6wagpv",
    description: "Help under the subtitle file picker in the video capture dialog",
  },
  captionsSearch: {
    defaultMessage: "Search subtitle files…",
    id: "2JlvWalVAa",
    description: "Placeholder of the search in the list of subtitle files for a recording",
  },
  captionsNone: {
    defaultMessage: "No captions",
    id: "/N/2dyLNOP",
    description: "Option of the subtitle file picker that plays a video without captions",
  },
  captionsNoFiles: {
    defaultMessage: "This branch has no SRT or WebVTT files. Upload one on Files first.",
    id: "RgzN4eH81G",
    description: "Shown in place of the subtitle file picker when the branch has no subtitle files",
  },
  captionsUnavailable: {
    defaultMessage: "Couldn't read the times in this file. Upload it again on Files.",
    id: "Yp99vHt40O",
    description: "Shown when the chosen subtitle file's times cannot be read",
  },
  captionsCues: {
    defaultMessage: "{count, plural, one {# cue} other {# cues}}",
    id: "REKzurGXbd",
    description: "Number of cues in the chosen subtitle file",
  },
  changeFailed: {
    defaultMessage: "Couldn't save the change. Try again.",
    id: "RgI2CBkV0v",
    description: "Error when a change to a video's strings or captions fails",
  },
  close: {
    defaultMessage: "Close",
    id: "RE4lAn2xWr",
    description: "Button that closes the video capture dialog",
  },
});
