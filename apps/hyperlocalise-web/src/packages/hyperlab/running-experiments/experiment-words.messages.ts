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

/** Words that several Hyperlab packages use. */
export const experimentWordsMessages = defineMessages({
  schedule: {
    defaultMessage: "Schedule experiment",
    id: "UOdGfmBlWB",
    description: "Button that turns the experiment on for its scheduled dates",
  },
  start: {
    defaultMessage: "Start experiment",
    id: "gIGgKzhU8E",
    description: "Button that turns the experiment on when its start time has passed",
  },
  flagValuePlaceholder: {
    defaultMessage: "true",
    id: "eyBRSGot4y",
    description: "Placeholder: a flag with no value returns true",
  },
  flagEnabledLabel: {
    defaultMessage: "{flag} on for this version",
    id: "aGR1JzirSq",
    description: "Accessible name of the checkbox that turns one flag on for a version",
  },
  removeFlag: {
    defaultMessage: "Remove",
    id: "seDSW3Uw4G",
    description: "Button to remove a flag from a variant",
  },
  flagKeyLabel: {
    defaultMessage: "Name on the site",
    id: "Rg6nvXN/ax",
    description: "Label for a flag key field",
  },
  pickFlagLabel: {
    defaultMessage: "Flag",
    id: "8djDI68UMm",
    description: "Label for selecting an existing flag",
  },
  variantKeyLabel: {
    defaultMessage: "Version name",
    id: "NC5w4Oo8H0",
    description: "Label for a variant key field",
  },
  controlBadge: {
    defaultMessage: "Control",
    id: "9l57eDGhTA",
    description: "Badge on the version other versions are compared with",
  },
  makeControl: {
    defaultMessage: "Make control",
    id: "jwzSr+uAEq",
    description: "Button that makes this version the control",
  },
  deleteVariant: {
    defaultMessage: "Remove version",
    id: "pT3N2TGbMH",
    description: "Button to delete a variant",
  },
  variantFlagsTitle: {
    defaultMessage: "Flags on this version",
    id: "y4P+Jle8Ha",
    description: "Heading for flags attached to a variant",
  },
  noVariantFlags: {
    defaultMessage: "No flags on this version yet.",
    id: "cQdPGrDG2x",
    description: "Empty state when a variant has no flag assignments",
  },
  experimentNameLabel: {
    defaultMessage: "Name",
    id: "it78JkINXy",
    description: "Label for an experiment name field",
  },
  addVariant: {
    defaultMessage: "Add version",
    id: "VmjbraVYlA",
    description: "Button to add a variant to an experiment",
  },
  audienceRolloutHint: {
    defaultMessage: "Leave this on Everyone unless the test should only run for a saved group.",
    id: "LOiOvyF3WS",
    description: "Hint for experiment-level audience",
  },
  rolloutTitle: {
    defaultMessage: "Who sees it, and how many",
    id: "Ja/m0N2Vv1",
    description: "Heading for experiment rollout card",
  },
  rolloutHint: {
    defaultMessage: "100% means everyone in the audience can enter the test.",
    id: "g/VG7uvDiS",
    description: "Hint for experiment rollout percentage",
  },
  variantAudienceTitle: {
    defaultMessage: "An audience for each version",
    id: "BTBcm8oFoX",
    description:
      "Heading above the versions of an A/B test, each with a list to choose who can get it",
  },
  variantSplitTitle: {
    defaultMessage: "How traffic is split",
    id: "0Qyp17nVuR",
    description: "Heading for variant rollout percentages",
  },
  splitEvenly: {
    defaultMessage: "Split evenly",
    id: "uoDn4vR/VH",
    description: "Button that gives every version the same share",
  },
  variantAudienceHint: {
    defaultMessage: "Use this when each version should reach a different group.",
    id: "oEZAP+WmrV",
    description: "Hint for variant-level audience",
  },
  allocated: {
    defaultMessage: "{value}% allocated",
    id: "7hsqxUa9kb",
    description: "Total of the version shares",
  },
  summaryPerVersion: {
    defaultMessage: "Set for each version",
    id: "hW2iQRwoun",
    description: "Summary value when each version has its own audience",
  },
  problemValue: {
    defaultMessage: 'Enter valid JSON, for example "blue" with the quotes, 3 or true.',
    id: "n5WVS65aUy",
    description: "Validation message for a flag value",
  },
  experimentKindToggle: {
    defaultMessage: "On or off",
    id: "5x5hr7hrs6",
    description: "Experiment type option for a single-variant toggle",
  },
  experimentKindAb: {
    defaultMessage: "A/B test",
    id: "tJedwqsl7m",
    description: "Experiment type option for an A/B test",
  },
  flagOnly: {
    defaultMessage: "Flags only",
    id: "MC2+R19gJk",
    description: "Shown where a distribution name would be when the experiment has none",
  },
});
