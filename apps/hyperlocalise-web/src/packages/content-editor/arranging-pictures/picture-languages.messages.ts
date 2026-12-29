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

export const pictureLanguagesMessages = defineMessages({
  title: {
    defaultMessage: "Languages",
    id: "Bty5FjoJrZ",
    description: "Title of the list with the image or video in every language",
  },
  original: {
    defaultMessage: "Original",
    id: "/wKG8OY+BM",
    description: "Below the language that an image or video was made in",
  },
  loading: {
    defaultMessage: "Loading",
    id: "Y6pXeQky0q",
    description: "Below a language, while its version of an image or video is loaded",
  },
  making: {
    defaultMessage: "Localising",
    id: "8yR8XFAtac",
    description: "Below a language whose version of an image or video is being made",
  },
  missing: {
    defaultMessage: "Not made yet",
    id: "AmxTSKIWhF",
    description: "Below a language that has no version of an image or video",
  },
  failed: {
    defaultMessage: "Couldn't load",
    id: "wvqjkadM73",
    description: "Below a language whose version of an image or video couldn't be loaded",
  },
  outdated: {
    defaultMessage: "Original changed",
    id: "Z6tS9z6THS",
    description: "Below a language whose version was made from an earlier original",
  },
});
