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

export const pretranslationFieldsMessages = defineMessages({
  thresholdLabel: {
    defaultMessage: "Translation memory match threshold",
    id: "ewhECg3d7Q",
    description: "Label for the lowest translation memory match score a job reuses",
  },
  thresholdDescription: {
    defaultMessage:
      "Strings whose best memory match scores below this are not filled from memory. Matches under 100% need review.",
    id: "Tx153iAZQW",
    description: "Description of the translation memory match threshold setting",
  },
  thresholdExact: {
    defaultMessage: "100% (exact only)",
    id: "lrX3Gabgs6",
    description: "Threshold option that reuses exact translation memory matches only",
  },
  thresholdAtLeast: {
    defaultMessage: "{threshold}% or higher",
    id: "KZDyH/8BxQ",
    description: "Threshold option that reuses translation memory matches scoring at least this",
  },
  confirmLabel: {
    defaultMessage: "Confirm exact matches",
    id: "CFK7wGgf2H",
    description: "Label for saving exact translation memory matches as approved",
  },
  confirmDescription: {
    defaultMessage: "Save 100% memory matches as approved instead of sending them to review.",
    id: "E02w8nO5kk",
    description: "Description of the confirm exact matches setting",
  },
  lockLabel: {
    defaultMessage: "Lock confirmed exact matches",
    id: "K3G0hDcAja",
    description: "Label for locking confirmed exact translation memory matches",
  },
  lockDescription: {
    defaultMessage:
      "Lock the strings a job confirms, so they skip post-editing. Needs exact matches to be confirmed.",
    id: "lJ8sb0K3zs",
    description: "Description of the lock confirmed exact matches setting",
  },
  aiFillLabel: {
    defaultMessage: "Translate the rest with AI",
    id: "Ak4wy2nlUB",
    description: "Label for whether AI translates the strings translation memory did not fill",
  },
  aiFillDescription: {
    defaultMessage: "Off, strings without a memory match stay empty for your team to translate.",
    id: "9uLFUwwD5Z",
    description: "Description of the AI fill setting",
  },
  memoryExamplesLabel: {
    defaultMessage: "Show AI your past translations",
    id: "sfiJxTvIAb",
    description:
      "Label for whether AI sees approved translations of similar strings while it translates",
  },
  memoryExamplesDescription: {
    defaultMessage:
      "With each string, AI sees up to three approved translations of similar strings from this project's translation memories, and follows their wording and style.",
    id: "iD3XQGJjc9",
    description: "Description of the setting that shows AI similar approved translations",
  },
  strictTerminologyLabel: {
    defaultMessage: "Strict terminology",
    id: "agFs7K/lV3",
    description: "Label for whether translations must follow the glossary to be saved",
  },
  strictTerminologyDescription: {
    defaultMessage:
      "Leave a string empty for your team when its AI translation still breaks a glossary term after a retry. Off, the translation is saved for review.",
    id: "yq5NmFWqty",
    description: "Description of the strict terminology setting",
  },
});
