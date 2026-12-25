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

export const lengthLimitMessages = defineMessages({
  maxLengthTitle: {
    defaultMessage: "Character limit",
    id: "RS4pbTA1Mq",
    description: "Section heading for the native segment max length constraint",
  },
  maxLengthDescription: {
    defaultMessage: "Set the maximum number of characters allowed in the translation.",
    id: "+tsNE73Ud/",
    description: "Helper text for the native segment max length editor",
  },
  maxLengthPlaceholder: {
    defaultMessage: "No limit",
    id: "hZ7gIyvYMF",
    description: "Placeholder when a native segment has no max length set",
  },
  maxLengthInputPlaceholder: {
    defaultMessage: "e.g. 32",
    id: "FF6zP5y7+0",
    description: "Placeholder inside the native segment max length input",
  },
  maxLengthUnit: {
    defaultMessage: "characters",
    id: "Dli/TBmkEI",
    description: "Unit label beside the native segment max length input",
  },
  maxLengthUsed: {
    defaultMessage: "{count} used",
    id: "0wuiRIf04R",
    description: "Current translation character count beside the max length input",
  },
  maxLengthSave: {
    defaultMessage: "Save",
    id: "+qqz/QE1GR",
    description: "Button label to save a native segment max length",
  },
  maxLengthHint: {
    defaultMessage: "Enter to save, Esc to cancel.",
    id: "iP/dpEyskF",
    description: "Keyboard hint under the inline field for a string's character limit",
  },
  maxLengthClear: {
    defaultMessage: "Clear",
    id: "DbdjwrPI01",
    description: "Button label to clear a native segment max length",
  },
  maxLengthInvalid: {
    defaultMessage: "Enter a whole number from 1 to 100,000.",
    id: "AWCVIFfr/k",
    description: "Validation error when the max length input is not a positive integer",
  },
  maxLengthSaveFailed: {
    defaultMessage: "Couldn't save the character limit. Try again.",
    id: "3+Rqf3cCW7",
    description: "Error shown when saving a native segment max length fails",
  },
  maxLengthCurrent: {
    defaultMessage: "Limit: {maxLength} characters",
    id: "k5etBkEqlB",
    description: "Read-only summary of the current native segment max length",
  },
  maxLengthEdit: {
    defaultMessage: "Set character limit",
    id: "OVfiZrnuvM",
    description: "Icon button that opens the native segment character limit editor",
  },
});

export const removeLimitMessages = defineMessages({
  removeLimit: {
    defaultMessage: "Remove limit",
    id: "9X1i4ss+Uf",
    description: "Button that removes the string's character limit",
  },
  limitRemoved: {
    defaultMessage: "Limit removed.",
    id: "ckV00vEXPT",
    description: "Toast after removing a string's character limit",
  },
});
