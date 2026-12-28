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

export const dictateButtonMessages = defineMessages({
  dictate: {
    defaultMessage: "Dictate",
    id: "kpglJley2O",
    description: "Button in the content editor that starts recording a spoken translation",
  },
  stop: {
    defaultMessage: "Stop dictating",
    id: "7r1IFv8ZEJ",
    description: "Button that ends the recording of a spoken translation and turns it into text",
  },
  transcribing: {
    defaultMessage: "Writing it down",
    id: "v7+QDXGlos",
    description: "Shown on the Dictate button while a spoken translation is turned into text",
  },
  dictateHint: {
    defaultMessage: "Speak the translation in {language}",
    id: "QMYGBxMjq5",
    description:
      "Tooltip of the Dictate button in the content editor. {language} is the name of the language of the translation",
  },
  stopHint: {
    defaultMessage: "Stop and add the text. Press Esc to cancel.",
    id: "1qetjhbS36",
    description: "Tooltip of the button that ends the recording of a spoken translation",
  },
  noSpeech: {
    defaultMessage: "Couldn't hear anything",
    id: "2GFSvsr5ok",
    description: "Title of the notice when a recorded translation has no speech in it",
  },
  noSpeechReason: {
    defaultMessage: "Check that the right microphone is on, then dictate again.",
    id: "ap5/crE7S/",
    description: "What to do when a recorded translation has no speech in it",
  },
  microphoneFailed: {
    defaultMessage: "Couldn't use your microphone",
    id: "6JyssybE56",
    description: "Title of the notice when a recording could not start",
  },
  microphoneRefused: {
    defaultMessage:
      "Allow the microphone for this site in your browser's settings, then try again.",
    id: "rR53TALhBe",
    description: "Shown when the browser or the person refused the use of the microphone",
  },
  microphoneMissing: {
    defaultMessage: "Connect a microphone, then try again.",
    id: "rqy6jQfRYY",
    description: "Shown when the computer has no microphone",
  },
  microphoneBusy: {
    defaultMessage: "Another app may be using it. Close that app, then try again.",
    id: "8E/DHc9EU6",
    description: "Shown when the microphone could not be started for a reason that is not known",
  },
  transcribeFailed: {
    defaultMessage: "Couldn't write down what you said",
    id: "nh48/qpwM2",
    description: "Title of the notice when a recorded translation could not be turned into text",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "gWuOFeYQUF",
    description: "Button that sends the same recording again to be turned into text",
  },
});
