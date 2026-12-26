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

export const projectPinButtonMessages = defineMessages({
  pinProject: {
    defaultMessage: "Pin {projectName}",
    id: "eqcsAEzq4m",
    description:
      "Name of the button that keeps a project at the top of the person's list, for screen readers. It stays the same while the project is pinned.",
  },
  pinToTop: {
    defaultMessage: "Pin to top",
    id: "ZoAb3r2K6d",
    description: "Tooltip of the button that keeps a project at the top of the person's list",
  },
  unpin: {
    defaultMessage: "Unpin",
    id: "He1tXGuLrU",
    description: "Tooltip of the button of a pinned project, which puts it back in its place",
  },
});
