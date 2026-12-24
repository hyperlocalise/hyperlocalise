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

import { RolePermissionsPageView } from "./role-permissions-page-view";

const meta = {
  title: "App/Members/Role permissions",
  component: RolePermissionsPageView,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/members/permissions",
        query: {},
      },
    },
  },
  args: {
    organizationSlug: "acme",
  },
} satisfies Meta<typeof RolePermissionsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Role permissions" }),
    ).toBeInTheDocument();
    await expect((await canvas.findAllByRole("link", { name: "Members" })).length).toBeGreaterThan(
      0,
    );
    await expect(
      await canvas.findByRole("table", { name: "Role permission matrix" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("View workspace")).toBeInTheDocument();
    await expect(await canvas.findByText("workspace:read")).toBeInTheDocument();
    await expect(await canvas.findByText("projects:read")).toBeInTheDocument();
    await expect(await canvas.findByText("provider_credentials:write")).toBeInTheDocument();
    await expect(await canvas.findByText("billing:write")).toBeInTheDocument();
  },
};
