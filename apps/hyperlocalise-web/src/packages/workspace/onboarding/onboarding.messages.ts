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

export const onboardingMessages = defineMessages({
  next: {
    defaultMessage: "Next",
    id: "uvxqZuBKjC",
    description: "Onboarding: button that moves to the next tip of a short guided tour",
  },
  back: {
    defaultMessage: "Back",
    id: "6u455bDKqX",
    description: "Onboarding: button that goes back to the previous tip of a short guided tour",
  },
  done: {
    defaultMessage: "Done",
    id: "uc4IdRlNyC",
    description: "Onboarding: button on the last tip of a short guided tour that ends it",
  },
  skip: {
    defaultMessage: "Skip",
    id: "mmGqNGF8FQ",
    description: "Onboarding: button that closes a tip or guided tour without finishing it",
  },
  progress: {
    defaultMessage: "{current} of {total}",
    id: "kWpxuKjP5D",
    description:
      "Onboarding: where the person is in a short guided tour, for example '2 of 3'. {current} and {total} are numbers",
  },
});
