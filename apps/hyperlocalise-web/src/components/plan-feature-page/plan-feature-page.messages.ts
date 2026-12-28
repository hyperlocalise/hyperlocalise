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

/** What each feature is called in the left menu. */
export const planFeaturePageTitles = defineMessages({
  guidelines: {
    defaultMessage: "Guideline",
    id: "G1W04d1Wz2",
    description: "Page title of a feature that isn't in the workspace's plan",
  },
  automations: {
    defaultMessage: "Automations",
    id: "+PxMGhlb8+",
    description: "Page title of a feature that isn't in the workspace's plan",
  },
  "queries-board": {
    defaultMessage: "Queries",
    id: "Sy84f+9pdV",
    description: "Page title of a feature that isn't in the workspace's plan",
  },
});

export const guidelinesBenefitMessages = defineMessages({
  benefit1: {
    defaultMessage: "Keep the style and rules of every market in one place",
    id: "sfSq3OO6MF",
    description: "What people can do with Guideline, on the page that says which plan has it",
  },
  benefit2: {
    defaultMessage: "AI follows them when it translates",
    id: "BsjZO8CdFn",
    description: "What people can do with Guideline, on the page that says which plan has it",
  },
  benefit3: {
    defaultMessage: "Check translations against them in the content editor",
    id: "mJedwrmlUE",
    description: "What people can do with Guideline, on the page that says which plan has it",
  },
});

export const automationsBenefitMessages = defineMessages({
  benefit1: {
    defaultMessage: "Translate new content on a schedule, or when it changes",
    id: "2EnrJ9K9Zt",
    description: "What people can do with Automations, on the page that says which plan has it",
  },
  benefit2: {
    defaultMessage: "Send work to reviewers and finished translations to your tools",
    id: "nQAUXp+7vi",
    description: "What people can do with Automations, on the page that says which plan has it",
  },
  benefit3: {
    defaultMessage: "See every run, and run one again",
    id: "BXCGsltjyQ",
    description: "What people can do with Automations, on the page that says which plan has it",
  },
});

export const queriesBenefitMessages = defineMessages({
  benefit1: {
    defaultMessage: "Ask about a string where you translate it",
    id: "S7dHCetpqd",
    description: "What people can do with Queries, on the page that says which plan has it",
  },
  benefit2: {
    defaultMessage: "Assign a query to the person who knows, with a due date",
    id: "Ag700+eE99",
    description: "What people can do with Queries, on the page that says which plan has it",
  },
  benefit3: {
    defaultMessage: "See every open query of the workspace in one list",
    id: "+Q6zDhPrZ+",
    description: "What people can do with Queries, on the page that says which plan has it",
  },
});
