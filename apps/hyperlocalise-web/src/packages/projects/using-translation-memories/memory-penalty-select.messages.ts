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

export const memoryPenaltySelectMessages = defineMessages({
  label: {
    defaultMessage: "Match penalty",
    id: "mPH2RrO/E8",
    description:
      "Accessible label of the picker that sets how much a project lowers the match scores of a translation memory",
  },
  none: {
    defaultMessage: "No penalty",
    id: "Ktwxv2Oenj",
    description: "Translation memory match penalty: match scores stay as they are",
  },
  noneDescription: {
    defaultMessage: "Match scores stay as they are",
    id: "d1R1bqyVWA",
    description: "Description of the choice to have no translation memory match penalty",
  },
  points: {
    defaultMessage: "{penalty}% penalty",
    id: "nfOAD+q8OT",
    description:
      "Translation memory match penalty; {penalty} is the percentage points taken off each match score",
  },
  pointsDescription: {
    defaultMessage: "An exact match counts as {score}%",
    id: "7TZL+K6Fnb",
    description:
      "Description of a translation memory match penalty; {score} is what is left of an exact match's 100%",
  },
});
