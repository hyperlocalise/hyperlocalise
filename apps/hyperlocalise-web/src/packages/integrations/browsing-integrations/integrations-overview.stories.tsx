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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";
import { askAdminFixture, planLimitFixture } from "@/components/ui/plan-limit.fixture";

import { ExpandableStory, serviceFixture } from "./connections.fixture";
import { CollapsibleIntegrationRow, IntegrationRow } from "./integration-row";
import { IntegrationsOverview } from "./integrations-overview";

function row(
  name: string,
  detail: string,
  options: Partial<ComponentProps<typeof IntegrationRow>> = {},
) {
  const service = serviceFixture(name, detail);
  return (
    <IntegrationRow
      name={service.name}
      description={service.detail}
      icon={service.logo}
      action="connect"
      onConnect={fn()}
      {...options}
    />
  );
}

const connected = { action: "manage", children: "Settings" } as const;

const categories = [
  {
    id: "source-control",
    name: "Source control",
    rows: (
      <>
        {row("GitHub", "Repositories and pull requests", connected)}
        {row("Bitbucket", "Repositories and pull requests")}
      </>
    ),
  },
  {
    id: "collaboration",
    name: "Collaboration",
    rows: (
      <>
        {row("Slack", "Messages to our agent")}
        {row("Linear", "Issues and projects")}
        {row("Email", "Files sent to our address", { ...connected, state: "sign-in-expired" })}
        {row("Microsoft Teams", "Messages to our agent", { action: "coming-soon" })}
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

/** What needs a look comes first under "In use". What people can't connect yet has no button. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Source control" })).toBeVisible();
    const inUse = within(canvas.getByRole("region", { name: "In use" }));
    const rows = await inUse.findAllByRole("group");
    await expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual(["Email", "GitHub"]);
    const soon = within(canvas.getByRole("region", { name: "Coming soon" }));
    await expect(soon.getByText("Microsoft Teams")).toBeVisible();
    await expect(soon.queryByRole("button")).not.toBeInTheDocument();
  },
};

/** Each service has its own Connect, so what is left of the plan is beside the title. */
export const NearlyUsed: Story = {
  args: { integrationLimit: planLimitFixture({ kind: "integrations", used: 4, limit: 5 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/1 of 5 integrations left/)).toBeVisible();
  },
};

export const NoneLeft: Story = {
  args: {
    integrationLimit: planLimitFixture(
      { kind: "integrations", used: 5, limit: 5 },
      askAdminFixture(),
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Ask an admin" })).toBeVisible();
  },
};

/** The search also finds a category by its name, and hides what has no match. */
export const Search: Story = {
  play: async ({ canvas }) => {
    const search = canvas.getByRole("searchbox", { name: "Search integrations" });
    await userEvent.type(search, "source");
    await waitFor(() => expect(canvas.queryByText("Slack")).not.toBeInTheDocument());
    await expect(canvas.getByText("GitHub")).toBeVisible();
    await expect(canvas.getByText("Bitbucket")).toBeVisible();
  },
};

export const NoMatch: Story = {
  play: async ({ canvas }) => {
    const search = canvas.getByRole("searchbox", { name: "Search integrations" });
    await userEvent.type(search, "fax");
    const empty = within((await canvas.findByText("No integrations match “fax”")).closest("main")!);
    // The field has a button with the same name.
    await userEvent.click(empty.getAllByRole("button", { name: "Clear search" }).at(-1)!);
    await waitFor(() => expect(canvas.getByText("Slack")).toBeVisible());
  },
};

/** A row of its own, because connecting it changes where it shows. */
function LoopsRow() {
  const [isConnected, setIsConnected] = useState(false);
  const service = serviceFixture("Loops", "Emails and campaigns");
  return (
    <ExpandableStory>
      {(state) => (
        <CollapsibleIntegrationRow
          name={service.name}
          description={service.detail}
          icon={service.logo}
          isConnected={isConnected}
          userIsAdmin
          {...state}
        >
          <Button onClick={() => setIsConnected(true)}>Save the key</Button>
        </CollapsibleIntegrationRow>
      )}
    </ExpandableStory>
  );
}

/** The row stays where it is until its settings close. Then it moves, and the focus goes with it. */
export const MovesOnceConnected: Story = {
  args: {
    categories: [
      { id: "email", name: "Email", rows: <LoopsRow /> },
      { id: "messages", name: "Messages", rows: row("Slack", "Messages") },
    ],
  },
  play: async ({ canvas }) => {
    const email = within(canvas.getByRole("region", { name: "Email" }));
    await userEvent.click(email.getByRole("button", { name: "Connect" }));
    const settings = within(await screen.findByRole("dialog", { name: "Loops" }));
    await userEvent.click(settings.getByRole("button", { name: "Save the key" }));
    await waitFor(() => expect(settings.getByText("Connected")).toBeVisible());
    await expect(email.getByText("Loops")).toBeInTheDocument();
    await userEvent.click(settings.getByRole("button", { name: "Close" }));
    const inUse = within(await canvas.findByRole("region", { name: "In use" }));
    await waitFor(() => expect(inUse.getByRole("button", { name: "Manage" })).toHaveFocus());
    await expect(canvas.queryByRole("region", { name: "Email" })).not.toBeInTheDocument();
  },
};

export const NothingInUse: Story = {
  args: {
    categories: [{ id: "messages", name: "Messages", rows: row("Slack", "Messages") }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Nothing is connected yet/)).toBeVisible();
  },
};

export const Loading: Story = {
  args: {
    categories: [
      {
        id: "messages",
        name: "Messages",
        rows: (
          <>
            {row("Slack", "Messages", { isLoading: true })}
            {row("GitHub", "Repositories", connected)}
          </>
        ),
      },
    ],
  },
  // Until every row is loaded, none of them moves.
  play: async ({ canvas }) => {
    const messages = within(canvas.getByRole("region", { name: "Messages" }));
    await expect(messages.getByText("GitHub")).toBeVisible();
  },
};

export const ConnectingFailed: Story = {
  args: {
    failure: { title: "Crowdin account link failed", description: "Sign in to Crowdin again." },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Crowdin account link failed");
    await expect(canvas.getByText("Sign in to Crowdin again.")).toBeVisible();
  },
};
