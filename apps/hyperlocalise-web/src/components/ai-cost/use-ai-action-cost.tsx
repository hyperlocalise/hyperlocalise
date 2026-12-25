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
import { useParams } from "next/navigation";
import { FormattedMessage } from "react-intl";

import type { AiCost } from "@/components/ui/ai-cost";
import { NumberSource } from "@/components/ui/estimate";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import type { AiAction } from "@/lib/billing/past-action-cost";

import { aiCostFromAnswer } from "./ai-cost-from-answer";
import { aiActionCostMessages as messages } from "./use-ai-action-cost.messages";

/**
 * What one image, video or document costs in the workspace of the address, and the AI credit left.
 * Null while it isn't `enabled`, and outside a workspace.
 */
export function useAiActionCost(
  action: AiAction,
  { enabled }: { enabled: boolean },
): AiCost | null {
  const organizationSlug = useParams<{ organizationSlug?: string }>()?.organizationSlug;
  const isAsked = enabled && organizationSlug !== undefined;
  const query = useQuery({
    queryKey: ["ai-action-cost", organizationSlug, action],
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"]["ai-action-costs"][
        ":action"
      ].$get({ param: { organizationSlug: organizationSlug!, action } });
      if (!response.ok) throw new Error("ai_action_cost_failed");
      return (await response.json()).estimate;
    },
    enabled: isAsked,
  });
  if (!isAsked) return null;
  if (query.data) {
    return aiCostFromAnswer(query.data, {
      organizationSlug,
      details:
        query.data.amounts?.costUsd == null ? (
          <Text size="small">
            <FormattedMessage {...messages.noPrice} />
          </Text>
        ) : (
          <NumberSource kind="estimated">
            <FormattedMessage {...messages[action]} />
          </NumberSource>
        ),
    });
  }
  return query.isError
    ? { state: "failed", onRetry: () => void query.refetch() }
    : { state: "loading" };
}
