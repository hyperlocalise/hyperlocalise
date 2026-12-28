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

export const experimentListMessages = defineMessages({
  hiddenProjects: {
    defaultMessage:
      "{count, plural, one {# project you cannot open} other {# projects you cannot open}}",
    id: "4ZUOH/QrL7",
    description: "Number of projects of an experiment the member has no access to",
  },
  noProject: {
    defaultMessage: "Not linked to a project",
    id: "dZoxPlNcRJ",
    description: "Shown for an experiment that belongs to no project",
  },
});
