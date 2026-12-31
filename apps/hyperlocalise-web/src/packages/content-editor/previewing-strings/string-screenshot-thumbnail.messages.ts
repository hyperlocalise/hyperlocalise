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

export const stringScreenshotMessages = defineMessages({
  open: {
    defaultMessage: "Open screenshot",
    id: "FmDr96bWia",
    description: "Accessible name of a string's small screenshot in the grid, when it has no name",
  },
  openNamed: {
    defaultMessage: "Open screenshot: {name}",
    id: "H6YAYc++3U",
    description:
      "Accessible name of a string's small screenshot in the grid. Name is the screenshot's",
  },
  more: {
    defaultMessage: "{count, plural, one {+# more screenshot} other {+# more screenshots}}",
    id: "Rdf0HUV7ue",
    description:
      "Under the enlarged screenshot of a string: how many other screenshots show the same string",
  },
});
