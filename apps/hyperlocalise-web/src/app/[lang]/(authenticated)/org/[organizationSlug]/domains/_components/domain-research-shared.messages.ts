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

export const domainResearchSharedMessages = defineMessages({
  pendingTitle: {
    defaultMessage: "Verify this domain to unlock research",
    id: "pWbRWFseNX",
    description: "Empty title when a domain is still pending verification",
  },
  pendingDescription: {
    defaultMessage:
      "Research is scoped to a linked domain and a market. Add the TXT record, then come back to keywords, ranks, and AI mentions.",
    id: "bNgyxWyYAV",
    description: "Empty description when a domain is still pending verification",
  },
  missingTitle: {
    defaultMessage: "Domain not found",
    id: "tbvTBs/44L",
    description: "Title when a linked domain id is unknown",
  },
  missingDescription: {
    defaultMessage: "This domain is not in the workspace catalog.",
    id: "wuTr/wBWSH",
    description: "Description when a linked domain id is unknown",
  },
  backToDomains: {
    defaultMessage: "Back to domains",
    id: "myq8pvTAj1",
    description: "Link back to the domains list from a missing domain",
  },
  emptyTitle: {
    defaultMessage: "Nothing here yet",
    id: "vmnQBcZ7YW",
    description: "Generic empty research title",
  },
});
