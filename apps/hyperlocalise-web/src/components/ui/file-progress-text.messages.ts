"use client";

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

export const fileProgressTextMessages = defineMessages({
  waiting: {
    defaultMessage: "{size} · Waiting",
    id: "MpNxr5ngqU",
    description: "Under a file that waits for the files before it to upload",
  },
  sending: {
    defaultMessage: "{sent} of {size} · {percent}",
    id: "HCWk6drc2Q",
    description: "Under a file while it uploads, such as 7.5 MB of 11 MB · 68%",
  },
  finishing: {
    defaultMessage: "{size} · Finishing",
    id: "bVf79KeATd",
    description: "Under a file that was sent in full, while the server saves it",
  },
  done: {
    defaultMessage: "{size} · Uploaded",
    id: "r8OOg2ypY6",
    description: "Under a file that uploaded, while the files after it still do",
  },
});
