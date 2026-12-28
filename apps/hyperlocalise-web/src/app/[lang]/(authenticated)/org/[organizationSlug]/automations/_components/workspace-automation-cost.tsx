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
import { useQuery } from "@tanstack/react-query";

import { aiCostFromAnswer } from "@/components/ai-cost/ai-cost-from-answer";
import { useAiCreditWayOut } from "@/components/billing/use-plan-limits";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { apiClient } from "@/lib/api-client-instance";
import { AutomationCost } from "@/packages/automations/estimating-costs/automation-cost";
import { runsPerMonth } from "@/packages/automations/estimating-costs/runs-per-month";

/** Loads what the automation's last runs cost. The month follows the schedule as it is edited. */
export function WorkspaceAutomationCost({
  organizationSlug,
  automationId,
  form,
}: {
  organizationSlug: string;
  automationId: string;
  form: WorkspaceAutomationFormState;
}) {
  const { data } = useQuery({
    queryKey: ["workspace-automation-cost", organizationSlug, automationId],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[":automationId"][
        "ai-cost"
      ].$get({ param: { organizationSlug, automationId } });
      if (response.status !== 200) throw new Error("automation_cost_failed");
      return response.json();
    },
  });
  const wayOut = useAiCreditWayOut(organizationSlug, data?.estimate);
  if (!data) return null;
  return (
    <AutomationCost
      cost={aiCostFromAnswer(data.estimate, { wayOut })}
      runs={data.runs}
      runsPerMonth={
        form.triggerMode === "scheduled"
          ? runsPerMonth({ cadence: form.scheduledCadence })
          : form.triggerMode === "manual"
            ? null
            : data.runsPerMonth
      }
      translates={
        form.contentfulEnabled || form.crowdinEnabled || form.assignTranslateWithAgentEnabled
      }
    />
  );
}
