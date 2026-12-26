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
import type { UxAuditEventData } from "@/lib/ux-audit/types";
import { UX_AUDIT_MARKETS_AT_ONCE } from "@/lib/ux-audit/types";

import {
  beginUxAuditStep,
  finishUxAuditStep,
  judgeUxAuditMarketStep,
  notifyUxAuditStep,
  stopUxAuditMarketStep,
  visitUxAuditCheckoutStep,
  visitUxAuditMarketStep,
} from "./steps/ux-audit";

/** One market that breaks doesn't stop the others. */
async function checkMarket(marketId: string) {
  try {
    if (!(await visitUxAuditMarketStep({ marketId }))) return;
    if (!(await visitUxAuditCheckoutStep({ marketId }).catch(() => true))) return;
    await judgeUxAuditMarketStep({ marketId });
  } catch {
    await stopUxAuditMarketStep({ marketId });
  }
}

export async function uxAuditWorkflow(event: UxAuditEventData) {
  "use workflow";

  const begun = await beginUxAuditStep({ auditId: event.auditId }).catch(async (error: unknown) => {
    await finishUxAuditStep({ auditId: event.auditId });
    throw error;
  });
  if (!begun) return;
  try {
    for (let index = 0; index < begun.marketIds.length; index += UX_AUDIT_MARKETS_AT_ONCE) {
      const group = begun.marketIds.slice(index, index + UX_AUDIT_MARKETS_AT_ONCE);
      await Promise.all(group.map((marketId) => checkMarket(marketId)));
    }
  } finally {
    // A workspace can't run another audit while one is open. It leaves a cancelled one as it is.
    await finishUxAuditStep({ auditId: event.auditId });
  }
  await notifyUxAuditStep({ auditId: event.auditId });
}
