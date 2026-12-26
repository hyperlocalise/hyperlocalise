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

export const taskOverlapErrorMessages = defineMessages({
  stringsInActiveTask: {
    defaultMessage:
      "Some of these strings are already in an unfinished task for the same step and language. Finish or cancel that task first.",
    id: "RIMprn63+W",
    description:
      "Error when a task for people would hold strings that another unfinished task of the same step and language already holds",
  },
});
