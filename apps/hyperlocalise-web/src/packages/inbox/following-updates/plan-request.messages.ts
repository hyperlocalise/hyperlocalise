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
"use client";

import { defineMessages, type IntlShape } from "react-intl";

/** What someone asks the admins for, by feature. */
const planRequestMessages = defineMessages({
  seats: {
    defaultMessage: "{name} asks for more seats",
    id: "/TmvC9UVyJ",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more seats",
  },
  projects: {
    defaultMessage: "{name} asks for more projects",
    id: "59Q275cQ4o",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more projects",
  },
  automations: {
    defaultMessage: "{name} asks for more automations",
    id: "kJDXVfQ9Go",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more automations",
  },
  integrations: {
    defaultMessage: "{name} asks for more integrations",
    id: "ozU6AzeATh",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more integrations",
  },
  guideline_checks: {
    defaultMessage: "{name} asks for more guideline checks",
    id: "P05Jq/dOxq",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more guideline checks",
  },
  ai_tokens: {
    defaultMessage: "{name} asks for more AI credit",
    id: "kM1pfFWAQ5",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more AI credit",
  },
  ai_features: {
    defaultMessage: "{name} asks for AI features",
    id: "nxKKDDoVFZ",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for AI features",
  },
  guidelines: {
    defaultMessage: "{name} asks for Guidelines",
    id: "kcAo6dQXvS",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for Guidelines",
  },
  "queries-board": {
    defaultMessage: "{name} asks for Queries",
    id: "0loJZgcqjT",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for Queries",
  },
  automation_workflow: {
    defaultMessage: "{name} asks for workflows",
    id: "Hz7bnUn7RW",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for workflows",
  },
  activity_log_history_days: {
    defaultMessage: "{name} asks for more activity history",
    id: "PrDxmPSXLP",
    description:
      "Update for an admin, who can change the plan. name is the person who asks, such as: Lena Fischer asks for more activity history",
  },
  other: {
    defaultMessage: "{name} asks for a bigger plan",
    id: "/gXZIHyJPj",
    description: "Update for an admin, who can change the plan. name is the person who asks",
  },
});

/** How much of a limit was used when someone asked for more. */
const planUsedMessages = defineMessages({
  seats: {
    defaultMessage:
      "{used, number} of {limit, plural, one {# seat} other {# seats}} used on {plan}",
    id: "KKBQhIXWpz",
    description: "How much of the plan is used, such as: 5 of 5 seats used on Starter",
  },
  projects: {
    defaultMessage:
      "{used, number} of {limit, plural, one {# project} other {# projects}} used on {plan}",
    id: "vpu1fdH5ae",
    description: "How much of the plan is used, such as: 5 of 5 projects used on Starter",
  },
  automations: {
    defaultMessage:
      "{used, number} of {limit, plural, one {# automation} other {# automations}} used on {plan}",
    id: "MrLehDNmMY",
    description: "How much of the plan is used, such as: 5 of 5 automations used on Starter",
  },
  integrations: {
    defaultMessage:
      "{used, number} of {limit, plural, one {# integration} other {# integrations}} used on {plan}",
    id: "iDHRT/0QqV",
    description: "How much of the plan is used, such as: 5 of 5 integrations used on Starter",
  },
  guideline_checks: {
    defaultMessage:
      "{used, number} of {limit, plural, one {# guideline check} other {# guideline checks}} used on {plan}",
    id: "Hzr64PkgeE",
    description: "How much of the plan is used, such as: 5 of 5 guideline checks used on Starter",
  },
});

const isKeyOf = <T extends object>(messages: T, key: string): key is Extract<keyof T, string> =>
  Object.hasOwn(messages, key);

/** "Lena Fischer asks for more seats". A feature this version doesn't know is "a bigger plan". */
export function formatPlanRequest(
  intl: Pick<IntlShape, "formatMessage">,
  { name, featureId }: { name: string; featureId: string | null | undefined },
): string {
  const key = featureId && isKeyOf(planRequestMessages, featureId) ? featureId : "other";
  return intl.formatMessage(planRequestMessages[key], { name });
}

/** "5 of 5 seats used on Starter". Null for what isn't counted. */
export function formatPlanUsed(
  intl: Pick<IntlShape, "formatMessage">,
  {
    featureId,
    used,
    limit,
    plan,
  }: { featureId: string; used: number; limit: number; plan: string },
): string | null {
  return isKeyOf(planUsedMessages, featureId) && limit > 0
    ? intl.formatMessage(planUsedMessages[featureId], { used, limit, plan })
    : null;
}
