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

export const projectFilesListMessages = defineMessages({
  progressFailed: {
    defaultMessage: "Couldn't load how much of each file is translated",
    id: "mnVBjLbYG7",
    description: "Above the project's files when their translation progress did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "m7exD0VpxA",
    description: "Loads the translation progress of the project's files again after it failed",
  },
  loadingFiles: {
    defaultMessage: "Loading files…",
    id: "e8ygO/tdr3",
    description: "Loading state body while project files are fetched",
  },
  loadMore: {
    defaultMessage: "Load more files",
    id: "MFBsxdpfed",
    description: "Button to load the next page of project files",
  },
  loadingMore: {
    defaultMessage: "Loading more…",
    id: "YkWm74hjVM",
    description: "Button label while the next page of project files is loading",
  },
});
