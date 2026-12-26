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

import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { createStoryblokMswHandlers } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms-msw-handlers";
import { storyblokConnectionFixture } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useStoryblokDefaults } from "./use-storyblok-tool";
import { WorkspaceAutomationStoryblokSettings } from "./workspace-automation-storyblok-settings";

const CONNECTIONS = [storyblokConnectionFixture];

function StoryblokSettingsStory({
  connected = true,
  errors = {},
  form: overrides,
}: {
  connected?: boolean;
  errors?: WorkspaceAutomationFieldErrors;
  form?: Partial<WorkspaceAutomationFormState>;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    storyblokEnabled: true,
    ...overrides,
  }));
  const connections = connected ? CONNECTIONS : [];
  useStoryblokDefaults({
    form,
    storyblokConnected: connected,
    connections,
    onChange: setForm,
  });
  return (
    <WorkspaceAutomationStoryblokSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      storyblokConnected={connected}
      connections={connections}
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={setForm}
    />
  );
}

const meta = {
  title: "App/Automations/Storyblok settings",
  component: StoryblokSettingsStory,
  parameters: { layout: "padded", msw: { handlers: createStoryblokMswHandlers() } },
} satisfies Meta<typeof StoryblokSettingsStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Loaded: Story = {
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByRole("checkbox", { name: /News/ })).toBeVisible(),
    );
  },
};

export const Empty: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ discoveryState: "empty" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/This space has no folders/)).toBeVisible(),
    );
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ discoveryState: "loading" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Loading folders…")).toBeVisible());
  },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createStoryblokMswHandlers({ discoveryState: "error" }) } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(
        await canvas.findByText("Couldn't load the Storyblok space.", {}, { timeout: 15_000 }),
      ).toBeVisible(),
    );
  },
};

export const NotConnected: Story = {
  args: { connected: false, errors: { storyblokConnectionId: "Choose a connection." } },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await waitFor(async () =>
      expect(await canvas.findByText(/Connect Storyblok in Integrations first/)).toBeVisible(),
    );
  },
};
