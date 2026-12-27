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

export const taskPricingDialogMessages = defineMessages({
  estimateField: {
    defaultMessage: "Time estimate",
    id: "2/qeic3HvB",
    description: "Label of the time estimate in job pricing, typed such as 1h 30m",
  },
  estimateHelp: {
    id: "+PfQJtuMWn",
    defaultMessage:
      "Counts only for languages priced by the hour: their cost is this time at the hourly rate, shared between them.",
    description: "Help under the time estimate field of the job pricing dialog",
  },
  estimateInvalid: {
    defaultMessage: "Enter a time, such as 1h 30m or 45m.",
    id: "RknJE7i+Rq",
    description: "Error when the time estimate in job pricing can't be read. Keep 1h 30m and 45m",
  },
  feeField: {
    id: "IeEqWBkOI6",
    defaultMessage: "Fixed fee (USD)",
    description: "Label of the job's fixed fee field",
  },
  feeHelp: {
    id: "PwLqZAGkXR",
    defaultMessage:
      "Replaces the card's prices for the whole {step} step; charged when the job is done.",
    description: "Help under the fixed fee field of the job pricing dialog",
  },
  feeInvalid: {
    id: "MV67KSe34a",
    defaultMessage: "Enter an amount in US dollars, such as 250.",
    description: "Error when the fixed fee is not an amount",
  },
  noCard: {
    defaultMessage: "The project budget's card",
    id: "uRFCtK/zTE",
    description: "Job pricing option: the step has no rate card of its own",
  },
  pricingDescription: {
    id: "0Vgxj31EqL",
    defaultMessage:
      "Each language is priced by the card's rate for it, as the card is now. Later changes to the card leave this job's prices as they are.",
    description: "Description of the job pricing dialog",
  },
  pricingFailed: {
    defaultMessage: "Couldn't save the pricing",
    id: "FpPNz1YDiR",
    description: "Title of the notice when a step's pricing could not be saved",
  },
  pricingLocked: {
    id: "tRCaFPjZFW",
    defaultMessage: "Work on this step has started, so its pricing can no longer change.",
    description: "Error when a step's pricing is saved after work on it started",
  },
  pricingTitle: {
    id: "TlBF5jTsRV",
    defaultMessage: "Pricing for the {step} step",
    description: "Title of the job pricing dialog",
  },
  projectCardHelp: {
    defaultMessage: "The {step} step has no card of its own.",
    id: "a2v1uJj81u",
    description:
      "Under the rate card in job pricing when the project budget's card is used. Step is a step name, e.g. Translation",
  },
  rateCardField: {
    id: "orfdO+2VRX",
    defaultMessage: "Rate card",
    description: "Label of the job's rate card field",
  },
  rateCardHelp: {
    defaultMessage: "Prices each language of the {step} step, as the card is now.",
    id: "76pf0isKhY",
    description:
      "Under the chosen rate card in job pricing. Step is a step name, e.g. Translation. Later changes to the card don't change the job's prices",
  },
  savePricing: {
    id: "3vjWR/XxKD",
    defaultMessage: "Save pricing",
    description: "Button that saves a step's pricing",
  },
});
