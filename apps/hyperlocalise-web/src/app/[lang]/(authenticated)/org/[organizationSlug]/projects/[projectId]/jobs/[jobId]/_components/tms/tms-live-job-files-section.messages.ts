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
    defaultMessage: "Couldn't load the task files ({status})",
    id: "gXqQZjaL8T",
    description: "Error when the live TMS job files request fails",
  },
  unableToLoadTaskFiles: {
    defaultMessage: "Couldn't load the task files",
    id: "/BLvgbX+VQ",
    description: "Fallback error when task files fail to load without an Error message",
  },
  noFilesLinked: {
    defaultMessage: "No files are linked to this task.",
    id: "bHnFWGWqed",
    description: "Empty state when a live TMS job has no linked files",
  },
});
