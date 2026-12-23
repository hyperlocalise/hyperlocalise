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
"use client";

import { defineMessages } from "react-intl";

export const keyTranslationJobToastMessages = defineMessages({
  failed: {
    defaultMessage: "AI translation failed",
    id: "jikCo7xNUE",
    description: "Toast title in the editor when an AI translation started there failed",
  },
  partial: {
    defaultMessage:
      "AI could not finish {count, plural, one {# translation} other {# translations}}",
    id: "1m5L+4L9Rw",
    description:
      "Toast title in the editor when an AI translation started there ended with some strings untranslated",
  },
  openJob: {
    defaultMessage: "Open job",
    id: "PFrwr7bXy4",
    description: "Toast action in the editor that opens the page of the failed AI translation job",
  },
});
