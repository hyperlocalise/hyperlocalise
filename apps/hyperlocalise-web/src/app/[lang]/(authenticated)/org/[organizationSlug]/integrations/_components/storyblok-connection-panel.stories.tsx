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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { createStoryblokMswHandlers } from "./cms-msw-handlers";
import { storyblokConnectionFixture, storyblokDiscoveryFixture } from "./cms.fixture";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { StoryblokConnectionPanel } from "./storyblok-connection-panel";

const meta = {
  title: "App/Integrations/Storyblok",
  component: StoryblokConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded", msw: { handlers: createStoryblokMswHandlers() } },
} satisfies Meta<typeof StoryblokConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ connections: [] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("Personal access token"), "example-token");
    await userEvent.click(canvas.getByRole("button", { name: "Load spaces" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Save connection" })).toBeVisible(),
    );
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Token …wxyz")).toBeVisible());
    await userEvent.click(await canvas.findByRole("button", { name: "Load spaces" }));
    await waitFor(() => expect(canvas.getByRole("checkbox", { name: /News/ })).toBeVisible());
  },
};

export const InvalidToken: Story = {
  parameters: {
    msw: {
      handlers: createStoryblokMswHandlers({
        connections: [
          {
            ...storyblokConnectionFixture,
            validationStatus: "invalid",
            validationMessage: "Invalid or expired Storyblok personal access token.",
          },
        ],
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() => expect(canvas.getByText(/Invalid or expired/)).toBeVisible());
  },
};

export const PlanWithoutExport: Story = {
  parameters: {
    msw: {
      handlers: createStoryblokMswHandlers({
        discovery: { ...storyblokDiscoveryFixture, translationExportAvailable: false },
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Load spaces" }));
    await waitFor(() =>
      expect(canvas.getByText(/plan doesn't include translation export/)).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ state: "error" }) } },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await waitFor(() => expect(canvas.getByText("Token …wxyz")).toBeVisible());
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Acme space?" });
    await expect(
      within(question).getByRole("button", { name: "Disconnect Storyblok" }),
    ).toBeEnabled();
  },
};
