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
import { expect } from "storybook/test";

import { AppShellRoleProvider } from "@/components/app-shell/store/app-shell-role-context";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { MissingPlanFeature, PlanButton } from "./plan-button";
import { createPlanLimitsMswHandlers } from "./plan-limits-msw-handlers";

const meta = {
  title: "App/Billing/PlanButton",
  component: PlanButton,
  args: { organizationSlug: "acme" },
  parameters: { msw: { handlers: createPlanLimitsMswHandlers() } },
  decorators: [
    (Story, { parameters }) => (
      <AppShellRoleProvider value={parameters.role ?? "admin"}>
        <Story />
      </AppShellRoleProvider>
    ),
  ],
} satisfies Meta<typeof PlanButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Admin: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Change plan" })).toHaveAttribute(
      "href",
      "/org/acme/settings/billing#available-plans",
    );
  },
};

export const EveryoneElse: Story = {
  parameters: { role: "reviewer", msw: { handlers: createPlanLimitsMswHandlers() } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Ask an admin" }));
    await expect(await canvas.findByText("Mina Chen was just asked.")).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

/** In place of the box of a chat. */
export const MissingFeature: Story = {
  parameters: {
    msw: {
      handlers: createPlanLimitsMswHandlers({
        plan: { id: "free", name: "Free" },
        canChangePlan: true,
      }),
    },
  },
  render: ({ organizationSlug }) => (
    <MissingPlanFeature
      organizationSlug={organizationSlug}
      feature="ai_features"
      icon={<UnicornIcon />}
    />
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("AI comes with Starter")).toBeVisible();
    await expect(canvas.getByText("Your workspace is on Free.")).toBeVisible();
  },
};
