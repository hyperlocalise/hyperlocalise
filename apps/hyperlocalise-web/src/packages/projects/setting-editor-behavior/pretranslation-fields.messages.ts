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
    defaultMessage: "Weaker matches are left out. Matches under 100% need review.",
    id: "oPcc7q9mwG",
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
    defaultMessage: "100% matches are approved without review.",
    id: "CFWAdPiy/v",
    description: "Description of the confirm exact matches setting",
  },
  lockNeedsConfirm: {
    defaultMessage: "Turn on Confirm exact matches first.",
    id: "yXYZR0zkfz",
    description: "Says why locking exact matches can't be switched on yet",
  },
  memoryExamplesNeedsAi: {
    defaultMessage: "Turn on Translate the rest with AI first.",
    id: "PHQT6V8SIz",
    description: "Says why showing AI past translations can't be switched on yet",
  },
  lockLabel: {
    defaultMessage: "Lock confirmed exact matches",
    id: "K3G0hDcAja",
    description: "Label for locking confirmed exact translation memory matches",
  },
  lockDescription: {
    defaultMessage: "Locked strings skip post-editing.",
    id: "3yVxMpuvuT",
    description: "Description of the lock confirmed exact matches setting",
  },
  aiFillLabel: {
    defaultMessage: "Translate the rest with AI",
    id: "Ak4wy2nlUB",
    description: "Label for whether AI translates the strings translation memory did not fill",
  },
  aiFillDescription: {
    defaultMessage: "Off, they stay empty for your team.",
    id: "oSVwbjZE4q",
    description: "Description of the AI fill setting",
  },
  memoryExamplesLabel: {
    defaultMessage: "Show AI your past translations",
    id: "sfiJxTvIAb",
    description:
      "Label for whether AI sees approved translations of similar strings while it translates",
  },
  memoryExamplesDescription: {
    defaultMessage: "AI follows up to three similar approved translations.",
    id: "M4DnDvBY89",
    description: "Description of the setting that shows AI similar approved translations",
  },
  strictTerminologyLabel: {
    defaultMessage: "Strict terminology",
    id: "agFs7K/lV3",
    description: "Label for whether translations must follow the glossary to be saved",
  },
  strictTerminologyDescription: {
    defaultMessage: "Leave a string empty if AI breaks a glossary term twice.",
    id: "AHhEm62qq3",
    description: "Description of the strict terminology setting",
  },
});
