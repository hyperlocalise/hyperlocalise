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
import { describe, expect, it } from "vite-plus/test";

import type { AiCreditLeft } from "@/lib/billing/ai-credit-left";

import { aiCostForRole } from "./ai-cost-for-role";

const credit: AiCreditLeft = { level: "left", leftUsd: 5, grantedUsd: 50, resetAt: 1 };

describe("aiCostForRole", () => {
  it("shows amounts and the plan to admins", () => {
    expect(aiCostForRole({ costUsd: 8, credit }, "admin")).toEqual({
      amounts: { costUsd: 8, leftUsd: 5, grantedUsd: 50 },
      credit: { level: "left", enough: false, resetAt: 1 },
      canChangePlan: true,
    });
  });

  it("tells translators only whether it is enough", () => {
    expect(aiCostForRole({ costUsd: 2, credit }, "translator")).toEqual({
      amounts: null,
      credit: { level: "left", enough: true, resetAt: 1 },
      canChangePlan: false,
    });
  });

  it("doesn't guess when the cost or the credit is not known", () => {
    expect(aiCostForRole({ costUsd: null, credit }, "admin").credit?.enough).toBeNull();
    expect(aiCostForRole({ costUsd: 2, credit: null }, "admin").credit).toBeNull();
  });
});
