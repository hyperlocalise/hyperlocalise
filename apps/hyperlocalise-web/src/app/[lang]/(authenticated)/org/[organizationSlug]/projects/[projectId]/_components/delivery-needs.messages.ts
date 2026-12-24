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

export const deliveryNeedsMessages = defineMessages({
  nothing: {
    defaultMessage: "No approval needed",
    id: "3kGWt+KttG",
    description: "Badge: the project does not hold translations back from delivery",
  },
  approved: {
    defaultMessage: "Approved",
    id: "G9ZUTgNu5c",
    description: "Badge: a translation must be approved before the project delivers it",
  },
  reviewers: {
    defaultMessage: "{count, plural, one {# reviewer} other {# reviewers}}",
    id: "k0QX8k+WTA",
    description:
      "Badge: how many different people must finish a review task on a translation before the project delivers it",
  },
});
