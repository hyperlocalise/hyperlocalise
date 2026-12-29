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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hasCapability } from "@/api/auth/policy";
import { useAppShellRole } from "@/components/app-shell/store/app-shell-role-context";
import type { PlanLimitKind, PlanLimitProps, PlanWayOut } from "@/components/ui/plan-limit";
import { buildAvailablePlansHref } from "@/lib/billing/plan-usage";
import type { PlanRequestFeature, WorkspacePlanLimits } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

/** Reads what is left again. Call it after something that the plan counts was added or removed. */
export const planLimitsQueryKey = (organizationSlug: string) => ["plan-limits", organizationSlug];

/** What the plan has left. No data while billing doesn't answer, and then nothing is said about it. */
export function usePlanLimits(
  organizationSlug: string,
  { enabled = true, staleTime }: { enabled?: boolean; staleTime?: number } = {},
) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: planLimitsQueryKey(organizationSlug),
    queryFn: () => client.billing.planLimits(organizationSlug),
    enabled: enabled && !loading,
    retry: false,
    staleTime,
  });
}

/** Asks an admin for more of `feature`. The ask shows wherever the same limit does. */
function useAskAdmin(
  organizationSlug: string,
  feature: PlanRequestFeature,
  limits: WorkspacePlanLimits | undefined,
): PlanWayOut {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const queryKey = planLimitsQueryKey(organizationSlug);
  const ask = useMutation({
    mutationFn: () => client.billing.requestPlanChange(organizationSlug, feature),
    onSuccess: ({ request }) => {
      queryClient.setQueryData<WorkspacePlanLimits>(
        queryKey,
        (current) =>
          current && {
            ...current,
            requests: [
              ...current.requests.filter(({ featureId }) => featureId !== feature),
              request,
            ],
          },
      );
    },
    // Refused when the person became an admin meanwhile, which the next read says.
    onError: () => queryClient.invalidateQueries({ queryKey }),
  });
  const standing = limits?.requests.find(({ featureId }) => featureId === feature);
  return {
    can: "ask",
    adminNames: limits?.adminNames ?? [],
    askedAt: (standing ?? ask.data?.request)?.askedAt ?? null,
    pending: ask.isPending,
    failed: ask.isError,
    onAsk: () => ask.mutate(),
  };
}

/**
 * What this person can do when the plan has no `feature`, or no more of it: change the plan, or ask
 * an admin. The plan is only read for people who can't change it.
 */
export function usePlanWayOut(
  organizationSlug: string,
  feature: PlanRequestFeature,
  { enabled = true } = {},
): PlanWayOut {
  const role = useAppShellRole();
  const canChange = role === null || hasCapability(role, "billing:write");
  const { data } = usePlanLimits(organizationSlug, { enabled: enabled && !canChange });
  const ask = useAskAdmin(organizationSlug, feature, data);
  return canChange || data?.canChangePlan
    ? { can: "change", href: buildAvailablePlansHref(organizationSlug) }
    : ask;
}

/** What this person can do about AI credit, for `aiCostFromAnswer`. Null while enough is left. */
export function useAiCreditWayOut(
  organizationSlug: string,
  estimate:
    | { credit: { level: string; enough: boolean | null } | null; canChangePlan: boolean }
    | null
    | undefined,
): PlanWayOut | null {
  const isGone = estimate?.credit?.level === "none";
  const { data } = usePlanLimits(organizationSlug, {
    enabled: isGone && !estimate?.canChangePlan,
  });
  const ask = useAskAdmin(organizationSlug, "ai_tokens", data);
  if (!estimate?.credit || (!isGone && estimate.credit.enough !== false)) return null;
  return estimate.canChangePlan
    ? { can: "change", href: buildAvailablePlansHref(organizationSlug) }
    : ask;
}

/**
 * How much of `kind` is left, and what this person can do once none is. Null while it is not known,
 * so that the button beside it works as if there were no limit.
 */
export function usePlanLimit(
  organizationSlug: string,
  kind: PlanLimitKind,
  { enabled = true } = {},
): PlanLimitProps | null {
  // What the plan counts changes on other pages too, so a page that opens counts again.
  const { data } = usePlanLimits(organizationSlug, { enabled, staleTime: 0 });
  const ask = useAskAdmin(organizationSlug, kind, data);
  const limit = data?.limits.find(({ featureId }) => featureId === kind);
  if (!data || !limit) return null;
  return {
    limit: { ...limit, kind, plan: data.plan.name },
    wayOut: data.canChangePlan
      ? { can: "change", href: buildAvailablePlansHref(organizationSlug) }
      : ask,
  };
}
