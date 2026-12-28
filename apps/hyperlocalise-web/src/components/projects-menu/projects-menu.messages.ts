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

export const projectsMenuMessages = defineMessages({
  search: {
    defaultMessage: "Search projects",
    id: "19O37b94Ur",
    description: "Search field above a list of projects to choose from",
  },
  retry: {
    defaultMessage: "Couldn't load projects. Try again",
    id: "OhYKTJ5kkT",
    description:
      "Row in a list of projects to choose from, shown when the projects did not load. Choosing it loads them again",
  },
});
