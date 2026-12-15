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

export const planUsageSummaryMessages = defineMessages({
  aiCreditLabel: {
    defaultMessage: "AI credit",
    id: "irXfth6Sy9",
    description: "Label on the app footer button that shows AI credit usage for the billing cycle",
  },
  openAiCreditAriaLabel: {
    defaultMessage: "Open AI credit usage: {usage}",
    id: "uOuNhrow7e",
    description:
      "Accessible name for the footer AI credit button; usage is the credit used against the allowance",
  },
  creditUsedOfGranted: {
    defaultMessage: "{used} / {granted}",
    id: "1KJbsUnbXE",
    description:
      "Compact AI credit used against the allowance in the app footer, both money amounts",
  },
  creditUnavailable: {
    defaultMessage: "Unavailable",
    id: "W8zmu0Fll1",
    description: "Footer AI credit value when usage could not be loaded",
  },
  unlimited: {
    defaultMessage: "Unlimited",
    id: "JErdH17XVy",
    description: "Footer AI credit value when the plan has no fixed AI credit allowance",
  },
  creditThisCycle: {
    defaultMessage: "AI credit this cycle",
    id: "kkMgNsaiAu",
    description: "Title of the AI credit quick view opened from the app footer",
  },
  creditUsedOfGrantedLong: {
    defaultMessage: "{used} of {granted} used",
    id: "Vkuwl4b+X7",
    description: "AI credit used against the allowance in the quick view, both money amounts",
  },
  creditUsedUnlimited: {
    defaultMessage: "{used} used",
    id: "tB4Sg0A5vD",
    description: "AI credit used this cycle when the plan has no fixed allowance",
  },
  creditRemaining: {
    defaultMessage: "{remaining} remaining",
    id: "gOFmKJfoMx",
    description: "AI credit left this cycle; remaining is a money amount",
  },
  creditResets: {
    defaultMessage: "Resets {date}",
    id: "XH7xMB4L4v",
    description: "When the AI credit allowance resets; date is a short month and day",
  },
  noCreditAllowance: {
    defaultMessage:
      "This workspace has no AI credit allowance yet. Choose a plan to use AI features.",
    id: "RZZxSAH3Km",
    description: "Quick view text when the workspace has no AI credit balance",
  },
  loadingPlanUsageAriaLabel: {
    defaultMessage: "Loading plan usage",
    id: "wgpJwxQgNi",
    description: "Accessible label for the plan usage summary skeleton",
  },
  noActivePlan: {
    defaultMessage: "No active plan",
    id: "TPju9eiMWa",
    description: "Fallback plan name when the workspace has no active subscription",
  },
  loadingPlan: {
    defaultMessage: "Loading plan",
    id: "w4kK/l0YhQ",
    description: "Plan name shown on the footer control while billing data is loading",
  },
  chooseAPlan: {
    defaultMessage: "Choose a plan",
    id: "lYqcYOvV+9",
    description: "Plan name shown on the footer control when no plan is active",
  },
  loadError: {
    defaultMessage: "Couldn’t load plan usage. Open billing to try again.",
    id: "FCCakqtYG4",
    description: "Error message when plan usage data fails to load",
  },
  seeAllPlans: {
    defaultMessage: "See all plans",
    id: "MOBnxmS8ik",
    description: "Link to the available plans section from the plan usage dialog",
  },
  openBilling: {
    defaultMessage: "Open billing",
    id: "eTERhCaPbB",
    description: "Link to the billing page from the plan usage dialog",
  },
  accessUntil: {
    defaultMessage: "Access until {date}",
    id: "l8JOw0VDJ/",
    description: "Renewal copy when the active plan is scheduled to cancel",
  },
  renewsOn: {
    defaultMessage: "Renews on {date}",
    id: "kOJgaHjhFH",
    description: "Renewal copy for an active plan that renews on a date",
  },
});
