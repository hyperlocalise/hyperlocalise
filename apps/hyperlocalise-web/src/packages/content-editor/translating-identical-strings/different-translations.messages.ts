"use client";

/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { defineMessages } from "react-intl";

export const differentTranslationsMessages = defineMessages({
  variantsHeading: {
    id: "Lr7AuUbkuo",
    defaultMessage: "{count, plural, one {# translation} other {# different translations}}",
    description: "Heading when identical source strings have different translations",
  },
  variantsHint: {
    id: "rHxmEAsvVD",
    defaultMessage:
      "Saving a translation updates only the strings that share it. Use Apply to all to make every occurrence match.",
    description: "Explains how saving a translation variant works",
  },
  untranslated: {
    id: "Ye4i9DEFBz",
    defaultMessage: "Untranslated",
    description: "Variant whose occurrences have no translation yet",
  },
  approved: {
    id: "63x7baaw0h",
    defaultMessage: "Approved",
    description: "Badge on a translation variant whose occurrences are all approved",
  },
  locked: {
    id: "P54Wzfa5O5",
    defaultMessage: "Locked",
    description: "Locked member badge",
  },
  moreOccurrences: {
    id: "b6Y2i7W7pE",
    defaultMessage: "+{count} more",
    description: "More occurrence keys not listed on a translation variant",
  },
  placeholder: {
    id: "dz3Vg2TBp6",
    defaultMessage: "Enter translation",
    description: "Placeholder for a translation variant input",
  },
  saveDraft: {
    id: "ruYH2S5Zlk",
    defaultMessage: "Save",
    description: "Save a translation variant as a draft",
  },
  approve: {
    id: "b21BDbV3Fd",
    defaultMessage: "Approve",
    description: "Save and approve a translation variant",
  },
  applyingToAll: {
    defaultMessage: "{count, plural, one {Applying to # string} other {Applying to # strings}}",
    id: "3t3q0GfzuT",
    description: "Label shown while one translation is saved to every identical source string",
  },
  applyToAll: {
    id: "CQ6ZozSvfA",
    defaultMessage: "Apply to all",
    description: "Save this translation to every occurrence of the identical source string",
  },
  applySuggestionToAll: {
    id: "JDUEGq5LXQ",
    defaultMessage: "Apply to all",
    description: "Save the AI recommendation to every occurrence of the identical source string",
  },
  useInVariant: {
    id: "RnWdIPrF1R",
    defaultMessage: "Use in…",
    description: "Opens a menu to put the AI recommendation into one translation variant",
  },
  useInVariantItem: {
    id: "iZwiSdUkjV",
    defaultMessage: "{text} · {count, plural, one {# occurrence} other {# occurrences}}",
    description: "Menu item naming a translation variant by its text and occurrence count",
  },
  saveFailed: {
    id: "EFt2qDYUHy",
    defaultMessage: "Couldn't save the translation.",
    description: "Error when saving a translation variant fails",
  },
  loadFailed: {
    id: "T1n6HfPd5d",
    defaultMessage: "Couldn't load translations for identical strings.",
    description: "Error when translation variants cannot be loaded",
  },
  retry: {
    id: "lViqKYn6sZ",
    defaultMessage: "Try again",
    description: "Retry loading translation variants",
  },
  differentTranslations: {
    id: "GRO2ZA5iZP",
    defaultMessage: "Different translations",
    description: "Badge on a grouped row whose identical strings have different translations",
  },
});
