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
import { http, HttpResponse } from "msw";
import { expect } from "storybook/test";

import { AppShellRoleProvider } from "@/components/app-shell/store/app-shell-role-context";
import { createPlanLimitsMswHandlers } from "@/components/billing/plan-limits-msw-handlers";

import { PlanFeaturePage } from "./plan-feature-page";

const onFree = () =>
  createPlanLimitsMswHandlers({ plan: { id: "free", name: "Free" }, canChangePlan: true });

const meta = {
  title: "App/PlanFeaturePage",
  component: PlanFeaturePage,
  args: { feature: "guidelines", organizationSlug: "acme" },
  parameters: { layout: "fullscreen", msw: { handlers: onFree() } },
  decorators: [
    (Story, { parameters }) => (
      <AppShellRoleProvider value={parameters.role ?? "admin"}>
        <div className="bg-background px-6 py-8 text-foreground">
          <Story />
        </div>
      </AppShellRoleProvider>
    ),
  ],
} satisfies Meta<typeof PlanFeaturePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Guidelines: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Guidelines come with Starter" }),
    ).toBeVisible();
    await expect(canvas.getByText("Your workspace is on Free.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toBeVisible();
  },
};

export const Automations: Story = {
  args: { feature: "automations" },
  parameters: { role: "developer", msw: { handlers: createPlanLimitsMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Automations come with Growth" }),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Ask an admin" })).toBeVisible();
  },
};

export const Queries: Story = {
  args: { feature: "queries-board" },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Queries come with Starter" }),
    ).toBeVisible();
  },
};

/** Billing didn't answer, so no plan is named. */
export const PlansUnknown: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/plan-limits", () =>
          HttpResponse.json({ error: "billing_unavailable" }, { status: 502 }),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Guidelines aren’t in your plan" }),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toBeVisible();
  },
};
