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
    id: "5ArfmvUnbE",
    description: "Label of the time estimate in task pricing, typed such as 1h 30m",
  },
  estimateHelp: {
    id: "fjFA+QFK7I",
    defaultMessage:
      "Counts only for languages priced by the hour: their cost is this time at the hourly rate, shared between them.",
    description: "Help under the time estimate field of the task pricing dialog",
  },
  estimateInvalid: {
    defaultMessage: "Enter a time, such as 1h 30m or 45m.",
    id: "ay+QbkGZQA",
    description: "Error when the time estimate in task pricing can't be read. Keep 1h 30m and 45m",
  },
  feeField: {
    id: "/vkBLbtzp+",
    defaultMessage: "Fixed fee (USD)",
    description: "Label of the task's fixed fee field",
  },
  feeHelp: {
    id: "0qxrXQK9Co",
    defaultMessage:
      "Replaces the card's prices for the whole {step} step; charged when the task is done.",
    description: "Help under the fixed fee field of the task pricing dialog",
  },
  feeInvalid: {
    id: "MV67KSe34a",
    defaultMessage: "Enter an amount in US dollars, such as 250.",
    description: "Error when the fixed fee is not an amount",
  },
  noCard: {
    defaultMessage: "The project budget's card",
    id: "j6f8ouDNtJ",
    description: "Task pricing option: the step has no rate card of its own",
  },
  pricingDescription: {
    id: "ff3jae0jNL",
    defaultMessage:
      "Each language is priced by the card's rate for it, as the card is now. Later changes to the card leave this task's prices as they are.",
    description: "Description of the task pricing dialog",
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
    id: "9jFpUvfD8P",
    defaultMessage: "Pricing for the {step} step",
    description: "Title of the task pricing dialog",
  },
  projectCardHelp: {
    defaultMessage: "The {step} step has no card of its own.",
    id: "sxr1MqdUhE",
    description:
      "Under the rate card in task pricing when the project budget's card is used. Step is a step name, e.g. Translation",
  },
  rateCardField: {
    id: "T/m7uQWvYV",
    defaultMessage: "Rate card",
    description: "Label of the task's rate card field",
  },
  rateCardHelp: {
    defaultMessage: "Prices each language of the {step} step, as the card is now.",
    id: "sd918DwP32",
    description:
      "Under the chosen rate card in task pricing. Step is a step name, e.g. Translation. Later changes to the card don't change the task's prices",
  },
  savePricing: {
    id: "3vjWR/XxKD",
    defaultMessage: "Save pricing",
    description: "Button that saves a step's pricing",
  },
});
