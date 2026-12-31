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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { AiCreditByFeatureCard } from "./ai-credit-by-feature-card";
import { AutoTopupCard } from "./auto-topup-card";
import { BillingNoticeView, BillingPageLoading, BillingPageView } from "./billing-page-view";

const DAY = 24 * 60 * 60 * 1000;
const start = Date.UTC(2026, 11, 1);

const meta = {
  title: "Packages/Workspace/Viewing billing/Billing page",
  component: BillingPageView,
  parameters: { layout: "padded" },
  args: {
    plan: {
      id: "team",
      name: "Team",
      isActive: true,
      hasContract: false,
      isScheduledForCancel: false,
      renewalLabel: "Dec 31, 2026",
      cycleStart: start,
      cycleEnd: start + 30 * DAY,
      aiCredit: {
        usage: 50.99,
        granted: 60,
        remaining: 9.01,
        unlimited: false,
        overage: null,
        percent: 85,
        tone: "warning",
        resetAt: start + 30 * DAY,
      },
      limits: [
        {
          id: "seats",
          label: "Seats",
          usage: 7,
          granted: 10,
          unlimited: false,
          isUsageUnknown: false,
        },
        {
          id: "projects",
          label: "Projects",
          usage: 41,
          granted: 0,
          unlimited: true,
          isUsageUnknown: false,
        },
        {
          id: "automations",
          label: "Automations",
          usage: 0,
          granted: 25,
          unlimited: false,
          isUsageUnknown: true,
        },
      ],
      invoices: [
        { id: "in_1", createdAt: start, total: 249, currency: "usd", status: "open" },
        {
          id: "in_2",
          createdAt: start - 30 * DAY,
          total: 249,
          currency: "usd",
          status: "paid",
          hostedInvoiceUrl: "https://billing.example.com/in_2",
        },
      ],
    },
    offers: [
      { id: "team", name: "Team", description: "For localization teams" },
      { id: "business", name: "Business", description: null },
    ],
    canManageBilling: true,
    aiCreditByFeature: (
      <AiCreditByFeatureCard
        rows={[{ key: "translation", label: "Translation", charge: 41.2 }]}
        total={50.99}
        isLoading={false}
        isUnavailable={false}
        renderReportLink={(props) => <a {...props} href="#report" />}
      />
    ),
    autoTopup: (
      <AutoTopupCard
        autoTopup={{
          hasPaymentMethod: true,
          paused: false,
          settings: { enabled: true, thresholdUsd: 5, amountUsd: 20, monthlyLimitUsd: 100 },
          chargedThisMonthUsd: 40,
        }}
        canManageBilling
        onSave={fn(async () => {})}
        onOpenPortal={fn(async () => {})}
      />
    ),
    usageSectionId: "plan-usage",
    plansSectionId: "available-plans",
    onViewPlans: fn(),
    onOpenPortal: fn(async () => {}),
    onSelectPlan: fn(async () => {}),
    onCancelPlan: fn(async () => {}),
    onRestorePlan: fn(async () => {}),
    renderContactLink: () => <a href="#contact" />,
  },
} satisfies Meta<typeof BillingPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Select" }));
    await expect(args.onSelectPlan).toHaveBeenCalledWith("business");
  },
};

/** The reason shows on the plan that people chose. */
export const PlanNotStarted: Story = {
  args: {
    onSelectPlan: fn(async () => {
      throw new Error("The card was declined.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Select" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The card was declined.");
  },
};

/** A contract that allows more usage than its credit. People contact us to change or end it. */
export const OverTheCredit: Story = {
  args: {
    plan: {
      ...meta.args.plan,
      id: "enterprise",
      name: "Enterprise",
      hasContract: true,
      aiCredit: {
        ...meta.args.plan.aiCredit,
        usage: 74.25,
        remaining: 0,
        overage: 14.25,
        percent: 100,
        tone: "default",
      },
    },
    offers: [
      ...meta.args.offers,
      { id: "enterprise", name: "Enterprise", description: null, isSalesLed: true },
    ],
    autoTopup: undefined,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/\$14\.25 over your credit/)).toBeVisible();
    await expect(canvas.queryByText(/remaining/)).toBeNull();
    // For the plan itself, and in place of the button to select each other plan.
    await expect(canvas.getAllByText("Contact us")).toHaveLength(3);
    await expect(canvas.queryByRole("button", { name: "Select" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Cancel at period end" })).toBeNull();
  },
};

/** People contact us about a plan that needs a contract. */
export const PlanWithContract: Story = {
  args: {
    offers: [...meta.args.offers, { id: "enterprise", name: "Enterprise", isSalesLed: true }],
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByRole("button", { name: "Select" })).toHaveLength(1);
    await expect(canvas.getByText("Contact us")).toHaveAttribute("href", "#contact");
  },
};

export const ReadOnly: Story = { args: { canManageBilling: false } };

export const NotLoaded: Story = {
  render: () => (
    <BillingNoticeView
      title="Couldn't load billing"
      description="Billing is not available right now."
      onRetry={fn()}
    />
  ),
};

/** The shape of the page until the plan is known. */
export const Loading: Story = {
  render: () => <BillingPageLoading />,
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("status")[0]).toBeInTheDocument();
  },
};
