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

export const jobToolbarMessages = defineMessages({
  searchLabel: {
    defaultMessage: "Search",
    id: "FgpL0Qp0e5",
    description: "Accessible label for the jobs list search field",
  },
  searchPlaceholder: {
    defaultMessage: "Jobs, providers, languages, assignees...",
    id: "4sDXxvrDH/",
    description: "Placeholder text in the jobs search field",
  },
  statusLabel: {
    defaultMessage: "Status",
    id: "P041ZEKjF5",
    description: "Label for the jobs list status filter",
  },
  availabilityLabel: {
    defaultMessage: "Availability",
    id: "txqdtPo/UF",
    description: "Jobs list filter for tasks nobody has yet. Its only value is Available to me",
  },
  availableToMe: {
    defaultMessage: "Available to me",
    id: "TKj0WsH7B2",
    description:
      "Value of the Availability filter on the jobs list: only tasks nobody has yet that the reader can claim",
  },
});
