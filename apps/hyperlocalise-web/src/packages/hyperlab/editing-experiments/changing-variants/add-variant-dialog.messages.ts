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

export const addVariantDialogMessages = defineMessages({
  addVariantTitle: {
    defaultMessage: "Add a version",
    id: "doxAnr+fKa",
    description: "Dialog title for adding a variant",
  },
  addVariantDescription: {
    defaultMessage: "Give this version a short name, then attach the site changes it should show.",
    id: "gKJKlsBj8H",
    description: "Dialog description for adding a variant",
  },
  addVariantRunningHint: {
    defaultMessage:
      "This experiment is running, so the new version starts with no visitors. Attach its changes, then give it a share.",
    id: "YMX02CqP2H",
    description: "Dialog hint when adding a variant to a running experiment",
  },
  variantKeyPlaceholder: {
    defaultMessage: "new-headline",
    id: "RJqS5CWiIH",
    description: "Placeholder for a variant key field",
  },
  addVersionFailed: {
    defaultMessage: "Couldn't add the version",
    id: "3T5J51f8kd",
    description: "Title of the notice in the dialog that adds a version to an experiment",
  },
  variantKeyRequired: {
    defaultMessage: "Enter a name for the version.",
    id: "tRoxVz/pIA",
    description: "Error when a version of an experiment is added or renamed without a name",
  },
});
