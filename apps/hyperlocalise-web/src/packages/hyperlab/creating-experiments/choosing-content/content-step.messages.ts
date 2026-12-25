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

export const contentStepMessages = defineMessages({
  experimentNamePlaceholder: {
    defaultMessage: "Japan checkout headline",
    id: "ukoQ3XzJ1o",
    description: "Placeholder for an experiment name field",
  },
  experimentKindLabel: {
    defaultMessage: "Type",
    id: "1MvosGjawR",
    description: "Label for an experiment type field",
  },
  experimentKindToggleHint: {
    defaultMessage: "Show a change to some visitors. Everyone else stays on the current site.",
    id: "pdCULvOJkP",
    description: "Hint for the on-or-off experiment type",
  },
  experimentKindAbHint: {
    defaultMessage: "Show two or more versions and keep the one that works.",
    id: "fu8eVhN1Ej",
    description: "Hint for the A/B experiment type",
  },
  versionsHint: {
    defaultMessage:
      "The control is what visitors get today. Link content or add flags to the versions you want to try.",
    id: "BM0oQEF00M",
    description: "Hint above the versions when creating an experiment",
  },
  toggleHint: {
    defaultMessage:
      "Visitors in the test get these flags. Everyone else gets the flags turned off.",
    id: "YMuffQM8/O",
    description: "Hint above the single version of an on/off experiment",
  },
});
