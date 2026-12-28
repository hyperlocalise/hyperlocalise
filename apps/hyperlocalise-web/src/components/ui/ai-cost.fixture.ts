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
import type { AiCost } from "./ai-cost";

/** What one image or video costs, for the stories of screens that make them. */
export function sampleAiCost(costUsd: number, leftUsd = 14.3): AiCost {
  return {
    state: "ready",
    costUsd,
    credit: {
      level: leftUsd > 0 ? "left" : "none",
      enough: costUsd <= leftUsd,
      leftUsd,
      grantedUsd: 50,
      resetAt: Date.UTC(2027, 0, 1, 12),
      wayOut: { can: "change", href: "/org/acme/settings/billing/plans" },
    },
  };
}
