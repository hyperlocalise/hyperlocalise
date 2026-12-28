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

import { aiCreditLeft } from "./ai-credit-left";

const balance = {
  granted: 50,
  remaining: 14.3,
  unlimited: false,
  overageAllowed: false,
  nextResetAt: 1_798_761_600_000,
};

describe("aiCreditLeft", () => {
  it("says what is left and when it renews", () => {
    expect(aiCreditLeft({ allowed: true, balance })).toEqual({
      level: "left",
      leftUsd: 14.3,
      grantedUsd: 50,
      resetAt: balance.nextResetAt,
    });
  });

  it("says none when billing refuses the next action, also for a leftover of less than a cent", () => {
    expect(
      aiCreditLeft({ allowed: false, balance: { ...balance, remaining: 0.004 } }),
    ).toMatchObject({ level: "none", leftUsd: 0 });
  });

  it("treats a plan that bills what goes over as unlimited", () => {
    for (const change of [{ unlimited: true }, { overageAllowed: true }]) {
      expect(
        aiCreditLeft({ allowed: true, balance: { ...balance, ...change, remaining: 0 } }),
      ).toMatchObject({ level: "unlimited", leftUsd: null });
    }
  });

  it("says none when a spending limit stops a plan that bills what goes over", () => {
    expect(
      aiCreditLeft({
        allowed: false,
        balance: { ...balance, overageAllowed: true, remaining: -9 },
      }),
    ).toMatchObject({ level: "none", leftUsd: 0 });
  });

  it("knows nothing without a balance", () => {
    expect(aiCreditLeft({ allowed: false, balance: null })).toBeNull();
  });
});
