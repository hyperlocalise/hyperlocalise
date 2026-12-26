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

export const useProjectFileActionsMessages = defineMessages({
  translateDisabledTitle: {
    defaultMessage:
      "Upload a supported file and add target languages in project settings to translate with agent.",
    id: "8+4yMs+v8N",
    description: "Tooltip when Translate with agent is disabled for a project file",
  },
  moveSyncedFileTitle: {
    defaultMessage:
      "This file comes from a connected repository. Move it there, or the next sync adds it back at its old path.",
    id: "EpAkLFDdte",
    description:
      "Tooltip when Rename or move is unavailable because the file is synced from a repository",
  },
  deleteSyncedFileTitle: {
    defaultMessage:
      "This file comes from a connected repository. Remove it there, or the next sync adds it back.",
    id: "S1q2fdJFZk",
    description:
      "Tooltip when Delete file is unavailable because the file is synced from a repository",
  },
});
