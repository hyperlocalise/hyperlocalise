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
import { expect, fn, userEvent } from "storybook/test";

import { serviceFixture } from "./connections.fixture";
import { IntegrationRow } from "./integration-row";
import { IntegrationsOverview } from "./integrations-overview";

function row(name: string, detail: string) {
  const service = serviceFixture(name, detail);
  return (
    <IntegrationRow
      name={service.name}
      description={service.detail}
      icon={service.logo}
      action="connect"
      onConnect={fn()}
    />
  );
}

const categories = [
  {
    id: "source-control",
    name: "Source control",
    rows: row("GitHub", "Repositories and pull requests"),
  },
  {
    id: "collaboration",
    name: "Collaboration",
    rows: (
      <>
        {row("Slack", "Messages to our agent")}
        {row("Linear", "Issues and projects")}
      </>
    ),
  },
];

const meta = {
  title: "Packages/Integrations/Browsing integrations/Integrations overview",
  component: IntegrationsOverview,
  args: { categories },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof IntegrationsOverview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllCategories: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Source control" })).toBeVisible();
    await expect(canvas.getByText("Slack")).toBeVisible();
  },
};

export const OneCategory: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Collaboration" }));
    await expect(canvas.getByText("Slack")).toBeVisible();
    await expect(canvas.queryByText("GitHub")).not.toBeInTheDocument();
  },
};

export const ConnectingFailed: Story = {
  args: {
    failure: { title: "Crowdin account link failed", description: "Sign in to Crowdin again." },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Crowdin account link failed");
  },
};
