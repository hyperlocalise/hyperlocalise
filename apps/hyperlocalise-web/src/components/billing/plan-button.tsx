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
import type { ComponentProps } from "react";

import { usePlanLimits, usePlanWayOut } from "@/components/billing/use-plan-limits";
import {
  PlanFeatureNotice,
  PlanHistoryNotice,
  PlanWayOutAction,
  type PlanFeatureKind,
} from "@/components/ui/plan-limit";
import { autumnPlanIds } from "@/lib/billing/autumn-ids";
import type { PlanRequestFeature } from "@/lib/go-svc/go-svc-client.types";

/** Change plan, or Ask an admin for people who can't, where the plan lacks a feature. */
export function PlanButton({
  organizationSlug,
  feature = "ai_features",
  size = "sm",
  ...props
}: {
  organizationSlug: string;
  /** What the admin is asked for. */
  feature?: PlanRequestFeature;
} & Pick<ComponentProps<typeof PlanWayOutAction>, "variant" | "size">) {
  const wayOut = usePlanWayOut(organizationSlug, feature);
  return <PlanWayOutAction {...props} size={size} wayOut={wayOut} />;
}

/** The same with the plan that has the feature, in place of the work, such as the box of a chat. */
export function MissingPlanFeature({
  organizationSlug,
  feature,
  icon,
  variant,
}: {
  organizationSlug: string;
  feature: PlanFeatureKind;
  icon: ComponentProps<typeof PlanFeatureNotice>["icon"];
  variant?: ComponentProps<typeof PlanFeatureNotice>["variant"];
}) {
  const wayOut = usePlanWayOut(organizationSlug, feature);
  const { data } = usePlanLimits(organizationSlug);
  return (
    <PlanFeatureNotice
      feature={feature}
      icon={icon}
      plan={data?.plan.name}
      neededPlan={data?.featurePlans[feature]?.name}
      wayOut={wayOut}
      variant={variant}
    />
  );
}

/** How far back the plan shows activity, with Change plan or Ask an admin. */
export function PlanHistoryLimit({
  organizationSlug,
  days,
}: {
  organizationSlug: string;
  days: number;
}) {
  const wayOut = usePlanWayOut(organizationSlug, "activity_log_history_days");
  const { data } = usePlanLimits(organizationSlug);
  // The days of Enterprise are in its contract, and no plan shows more.
  const isBiggest = data?.plan.id === autumnPlanIds.enterprise;
  return <PlanHistoryNotice days={days} wayOut={isBiggest ? null : wayOut} />;
}
