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

import {
  resolveAiCreditMeter,
  buildAvailablePlansHref,
  buildPlanUsageHref,
  formatCompactUsageValue,
  formatPrimaryUsageSummary,
  formatRenewalDate,
  getUsageProgressPercent,
  hasPlanUsageMeter,
  isPlanUsageBillingPath,
  resolveActivePlanName,
  resolvePlanUsageSummary,
  resolveUsageDisplayBalance,
} from "@/lib/billing/plan-usage";

describe("plan usage helpers", () => {
  it("builds billing usage links and detects billing routes", () => {
    expect(buildPlanUsageHref("acme")).toBe("/org/acme/settings/billing#plan-usage");
    expect(buildAvailablePlansHref("acme")).toBe("/org/acme/settings/billing#available-plans");
    expect(isPlanUsageBillingPath("/org/acme/settings/billing", "acme")).toBe(true);
    expect(isPlanUsageBillingPath("/en/org/acme/settings/billing", "acme")).toBe(true);
    expect(isPlanUsageBillingPath("/org/acme/dashboard", "acme")).toBe(false);
  });

  it("resolves plan names from subscription, plan list, or plan id", () => {
    expect(
      resolveActivePlanName({
        activePlanId: "enterprise",
        activeSubscriptionPlanName: "Enterprise",
        plans: [{ id: "growth", name: "Growth" }],
      }),
    ).toBe("Enterprise");

    expect(
      resolveActivePlanName({
        activePlanId: "growth",
        activeSubscriptionPlanName: null,
        plans: [{ id: "growth", name: "Growth" }],
      }),
    ).toBe("Growth");

    expect(
      resolveActivePlanName({
        activePlanId: "enterprise",
        activeSubscriptionPlanName: null,
        plans: [],
      }),
    ).toBe("Enterprise");
  });

  it("formats compact usage values", () => {
    expect(formatCompactUsageValue(1_200_000, "en")).toBe("1.2M");
    expect(formatCompactUsageValue(2_000_000, "en")).toBe("2M");
  });

  it("writes amounts and dates in the given language", () => {
    const usage = formatPrimaryUsageSummary({ usage: 12.5, granted: 20, locale: "de" });
    expect(usage).toContain("12,50");
    expect(formatRenewalDate(Date.UTC(2027, 7, 24, 12), "de")).toBe("24.08.2027");
  });

  it("computes usage progress and summary copy", () => {
    expect(getUsageProgressPercent({ usage: 12, granted: 20 })).toBe(60);
    expect(formatPrimaryUsageSummary({ usage: 12, granted: 20, locale: "en" })).toMatch(
      /\$12\.00.*\$20\.00.*AI credit used/,
    );
  });

  it("builds a plan usage summary from Autumn customer data", () => {
    const summary = resolvePlanUsageSummary({
      subscriptions: [
        {
          planId: "enterprise",
          status: "active",
          currentPeriodEnd: Date.parse("2027-08-24T00:00:00.000Z"),
        },
      ],
      balances: {
        ai_tokens: {
          usage: 1_200,
          granted: 2_000,
          remaining: 800,
        },
      },
      plans: [{ id: "enterprise", name: "Enterprise" }],
      locale: "en",
    });

    expect(summary.activePlanName).toBe("Enterprise");
    expect(summary.renewalCopy).toMatch(/^Renews on /);
    expect(summary.renewalLabel).toContain("2027");
    expect(summary.usageProgressPercent).toBe(60);
    expect(summary.usageSummary).toMatch(/AI credit used/);

    const cancelingSummary = resolvePlanUsageSummary({
      subscriptions: [
        {
          planId: "enterprise",
          status: "active",
          canceledAt: Date.now(),
          currentPeriodEnd: Date.parse("2027-08-24T00:00:00.000Z"),
        },
      ],
      balances: {
        ai_tokens: {
          usage: 1_200,
          granted: 2_000,
          remaining: 800,
        },
      },
      plans: [{ id: "enterprise", name: "Enterprise" }],
      locale: "en",
    });

    expect(cancelingSummary.renewalCopy).toMatch(/^Access until /);
  });

  it("detects when a usage meter is available", () => {
    expect(
      hasPlanUsageMeter({
        activePlanName: "Growth",
        isScheduledForCancel: false,
        renewalLabel: null,
        renewalCopy: null,
        usageSummary: "$0.00 / $0.00 AI credit used",
        usageProgressPercent: null,
        unlimited: false,
      }),
    ).toBe(false);

    expect(
      hasPlanUsageMeter({
        activePlanName: "Enterprise",
        isScheduledForCancel: false,
        renewalLabel: "Aug 24, 2027",
        renewalCopy: "Renews on Aug 24, 2027",
        usageSummary: "$1,200.00 / $2,000.00 AI credit used",
        usageProgressPercent: 60,
        unlimited: false,
      }),
    ).toBe(true);
  });

  it("uses local workspace resource usage when provided", () => {
    expect(
      resolveUsageDisplayBalance({
        balance: {
          usage: 0,
          remaining: 1,
          granted: 1,
          unlimited: false,
          nextResetAt: 1_812_601_600_000,
        },
        localUsage: 1,
      }),
    ).toEqual({
      usage: 1,
      remaining: 0,
      granted: 1,
      unlimited: false,
      nextResetAt: 1_812_601_600_000,
    });
  });

  it("preserves Autumn remaining balance when local usage is unavailable", () => {
    expect(
      resolveUsageDisplayBalance({
        balance: {
          usage: 0,
          remaining: 1,
          granted: 1,
          unlimited: false,
          nextResetAt: null,
        },
      }),
    ).toMatchObject({
      usage: 0,
      remaining: 1,
      granted: 1,
    });
  });
});

describe("resolveAiCreditMeter", () => {
  it("returns null when the workspace has no AI credit balance", () => {
    expect(resolveAiCreditMeter(undefined)).toBeNull();
    expect(resolveAiCreditMeter({})).toBeNull();
  });

  it("reports usage, remaining credit and the reset date", () => {
    expect(
      resolveAiCreditMeter({
        ai_tokens: { usage: 42.1, granted: 100, remaining: 57.9, nextResetAt: 1_798_416_000_000 },
      }),
    ).toEqual({
      usage: 42.1,
      granted: 100,
      remaining: 57.9,
      unlimited: false,
      overage: null,
      percent: 42.1,
      tone: "default",
      resetAt: 1_798_416_000_000,
    });
  });

  it("warns near the allowance and turns critical once it is used up", () => {
    expect(resolveAiCreditMeter({ ai_tokens: { usage: 96.4, granted: 100 } })?.tone).toBe(
      "warning",
    );
    expect(resolveAiCreditMeter({ ai_tokens: { usage: 120, granted: 100 } })).toMatchObject({
      percent: 100,
      remaining: 0,
      tone: "critical",
    });
  });

  it("has the usage to invoice on a plan that allows more than its credit", () => {
    const balance = { granted: 100, remaining: 0, overageAllowed: true };
    expect(resolveAiCreditMeter({ ai_tokens: { ...balance, usage: 120.5 } })).toMatchObject({
      overage: 20.5,
      remaining: 0,
      percent: 100,
      tone: "default",
    });
    // Autumn may give a negative balance.
    expect(
      resolveAiCreditMeter({ ai_tokens: { ...balance, remaining: -20.5, usage: 120.5 } }),
    ).toMatchObject({ overage: 20.5, remaining: 0 });
    expect(
      resolveAiCreditMeter({ ai_tokens: { ...balance, remaining: 10, usage: 90 } }),
    ).toMatchObject({ overage: 0, remaining: 10, tone: "default" });
  });

  it("has no percent when the allowance is unlimited", () => {
    expect(resolveAiCreditMeter({ ai_tokens: { usage: 12, unlimited: true } })).toMatchObject({
      unlimited: true,
      percent: null,
      tone: "default",
    });
  });
});
