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

export const autoTopupMessages = defineMessages({
  title: {
    defaultMessage: "Auto top-up",
    id: "mzePSab/LG",
    description: "Title of the billing section for buying AI credit automatically",
  },
  intro: {
    defaultMessage:
      "Buy more AI credit when it runs low, so that AI features don't stop. Credit you buy never expires.",
    id: "gLqAo0UyC7",
    description: "Under the title of the auto top-up section on the billing page",
  },
  enabled: {
    defaultMessage: "Buy AI credit automatically",
    id: "bWknqgTllT",
    description: "Checkbox that turns auto top-up on. The amounts below it show once it is ticked",
  },
  threshold: {
    defaultMessage: "When less than",
    id: "TVpv+ieBf/",
    description:
      "Label of an amount in US dollars: AI credit is bought when less than this much is left",
  },
  thresholdHint: {
    defaultMessage: "AI credit that is left",
    id: "DC5M954dbe",
    description: "Under the amount labelled 'When less than': what the amount is compared with",
  },
  amount: {
    defaultMessage: "Buy",
    id: "j4SojR93kg",
    description: "Label of an amount in US dollars: how much AI credit is bought each time",
  },
  amountHint: {
    defaultMessage: "Charged to your saved card each time",
    id: "goExL0PIPg",
    description: "Under the amount of AI credit to buy each time",
  },
  monthlyLimit: {
    defaultMessage: "Monthly limit",
    id: "Dki/a3VY7N",
    description: "Label of the most that auto top-up may charge in a month, in US dollars",
  },
  monthlyLimitHint: {
    defaultMessage: "Leave it empty for no limit",
    id: "muYOw6BRwv",
    description: "Under the most that auto top-up may charge in a month",
  },
  chargedThisMonth: {
    defaultMessage: "{charged} charged this month",
    id: "rdeWKHTPAa",
    description:
      "Under the monthly limit of auto top-up. charged is an amount of money, such as: $40.00 charged this month",
  },
  thresholdWrong: {
    defaultMessage: "Enter whole dollars, from {min} to {max}.",
    id: "HXf8SFUt+K",
    description:
      "Under an amount of auto top-up that can't be saved. min and max are amounts of money",
  },
  monthlyLimitWrong: {
    defaultMessage: "Enter whole dollars, at least what you buy each time and at most {max}.",
    id: "bAy6JcCqAx",
    description:
      "Under the monthly limit of auto top-up when it can't be saved. max is an amount of money",
  },
  save: {
    defaultMessage: "Save",
    id: "bcg5D44WPQ",
    description: "Button that saves auto top-up on the billing page",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "4ZqcFNJjSh",
    description: "Button that saves auto top-up on the billing page, while it is saving",
  },
  saveFailed: {
    defaultMessage: "Couldn't save auto top-up",
    id: "i58cTI23Cd",
    description: "Title of the message shown when auto top-up can't be saved",
  },
  noCard: {
    defaultMessage: "Add a card to turn on auto top-up.",
    id: "DCzSp9uOXQ",
    description: "In the auto top-up section, for a workspace without a saved card",
  },
  cardGone: {
    defaultMessage: "There is no saved card, so no AI credit is bought. Add a card.",
    id: "Jnexj0FGg+",
    description: "In the auto top-up section, when it is on but the card was removed",
  },
  addCard: {
    defaultMessage: "Add a card",
    id: "LDYMkARMRq",
    description: "Button of the auto top-up section. It opens the page for payment details",
  },
  paused: {
    defaultMessage:
      "Paused, because several payments failed. Update your card so that AI credit can be bought again.",
    id: "1aFcV2xxcO",
    description: "In the auto top-up section, when it stopped after failed payments",
  },
  updateCard: {
    defaultMessage: "Update card",
    id: "O303oQGXO6",
    description: "Button of the auto top-up section. It opens the page for payment details",
  },
  portalFailed: {
    defaultMessage: "Couldn't open payment details",
    id: "0yn2gWbZxF",
    description: "Title of the message shown when the page for payment details does not open",
  },
  viewOff: {
    defaultMessage: "Off",
    id: "9yfjrb1zQH",
    description: "Auto top-up is off, for people who can't change it",
  },
  viewOn: {
    defaultMessage: "Buys {amount} when less than {threshold} is left.",
    id: "t2q8haDKVb",
    description:
      "What auto top-up does, for people who can't change it. Both are amounts of money, such as: Buys $20.00 when less than $5.00 is left.",
  },
  viewLimit: {
    defaultMessage: "At most {limit} a month.",
    id: "OFeR4irwmg",
    description:
      "The monthly limit of auto top-up, for people who can't change it. limit is an amount of money",
  },
  loadFailed: {
    defaultMessage: "Couldn't load auto top-up",
    id: "mT1ngHhqip",
    description: "Shown in the auto top-up section of the billing page when it can't be loaded",
  },
});
