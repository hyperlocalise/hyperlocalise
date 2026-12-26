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

export const aiCostMessages = defineMessages({
  left: {
    defaultMessage: "{amount} AI credit left",
    id: "f/Bs8k2u15",
    description:
      "Beside the estimated cost of AI work: how much of the workspace's AI credit is left before it runs. {amount} is money",
  },
  unlimited: {
    defaultMessage: "unlimited AI credit",
    id: "6W5lr1wBkd",
    description:
      "Beside the estimated cost of AI work, when the workspace's plan has no limit: ~$1.86 · unlimited AI credit",
  },
  enough: {
    defaultMessage: "Enough AI credit left",
    id: "JeOWqJn7/V",
    description:
      "Beside a button that starts AI work, for people who may not see amounts: the workspace has enough AI credit for it",
  },
  notEnough: {
    defaultMessage: "Not enough AI credit left",
    id: "WWhEDq/+xe",
    description:
      "Beside a button that starts AI work, for people who may not see amounts: it may cost more than the workspace has left",
  },
  usesCredit: {
    defaultMessage: "Uses AI credit",
    id: "r6VAWLGiUA",
    description:
      "Beside a button that starts AI work, when it is not known what it costs or whether the AI credit is enough",
  },
  usesUnder: {
    defaultMessage: "Uses under {cost} of AI credit",
    id: "+c8p49Jg3U",
    description: "Tooltip of a small AI action, such as one suggestion. {cost} is $0.01",
  },
  usesAbout: {
    defaultMessage: "Uses about {cost} of AI credit",
    id: "fnh3SDQsdR",
    description:
      "Tooltip of a small AI action, such as one suggestion. {cost} is estimated money, such as $0.03",
  },
  noneUntil: {
    defaultMessage: "No AI credit left until {date}.",
    id: "gt3gEgADa1",
    description:
      "Beside a disabled button for a small AI action. The workspace's AI credit renews on {date}",
  },
  noneNow: {
    defaultMessage: "No AI credit left.",
    id: "JpbXUFFDKc",
    description:
      "Beside a disabled button for a small AI action, when the workspace has used all its AI credit",
  },
  none: {
    defaultMessage: "No AI credit left",
    id: "u2esU+n13o",
    description: "In place of the cost of AI work, when the workspace has used all its AI credit",
  },
  renews: {
    defaultMessage: "Renews {date}",
    id: "+vhrlTc+2/",
    description: "Under 'No AI credit left': the day the workspace's AI credit renews",
  },
  askAdmin: {
    defaultMessage: "Ask an admin to change the plan.",
    id: "x9nzUXxmli",
    description:
      "Under 'No AI credit left', for people who can't change the workspace's plan themselves",
  },
  changePlan: {
    defaultMessage: "Change plan",
    id: "ivPezjidWX",
    description: "Button in place of the one that starts AI work, when no AI credit is left",
  },
  ownKey: {
    defaultMessage: "Billed to your {provider} key",
    id: "MmugTS3ZFG",
    description:
      "In place of the cost of AI work that runs on the workspace's own API key. {provider} is a company or product such as OpenAI or DeepL",
  },
  ownKeys: {
    defaultMessage: "Billed to your own keys",
    id: "lz3VP+m2X7",
    description:
      "In place of the cost of AI work that runs on several of the workspace's own API keys",
  },
  estimating: {
    defaultMessage: "Estimating cost…",
    id: "fdjEr0K097",
    description: "Shown while the cost of AI work is worked out",
  },
  retry: {
    defaultMessage: "Estimate the cost again",
    id: "nDaLr6HwmP",
    description: "Button shown when working out the cost of AI work failed",
  },
  unknown: {
    defaultMessage: "Cost isn’t known yet",
    id: "za91Durv60",
    description: "In place of the cost of AI work when no price is known",
  },
  nothing: {
    defaultMessage: "No cost",
    id: "9tnCzNTCRX",
    description: "In place of the cost of AI work when the AI has nothing to do",
  },
  under: {
    defaultMessage: "under {cost}",
    id: "onvL9mC+lC",
    description: "Estimated cost of very little AI work: under $0.01",
  },
  credit: {
    defaultMessage: "AI credit",
    id: "BZrpTWCbFh",
    description: "Names the bar that shows how much AI credit is used, for screen readers",
  },
  creditValue: {
    defaultMessage: "{used} of {granted} used after this",
    id: "ZDKdLc8aLu",
    description:
      "Read by screen readers for the bar of AI credit: what is used once this work has run. Both are money",
  },
  short: {
    defaultMessage: "This may cost {amount} more than your workspace has left.",
    id: "eEe8ONoetk",
    description:
      "Warning before AI work that may cost more than the AI credit left. {amount} is the missing money",
  },
  shortHidden: {
    defaultMessage: "This may cost more AI credit than your workspace has left.",
    id: "PSzSldnb3q",
    description:
      "Warning before AI work that may cost more than the AI credit left, for people who may not see amounts",
  },
  shortUntil: {
    defaultMessage: "Other AI work will stop until {date}.",
    id: "va32J3G7EG",
    description:
      "Follows a warning that AI work may use all the credit. The credit renews on {date}",
  },
  shortAsk: {
    defaultMessage: "Do less at once, or ask an admin to change the plan.",
    id: "NuL7KxXGoO",
    description: "Follows a warning that AI work may use all the credit: what people can do",
  },
  shortChange: {
    defaultMessage: "Do less at once, or change the plan.",
    id: "mJHOyF/Pku",
    description: "Follows a warning that AI work may use all the credit: what an admin can do",
  },
  startAnyway: {
    defaultMessage: "Start anyway",
    id: "eskghgOkH+",
    description:
      "Button that starts AI work although it may cost more than the AI credit left, below a warning that says so",
  },
});
