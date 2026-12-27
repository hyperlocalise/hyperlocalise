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

export const tmsLiveJobFilesSectionMessages = defineMessages({
  failedToLoadTaskFiles: {
    defaultMessage: "Couldn't load the job files ({status})",
    id: "u1z5HKp3i5",
    description: "Error when the live TMS job files request fails",
  },
  unableToLoadTaskFiles: {
    defaultMessage: "Couldn't load the job files",
    id: "7cY6DYMjIp",
    description: "Fallback error when job files fail to load without an Error message",
  },
  noFilesLinked: {
    defaultMessage: "No files are linked to this job.",
    id: "/RJpBh6osx",
    description: "Empty state when a live TMS job has no linked files",
  },
});
