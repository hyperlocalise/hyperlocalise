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
import type { ReactNode } from "react";

import type { aiCostForRole } from "@/api/billing/ai-cost-for-role";
import type { AiCost } from "@/components/ui/ai-cost";
import { buildAvailablePlansHref } from "@/lib/billing/plan-usage";

/** The cost and credit that the server answers with, for `AiCostLine` or `FormDialog`. */
export function aiCostFromAnswer(
  { amounts, credit, canChangePlan }: ReturnType<typeof aiCostForRole>,
  {
    organizationSlug,
    details,
    outdated,
  }: { organizationSlug: string; details?: ReactNode; outdated?: boolean },
): AiCost {
  return {
    state: "ready",
    costUsd: amounts ? amounts.costUsd : undefined,
    credit: credit && {
      ...credit,
      leftUsd: amounts?.leftUsd,
      grantedUsd: amounts?.grantedUsd,
      changePlanHref: canChangePlan ? buildAvailablePlansHref(organizationSlug) : undefined,
    },
    details: amounts ? details : undefined,
    outdated,
  };
}
