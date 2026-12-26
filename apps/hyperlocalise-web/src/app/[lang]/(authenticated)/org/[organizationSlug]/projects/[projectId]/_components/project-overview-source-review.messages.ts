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

export const projectOverviewSourceReviewMessages = defineMessages({
  title: {
    defaultMessage:
      "{count, plural, one {# string waits for source review} other {# strings wait for source review}}",
    id: "kN7o8kSeIO",
    description: "Notice on the project overview when source text waits for approval",
  },
  description: {
    defaultMessage: "They can be translated once their source text is approved.",
    id: "Sa+jrrMQZj",
    description: "What source review means for the waiting strings, on the project overview",
  },
  review: {
    defaultMessage: "Review source text",
    id: "sD3o7vR0D/",
    description: "Link that opens the waiting strings, for people who may approve source text",
  },
  view: {
    defaultMessage: "View strings",
    id: "TpeoeuVcDO",
    description: "Link that opens the waiting strings, for people who may not approve source text",
  },
});
