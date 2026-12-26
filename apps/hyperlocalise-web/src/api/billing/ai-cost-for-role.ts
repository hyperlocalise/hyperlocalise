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
import { hasCapability } from "@/api/auth/policy";
import type { AiCreditLeft } from "@/lib/billing/ai-credit-left";
import type { OrganizationMembershipRole } from "@/lib/database/types";

/**
 * A cost and the AI credit left, as a role may see them. People who can't see billing get no
 * amounts, only whether the credit is enough.
 */
export function aiCostForRole(
  { costUsd, credit }: { costUsd: number | null; credit: AiCreditLeft | null },
  role: OrganizationMembershipRole,
) {
  return {
    amounts: hasCapability(role, "billing:read")
      ? { costUsd, leftUsd: credit?.leftUsd ?? null, grantedUsd: credit?.grantedUsd ?? null }
      : null,
    credit: credit && {
      level: credit.level,
      enough: isEnough(costUsd, credit),
      resetAt: credit.resetAt,
    },
    canChangePlan: hasCapability(role, "billing:write"),
  };
}

/** Null when the cost is not known. */
function isEnough(costUsd: number | null, credit: AiCreditLeft) {
  if (credit.level === "unlimited") return true;
  if (credit.level === "none") return false;
  return costUsd === null || credit.leftUsd === null ? null : costUsd <= credit.leftUsd;
}
